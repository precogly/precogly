"""The item report, for auditors: risks, controls and their proof, plans, and
compliance, for an item and everything under it. Live, with the date it was
made, and limited to what the person who makes it may see."""

from django.utils import timezone

from apps.compliance.models import StandardFramework, StandardRequirementMapping
from apps.controls.models import Control, EvidenceTarget, VerificationPlan
from apps.controls.serializers import (
    ControlSerializer,
    EvidenceSerializer,
    PlanSerializer,
    attach_states,
)
from apps.controls.services import available_controls
from apps.controls.status import NOT_APPLICABLE, ancestor_ids_of
from apps.organizations.access import levels_by_item, risk_assessments_are_on
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.serializers import PersonSerializer
from apps.organizations.trees import ids_below
from apps.risks.models import Risk, RiskAssessment
from apps.threat_models.models import ThreatModel
from apps.threat_models.serializers import ThreatModelVersionSerializer
from apps.threat_models.versions import sign_off_summaries

from .figures import item_figures, needs_attention
from .models import PortfolioItem


def build_item_report(item, user) -> dict:
    levels = levels_by_item(user)
    below = ids_below(PortfolioItem, item.pk)

    def items_with(area, minimum=AccessLevel.READ):
        return {item_id for item_id in levels if levels[item_id].on(area) >= minimum}

    model_items = items_with(Area.THREAT_MODELS)
    proof_items = items_with(Area.VERIFICATIONS)
    risk_items = items_with(Area.RISK_ASSESSMENTS)
    context = {
        "readable_items": model_items,
        "proof_items": proof_items,
        "writable_items": set(),
        "writable_risk_items": set(),
        "approvable_risk_items": set(),
    }
    figures = item_figures([item.pk])[item.pk]
    sees_proof = item.pk in proof_items
    return {
        "generated_at": timezone.now(),
        "item": {
            "id": item.pk,
            "name": item.name,
            "type_name": item.type.name if item.type_id else None,
            "description": item.description,
            "criticality": item.criticality,
            "lifecycle_state": item.lifecycle_state,
            "version": item.version,
            "placed_on_market_on": item.placed_on_market_on,
            "support_ends_on": item.support_ends_on,
            "owning_org_unit": item.owning_org_unit.name,
            "owner": PersonSerializer(item.owner).data if item.owner else None,
            "owner_name": item.owner_name,
            "data_handled": item.data_handled,
            "data_classification": item.data_classification,
            "certifications": item.certifications,
        },
        "items_included": list(
            PortfolioItem.objects.filter(pk__in=below & set(levels))
            .order_by("name")
            .values("id", "name")
        ),
        "figures": figures.total.for_levels(levels[item.pk]),
        "needs_attention": needs_attention(item, user),
        "threat_models": _threat_models(below & model_items),
        "risks": _risks(below & risk_items, context)
        if risk_assessments_are_on() and item.pk in risk_items
        else None,
        "risk_assessments": _assessments(below & risk_items, context)
        if risk_assessments_are_on() and item.pk in risk_items
        else None,
        "controls": _controls(item, below & proof_items, context)
        if sees_proof
        else None,
        "plans": _plans(below & proof_items, context) if sees_proof else None,
        "compliance": _compliance(item, below & proof_items, context)
        if sees_proof
        else None,
    }


def _threat_models(item_ids) -> list[dict]:
    models = list(
        ThreatModel.objects.filter(
            portfolio_item_id__in=item_ids, retired_at__isnull=True
        )
        .select_related("portfolio_item")
        .order_by("portfolio_item__name", "-is_main", "name")
    )
    summaries = sign_off_summaries(models)
    return [
        {
            "id": model.pk,
            "name": model.name,
            "is_main": model.is_main,
            "item_name": model.portfolio_item.name,
            "sign_off": summaries[model.pk],
            "versions": ThreatModelVersionSerializer(
                model.versions.filter(state__in=("attested", "approved"))
                .defer("document")
                .select_related("signed_by", "submitted_by")
                .prefetch_related("reviews__reviewer"),
                many=True,
            ).data,
        }
        for model in models
    ]


def _risks(item_ids, context) -> list[dict]:
    from apps.risks.serializers import RiskSerializer, attach_figures
    from apps.risks.views import risk_rows

    risks = attach_figures(
        risk_rows(
            Risk.objects.filter(portfolio_item_id__in=item_ids).exclude(
                status=Risk.Status.RETIRED
            )
        )
    )
    risks.sort(key=lambda risk: (-risk.ratings.residual.rank, risk.name))
    return RiskSerializer(risks, many=True, context=context).data


