"""Threats: creating them, where they apply, triage, and what they link to.

A *target* is a component, flow, zone or boundary. A threat has one or many, or
none when it applies to the whole system.
"""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.core.scope import belongs_to_threat_model
from apps.systems.models import Boundary, Flow, OrgsystemComponent, Zone
from apps.threat_models.changes import log_change, mark_edited
from apps.threat_models.numbering import allocate_threat_numbers

from .models import (
    InstanceThreat,
    InstanceThreatTarget,
    InstanceThreatTaxonomyEntry,
    Severity,
    TaxonomyEntry,
    ThreatModelVulnerability,
    ThreatSourceLink,
    TriageStatus,
)

TARGET_MODELS = {
    "component": OrgsystemComponent,
    "flow": Flow,
    "zone": Zone,
    "boundary": Boundary,
}


class TargetError(ValueError):
    """A target list that would leave a threat in an invalid state."""


def target_kind_of(row) -> str:
    for kind, model in TARGET_MODELS.items():
        if isinstance(row, model):
            return kind
    raise TypeError(f"not a target: {row!r}")


def resolve_target(kind: str, target_id, threat_model):
    """The target row of ``kind`` with ``target_id`` inside ``threat_model``, or None."""
    model = TARGET_MODELS.get(kind)
    if model is None:
        return None
    return model.objects.filter(
        id=target_id, blueprint__threat_model=threat_model
    ).first()


def _log_threat(threat, actor, summary) -> None:
    log_change(
        threat.threat_model_id,
        actor,
        summary,
        object_type="threat",
        object_label=str(threat),
    )


def _severity_word(severity) -> str:
    return dict(Severity.choices).get(severity, "Not rated")


# ---------------------------------------------------------------------------
# Targets
# ---------------------------------------------------------------------------


def set_targets(threat, targets, *, whole_system=False) -> None:
    """Replace a threat's targets.

    Adds the new rows before removing the old ones, so an edit never passes
    through zero targets, which the deletion rule would read as "delete me".
    An empty list is accepted only together with ``whole_system=True``; then
    the flag is saved first and the rows removed second.
    """
    targets = list(targets)
    if targets and whole_system:
        raise TargetError("A threat to the whole system has no targets.")
    if not targets and not whole_system:
        raise TargetError("Choose where the threat applies, or the whole system.")
    for target in targets:
        if not belongs_to_threat_model(target, threat.threat_model_id):
            raise TargetError(
                f"{target_kind_of(target)} {target.pk} is not in this threat model."
            )

    with transaction.atomic():
        if threat.whole_system != whole_system:
            threat.whole_system = whole_system
            threat.save(update_fields=["whole_system", "updated_at"])
        wanted = {(target_kind_of(target), target.pk) for target in targets}
        existing = {
            (row.target_kind, row.target_id): row for row in threat.targets.all()
        }
        for position, target in enumerate(targets):
            key = (target_kind_of(target), target.pk)
            row = existing.get(key)
            if row is None:
                InstanceThreatTarget.objects.create(
                    threat=threat, display_order=position, **{key[0]: target}
                )
            elif row.display_order != position:
                row.display_order = position
                row.save(update_fields=["display_order"])
        _narrow_control_links(threat, wanted)
        for key, row in existing.items():
            if key not in wanted:
                row.delete()


def _narrow_control_links(threat, wanted) -> None:
    """A control applies only where its threat does."""
    for link in threat.control_links.prefetch_related("targets"):
        for row in link.targets.all():
            if (row.target_kind, row.target_id) not in wanted:
                row.delete()


def _going(prefix="", **row_ids) -> Q:
    """What a delete takes along: a component's flows, a zone's boundaries."""
    component_ids = list(row_ids.get("component_ids", ()))
    flow_ids = list(row_ids.get("flow_ids", ()))
    zone_ids = list(row_ids.get("zone_ids", ()))
    boundary_ids = list(row_ids.get("boundary_ids", ()))
    conditions = {
        "component_id__in": component_ids,
        "flow_id__in": flow_ids,
        "flow__source_component_id__in": component_ids,
        "flow__dest_component_id__in": component_ids,
        "zone_id__in": zone_ids,
        "boundary_id__in": boundary_ids,
        "boundary__zone_a_id__in": zone_ids,
        "boundary__zone_b_id__in": zone_ids,
    }
    going = Q()
    for lookup, ids in conditions.items():
        going |= Q(**{f"{prefix}{lookup}": ids})
    return going


