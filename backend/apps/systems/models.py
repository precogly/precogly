"""
The portfolio tree, and what is drawn in a threat model: components, zones,
boundaries, flows and data assets.
"""

import uuid

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.links import validate_links
from apps.core.models import OwnedModel, RefIdModel, TimestampedModel, new_ref_id
from apps.organizations.models import AccessLevels, NodeType, Organization, OrgUnit
from apps.packs.models import LibraryEntry
from apps.systems.crossing import (
    ASSET_TYPES,
    BOUNDARY_TYPES,
    FLOW_TYPES,
    ZONE_TYPES,
    kind_for_category,
)


class PortfolioItemType(NodeType):
    """A level of the portfolio tree. Types only name levels: any item, at any
    level, can hold threat models, controls and risks."""

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="portfolio_item_types"
    )

    class Meta(NodeType.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "name"], name="unique_portfolio_item_type_name"
            ),
            # Checked at the end of the transaction, so types can swap places.
            models.UniqueConstraint(
                fields=["organization", "position"],
                name="unique_portfolio_item_type_position",
                deferrable=models.Deferrable.DEFERRED,
            ),
        ]


class PortfolioItem(OwnedModel, TimestampedModel):
    """A product line, product or system: what the organization builds and runs.

    The root item is the organization itself. Everything an item inherits is
    worked out on read, so a move takes effect at once.
    """

    class Criticality(models.TextChoices):
        CRITICAL = "critical", "Critical"
        HIGH = "high", "High"
        MODERATE = "moderate", "Medium"
        LOW = "low", "Low"

    class LifecycleState(models.TextChoices):
        DEVELOPMENT = "development", "Development"
        PRODUCTION = "production", "Production"
        DECOMMISSIONED = "decommissioned", "Decommissioned"

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="portfolio_items"
    )
    parent = models.ForeignKey(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="children",
    )
    type = models.ForeignKey(
        PortfolioItemType,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="portfolio_items",
    )
    owning_org_unit = models.ForeignKey(
        OrgUnit, on_delete=models.RESTRICT, related_name="owned_items"
    )
    name = models.CharField(max_length=255)
    description = models.TextField(
        blank=True, default="", help_text="What the system is"
    )
    criticality = models.CharField(
        max_length=20, choices=Criticality.choices, blank=True, default=""
    )
    lifecycle_state = models.CharField(
        max_length=20, choices=LifecycleState.choices, blank=True, default=""
    )
    version = models.CharField(max_length=100, blank=True, default="")
    # Asked for in production, and kept when the item is decommissioned.
    placed_on_market_on = models.DateField(null=True, blank=True)
    support_ends_on = models.DateField(null=True, blank=True)
    data_handled = ArrayField(
        models.CharField(max_length=100), default=list, blank=True
    )
    data_classification = models.CharField(max_length=100, blank=True, default="")
    certifications = models.JSONField(
        default=list, blank=True, help_text="A list of {standard, ...}"
    )
    links = models.JSONField(default=list, blank=True, validators=[validate_links])
    ref_id = models.CharField(max_length=255, unique=True, default=new_ref_id)
    risk_serial_number = models.UUIDField(
        default=uuid.uuid4, unique=True, editable=False
    )
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            *OwnedModel.Meta.constraints,
            models.UniqueConstraint(
                fields=["organization"],
                condition=models.Q(parent__isnull=True),
                name="one_root_portfolio_item",
            ),
            models.UniqueConstraint(
                fields=["parent", "name"],
                name="unique_portfolio_item_name_among_siblings",
            ),
            models.CheckConstraint(
                condition=models.Q(parent__isnull=True) | models.Q(type__isnull=False),
                name="only_the_root_item_has_no_type",
            ),
            models.CheckConstraint(
                condition=models.Q(placed_on_market_on__isnull=True)
                | models.Q(support_ends_on__isnull=True)
                | models.Q(support_ends_on__gte=models.F("placed_on_market_on")),
                name="support_ends_after_the_market_date",
            ),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        is_new = self._state.adding
        super().save(*args, **kwargs)
        if is_new:
            PortfolioItemState.objects.get_or_create(portfolio_item=self)


