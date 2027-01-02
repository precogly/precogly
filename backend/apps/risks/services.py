"""Risks of a portfolio item and the dated assessments of them.

The risks are the working copy, always current. An assessment is a dated review:
submitting it freezes a copy of its risks, and approving it accepts the residual
risk, so what someone signed never changes afterwards.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.controls.activity import Kind, add_activity, save_edits
from apps.controls.models import Control
from apps.controls.services import available_controls
from apps.organizations.access import approve_as, record_access_change
from apps.organizations.models import AccessChange
from apps.organizations.presets import Area
from apps.organizations.trees import ids_above, ids_below
from apps.systems.models import PortfolioItem
from apps.threat_models.tmbom.exporter.identity import digest_of
from apps.threat_models.tmbom.external_references import drop_references
from apps.threats.models import InstanceThreat

from .models import (
    Risk,
    RiskAssessment,
    RiskAssessmentRisk,
    RiskAssessmentTrigger,
    RiskResponse,
    RiskResponseControl,
    RiskThreat,
)
from .owasp import factors_of
from .ratings import Method, highest_level, ratings_of

Status = RiskAssessment.Status
OPEN_ASSESSMENTS = (Status.DRAFT, Status.IN_PROGRESS)


# ---------------------------------------------------------------------------
# What a risk may link to
# ---------------------------------------------------------------------------


def threats_for(item):
    """Threats of the models of the item and of the items below it."""
    return InstanceThreat.objects.filter(
        threat_model__portfolio_item_id__in=ids_below(PortfolioItem, item.pk),
        threat_model__retired_at__isnull=True,
    )


def controls_for(item):
    """Controls available to the item, or owned by an item below it."""
    return available_controls(item.pk) | Control.objects.filter(
        portfolio_item_id__in=ids_below(PortfolioItem, item.pk)
    )


def _refuse_outside(rows, allowed, name, sentence) -> None:
    allowed_ids = set(
        allowed.filter(pk__in=[row.pk for row in rows]).values_list("pk", flat=True)
    )
    if any(row.pk not in allowed_ids for row in rows):
        raise ValidationError({name: sentence})


def set_threats(risk, threats) -> bool:
    threats = list(dict.fromkeys(threats))
    linked = set(risk.threat_links.values_list("threat_id", flat=True))
    wanted = {threat.pk for threat in threats}
    _refuse_outside(
        [threat for threat in threats if threat.pk not in linked],
        threats_for(risk.portfolio_item),
        "threats",
        "A risk links threats of its portfolio item or of an item below it.",
    )
    risk.threat_links.exclude(threat_id__in=wanted).delete()
    RiskThreat.objects.bulk_create(
        [RiskThreat(risk=risk, threat=row) for row in threats if row.pk not in linked]
    )
    return linked != wanted


def set_objectives(risk, objectives) -> bool:
    above = ids_above(PortfolioItem, risk.portfolio_item_id)
    if any(row.portfolio_item_id not in above for row in objectives):
        raise ValidationError(
            {"business_objectives": "Choose objectives of this item or one above it."}
        )
    before = set(risk.business_objectives.values_list("pk", flat=True))
    risk.business_objectives.set(objectives)
    return before != {row.pk for row in objectives}


# ---------------------------------------------------------------------------
# Risks
# ---------------------------------------------------------------------------


def _check_rating(values: dict) -> None:
    """The fields of the chosen method, and only those."""
    method = values["methodology"]
    if method == Method.MANUAL and not values["rationale"].strip():
        raise ValidationError({"rationale": "Say why this risk is rated by hand."})
    if method == Method.OWASP and values["inherent_owasp_vector"]:
        try:
            factors_of(values["inherent_owasp_vector"])
        except ValueError as error:
            raise ValidationError({"inherent_owasp_vector": str(error)}) from error


RATING_FIELDS = (
    "methodology",
    "rationale",
    "inherent_likelihood",
    "inherent_impact",
    "inherent_owasp_vector",
    "manual_inherent_level",
    "manual_residual_level",
)
_FIELDS_OF_METHOD = {
    Method.MATRIX: ("inherent_likelihood", "inherent_impact"),
    Method.OWASP: ("inherent_owasp_vector",),
    Method.MANUAL: ("rationale", "manual_inherent_level", "manual_residual_level"),
}


def _rating_values(risk, values: dict) -> dict:
    """The rating after the edit. What belongs to another method is emptied, so
    a figure nobody sees can't linger."""
    merged = {name: values.get(name, getattr(risk, name)) for name in RATING_FIELDS}
    _check_rating(merged)
    for method, names in _FIELDS_OF_METHOD.items():
        if method == merged["methodology"]:
            continue
        for name in names:
            field = Risk._meta.get_field(name)
            merged[name] = None if field.null else ""
    return merged


