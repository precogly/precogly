"""Library entries an Admin adds with "+ Add".

They live in one pack that can be edited and has no versions, set on the root
item, so every item uses them like any other entry. Each can link to entries of
any imported pack.
"""

from django.db import transaction
from django.utils.text import slugify

from apps.compliance.models import (
    CountermeasureLibraryStandard,
    ItemFramework,
    StandardFramework,
)
from apps.organizations.models import Organization
from apps.systems.models import PortfolioItem
from apps.threats.models import (
    ComponentLibraryThreat,
    CountermeasureLibraryThreat,
    ThreatLibraryTaxonomyEntry,
)

from .models import BY_HAND_PACK_SLUG, ItemPack, LibraryPack

BY_HAND_FRAMEWORK_SLUG = "by-hand"


@transaction.atomic
def by_hand_pack(user=None) -> LibraryPack:
    organization = Organization.objects.select_for_update().get()
    pack, created = LibraryPack.objects.get_or_create(
        source=LibraryPack.Source.BY_HAND,
        defaults={
            "slug": BY_HAND_PACK_SLUG,
            "name": f"{organization.name} library",
            "description": "Entries an Admin added by hand.",
            "pack_type": LibraryPack.PackType.COMPONENTS,
        },
    )
    if created:
        root = PortfolioItem.objects.get(parent__isnull=True)
        ItemPack.objects.create(portfolio_item=root, library_pack=pack, set_by=user)
    return pack


def by_hand_framework(user=None) -> StandardFramework:
    """The framework that holds requirements added by hand. An Admin sets it on
    an item once, usually the root item."""
    framework, _ = StandardFramework.objects.get_or_create(
        source_pack=by_hand_pack(user),
        slug=BY_HAND_FRAMEWORK_SLUG,
        defaults={"name": Organization.objects.get().name},
    )
    return framework


def by_hand_framework_is_set() -> bool:
    return ItemFramework.objects.filter(
        framework__source_pack__source=LibraryPack.Source.BY_HAND
    ).exists()


def free_slug(model, pack: LibraryPack, name: str) -> str:
    """A slug from the name, with a number when another entry has it."""
    wanted = slugify(name)[:90].strip("-") or "entry"
    taken = set(
        model.objects.filter(source_pack=pack, slug__startswith=wanted).values_list(
            "slug", flat=True
        )
    )
    slug, number = wanted, 2
    while slug in taken:
        slug, number = f"{wanted}-{number}", number + 1
    return slug


# Each link of an entry's form: the table, the field for the entry itself, and
# the field for what it links to.
LINKS = {
    "components": (ComponentLibraryThreat, "threat_library", "component_library"),
    "taxonomy_entries": (
        ThreatLibraryTaxonomyEntry,
        "threat_library",
        "taxonomy_entry",
    ),
    "threats": (
        CountermeasureLibraryThreat,
        "countermeasure_library",
        "threat_library",
    ),
    "requirements": (
        CountermeasureLibraryStandard,
        "countermeasure_library",
        "requirement",
    ),
}


def linked_ids(entry, link_name: str) -> list[int]:
    model, own_field, other_field = LINKS[link_name]
    return list(
        model.objects.filter(
            **{own_field: entry, "source_pack__source": LibraryPack.Source.BY_HAND}
        ).values_list(f"{other_field}_id", flat=True)
    )


def set_links(entry, link_name: str, others) -> None:
    model, own_field, other_field = LINKS[link_name]
    pack = by_hand_pack()
    own = model.objects.filter(source_pack=pack, **{own_field: entry})
    own.exclude(**{f"{other_field}__in": others}).delete()
    existing = set(own.values_list(f"{other_field}_id", flat=True))
    for other in others:
        if other.pk not in existing:
            model.objects.create(
                source_pack=pack, **{own_field: entry, other_field: other}
            )