class BusinessObjective(RefIdModel, OwnedModel, TimestampedModel):
    """What the business needs from an item. It applies to the item and every
    item below it, so threat models and risks there can point to it."""

    class Criticality(models.TextChoices):
        MINIMAL = "minimal", "Minimal"
        LOW = "low", "Low"
        MODERATE = "moderate", "Moderate"
        HIGH = "high", "High"
        CRITICAL = "critical", "Critical"

    portfolio_item = models.ForeignKey(
        PortfolioItem, on_delete=models.CASCADE, related_name="business_objectives"
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    criticality = models.CharField(
        max_length=20, choices=Criticality.choices, blank=True, default=""
    )
    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta(OwnedModel.Meta):
        ordering = ["display_order", "id"]

    def __str__(self):
        return self.name


class PortfolioItemState(models.Model):
    """The version of an item's risk document. See ``OrganizationState``."""

    portfolio_item = models.OneToOneField(
        PortfolioItem, on_delete=models.CASCADE, related_name="state"
    )
    document_version = models.PositiveIntegerField(default=0)
    document_digest = models.CharField(max_length=64, blank=True, default="")

    def __str__(self):
        return f"Risk document of {self.portfolio_item}"


class OrgUnitAccess(TimestampedModel):
    """Another OU that can reach an item. The owning OU needs no row."""

    org_unit = models.ForeignKey(
        OrgUnit, on_delete=models.CASCADE, related_name="given_items"
    )
    portfolio_item = models.ForeignKey(
        PortfolioItem, on_delete=models.CASCADE, related_name="given_org_units"
    )
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["org_unit", "portfolio_item"], name="unique_org_unit_access"
            )
        ]

    def __str__(self):
        return f"{self.org_unit} can reach {self.portfolio_item}"


class PersonAccess(AccessLevels, TimestampedModel):
    """An item shared with one person, whatever OU they are in. Covers the items
    below it too."""

    class Source(models.TextChoices):
        MANUAL = "manual", "Shared by someone"
        INVITATION = "invitation", "Invitation"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="shared_items"
    )
    portfolio_item = models.ForeignKey(
        PortfolioItem, on_delete=models.CASCADE, related_name="given_people"
    )
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    source = models.CharField(
        max_length=20, choices=Source.choices, default=Source.MANUAL
    )

    class Meta:
        ordering = ["created_at"]
        constraints = [
            *AccessLevels.Meta.constraints,
            models.UniqueConstraint(
                fields=["user", "portfolio_item"], name="unique_person_access"
            ),
        ]

    def __str__(self):
        return f"{self.user} can reach {self.portfolio_item}"


