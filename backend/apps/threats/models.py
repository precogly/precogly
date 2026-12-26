"""
Threats: the library (threats, countermeasures, taxonomies) and the threats of
a threat model.

A threat's status is worked out from its controls when it is read, and so is a
severity that comes from likelihood and impact. Neither is stored.
"""

from django.conf import settings
from django.db import models

from apps.core.models import RefIdModel, TimestampedModel, exactly_one_set
from apps.packs.models import LibraryEntry, LibraryPack
from apps.systems.models import (
    Boundary,
    ComponentLibrary,
    Flow,
    OrgsystemComponent,
    Zone,
)


class Severity(models.TextChoices):  # CycloneDX riskScore.level
    NEGLIGIBLE = "negligible", "Negligible"
    LOW = "low", "Low"
    MEDIUM = "medium", "Medium"
    HIGH = "high", "High"
    CRITICAL = "critical", "Critical"


class ControlCategory(models.TextChoices):  # CycloneDX control.category
    PREVENTIVE = "preventive", "Preventive"
    DETECTIVE = "detective", "Detective"
    CORRECTIVE = "corrective", "Corrective"
    COMPENSATING = "compensating", "Compensating"
    DETERRENT = "deterrent", "Deterrent"
    RECOVERY = "recovery", "Recovery"


# ---------------------------------------------------------------------------
# Library
# ---------------------------------------------------------------------------


class ThreatLibrary(LibraryEntry):
    """A threat in a library pack."""

    class Meta(LibraryEntry.Meta):
        verbose_name_plural = "Threat library"
        ordering = ["name"]


class CountermeasureLibrary(LibraryEntry):
    """A countermeasure in a library pack. Adding it to an item creates a control."""

    class Cost(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"

    category = models.CharField(
        max_length=20, choices=ControlCategory.choices, blank=True, default=""
    )
    cost = models.CharField(max_length=20, choices=Cost.choices, blank=True, default="")
    applicable_threats = models.ManyToManyField(
        ThreatLibrary,
        blank=True,
        related_name="applicable_countermeasures",
        through="CountermeasureLibraryThreat",
    )

    class Meta(LibraryEntry.Meta):
        verbose_name_plural = "Countermeasure library"
        ordering = ["name"]


class LibraryLink(models.Model):
    """A link between two library entries, and the pack that declares it. The
    entries can belong to other packs, so a link counts only where the declaring
    pack is set, and goes when that pack is removed."""

    source_pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="%(class)s_links"
    )

    class Meta:
        abstract = True


class CountermeasureLibraryThreat(LibraryLink):
    """A library countermeasure stops a library threat."""

    countermeasure_library = models.ForeignKey(
        CountermeasureLibrary, on_delete=models.CASCADE, related_name="threat_links"
    )
    threat_library = models.ForeignKey(
        ThreatLibrary, on_delete=models.CASCADE, related_name="countermeasure_links"
    )

    class Meta:
        unique_together = ["source_pack", "countermeasure_library", "threat_library"]

    def __str__(self):
        return f"{self.countermeasure_library} -> {self.threat_library}"


class ExternalTaxonomy(TimestampedModel):
    """A list of categories kept by someone else, such as STRIDE or CWE."""

    source_pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="taxonomies"
    )
    slug = models.SlugField(max_length=100)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    source_url = models.URLField(blank=True)
    version = models.CharField(
        max_length=50, blank=True, help_text="The source's own edition: ATT&CK v19"
    )

    class Meta:
        verbose_name_plural = "External taxonomies"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["source_pack", "slug"], name="unique_taxonomy_slug_in_pack"
            )
        ]

    def __str__(self):
        return self.name


