"""The figures of portfolio items, and what needs attention there.

Everything is worked out when it is read. A parent shows its own figures plus
those of every item under it, each threat and control counted once. An OU's
access decides who sees an item, not what the item adds up to.
"""

from collections import Counter
from dataclasses import dataclass, fields

from django.db import connection

from apps.controls.models import (
    ChangeRequest,
    Control,
    EvidenceRecord,
    InheritanceOptOut,
)
from apps.controls.services import links_no_longer_inherited
from apps.controls.status import (
    FAILING,
    NOT_CHECKED,
    RequirementState,
    requirement_states,
)
from apps.organizations.access import levels_by_item, risk_assessments_are_on
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.risks.models import RiskAssessment
from apps.threat_models.models import ThreatModel, ThreatModelVersion
from apps.threat_models.versions import sign_off_summaries

from .models import PortfolioItem

HIGH = ("critical", "high")


@dataclass
class Figures:
    """Counts that can be added up."""

    threats: int = 0
    exposed: int = 0
    being_addressed: int = 0
    mitigated: int = 0
    set_aside: int = 0
    set_aside_high: int = 0
    controls: int = 0
    controls_verified: int = 0
    controls_failing: int = 0
    controls_not_checked: int = 0
    requirements: int = 0
    requirements_met: int = 0
    requirements_failing: int = 0
    requirements_not_checked: int = 0
    requirements_no_control: int = 0

    def add(self, other: "Figures") -> None:
        for field in fields(self):
            setattr(
                self, field.name, getattr(self, field.name) + getattr(other, field.name)
            )

    def for_levels(self, levels) -> dict:
        """Grouped, without the areas the person can't read."""
        sees_threats = levels.on(Area.THREAT_MODELS) >= AccessLevel.READ
        sees_proof = levels.on(Area.VERIFICATIONS) >= AccessLevel.READ
        return {
            "threats": {
                "total": self.threats,
                "exposed": self.exposed,
                "being_addressed": self.being_addressed,
                "mitigated": self.mitigated,
                "set_aside": self.set_aside,
                "set_aside_high": self.set_aside_high,
            }
            if sees_threats
            else None,
            "controls": {
                "total": self.controls,
                "verified": self.controls_verified,
                "failing": self.controls_failing,
                "not_checked": self.controls_not_checked,
            }
            if sees_proof
            else None,
            "requirements": {
                "total": self.requirements,
                "met": self.requirements_met,
                "failing": self.requirements_failing,
                "not_checked": self.requirements_not_checked,
                "no_control": self.requirements_no_control,
            }
            if sees_proof
            else None,
        }


def _count(figures: Figures, prefix: str, status: str) -> None:
    name = f"{prefix}{status.replace('-', '_')}"
    setattr(figures, name, getattr(figures, name) + 1)


def _own_threats(own: dict[int, Figures]) -> None:
    from apps.threats.models import InstanceThreat
    from apps.threats.severity import shown_severity_expression

    severities = dict(
        InstanceThreat.objects.exclude(triage_status__in=("open", "mitigate"))
        .annotate(level=shown_severity_expression())
        .values_list("pk", "level")
    )
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT model.portfolio_item_id, status_threat.threat_id, "
            "       status_threat.status "
            "FROM status_threat JOIN threat_models_threatmodel model "
            "  ON model.id = status_threat.threat_model_id "
            "WHERE model.retired_at IS NULL AND model.portfolio_item_id = ANY (%s)",
            [list(own)],
        )
        for item_id, threat_id, status in cursor.fetchall():
            figures = own[item_id]
            if status is None:
                figures.set_aside += 1
                figures.set_aside_high += severities.get(threat_id) in HIGH
                continue
            figures.threats += 1
            _count(figures, "", status)


def _own_controls(own: dict[int, Figures]) -> None:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT item_id, verification, count(*) FROM status_control "
            "WHERE status NOT IN ('recommended', 'rejected', 'decommissioned') "
            "  AND item_id = ANY (%s) GROUP BY item_id, verification",
            [list(own)],
        )
        for item_id, verification, number in cursor.fetchall():
            own[item_id].controls += number
            name = f"controls_{verification.replace('-', '_')}"
            setattr(own[item_id], name, getattr(own[item_id], name) + number)


def _own_requirements(own: dict[int, Figures], working_items: set[int]) -> None:
    for state in requirement_states(working_items & set(own)):
        if state.status == "not-applicable":
            continue
        own[state.item_id].requirements += 1
        _count(own[state.item_id], "requirements_", state.status)


def items_with_work(parents: dict[int, int | None]) -> set[int]:
    """Items with work of their own. One that only groups others would show
    every requirement as "No control"."""
    groups = set(parents.values())
    return (
        {item_id for item_id in parents if item_id not in groups}
        | set(Control.objects.values_list("portfolio_item_id", flat=True))
        | set(
            ThreatModel.objects.filter(retired_at__isnull=True).values_list(
                "portfolio_item_id", flat=True
            )
        )
    )