class Zone(RefIdModel, TimestampedModel):
    """Trust zone (named security region)."""

    # A zone belongs to exactly one blueprint, and through it to one threat
    # model and portfolio item. No step can be empty, so nothing is ever read
    # without a permission check (#404, #406).
    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="zones",
    )
    name = models.CharField(max_length=255)
    zone_type = models.CharField(
        max_length=20,
        choices=[(value, value) for value in ZONE_TYPES],
        default="trust",
        help_text="CycloneDX zone type",
    )
    # Null means "not set" (F13). Meaningful on trust and network zones; the
    # editor starts a new trust zone at 50.
    trust_level = models.IntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
        help_text="0-100 scale, null when not set",
    )
    description = models.TextField(blank=True)
    format_metadata = models.JSONField(default=dict, blank=True)
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
    )

    class Meta:
        verbose_name_plural = "Zones"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Boundary(RefIdModel, TimestampedModel):
    """Security boundary between two trust zones."""

    # Carries its own blueprint rather than reading it off `zone_a`: the two zones
    # are separate rows and this column, with the same-blueprint validation in the
    # serializer and in sync, is what stops a boundary being drawn between
    # blueprints or organizations. Lifecycle still comes from the zones, which cascade.
    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="boundaries",
    )
    zone_a = models.ForeignKey(
        Zone,
        on_delete=models.CASCADE,
        related_name="boundaries_as_source",
    )
    zone_b = models.ForeignKey(
        Zone,
        on_delete=models.CASCADE,
        related_name="boundaries_as_target",
    )
    label = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    edge_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True,
        help_text="DFD edge ID this boundary was created from",
    )
    format_metadata = models.JSONField(default=dict, blank=True)
    boundary_type = models.CharField(
        max_length=20,
        choices=[(value, value) for value in BOUNDARY_TYPES],
        default="trust",
        help_text="CycloneDX boundary type",
    )

    # Crossing requirements, shaped like the spec (section 4.5). The lists hold
    # spec values or custom names; `none` cannot sit beside other values. The
    # booleans are exported only when true (M14, S4).
    authentication = models.JSONField(default=list, blank=True)
    authorization = models.JSONField(default=list, blank=True)
    data_validation = models.BooleanField(default=False)
    data_transformation = models.BooleanField(default=False)
    logging = models.BooleanField(default=False)
    monitoring = models.BooleanField(default=False)
    rate_limit = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Policy text; blank means none",
    )
    protocols = models.JSONField(default=list, blank=True)
    session_management = models.JSONField(
        default=dict, blank=True, help_text="The spec's nine sessionManagement keys"
    )

    # No unique rule on the zone pair (M11): a network boundary and a trust
    # boundary between the same two zones are both normal.
    class Meta:
        verbose_name_plural = "Boundaries"
        ordering = ["zone_a", "zone_b"]

    @property
    def requires_authentication(self) -> bool:
        from .crossing import requires

        return requires(self.authentication)

    @property
    def requires_authorization(self) -> bool:
        from .crossing import requires

        return requires(self.authorization)

    def __str__(self):
        return self.label or f"{self.zone_a} <-> {self.zone_b}"


class ComponentLibrary(LibraryEntry):
    """Reusable component templates."""

    class Category(models.TextChoices):
        PROCESS = "process", "Process"
        DATASTORE = "datastore", "Data Store"
        EXTERNAL_HUMAN_ACTOR = "external_human_actor", "External Human Actor"
        EXTERNAL_SYSTEM_ACTOR = "external_system_actor", "External System Actor"

    category = models.CharField(max_length=30, choices=Category.choices)
    kind = models.CharField(
        max_length=30,
        blank=True,
        default="",
        choices=[(value, value) for value in ASSET_TYPES],
        help_text="CycloneDX asset type; blank derives from the category",
    )
    component_type = models.CharField(max_length=100)
    provider = models.CharField(max_length=100, blank=True)
    icon_svg = models.TextField(blank=True, default="")

    # Parent component hierarchy (process-only, max 3 levels)
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
        help_text="Parent component in hierarchy (process category only)",
    )

    MAX_HIERARCHY_DEPTH = 3

    class Meta(LibraryEntry.Meta):
        verbose_name_plural = "Component libraries"
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.category})"

    def clean(self):
        super().clean()
        if self.parent:
            if self.category != self.Category.PROCESS:
                raise ValidationError(
                    {"parent": "Only process-category components can have a parent."}
                )
            if self.parent.category != self.Category.PROCESS:
                raise ValidationError(
                    {"parent": "Parent must be a process-category component."}
                )
            if self.parent_id == self.pk:
                raise ValidationError(
                    {"parent": "A component cannot be its own parent."}
                )
            self._validate_no_circular_reference()
            self._validate_max_depth()

    def _validate_no_circular_reference(self):
        """Walk up the parent chain to detect cycles."""
        visited = {self.pk}
        current = self.parent
        while current is not None:
            if current.pk in visited:
                raise ValidationError({"parent": "Circular parent reference detected."})
            visited.add(current.pk)
            current = current.parent

    def _validate_max_depth(self):
        """Ensure total hierarchy depth does not exceed MAX_HIERARCHY_DEPTH."""
        # Count levels above (ancestors)
        ancestor_depth = 0
        current = self.parent
        while current is not None:
            ancestor_depth += 1
            current = current.parent

        # Count levels below (descendants)
        descendant_depth = self._get_descendant_depth()

        # Total depth = ancestors + self + descendants
        total_depth = ancestor_depth + 1 + descendant_depth
        if total_depth > self.MAX_HIERARCHY_DEPTH:
            raise ValidationError(
                {
                    "parent": f"Hierarchy depth would exceed maximum of "
                    f"{self.MAX_HIERARCHY_DEPTH} levels."
                }
            )

    def _get_descendant_depth(self):
        """Return the deepest level of descendants below this node."""
        max_depth = 0
        for child in self.children.all():
            child_depth = 1 + child._get_descendant_depth()
            max_depth = max(max_depth, child_depth)
        return max_depth

    @property
    def effective_kind(self) -> str:
        return self.kind or kind_for_category(self.category)


