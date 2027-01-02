"""Decisions a second person approves: opt-outs, and changes that could hide a
failure. Until one is approved, nothing changes.

The approver's level, and whether they may approve their own submission, are
checked in one place: ``apps.organizations.access.approve_as``.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.organizations.access import approve_as, require_level
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.trees import ids_above
from apps.systems.models import PortfolioItem

from .activity import Kind, add_activity
from .models import (
    ChangeRequest,
    ControlStatus,
    DecisionState,
    InheritanceOptOut,
)
from .status import applicable_requirement_ids, same_requirement_ids


def _refuse_decided(decision) -> None:
    if decision.state != DecisionState.PROPOSED:
        raise ValidationError("This was already decided.")


def _sign(decision, user, item_id, state, *, override_reason, comment) -> None:
    if state == DecisionState.APPROVED:
        given = approve_as(
            user,
            Area.VERIFICATIONS,
            item_id,
            submitted_by_id=decision.submitted_by_id,
            override_reason=override_reason,
        )
        decision.approval_method = given["approval_method"]
        decision.override_reason = given["override_reason"]
    else:
        require_level(user, Area.VERIFICATIONS, item_id, AccessLevel.APPROVE)
    decision.state = state
    decision.decided_by = user
    decision.decided_at = timezone.now()
    decision.decision_comment = comment
    decision.save()


# ---------------------------------------------------------------------------
# Changes that could hide a failure
# ---------------------------------------------------------------------------


@transaction.atomic
def request_change(
    change, actor, *, reason, control=None, requirement=None, portfolio_item=None
) -> ChangeRequest:
    if not reason.strip():
        raise ValidationError({"reason": "Give a reason."})
    subject = {
        "control": control,
        "requirement": requirement,
        "portfolio_item": portfolio_item,
    }
    if ChangeRequest.objects.filter(state=DecisionState.PROPOSED, **subject).exists():
        raise ValidationError("This already waits for approval.")
    request = ChangeRequest.objects.create(
        change=change,
        reason=reason.strip(),
        submitted_by=actor.user,
        submitted_at=timezone.now(),
        **subject,
    )
    add_activity(
        requirement or control,
        actor,
        Kind.REQUESTED,
        text=reason.strip(),
        details={"change": change},
    )
    return request


def item_of_change(request: ChangeRequest) -> int:
    """The item a change request is decided on."""
    if request.portfolio_item_id:
        return request.portfolio_item_id
    if request.requirement_id:
        return request.requirement.portfolio_item_id
    return request.control.portfolio_item_id


@transaction.atomic
def decide_change(
    request: ChangeRequest, approve: bool, actor, *, override_reason="", comment=""
) -> ChangeRequest:
    from . import requirements, services

    request = ChangeRequest.objects.select_for_update().get(pk=request.pk)
    _refuse_decided(request)
    _sign(
        request,
        actor.user,
        item_of_change(request),
        DecisionState.APPROVED if approve else DecisionState.REJECTED,
        override_reason=override_reason,
        comment=comment,
    )
    add_activity(
        request.requirement or request.control,
        actor,
        Kind.DECIDED,
        text=comment,
        details={"change": request.change, "approved": approve},
    )
    if not approve:
        return request
    match request.change:
        case ChangeRequest.Change.REJECT:
            services.apply_status(
                request.control, ControlStatus.REJECTED, actor, reason=request.reason
            )
        case ChangeRequest.Change.DECOMMISSION:
            services.apply_status(
                request.control,
                ControlStatus.DECOMMISSIONED,
                actor,
                reason=request.reason,
            )
        case ChangeRequest.Change.UNLINK_REQUIREMENT:
            requirements.apply_unlink(
                request.requirement, request.control, request.portfolio_item_id, actor
            )
        case ChangeRequest.Change.CLOSE_REQUIREMENT:
            requirements.apply_close(request.requirement, request.reason, actor)
    return request


@transaction.atomic
def withdraw(decision, actor) -> None:
    """Whoever asked takes it back before anyone decided."""
    _refuse_decided(decision)
    if decision.submitted_by_id != actor.user.pk:
        raise ValidationError("Only the person who asked can take this back.")
    subject = decision.requirement or decision.control
    add_activity(subject, actor, Kind.DECIDED, text="Taken back")
    decision.delete()


# ---------------------------------------------------------------------------
# Opting out of something inherited
# ---------------------------------------------------------------------------


@transaction.atomic
def request_opt_out(
    item: PortfolioItem, actor, *, reason, control=None, requirement=None
) -> InheritanceOptOut:
    """Mark one inherited control or requirement as not applicable here."""
    if not reason.strip():
        raise ValidationError({"reason": "Give a reason."})
    above = ids_above(PortfolioItem, item.pk) - {item.pk}
    if control is not None and control.portfolio_item_id not in above:
        raise ValidationError(f"{item.name} doesn't inherit {control.display_number}.")
    if requirement is not None:
        if requirement.pk not in applicable_requirement_ids(item.pk):
            raise ValidationError(
                f"{requirement.display_code} doesn't apply to {item.name}."
            )
        if requirement.portfolio_item_id == item.pk:
            raise ValidationError(
                f"{requirement.display_code} is {item.name}'s own. Close it instead."
            )
    subjects = (
        {"control": control}
        if control is not None
        else {
            "requirement_id__in": same_requirement_ids([requirement.pk])[requirement.pk]
        }
    )
    if InheritanceOptOut.objects.filter(
        portfolio_item_id__in=above | {item.pk},
        state__in=[DecisionState.PROPOSED, DecisionState.APPROVED],
        ended_at__isnull=True,
        **subjects,
    ).exists():
        raise ValidationError("There is already an opt-out for this.")
    opt_out = InheritanceOptOut.objects.create(
        portfolio_item=item,
        control=control,
        requirement=requirement,
        reason=reason.strip(),
        submitted_by=actor.user,
        submitted_at=timezone.now(),
    )
    add_activity(
        control or requirement,
        actor,
        Kind.REQUESTED,
        text=reason.strip(),
        details={"change": "opt-out", "item": item.name},
    )
    return opt_out


@transaction.atomic
def decide_opt_out(
    opt_out: InheritanceOptOut, approve: bool, actor, *, override_reason="", comment=""
) -> InheritanceOptOut:
    opt_out = InheritanceOptOut.objects.select_for_update().get(pk=opt_out.pk)
    _refuse_decided(opt_out)
    _sign(
        opt_out,
        actor.user,
        opt_out.portfolio_item_id,
        DecisionState.APPROVED if approve else DecisionState.REJECTED,
        override_reason=override_reason,
        comment=comment,
    )
    add_activity(
        opt_out.control or opt_out.requirement,
        actor,
        Kind.DECIDED,
        text=comment,
        details={
            "change": "opt-out",
            "approved": approve,
            "item": opt_out.portfolio_item.name,
        },
    )
    return opt_out


@transaction.atomic
def end_opt_out(opt_out: InheritanceOptOut, actor) -> InheritanceOptOut:
    """Opt back in. No approval: it only makes the item stricter."""
    if opt_out.state != DecisionState.APPROVED or opt_out.ended_at:
        raise ValidationError("This opt-out is not in effect.")
    opt_out.ended_at = timezone.now()
    opt_out.ended_by = actor.user
    opt_out.save(update_fields=["ended_at", "ended_by", "updated_at"])
    add_activity(
        opt_out.control or opt_out.requirement,
        actor,
        Kind.REOPENED,
        details={"change": "opt-out", "item": opt_out.portfolio_item.name},
    )
    return opt_out
