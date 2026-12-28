"""What a threat model's Overview shows, and what is listed before signing it.

Every figure is worked out from the rows. Set-aside threats stay visible next
to the others, so accepting an Exposed threat can't make a model look better.
"""

from collections import Counter
from dataclasses import dataclass, field
from datetime import timedelta

from django.utils import timezone

from apps.controls.models import STOPPED_STATUSES
from apps.controls.services import links_no_longer_inherited
from apps.controls.status import FAILING, NOT_CHECKED, VERIFIED, control_states
from apps.controls.status import threat_statuses as statuses_of
from apps.packs.models import LibraryPack
from apps.packs.placement import packs_of_item
from apps.threats.models import (
    ACTIVE_TRIAGE_STATUSES,
    CountermeasureLibraryThreat,
    InstanceThreat,
    InstanceThreatTarget,
    ThreatControlLink,
    TriageStatus,
)
from apps.threats.suggestions import ThreatSuggestions, entry_key

from .models import Assumption

HIGH_SEVERITIES = ("critical", "high")
ASSUMPTION_IS_OLD_AFTER = timedelta(days=180)


@dataclass
class ModelFacts:
    """The rows behind an Overview, read once."""

    threat_model: object
    threats: list = field(init=False)
    statuses: dict = field(init=False)
    links: list = field(init=False)
    controls: dict = field(init=False)
    verification: dict = field(init=False)

    def __post_init__(self):
        self.threats = list(
            InstanceThreat.objects.filter(threat_model=self.threat_model)
            .select_related("threat_library__source_pack")
            .order_by("number")
        )
        self.statuses = statuses_of([threat.pk for threat in self.threats])
        self.links = list(
            ThreatControlLink.objects.filter(
                threat__threat_model=self.threat_model
            ).select_related(
                "control__countermeasure_library__source_pack",
                "threat__threat_library__source_pack",
            )
        )
        self.controls = {link.control_id: link.control for link in self.links}
        states = control_states(self.controls)
        self.verification = {
            control_id: states[control_id].verification for control_id in self.controls
        }

    @property
    def active(self) -> list:
        return [
            threat
            for threat in self.threats
            if threat.triage_status in ACTIVE_TRIAGE_STATUSES
        ]

    @property
    def set_aside(self) -> list:
        return [
            threat
            for threat in self.threats
            if threat.triage_status not in ACTIVE_TRIAGE_STATUSES
        ]

    def controls_that_are(self, verification) -> list:
        return sorted(
            (
                control
                for control_id, control in self.controls.items()
                if self.verification[control_id] == verification
            ),
            key=lambda control: control.number,
        )


def threat_counts(facts: ModelFacts) -> dict:
    counted = Counter(facts.statuses[threat.pk] for threat in facts.active)
    return {
        "total": len(facts.threats),
        "exposed": counted["exposed"],
        "being_addressed": counted["being-addressed"],
        "mitigated": counted["mitigated"],
        "set_aside": len(facts.set_aside),
        "set_aside_high": sum(
            threat.shown_severity in HIGH_SEVERITIES for threat in facts.set_aside
        ),
    }


def _percentage(numerator, denominator) -> int:
    return round(numerator / denominator * 100) if denominator else 0


def _counted(entry_id, label, count, noun, *, checked=None) -> dict:
    return {
        "id": entry_id,
        "label": label,
        "checked": count > 0 if checked is None else checked,
        "count": count,
        "count_label": f"{count} {noun}{'' if count == 1 else 's'}",
    }


def completion_status(facts: ModelFacts) -> dict:
    """ "Did we do a good job?"."""
    threat_model = facts.threat_model
    components = list(threat_model.components.values_list("pk", "category"))
    component_ids = [component_id for component_id, _ in components]
    flow_ids = list(threat_model.flows.values_list("pk", flat=True))
    active_ids = [threat.pk for threat in facts.active]
    targets = InstanceThreatTarget.objects.filter(threat_id__in=active_ids)
    covered = (
        targets.filter(component_id__in=component_ids)
        .values("component_id")
        .distinct()
        .count()
        + targets.filter(flow_id__in=flow_ids).values("flow_id").distinct().count()
    )
    with_control = {
        link.threat_id
        for link in facts.links
        if link.control.status not in STOPPED_STATUSES
    } & set(active_ids)
    in_use = [
        control
        for control in facts.controls.values()
        if control.status not in STOPPED_STATUSES
    ]
    bars = (
        (
            "threats_linked_targets",
            "Threats linked to components and flows",
            covered,
            len(component_ids) + len(flow_ids),
        ),
        ("controls_assigned", "Controls assigned", len(with_control), len(active_ids)),
        (
            "owners_assigned",
            "Owners assigned",
            sum(bool(control.owner_id or control.owner_name) for control in in_use),
            len(in_use),
        ),
        (
            "controls_verified",
            "Controls verified",
            sum(facts.verification[control.pk] == VERIFIED for control in in_use),
            len(in_use),
        ),
    )
    return {
        "system_definition": [
            _counted(
                "assets_defined",
                "Data assets defined",
                threat_model.data_assets.count(),
                "Asset",
            ),
            _counted(
                "components_identified",
                "Components identified",
                len(components),
                "Component",
                checked=any(
                    category in ("process", "datastore", None, "")
                    for _, category in components
                ),
            ),
            _counted(
                "trust_boundaries_identified",
                "Zones and boundaries identified",
                threat_model.zones.count(),
                "Zone",
            ),
            _counted("data_flows_defined", "Flows defined", len(flow_ids), "Flow"),
        ],
        "coverage": [
            {
                "id": entry_id,
                "label": label,
                "numerator": numerator,
                "denominator": denominator,
                "percentage": _percentage(numerator, denominator),
            }
            for entry_id, label, numerator, denominator in bars
        ],
        "quality_signals": pack_cross_check(facts),
        "assumptions": _assumption_counts(threat_model),
    }


