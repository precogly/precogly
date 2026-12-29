"""The risk document of a portfolio item: ``risks.risks[]`` and
``risks.assessments[]``, with the threats, controls, vulnerabilities and business
objectives they refer to embedded.

A submitted assessment keeps its own document, with only its risks. Precogly has
no importer for these files.
"""

from apps.risks.models import Risk, RiskAssessment
from apps.risks.ratings import Method, ratings_of
from apps.threats.models import InstanceThreat, ThreatModelVulnerability

from ..external_references import write_references
from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry
from ..spec_values import RISK_DOMAINS, custom_type
from ..validation import refuse_findings
from .context import ObjectiveIndex
from .controls import control_entry, embedded_controls
from .document import new_document
from .identity import bom_link, item_component, item_link, version_for
from .parties import PartyIndex
from .threats import export_vulnerabilities, threat_entry, threats_queryset
from .use_cases import unique


def _day(value) -> str:
    return f"{value.isoformat()}T00:00:00Z"


# ---------------------------------------------------------------------------
# Ratings
# ---------------------------------------------------------------------------


def _methodology(risk):
    if risk.methodology == Method.MANUAL:
        return custom_type("Manual", "Rated by a person, for the reason given.")
    return risk.methodology


def _rating(risk, rating, *, vector="") -> dict | None:
    if not rating.level:
        return None
    score = {"level": rating.level, "methodology": _methodology(risk)}
    if vector:
        score["vector"] = vector
    entry = {"score": score}
    if rating.likelihood_level:
        entry["likelihood"] = {"level": rating.likelihood_level}
        entry["impacts"] = [{"level": rating.impact_level}]
        if risk.methodology == Method.OWASP:
            entry["likelihood"]["score"] = rating.likelihood
            entry["impacts"][0]["score"] = rating.impact
        else:
            score["score"] = rating.likelihood * rating.impact
    if risk.rationale:
        entry["rationale"] = risk.rationale
    return entry


# ---------------------------------------------------------------------------
# Risks
# ---------------------------------------------------------------------------


def _response(response, refs, parties) -> dict:
    entry = {
        "refId": refs.ref(response),
        "strategy": response.strategy,
        "status": response.status,
    }
    for key, value in (
        ("description", response.description),
        ("cost", response.cost),
        ("priority", response.priority),
        ("controls", [refs.ref(row.control) for row in response.control_links.all()]),
        ("owner", parties.owner_of(response)),
    ):
        if value:
            entry[key] = value
    if response.effectiveness is not None:
        entry["effectiveness"] = {"percentage": response.effectiveness}
    if response.target_date:
        entry["targetDate"] = _day(response.target_date)
    return entry


def _risk(risk, ratings, refs, parties, objectives) -> dict:
    entry = {
        "refId": refs.ref(risk),
        "name": risk.name,
        "statement": risk.statement or risk.name,
        "status": risk.status,
    }
    target = {"score": {"level": risk.target_level}} if risk.target_level else None
    for key, value in (
        ("description", risk.description),
        (
            "domains",
            [
                {"type": name if name in RISK_DOMAINS else custom_type(name)}
                for name in risk.domains
            ],
        ),
        ("relatedThreats", [refs.ref(row.threat) for row in risk.threat_links.all()]),
        (
            "relatedBusinessObjectives",
            objectives.refs_of(risk.business_objectives.all()),
        ),
        (
            "inherentRisk",
            _rating(risk, ratings.inherent, vector=risk.inherent_owasp_vector),
        ),
        ("residualRisk", _rating(risk, ratings.residual)),
        ("targetRisk", target),
        ("responses", [_response(row, refs, parties) for row in risk.responses.all()]),
        ("owner", parties.owner_of(risk)),
    ):
        if value:
            entry[key] = value
    write_references(entry, risk, PropertyOwner.RISK)
    return entry


def risks_queryset(risks):
    return (
        Risk.objects.filter(pk__in=[risk.pk for risk in risks])
        .select_related("owner")
        .prefetch_related(
            "threat_links__threat",
            "external_references",
            "business_objectives__owner",
            "responses__owner",
            "responses__control_links__control",
        )
        .order_by("pk")
    )


def risk_entries(risks, ratings) -> dict[int, dict]:
    """Each risk as the document writes it, by id."""
    refs = RefRegistry()
    parties = PartyIndex(refs)
    objectives = ObjectiveIndex(refs, parties)
    return {
        risk.pk: _risk(risk, ratings[risk.pk], refs, parties, objectives)
        for risk in risks_queryset(risks)
    }


# ---------------------------------------------------------------------------
# Assessments
# ---------------------------------------------------------------------------


def _assessment(assessment, risk_refs, refs, parties) -> dict:
    entry = {
        "refId": refs.ref(assessment),
        "name": assessment.name,
        "type": unique(assessment.types),
        "cadence": assessment.cadence,
        "timestamp": _day(assessment.performed_at),
        "status": assessment.status,
    }
    triggers = list(assessment.triggers.all())
    overall = assessment.overall_level
    for key, value in (
        ("scope", assessment.scope),
        ("summary", assessment.summary),
        ("conclusion", assessment.conclusion),
        ("assumptions", assessment.assumptions),
        ("recommendations", assessment.recommendations),
        (
            "assessors",
            [parties.user(user, "reviewer") for user in assessment.assessors.all()],
        ),
        ("risks", risk_refs),
        (
            "overallRisk",
            {"method": "maximum", "score": {"level": overall}} if overall else None,
        ),
        ("nextReview", assessment.next_review and _day(assessment.next_review)),
        (
            "triggeredBy",
            [
                refs.ref(row.control or row.threat)
                for row in triggers
                if row.control or row.threat
            ],
        ),
    ):
        if value:
            entry[key] = value
    versions = [
        row.threat_model_version for row in triggers if row.threat_model_version
    ]
    if versions:
        entry["properties"] = [
            make_property(
                "precogly:triggered-by-version",
                PropertyOwner.ASSESSMENT,
                version_link(row),
            )
            for row in versions
        ]
    return entry


