"""Which pack versions and requirement sets apply to which portfolio items.

An Admin, or an admin of the OU that owns the item, sets a pack or requirement
set on it, and it applies to every item below. A branch has one version of each:
an item can't set a different version of what it inherits. Switching changes only
the row that sets it, and removing deletes only that row. Threats, controls, tags
and evidence that are already there stay as they are.
"""

from contextlib import contextmanager
from dataclasses import dataclass

from django.db import connection, transaction
from django.db.models import Q
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.compliance.models import ItemFramework, StandardFramework
from apps.controls.library_links import (
    link_controls_to_framework,
    links_that_do_not_carry_over,
)
from apps.controls.status import items_that_count
from apps.organizations.access import (
    NOT_FOUND_MESSAGE,
    is_admin,
    levels_by_item,
    record_access_change,
)
from apps.organizations.managing import Manager
from apps.organizations.models import AccessChange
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


def lock_and_check_may_set(user, item_id) -> PortfolioItem:
    """The item, once the person may choose its packs. Call it in a transaction:
    it takes the tree lock first, so the owning OU can't change in between."""
    lock_trees()
    item = PortfolioItem.objects.filter(pk=item_id).first()
    manager = Manager(user)
    if item is not None and manager.may_set_packs(item):
        return item
    if item is None or item.pk not in levels_by_item(user):
        raise NotFound(NOT_FOUND_MESSAGE)
    raise PermissionDenied(
        "This needs the Admin setting, or to be an admin of the OU that owns the item."
    )


def _refuse_other_version(rows, item, name, version_of, user) -> None:
    """One version per branch. An item the person can't reach isn't named."""
    above = ids_above(PortfolioItem, item.pk) - {item.pk}
    below = ids_below(PortfolioItem, item.pk) - {item.pk}
    for row in rows.filter(portfolio_item_id__in=above | below).select_related(
        "portfolio_item"
    ):
        is_above = row.portfolio_item_id in above
        place = "inherits" if is_above else "has below it"
        if is_admin(user) or row.portfolio_item_id in levels_by_item(user):
            where = row.portfolio_item.name
        else:
            where = "an item above" if is_above else "an item below"
        raise ValidationError(
            f"{item.name} {place} {name} {version_of(row)}, set on {where}. "
            "A branch has one version of each."
        )


# ---------------------------------------------------------------------------
# What a change would make disappear
# ---------------------------------------------------------------------------


def _applies_by_key(item_ids) -> dict[tuple[int, str], int]:
    """The requirement sets' requirements on each item: ``{(item, key): id}``. The
    key is the same in every version whose text did not change."""
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT applies.item_id, keys.same_key, applies.requirement_id
            FROM status_applicable_requirements(%s::bigint[]) applies
            JOIN status_requirement_key keys
              ON keys.requirement_id = applies.requirement_id
            JOIN compliance_standardrequirement requirement
              ON requirement.id = applies.requirement_id
            WHERE requirement.framework_id IS NOT NULL
            """,
            [list(item_ids)],
        )
        return {
            (item_id, same_key): requirement_id
            for item_id, same_key, requirement_id in cursor.fetchall()
        }


def _with_work(item_ids) -> set[tuple[int, str]]:
    """The ``(item, key)`` that are Failing, or have evidence or a live opt-out."""
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT state.item_id, keys.same_key
            FROM status_requirements(%(items)s::bigint[]) state
            JOIN status_requirement_key keys
              ON keys.requirement_id = state.requirement_id
            WHERE state.status = 'failing'
            UNION
            SELECT record.portfolio_item_id, keys.same_key
            FROM controls_evidencetarget target
            JOIN controls_evidencerecord record ON record.id = target.record_id
            JOIN status_requirement_key keys
              ON keys.requirement_id = target.requirement_id
            WHERE record.portfolio_item_id = ANY (%(items)s)
            UNION
            SELECT line.item_id, keys.same_key
            FROM controls_inheritanceoptout opt_out
            JOIN status_item_ancestor line
              ON line.ancestor_id = opt_out.portfolio_item_id
            JOIN status_requirement_key keys
              ON keys.requirement_id = opt_out.requirement_id
            WHERE line.item_id = ANY (%(items)s) AND opt_out.ended_at IS NULL
              AND opt_out.state IN ('proposed', 'approved')
            """,
            {"items": list(item_ids)},
        )
        return set(cursor.fetchall())


@dataclass
class Dropped:
    """What stops applying because of one change."""

    items: int = 0
    # Requirements, each counted once however many items lose it.
    requirements: int = 0
    with_work: int = 0


@contextmanager
def measure_dropped(item_id):
    """Fills in the yielded ``Dropped`` from what the block changed."""
    item_ids = ids_below(PortfolioItem, item_id)
    before = _applies_by_key(item_ids)
    worked_on = _with_work(item_ids)
    dropped = Dropped()
    yield dropped
    gone = before.keys() - _applies_by_key(item_ids).keys()
    dropped.items = len({found_id for found_id, _ in gone})
    dropped.requirements = len({key for _, key in gone})
    dropped.with_work = len({key for _, key in gone & worked_on})


