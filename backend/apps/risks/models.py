"""
Risks of a portfolio item, and the dated assessments of them.

Risks are the working copy: residual risk is worked out from the controls when
it is read (``apps.controls.status``). Submitting an assessment freezes a copy,
so what the business owner approves never changes.
"""

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.controls.models import Control, ControlStatus
from apps.core.models import (
    ApprovalModel,
    OwnedModel,
    RefIdModel,
    TimestampedModel,
    exactly_one_set,
)
from apps.threats.models import InstanceThreat, Severity


class Risk(RefIdModel, OwnedModel, TimestampedModel):
    """What could hurt the business through an item."""

    class Status(models.TextChoices):  # CycloneDX risk.status
        IDENTIFIED = "identified", "Identified"
        ASSESSED = "assessed", "Assessed"
        TREATED = "treated", "Treated"
        MONITORED = "monitored", "Monitored"
        RETIRED = "retired", "Retired"

    class Methodology(models.TextChoices):
        MATRIX = "qualitative-matrix", "Matrix (likelihood x impact)"
        OWASP = "owasp-risk-rating", "OWASP Risk Rating"
        MANUAL = "manual", "Manual"

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.RESTRICT, related_name="risks"
    )
    name = models.CharField(max_length=255)
    statement = models.TextField(
        help_text="Source, event and impact in one sentence", blank=True, default=""
    )
    description = models.TextField(blank=True, default="")
    domains = ArrayField(
        models.CharField(max_length=100),
        default=list,
        blank=True,
        help_text="CycloneDX domains, such as security and regulatory",
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.IDENTIFIED
    )
    methodology = models.CharField(
        max_length=20, choices=Methodology.choices, default=Methodology.MATRIX
    )
    rationale = models.TextField(
        blank=True, default="", help_text="Why it is rated by hand"
    )
    inherent_likelihood = models.PositiveSmallIntegerField(null=True, blank=True)
    inherent_impact = models.PositiveSmallIntegerField(null=True, blank=True)
    inherent_owasp_vector = models.CharField(max_length=255, blank=True, default="")
    manual_inherent_level = models.CharField(
        max_length=20, choices=Severity.choices, blank=True, default=""
    )
    manual_residual_level = models.CharField(
        max_length=20, choices=Severity.choices, blank=True, default=""
    )
    target_level = models.CharField(
        max_length=20, choices=Severity.choices, blank=True, default=""
    )
    threats = models.ManyToManyField(
        InstanceThreat, through="RiskThreat", related_name="risks"
    )
    business_objectives = models.ManyToManyField(
        "systems.BusinessObjective", blank=True, related_name="risks"
    )
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            *OwnedModel.Meta.constraints,
            models.UniqueConstraint(fields=["ref_id"], name="unique_risk_ref"),
            models.CheckConstraint(
                condition=~models.Q(methodology="manual") | ~models.Q(rationale=""),
                name="manual_risk_has_rationale",
            ),
            *(
                models.CheckConstraint(
                    condition=models.Q(**{f"inherent_{score}__isnull": True})
                    | models.Q(**{f"inherent_{score}__range": (1, 5)}),
                    name=f"risk_{score}_1_to_5",
                )
                for score in ("likelihood", "impact")
            ),
        ]

    def __str__(self):
        return self.name


class RiskThreat(TimestampedModel):
    """A threat behind a risk, from the models of the item or an item below it."""

    risk = models.ForeignKey(
        Risk, on_delete=models.CASCADE, related_name="threat_links"
    )
    threat = models.ForeignKey(
        InstanceThreat, on_delete=models.CASCADE, related_name="risk_links"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["risk", "threat"], name="unique_risk_threat"
            ),
        ]

    def __str__(self):
        return f"{self.risk} <- {self.threat}"


class RiskResponse(RefIdModel, OwnedModel, TimestampedModel):
    """What is done about a risk."""

    class Strategy(models.TextChoices):  # CycloneDX riskResponse.strategy
        REDUCE = "reduce", "Reduce"
        ACCEPT = "accept", "Accept"
        SHARE = "share", "Share"
        AVOID = "avoid", "Avoid"

    class Cost(models.TextChoices):
        TRIVIAL = "trivial", "Trivial"
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"
        EXTREME = "extreme", "Extreme"

    class Priority(models.TextChoices):
        NONE = "none", "None"
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"
        CRITICAL = "critical", "Critical"

    risk = models.ForeignKey(Risk, on_delete=models.CASCADE, related_name="responses")
    strategy = models.CharField(max_length=20, choices=Strategy.choices)
    description = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=20, choices=ControlStatus.choices, default=ControlStatus.PLANNED
    )
    controls = models.ManyToManyField(
        Control, through="RiskResponseControl", related_name="risk_responses"
    )
    effectiveness = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
        help_text="A note about the response. Residual risk never reads it",
    )
    cost = models.CharField(max_length=20, choices=Cost.choices, blank=True, default="")
    priority = models.CharField(
        max_length=20, choices=Priority.choices, blank=True, default=""
    )
    target_date = models.DateField(null=True, blank=True)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta(OwnedModel.Meta):
        ordering = ["id"]

    def __str__(self):
        return f"{self.risk} - {self.strategy}"