def version_link(version) -> str:
    """The BOM-Link of a threat model version, from its frozen document."""
    serial = version.document["serialNumber"].removeprefix("urn:uuid:")
    return bom_link(serial, version.document["version"])


# ---------------------------------------------------------------------------
# The document
# ---------------------------------------------------------------------------


def _embed(document, risks, assessments, refs, parties, objectives) -> None:
    """The threats, controls and vulnerabilities the risks and triggers name."""
    triggers = [row for assessment in assessments for row in assessment.triggers.all()]
    threat_ids = {row.threat_id for risk in risks for row in risk.threat_links.all()}
    threat_ids |= {row.threat_id for row in triggers if row.threat_id}
    threats = list(
        threats_queryset(InstanceThreat.objects.filter(pk__in=threat_ids)).order_by(
            "threat_model_id", "number"
        )
    )
    control_ids = {
        link.control_id for row in threats for link in row.control_links.all()
    }
    control_ids |= {row.control_id for row in triggers if row.control_id}
    control_ids |= {
        link.control_id
        for risk in risks
        for response in risk.responses.all()
        for link in response.control_links.all()
    }
    if threats:
        document["threats"] = {
            "threats": [
                threat_entry(row, refs, objectives, with_abuse_cases=False)
                for row in threats
            ]
        }
    if control_ids:
        document["controls"] = [
            control_entry(
                control, refs, parties, applies_to=[], components=[], satisfies=[]
            )
            for control in embedded_controls(control_ids)
        ]
    vulnerabilities = export_vulnerabilities(
        ThreatModelVulnerability.objects.filter(threats__in=threat_ids)
        .distinct()
        .order_by("pk"),
        refs,
    )
    if vulnerabilities:
        document["vulnerabilities"] = vulnerabilities


def _build(item, risks, assessments_with_risks) -> dict:
    refs = RefRegistry()
    parties = PartyIndex(refs)
    objectives = ObjectiveIndex(refs, parties)
    risks = list(risks_queryset(risks))
    ratings = ratings_of(risks)
    refs.claim(risks)
    document = new_document(item.risk_serial_number)
    document["definitions"]["components"] = [item_component(item, refs)]
    section = {}
    if risks:
        section["risks"] = [
            _risk(risk, ratings[risk.pk], refs, parties, objectives) for risk in risks
        ]
    if assessments_with_risks:
        section["assessments"] = [
            _assessment(
                assessment,
                [refs.ref(risk) for risk in risks if risk.pk in risk_ids],
                refs,
                parties,
            )
            for assessment, risk_ids in assessments_with_risks
        ]
    if section:
        document["risks"] = section
    _embed(
        document,
        risks,
        [assessment for assessment, _ in assessments_with_risks],
        refs,
        parties,
        objectives,
    )
    definitions = document["definitions"]
    for key, entries in (
        ("businessObjectives", objectives.entries),
        ("parties", parties.entries),
    ):
        if entries:
            definitions[key] = entries
    document["properties"] = [
        make_property("precogly:item", PropertyOwner.DOCUMENT, item_link(item))
    ]
    return document


def _finish(item, document: dict) -> dict:
    from apps.systems.models import PortfolioItemState

    refuse_findings(document)
    document["version"] = version_for(
        PortfolioItemState.objects.get(portfolio_item=item), document
    )
    return document


def assessments_queryset(item):
    return RiskAssessment.objects.filter(portfolio_item=item).prefetch_related(
        "assessors",
        "triggers__control",
        "triggers__threat",
        "triggers__threat_model_version",
        "risk_rows",
    )


def export_risk_document(item) -> dict:
    """Every risk of the item as it is now, with its assessments."""
    risks = list(item.risks.all())
    open_ids = {risk.pk for risk in risks if risk.status != Risk.Status.RETIRED}
    assessments = []
    for assessment in assessments_queryset(item).order_by("performed_at", "pk"):
        rows = assessment.risk_rows.all()
        left_out = {row.risk_id for row in rows if row.left_out_reason}
        risk_ids = (
            {row.risk_id for row in rows} if assessment.is_frozen else open_ids
        ) - left_out
        assessments.append((assessment, risk_ids))
    return _finish(item, _build(item, risks, assessments))


def assessment_document(assessment, risks) -> dict:
    """The copy an assessment keeps: only this assessment and its risks."""
    item = assessment.portfolio_item
    return _finish(item, _build(item, risks, [(assessment, {row.pk for row in risks})]))


def mark_approved(document: dict) -> None:
    """The frozen copy of an assessment that was approved just now."""
    document["risks"]["assessments"][0]["status"] = RiskAssessment.Status.APPROVED.value
    refuse_findings(document)