@transaction.atomic
def create_risk(item, actor, *, threats=(), business_objectives=(), **values) -> Risk:
    risk = Risk(portfolio_item=item, **values)
    for name, value in _rating_values(risk, values).items():
        setattr(risk, name, value)
    risk.save()
    set_threats(risk, threats)
    set_objectives(risk, business_objectives)
    add_activity(risk, actor, Kind.CREATED, details={"item": item.name})
    return risk


@transaction.atomic
def edit_risk(risk, values: dict, actor) -> None:
    values = dict(values)
    threats = values.pop("threats", None)
    objectives = values.pop("business_objectives", None)
    if any(name in values for name in RATING_FIELDS):
        values.update(_rating_values(risk, values))
    save_edits(risk, values, actor, keep=("status", "target_level", *RATING_FIELDS))
    if threats is not None:
        set_threats(risk, threats)
    if objectives is not None:
        set_objectives(risk, objectives)


@transaction.atomic
def delete_risk(risk, actor) -> None:
    submitted = risk.assessment_rows.filter(
        assessment__status__in=RiskAssessment.FROZEN_STATUSES
    )
    if submitted.exists():
        raise ValidationError(
            f"'{risk.name}' is part of an assessment, so it can't be deleted. Retire "
            "it instead."
        )
    # Its Activity goes with it.
    record_access_change(
        AccessChange.Kind.RISK,
        changed_by=actor.user,
        item=risk.portfolio_item,
        before={"name": risk.name},
    )
    risk.delete()


# ---------------------------------------------------------------------------
# Responses
# ---------------------------------------------------------------------------


def _set_controls(response, controls) -> None:
    controls = list(dict.fromkeys(controls))
    linked = set(response.control_links.values_list("control_id", flat=True))
    _refuse_outside(
        [control for control in controls if control.pk not in linked],
        controls_for(response.risk.portfolio_item),
        "controls",
        "Choose controls available to the portfolio item, or of an item below it.",
    )
    response.control_links.exclude(control__in=controls).delete()
    RiskResponseControl.objects.bulk_create(
        [
            RiskResponseControl(response=response, control=control)
            for control in controls
            if control.pk not in linked
        ]
    )


def _is_treated(risk, actor) -> None:
    """Choosing a response treats the risk."""
    if risk.status in (Risk.Status.IDENTIFIED, Risk.Status.ASSESSED):
        save_edits(risk, {"status": Risk.Status.TREATED}, actor, keep=("status",))


@transaction.atomic
def add_response(risk, actor, *, controls=(), **values) -> RiskResponse:
    response = RiskResponse.objects.create(risk=risk, **values)
    _set_controls(response, controls)
    add_activity(
        risk,
        actor,
        Kind.EDITED,
        text=f"Response added: {response.get_strategy_display()}",
    )
    _is_treated(risk, actor)
    return response


@transaction.atomic
def edit_response(response, values: dict, actor) -> None:
    values = dict(values)
    controls = values.pop("controls", None)
    for name, value in values.items():
        setattr(response, name, value)
    response.save()
    if controls is not None:
        _set_controls(response, controls)
    add_activity(
        response.risk,
        actor,
        Kind.EDITED,
        text=f"Response changed: {response.get_strategy_display()}",
    )


@transaction.atomic
def delete_response(response, actor) -> None:
    add_activity(
        response.risk,
        actor,
        Kind.EDITED,
        text=f"Response removed: {response.get_strategy_display()}",
    )
    response.delete()


# ---------------------------------------------------------------------------
# Assessments
# ---------------------------------------------------------------------------


def open_risks(item):
    return item.risks.exclude(status=Risk.Status.RETIRED).order_by("pk")


