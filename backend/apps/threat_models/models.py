"""
Threat model domain models.
"""

import uuid

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver

from apps.core.models import OwnedModel, RefIdModel, TimestampedModel
from apps.organizations.access import reachable_item_ids
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area


class ThreatModelQuerySet(models.QuerySet):
    """Queries about who may read which threat models."""

    def visible_to(self, user, minimum=AccessLevel.READ):
        """Narrow to the threat models `user` may read (or write, or approve).

        A threat model has no access rules of its own: they are those of its
        portfolio item, for the Threat Models area.
        """
        return self.filter(
            portfolio_item_id__in=reachable_item_ids(user, Area.THREAT_MODELS, minimum)
        )

    def in_use(self):
        """Without the retired ones, which work as if they were deleted."""
        return self.filter(retired_at__isnull=True)

    def for_listing(self):
        """What ``ThreatModelListSerializer`` reads, in a fixed number of queries.

        Shared by the list endpoint and the MCP reader (R40): the related rows
        come in one join and the blueprint count as an annotation, so the
        query count does not grow with the number of models.
        """
        return self.select_related("created_by", "portfolio_item", "state").annotate(
            listed_blueprint_count=models.Count("blueprints", distinct=True)
        )


LIFECYCLE_PHASES = (
    "design",
    "pre-build",
    "build",
    "post-build",
    "operations",
    "discovery",
    "decommission",
)

METHODOLOGIES = (
    "STRIDE",
    "LINDDUN",
    "PASTA",
    "MAESTRO",
    "OWASP",
    "TRIKE",
    "VAST",
    "ATFAA",
    "attack-tree",
)


def default_methodologies():
    return ["STRIDE"]