@dataclass
class ItemFigures:
    own: Figures
    total: Figures
    has_own_work: bool
    children_with_work: int


def item_figures(item_ids=None) -> dict[int, ItemFigures]:
    """The figures of these items (every item without ``item_ids``)."""
    parents = dict(PortfolioItem.objects.values_list("pk", "parent_id"))
    wanted = set(parents) if item_ids is None else set(item_ids)
    lines = {item_id: _line_up(item_id, parents) for item_id in parents}
    needed = {item_id for item_id, line in lines.items() if not wanted.isdisjoint(line)}
    own = {item_id: Figures() for item_id in needed}
    working = items_with_work(parents)
    _own_threats(own)
    _own_controls(own)
    _own_requirements(own, working)
    found = {
        item_id: ItemFigures(own[item_id], Figures(), item_id in working, 0)
        for item_id in wanted
    }
    for item_id, figures in own.items():
        for above in lines[item_id]:
            if above in found:
                found[above].total.add(figures)
                if above != item_id and item_id in working:
                    found[above].children_with_work += 1
    return found


def _line_up(item_id, parents) -> list[int]:
    """The item and every item above it."""
    line = []
    while item_id is not None:
        line.append(item_id)
        item_id = parents[item_id]
    return line


def main_models(item_ids) -> dict[int, dict]:
    """The status of each item's main threat model."""
    models = list(
        ThreatModel.objects.filter(
            portfolio_item_id__in=item_ids, is_main=True, retired_at__isnull=True
        )
    )
    summaries = sign_off_summaries(models)
    return {
        model.portfolio_item_id: {
            "id": model.pk,
            "name": model.name,
            "sign_off": summaries[model.pk],
        }
        for model in models
    }


# ---------------------------------------------------------------------------
# What waits for a person
# ---------------------------------------------------------------------------


@dataclass
class Waiting:
    """What the person may approve, on some items."""

    versions: list
    evidence: list
    changes: list
    opt_outs: list
    assessments: list


def waiting_for(user, item_ids=None) -> Waiting:
    levels = levels_by_item(user)

    def approvable(area):
        return {
            item_id
            for item_id, level in levels.items()
            if level.on(area) >= AccessLevel.APPROVE
            and (item_ids is None or item_id in item_ids)
        }

    proof_items = approvable(Area.VERIFICATIONS)
    changes = ChangeRequest.objects.filter(state="proposed").select_related(
        "control__portfolio_item", "requirement__portfolio_item"
    )
    from apps.controls.decisions import item_of_change

    return Waiting(
        versions=list(
            ThreatModelVersion.objects.filter(
                state="in-review",
                threat_model__retired_at__isnull=True,
                threat_model__portfolio_item_id__in=approvable(Area.THREAT_MODELS),
            )
            .defer("document")
            .select_related("threat_model__portfolio_item")
        ),
        evidence=list(
            EvidenceRecord.objects.filter(
                state=EvidenceRecord.State.AWAITING_REVIEW,
                portfolio_item_id__in=proof_items,
            )
            .select_related("portfolio_item")
            .prefetch_related("targets__control", "targets__requirement__framework")
        ),
        changes=[change for change in changes if item_of_change(change) in proof_items],
        opt_outs=list(
            InheritanceOptOut.objects.filter(
                state="proposed", portfolio_item_id__in=proof_items
            ).select_related("portfolio_item", "control", "requirement__framework")
        ),
        assessments=list(
            RiskAssessment.objects.filter(
                status=RiskAssessment.Status.COMPLETED,
                portfolio_item_id__in=approvable(Area.RISK_ASSESSMENTS),
            )
            .defer("document")
            .select_related("portfolio_item")
        )
        if risk_assessments_are_on()
        else [],
    )


def _attention(kind, item, message, link) -> dict:
    return {
        "kind": kind,
        "item": item.pk,
        "item_name": item.name,
        "message": message,
        "link": link,
    }