def _assumption_counts(threat_model) -> dict:
    assumptions = Assumption.objects.filter(blueprint__threat_model=threat_model)
    return {
        "total": assumptions.count(),
        "unverified": assumptions.filter(
            validity__in=[Assumption.Validity.UNVERIFIED, Assumption.Validity.UNKNOWN]
        ).count(),
    }


def _signal(entry_id, flagged, ok_label, singular, plural, rest) -> dict:
    noun = singular if len(flagged) == 1 else plural
    return {
        "id": entry_id,
        "status": "warning" if flagged else "ok",
        "ok_label": ok_label,
        "warning_label": f"{len(flagged)} {noun} {rest}",
        "flagged_items": flagged,
    }


def pack_cross_check(facts: ModelFacts) -> list[dict]:
    """Compares the model with the component packs its item uses. Empty without."""
    threat_model = facts.threat_model
    packs = {
        slug: pack
        for slug, pack in packs_of_item(threat_model.portfolio_item_id).items()
        if pack.pack_type == LibraryPack.PackType.COMPONENTS
    }
    if not packs:
        return []
    # A drawn system or subsystem is a boundary, not a technology, so no pack
    # can describe it.
    components = [
        {"id": component.pk, "name": component.name, "detail": "Not in a pack"}
        for component in threat_model.components.exclude(
            kind__in=("system", "subsystem")
        ).select_related("component_library__source_pack")
        if component.component_library is None
        or component.component_library.source_pack.slug not in packs
    ]
    suggestions = ThreatSuggestions(threat_model)
    fitting: dict = {}
    threats = []
    rows = InstanceThreatTarget.objects.filter(
        threat_id__in=[threat.pk for threat in facts.active]
    ).select_related(
        "component__component_library__source_pack",
        "flow__source_component__component_library__source_pack",
        "flow__dest_component__component_library__source_pack",
    )
    by_threat: dict[int, list] = {}
    for row in rows:
        by_threat.setdefault(row.threat_id, []).append(row)
    for threat in facts.active:
        if threat.threat_library is None:
            threats.append(
                {"id": threat.pk, "name": str(threat), "detail": "Custom threat"}
            )
            continue
        for row in by_threat.get(threat.pk, []):
            kind = row.target_kind
            if kind not in ("component", "flow"):
                continue
            target = getattr(row, kind)
            if (kind, target.pk) not in fitting:
                fitting[kind, target.pk] = set(suggestions.matching(kind, target))
            if entry_key(threat.threat_library) not in fitting[kind, target.pk]:
                threats.append(
                    {
                        "id": threat.pk,
                        "name": str(threat),
                        "detail": f"{kind.capitalize()}: {target}",
                    }
                )
    known_pairs = {
        (entry_key(link.threat_library), entry_key(link.countermeasure_library))
        for link in CountermeasureLibraryThreat.objects.filter(
            source_pack__in=packs.values()
        ).select_related(
            "threat_library__source_pack", "countermeasure_library__source_pack"
        )
    }
    controls = [
        {"id": link.control_id, "name": str(link.control), "detail": str(link.threat)}
        for link in facts.links
        if link.threat.threat_library_id
        and link.control.countermeasure_library_id
        and (
            entry_key(link.threat.threat_library),
            entry_key(link.control.countermeasure_library),
        )
        not in known_pairs
    ]
    return [
        _signal(
            "components_not_in_pack",
            components,
            "All components match the item's library packs",
            "component",
            "components",
            "not in any of the item's library packs",
        ),
        _signal(
            "threats_not_in_pack",
            threats,
            "All threats match the item's library packs",
            "threat",
            "threats",
            "not linked in the item's library packs",
        ),
        _signal(
            "controls_not_in_pack",
            controls,
            "All controls match the item's library packs",
            "control",
            "controls",
            "not linked in the item's library packs",
        ),
    ]