def left_out_of(assessment) -> dict[int, str]:
    """The reason of each risk left out, by risk id."""
    return dict(
        assessment.risk_rows.exclude(left_out_reason="").values_list(
            "risk_id", "left_out_reason"
        )
    )


def set_triggers(assessment, *, controls=(), threats=(), versions=()) -> None:
    item = assessment.portfolio_item
    known = {
        "control_id": set(assessment.triggers.values_list("control_id", flat=True)),
        "threat_id": set(assessment.triggers.values_list("threat_id", flat=True)),
    }
    _refuse_outside(
        [row for row in controls if row.pk not in known["control_id"]],
        controls_for(item),
        "triggers",
        "That control is not one of this portfolio item.",
    )
    _refuse_outside(
        [row for row in threats if row.pk not in known["threat_id"]],
        threats_for(item),
        "triggers",
        "That threat is not one of this portfolio item.",
    )
    below = ids_below(PortfolioItem, item.pk)
    if any(row.threat_model.portfolio_item_id not in below for row in versions):
        raise ValidationError(
            {
                "triggers": "That version is not of a threat model of this portfolio item."
            }
        )
    assessment.triggers.all().delete()
    RiskAssessmentTrigger.objects.bulk_create(
        [RiskAssessmentTrigger(assessment=assessment, control=row) for row in controls]
        + [RiskAssessmentTrigger(assessment=assessment, threat=row) for row in threats]
        + [
            RiskAssessmentTrigger(assessment=assessment, threat_model_version=row)
            for row in versions
        ]
    )


def _open_assessment(assessment) -> RiskAssessment:
    assessment = RiskAssessment.objects.select_for_update().get(pk=assessment.pk)
    if assessment.is_frozen:
        raise ValidationError(
            "This assessment was submitted, so it can't be changed any more."
        )
    return assessment


@transaction.atomic
def start_assessment(item, *, assessors=(), triggers=None, **values) -> RiskAssessment:
    assessment = RiskAssessment.objects.create(
        portfolio_item=item, **{"status": Status.IN_PROGRESS, **values}
    )
    assessment.assessors.set(assessors)
    if triggers:
        set_triggers(assessment, **triggers)
    return assessment


@transaction.atomic
def edit_assessment(assessment, values: dict) -> RiskAssessment:
    assessment = _open_assessment(assessment)
    values = dict(values)
    assessors = values.pop("assessors", None)
    triggers = values.pop("triggers", None)
    for name, value in values.items():
        setattr(assessment, name, value)
    assessment.save()
    if assessors is not None:
        assessment.assessors.set(assessors)
    if triggers is not None:
        set_triggers(assessment, **triggers)
    return assessment


@transaction.atomic
def leave_out(assessment, risk, reason: str) -> None:
    """Leave one risk out of the assessment, or take it back with no reason."""
    assessment = _open_assessment(assessment)
    if risk.portfolio_item_id != assessment.portfolio_item_id:
        raise ValidationError({"risk": "This risk belongs to another portfolio item."})
    RiskAssessmentRisk.objects.update_or_create(
        assessment=assessment, risk=risk, defaults={"left_out_reason": reason.strip()}
    )


@transaction.atomic
def delete_assessment(assessment) -> None:
    if assessment.status in (Status.APPROVED, Status.SUPERSEDED):
        raise ValidationError("An approved assessment can't be deleted.")
    assessment.delete()


def _only_in_the_browser(actor) -> None:
    if not actor.is_web:
        raise PermissionDenied(
            "Accepting risk is a person's decision. Open the assessment in Precogly to "
            "submit or approve it."
        )


def _snapshot(entry: dict, residual_level: str) -> str:
    """What "changed since" compares: the exported risk and what is left of it."""
    return digest_of([entry, residual_level])


def risk_digests(risks) -> dict[int, tuple[str, str]]:
    """``(digest, residual level)`` of each risk as it is now."""
    from apps.threat_models.tmbom.exporter.risks import risk_entries

    risks = list(risks)
    ratings = ratings_of(risks)
    entries = risk_entries(risks, ratings)
    drop_references(list(entries.values()))
    return {
        risk.pk: (
            _snapshot(entries[risk.pk], ratings[risk.pk].residual.level),
            ratings[risk.pk].residual.level,
        )
        for risk in risks
    }


