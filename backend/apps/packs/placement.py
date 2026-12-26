"""Which pack versions and frameworks apply to which portfolio items.

An Admin sets a pack or framework on an item, and it applies to every item
below. A branch has one version of each: an item can't set a different version
of what it inherits. Switching changes only the row that sets it. Threats and
controls that are already there stay as they are.
"""

from django.db import transaction
from django.db.models import Q
from rest_framework.exceptions import ValidationError

from apps.compliance.models import ItemFramework, StandardFramework
from apps.controls.library_links import (
    link_controls_to_framework,
    links_that_do_not_carry_over,
)
from apps.controls.status import items_that_count
from apps.organizations.trees import ids_above, ids_below, lock_trees
from apps.systems.models import PortfolioItem

from .models import ItemPack, LibraryPack


def packs_of_item(item_id) -> dict[str, LibraryPack]:
    """The pack versions an item uses, its own and inherited, by pack slug."""
    return {
        row.library_pack.slug: row.library_pack
        for row in ItemPack.objects.filter(
            portfolio_item_id__in=ids_above(PortfolioItem, item_id)
        ).select_related("library_pack")
    }


def frameworks_of_item(item_id) -> list[ItemFramework]:
    """What sets each framework that applies to an item, its own and inherited."""
    return list(
        ItemFramework.objects.filter(
            portfolio_item_id__in=ids_above(PortfolioItem, item_id)
        )
        .select_related("framework__source_pack", "portfolio_item")
        .order_by("framework__name", "framework__version", "portfolio_item_id")
    )


def newer_version(library_pack: LibraryPack) -> LibraryPack | None:
    """A newer imported version of the same pack, if there is one."""
    newest = LibraryPack.objects.newest(library_pack.slug)
    if newest is None or newest.version_key <= library_pack.version_key:
        return None
    return newest


def newer_framework(framework: StandardFramework) -> StandardFramework | None:
    pack = newer_version(framework.source_pack)
    return pack.frameworks.filter(slug=framework.slug).first() if pack else None


def _refuse_other_version(rows, item, name, version_of) -> None:
    """One version per branch."""
    above = ids_above(PortfolioItem, item.pk) - {item.pk}
    below = ids_below(PortfolioItem, item.pk) - {item.pk}
    for row in rows.filter(portfolio_item_id__in=above | below).select_related(
        "portfolio_item"
    ):
        place = "inherits" if row.portfolio_item_id in above else "has below it"
        raise ValidationError(
            f"{item.name} {place} {name} {version_of(row)}, set on "
            f"{row.portfolio_item.name}. A branch has one version of each."
        )


@transaction.atomic
def set_pack(item: PortfolioItem, library_pack: LibraryPack, user) -> ItemPack:
    """Set a pack version on an item, or switch the item to it."""
    lock_trees()
    if library_pack.source == LibraryPack.Source.BY_HAND and item.parent_id:
        raise ValidationError(
            "Entries added by hand apply to the whole organization, so they are "
            "set on its root item."
        )
    same_pack = ItemPack.objects.filter(library_pack__slug=library_pack.slug)
    _refuse_other_version(
        same_pack.exclude(library_pack=library_pack),
        item,
        library_pack.name,
        lambda row: row.library_pack.version,
    )
    row = same_pack.filter(portfolio_item=item).first() or ItemPack(portfolio_item=item)
    row.library_pack = library_pack
    row.set_by = user
    row.save()
    return row


@transaction.atomic
def set_framework(
    item: PortfolioItem, framework: StandardFramework, user, requirement_ids=None
) -> tuple[ItemFramework, dict]:
    """Set a framework on an item, whole or in part, or switch its version.

    ``requirement_ids`` of None means all of it, except on a switch: that keeps
    the chosen sections. Returns the row and what the caller should be told.
    """
    lock_trees()
    same_framework = ItemFramework.objects.filter(framework__slug=framework.slug)
    _refuse_other_version(
        same_framework.exclude(framework=framework),
        item,
        framework.name,
        lambda row: row.framework.version or row.framework.source_pack.version,
    )
    row = (
        same_framework.filter(portfolio_item=item)
        .select_related("framework__source_pack")
        .first()
    )
    previous = row.framework if row else None
    chosen_codes = None
    if requirement_ids is not None:
        chosen = framework.requirements.filter(pk__in=requirement_ids)
        if not requirement_ids or chosen.count() != len(set(requirement_ids)):
            raise ValidationError(
                {"requirements": "Choose requirements of this framework."}
            )
        chosen_ids = set(chosen.values_list("pk", flat=True))
    elif previous and previous != framework and not row.includes_all:
        chosen_codes = row.requirements.values_list("section_code", flat=True)
        chosen_ids = set(
            framework.requirements.filter(section_code__in=chosen_codes).values_list(
                "pk", flat=True
            )
        )
    else:
        chosen_ids = None

    not_carried_over = []
    if previous and previous != framework:
        not_carried_over = links_that_do_not_carry_over(item.pk, previous, framework)
    row = row or ItemFramework(portfolio_item=item)
    row.framework = framework
    row.set_by = user
    row.includes_all = chosen_ids is None
    row.save()
    row.requirements.set(chosen_ids or [])
    links_added = link_controls_to_framework(row)
    return row, {"links_added": links_added, "to_decide_again": not_carried_over}