class TaxonomyEntry(TimestampedModel):
    """One category: STRIDE tampering, CWE-319. Entries count as the same when
    taxonomy slug and external id match, whatever the pack version."""

    taxonomy = models.ForeignKey(
        ExternalTaxonomy, on_delete=models.CASCADE, related_name="entries"
    )
    external_id = models.CharField(
        max_length=100, help_text="Normalized ID: 'tampering', 'CWE-89', 'T1059'"
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    reference_url = models.URLField(blank=True)

    class Meta:
        unique_together = ["taxonomy", "external_id"]
        ordering = ["taxonomy", "external_id"]

    def __str__(self):
        return f"{self.taxonomy.slug}:{self.external_id}"


class ThreatLibraryTaxonomyEntry(LibraryLink):
    """A category or weakness of a library threat."""

    threat_library = models.ForeignKey(
        ThreatLibrary, on_delete=models.CASCADE, related_name="taxonomy_entries"
    )
    taxonomy_entry = models.ForeignKey(
        TaxonomyEntry, on_delete=models.CASCADE, related_name="threat_libraries"
    )

    class Meta:
        unique_together = ["source_pack", "threat_library", "taxonomy_entry"]

    def __str__(self):
        return f"{self.threat_library} -> {self.taxonomy_entry}"


class ComponentLibraryThreat(LibraryLink):
    """A library component is exposed to a library threat."""

    class AppliesTo(models.TextChoices):
        COMPONENT = "component", "Component"
        FLOW = "flow", "Data Flow"
        BOTH = "both", "Both"

    component_library = models.ForeignKey(
        ComponentLibrary, on_delete=models.CASCADE, related_name="threats"
    )
    threat_library = models.ForeignKey(
        ThreatLibrary, on_delete=models.CASCADE, related_name="component_associations"
    )
    default_level = models.CharField(
        max_length=20,
        choices=Severity.choices,
        default=Severity.MEDIUM,
        help_text="The severity a new threat starts with",
    )
    applies_to = models.CharField(
        max_length=20, choices=AppliesTo.choices, default=AppliesTo.COMPONENT
    )
    flow_types = models.JSONField(
        default=list,
        blank=True,
        help_text="Flow types the link applies to; empty means data-like flows only, 'any' means all",
    )

    class Meta:
        unique_together = ["source_pack", "component_library", "threat_library"]

    def __str__(self):
        return f"{self.component_library} - {self.threat_library}"


# ---------------------------------------------------------------------------
# Threats of a threat model
# ---------------------------------------------------------------------------


class ThreatIntent(models.TextChoices):
    """Attacker intent classification (CycloneDX 2.0 TM-BOM)."""

    ACCIDENTAL = "accidental", "Accidental"
    OPPORTUNISTIC = "opportunistic", "Opportunistic"
    TARGETED = "targeted", "Targeted"
    PERSISTENT = "persistent", "Persistent"


class ThreatAccessLevel(models.TextChoices):
    """Access level required for threat (CycloneDX 2.0 TM-BOM)."""

    NONE = "none", "None"
    EXTERNAL = "external", "External"
    INTERNAL = "internal", "Internal"
    PRIVILEGED = "privileged", "Privileged"
    PHYSICAL = "physical", "Physical"


class TriageStatus(models.TextChoices):
    """What the team decided about a threat."""

    OPEN = "open", "Open"
    ACCEPT = "accept", "Accept"
    MITIGATE = "mitigate", "Mitigate"
    DELEGATE = "delegate", "Delegate"
    ELIMINATE = "eliminate", "Eliminate"


# A threat triaged any other way is set aside: it has no status.
ACTIVE_TRIAGE_STATUSES = (TriageStatus.OPEN, TriageStatus.MITIGATE)


class TargetRefMixin(models.Model):
    """Exactly one of component, flow, zone or boundary.

    Four real foreign keys instead of a generic relation, so joins, filters and
    integrity all work. Concrete subclasses name their owner field and call
    ``target_constraints`` to get the exactly-one check and the per-key unique
    rules.
    """

    component = models.ForeignKey(
        OrgsystemComponent,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="%(class)s_targets",
    )
    flow = models.ForeignKey(
        Flow,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="%(class)s_targets",
    )
    zone = models.ForeignKey(
        Zone,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="%(class)s_targets",
    )
    boundary = models.ForeignKey(
        Boundary,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="%(class)s_targets",
    )
    display_order = models.PositiveIntegerField(default=0)

    TARGET_KINDS = ("component", "flow", "zone", "boundary")

    class Meta:
        abstract = True

    @classmethod
    def target_constraints(cls, owner_field: str, prefix: str):
        exactly_one = exactly_one_set(cls.TARGET_KINDS)
        constraints = [
            models.CheckConstraint(
                condition=exactly_one, name=f"{prefix}_exactly_one_target"
            )
        ]
        for kind in cls.TARGET_KINDS:
            constraints.append(
                models.UniqueConstraint(
                    fields=[owner_field, kind],
                    condition=models.Q(**{f"{kind}__isnull": False}),
                    name=f"{prefix}_unique_{kind}",
                )
            )
        return constraints

    @property
    def target_kind(self) -> str:
        for kind in self.TARGET_KINDS:
            if getattr(self, f"{kind}_id") is not None:
                return kind
        return ""

    @property
    def target(self):
        kind = self.target_kind
        return getattr(self, kind) if kind else None

    @property
    def target_id(self):
        kind = self.target_kind
        return getattr(self, f"{kind}_id") if kind else None


class InstanceThreat(RefIdModel, TimestampedModel):
    """One threat of a threat model: what can go wrong, where, and how bad.

    It has one or more targets through ``InstanceThreatTarget``. With
    ``whole_system`` set it has none and applies to the whole system. The flag
    is explicit, so losing targets never turns a threat into a whole-system
    one by accident.
    """

    threat_model = models.ForeignKey(
        "threat_models.ThreatModel", on_delete=models.CASCADE, related_name="threats"
    )
    number = models.PositiveIntegerField(
        help_text="Unique within the threat model, never reused (T7 is 7)"
    )
    threat_library = models.ForeignKey(
        ThreatLibrary,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="instances",
        help_text="Empty for a custom threat",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    whole_system = models.BooleanField(
        default=False, help_text="Applies to the whole system and has no targets"
    )

    triage_status = models.CharField(
        max_length=20, choices=TriageStatus.choices, default=TriageStatus.OPEN
    )
    decision_rationale = models.TextField(blank=True, default="")

    likelihood = models.PositiveSmallIntegerField(null=True, blank=True)
    impact = models.PositiveSmallIntegerField(null=True, blank=True)
    severity = models.CharField(
        max_length=20,
        choices=Severity.choices,
        blank=True,
        default="",
        help_text="Used unless likelihood and impact are both set. Empty: not rated",
    )

    # The attacker: a persona of this model or a few words, never both.
    actor_persona = models.ForeignKey(
        "ThreatPersona",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="threats",
    )
    threat_actor_text = models.CharField(max_length=100, blank=True, default="")
    intent = models.CharField(
        max_length=20, choices=ThreatIntent.choices, blank=True, default=""
    )
    access_level = models.CharField(
        max_length=20, choices=ThreatAccessLevel.choices, blank=True, default=""
    )
    impact_description = models.TextField(
        blank=True, default="", help_text="What the attacker achieves"
    )
    data_at_stake = models.ManyToManyField(
        "systems.DataAsset", blank=True, related_name="threats"
    )
    business_objectives = models.ManyToManyField(
        "systems.BusinessObjective", blank=True, related_name="threats"
    )
    taxonomy_entries = models.ManyToManyField(
        TaxonomyEntry, through="InstanceThreatTaxonomyEntry", related_name="threats"
    )
    flagged_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Set when its component changed type and it no longer matches",
    )

    display_order = models.PositiveIntegerField(default=0)
    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["display_order", "created_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["threat_model", "number"], name="unique_threat_number_per_model"
            ),
            models.UniqueConstraint(
                fields=["threat_model", "ref_id"], name="unique_threat_ref_per_model"
            ),
            models.CheckConstraint(
                condition=models.Q(actor_persona__isnull=True)
                | models.Q(threat_actor_text=""),
                name="threat_actor_persona_or_text",
            ),
            models.CheckConstraint(
                condition=models.Q(likelihood__isnull=True)
                | models.Q(likelihood__range=(1, 5)),
                name="threat_likelihood_1_to_5",
            ),
            models.CheckConstraint(
                condition=models.Q(impact__isnull=True)
                | models.Q(impact__range=(1, 5)),
                name="threat_impact_1_to_5",
            ),
        ]

    def __str__(self):
        return f"{self.display_number} {self.name}"

    def save(self, *args, **kwargs):
        if self.number is None and self.threat_model_id:
            from apps.threat_models.numbering import allocate_threat_numbers

            self.number = allocate_threat_numbers(self.threat_model_id, 1)[0]
        super().save(*args, **kwargs)

    @property
    def display_number(self) -> str:
        return f"T{self.number}"

    @property
    def is_active(self) -> bool:
        return self.triage_status in ACTIVE_TRIAGE_STATUSES

    @property
    def shown_severity(self) -> str:
        """Likelihood times impact when both are set, else the stored one."""
        from .severity import severity_of

        return severity_of(self.likelihood, self.impact) or self.severity