class ThreatModel(TimestampedModel):
    """Threat model."""

    objects = ThreatModelQuerySet.as_manager()

    # A model stays with its item: it can't be moved to another one.
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.CASCADE,
        related_name="threat_models",
    )
    is_main = models.BooleanField(
        default=False, help_text="Portfolio shows the status of the item's main model"
    )
    # The document identity: a BOM-Link points at it (item 12, H13).
    serial_number = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_threat_models",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    format_metadata = models.JSONField(default=dict, blank=True)
    # The threat modelling methodologies in use: spec values or custom names
    # (section 4.8, item 9).
    methodologies = ArrayField(
        models.CharField(max_length=100),
        default=default_methodologies,
        blank=True,
    )
    lifecycle_phase = models.CharField(
        max_length=20,
        choices=[(value, value) for value in LIFECYCLE_PHASES],
        blank=True,
        default="",
    )
    # Retired: read-only, never the main model, and its threats count nowhere.
    retired_at = models.DateTimeField(null=True, blank=True)
    retired_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        ordering = ["-updated_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(retired_at__isnull=True) | models.Q(is_main=False),
                name="retired_model_is_not_main",
            ),
            models.UniqueConstraint(
                fields=["portfolio_item"],
                condition=models.Q(is_main=True),
                name="one_main_threat_model_per_item",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def is_retired(self) -> bool:
        return self.retired_at is not None

    @property
    def organization(self):
        return self.portfolio_item.organization

    @property
    def organization_id(self):
        return self.portfolio_item.organization_id

    # The structural rows (components, zones, boundaries, flows, data assets,
    # diagrams, out-of-scope items) belong to a Blueprint, not to the model.
    # These properties read across every blueprint of the model, which is what
    # most readers want: "every component in this threat model". A writer must
    # pick a blueprint.

    @property
    def default_blueprint(self):
        """The first blueprint; every model has at least one (created on save)."""
        return self.blueprints.order_by("display_order", "created_at", "id").first()

    @property
    def dfds(self):
        from apps.diagrams.models import DFD

        return DFD.objects.filter(blueprint__threat_model=self)

    @property
    def components(self):
        from apps.systems.models import OrgsystemComponent

        return OrgsystemComponent.objects.filter(blueprint__threat_model=self)

    @property
    def flows(self):
        from apps.systems.models import Flow

        return Flow.objects.filter(blueprint__threat_model=self)

    @property
    def zones(self):
        from apps.systems.models import Zone

        return Zone.objects.filter(blueprint__threat_model=self)

    @property
    def boundaries(self):
        from apps.systems.models import Boundary

        return Boundary.objects.filter(blueprint__threat_model=self)

    @property
    def data_assets(self):
        from apps.systems.models import DataAsset

        return DataAsset.objects.filter(blueprint__threat_model=self)

    @property
    def out_of_scope_items(self):
        return OutOfScopeItem.objects.filter(blueprint__threat_model=self)


# The CycloneDX 2.0 blueprint model types. A blueprint declares at least one.
MODEL_TYPES = (
    "architecture",
    "behavioral",
    "conceptual",
    "data-flow",
    "deployment",
    "logical",
    "network",
    "operational",
    "physical",
    "process",
)
DEFAULT_MODEL_TYPE = "data-flow"


def default_model_types():
    return [DEFAULT_MODEL_TYPE]


class Blueprint(RefIdModel, TimestampedModel):
    """One structural model of the system: its components, zones, boundaries,
    flows, data assets and diagrams.

    A threat model is the document; its blueprints are the structural views
    (a data flow view, a network view, a variant per region). Threats, controls
    and risks stay on the threat model and may target rows of any blueprint.
    Every model has at least one blueprint, created with it.
    """

    threat_model = models.ForeignKey(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="blueprints",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    model_types = models.JSONField(
        default=default_model_types,
        blank=True,
        help_text="CycloneDX model types this blueprint represents; at least one",
    )
    scope_description = models.TextField(blank=True)
    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        # No unique rule on the name: the spec allows duplicates (H14).
        ordering = ["display_order", "created_at", "id"]

    def __str__(self):
        return f"{self.name} ({self.threat_model})"


ASSUMPTION_TOPICS = (
    "availability",
    "business",
    "compliance",
    "operational",
    "performance",
    "security",
    "technical",
)


class Assumption(RefIdModel, OwnedModel, TimestampedModel):
    """An assumption a blueprint rests on (section 4.8, item 6)."""

    class Validity(models.TextChoices):
        UNVERIFIED = "unverified", "Unverified"
        VERIFIED = "verified", "Verified"
        INVALID = "invalid", "Invalid"
        UNKNOWN = "unknown", "Unknown"

    blueprint = models.ForeignKey(
        Blueprint, on_delete=models.CASCADE, related_name="assumptions"
    )
    description = models.TextField()
    topic = models.CharField(
        max_length=20,
        choices=[(value, value) for value in ASSUMPTION_TOPICS],
        blank=True,
        default="",
    )
    validity = models.CharField(
        max_length=20, choices=Validity.choices, default=Validity.UNVERIFIED
    )
    impact = models.TextField(blank=True, default="")
    validation_method = models.TextField(blank=True, default="")
    validation_date = models.DateTimeField(null=True, blank=True)
    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta(OwnedModel.Meta):
        ordering = ["display_order", "id"]

    def __str__(self):
        return self.description[:60]


class AssumptionComponent(TimestampedModel):
    """A component an assumption relates to (spec ``relatedAssets``, M13)."""

    assumption = models.ForeignKey(
        Assumption, on_delete=models.CASCADE, related_name="component_links"
    )
    component = models.ForeignKey(
        "systems.OrgsystemComponent",
        on_delete=models.CASCADE,
        related_name="assumption_links",
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["assumption", "component"], name="unique_assumption_component"
            ),
        ]


class ThreatModelState(TimestampedModel):
    """Counters a model carries, kept off the model row (H4, I7).

    A whole-row save of a threat model from a stale copy must not move a
    counter back, so the counters live here and are written only under a row
    lock by ``threat_models.numbering``. One row per model, created with it.
    """

    threat_model = models.OneToOneField(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="state",
    )
    next_threat_number = models.PositiveIntegerField(default=1)
    # The document version and the digest of the last exported document (M2,
    # N2): the version is raised by an export only when the digest changed.
    document_version = models.PositiveIntegerField(default=0)
    document_digest = models.CharField(max_length=64, blank=True, default="")

    def __str__(self):
        return f"state of {self.threat_model}"


class ThreatModelChange(TimestampedModel):
    """The change log of a threat model. Rows are only added."""

    class Kind(models.TextChoices):
        CHANGE = "change", "Change"
        NOTE = "note", "Note"

    threat_model = models.ForeignKey(
        ThreatModel, on_delete=models.CASCADE, related_name="changes"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    client = models.CharField(
        max_length=100, default="web", help_text="web, or the app: Claude Code"
    )
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.CHANGE)
    summary = models.TextField(help_text="added T14, or the note itself")
    object_type = models.CharField(max_length=30, blank=True, default="")
    object_label = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return self.summary


class ThreatModelVersion(TimestampedModel):
    """A frozen copy of a threat model that someone attested or approved.

    A signed version never changes, and only an Admin can delete it. The database
    refuses anything else.
    """

    class State(models.TextChoices):
        ATTESTED = "attested", "Attested"
        IN_REVIEW = "in-review", "In review"
        APPROVED = "approved", "Approved"
        CHANGES_REQUESTED = "changes-requested", "Changes requested"
        REPLACED = "replaced", "Replaced"

    class SignMethod(models.TextChoices):
        ATTESTED = "attested", "Attested by the team"
        SECOND_PERSON = "second-person", "Second person"
        SELF = "self", "Self-approved"
        ADMIN_OVERRIDE = "admin-override", "Admin override"

    SIGNED_STATES = (State.ATTESTED, State.APPROVED)

    threat_model = models.ForeignKey(
        ThreatModel, on_delete=models.RESTRICT, related_name="versions"
    )
    number = models.PositiveIntegerField(null=True, blank=True)
    state = models.CharField(max_length=20, choices=State.choices)
    document = models.JSONField(help_text="The CycloneDX document of the frozen copy")
    content_digest = models.CharField(max_length=64)
    last_change = models.ForeignKey(
        ThreatModelChange,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        help_text="The last change it includes",
    )
    note = models.TextField(blank=True, default="")
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    submitted_at = models.DateTimeField(null=True, blank=True)
    signed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    signed_at = models.DateTimeField(null=True, blank=True)
    sign_method = models.CharField(
        max_length=20, choices=SignMethod.choices, blank=True, default=""
    )
    override_reason = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    state__in=["attested", "approved"],
                    number__isnull=False,
                    signed_at__isnull=False,
                )
                | models.Q(
                    state__in=["in-review", "changes-requested", "replaced"],
                    number__isnull=True,
                ),
                name="signed_version_has_a_number",
            ),
            models.UniqueConstraint(
                fields=["threat_model", "number"],
                condition=models.Q(number__isnull=False),
                name="unique_version_number",
            ),
            models.UniqueConstraint(
                fields=["threat_model"],
                condition=models.Q(state="in-review"),
                name="one_version_in_review",
            ),
        ]

    def __str__(self):
        return f"{self.threat_model} v{self.number or '?'}"

    @property
    def is_signed(self) -> bool:
        return self.state in self.SIGNED_STATES