class OrgsystemComponent(RefIdModel, TimestampedModel):
    """A component drawn in a blueprint."""

    # "This component stands for another system in the portfolio." SET_NULL, so
    # deleting an item unlinks the component and never deletes it.
    portfolio_item = models.ForeignKey(
        PortfolioItem,
        on_delete=models.SET_NULL,
        related_name="components",
        null=True,
        blank=True,
        help_text="The portfolio item this component stands for",
    )
    component_library = models.ForeignKey(
        ComponentLibrary,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="instances",
        help_text="Empty for a custom component",
    )
    name = models.CharField(max_length=255)
    zone = models.ForeignKey(
        Zone,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="components",
    )
    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="components",
        help_text="The structural model this component belongs to",
    )

    description = models.TextField(blank=True, default="")
    actor_type = models.CharField(max_length=20, blank=True, default="")
    data_store_type = models.CharField(max_length=20, blank=True, default="")
    data_sensitivity_level = models.CharField(max_length=20, blank=True, default="")
    parent_component = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
    )
    format_metadata = models.JSONField(default=dict, blank=True)

    # Metadata copied from library on creation (for self-sufficiency if orphaned)
    # TODO: drop `null=True` and migrate existing NULLs to "". `component_type` and
    # `provider` below are copied from the library the same way and both spell "not
    # set" as `blank=True` alone, so this field is the odd one of the three.
    category = models.CharField(  # noqa: DJ001
        max_length=30,
        blank=True,
        null=True,
        help_text="Copied from ComponentLibrary.category on creation",
    )
    component_type = models.CharField(
        max_length=100,
        blank=True,
        help_text="Copied from ComponentLibrary.component_type on creation",
    )
    provider = models.CharField(
        max_length=100,
        blank=True,
        help_text="Copied from ComponentLibrary.provider on creation",
    )
    kind = models.CharField(
        max_length=30,
        blank=True,
        default="",
        choices=[(value, value) for value in ASSET_TYPES],
        help_text="CycloneDX asset type; copied from the library, editable; blank derives from the category",
    )

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def effective_kind(self) -> str:
        return self.kind or kind_for_category(self.category)