@transaction.atomic
def submit(assessment, actor) -> RiskAssessment:
    """Freeze a copy of the assessment and its risks, and ask for approval."""
    from apps.threat_models.tmbom.exporter.risks import assessment_document

    _only_in_the_browser(actor)
    assessment = _open_assessment(assessment)
    if not assessment.conclusion:
        raise ValidationError({"conclusion": "Choose a conclusion first."})
    if not assessment.summary.strip():
        raise ValidationError({"summary": "Write a summary first."})
    reasons = left_out_of(assessment)
    risks = [
        risk for risk in open_risks(assessment.portfolio_item) if risk.pk not in reasons
    ]
    digests = risk_digests(risks)
    assessment.risk_rows.filter(left_out_reason="").delete()
    RiskAssessmentRisk.objects.bulk_create(
        [
            RiskAssessmentRisk(
                assessment=assessment,
                risk=risk,
                content_digest=digests[risk.pk][0],
                residual_level=digests[risk.pk][1],
            )
            for risk in risks
        ]
    )
    assessment.status = Status.COMPLETED
    assessment.overall_level = highest_level(ratings_of(risks).values())
    assessment.submitted_by = actor.user
    assessment.submitted_at = timezone.now()
    assessment.decided_by = assessment.decided_at = None
    assessment.decision_comment = ""
    assessment.document = assessment_document(assessment, risks)
    assessment.save()
    return assessment


def _waiting(assessment) -> RiskAssessment:
    assessment = RiskAssessment.objects.select_for_update().get(pk=assessment.pk)
    if assessment.status != Status.COMPLETED:
        raise ValidationError("This assessment is not waiting for approval.")
    return assessment


@transaction.atomic
def approve(assessment, actor, *, override_reason="", comment="") -> RiskAssessment:
    """Accept the residual risk. The item's earlier approved one is superseded."""
    from apps.threat_models.tmbom.exporter.risks import mark_approved

    _only_in_the_browser(actor)
    assessment = _waiting(assessment)
    given = approve_as(
        actor.user,
        Area.RISK_ASSESSMENTS,
        assessment.portfolio_item_id,
        submitted_by_id=assessment.submitted_by_id,
        override_reason=override_reason,
    )
    RiskAssessment.objects.filter(
        portfolio_item_id=assessment.portfolio_item_id, status=Status.APPROVED
    ).update(status=Status.SUPERSEDED)
    assessment.status = Status.APPROVED
    assessment.decided_by = actor.user
    assessment.decided_at = timezone.now()
    assessment.approval_method = given["approval_method"]
    assessment.override_reason = given["override_reason"]
    assessment.decision_comment = comment.strip()
    mark_approved(assessment.document)
    assessment.save()
    return assessment


@transaction.atomic
def request_changes(assessment, actor, comment: str) -> RiskAssessment:
    """Send it back. The frozen copy goes, and the assessment is open again."""
    assessment = _waiting(assessment)
    if not comment.strip():
        raise ValidationError({"comment": "Say what has to change."})
    assessment.status = Status.IN_PROGRESS
    assessment.document = None
    assessment.overall_level = ""
    assessment.decided_by = actor.user
    assessment.decided_at = timezone.now()
    assessment.decision_comment = comment.strip()
    assessment.save()
    assessment.risk_rows.filter(left_out_reason="").delete()
    return assessment


def changed_since(assessment) -> list[dict]:
    """The risks that are not as they were when the assessment was submitted."""
    rows = list(assessment.risk_rows.filter(left_out_reason="").select_related("risk"))
    now = risk_digests([row.risk for row in rows])
    changed = [
        {
            "risk": row.risk_id,
            "name": row.risk.name,
            "change": "retired"
            if row.risk.status == Risk.Status.RETIRED
            else "changed",
            "residual_before": row.residual_level,
            "residual_now": now[row.risk_id][1],
        }
        for row in rows
        if row.content_digest != now[row.risk_id][0]
    ]
    assessed = set(assessment.risk_rows.values_list("risk_id", flat=True))
    added = open_risks(assessment.portfolio_item).exclude(pk__in=assessed)
    ratings = ratings_of(added)
    return changed + [
        {
            "risk": risk.pk,
            "name": risk.name,
            "change": "added",
            "residual_before": "",
            "residual_now": ratings[risk.pk].residual.level,
        }
        for risk in added
    ]