class VersionReview(TimestampedModel):
    """What someone thought of a version. Never changes the version."""

    class Kind(models.TextChoices):
        NO_CONCERNS = "no-concerns", "No concerns"
        CHANGES_SUGGESTED = "changes-suggested", "Changes suggested"
        CHANGES_REQUESTED = "changes-requested", "Changes requested"
        COMMENT = "comment", "Comment"

    version = models.ForeignKey(
        ThreatModelVersion, on_delete=models.CASCADE, related_name="reviews"
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    comment = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(kind="no-concerns") | ~models.Q(comment=""),
                name="version_review_says_why",
            )
        ]


class ThreatModelRelationship(TimestampedModel):
    """Relationship between threat models."""

    class RelationType(models.TextChoices):
        DEPENDS_ON = "depends-on", "Depends on"
        RELATED_TO = "related-to", "Related to"
        SUPERSEDED_BY = "superseded-by", "Superseded by"

    source_threat_model = models.ForeignKey(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="outgoing_relationships",
    )
    target_threat_model = models.ForeignKey(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="incoming_relationships",
    )
    relation_type = models.CharField(max_length=20, choices=RelationType.choices)

    class Meta:
        unique_together = [
            "source_threat_model",
            "target_threat_model",
            "relation_type",
        ]

    def __str__(self):
        return f"{self.source_threat_model} {self.relation_type} {self.target_threat_model}"


class ThreatModelReferenceImage(TimestampedModel):
    """Reference image for threat model (whiteboard photos, architecture diagrams, etc.)."""

    threat_model = models.ForeignKey(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="reference_images",
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="uploaded_reference_images",
    )
    image = models.ImageField(
        upload_to="reference_images/%Y/%m/",
        help_text="Reference image file (JPEG, PNG, WebP)",
    )
    filename = models.CharField(
        max_length=255,
        help_text="Original filename for display",
    )
    description = models.TextField(
        blank=True,
        help_text="Optional description of what this image shows",
    )
    display_order = models.PositiveIntegerField(
        default=0,
        help_text="Order in gallery (lower = first)",
    )

    class Meta:
        ordering = ["display_order", "-created_at"]

    def __str__(self):
        return f"{self.filename} - {self.threat_model.name}"


