"""Evidence: someone says what they saw, someone else reviews it.

A record is also a plan's test: then it starts open and empty, and whoever runs
it fills it in. Nothing counts until it is reviewed, and a reviewed record never
changes. A failure counts until newer evidence is accepted.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.organizations.access import approve_as
from apps.organizations.presets import Area
from apps.organizations.trees import ids_below
from apps.systems.models import PortfolioItem

from .activity import Kind, add_activity, save_edits
from .models import EvidenceRecord, EvidenceTarget, VerificationPlan
from .status import applicable_requirement_ids

State = EvidenceRecord.State


def _subjects(record) -> list:
    """What the record covers, else the record itself: whose Activity it is on."""
    targets = [target.control or target.requirement for target in record.targets.all()]
    return targets or [record]


def _set_targets(record, controls, requirements) -> None:
    for control in controls:
        if control.portfolio_item_id != record.portfolio_item_id:
            raise ValidationError(
                f"{control.display_number} is tested on the item that owns it."
            )
    applicable = (
        applicable_requirement_ids(record.portfolio_item_id) if requirements else set()
    )
    for requirement in requirements:
        if requirement.pk not in applicable:
            raise ValidationError(
                f"{requirement.display_code} doesn't apply to {record.portfolio_item}."
            )
    EvidenceTarget.objects.bulk_create(
        [EvidenceTarget(record=record, control=control) for control in controls]
        + [
            EvidenceTarget(record=record, requirement=requirement)
            for requirement in requirements
        ]
    )


def _has_content(text, links) -> bool:
    return bool((text or "").strip() or links)


@transaction.atomic
def add_evidence(
    item, actor, *, text="", links=(), controls=(), requirements=(), name=""
) -> EvidenceRecord:
    """Evidence outside a plan. It waits for review at once."""
    if not _has_content(text, links):
        raise ValidationError("Say what this shows, or add a link.")
    if not controls and not requirements:
        raise ValidationError("Choose what this is evidence for.")
    record = EvidenceRecord.objects.create(
        portfolio_item=item,
        name=name,
        text=text,
        links=list(links),
        added_by=actor.user,
        added_at=timezone.now(),
    )
    _set_targets(record, controls, requirements)
    for subject in _subjects(record):
        add_activity(subject, actor, Kind.EVIDENCE, details={"evidence": record.pk})
    return record


@transaction.atomic
def edit_evidence(record, actor, *, text, links) -> EvidenceRecord:
    """Fill in an open test, or correct what waits for review. Correcting it does
    not change its date: newer proof is new evidence."""
    record = EvidenceRecord.objects.select_for_update().get(pk=record.pk)
    if record.state == State.REVIEWED:
        raise ValidationError("This was reviewed, so it can't change any more.")
    if not _has_content(text, links):
        raise ValidationError("Say what this shows, or add a link.")
    if record.state == State.OPEN:
        if record.plan.closed_at:
            raise ValidationError("The plan is closed.")
        record.text, record.links = text, list(links)
        record.added_by, record.added_at = actor.user, timezone.now()
        record.state = State.AWAITING_REVIEW
        record.save()
        for subject in _subjects(record):
            add_activity(subject, actor, Kind.EVIDENCE, details={"evidence": record.pk})
        return record
    if record.added_by_id != actor.user.pk:
        raise ValidationError("Only the person who added this can edit it.")
    save_edits(
        record,
        {"text": text, "links": list(links)},
        actor,
        keep=("text", "links"),
    )
    return record


@transaction.atomic
def delete_evidence(record, actor) -> None:
    """Take back evidence nobody reviewed. A plan's test is removed by the plan."""
    if record.state == State.REVIEWED:
        raise ValidationError("This was reviewed, so it can't be deleted.")
    if record.plan_id:
        raise ValidationError("Remove the test from its plan instead.")
    if record.added_by_id != actor.user.pk:
        raise ValidationError("Only the person who added this can delete it.")
    for subject in _subjects(record):
        if subject is not record:
            add_activity(subject, actor, Kind.EVIDENCE, text="Taken back")
    record.delete()


