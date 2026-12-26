"""What Precogly suggests from the library. Nothing is stored until a person
picks it, except "Not relevant".

Suggestions come from the packs set on the model's portfolio item or above it.
A pack's own links count in the version that is set. A link to another pack's
entry holds for the same entry in every version: the version set on the item is
used, or the linked one when the item has none. An entry that the item's version
no longer has is not suggested.
"""

from collections import defaultdict
from dataclasses import dataclass

from django.utils import timezone

from apps.packs.placement import packs_of_item
from apps.systems.crossing import link_applies_to_flow_type

from .models import (
    ComponentLibraryThreat,
    CountermeasureLibraryThreat,
    DismissedSuggestion,
    InstanceThreat,
    ThreatLibrary,
)
from .severity import SEVERITY_RANK

AppliesTo = ComponentLibraryThreat.AppliesTo


def entry_key(entry) -> tuple[str, str]:
    """The same entry in every version of its pack."""
    return entry.source_pack.slug, entry.slug


class _Entries:
    """Finds the version of a linked entry that an item uses."""

    def __init__(self, model, packs):
        self.packs = packs
        self.in_use = {
            entry_key(entry): entry
            for entry in model.objects.filter(
                source_pack__in=packs.values()
            ).select_related("source_pack")
        }

    def resolve(self, linked):
        if linked.source_pack.slug in self.packs:
            return self.in_use.get(entry_key(linked))
        return linked


@dataclass(frozen=True)
class SuggestedThreat:
    threat_library: ThreatLibrary
    severity: str


class ThreatSuggestions:
    """The library threats for the components and flows of one threat model.

    Reads the library once, so a whole diagram costs a fixed number of queries.
    """

    def __init__(self, threat_model):
        self.threat_model = threat_model
        packs = packs_of_item(threat_model.portfolio_item_id)
        entries = _Entries(ThreatLibrary, packs)
        self._by_component = defaultdict(list)
        for link in ComponentLibraryThreat.objects.filter(
            source_pack__in=packs.values()
        ).select_related(
            "component_library__source_pack", "threat_library__source_pack"
        ):
            entry = entries.resolve(link.threat_library)
            if entry is not None:
                self._by_component[entry_key(link.component_library)].append(
                    (link, entry)
                )

    def _links_of(self, library):
        return self._by_component.get(entry_key(library), []) if library else []

    def matching(self, kind, target) -> dict[tuple, SuggestedThreat]:
        """Every library threat that fits a component or flow, by entry."""
        if kind == "component":
            links = [
                (link, entry)
                for link, entry in self._links_of(target.component_library)
                if link.applies_to in (AppliesTo.COMPONENT, AppliesTo.BOTH)
            ]
        else:
            links = [
                (link, entry)
                for end in (target.source_component, target.dest_component)
                if end is not None
                for link, entry in self._links_of(end.component_library)
                if link.applies_to in (AppliesTo.FLOW, AppliesTo.BOTH)
                and link_applies_to_flow_type(link.flow_types, target.flow_type)
            ]
        found = {}
        for link, entry in links:
            known = found.get(entry_key(entry))
            if known is None or _rank(link.default_level) > _rank(known.severity):
                found[entry_key(entry)] = SuggestedThreat(entry, link.default_level)
        return found

    def for_all_targets(self) -> dict[str, dict[int, list[SuggestedThreat]]]:
        """What nobody added or dismissed yet: ``{"component": {id: [...]}, ...}``."""
        taken = defaultdict(set)
        for threat in (
            InstanceThreat.objects.filter(
                threat_model=self.threat_model, threat_library__isnull=False
            )
            .select_related("threat_library__source_pack")
            .prefetch_related("targets")
        ):
            for row in threat.targets.all():
                taken[row.target_kind, row.target_id].add(
                    entry_key(threat.threat_library)
                )
        for row in DismissedSuggestion.objects.filter(
            threat_model=self.threat_model, threat__isnull=True
        ):
            kind = "component" if row.component_id else "flow"
            taken[kind, row.component_id or row.flow_id].add(
                (row.pack_slug, row.entry_slug)
            )
        suggested = {"component": {}, "flow": {}}
        for kind, targets in (
            (
                "component",
                self.threat_model.components.select_related(
                    "component_library__source_pack"
                ),
            ),
            (
                "flow",
                self.threat_model.flows.select_related(
                    "source_component__component_library__source_pack",
                    "dest_component__component_library__source_pack",
                ),
            ),
        ):
            for target in targets:
                found = [
                    suggestion
                    for key, suggestion in self.matching(kind, target).items()
                    if key not in taken[kind, target.pk]
                ]
                if found:
                    suggested[kind][target.pk] = sorted(
                        found,
                        key=lambda item: (
                            -_rank(item.severity),
                            item.threat_library.name,
                        ),
                    )
        return suggested