def _row(kind, effect, count, message, **names) -> dict:
    return {
        "kind": kind,
        "effect": effect,
        "count": count,
        "message": message,
        "threats": names.get("threats", []),
        "controls": names.get("controls", []),
    }


def _named(rows) -> list[dict]:
    return [
        {"id": row.pk, "display_number": row.display_number, "name": row.name}
        for row in rows
    ]


def _plural(count, singular, plural) -> str:
    return f"{count} {singular if count == 1 else plural}"


def checks(facts: ModelFacts) -> list[dict]:
    """What is listed when someone signs, and what "Needs attention" shows.

    ``effect``: ``blocks`` stops a version, ``listed`` asks for a decision,
    ``info`` is only told.
    """
    found = []

    def threats(kind, effect, rows, singular, plural):
        if rows:
            found.append(
                _row(
                    kind,
                    effect,
                    len(rows),
                    _plural(len(rows), singular, plural),
                    threats=_named(rows),
                )
            )

    threats(
        "no-rationale",
        "blocks",
        [threat for threat in facts.set_aside if not threat.decision_rationale.strip()],
        "threat is set aside without a reason",
        "threats are set aside without a reason",
    )
    threats(
        "not-rated",
        "listed",
        [threat for threat in facts.active if not threat.shown_severity],
        "threat has no severity",
        "threats have no severity",
    )
    threats(
        "not-triaged",
        "listed",
        [t for t in facts.active if t.triage_status == TriageStatus.OPEN],
        "threat is not triaged yet",
        "threats are not triaged yet",
    )
    threats(
        "exposed",
        "listed",
        [threat for threat in facts.active if facts.statuses[threat.pk] == "exposed"],
        "threat is Exposed",
        "threats are Exposed",
    )
    threats(
        "type-changed",
        "listed",
        [threat for threat in facts.threats if threat.flagged_at is not None],
        "threat no longer matches its component",
        "threats no longer match their component",
    )
    for kind, effect, verification, singular, plural in (
        ("failing", "listed", FAILING, "control is Failing", "controls are Failing"),
        (
            "not-checked",
            "info",
            NOT_CHECKED,
            "control is Not checked",
            "controls are Not checked",
        ),
    ):
        controls = facts.controls_that_are(verification)
        if controls:
            found.append(
                _row(
                    kind,
                    effect,
                    len(controls),
                    _plural(len(controls), singular, plural),
                    controls=_named(controls),
                )
            )
    lost = [
        link
        for link in links_no_longer_inherited([facts.threat_model.portfolio_item_id])
        if link.threat.threat_model_id == facts.threat_model.pk
    ]
    if lost:
        found.append(
            _row(
                "no-longer-inherited",
                "listed",
                len(lost),
                _plural(
                    len(lost),
                    "threat is linked to a control this item no longer inherits",
                    "threats are linked to controls this item no longer inherits",
                ),
                threats=_named([link.threat for link in lost]),
                controls=_named(
                    {link.control.pk: link.control for link in lost}.values()
                ),
            )
        )
    found += _open_assumptions(facts.threat_model)
    waiting = sum(
        len(suggested)
        for by_target in ThreatSuggestions(facts.threat_model)
        .for_all_targets()
        .values()
        for suggested in by_target.values()
    )
    if waiting:
        found.append(
            _row(
                "suggested",
                "info",
                waiting,
                _plural(waiting, "suggested threat", "suggested threats")
                + " not looked at",
            )
        )
    order = {"blocks": 0, "listed": 1, "info": 2}
    return sorted(found, key=lambda row: order[row["effect"]])


def _open_assumptions(threat_model) -> list[dict]:
    """Assumptions nobody verified, or verified long ago."""
    now = timezone.now()
    ages = [
        age
        for assumption in Assumption.objects.filter(
            blueprint__threat_model=threat_model
        ).exclude(validity=Assumption.Validity.INVALID)
        for age in [now - (assumption.validation_date or assumption.created_at)]
        if assumption.validity != Assumption.Validity.VERIFIED
        or age >= ASSUMPTION_IS_OLD_AFTER
    ]
    if not ages:
        return []
    message = _plural(len(ages), "assumption", "assumptions") + " not validated"
    if max(ages) >= ASSUMPTION_IS_OLD_AFTER:
        message += f" in {max(ages).days} days"
    return [_row("open-assumptions", "listed", len(ages), message)]


def set_aside_table(facts: ModelFacts) -> list[dict]:
    return [
        {
            "id": threat.pk,
            "display_number": threat.display_number,
            "name": threat.name,
            "severity": threat.shown_severity,
            "decision": threat.triage_status,
            "reason": threat.decision_rationale,
        }
        for threat in facts.set_aside
    ]


def build_overview(threat_model) -> dict:
    facts = ModelFacts(threat_model)
    return {
        "threat_counts": threat_counts(facts),
        "completion_status": completion_status(facts),
        "needs_attention": [
            row for row in checks(facts) if row["effect"] in ("blocks", "listed")
        ],
    }