def _refusal(dropped: Dropped, name: str) -> str:
    """Why an OU admin can't make this change. "" when they can."""
    count = dropped.with_work
    if not count:
        return ""
    subject = "1 requirement" if count == 1 else f"{count} requirements"
    verb = "is Failing or has" if count == 1 else "are Failing or have"
    return (
        f"{subject} of {name} {verb} evidence or an opt-out here. "
        "Ask an Admin to do this."
    )


@contextmanager
def keeps_what_was_tested(item: PortfolioItem, user, name: str):
    """Refuse a change by an OU admin that drops a requirement with work on it.

    Closing a Failing requirement needs approval. Taking away its whole set, some
    of its requirements, or its version must not be a way around that.
    """
    if is_admin(user):
        yield
        return
    with measure_dropped(item.pk) as dropped:
        yield
    if refusal := _refusal(dropped, name):
        raise ValidationError(refusal)


def _record(user, item, before=None, after=None) -> None:
    """In the history: what was set on an item, or removed from it."""
    if before == after:
        return
    record_access_change(
        AccessChange.Kind.ITEM_LIBRARIES,
        changed_by=user,
        item=item,
        before={"name": before} if before else None,
        after={"name": after} if after else None,
    )


def _described(row) -> str:
    """ "PCI DSS 4.0 (12 of 64 requirements)", for the history."""
    if isinstance(row, ItemPack):
        return str(row.library_pack)
    version = row.framework.version or row.framework.source_pack.version
    name = f"{row.framework.name} {version}".strip()
    if row.includes_all:
        return name
    return (
        f"{name} ({row.requirements.count()} of "
        f"{row.framework.requirements.count()} requirements)"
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
        user,
    )
    row = same_pack.filter(portfolio_item=item).select_related("library_pack").first()
    before = _described(row) if row else None
    row = row or ItemPack(portfolio_item=item)
    row.library_pack = library_pack
    row.set_by = user
    row.save()
    _record(user, item, before, _described(row))
    return row


@transaction.atomic
def set_framework(
    item: PortfolioItem, framework: StandardFramework, user, requirement_ids=None
) -> tuple[ItemFramework, dict]:
    """Set a requirement set on an item, whole or in part, or switch its version.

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
        user,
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
            raise ValidationError({"requirements": "Choose requirements of this set."})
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
    before = _described(row) if row else None
    row = row or ItemFramework(portfolio_item=item)
    with keeps_what_was_tested(item, user, framework.name):
        row.framework = framework
        row.set_by = user
        row.includes_all = chosen_ids is None
        row.save()
        row.requirements.set(chosen_ids or [])
    _record(user, item, before, _described(row))
    links_added = link_controls_to_framework(row)
    return row, {"links_added": links_added, "to_decide_again": not_carried_over}


@transaction.atomic
def remove_from_item(row: ItemPack | ItemFramework, user) -> None:
    """Take a pack or requirement set off the item it is set on. It only stops
    applying: nothing that was made with it is deleted."""
    lock_trees()
    item, before = row.portfolio_item, _described(row)
    name = row.framework.name if isinstance(row, ItemFramework) else ""
    with keeps_what_was_tested(item, user, name):
        row.delete()
    _record(user, item, before=before)


def what_removing_does(row: ItemPack | ItemFramework, user) -> dict:
    """For the question before a removal. Gives counts, and never names an item
    the person can't reach. Changes nothing."""
    item = row.portfolio_item
    is_framework = isinstance(row, ItemFramework)
    if is_framework:
        name = row.framework.name
        same = ItemFramework.objects.filter(framework__slug=row.framework.slug)
    else:
        name = row.library_pack.name
        same = ItemPack.objects.filter(library_pack__slug=row.library_pack.slug)
    above = (
        same.filter(portfolio_item_id__in=ids_above(PortfolioItem, item.pk) - {item.pk})
        .select_related("portfolio_item")
        .first()
    )
    still_from = ""
    if above is not None:
        reachable = is_admin(user) or above.portfolio_item_id in levels_by_item(user)
        still_from = above.portfolio_item.name if reachable else "an item above"
    dropped = Dropped()
    if is_framework:
        # Done for real and undone, so the answer is what would happen.
        with transaction.atomic():
            with measure_dropped(item.pk) as dropped:
                ItemFramework.objects.filter(pk=row.pk).delete()
            transaction.set_rollback(True)
    return {
        "name": name,
        "item_name": item.name,
        "items_below": len(ids_below(PortfolioItem, item.pk)) - 1,
        "still_applies_from": still_from,
        "requirements": dropped.requirements,
        "requirements_with_work": dropped.with_work,
        "refusal": "" if is_admin(user) else _refusal(dropped, name),
    }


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
                "parent": "A branch has one version of each pack and requirement set. "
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