class DataAsset(RefIdModel, TimestampedModel):
    """Data asset with classification."""

    class Sensitivity(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"

    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="data_assets",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    classification = models.CharField(max_length=100)
    confidentiality = models.CharField(
        max_length=10,
        choices=Sensitivity.choices,
        default=Sensitivity.MEDIUM,
    )
    integrity = models.CharField(
        max_length=10,
        choices=Sensitivity.choices,
        default=Sensitivity.MEDIUM,
    )
    availability = models.CharField(
        max_length=10,
        choices=Sensitivity.choices,
        default=Sensitivity.MEDIUM,
    )
    compliance_tags = models.JSONField(default=list, blank=True)
    data_sensitivity = models.JSONField(default=list, blank=True)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if self.data_sensitivity:
            seen = set()
            normalized = []
            for tag in self.data_sensitivity:
                t = str(tag).strip().lower()
                if t and t not in seen:
                    seen.add(t)
                    normalized.append(t)
            self.data_sensitivity = normalized
        super().save(*args, **kwargs)


class ComponentDataAsset(TimestampedModel):
    """Association between component and data asset."""

    class DataState(models.TextChoices):
        AT_REST = "at_rest", "At Rest"
        PROCESSED = "processed", "Processed"

    component = models.ForeignKey(
        OrgsystemComponent,
        on_delete=models.CASCADE,
        related_name="data_assets",
    )
    data_asset = models.ForeignKey(
        DataAsset,
        on_delete=models.CASCADE,
        related_name="component_associations",
    )
    data_state = models.CharField(
        max_length=20,
        choices=DataState.choices,
        default=DataState.PROCESSED,
    )
    volume = models.CharField(max_length=100, blank=True)
    encrypted = models.BooleanField(default=False)

    class Meta:
        unique_together = ["component", "data_asset"]

    def __str__(self):
        return f"{self.component} - {self.data_asset}"


class Flow(RefIdModel, TimestampedModel):
    """Data flow between components."""

    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="flows",
    )
    source_component = models.ForeignKey(
        OrgsystemComponent,
        on_delete=models.CASCADE,
        related_name="outgoing_flows",
    )
    dest_component = models.ForeignKey(
        OrgsystemComponent,
        on_delete=models.CASCADE,
        related_name="incoming_flows",
    )
    label = models.CharField(
        max_length=255,
        blank=True,
        help_text="Display label for the data flow",
    )
    edge_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True,
        help_text="DFD edge ID this flow was created from",
    )
    description = models.TextField(blank=True, default="")
    flow_type = models.CharField(
        max_length=20,
        choices=[(value, value) for value in FLOW_TYPES],
        default="data",
        help_text="CycloneDX flow type",
    )
    # Shown for data-like types only (data, message, event).
    protocol = models.CharField(max_length=50, blank=True)
    port = models.IntegerField(null=True, blank=True)
    # None means not recorded: an imported flow that says nothing about
    # encryption must not be shown as unencrypted.
    encrypted = models.BooleanField(null=True, blank=True, default=None)
    # Lists of spec values or custom names, with the boundary's rule (I5):
    # authenticated means not empty and not `none`.
    authentication = models.JSONField(default=list, blank=True)
    authorization = models.JSONField(default=list, blank=True)
    # True when a Boundary row separates the two ends (H19); set by sync.
    crosses_boundary = models.BooleanField(default=False)
    has_sensitive_data = models.BooleanField(default=False)
    data_classification = models.JSONField(default=list, blank=True)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["source_component", "dest_component"]

    def __str__(self):
        if self.label:
            return self.label
        return f"{self.source_component} -> {self.dest_component}"

    @property
    def is_data_like(self) -> bool:
        from .crossing import is_data_like

        return is_data_like(self.flow_type)

    @property
    def requires_authentication(self) -> bool:
        from .crossing import requires

        return requires(self.authentication)

    def save(self, *args, **kwargs):
        if self.data_classification:
            seen = set()
            normalized = []
            for tag in self.data_classification:
                t = str(tag).strip().lower()
                if t and t not in seen:
                    seen.add(t)
                    normalized.append(t)
            self.data_classification = normalized
        super().save(*args, **kwargs)


class FlowAsset(TimestampedModel):
    """Data assets transported in a data flow."""

    class ProtectionMethod(models.TextChoices):
        ENCRYPTED = "encrypted", "Encrypted"
        MASKED = "masked", "Masked"
        TOKENIZED = "tokenized", "Tokenized"
        HASHED = "hashed", "Hashed"
        NONE = "none", "None"

    flow = models.ForeignKey(
        Flow,
        on_delete=models.CASCADE,
        related_name="assets",
    )
    data_asset = models.ForeignKey(
        DataAsset,
        on_delete=models.CASCADE,
        related_name="flow_associations",
    )
    protection_method = models.CharField(
        max_length=20,
        choices=ProtectionMethod.choices,
        default=ProtectionMethod.NONE,
    )
    encryption_type = models.CharField(max_length=50, blank=True)
    format = models.CharField(max_length=50, blank=True)
    sensitivity_override = models.CharField(max_length=20, blank=True)

    class Meta:
        unique_together = ["flow", "data_asset"]

    def __str__(self):
        return f"{self.flow} - {self.data_asset}"
