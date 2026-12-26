"""
Controls, and the proof that they work.

A control belongs to a portfolio item and is available to every item below it.
Whether it is Verified, and whether a requirement is met, comes only from
reviewed evidence. Both are worked out when read (``status.py``) and never
stored.
"""

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.compliance.models import StandardRequirement
from apps.core.links import validate_links
from apps.core.models import (
    ApprovalMethod,
    ApprovalModel,
    OwnedModel,
    RefIdModel,
    TimestampedModel,
    exactly_one_set,
)
from apps.threats.models import ControlCategory, CountermeasureLibrary


class ControlStatus(models.TextChoices):
    """CycloneDX implementation status, without "verified": that is only ever
    computed from evidence. CycloneDX also uses it for risk responses."""

    RECOMMENDED = "recommended", "Recommended"
    PROPOSED = "proposed", "Proposed"
    APPROVED = "approved", "Approved"
    PLANNED = "planned", "Planned"
    IN_PROGRESS = "in-progress", "In progress"
    IMPLEMENTED = "implemented", "Implemented"
    REJECTED = "rejected", "Rejected"
    DECOMMISSIONED = "decommissioned", "Decommissioned"


# These never count towards a threat, a requirement or a risk.
STOPPED_STATUSES = (ControlStatus.REJECTED, ControlStatus.DECOMMISSIONED)


class Control(RefIdModel, OwnedModel, TimestampedModel):
    """What an item does to stop threats and satisfy requirements."""

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.RESTRICT, related_name="controls"
    )
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="controls"
    )
    number = models.PositiveIntegerField(help_text="Unique in the organization")
    countermeasure_library = models.ForeignKey(
        CountermeasureLibrary,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="controls",
        help_text="Empty for a custom control",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    category = models.CharField(
        max_length=20, choices=ControlCategory.choices, blank=True, default=""
    )
    status = models.CharField(
        max_length=20, choices=ControlStatus.choices, default=ControlStatus.PROPOSED
    )
    left_implemented_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="When it last stopped being Implemented; earlier passes no longer count",
    )
    effectiveness = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
        help_text="0 to 1, set by a person",
    )
    implemented_by_parties = ArrayField(
        models.CharField(max_length=255),
        default=list,
        blank=True,
        help_text="Teams or vendors",
    )
    external_ticket_url = models.URLField(max_length=500, blank=True, default="")
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["number"]
        constraints = [
            *OwnedModel.Meta.constraints,
            models.UniqueConstraint(
                fields=["organization", "number"], name="unique_control_number"
            ),
            models.UniqueConstraint(fields=["ref_id"], name="unique_control_ref"),
            models.CheckConstraint(
                condition=models.Q(effectiveness__isnull=True)
                | models.Q(effectiveness__range=(0, 1)),
                name="control_effectiveness_0_to_1",
            ),
        ]

    def __str__(self):
        return f"{self.display_number} {self.name}"

    def save(self, *args, **kwargs):
        if self.number is None:
            from .numbering import next_control_number

            self.number = next_control_number()
        super().save(*args, **kwargs)

    @property
    def display_number(self) -> str:
        return f"C{self.number}"


class ControlRequirement(TimestampedModel):
    """This control satisfies this requirement, from this item down.

    The item is part of the link: a control may be inherited by four systems,
    and one of them linking it says nothing about the other three.
    """

    control = models.ForeignKey(
        Control, on_delete=models.CASCADE, related_name="requirement_links"
    )
    requirement = models.ForeignKey(
        StandardRequirement, on_delete=models.PROTECT, related_name="control_links"
    )
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.CASCADE, related_name="+"
    )
    from_threat = models.BooleanField(
        default=False, help_text="Added because the source threat has the control"
    )

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(
                fields=["control", "requirement", "portfolio_item"],
                name="unique_control_requirement",
            )
        ]


class RequirementControlRemoval(TimestampedModel):
    """A control a person took off a threat requirement while the threat keeps
    it, so Precogly does not add it again."""

    requirement = models.ForeignKey(
        StandardRequirement, on_delete=models.CASCADE, related_name="removed_controls"
    )
    control = models.ForeignKey(
        Control, on_delete=models.CASCADE, related_name="requirement_removals"
    )
    removed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["requirement", "control"], name="unique_requirement_removal"
            )
        ]


