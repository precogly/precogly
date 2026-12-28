"""
Requirements: what must be true.

A requirement comes from a framework (PCI DSS 4.2.1), a threat, a test, or a
person. All four share one table, so controls, evidence and opt-outs point to
one place.
"""

import hashlib

from django.db import models

from apps.core.models import OwnedModel, RefIdModel, TimestampedModel
from apps.packs.models import LibraryPack
from apps.threats.models import CountermeasureLibrary, LibraryLink


class StandardFramework(TimestampedModel):
    """A framework from a pack, such as PCI DSS. A standard with levels is one
    framework per level, each listing only what it adds."""

    class Kind(models.TextChoices):
        REGULATION = "regulation", "Regulation"
        CERTIFICATION = "certification", "Certification"
        GUIDANCE = "guidance", "Guidance"
        VERIFICATION = "verification", "Verification"
        AWARENESS = "awareness", "Awareness"
        UNSPECIFIED = "unspecified", "Unspecified"

    source_pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="frameworks"
    )
    slug = models.SlugField(max_length=100)
    name = models.CharField(max_length=255)
    version = models.CharField(max_length=50, blank=True)
    kind = models.CharField(
        max_length=20, choices=Kind.choices, default=Kind.UNSPECIFIED
    )
    issuer = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["name", "version"]
        constraints = [
            models.UniqueConstraint(
                fields=["source_pack", "slug"], name="unique_framework_slug_in_pack"
            )
        ]

    def __str__(self):
        return f"{self.name} {self.version}".strip()


def digest_of_text(name: str, description: str) -> str:
    """Finds the same requirement in another version of its framework."""
    text = "\x1f".join(" ".join(part.split()) for part in (name, description))
    return hashlib.sha256(text.encode()).hexdigest()


class StandardRequirement(RefIdModel, OwnedModel, TimestampedModel):
    """One requirement, from a framework or of a portfolio item."""

    class Source(models.TextChoices):
        FRAMEWORK = "framework", "Framework"
        WRITTEN = "written", "Written"
        THREAT = "threat", "Threat"
        TEST = "test", "Test"

    class Priority(models.TextChoices):  # CycloneDX requirement.priority
        CRITICAL = "critical", "Critical"
        HIGH = "high", "High"
        MEDIUM = "medium", "Medium"
        LOW = "low", "Low"

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="requirements",
    )
    source = models.CharField(max_length=10, choices=Source.choices)

    # From a framework
    framework = models.ForeignKey(
        StandardFramework,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="requirements",
    )
    section_code = models.CharField(max_length=50, blank=True, default="")
    text_digest = models.CharField(max_length=64, blank=True, default="")

    # Of a portfolio item
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="requirements",
    )
    number = models.PositiveIntegerField(
        null=True, blank=True, help_text="Unique in the organization (R4 is 4)"
    )

    name = models.CharField(max_length=255, blank=True, default="")
    description = models.TextField(blank=True, default="")
    rationale = models.TextField(blank=True, default="")
    acceptance_criteria = models.JSONField(default=list, blank=True)
    priority = models.CharField(
        max_length=10, choices=Priority.choices, blank=True, default=""
    )

    source_threat = models.OneToOneField(
        "threats.InstanceThreat",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="saved_requirement",
        help_text="A threat saves a requirement only once",
    )
    source_test = models.ForeignKey(
        "controls.EvidenceRecord",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="created_requirements",
    )
    source_label = models.CharField(
        max_length=300,
        blank=True,
        default="",
        help_text="T6 · Wallet API, so the origin shows after T6 is deleted",
    )
    source_deleted_at = models.DateTimeField(null=True, blank=True)
    threats = models.ManyToManyField(
        "threats.InstanceThreat",
        blank=True,
        related_name="addressed_by_requirements",
        help_text="The threats it addresses",
    )

    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        "organizations.User",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    closed_reason = models.TextField(blank=True, default="")

    format_metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        # Codes such as 4.2.1 and 4.10.1 come from the pack in order.
        ordering = ["framework", "id"]
        indexes = [
            models.Index(
                fields=["section_code", "text_digest"], name="same_requirement"
            )
        ]
        constraints = [
            *OwnedModel.Meta.constraints,
            models.CheckConstraint(
                condition=(
                    models.Q(
                        source="framework",
                        framework__isnull=False,
                        portfolio_item__isnull=True,
                        number__isnull=True,
                        closed_at__isnull=True,
                    )
                    & ~models.Q(section_code="")
                    & ~models.Q(text_digest="")
                )
                | (
                    models.Q(
                        framework__isnull=True,
                        section_code="",
                        portfolio_item__isnull=False,
                        number__isnull=False,
                    )
                    & ~models.Q(source="framework")
                    & ~models.Q(name="")
                ),
                name="requirement_of_framework_or_item",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    closed_at__isnull=True, closed_by__isnull=True, closed_reason=""
                )
                | (models.Q(closed_at__isnull=False) & ~models.Q(closed_reason="")),
                name="requirement_closed_with_reason",
            ),
            models.UniqueConstraint(
                fields=["framework", "section_code"],
                condition=models.Q(framework__isnull=False),
                name="unique_requirement_code",
            ),
            models.UniqueConstraint(
                fields=["organization", "number"],
                condition=models.Q(number__isnull=False),
                name="unique_requirement_number",
            ),
            models.UniqueConstraint(
                fields=["ref_id"],
                condition=models.Q(framework__isnull=True),
                name="unique_requirement_ref",
            ),
        ]

    def __str__(self):
        return f"{self.display_code} {self.name}".strip()

    def save(self, *args, **kwargs):
        if self.framework_id:
            self.source = self.Source.FRAMEWORK
            self.text_digest = digest_of_text(self.name, self.description)
        elif self.number is None:
            from apps.controls.numbering import next_requirement_number

            self.number = next_requirement_number()
        super().save(*args, **kwargs)

    @property
    def display_code(self) -> str:
        return self.section_code or f"R{self.number}"

    @property
    def same_key(self) -> str:
        """As ``status_requirement_key`` in the database: the same requirement in
        every version of its framework whose text did not change."""
        if self.framework_id is None:
            return f"R{self.pk}"
        return f"{self.framework.slug}|{self.section_code}|{self.text_digest}"

    @property
    def is_closed(self) -> bool:
        return self.closed_at is not None