class OutOfScopeItem(TimestampedModel):
    """Something a blueprint deliberately leaves out (the spec's scope exclusion)."""

    blueprint = models.ForeignKey(
        Blueprint,
        on_delete=models.CASCADE,
        related_name="out_of_scope_items",
    )
    name = models.CharField(max_length=255)
    reason = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class UseCase(RefIdModel, TimestampedModel):
    """Use case associated with a threat model (CycloneDX 2.0 TM-BOM)."""

    threat_model = models.ForeignKey(
        ThreatModel,
        on_delete=models.CASCADE,
        related_name="use_cases",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    flow_data = models.JSONField(
        default=dict,
        blank=True,
        help_text="Structured use case data: preconditions, postconditions, "
        "success_criteria, main_flow, alternative_flows, exceptions, notes",
    )
    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["display_order", "id"]

    def __str__(self):
        return self.name


def _component_or_flow_constraints(owner_field: str, prefix: str) -> list:
    """Exactly one of ``component`` or ``flow``, each linked once per owner."""
    return [
        models.CheckConstraint(
            condition=(
                models.Q(component__isnull=False, flow__isnull=True)
                | models.Q(component__isnull=True, flow__isnull=False)
            ),
            name=f"{prefix}_exactly_one_target",
        ),
        models.UniqueConstraint(
            fields=[owner_field, "component"],
            condition=models.Q(component__isnull=False),
            name=f"{prefix}_unique_component",
        ),
        models.UniqueConstraint(
            fields=[owner_field, "flow"],
            condition=models.Q(flow__isnull=False),
            name=f"{prefix}_unique_flow",
        ),
    ]


class UseCaseTarget(TimestampedModel):
    """A component or flow a use case involves (blueprint ``useCases[].assets``
    and ``.flows``, ``asset.useCases``). Any component category, data stores
    included."""

    use_case = models.ForeignKey(
        UseCase, on_delete=models.CASCADE, related_name="target_links"
    )
    component = models.ForeignKey(
        "systems.OrgsystemComponent",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="use_case_links",
    )
    flow = models.ForeignKey(
        "systems.Flow",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="use_case_links",
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = _component_or_flow_constraints("use_case", "use_case_target")


class UseCaseBusinessObjective(TimestampedModel):
    """A business objective a use case supports (``useCase.businessObjectives``)."""

    use_case = models.ForeignKey(
        UseCase, on_delete=models.CASCADE, related_name="business_objective_links"
    )
    business_objective = models.ForeignKey(
        "systems.BusinessObjective",
        on_delete=models.CASCADE,
        related_name="use_case_links",
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["use_case", "business_objective"],
                name="unique_use_case_business_objective",
            ),
        ]


class AbuseCase(RefIdModel, TimestampedModel):
    """How an adversary can misuse the system (``threats.abuseCases[]``).

    Lives on the model, like a use case, and links to use cases, threats,
    components and flows; every link is optional. The spec's abuse case has
    no properties, so nothing travels as a ``precogly:`` property on it.
    """

    threat_model = models.ForeignKey(
        ThreatModel, on_delete=models.CASCADE, related_name="abuse_cases"
    )
    name = models.CharField(max_length=255)
    abuser = models.ForeignKey(
        "threats.ThreatPersona",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="abuse_cases",
    )
    description = models.TextField(blank=True, default="")
    flow_data = models.JSONField(
        default=dict,
        blank=True,
        help_text="preconditions, main_flow, detection_opportunities",
    )
    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["display_order", "id"]

    def __str__(self):
        return self.name


class AbuseCaseUseCase(TimestampedModel):
    """A use case an abuse case misuses. The spec has no field for this; it
    travels as ``precogly:abuse-cases`` on the use case."""

    abuse_case = models.ForeignKey(
        AbuseCase, on_delete=models.CASCADE, related_name="use_case_links"
    )
    use_case = models.ForeignKey(
        UseCase, on_delete=models.CASCADE, related_name="abuse_case_links"
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["abuse_case", "use_case"], name="unique_abuse_case_use_case"
            ),
        ]


class AbuseCaseTarget(TimestampedModel):
    """A component or flow an abuse case targets (``abuseCase.targets``)."""

    abuse_case = models.ForeignKey(
        AbuseCase, on_delete=models.CASCADE, related_name="target_links"
    )
    component = models.ForeignKey(
        "systems.OrgsystemComponent",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="abuse_case_links",
    )
    flow = models.ForeignKey(
        "systems.Flow",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="abuse_case_links",
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = _component_or_flow_constraints("abuse_case", "abuse_case_target")


class AbuseCaseThreat(TimestampedModel):
    """A threat (scenario) an abuse case realizes. Exported as the scenario's
    abstract threat in ``abuseCase.realizes`` plus ``precogly:abuse-cases`` on
    the scenario for the exact link."""

    abuse_case = models.ForeignKey(
        AbuseCase, on_delete=models.CASCADE, related_name="threat_links"
    )
    threat = models.ForeignKey(
        "threats.InstanceThreat",
        on_delete=models.CASCADE,
        related_name="abuse_case_links",
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["abuse_case", "threat"], name="unique_abuse_case_threat"
            ),
        ]


@receiver(post_delete, sender=ThreatModelReferenceImage)
def delete_reference_image_file(sender, instance, **kwargs):
    """
    Delete the image file from storage when the model instance is deleted.
    """
    if instance.image:
        # Delete the file from storage
        instance.image.delete(save=False)