class DecisionState(models.TextChoices):
    PROPOSED = "proposed", "Waiting for approval"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class InheritanceOptOut(ApprovalModel, TimestampedModel):
    """An item marks one inherited control or requirement as not applicable, for
    itself and the items below. Counts only once approved."""

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.CASCADE, related_name="opt_outs"
    )
    control = models.ForeignKey(
        Control,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="opt_outs",
    )
    requirement = models.ForeignKey(
        StandardRequirement,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="opt_outs",
    )
    reason = models.TextField()
    state = models.CharField(
        max_length=10, choices=DecisionState.choices, default=DecisionState.PROPOSED
    )
    ended_at = models.DateTimeField(null=True, blank=True)
    ended_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(("control", "requirement")),
                name="opt_out_control_or_requirement",
            ),
            *(
                models.UniqueConstraint(
                    fields=["portfolio_item", subject],
                    condition=models.Q(
                        **{f"{subject}__isnull": False},
                        state__in=["proposed", "approved"],
                        ended_at__isnull=True,
                    ),
                    name=f"one_live_opt_out_per_{subject}",
                )
                for subject in ("control", "requirement")
            ),
        ]


class ChangeRequest(ApprovalModel, TimestampedModel):
    """A change that could hide a failure. Nothing changes until it is approved."""

    class Change(models.TextChoices):
        REJECT = "reject", "Reject the control"
        DECOMMISSION = "decommission", "Decommission the control"
        UNLINK_REQUIREMENT = "unlink-requirement", "Remove from the requirement"
        CLOSE_REQUIREMENT = "close-requirement", "Close the requirement"

    change = models.CharField(max_length=20, choices=Change.choices)
    control = models.ForeignKey(
        Control,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="change_requests",
    )
    requirement = models.ForeignKey(
        StandardRequirement,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="change_requests",
    )
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="+",
        help_text="Which link, for unlink-requirement",
    )
    reason = models.TextField()
    state = models.CharField(
        max_length=10, choices=DecisionState.choices, default=DecisionState.PROPOSED
    )

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    change__in=["reject", "decommission"],
                    control__isnull=False,
                    requirement__isnull=True,
                    portfolio_item__isnull=True,
                )
                | models.Q(
                    change="unlink-requirement",
                    control__isnull=False,
                    requirement__isnull=False,
                    portfolio_item__isnull=False,
                )
                | models.Q(
                    change="close-requirement",
                    control__isnull=True,
                    requirement__isnull=False,
                    portfolio_item__isnull=True,
                ),
                name="change_request_subject",
            ),
            models.UniqueConstraint(
                fields=["control", "requirement", "portfolio_item"],
                condition=models.Q(state="proposed"),
                nulls_distinct=False,
                name="one_waiting_change_request",
            ),
        ]


class VerificationPlan(OwnedModel, TimestampedModel):
    """Groups tests, such as a pentest. Covers its item and the items below."""

    class Type(models.TextChoices):
        PENTEST = "pentest", "Pentest"
        SECURITY_ASSESSMENT = "security-assessment", "Security assessment"
        CONTROL_CHECK = "control-check", "Control check"
        COMPLIANCE_ASSESSMENT = "compliance-assessment", "Compliance assessment"
        THREAT_MODEL_DRIVEN = "threat-model-driven", "Threat model driven"
        OTHER = "other", "Other"

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.RESTRICT,
        related_name="verification_plans",
    )
    name = models.CharField(max_length=255)
    type = models.CharField(max_length=30, choices=Type.choices)
    description = models.TextField(blank=True, default="")
    start_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        ordering = ["-id"]
        constraints = [
            # Always a user, because owning a plan gives rights.
            models.CheckConstraint(
                condition=models.Q(owner__isnull=False, owner_name=""),
                name="plan_owner_is_a_user",
            )
        ]

    def __str__(self):
        return self.name


