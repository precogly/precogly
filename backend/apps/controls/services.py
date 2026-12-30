"""Controls: creating them, linking threats to them, and their status.

A control belongs to a portfolio item. Before one is made from a library
countermeasure, Precogly looks for one that is already there: that one check
(``find_control``) serves the library, "+ Control", suggestions, imports and
the API.
"""

from dataclasses import dataclass

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.organizations.access import record_access_change
from apps.organizations.models import AccessChange
from apps.organizations.trees import ids_above, path_to
from apps.systems.models import PortfolioItem
from apps.threat_models.changes import (
    log_change,
    log_control_change,
    mark_control_edited,
)
from apps.threats.models import (
    CountermeasureLibrary,
    ThreatControlLink,
    ThreatControlTarget,
)

from .activity import Kind, add_activity, save_edits
from .library_links import link_new_control, links_made_by_hand
from .models import (
    STOPPED_STATUSES,
    ChangeRequest,
    Control,
    ControlStatus,
    DecisionState,
    EvidenceRecord,
)
from .status import controls_available_to

# Where nobody has committed to the control yet, so it may stop without approval.
UNCOMMITTED_STATUSES = (ControlStatus.RECOMMENDED, ControlStatus.PROPOSED)
STATUS_WORDS = dict(ControlStatus.choices)


def available_controls(item_id):
    """The item's own and inherited controls, minus the ones it opted out of."""
    return Control.objects.filter(pk__in=controls_available_to(item_id))


def find_control(
    item: PortfolioItem, countermeasure: CountermeasureLibrary
) -> Control | None:
    """A control from the same countermeasure, in any version of its pack: the
    item's own first, then the nearest ancestor's. It may be a stopped one."""
    found = available_controls(item.pk).filter(
        countermeasure_library__slug=countermeasure.slug,
        countermeasure_library__source_pack__slug=countermeasure.source_pack.slug,
    )
    distance = {
        ancestor.pk: steps for steps, ancestor in enumerate(reversed(path_to(item)))
    }
    return min(
        found,
        key=lambda control: (
            control.status in STOPPED_STATUSES,
            distance[control.portfolio_item_id],
            control.number,
        ),
        default=None,
    )


@transaction.atomic
def create_control(
    item: PortfolioItem,
    actor,
    *,
    countermeasure_library: CountermeasureLibrary | None = None,
    **values,
) -> Control:
    """Make a control on an item. Name, description and category come from the
    countermeasure unless given."""
    library = countermeasure_library
    if library is not None:
        values = {
            "name": library.name,
            "description": library.description,
            "category": library.category,
            **{
                name: value for name, value in values.items() if value not in ("", None)
            },
        }
    control = Control.objects.create(
        portfolio_item=item,
        organization_id=item.organization_id,
        countermeasure_library=library,
        **values,
    )
    add_activity(
        control,
        actor,
        Kind.CREATED,
        details={"status": control.status, "item": item.name},
    )
    link_new_control(control)
    return control


@dataclass(frozen=True)
class ControlChoice:
    control: Control
    created: bool


def control_from_countermeasure(
    item, countermeasure, actor, *, separate=False, reopen=False, **values
) -> ControlChoice:
    """The control for a countermeasure: the one that is there, or a new one.

    ``separate`` asks for a second one on purpose. A rejected or decommissioned
    control comes back only when a person asks to ``reopen`` it.
    """
    existing = None if separate else find_control(item, countermeasure)
    if existing is None:
        return ControlChoice(
            create_control(
                item, actor, countermeasure_library=countermeasure, **values
            ),
            True,
        )
    if existing.status in STOPPED_STATUSES:
        if not reopen:
            raise ValidationError(
                {
                    "existing_control": f"{existing.display_number} {existing.name} "
                    f"was {STATUS_WORDS[existing.status].lower()}. Reopen it, or ask "
                    "for a separate control."
                }
            )
        change_status(existing, ControlStatus.PROPOSED, actor, reason="Reopened")
    return ControlChoice(existing, False)


# ---------------------------------------------------------------------------
# Status
# ---------------------------------------------------------------------------


def has_reviewed_evidence(control) -> bool:
    return control.evidence_targets.filter(
        record__state=EvidenceRecord.State.REVIEWED
    ).exists()


def stopping_needs_approval(control) -> bool:
    """Someone counts on it, or it has a result that must not disappear."""
    return control.status not in UNCOMMITTED_STATUSES or has_reviewed_evidence(control)


