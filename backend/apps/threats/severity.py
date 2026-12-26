"""Severity from likelihood and impact.

Each is scored 1 to 5 and multiplied. The bands are those of the 5x5 matrix,
and risks use the same ones.
"""

from django.db.models import Case, CharField, F, IntegerField, Q, Value, When

from .models import Severity

# CycloneDX words for the scores. "very-high" is offered by CycloneDX but not
# by Precogly: an imported one scores 4.
LIKELIHOOD_LEVELS = ("very-low", "low", "medium", "high", "certain")
IMPACT_LEVELS = ("negligible", "low", "moderate", "major", "catastrophic")

# The highest score of each band.
BANDS = (
    (2, Severity.NEGLIGIBLE),
    (6, Severity.LOW),
    (12, Severity.MEDIUM),
    (19, Severity.HIGH),
    (25, Severity.CRITICAL),
)
SEVERITY_RANK = {
    Severity.NEGLIGIBLE: 1,
    Severity.LOW: 2,
    Severity.MEDIUM: 3,
    Severity.HIGH: 4,
    Severity.CRITICAL: 5,
}


def level_for_score(score) -> str:
    for highest, level in BANDS:
        if score <= highest:
            return level.value
    return Severity.CRITICAL.value


def severity_of(likelihood, impact) -> str:
    """The severity, or "" unless both are set."""
    if likelihood is None or impact is None:
        return ""
    return level_for_score(likelihood * impact)


def likelihood_score(level) -> int | None:
    if level == "very-high":
        return 4
    return LIKELIHOOD_LEVELS.index(level) + 1 if level in LIKELIHOOD_LEVELS else None


def impact_score(level) -> int | None:
    return IMPACT_LEVELS.index(level) + 1 if level in IMPACT_LEVELS else None


def shown_severity_expression(prefix=""):
    """``InstanceThreat.shown_severity`` in the database, to filter and count."""
    whens = []
    for likelihood in range(1, 6):
        for impact in range(1, 6):
            whens.append(
                When(
                    Q(**{f"{prefix}likelihood": likelihood, f"{prefix}impact": impact}),
                    then=Value(severity_of(likelihood, impact)),
                )
            )
    return Case(*whens, default=F(f"{prefix}severity"), output_field=CharField())


def severity_rank_expression(expression_name="shown_severity"):
    """1 to 5, and 0 for a threat that is not rated."""
    return Case(
        *(
            When(**{expression_name: level.value}, then=Value(rank))
            for level, rank in SEVERITY_RANK.items()
        ),
        default=Value(0),
        output_field=IntegerField(),
    )