def framework_size(item: PortfolioItem, requirement_count: int) -> dict:
    """ "64 requirements times 2 items = 128 to meet", for the items that show them."""
    item_count = len(items_that_count(item.pk))
    return {
        "requirements": requirement_count,
        "items": item_count,
        "to_meet": requirement_count * item_count,
    }


def check_move_keeps_one_version(item: PortfolioItem, new_parent: PortfolioItem):
    """Refuse a move that would bring two versions into one branch."""
    above = ids_above(PortfolioItem, new_parent.pk)
    below = ids_below(PortfolioItem, item.pk)
    clashes = []
    for model, slug_field, name in (
        (ItemPack, "library_pack__slug", lambda row: str(row.library_pack)),
        (ItemFramework, "framework__slug", lambda row: str(row.framework)),
    ):
        inherited = {}
        part = "library_pack" if model is ItemPack else "framework"
        for row in model.objects.filter(portfolio_item_id__in=above).select_related(
            part
        ):
            inherited[getattr(row, part).slug] = row
        for row in model.objects.filter(
            portfolio_item_id__in=below, **{f"{slug_field}__in": list(inherited)}
        ).select_related(part, "portfolio_item"):
            other = inherited[getattr(row, part).slug]
            if getattr(row, f"{part}_id") != getattr(other, f"{part}_id"):
                clashes.append(
                    f"{row.portfolio_item.name} uses {name(row)} and "
                    f"{new_parent.name} uses {name(other)}"
                )
    if clashes:
        raise ValidationError(
            {
                "parent": "A branch has one version of each pack and framework. "
                f"Settle this first: {'; '.join(clashes)}."
            }
        )


def pack_uses(library_pack: LibraryPack) -> list[str]:
    """What keeps a version from being removed, in words. Empty when nothing."""
    from apps.compliance.models import (
        CountermeasureLibraryStandard,
        StandardRequirementMapping,
    )
    from apps.controls.models import (
        Control,
        ControlRequirement,
        EvidenceTarget,
        InheritanceOptOut,
    )
    from apps.systems.models import OrgsystemComponent
    from apps.threats.models import (
        ComponentLibraryThreat,
        CountermeasureLibraryThreat,
        InstanceThreat,
        InstanceThreatTaxonomyEntry,
        ThreatLibraryTaxonomyEntry,
    )

    pack = library_pack
    of_requirement = Q(requirement__framework__source_pack=pack)
    counted = [
        ("portfolio item", ItemPack.objects.filter(library_pack=pack)),
        (
            "portfolio item",
            ItemFramework.objects.filter(framework__source_pack=pack),
        ),
        (
            "component",
            OrgsystemComponent.objects.filter(component_library__source_pack=pack),
        ),
        ("threat", InstanceThreat.objects.filter(threat_library__source_pack=pack)),
        (
            "threat category",
            InstanceThreatTaxonomyEntry.objects.filter(
                taxonomy_entry__taxonomy__source_pack=pack
            ),
        ),
        (
            "control",
            Control.objects.filter(countermeasure_library__source_pack=pack),
        ),
        ("requirement link", ControlRequirement.objects.filter(of_requirement)),
        ("opt-out", InheritanceOptOut.objects.filter(of_requirement)),
        ("test result", EvidenceTarget.objects.filter(of_requirement)),
    ]
    uses = [
        f"{count} {name}{'s' if count > 1 else ''}"
        for name, rows in counted
        if (count := rows.count())
    ]
    links = [
        ComponentLibraryThreat.objects.filter(
            Q(component_library__source_pack=pack) | Q(threat_library__source_pack=pack)
        ),
        CountermeasureLibraryThreat.objects.filter(
            Q(countermeasure_library__source_pack=pack)
            | Q(threat_library__source_pack=pack)
        ),
        ThreatLibraryTaxonomyEntry.objects.filter(
            Q(threat_library__source_pack=pack)
            | Q(taxonomy_entry__taxonomy__source_pack=pack)
        ),
        CountermeasureLibraryStandard.objects.filter(
            Q(countermeasure_library__source_pack=pack) | of_requirement
        ),
        StandardRequirementMapping.objects.filter(
            Q(from_requirement__framework__source_pack=pack)
            | Q(to_requirement__framework__source_pack=pack)
        ),
    ]
    linking = set()
    for rows in links:
        linking |= {
            f"{name} {version}".strip()
            for name, version in rows.exclude(source_pack=pack).values_list(
                "source_pack__name", "source_pack__version"
            )
        }
    others = LibraryPack.objects.filter(slug=pack.slug).exclude(pk=pack.pk)
    if not others.exists():
        linking |= {
            str(other)
            for other in LibraryPack.objects.filter(
                dependencies__depends_on_slug=pack.slug
            )
        }
    return uses + [f"the pack {name}" for name in sorted(linking)]