def threats_going_with(**row_ids):
    """The threats that lose their last target when these rows are deleted
    (``component_ids``, ``flow_ids``, ``zone_ids``, ``boundary_ids``)."""
    losing = InstanceThreatTarget.objects.filter(_going(**row_ids))
    candidates = set(losing.values_list("threat_id", flat=True))
    staying = set(
        InstanceThreatTarget.objects.filter(threat_id__in=candidates)
        .exclude(pk__in=losing.values("pk"))
        .values_list("threat_id", flat=True)
    )
    return InstanceThreat.objects.filter(
        pk__in=candidates - staying, whole_system=False
    ).order_by("number")


def before_deleting_rows(threat_model_id, actor, **row_ids) -> dict:
    """What to tell the person who deletes these rows, worked out before the
    delete: the threats that go with them, the requirements that stay open, and
    the controls that lose the only place they were set to apply.

    The threats that go are logged, because nothing else keeps them.
    """
    from .models import ThreatControlTarget

    # The ids may come from a canvas, so another model's rows are left out.
    going_threats = list(
        threats_going_with(**row_ids).filter(threat_model_id=threat_model_id)
    )
    for threat in going_threats:
        _log_threat(
            threat,
            actor,
            f"deleted {threat.display_number} {threat.name}, with the part of the "
            "diagram it applied to",
        )
    losing = ThreatControlTarget.objects.filter(_going(**row_ids))
    candidates = set(losing.values_list("link_id", flat=True))
    staying = set(
        ThreatControlTarget.objects.filter(link_id__in=candidates)
        .exclude(pk__in=losing.values("pk"))
        .values_list("link_id", flat=True)
    )
    from .models import ThreatControlLink

    widened = (
        ThreatControlLink.objects.filter(
            pk__in=candidates - staying, threat__threat_model_id=threat_model_id
        )
        .exclude(threat__in=going_threats)
        .select_related("control", "threat")
    )
    return {
        "deleted_threats": [str(threat) for threat in going_threats],
        "requirements_left_open": requirements_left_by(going_threats, "deleted"),
        "warnings": [
            f"{link.control.display_number} now applies everywhere "
            f"{link.threat.display_number} does: the place it was set to is gone."
            for link in widened
        ],
    }


def requirements_left_by(threats, what_happened: str) -> list[dict]:
    """The open requirements of threats that go or are set aside, with a reason
    a person can close them with."""
    from apps.controls.requirements import left_open, open_requirements_of

    today = timezone.localdate()
    numbers = {threat.pk: threat.display_number for threat in threats}
    requirements = open_requirements_of(numbers)
    return left_open(
        requirements,
        lambda requirement: (
            f"{numbers[requirement.source_threat_id]} "
            f"{what_happened} on {today.day} {today:%b %Y}"
        ),
    )


# ---------------------------------------------------------------------------
# What a threat links to
# ---------------------------------------------------------------------------


def _refuse_outside(rows, belongs, noun) -> None:
    for row in rows:
        if not belongs(row):
            raise ValidationError(f"{noun} {row} is not part of this threat model.")


def set_taxonomy_entries(threat, entries) -> None:
    wanted = {entry.pk: entry for entry in entries}
    threat.taxonomy_links.exclude(taxonomy_entry_id__in=wanted).delete()
    existing = set(threat.taxonomy_links.values_list("taxonomy_entry_id", flat=True))
    InstanceThreatTaxonomyEntry.objects.bulk_create(
        [
            InstanceThreatTaxonomyEntry(threat=threat, taxonomy_entry=entry)
            for entry_id, entry in wanted.items()
            if entry_id not in existing
        ]
    )


def set_business_objectives(threat, objectives) -> None:
    """Objectives belong to the item, and apply to every item below it."""
    from apps.organizations.trees import ids_above
    from apps.systems.models import PortfolioItem

    above = ids_above(PortfolioItem, threat.threat_model.portfolio_item_id)
    _refuse_outside(
        objectives, lambda row: row.portfolio_item_id in above, "Business objective"
    )
    threat.business_objectives.set(objectives)


def set_data_at_stake(threat, data_assets) -> None:
    _refuse_outside(
        data_assets,
        lambda row: belongs_to_threat_model(row, threat.threat_model_id),
        "Data asset",
    )
    threat.data_at_stake.set(data_assets)


