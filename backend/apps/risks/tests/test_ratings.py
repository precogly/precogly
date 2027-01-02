"""The three ratings of a risk, for each method."""

import pytest

from apps.risks import owasp
from apps.risks.models import Risk
from apps.risks.ratings import inherent_rating, residual_rating

VECTOR = "SL:5/M:9/O:7/S:9/ED:7/EE:5/A:6/ID:3/LC:7/LI:5/LAV:1/LAC:7/FD:3/RD:5/NC:5/PV:7"


def test_matrix_controls_lower_the_likelihood_only():
    risk = Risk(inherent_likelihood=5, inherent_impact=5)
    assert inherent_rating(risk).level == "critical"
    residual = residual_rating(risk, 0.8)
    assert (residual.likelihood, residual.impact, residual.level) == (1, 5, "low")


def test_without_controls_that_count_residual_equals_inherent():
    risk = Risk(inherent_likelihood=4, inherent_impact=5)
    assert residual_rating(risk, 0.0) == inherent_rating(risk)


def test_a_risk_with_half_a_rating_is_not_rated():
    assert inherent_rating(Risk(inherent_likelihood=4)).level == ""
    assert residual_rating(Risk(inherent_likelihood=4), 0.5).level == ""


def test_owasp_takes_the_mean_of_each_side():
    score = owasp.score_of(VECTOR)
    assert (score.likelihood, score.impact) == (6.4, 5.0)
    assert (score.likelihood_band, score.impact_band) == ("high", "medium")
    assert score.level == "high"
    assert score.after_controls(0.9).likelihood == 0.6
    assert score.after_controls(0.9).level == "low"


@pytest.mark.parametrize(
    "vector",
    [
        "",
        "SL:5",
        VECTOR + "/SL:5",
        VECTOR.replace("SL:5", "SL:x"),
        VECTOR.replace("SL:5", "SL:"),
        VECTOR.replace("SL:5", "SL:12"),
    ],
)
def test_a_vector_needs_each_factor_once(vector):
    with pytest.raises(ValueError):
        owasp.factors_of(vector)


def test_manual_levels_are_never_worked_out():
    risk = Risk(
        methodology="manual",
        manual_inherent_level="high",
        manual_residual_level="medium",
    )
    assert inherent_rating(risk).level == "high"
    assert residual_rating(risk, 0.9).level == "medium"
