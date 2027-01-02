"""Requirements of a portfolio item: written, saved from a threat, or created
from a test. Framework requirements only gain and lose controls here.

A threat saves its requirement once, at its first Mitigate, and the
requirement's controls then follow the threat's. When the threat goes,
Precogly never closes the requirement by itself: it reports the open ones, and
a person decides.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.compliance.models import StandardRequirement
from apps.organizations.trees import ids_below
from apps.systems.models import PortfolioItem
from apps.threats.models import InstanceThreat, TriageStatus

from .activity import Kind, add_activity, save_edits
from .models import (
    ChangeRequest,
    ControlRequirement,
    EvidenceRecord,
    RequirementControlRemoval,
)
from .status import (
    FAILING,
    applicable_requirement_ids,
    control_states,
    controls_available_to,
    requirement_states,
)

Source = StandardRequirement.Source


def is_failing_anywhere(requirement) -> bool:
    """Failing on any item it applies to."""
    if requirement.portfolio_item_id is None:
        return False
    item_ids = ids_below(PortfolioItem, requirement.portfolio_item_id)
    return any(
        state.requirement_id == requirement.pk and state.status == FAILING
        for state in requirement_states(item_ids)
    )


# ---------------------------------------------------------------------------
# Creating and editing
# ---------------------------------------------------------------------------


def _create(item, source, actor, *, threats=(), **values) -> StandardRequirement:
    requirement = StandardRequirement.objects.create(
        organization_id=item.organization_id,
        portfolio_item=item,
        source=source,
        **values,
    )
    set_threats(requirement, threats)
    add_activity(requirement, actor, Kind.CREATED, text=requirement.source_label)
    return requirement


@transaction.atomic
def write_requirement(item, actor, *, threats=(), **values) -> StandardRequirement:
    return _create(item, Source.WRITTEN, actor, threats=threats, **values)


@transaction.atomic
def create_from_test(record, actor, *, threats=(), **values) -> StandardRequirement:
    """A requirement someone creates from what an exploratory test turned up."""
    if (
        record.plan_id is None
        or record.state != EvidenceRecord.State.REVIEWED
        or record.targets.exists()
    ):
        raise ValidationError(
            "A requirement can be created from an exploratory test that is reviewed."
        )
    return _create(
        record.portfolio_item,
        Source.TEST,
        actor,
        threats=threats,
        source_test=record,
        source_label=f"{record.name} · {record.plan.name}"[:300],
        **values,
    )


def set_threats(requirement, threats) -> None:
    """The threats it addresses: of its item, or of an item below."""
    allowed = ids_below(PortfolioItem, requirement.portfolio_item_id)
    for threat in threats:
        if threat.threat_model.portfolio_item_id not in allowed:
            raise ValidationError(
                {"threats": f"{threat.display_number} is not in this portfolio item."}
            )
    requirement.threats.set(threats)


@transaction.atomic
def edit_requirement(requirement, values: dict, actor) -> dict:
    if requirement.source == Source.FRAMEWORK:
        raise ValidationError("A framework's requirement can't be edited.")
    threats = values.pop("threats", None)
    if threats is not None:
        set_threats(requirement, threats)
    return save_edits(requirement, values, actor)


@transaction.atomic
def delete_requirement(requirement, actor) -> None:
    """Only a written one, and only while no result would disappear with it."""
    if requirement.source != Source.WRITTEN:
        raise ValidationError("Only a requirement someone wrote can be deleted.")
    if is_failing_anywhere(requirement):
        raise ValidationError(
            f"{requirement.display_code} is Failing, so it can't be deleted. Close it."
        )
    if requirement.evidence_targets.exists() or requirement.opt_outs.exists():
        raise ValidationError(
            f"{requirement.display_code} has been tested or opted out of, so it can't "
            "be deleted. Close it instead."
        )
    requirement.control_links.all().delete()
    requirement.delete()


# ---------------------------------------------------------------------------
# Closing
# ---------------------------------------------------------------------------


@transaction.atomic
def close_requirement(requirement, reason, actor) -> ChangeRequest | None:
    """Close it, or ask for approval when it is Failing: then nothing changes
    yet, and the waiting request is returned."""
    from .decisions import request_change

    if requirement.source == Source.FRAMEWORK:
        raise ValidationError(
            "A framework's requirement can't be closed. An item can opt out of it."
        )
    if requirement.is_closed:
        raise ValidationError(f"{requirement.display_code} is already closed.")
    if not reason.strip():
        raise ValidationError({"reason": "Give a reason."})
    if is_failing_anywhere(requirement):
        return request_change(
            ChangeRequest.Change.CLOSE_REQUIREMENT,
            actor,
            reason=reason,
            requirement=requirement,
        )
    apply_close(requirement, reason, actor)
    return None


def apply_close(requirement, reason, actor) -> None:
    requirement.closed_at = timezone.now()
    requirement.closed_by = actor.user
    requirement.closed_reason = reason.strip()
    requirement.save(
        update_fields=["closed_at", "closed_by", "closed_reason", "updated_at"]
    )
    add_activity(requirement, actor, Kind.CLOSED, text=reason.strip())


@transaction.atomic
def reopen_requirement(requirement, actor) -> None:
    if not requirement.is_closed:
        raise ValidationError(f"{requirement.display_code} is not closed.")
    requirement.closed_at = None
    requirement.closed_by = None
    requirement.closed_reason = ""
    requirement.save(
        update_fields=["closed_at", "closed_by", "closed_reason", "updated_at"]
    )
    add_activity(requirement, actor, Kind.REOPENED)
    if requirement.source_threat_id:
        follow_threat(requirement.source_threat, actor)


# ---------------------------------------------------------------------------
# Controls that satisfy it
# ---------------------------------------------------------------------------


@transaction.atomic
def link_requirement(requirement, control, item, actor) -> ControlRequirement:
    """This control satisfies this requirement, from this item down."""
    if requirement.pk not in applicable_requirement_ids(item.pk):
        raise ValidationError(f"{requirement.display_code} doesn't apply to {item}.")
    if (
        not type(control)
        .objects.filter(pk=control.pk, pk__in=controls_available_to(item.pk))
        .exists()
    ):
        raise ValidationError(f"{control.display_number} is not available to {item}.")
    link, created = ControlRequirement.objects.get_or_create(
        control=control, requirement=requirement, portfolio_item=item
    )
    RequirementControlRemoval.objects.filter(
        requirement=requirement, control=control
    ).delete()
    if created:
        _log_link(Kind.LINKED, requirement, control, actor)
    elif link.from_threat:
        # A person says so too, so it stays when the threat loses the control.
        link.from_threat = False
        link.save(update_fields=["from_threat", "updated_at"])
    return link


@transaction.atomic
def unlink_requirement(
    link: ControlRequirement, actor, *, reason=""
) -> ChangeRequest | None:
    """Unlinking a Failing control waits for approval."""
    from .decisions import request_change

    if control_states([link.control_id])[link.control_id].verification == FAILING:
        return request_change(
            ChangeRequest.Change.UNLINK_REQUIREMENT,
            actor,
            reason=reason,
            control=link.control,
            requirement=link.requirement,
            portfolio_item=link.portfolio_item,
        )
    apply_unlink(link.requirement, link.control, link.portfolio_item_id, actor)
    return None


def apply_unlink(requirement, control, item_id, actor) -> None:
    ControlRequirement.objects.filter(
        requirement=requirement, control=control, portfolio_item_id=item_id
    ).delete()
    threat = requirement.source_threat
    if threat and threat.control_links.filter(control=control).exists():
        # Remembered, so following the threat does not bring it back.
        RequirementControlRemoval.objects.get_or_create(
            requirement=requirement,
            control=control,
            defaults={"removed_by": actor.user if actor else None},
        )
    _log_link(Kind.UNLINKED, requirement, control, actor)


def _log_link(kind, requirement, control, actor) -> None:
    add_activity(requirement, actor, kind, text=str(control))
    add_activity(control, actor, kind, text=str(requirement))


# ---------------------------------------------------------------------------
# Requirements of threats
# ---------------------------------------------------------------------------


@transaction.atomic
def save_for_threat(threat: InstanceThreat, actor) -> StandardRequirement | None:
    """The requirement of a threat triaged Mitigate, created the first time.
    Returns it only when it is new."""
    existing = StandardRequirement.objects.filter(source_threat=threat).first()
    if existing is not None:
        follow_threat(threat, actor)
        return None
    requirement = _create(
        threat.threat_model.portfolio_item,
        Source.THREAT,
        actor,
        threats=[threat],
        name=f"Mitigate: {threat.name}"[:255],
        source_threat=threat,
        source_label=f"{threat.display_number} · {threat.threat_model.name}"[:300],
    )
    follow_threat(threat, actor)
    return requirement


@transaction.atomic
def follow_threat(threat: InstanceThreat, actor) -> None:
    """Give the threat's requirement the controls the threat has now."""
    if threat.triage_status != TriageStatus.MITIGATE:
        return
    requirement = StandardRequirement.objects.filter(
        source_threat=threat, closed_at__isnull=True
    ).first()
    if requirement is None:
        return
    item_id = requirement.portfolio_item_id
    threat_control_ids = set(threat.control_links.values_list("control_id", flat=True))
    links = {link.control_id: link for link in requirement.control_links.all()}
    removed = set(requirement.removed_controls.values_list("control_id", flat=True))
    ControlRequirement.objects.bulk_create(
        [
            ControlRequirement(
                control_id=control_id,
                requirement=requirement,
                portfolio_item_id=item_id,
                from_threat=True,
            )
            for control_id in sorted(threat_control_ids - set(links) - removed)
        ],
        ignore_conflicts=True,
    )
    gone = [
        link
        for control_id, link in links.items()
        if link.from_threat and control_id not in threat_control_ids
    ]
    states = control_states([link.control_id for link in gone])
    for link in gone:
        if states[link.control_id].verification == FAILING:
            # It stays until someone approves taking it off.
            link.from_threat = False
            link.save(update_fields=["from_threat", "updated_at"])
        else:
            link.delete()
    # A control that left the threat can follow it again if it comes back.
    requirement.removed_controls.exclude(control_id__in=threat_control_ids).delete()


def open_requirements_of(threat_ids) -> list[StandardRequirement]:
    """The open requirements that these threats saved."""
    return list(
        StandardRequirement.objects.filter(
            source_threat_id__in=list(threat_ids), closed_at__isnull=True
        ).order_by("number")
    )


def left_open(requirements, reason_of=None) -> list[dict]:
    """What a page asks about, and an API answer names: "Also close R5?"."""
    if not requirements:
        return []
    statuses = {}
    for item_id in {requirement.portfolio_item_id for requirement in requirements}:
        statuses |= {
            state.requirement_id: state.status
            for state in requirement_states([item_id])
        }
    return [
        {
            "id": requirement.pk,
            "code": requirement.display_code,
            "name": requirement.name,
            "status": statuses.get(requirement.pk, ""),
            "suggested_reason": reason_of(requirement) if reason_of else "",
        }
        for requirement in requirements
    ]