def set_threat_sources(threat, sources) -> None:
    """Replace the threat sources a threat cites (NIST SP 800-30 origins)."""
    wanted = {source.pk: source for source in sources}
    threat.source_links.exclude(source_id__in=list(wanted)).delete()
    existing = set(threat.source_links.values_list("source_id", flat=True))
    ThreatSourceLink.objects.bulk_create(
        [
            ThreatSourceLink(threat=threat, source=source)
            for source_id, source in wanted.items()
            if source_id not in existing
        ]
    )


def set_vulnerabilities(threat, entries) -> None:
    """The known vulnerabilities behind a threat. One the model already has is
    linked again, and one that loses its last threat goes."""
    kept = []
    for entry in entries:
        vulnerability_id = (entry.get("vulnerability_id") or "").strip()
        if not vulnerability_id:
            raise ValidationError({"vulnerabilities": "Each one needs an ID."})
        found, created = ThreatModelVulnerability.objects.get_or_create(
            threat_model_id=threat.threat_model_id,
            vulnerability_id=vulnerability_id,
            defaults={
                name: entry.get(name) or ""
                for name in ("description", "severity", "url")
            },
        )
        if not created:
            changed = {
                name: entry[name]
                for name in ("description", "severity", "url")
                if entry.get(name) is not None and entry[name] != getattr(found, name)
            }
            for name, value in changed.items():
                setattr(found, name, value)
            if changed:
                found.save()
        kept.append(found)
    threat.vulnerabilities.set(kept)
    ThreatModelVulnerability.objects.filter(
        threat_model_id=threat.threat_model_id, threats__isnull=True
    ).delete()


def set_abuse_cases(threat, abuse_cases) -> None:
    from apps.threat_models.use_cases import set_threat_abuse_cases

    _refuse_outside(
        abuse_cases,
        lambda row: belongs_to_threat_model(row, threat.threat_model_id),
        "Abuse case",
    )
    set_threat_abuse_cases(threat, abuse_cases)


LINK_SETTERS = {
    "abuse_cases": set_abuse_cases,
    "taxonomy_entries": set_taxonomy_entries,
    "business_objectives": set_business_objectives,
    "data_at_stake": set_data_at_stake,
    "threat_sources": set_threat_sources,
    "vulnerabilities": set_vulnerabilities,
}


def taxonomies_in_use(item_id) -> dict[tuple[str, str], TaxonomyEntry]:
    """The categories of the taxonomies set on an item or above it, by taxonomy
    slug and external id: the same category in every version of its pack."""
    from apps.packs.placement import packs_of_item

    return {
        (entry.taxonomy.slug, entry.external_id): entry
        for entry in TaxonomyEntry.objects.filter(
            taxonomy__source_pack__in=packs_of_item(item_id).values()
        ).select_related("taxonomy")
    }


def library_taxonomy_entries(threat_library, item_id) -> list[TaxonomyEntry]:
    """The tags a library threat brings to an item: only of taxonomies in use."""
    in_use = taxonomies_in_use(item_id)
    linked = TaxonomyEntry.objects.filter(
        threat_libraries__threat_library=threat_library
    ).values_list("taxonomy__slug", "external_id")
    return [in_use[key] for key in sorted(set(linked)) if key in in_use]


# ---------------------------------------------------------------------------
# Creating, editing and triaging
# ---------------------------------------------------------------------------


@transaction.atomic
def create_threat(
    threat_model,
    actor,
    *,
    targets=(),
    whole_system=False,
    threat_library=None,
    number=None,
    log=True,
    **fields,
) -> InstanceThreat:
    """Create one threat with its targets and its number.

    Name, description, taxonomies and severity start from the library entry
    unless given. A custom threat starts "Not rated".
    """
    from .suggestions import library_severity

    targets = list(targets)
    links = {name: fields.pop(name) for name in LINK_SETTERS if name in fields}
    if threat_library is not None:
        fields.setdefault("name", threat_library.name)
        fields.setdefault("description", threat_library.description)
        if "severity" not in fields:
            fields["severity"] = library_severity(threat_library, targets)
        if "taxonomy_entries" not in links:
            links["taxonomy_entries"] = library_taxonomy_entries(
                threat_library, threat_model.portfolio_item_id
            )
    if number is None:
        number = allocate_threat_numbers(threat_model.pk, 1)[0]
    threat = InstanceThreat.objects.create(
        threat_model=threat_model,
        number=number,
        whole_system=whole_system,
        threat_library=threat_library,
        **fields,
    )
    set_targets(threat, targets, whole_system=whole_system)
    for name, values in links.items():
        LINK_SETTERS[name](threat, values)
    if log:
        _log_threat(threat, actor, f"added {threat.display_number} {threat.name}")
    if threat.triage_status == TriageStatus.MITIGATE:
        from apps.controls.requirements import save_for_threat

        save_for_threat(threat, actor)
    return threat