def needs_attention(item, user) -> list[dict]:
    """What to do first on the item and those below it, worst first. Rows of an
    area the person can't read are left out."""
    from apps.organizations.trees import ids_below

    below = ids_below(PortfolioItem, item.pk)
    levels = levels_by_item(user)
    proof = {
        item_id
        for item_id in below
        if item_id in levels
        and levels[item_id].on(Area.VERIFICATIONS) >= AccessLevel.READ
    }
    designs = {
        item_id
        for item_id in below
        if item_id in levels
        and levels[item_id].on(Area.THREAT_MODELS) >= AccessLevel.READ
    }
    controls = {
        control.pk: control
        for control in Control.objects.filter(portfolio_item_id__in=proof)
        .exclude(status__in=("recommended", "rejected", "decommissioned"))
        .select_related("portfolio_item")
        .order_by("number")
    }
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT control_id, verification FROM status_control "
            "WHERE control_id = ANY (%s)",
            [list(controls)],
        )
        verification = dict(cursor.fetchall())
    waiting = waiting_for(user, below)
    rows = [
        _attention(
            "failing",
            control.portfolio_item,
            f"{control.display_number} {control.name}",
            f"/controls/{control.display_number}",
        )
        for control in controls.values()
        if verification[control.pk] == FAILING
    ]
    rows += _failed_requirement_tests(proof)
    rows += [
        _attention(
            "review",
            version.threat_model.portfolio_item,
            f"{version.threat_model.name} is waiting for your approval",
            f"/threat-models/{version.threat_model_id}/versions/review",
        )
        for version in waiting.versions
    ]
    rows += [
        _attention(
            "review",
            assessment.portfolio_item,
            f"{assessment.name} is waiting for your approval",
            f"/portfolio/{assessment.portfolio_item_id}/risk-assessments/"
            f"assessments/{assessment.pk}",
        )
        for assessment in waiting.assessments
    ]
    if waiting.evidence:
        count = len(waiting.evidence)
        rows.append(
            _attention(
                "review",
                item,
                f"{count} piece{'' if count == 1 else 's'} of evidence to review",
                f"/portfolio/{item.pk}/verifications/controls"
                "?verification=awaiting-review&include_children=true",
            )
        )
    decisions = len(waiting.changes) + len(waiting.opt_outs)
    if decisions:
        rows.append(
            _attention(
                "review",
                item,
                f"{decisions} change{'' if decisions == 1 else 's'} to approve",
                f"/portfolio/{item.pk}/verifications/controls?include_children=true",
            )
        )
    rows += [
        _attention(
            "no-longer-inherited",
            link.threat.threat_model.portfolio_item,
            f"{link.threat.display_number} is linked to "
            f"{link.control.display_number}, a control this item no longer inherits",
            f"/threat-models/{link.threat.threat_model_id}/threats/"
            f"{link.threat.display_number}",
        )
        for link in links_no_longer_inherited(designs)
    ]
    rows += [
        _attention(
            "not-checked",
            control.portfolio_item,
            f"{control.display_number} {control.name} has no accepted evidence",
            f"/controls/{control.display_number}",
        )
        for control in controls.values()
        if verification[control.pk] == NOT_CHECKED
        and control.status in ("implemented", "operational")
    ]
    return rows


def _failed_requirement_tests(item_ids) -> list[dict]:
    """Requirements that fail by a test of their own, not by a control: nothing
    else on the list would say so."""
    from apps.compliance.models import StandardRequirement
    from apps.controls.status import requirement_controls

    failing: list[RequirementState] = [
        state for state in requirement_states(item_ids) if state.status == FAILING
    ]
    if not failing:
        return []
    links = [link for link in requirement_controls(item_ids) if link.counts]
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT control_id FROM status_control WHERE verification = 'failing'"
        )
        failing_controls = {control_id for (control_id,) in cursor.fetchall()}
    explained = Counter(
        (link.item_id, link.requirement_id)
        for link in links
        if link.control_id in failing_controls
    )
    requirements = StandardRequirement.objects.select_related("framework").in_bulk(
        {state.requirement_id for state in failing}
    )
    items = PortfolioItem.objects.in_bulk({state.item_id for state in failing})
    return [
        _attention(
            "failing",
            items[state.item_id],
            f"{requirements[state.requirement_id].display_code} "
            f"{requirements[state.requirement_id].name} failed its test",
            f"/items/{state.item_id}/requirements/{state.requirement_id}",
        )
        for state in failing
        if not explained[state.item_id, state.requirement_id]
    ]


def shown_figures(figures: ItemFigures, levels, main_model) -> dict:
    sees_models = levels.on(Area.THREAT_MODELS) >= AccessLevel.READ
    return {
        "own": figures.own.for_levels(levels),
        "total": figures.total.for_levels(levels),
        "has_own_work": figures.has_own_work,
        "children_with_work": figures.children_with_work,
        "main_threat_model": main_model if sees_models else None,
    }


def build_item_overview(item, user) -> dict:
    levels = levels_by_item(user)
    shown = [item, *(row for row in item.children.all() if row.pk in levels)]
    figures = item_figures([row.pk for row in shown])
    models = main_models([row.pk for row in shown])

    def row(portfolio_item):
        return shown_figures(
            figures[portfolio_item.pk],
            levels[portfolio_item.pk],
            models.get(portfolio_item.pk),
        )

    return {
        "figures": row(item),
        "needs_attention": needs_attention(item, user),
        "children": [
            {
                "id": child.pk,
                "name": child.name,
                "type_name": child.type.name if child.type_id else None,
                "criticality": child.criticality,
                "figures": row(child),
            }
            for child in shown[1:]
        ],
    }