@transaction.atomic
def change_status(control, status, actor, *, reason="") -> ChangeRequest | None:
    """Set the implementation status. It is never proof.

    Rejecting and decommissioning need a reason, and approval once someone
    committed to the control: then nothing changes, and the waiting
    ``ChangeRequest`` is returned.
    """
    control = Control.objects.select_for_update().get(pk=control.pk)
    if status == control.status:
        return None
    if status in STOPPED_STATUSES and control.status not in STOPPED_STATUSES:
        if not reason.strip():
            raise ValidationError({"reason": "Give a reason."})
        if stopping_needs_approval(control):
            from .decisions import request_change

            change = (
                ChangeRequest.Change.REJECT
                if status == ControlStatus.REJECTED
                else ChangeRequest.Change.DECOMMISSION
            )
            return request_change(change, actor, reason=reason, control=control)
    apply_status(control, status, actor, reason=reason)
    return None


def apply_status(control, status, actor, *, reason="") -> None:
    before = control.status
    if before == ControlStatus.IMPLEMENTED:
        # Earlier passes no longer count: a rebuilt control needs new proof.
        control.left_implemented_at = timezone.now()
    control.status = status
    control.save(update_fields=["status", "left_implemented_at", "updated_at"])
    add_activity(
        control,
        actor,
        Kind.STATUS_CHANGED,
        text=reason.strip(),
        details={"status": {"from": before, "to": status}},
    )
    log_control_change(
        control,
        actor,
        f"changed {control.display_number} from {STATUS_WORDS[before]} to "
        f"{STATUS_WORDS[status]}",
    )


@transaction.atomic
def update_control(control, values: dict, actor) -> dict:
    changed = save_edits(control, values, actor)
    if changed:
        mark_control_edited(control)
    return changed


@transaction.atomic
def delete_control(control, actor) -> None:
    """A control with a reviewed result stays, so a failure can't disappear."""
    if has_reviewed_evidence(control):
        raise ValidationError(
            f"{control.display_number} has reviewed evidence, so it can't be deleted. "
            "Decommission it instead."
        )
    if control.evidence_targets.filter(record__plan__isnull=False).exists():
        raise ValidationError(
            f"{control.display_number} is in a verification plan. Remove its test first."
        )
    log_control_change(
        control, actor, f"deleted {control.display_number} {control.name}"
    )
    # Its Activity goes with it.
    record_access_change(
        AccessChange.Kind.CONTROL,
        changed_by=actor.user,
        item=control.portfolio_item,
        before={"name": f"{control.display_number} {control.name}"},
    )
    # Its evidence only describes this control, and nobody reviewed it.
    records = EvidenceRecord.objects.filter(
        targets__control=control, plan__isnull=True
    ).distinct()
    only_this = [record.pk for record in records if record.targets.count() == 1]
    EvidenceRecord.objects.filter(pk__in=only_this).delete()
    control.delete()


# ---------------------------------------------------------------------------
# Threat links
# ---------------------------------------------------------------------------


def _refuse_outside_model(threat, rows, noun) -> None:
    for row in rows:
        if row.blueprint.threat_model_id != threat.threat_model_id:
            raise ValidationError(f"This {noun} is not in the threat's threat model.")


def _target_key(row) -> tuple[str, int]:
    from apps.threats.services import target_kind_of

    return target_kind_of(row), row.pk


def set_link_targets(link: ThreatControlLink, targets) -> None:
    """Where the control applies for this threat. All of its places, or none
    given, means everywhere the threat is, and is stored as no rows."""
    threat_places = {
        (row.target_kind, row.target_id) for row in link.threat.targets.all()
    }
    wanted = {_target_key(target): target for target in targets}
    if set(wanted) - threat_places:
        raise ValidationError("A control applies only where its threat does.")
    if set(wanted) == threat_places:
        wanted = {}
    link.targets.all().delete()
    for position, ((kind, _), target) in enumerate(wanted.items()):
        ThreatControlTarget.objects.create(
            link=link, display_order=position, **{kind: target}
        )


def set_link_components(link: ThreatControlLink, components) -> None:
    components = list(components)
    _refuse_outside_model(link.threat, components, "component")
    link.implemented_by.set(components)