def _rank(severity) -> int:
    return SEVERITY_RANK.get(severity, 0)


def library_severity(threat_library, targets) -> str:
    """The pack's level for a library threat: the highest for the components it
    is put on, else the highest anywhere. "" when the pack gives none."""
    from .services import target_kind_of

    libraries = set()
    for target in targets:
        kind = target_kind_of(target)
        ends = {
            "component": lambda row: [row],
            "flow": lambda row: [row.source_component, row.dest_component],
        }.get(kind, lambda row: [])(target)
        libraries |= {
            entry_key(end.component_library)
            for end in ends
            if end is not None and end.component_library_id
        }
    links = list(
        ComponentLibraryThreat.objects.filter(
            threat_library__slug=threat_library.slug,
            threat_library__source_pack__slug=threat_library.source_pack.slug,
        ).select_related("component_library__source_pack")
    )
    here = [link for link in links if entry_key(link.component_library) in libraries]
    levels = [link.default_level for link in here or links]
    return max(levels, key=_rank, default="")


def flag_threats_after_type_change(target, kind) -> int:
    """After a component or flow changed type: flag its library threats that no
    longer fit, for a person to decide. Nothing is removed. Returns how many."""
    fitting = set(
        ThreatSuggestions(target.blueprint.threat_model).matching(kind, target)
    )
    flagged = 0
    for threat in InstanceThreat.objects.filter(
        **{f"targets__{kind}": target}, threat_library__isnull=False
    ).select_related("threat_library__source_pack"):
        fits = entry_key(threat.threat_library) in fitting
        if fits == (threat.flagged_at is None):
            continue
        threat.flagged_at = None if fits else timezone.now()
        threat.save(update_fields=["flagged_at", "updated_at"])
        flagged += not fits
    return flagged


def suggested_controls(threat) -> list[dict]:
    """The library's countermeasures for a threat.

    ``existing_control`` is the control to link instead, when the item already
    has or inherits one from the same countermeasure. One the item rejected or
    opted out of is not suggested.
    """
    if threat.threat_library_id is None:
        return []
    from apps.controls.models import STOPPED_STATUSES, InheritanceOptOut
    from apps.controls.services import find_control
    from apps.organizations.trees import ids_above
    from apps.systems.models import PortfolioItem

    from .models import CountermeasureLibrary

    item = threat.threat_model.portfolio_item
    packs = packs_of_item(item.pk)
    entries = _Entries(CountermeasureLibrary, packs)
    library = threat.threat_library
    dismissed = set(threat.dismissed_suggestions.values_list("pack_slug", "entry_slug"))
    opted_out = {
        (pack_slug, entry_slug)
        for pack_slug, entry_slug in InheritanceOptOut.objects.filter(
            portfolio_item_id__in=ids_above(PortfolioItem, item.pk),
            control__countermeasure_library__isnull=False,
            state="approved",
            ended_at__isnull=True,
        ).values_list(
            "control__countermeasure_library__source_pack__slug",
            "control__countermeasure_library__slug",
        )
    }
    linked_ids = set(threat.control_links.values_list("control_id", flat=True))
    found = {}
    for link in CountermeasureLibraryThreat.objects.filter(
        source_pack__in=packs.values(),
        threat_library__slug=library.slug,
        threat_library__source_pack__slug=library.source_pack.slug,
    ).select_related("countermeasure_library__source_pack"):
        entry = entries.resolve(link.countermeasure_library)
        if entry is None or entry_key(entry) in dismissed | opted_out | set(found):
            continue
        existing = find_control(item, entry)
        if existing is not None and (
            existing.pk in linked_ids or existing.status in STOPPED_STATUSES
        ):
            continue
        found[entry_key(entry)] = {
            "countermeasure": entry,
            "existing_control": existing,
        }
    return sorted(found.values(), key=lambda row: row["countermeasure"].name)


def dismiss(threat_model, entry, actor, **subject) -> DismissedSuggestion:
    """ "Not relevant" for a component, flow or threat, in every pack version."""
    row, _ = DismissedSuggestion.objects.get_or_create(
        threat_model=threat_model,
        pack_slug=entry.source_pack.slug,
        entry_slug=entry.slug,
        **subject,
        defaults={"dismissed_by": actor.user},
    )
    return row