class InstanceThreatTarget(TargetRefMixin):
    """One target of a threat: a component, flow, zone or boundary."""

    threat = models.ForeignKey(
        InstanceThreat, on_delete=models.CASCADE, related_name="targets"
    )

    class Meta:
        ordering = ["display_order", "id"]
        constraints = TargetRefMixin.target_constraints("threat", "threat_target")

    def __str__(self):
        return f"{self.threat} -> {self.target_kind} {self.target_id}"


class InstanceThreatTaxonomyEntry(TimestampedModel):
    """A category or weakness of a threat. Copied from the library threat when
    the threat is added, then editable."""

    threat = models.ForeignKey(
        InstanceThreat, on_delete=models.CASCADE, related_name="taxonomy_links"
    )
    taxonomy_entry = models.ForeignKey(
        TaxonomyEntry, on_delete=models.PROTECT, related_name="threat_links"
    )

    class Meta:
        ordering = ["taxonomy_entry__taxonomy__name", "taxonomy_entry__external_id"]
        constraints = [
            models.UniqueConstraint(
                fields=["threat", "taxonomy_entry"], name="unique_taxonomy_threat"
            ),
        ]

    def __str__(self):
        return f"{self.taxonomy_entry} -> {self.threat}"


class ThreatControlLink(TimestampedModel):
    """This control mitigates this threat.

    Where it applies and which components implement it sit on the link, because
    a control is shared and components belong to one threat model.
    """

    threat = models.ForeignKey(
        InstanceThreat, on_delete=models.CASCADE, related_name="control_links"
    )
    control = models.ForeignKey(
        "controls.Control", on_delete=models.CASCADE, related_name="threat_links"
    )
    implemented_by = models.ManyToManyField(
        OrgsystemComponent, blank=True, related_name="implemented_control_links"
    )
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["threat", "control"], name="unique_threat_control"
            ),
        ]

    def __str__(self):
        return f"{self.control} -> {self.threat}"