@transaction.atomic
def link_control(
    threat, control, actor, *, targets=(), implemented_by=(), log=True
) -> tuple[ThreatControlLink, bool]:
    """This control mitigates this threat. An import writes one line to the
    model's change log itself, so it passes ``log=False``."""
    from .requirements import follow_threat

    item_id = threat.threat_model.portfolio_item_id
    link = ThreatControlLink.objects.filter(threat=threat, control=control).first()
    if link is None and not available_controls(item_id).filter(pk=control.pk).exists():
        raise ValidationError(
            f"{control.display_number} is not available to this portfolio item."
        )
    created = link is None
    if created:
        link = ThreatControlLink.objects.create(
            threat=threat, control=control, display_order=threat.control_links.count()
        )
        if log:
            log_change(
                threat.threat_model_id,
                actor,
                f"added {control.display_number} to {threat.display_number}",
                object_type="threat",
                object_label=str(threat),
            )
        add_activity(
            control,
            actor,
            Kind.LINKED,
            text=f"{threat.display_number} · {threat.threat_model.name}",
        )
    if created or targets:
        set_link_targets(link, targets)
    if implemented_by:
        set_link_components(link, implemented_by)
    follow_threat(threat, actor)
    return link, created


@transaction.atomic
def unlink_control(link: ThreatControlLink, actor) -> None:
    """The control stays on its item: a person chose it."""
    from .requirements import follow_threat

    threat, control = link.threat, link.control
    link.delete()
    log_change(
        threat.threat_model_id,
        actor,
        f"removed {control.display_number} from {threat.display_number}",
        object_type="threat",
        object_label=str(threat),
    )
    add_activity(
        control,
        actor,
        Kind.UNLINKED,
        text=f"{threat.display_number} · {threat.threat_model.name}",
    )
    follow_threat(threat, actor)


def why_control_stays(link: ThreatControlLink, *, may_delete: bool) -> str:
    """Why the control stays when it comes off this threat. Empty when nothing
    else needs it, so it can be deleted with it."""
    from apps.risks.models import RiskAssessmentTrigger

    control, threat_model = link.control, link.threat.threat_model
    stays = f"It stays on {control.portfolio_item.name}."
    if control.portfolio_item_id != threat_model.portfolio_item_id or not may_delete:
        return stays
    others = ThreatControlLink.objects.filter(control=control).exclude(pk=link.pk)
    here = [
        other.threat.display_number
        for other in others.filter(threat__threat_model=threat_model)
        .select_related("threat")
        .order_by("threat__number")
    ]
    if here:
        verb = "uses" if len(here) == 1 else "use"
        return f"{', '.join(here)} still {verb} it."
    if others.exists():
        return "Another threat model still uses it."
    if control.evidence_targets.filter(record__plan__isnull=False).exists():
        return f"It is in a verification plan. {stays}"
    if control.evidence_targets.exists():
        return f"It has evidence. {stays}"
    if (
        links_made_by_hand(control).exists()
        or control.requirement_links.filter(from_threat=True)
        .exclude(requirement__source_threat=link.threat)
        .exists()
    ):
        return "A requirement still uses it."
    if (
        control.risk_response_links.exists()
        or RiskAssessmentTrigger.objects.filter(control=control).exists()
    ):
        return "A risk still uses it."
    if (
        control.opt_outs.filter(ended_at=None)
        .exclude(state=DecisionState.REJECTED)
        .exists()
        or control.change_requests.filter(state=DecisionState.PROPOSED).exists()
    ):
        return f"An approval depends on it. {stays}"
    return ""


@transaction.atomic
def remove_from_threat(link, actor, *, and_delete: bool, may_delete: bool) -> dict:
    """Take a control off a threat. ``and_delete`` also deletes it, but only
    while nothing else needs it."""
    control = Control.objects.select_for_update().get(pk=link.control_id)
    stays_because = why_control_stays(link, may_delete=may_delete)
    deletes = and_delete and not stays_because
    unlink_control(link, actor)
    if deletes:
        delete_control(control, actor)
    elif not stays_because:
        stays_because = (
            f"Nothing uses it now. It stays on {control.portfolio_item.name} "
            "until someone deletes it."
        )
    return {"control_deleted": deletes, "stays_because": stays_because}


def links_no_longer_inherited(item_ids):
    """Links from an item's threats to controls it no longer inherits, kept
    after a move and flagged for someone to relink or remove."""
    links = ThreatControlLink.objects.filter(
        threat__threat_model__portfolio_item_id__in=item_ids,
        threat__threat_model__retired_at__isnull=True,
    ).select_related("control__portfolio_item", "threat__threat_model")
    ancestors = {}
    lost = []
    for link in links:
        item_id = link.threat.threat_model.portfolio_item_id
        if item_id not in ancestors:
            ancestors[item_id] = ids_above(PortfolioItem, item_id)
        if link.control.portfolio_item_id not in ancestors[item_id]:
            lost.append(link)
    return lost