class CountermeasureLibraryStandard(LibraryLink):
    """A library countermeasure satisfies a requirement."""

    countermeasure_library = models.ForeignKey(
        CountermeasureLibrary,
        on_delete=models.CASCADE,
        related_name="standard_mappings",
    )
    requirement = models.ForeignKey(
        StandardRequirement,
        on_delete=models.CASCADE,
        related_name="countermeasure_mappings",
    )

    class Meta:
        unique_together = ["source_pack", "countermeasure_library", "requirement"]

    def __str__(self):
        return f"{self.countermeasure_library} -> {self.requirement}"


class StandardRequirementMapping(models.Model):
    """A requirement of one framework covers one of another, for reports."""

    from_requirement = models.ForeignKey(
        StandardRequirement, on_delete=models.CASCADE, related_name="outgoing_mappings"
    )
    to_requirement = models.ForeignKey(
        StandardRequirement, on_delete=models.CASCADE, related_name="incoming_mappings"
    )
    source_pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="requirement_mappings"
    )

    class Meta:
        unique_together = ["from_requirement", "to_requirement"]

    def __str__(self):
        return f"{self.from_requirement} -> {self.to_requirement}"


class ItemFramework(TimestampedModel):
    """A framework set on an item. It applies to every item below."""

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.CASCADE,
        related_name="item_frameworks",
    )
    framework = models.ForeignKey(
        StandardFramework, on_delete=models.PROTECT, related_name="item_frameworks"
    )
    includes_all = models.BooleanField(default=True)
    requirements = models.ManyToManyField(
        StandardRequirement,
        blank=True,
        related_name="chosen_in",
        help_text="The chosen ones, when it does not include all",
    )
    set_by = models.ForeignKey(
        "organizations.User",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["portfolio_item", "framework"], name="unique_item_framework"
            )
        ]

    def __str__(self):
        return f"{self.portfolio_item}: {self.framework}"