class EvidenceRecord(TimestampedModel):
    """One piece of evidence, or one test in a plan. They are the same thing:
    someone says what they saw, and someone else reviews it."""

    class State(models.TextChoices):
        OPEN = "open", "Open"
        AWAITING_REVIEW = "awaiting-review", "Awaiting review"
        REVIEWED = "reviewed", "Reviewed"

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.RESTRICT, related_name="evidence"
    )
    plan = models.ForeignKey(
        VerificationPlan,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="tests",
    )
    name = models.CharField(max_length=255, blank=True, default="")
    text = models.TextField(blank=True, default="")
    links = models.JSONField(default=list, blank=True, validators=[validate_links])
    state = models.CharField(
        max_length=20, choices=State.choices, default=State.AWAITING_REVIEW
    )
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="added_evidence",
    )
    added_at = models.DateTimeField(null=True, blank=True)
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_evidence",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    approval_method = models.CharField(
        max_length=20, choices=ApprovalMethod.choices, blank=True, default=""
    )
    override_reason = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-added_at", "-id"]
        indexes = [
            models.Index(
                fields=["portfolio_item"],
                condition=models.Q(state="awaiting-review"),
                name="evidence_awaiting_review",
            )
        ]
        constraints = [
            # Only a plan test can be open. Anything else says something.
            models.CheckConstraint(
                condition=models.Q(state="open", plan__isnull=False)
                | (
                    ~models.Q(state="open")
                    & models.Q(added_at__isnull=False)
                    & (~models.Q(text="") | ~models.Q(links=[]))
                ),
                name="evidence_has_content",
            ),
            models.CheckConstraint(
                condition=models.Q(state="reviewed", reviewed_at__isnull=False)
                | (~models.Q(state="reviewed") & models.Q(reviewed_at__isnull=True)),
                name="evidence_reviewed_at",
            ),
        ]

    def __str__(self):
        return self.name or self.text[:60] or f"Evidence {self.pk}"


class EvidenceTarget(TimestampedModel):
    """What a record covers, and the reviewer's result for it."""

    class Outcome(models.TextChoices):
        PASS = "pass", "Pass"
        FAIL = "fail", "Fail"

    record = models.ForeignKey(
        EvidenceRecord, on_delete=models.CASCADE, related_name="targets"
    )
    control = models.ForeignKey(
        Control,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="evidence_targets",
    )
    requirement = models.ForeignKey(
        StandardRequirement,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="evidence_targets",
    )
    outcome = models.CharField(
        max_length=10, choices=Outcome.choices, blank=True, default=""
    )
    comment = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(("control", "requirement")),
                name="evidence_target_control_or_requirement",
            ),
            models.UniqueConstraint(
                fields=["record", "control"],
                condition=models.Q(control__isnull=False),
                name="unique_evidence_control",
            ),
            models.UniqueConstraint(
                fields=["record", "requirement"],
                condition=models.Q(requirement__isnull=False),
                name="unique_evidence_requirement",
            ),
        ]


class ActivityEntry(TimestampedModel):
    """The Activity list of a control, requirement, evidence record or risk, and
    the comments on it. Rows are only added."""

    SUBJECTS = ("control", "requirement", "evidence", "risk")

    class Kind(models.TextChoices):
        CREATED = "created", "Created"
        EDITED = "edited", "Edited"
        STATUS_CHANGED = "status-changed", "Status changed"
        LINKED = "linked", "Linked"
        UNLINKED = "unlinked", "Unlinked"
        EVIDENCE = "evidence", "Evidence"
        REVIEWED = "reviewed", "Reviewed"
        REQUESTED = "requested", "Approval requested"
        DECIDED = "decided", "Decided"
        CLOSED = "closed", "Closed"
        REOPENED = "reopened", "Reopened"
        COMMENT = "comment", "Comment"

    control = models.ForeignKey(
        Control,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="activity",
    )
    requirement = models.ForeignKey(
        StandardRequirement,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="activity",
    )
    evidence = models.ForeignKey(
        EvidenceRecord,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="activity",
    )
    risk = models.ForeignKey(
        "risks.Risk",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="activity",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        help_text="Empty when Precogly did it",
    )
    client = models.CharField(max_length=100, default="web")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    text = models.TextField(blank=True, default="")
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(
                    ("control", "requirement", "evidence", "risk")
                ),
                name="activity_one_subject",
            )
        ]
