"""Links between controls and framework requirements that come from the library.

They are added at two moments: when a control is created from a countermeasure,
and when a framework is set on an item. Custom controls are linked by hand.
"""

from django.db.models import F, Q

from apps.compliance.models import (
    CountermeasureLibraryStandard,
    ItemFramework,
    StandardRequirement,
)
from apps.organizations.trees import ids_above, ids_below
from apps.systems.models import PortfolioItem

from .models import Control, ControlRequirement
from .status import same_requirement_ids


def _library_requirement_ids(countermeasure) -> set[int]:
    """What a countermeasure satisfies: by its own pack version, or by any other
    pack that links to it. The same requirement counts in every version of its
    framework whose text did not change."""
    linked = (
        CountermeasureLibraryStandard.objects.filter(
            countermeasure_library__slug=countermeasure.slug,
            countermeasure_library__source_pack__slug=countermeasure.source_pack.slug,
        )
        .filter(
            Q(countermeasure_library=countermeasure)
            | ~Q(source_pack__slug=F("countermeasure_library__source_pack__slug"))
        )
        .values_list("requirement_id", flat=True)
    )
    return set().union(*same_requirement_ids(set(linked)).values())


def links_made_by_hand(control: Control):
    """Its requirement links that a person made. The library makes the others
    again whenever the control comes back."""
    links = control.requirement_links.filter(from_threat=False)
    if control.countermeasure_library_id is None:
        return links
    return links.exclude(
        requirement_id__in=_library_requirement_ids(control.countermeasure_library)
    )


def _requirement_ids_of(item_framework) -> set[int]:
    chosen = (
        item_framework.framework.requirements
        if item_framework.includes_all
        else item_framework.requirements
    )
    return set(chosen.values_list("pk", flat=True))


def _link(control, requirement_ids, item_id) -> int:
    before = ControlRequirement.objects.filter(control=control).count()
    ControlRequirement.objects.bulk_create(
        [
            ControlRequirement(
                control=control,
                requirement_id=requirement_id,
                portfolio_item_id=item_id,
            )
            for requirement_id in sorted(requirement_ids)
        ],
        ignore_conflicts=True,
    )
    return ControlRequirement.objects.filter(control=control).count() - before


def _lower_of(first_id: int, second_id: int) -> int | None:
    """The lower of two items on one branch: where both apply. None otherwise."""
    if first_id in ids_above(PortfolioItem, second_id):
        return second_id
    if second_id in ids_above(PortfolioItem, first_id):
        return first_id
    return None


def link_new_control(control: Control) -> int:
    """Link a control made from a countermeasure to the frameworks around it."""
    if control.countermeasure_library_id is None:
        return 0
    satisfied = _library_requirement_ids(control.countermeasure_library)
    if not satisfied:
        return 0
    around = ids_above(PortfolioItem, control.portfolio_item_id) | ids_below(
        PortfolioItem, control.portfolio_item_id
    )
    added = 0
    for item_framework in ItemFramework.objects.filter(
        portfolio_item_id__in=around
    ).select_related("framework"):
        added += _link(
            control,
            satisfied & _requirement_ids_of(item_framework),
            _lower_of(control.portfolio_item_id, item_framework.portfolio_item_id),
        )
    return added


def link_controls_to_framework(item_framework: ItemFramework) -> int:
    """After a framework was set on an item, link the controls around it."""
    item_id = item_framework.portfolio_item_id
    around = ids_above(PortfolioItem, item_id) | ids_below(PortfolioItem, item_id)
    wanted = _requirement_ids_of(item_framework)
    added = 0
    for control in Control.objects.filter(
        portfolio_item_id__in=around, countermeasure_library__isnull=False
    ).select_related("countermeasure_library__source_pack"):
        satisfied = _library_requirement_ids(control.countermeasure_library) & wanted
        added += _link(
            control, satisfied, _lower_of(control.portfolio_item_id, item_id)
        )
    return added


def links_that_do_not_carry_over(item_id, old_framework, new_framework) -> list[dict]:
    """The linked requirements whose text changed or that are gone in the new
    version, for a person to decide again."""
    below = ids_below(PortfolioItem, item_id)
    kept = set(new_framework.requirements.values_list("section_code", "text_digest"))
    new_codes = {code for code, _ in kept}
    linked = (
        StandardRequirement.objects.filter(
            framework=old_framework, control_links__portfolio_item_id__in=below
        )
        .distinct()
        .prefetch_related("control_links__control")
    )
    return [
        {
            "section_code": requirement.section_code,
            "in_new_version": requirement.section_code in new_codes,
            "controls": sorted(
                {
                    link.control.display_number
                    for link in requirement.control_links.all()
                    if link.portfolio_item_id in below
                }
            ),
        }
        for requirement in linked
        if (requirement.section_code, requirement.text_digest) not in kept
    ]
