"""Deleting a portfolio item with everything in it.

One item can hold signed versions, reviewed evidence and approved assessments.
Each of those refuses to be deleted by itself, so that nobody loses a record by
accident. An Admin who deletes the whole item means it, so here they go too, in
an order the database accepts.
"""

from apps.compliance.models import StandardRequirement
from apps.controls.models import (
    Control,
    ControlRequirement,
    EvidenceRecord,
    EvidenceTarget,
    InheritanceOptOut,
    VerificationPlan,
)
from apps.core.signed_records import deleting_signed_records
from apps.organizations.trees import ids_below
from apps.risks.models import Risk, RiskAssessment
from apps.threat_models.models import ThreatModel, ThreatModelVersion

from .models import PortfolioItem


def what_goes(item) -> dict:
    """What deleting the item takes with it: names of items and models, and counts."""
    item_ids = ids_below(PortfolioItem, item.pk)
    in_items = {"portfolio_item__in": item_ids}
    return {
        "items": list(
            PortfolioItem.objects.filter(pk__in=item_ids - {item.pk})
            .order_by("name")
            .values_list("name", flat=True)
        ),
        "threat_models": list(
            ThreatModel.objects.filter(**in_items)
            .order_by("name")
            .values_list("name", flat=True)
        ),
        "signed_versions": ThreatModelVersion.objects.filter(
            threat_model__portfolio_item__in=item_ids,
            state__in=ThreatModelVersion.SIGNED_STATES,
        ).count(),
        "controls": Control.objects.filter(**in_items).count(),
        "requirements": StandardRequirement.objects.filter(**in_items).count(),
        "evidence": EvidenceRecord.objects.filter(**in_items).count(),
        "verification_plans": VerificationPlan.objects.filter(**in_items).count(),
        "risks": Risk.objects.filter(**in_items).count(),
        "risk_assessments": RiskAssessment.objects.filter(**in_items).count(),
    }


def delete_item(item) -> None:
    """Delete the item, the items below it and everything in them, or nothing.

    Items above can hold rows that point in here, such as a plan that tested a
    requirement of this item. Those rows stay, and lose only the link.
    """
    with deleting_signed_records():
        _delete_items(ids_below(PortfolioItem, item.pk))


def _delete_items(item_ids) -> None:
    in_items = {"portfolio_item__in": item_ids}
    requirements = StandardRequirement.objects.filter(**in_items)
    evidence = EvidenceRecord.objects.filter(
        **in_items
    ) | EvidenceRecord.objects.filter(plan__portfolio_item__in=item_ids)

    StandardRequirement.objects.filter(source_test__in=evidence).update(
        source_test=None
    )
    for link in (ControlRequirement, EvidenceTarget, InheritanceOptOut):
        link.objects.filter(requirement__in=requirements).delete()

    ThreatModelVersion.objects.filter(
        threat_model__portfolio_item__in=item_ids
    ).delete()
    ThreatModel.objects.filter(**in_items).delete()
    RiskAssessment.objects.filter(**in_items).delete()
    Risk.objects.filter(**in_items).delete()
    evidence.delete()
    VerificationPlan.objects.filter(**in_items).delete()
    requirements.delete()
    Control.objects.filter(**in_items).delete()
    PortfolioItem.objects.filter(pk__in=item_ids).delete()