@transaction.atomic
def review_evidence(
    record, results: dict[int, dict], actor, *, override_reason=""
) -> EvidenceRecord:
    """Record a pass or fail for everything the record covers, once.

    ``results`` is ``{target id: {"outcome": ..., "comment": ...}}``. An
    exploratory test covers nothing, so it takes no results.
    """
    record = EvidenceRecord.objects.select_for_update().get(pk=record.pk)
    if record.state != State.AWAITING_REVIEW:
        raise ValidationError("This is not waiting for a review.")
    given = approve_as(
        actor.user,
        Area.VERIFICATIONS,
        record.portfolio_item_id,
        submitted_by_id=record.added_by_id,
        override_reason=override_reason,
    )
    targets = {target.pk: target for target in record.targets.all()}
    if set(results) != set(targets):
        raise ValidationError("Record a result for everything this covers.")
    for target_id, target in targets.items():
        target.outcome = results[target_id]["outcome"]
        target.comment = (results[target_id].get("comment") or "").strip()
        if target.outcome == EvidenceTarget.Outcome.FAIL and not target.comment:
            raise ValidationError({"comment": "Say what does not work."})
        target.save(update_fields=["outcome", "comment", "updated_at"])
    record.state = State.REVIEWED
    record.reviewer = actor.user
    record.reviewed_at = timezone.now()
    record.approval_method = given["approval_method"]
    record.override_reason = given["override_reason"]
    record.save()
    for target in targets.values():
        add_activity(
            target.control or target.requirement,
            actor,
            Kind.REVIEWED,
            text=target.comment,
            details={"evidence": record.pk, "outcome": target.outcome},
        )
    if not targets:
        add_activity(record, actor, Kind.REVIEWED)
    return record


# ---------------------------------------------------------------------------
# Plans
# ---------------------------------------------------------------------------


@transaction.atomic
def add_test(
    plan: VerificationPlan, item, actor, *, name="", controls=(), requirements=()
) -> EvidenceRecord:
    """One test. With nothing to test it is exploratory, and needs a name."""
    if plan.closed_at:
        raise ValidationError("The plan is closed.")
    if item.pk not in ids_below(PortfolioItem, plan.portfolio_item_id):
        raise ValidationError(f"The plan doesn't cover {item}.")
    covered = [*requirements, *controls]
    name = name.strip() or (covered[0].name if covered else "")
    if not name and covered:
        name = covered[0].display_code
    if not name:
        raise ValidationError({"name": "Say what to explore."})
    record = EvidenceRecord.objects.create(
        portfolio_item=item, plan=plan, name=name[:255], state=State.OPEN
    )
    _set_targets(record, controls, requirements)
    return record


@transaction.atomic
def remove_test(record, actor) -> None:
    if record.state == State.REVIEWED:
        raise ValidationError("This test was reviewed, so it stays in the plan.")
    record.delete()


@transaction.atomic
def close_plan(plan, actor) -> VerificationPlan:
    if plan.closed_at:
        raise ValidationError("The plan is already closed.")
    waiting = plan.tests.exclude(state=State.REVIEWED).count()
    if waiting:
        raise ValidationError(
            f"{waiting} test{'s are' if waiting > 1 else ' is'} not reviewed yet. "
            "Review or remove them first."
        )
    plan.closed_at = timezone.now()
    plan.closed_by = actor.user
    plan.save(update_fields=["closed_at", "closed_by", "updated_at"])
    return plan


@transaction.atomic
def delete_plan(plan) -> None:
    if plan.tests.filter(state=State.REVIEWED).exists():
        raise ValidationError(
            "The plan has reviewed tests, so it can be closed but not deleted."
        )
    plan.delete()