class ThreatControlTarget(TargetRefMixin):
    """Where a control applies for one threat. No rows: all the threat's targets."""

    link = models.ForeignKey(
        ThreatControlLink, on_delete=models.CASCADE, related_name="targets"
    )

    class Meta:
        ordering = ["display_order", "id"]
        constraints = TargetRefMixin.target_constraints("link", "control_target")

    def __str__(self):
        return f"{self.link} on {self.target}"


class ThreatModelVulnerability(RefIdModel, TimestampedModel):
    """A known vulnerability behind one or more threats. Not a tracker: it has
    no status, owner or due date, and goes with its last threat."""

    class ReportedSeverity(models.TextChoices):
        CRITICAL = "critical", "Critical"
        HIGH = "high", "High"
        MEDIUM = "medium", "Medium"
        LOW = "low", "Low"
        INFO = "info", "Info"

    threat_model = models.ForeignKey(
        "threat_models.ThreatModel",
        on_delete=models.CASCADE,
        related_name="vulnerabilities",
    )
    vulnerability_id = models.CharField(
        max_length=100, blank=True, default="", help_text="CVE-2026-1234"
    )
    description = models.TextField(blank=True, default="")
    severity = models.CharField(
        max_length=10, choices=ReportedSeverity.choices, blank=True, default=""
    )
    url = models.URLField(max_length=500, blank=True, default="")
    threats = models.ManyToManyField(
        InstanceThreat, blank=True, related_name="vulnerabilities"
    )

    class Meta:
        ordering = ["vulnerability_id", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["threat_model", "vulnerability_id"],
                condition=~models.Q(vulnerability_id=""),
                name="unique_vulnerability_per_model",
            ),
            models.UniqueConstraint(
                fields=["threat_model", "ref_id"],
                name="unique_vulnerability_ref_per_model",
            ),
        ]

    def __str__(self):
        return self.vulnerability_id or self.description[:60]