@transaction.atomic
def edit_threat(threat, values: dict, actor) -> dict:
    """Save edits, and return what a triage did to the threat's requirement."""
    values = dict(values)
    if "triage_status" in values and threat.flagged_at is not None:
        # Keeping the same triage is an answer to "still relevant?" too.
        threat.flagged_at = None
        threat.save(update_fields=["flagged_at", "updated_at"])
    triage_status = values.pop("triage_status", threat.triage_status)
    rationale = values.pop("decision_rationale", None)
    targets = values.pop("targets", None)
    whole_system = values.pop("whole_system", None)
    links = {name: values.pop(name) for name in LINK_SETTERS if name in values}

    severity_before = threat.shown_severity
    changed = [name for name, value in values.items() if getattr(threat, name) != value]
    for name, value in values.items():
        setattr(threat, name, value)
    if changed:
        threat.save()
    if targets is not None or whole_system not in (None, threat.whole_system):
        set_targets(threat, targets or [], whole_system=bool(whole_system))
        changed.append("applies to")
    for name, linked in links.items():
        LINK_SETTERS[name](threat, linked)
        changed.append(name)
    if threat.shown_severity != severity_before:
        _log_threat(
            threat,
            actor,
            f"changed the severity of {threat.display_number} from "
            f"{_severity_word(severity_before)} to "
            f"{_severity_word(threat.shown_severity)}",
        )
    elif changed:
        mark_edited(threat.threat_model_id)
    return triage(threat, triage_status, rationale, actor)


@transaction.atomic
def triage(threat, status, rationale, actor) -> dict:
    """Decide what to do about a threat.

    The first Mitigate saves a requirement. Precogly never closes or reopens one
    by itself: the answer names the ones a person may want to.
    """
    from apps.controls.requirements import (
        follow_threat,
        left_open,
        open_requirements_of,
        save_for_threat,
    )

    before = threat.triage_status
    told = {
        "requirement_saved": None,
        "requirements_left_open": [],
        "requirements_closed": [],
    }
    fields = []
    if rationale is not None and rationale != threat.decision_rationale:
        threat.decision_rationale = rationale
        fields.append("decision_rationale")
    if status != before:
        threat.triage_status = status
        threat.flagged_at = None  # A person decided.
        fields += ["triage_status", "flagged_at"]
    if fields:
        threat.save(update_fields=[*fields, "updated_at"])
        words = dict(TriageStatus.choices)
        what = (
            f"triaged {threat.display_number} {words[status]}"
            if status != before
            else f"changed the reason for {threat.display_number}"
        )
        reason = (threat.decision_rationale or "").strip()
        _log_threat(threat, actor, f"{what}: {reason}" if reason else what)
    if status == before:
        return told
    if status == TriageStatus.MITIGATE:
        saved = save_for_threat(threat, actor)
        if saved is not None:
            told["requirement_saved"] = {"id": saved.pk, "code": saved.display_code}
        else:
            follow_threat(threat, actor)
            requirement = getattr(threat, "saved_requirement", None)
            if requirement is not None and requirement.is_closed:
                told["requirements_closed"] = left_open([requirement])
    elif before == TriageStatus.MITIGATE and open_requirements_of([threat.pk]):
        told["requirements_left_open"] = requirements_left_by(
            [threat], f"triaged {TriageStatus(status).label}"
        )
    return told


@transaction.atomic
def delete_threat(threat, actor) -> dict:
    """Delete a threat. Its controls stay, and so does its requirement: the
    answer names it, for a person to close."""
    told = {"requirements_left_open": requirements_left_by([threat], "deleted")}
    _log_threat(threat, actor, f"deleted {threat.display_number} {threat.name}")
    threat.delete()
    return told
