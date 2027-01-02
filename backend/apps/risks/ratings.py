"""How bad a risk is: before controls, after them, and where it should end up.

Inherent and target are set by a person. Residual is worked out here when it is
read, from the weakest control that counts (``apps.controls.status``), and is
never stored, except for a risk rated by hand.
"""

from dataclasses import dataclass

from django.db import connection

from apps.controls.models import Control
from apps.controls.status import control_states, residual_likelihood, risk_shares
from apps.threats.severity import (
    IMPACT_LEVELS,
    LIKELIHOOD_LEVELS,
    SEVERITY_RANK,
    severity_of,
)

from .models import Risk
from .owasp import score_of

Method = Risk.Methodology


@dataclass(frozen=True)
class Rating:
    """One rating. ``likelihood`` and ``impact`` are 1 to 5 for the matrix, 0 to 9
    for OWASP, and empty when rated by hand."""

    level: str = ""
    likelihood: float | None = None
    impact: float | None = None
    likelihood_level: str = ""
    impact_level: str = ""

    @property
    def rank(self) -> int:
        return SEVERITY_RANK.get(self.level, 0)

    def as_dict(self) -> dict:
        return {
            "level": self.level,
            "likelihood": self.likelihood,
            "impact": self.impact,
            "likelihood_level": self.likelihood_level,
            "impact_level": self.impact_level,
        }


NOT_RATED = Rating()
_OWASP_IMPACTS = {"low": "low", "medium": "moderate", "high": "major"}


def _matrix(likelihood, impact) -> Rating:
    if likelihood is None or impact is None:
        return NOT_RATED
    return Rating(
        level=severity_of(likelihood, impact),
        likelihood=likelihood,
        impact=impact,
        likelihood_level=LIKELIHOOD_LEVELS[likelihood - 1],
        impact_level=IMPACT_LEVELS[impact - 1],
    )


def _owasp(score) -> Rating:
    return Rating(
        level=score.level,
        likelihood=score.likelihood,
        impact=score.impact,
        likelihood_level=score.likelihood_band,
        impact_level=_OWASP_IMPACTS[score.impact_band],
    )


def inherent_rating(risk) -> Rating:
    if risk.methodology == Method.MANUAL:
        return Rating(level=risk.manual_inherent_level)
    if risk.methodology == Method.OWASP:
        vector = risk.inherent_owasp_vector
        return _owasp(score_of(vector)) if vector else NOT_RATED
    return _matrix(risk.inherent_likelihood, risk.inherent_impact)


def residual_rating(risk, share: float) -> Rating:
    """After controls that lower the likelihood by ``share`` (0 to 1)."""
    if risk.methodology == Method.MANUAL:
        return Rating(level=risk.manual_residual_level)
    if risk.methodology == Method.OWASP:
        vector = risk.inherent_owasp_vector
        return _owasp(score_of(vector).after_controls(share)) if vector else NOT_RATED
    if risk.inherent_likelihood is None or risk.inherent_impact is None:
        return NOT_RATED
    return _matrix(
        residual_likelihood(risk.inherent_likelihood, share), risk.inherent_impact
    )


@dataclass(frozen=True)
class RiskRatings:
    inherent: Rating
    residual: Rating
    share: float

    def is_above(self, target_level: str) -> bool:
        return bool(target_level) and self.residual.rank > SEVERITY_RANK[target_level]


def ratings_of(risks) -> dict[int, RiskRatings]:
    """The ratings of each risk, by id, worked out together."""
    risks = list(risks)
    shares = risk_shares([risk.pk for risk in risks])
    return {
        risk.pk: RiskRatings(
            inherent_rating(risk),
            residual_rating(risk, shares.get(risk.pk, 0.0)),
            shares.get(risk.pk, 0.0),
        )
        for risk in risks
    }


def highest_level(ratings) -> str:
    """The overall risk: the highest residual, so one bad risk is never averaged
    away."""
    return max(
        (rating.residual for rating in ratings),
        key=lambda residual: residual.rank,
        default=NOT_RATED,
    ).level


def counted_controls(risk) -> list[Control]:
    """The controls that decide the residual, the weakest first, with their
    ``share``. The same rule as the ``status_risk_share`` view, row by row."""
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT counted.control_id
            FROM risks_riskthreat link
            JOIN threats_instancethreat threat ON threat.id = link.threat_id
             AND threat.triage_status IN ('open', 'mitigate')
            JOIN threat_models_threatmodel model
              ON model.id = threat.threat_model_id AND model.retired_at IS NULL
            JOIN status_counted_threat_control counted ON counted.threat_id = threat.id
            WHERE link.risk_id = %s
            UNION
            SELECT link.control_id
            FROM risks_riskresponsecontrol link
            JOIN risks_riskresponse response
              ON response.id = link.response_id AND response.strategy = 'reduce'
            JOIN status_control_share control ON control.control_id = link.control_id
            WHERE response.risk_id = %s
              AND control.status NOT IN ('recommended', 'rejected', 'decommissioned')
              AND EXISTS (
                  SELECT 1 FROM status_item_ancestor line
                  WHERE (line.item_id = %s AND line.ancestor_id = control.item_id)
                     OR (line.item_id = control.item_id AND line.ancestor_id = %s))
              AND NOT EXISTS (
                  SELECT 1 FROM status_control_opted_out opted
                  WHERE opted.item_id = %s AND opted.control_id = control.control_id)
            """,
            [risk.pk, risk.pk, *([risk.portfolio_item_id] * 3)],
        )
        control_ids = [control_id for (control_id,) in cursor.fetchall()]
    controls = list(
        Control.objects.filter(pk__in=control_ids).select_related("portfolio_item")
    )
    states = control_states(control_ids)
    for control in controls:
        control.shown_verification = states[control.pk].verification
        control.evidence_from = states[control.pk].passed_at
        control.share = states[control.pk].share
    return sorted(controls, key=lambda control: (control.share, control.number))