class DismissedSuggestion(TimestampedModel):
    """ "Not relevant": a library threat for a component or flow, or a library
    countermeasure for a threat. Slugs, not a link, so it holds in every version
    of the pack. Deleting the row brings the suggestion back."""

    threat_model = models.ForeignKey(
        "threat_models.ThreatModel",
        on_delete=models.CASCADE,
        related_name="dismissed_suggestions",
    )
    component = models.ForeignKey(
        OrgsystemComponent,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="dismissed_suggestions",
    )
    flow = models.ForeignKey(
        Flow,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="dismissed_suggestions",
    )
    threat = models.ForeignKey(
        InstanceThreat,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="dismissed_suggestions",
    )
    pack_slug = models.SlugField(max_length=100)
    entry_slug = models.SlugField(max_length=100)
    dismissed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(("component", "flow", "threat")),
                name="dismissed_suggestion_one_subject",
            ),
            *(
                models.UniqueConstraint(
                    fields=[subject, "pack_slug", "entry_slug"],
                    condition=models.Q(**{f"{subject}__isnull": False}),
                    name=f"unique_dismissed_for_{subject}",
                )
                for subject in ("component", "flow", "threat")
            ),
        ]


class ThreatPersona(RefIdModel, TimestampedModel):
    """Threat persona scoped to a specific threat model."""

    threat_model = models.ForeignKey(
        "threat_models.ThreatModel",
        on_delete=models.CASCADE,
        related_name="threat_personas",
    )
    symbolic_name = models.SlugField(
        max_length=100,
        help_text="Machine-readable identifier, e.g., 'malicious-insider'",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    is_person = models.BooleanField(default=True)
    malicious_intent = models.BooleanField(default=True)
    skill_level = models.CharField(max_length=100, blank=True, default="")
    motivation = models.TextField(blank=True, default="")
    resources = models.TextField(blank=True, default="")
    objectives = models.TextField(blank=True, default="")
    format_metadata = models.JSONField(
        default=dict,
        blank=True,
        help_text="Extra fields from JSON for round-trip fidelity",
    )

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["threat_model", "symbolic_name"],
                name="unique_persona_per_threat_model",
            ),
        ]

    def __str__(self):
        return self.name


class ThreatSource(TimestampedModel):
    """Global reference table for threat sources (e.g., NIST SP 800-30r1)."""

    slug = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ThreatSourceLink(TimestampedModel):
    """A threat source cited by a threat."""

    source = models.ForeignKey(
        ThreatSource, on_delete=models.CASCADE, related_name="threat_links"
    )
    threat = models.ForeignKey(
        InstanceThreat, on_delete=models.CASCADE, related_name="source_links"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["source", "threat"], name="unique_source_threat"
            ),
        ]

    def __str__(self):
        return f"{self.source.name} -> {self.threat}"
