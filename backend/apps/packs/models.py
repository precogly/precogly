"""
Library packs: bundles of components, threats, countermeasures, frameworks,
taxonomies and diagram templates.

Every version of a pack is its own row, with its own entries, and never changes
once imported. A newer version sits beside the old one and changes nothing until
an Admin switches an item to it. The one exception is the ``by-hand`` pack: it
holds the entries an Admin adds, can be edited and has no versions.
"""

from django.contrib.postgres.fields import ArrayField
from django.db import models

from apps.core.models import TimestampedModel

BY_HAND_PACK_SLUG = "by-hand"


class LibraryPackQuerySet(models.QuerySet):
    def newest_first(self):
        """Newest version first. A version is a date and a counter
        (``2026.11.27.1``), so it is compared as numbers, never as text."""
        return self.order_by("slug", "-version_key", "-id")

    def newest(self, slug):
        return self.filter(slug=slug).order_by("-version_key", "-id").first()


def version_key(version: str) -> list[int]:
    """``2026.11.27.10`` as ``[2026, 11, 27, 10]``; other text sorts first."""
    parts = str(version).split(".")
    return [int(part) if part.isascii() and part.isdigit() else 0 for part in parts][:8]


class LibraryPack(TimestampedModel):
    """One version of a pack."""

    class PackType(models.TextChoices):
        TECHNOLOGY = "technology", "Technology Pack"
        THREAT = "threat", "Threat Pack"
        COUNTERMEASURE = "countermeasure", "Countermeasure Pack"
        COMPLIANCE = "compliance", "Compliance Pack"
        TEMPLATE = "template", "DFD Template Pack"
        FULL = "full", "Full Stack Pack"  # Contains multiple types
        TAXONOMY = "taxonomy", "Taxonomy Pack"

    class Source(models.TextChoices):
        CATALOG = "catalog", "Catalog"
        UPLOADED = "uploaded", "Uploaded"
        BY_HAND = "by-hand", "Added by hand"

    objects = LibraryPackQuerySet.as_manager()

    slug = models.SlugField(max_length=100)
    version = models.CharField(
        max_length=40, blank=True, help_text="A release date, such as 2026.11.27.1"
    )
    version_key = ArrayField(
        models.PositiveIntegerField(), default=list, blank=True, editable=False
    )
    source = models.CharField(
        max_length=10, choices=Source.choices, default=Source.CATALOG
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    pack_type = models.CharField(max_length=20, choices=PackType.choices)
    author = models.CharField(max_length=255, blank=True)
    tags = ArrayField(models.CharField(max_length=50), default=list, blank=True)

    class Meta:
        ordering = ["name", "-version_key"]
        constraints = [
            models.UniqueConstraint(
                fields=["slug", "version"], name="unique_pack_version"
            ),
            models.UniqueConstraint(
                fields=["source"],
                condition=models.Q(source="by-hand"),
                name="one_by_hand_pack",
            ),
            models.CheckConstraint(
                condition=models.Q(source="by-hand") | ~models.Q(version=""),
                name="pack_has_version",
            ),
        ]

    def __str__(self):
        return f"{self.name} {self.version}".strip()

    def save(self, *args, **kwargs):
        self.version_key = version_key(self.version)
        super().save(*args, **kwargs)


class LibraryPackDependency(TimestampedModel):
    """A pack needs another pack, not one version of it."""

    pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="dependencies"
    )
    depends_on_slug = models.SlugField(max_length=100)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["pack", "depends_on_slug"], name="unique_pack_dependency"
            )
        ]

    def __str__(self):
        return f"{self.pack.slug} -> {self.depends_on_slug}"


class PendingMapping(TimestampedModel):
    """Mappings to a framework or taxonomy that is not imported yet. Applied
    when it is."""

    class Kind(models.TextChoices):
        COUNTERMEASURE = "countermeasure", "Countermeasure to requirement"
        REQUIREMENT = "requirement", "Requirement to requirement"
        TAXONOMY = "taxonomy", "Threat to taxonomy entry"

    pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="pending_mappings"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    target_slugs = ArrayField(
        models.CharField(max_length=100),
        help_text="The frameworks or taxonomies it waits for",
    )
    file_name = models.CharField(max_length=255)
    data = models.JSONField(default=list, help_text="The mappings, as in the file")

    class Meta:
        ordering = ["pack", "file_name"]
        constraints = [
            models.UniqueConstraint(
                fields=["pack", "kind", "target_slugs"], name="unique_pending_mapping"
            )
        ]

    def __str__(self):
        return f"{self.pack.slug} -> {', '.join(self.target_slugs)} (pending)"


class ItemPack(TimestampedModel):
    """A pack version an Admin set on an item. It applies to every item below,
    and is where a threat model's suggestions come from."""

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem", on_delete=models.CASCADE, related_name="item_packs"
    )
    library_pack = models.ForeignKey(
        LibraryPack, on_delete=models.PROTECT, related_name="item_packs"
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
                fields=["portfolio_item", "library_pack"], name="unique_item_pack"
            )
        ]

    def __str__(self):
        return f"{self.portfolio_item}: {self.library_pack}"


class LibraryEntryQuerySet(models.QuerySet):
    def qualified(self, qualified_slug):
        """``aws/s3-data-tampering`` in every version of the ``aws`` pack."""
        pack_slug, _, entry_slug = str(qualified_slug).partition("/")
        return self.filter(source_pack__slug=pack_slug, slug=entry_slug)


class LibraryEntry(TimestampedModel):
    """What every entry of a pack has. Entries count as the same when the pack
    slug and the entry slug match, whatever the version."""

    objects = LibraryEntryQuerySet.as_manager()

    source_pack = models.ForeignKey(
        LibraryPack, on_delete=models.CASCADE, related_name="%(class)s_entries"
    )
    slug = models.SlugField(max_length=100)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")

    class Meta:
        abstract = True
        constraints = [
            models.UniqueConstraint(
                fields=["source_pack", "slug"], name="unique_%(class)s_slug_in_pack"
            )
        ]

    def __str__(self):
        return self.name

    @property
    def qualified_slug(self) -> str:
        return f"{self.source_pack.slug}/{self.slug}"