def _assessments(item_ids, context) -> list[dict]:
    from apps.risks.serializers import RiskAssessmentSerializer

    assessments = (
        RiskAssessment.objects.filter(
            portfolio_item_id__in=item_ids, status=RiskAssessment.Status.APPROVED
        )
        .select_related("portfolio_item", "submitted_by", "decided_by")
        .prefetch_related("assessors", "risk_rows", "triggers")
    )
    return RiskAssessmentSerializer(assessments, many=True, context=context).data


def _controls(item, item_ids, context) -> list[dict]:
    """The controls of the items, and those the item inherits, marked."""
    inherited_from = ancestor_ids_of([item.pk]) - {item.pk}
    controls = attach_states(
        Control.objects.filter(portfolio_item_id__in=item_ids | inherited_from)
        .select_related(
            "portfolio_item", "owner", "countermeasure_library__source_pack"
        )
        .prefetch_related(
            "requirement_links__requirement__framework",
            "threat_links__threat__threat_model",
            "evidence_targets__record__reviewer",
            "evidence_targets__record__added_by",
            "change_requests",
        )
        .order_by("number")
    )
    available = set(available_controls(item.pk).values_list("pk", flat=True))
    rows = []
    for control in controls:
        if control.portfolio_item_id in inherited_from and control.pk not in available:
            control.opted_out_here = True
            control.shown_verification = NOT_APPLICABLE
        row = dict(ControlSerializer(control, context=context).data)
        row["is_inherited"] = control.portfolio_item_id in inherited_from
        row["evidence"] = (
            _reviewed_evidence(control)
            if control.portfolio_item_id in context["proof_items"]
            else None
        )
        rows.append(row)
    return rows


def _reviewed_evidence(control) -> list[dict]:
    targets = [
        target
        for target in control.evidence_targets.all()
        if target.outcome in (EvidenceTarget.Outcome.PASS, EvidenceTarget.Outcome.FAIL)
        and target.record.reviewed_at
    ]
    targets.sort(key=lambda target: target.record.added_at, reverse=True)
    return [
        {
            "text": target.record.text,
            "links": target.record.links,
            "outcome": target.outcome,
            "comment": target.comment,
            "added_at": target.record.added_at,
            "added_by": PersonSerializer(target.record.added_by).data
            if target.record.added_by
            else None,
            "reviewed_at": target.record.reviewed_at,
            "reviewer": PersonSerializer(target.record.reviewer).data
            if target.record.reviewer
            else None,
            "approval_method": target.record.approval_method,
            "override_reason": target.record.override_reason,
        }
        for target in targets
    ]


def _plans(item_ids, context) -> list[dict]:
    """Plans of the items, each with the tests the person may read."""
    rows = []
    for plan in (
        VerificationPlan.objects.filter(portfolio_item_id__in=item_ids)
        .select_related("portfolio_item", "owner")
        .prefetch_related(
            "tests__targets__control",
            "tests__targets__requirement__framework",
            "tests__created_requirements",
            "tests__portfolio_item",
            "tests__added_by",
            "tests__reviewer",
        )
        .order_by("-start_date", "-id")
    ):
        row = dict(PlanSerializer(plan, context=context).data)
        row["tests"] = EvidenceSerializer(
            [
                test
                for test in plan.tests.all()
                if test.portfolio_item_id in context["proof_items"]
            ],
            many=True,
            context=context,
        ).data
        rows.append(row)
    return rows


def _compliance(item, item_ids, context) -> dict:
    from apps.controls.views import requirement_rows

    from .figures import items_with_work

    parents = dict(PortfolioItem.objects.values_list("pk", "parent_id"))
    counted = (items_with_work(parents) & item_ids) | {item.pk}
    rows = requirement_rows(item, counted, context)
    framework_ids = {row["framework"] for row in rows if row["framework"]}
    return {
        "frameworks": list(
            StandardFramework.objects.filter(pk__in=framework_ids)
            .order_by("kind", "name")
            .values("id", "name", "version", "kind", "issuer")
        ),
        "requirements": rows,
        "mappings": [
            {
                "from_framework": mapping.from_requirement.framework.name,
                "from_code": mapping.from_requirement.section_code,
                "from_name": mapping.from_requirement.name,
                "to_framework": mapping.to_requirement.framework.name,
                "to_code": mapping.to_requirement.section_code,
                "to_name": mapping.to_requirement.name,
            }
            for mapping in StandardRequirementMapping.objects.filter(
                from_requirement__framework_id__in=framework_ids,
                to_requirement__framework_id__in=framework_ids,
            ).select_related("from_requirement__framework", "to_requirement__framework")
        ],
    }
