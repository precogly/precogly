"""Write kept content back after the document is built (section 9.7)."""

from apps.systems.models import (
    Boundary,
    BusinessObjective,
    DataAsset,
    Flow,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import Assumption, Blueprint, UseCase
from apps.threats.models import InstanceThreat

from ..passthrough import (
    collect_refs,
    restore,
    restore_document_level,
    restore_foreign_properties,
    restore_keys,
)
from ..refs import RefRegistry


def _entries_by_ref(node, found: dict) -> None:
    if isinstance(node, dict):
        ref_id = node.get("refId")
        if isinstance(ref_id, str):
            found.setdefault(ref_id, node)
        for value in node.values():
            _entries_by_ref(value, found)
    elif isinstance(node, list):
        for item in node:
            _entries_by_ref(item, found)


def _rows_with_kept_content(threat_model):
    """The model's own rows. Controls and requirements are shared, so what a
    file said about them beyond Precogly's fields stays out."""
    kept = []
    for model, filters in (
        (Blueprint, {"threat_model": threat_model}),
        (Zone, {"blueprint__threat_model": threat_model}),
        (Boundary, {"blueprint__threat_model": threat_model}),
        (OrgsystemComponent, {"blueprint__threat_model": threat_model}),
        (DataAsset, {"blueprint__threat_model": threat_model}),
        (Flow, {"blueprint__threat_model": threat_model}),
        (Assumption, {"blueprint__threat_model": threat_model}),
        (UseCase, {"threat_model": threat_model}),
        (InstanceThreat, {"threat_model": threat_model}),
        (BusinessObjective, {"threats__threat_model": threat_model}),
    ):
        for row in model.objects.filter(
            format_metadata__has_key="cyclonedx", **filters
        ).distinct():
            cyclonedx = row.format_metadata.get("cyclonedx") or {}
            if any(
                key in cyclonedx
                for key in (
                    "passthrough",
                    "foreign_properties",
                    "scenario_passthrough",
                    "scenario_foreign_properties",
                )
            ):
                kept.append(row)
    return kept


def apply_passthrough(
    document: dict, threat_model, refs: RefRegistry, warnings: list
) -> None:
    """Merge every row's kept content and the document-level sections back in."""
    kept_rows = _rows_with_kept_content(threat_model)
    known = collect_refs(document) | _refs_in_kept_content(threat_model, kept_rows)
    entries: dict = {}
    _entries_by_ref(document, entries)
    scenarios = {
        scenario["threats"][0]: scenario
        for scenario in (document.get("threats") or {}).get("threatScenarios") or []
    }
    for row in kept_rows:
        ref_id = refs.ref(row)
        entry = entries.get(ref_id)
        if entry is None:
            continue
        label = f"{type(row).__name__} '{ref_id}'"
        restore(entry, row, known=known, warnings=warnings, label=label)
        cyclonedx = row.format_metadata["cyclonedx"]
        kept = cyclonedx.get("scenario_passthrough")
        if ref_id in scenarios:
            if isinstance(kept, dict):
                restore_keys(scenarios[ref_id], kept, known, label, warnings)
            restore_foreign_properties(
                scenarios[ref_id], cyclonedx.get("scenario_foreign_properties")
            )
    _restore_blueprint_extras(document, threat_model, refs, known, warnings)
    restore_document_level(document, threat_model, known=known, warnings=warnings)


# A blueprint's kept actors and visualizations are written back only when the
# export did not produce the same element itself (``_restore_blueprint_extras``),
# so their refs are not reserved up front.
_CONDITIONAL_KEPT_KEYS = ("actors", "visualizations")
_KEPT_CONTENT_KEYS = (
    "passthrough",
    "scenario_passthrough",
    "scope_passthrough",
    "inline_data_profiles",
    *_CONDITIONAL_KEPT_KEYS,
)


def kept_content_refs(threat_model) -> set:
    """Refs the kept content of ``threat_model`` always writes back.

    Reserved before any made-up refId is issued, so none can collide with one,
    and a ref kept on a row can point at one.
    """
    return _refs_in_kept_content(
        threat_model,
        _rows_with_kept_content(threat_model),
        skip_blueprint_keys=_CONDITIONAL_KEPT_KEYS,
    )


def _refs_in_kept_content(threat_model, kept_rows, skip_blueprint_keys=()) -> set:
    """Every ``refId`` defined inside content this export writes back."""
    found: set = set()
    blueprints = list(threat_model.blueprints.all())
    for row in [threat_model, *blueprints, *kept_rows]:
        cyclonedx = (row.format_metadata or {}).get("cyclonedx") or {}
        skipped = skip_blueprint_keys if row in blueprints else ()
        for key in _KEPT_CONTENT_KEYS:
            if key not in skipped:
                collect_refs(cyclonedx.get(key), found)
    return found


def _restore_blueprint_extras(
    document: dict, threat_model, refs: RefRegistry, known: set, warnings: list
) -> None:
    """Kept visualizations, actors nobody became and the scope's unknown keys."""
    blueprints = {refs.ref(row): row for row in threat_model.blueprints.all()}
    for entry in document.get("blueprints") or []:
        blueprint = blueprints[entry["refId"]]
        cyclonedx = (blueprint.format_metadata or {}).get("cyclonedx") or {}
        for key in _CONDITIONAL_KEPT_KEYS:
            for kept in cyclonedx.get(key) or []:
                if isinstance(kept, dict) and not refs.is_issued(kept.get("refId", "")):
                    holder = {}
                    restore_keys(holder, {key: [kept]}, known, blueprint.name, warnings)
                    entry.setdefault(key, []).extend(holder.get(key, []))
            if entry.get(key) == []:
                del entry[key]
        scope_kept = cyclonedx.get("scope_passthrough")
        if isinstance(scope_kept, dict):
            scope = entry.setdefault("scope", {"name": f"{blueprint.name} scope"})
            restore_keys(scope, scope_kept, known, scope["name"], warnings)