class RiskResponseControl(TimestampedModel):
    """A control a response relies on: available to the item, or owned by an
    item below it."""

    response = models.ForeignKey(
        RiskResponse, on_delete=models.CASCADE, related_name="control_links"
    )
    control = models.ForeignKey(
        Control, on_delete=models.CASCADE, related_name="risk_response_links"
    )

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(
                fields=["response", "control"], name="unique_risk_response_control"
            ),
        ]


def default_assessment_types():
    return ["security"]


class RiskAssessment(RefIdModel, ApprovalModel, TimestampedModel):
    """A dated review of an item's risks that ends with a conclusion."""

    class Cadence(models.TextChoices):
        INITIAL = "initial", "Initial"
        PERIODIC = "periodic", "Periodic"
        CONTINUOUS = "continuous", "Continuous"
        TRIGGERED = "triggered", "Triggered"
        AD_HOC = "ad-hoc", "Ad hoc"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        IN_PROGRESS = "in-progress", "In progress"
        COMPLETED = "completed", "Waiting for approval"
        APPROVED = "approved", "Approved"
        SUPERSEDED = "superseded", "Superseded"

    class Conclusion(models.TextChoices):
        ACCEPTABLE = "acceptable", "Acceptable"
        UNACCEPTABLE = "unacceptable", "Unacceptable"
        INCONCLUSIVE = "inconclusive", "Inconclusive"

    # Submitted, so its document is frozen.
    FROZEN_STATUSES = (Status.COMPLETED, Status.APPROVED, Status.SUPERSEDED)

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.RESTRICT,
        related_name="risk_assessments",
    )
    name = models.CharField(max_length=255)
    types = ArrayField(
        models.CharField(max_length=50), default=default_assessment_types
    )
    cadence = models.CharField(
        max_length=20, choices=Cadence.choices, default=Cadence.AD_HOC
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT
    )
    performed_at = models.DateField()
    scope = models.TextField(blank=True, default="")
    summary = models.TextField(blank=True, default="")
    conclusion = models.CharField(
        max_length=20, choices=Conclusion.choices, blank=True, default=""
    )
    assumptions = ArrayField(models.TextField(), default=list, blank=True)
    recommendations = ArrayField(models.TextField(), default=list, blank=True)
    next_review = models.DateField(null=True, blank=True)
    assessors = models.ManyToManyField(
        settings.AUTH_USER_MODEL, blank=True, related_name="+"
    )
    overall_level = models.CharField(
        max_length=20,
        choices=Severity.choices,
        blank=True,
        default="",
        help_text="The highest residual, frozen with the document",
    )
    document = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ["-performed_at", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["ref_id"], name="unique_assessment_ref"),
            models.UniqueConstraint(
                fields=["portfolio_item"],
                condition=models.Q(status="approved"),
                name="one_approved_assessment_per_item",
            ),
            models.CheckConstraint(
                condition=models.Q(types__len__gte=1), name="assessment_has_a_type"
            ),
            models.CheckConstraint(
                condition=models.Q(
                    status__in=["draft", "in-progress"], document__isnull=True
                )
                | (
                    models.Q(
                        status__in=["completed", "approved", "superseded"],
                        document__isnull=False,
                    )
                    & ~models.Q(conclusion="")
                ),
                name="submitted_assessment_is_frozen",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def is_frozen(self) -> bool:
        return self.status in self.FROZEN_STATUSES


class RiskAssessmentRisk(TimestampedModel):
    """A risk in an assessment, or left out of it with a reason."""

    assessment = models.ForeignKey(
        RiskAssessment, on_delete=models.CASCADE, related_name="risk_rows"
    )
    risk = models.ForeignKey(
        Risk, on_delete=models.CASCADE, related_name="assessment_rows"
    )
    left_out_reason = models.TextField(blank=True, default="")
    content_digest = models.CharField(max_length=64, blank=True, default="")
    residual_level = models.CharField(
        max_length=20, choices=Severity.choices, blank=True, default=""
    )

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(
                fields=["assessment", "risk"], name="unique_assessment_risk"
            )
        ]


class RiskAssessmentTrigger(TimestampedModel):
    """What the assessment was triggered by, such as C9 failing."""

    assessment = models.ForeignKey(
        RiskAssessment, on_delete=models.CASCADE, related_name="triggers"
    )
    control = models.ForeignKey(
        Control, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    threat = models.ForeignKey(
        InstanceThreat,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="+",
    )
    threat_model_version = models.ForeignKey(
        "threat_models.ThreatModelVersion",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(
                    ("control", "threat", "threat_model_version")
                ),
                name="assessment_trigger_one_subject",
            )
        ]
