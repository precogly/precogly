"""What Precogly has no field for is kept whole and written back (section 9.7).

Three places hold it, under ``format_metadata["cyclonedx"]``:

- the threat model: unknown top-level sections and the unknown keys of the
  ``threats`` and ``definitions`` sections (attack trees, attack patterns,
  threat profiles, patents, ...);
- a blueprint: its unknown keys (behaviors, interfaces, ...);
- any known object: its unknown fields and its foreign (non ``precogly:``)
  properties.

Only content that is valid CycloneDX is kept, because Precogly never writes a
file that isn't. On export the kept content is merged back under the object it
came from; a key Precogly writes wins. A kept reference that points at nothing
any more is removed from its list, or its optional field dropped, with a warning
that names the object.
"""

import copy

from .external_references import without_own_references
from .properties import PROPERTY_PREFIX
from .validation import holds_refs, is_valid_property, required_ref_keys

DOCUMENT_KNOWN = {
    "$schema",
    "specFormat",
    "specVersion",
    "serialNumber",
    "version",
    "metadata",
    "blueprints",
    "threats",
    "controls",
    "risks",
    "vulnerabilities",
    "definitions",
    "properties",
}
THREATS_SECTION_KNOWN = {
    "threats",
    "threatScenarios",
    "trustBoundaries",
    "methodologies",
    "abuseCases",
}
DEFINITIONS_KNOWN = {
    "standards",
    "useCases",
    "businessObjectives",
    "requirements",
    "parties",
    "components",
}
METADATA_KNOWN = {"timestamp", "tools", "authors", "lifecycles"}

# The schema definition of each kind of object that can keep content.
DEFINITIONS = {
    "document": ("", ""),
    "threats": ("threat", "threats"),
    "definitions": ("definition", "definitions"),
    "metadata": ("metadata", "metadata"),
    "blueprint": ("blueprint", "blueprint"),
    "asset": ("blueprint", "asset"),
    "data-store": ("blueprint", "dataStore"),
    "data-set": ("blueprint", "dataSet"),
    "zone": ("blueprint", "zone"),
    "boundary": ("blueprint", "boundary"),
    "flow": ("blueprint", "flow"),
    "assumption": ("blueprint", "assumption"),
    "visualization": ("blueprint", "visualization"),
    "scope": ("blueprint", "scope"),
    "threat": ("threat", "threat"),
    "scenario": ("threat", "threatScenario"),
    "control": ("control", "control"),
    "requirement": ("requirement", "requirement"),
    "objective": ("business-objective", "businessObjective"),
    "usecase": ("usecase", "useCase"),
}

OBJECT_KNOWN = {
    "blueprint": {
        "refId",
        "name",
        "description",
        "metadata",
        "modelTypes",
        "scope",
        "assets",
        "dataStores",
        "dataSets",
        "zones",
        "boundaries",
        "flows",
        "relationships",
        "actors",
        "assumptions",
        "visualizations",
        "useCases",
        "requirements",
        "properties",
    },
    "asset": {
        "refId",
        "name",
        "description",
        "type",
        "zone",
        "useCases",
        "properties",
    },
    "data-store": {
        "refId",
        "name",
        "description",
        "type",
        "vendor",
        "zone",
        "dataSets",
        "properties",
    },
    "data-set": {
        "refId",
        "name",
        "description",
        "dataProfiles",
        "placements",
        "properties",
    },
    "zone": {"refId", "name", "description", "type", "parent", "properties"},
    "boundary": {
        "refId",
        "name",
        "type",
        "zones",
        "crossingRequirements",
        "sessionManagement",
        "properties",
    },
    "flow": {
        "refId",
        "name",
        "description",
        "type",
        "source",
        "destination",
        "encrypted",
        "protocols",
        "authentication",
        "authorization",
        "dataProfiles",
        "properties",
    },
    "assumption": {
        "refId",
        "description",
        "topic",
        "relatedAssets",
        "validity",
        "impact",
        "owner",
        "validationMethod",
        "validationDate",
    },
    "visualization": {"refId", "name", "type", "attachment", "properties"},
    "scope": {"name", "description", "excludedComponents", "properties"},
    "threat": {
        "refId",
        "name",
        "description",
        "origin",
        "categories",
        "weaknesses",
        "affects",
        "mitigations",
        "relatedBusinessObjectives",
        "relatedVulnerabilities",
        "abuseCases",
        "properties",
    },
    "scenario": {
        "refId",
        "name",
        "description",
        "threats",
        "actor",
        "intent",
        "accessLevel",
        "affects",
        "likelihood",
        "damageScenarios",
        "relatedVulnerabilities",
        "properties",
    },
    "control": {
        "refId",
        "name",
        "description",
        "category",
        "status",
        "appliesTo",
        "implementedBy",
        "satisfies",
        "effectiveness",
        "owner",
        "properties",
    },
    "requirement": {
        "refId",
        "name",
        "description",
        "type",
        "priority",
        "acceptanceCriteria",
        "rationale",
        "properties",
    },
    "objective": {
        "refId",
        "name",
        "description",
        "criticality",
        "owner",
        "properties",
    },
    "usecase": {
        "refId",
        "name",
        "description",
        "preconditions",
        "postconditions",
        "successCriteria",
        "mainFlow",
        "alternativeFlows",
        "exceptions",
        "notes",
        "businessObjectives",
        "properties",
    },
}


def _cyclonedx(row) -> dict:
    metadata = dict(getattr(row, "format_metadata", None) or {})
    cyclonedx = dict(metadata.get("cyclonedx") or {})
    metadata["cyclonedx"] = cyclonedx
    row.format_metadata = metadata
    return cyclonedx


def _unknown(data: dict, known: set, kind: str, warnings: list, label: str) -> dict:
    """The keys Precogly has no field for, as far as CycloneDX allows them."""
    kept = {}
    for key, value in data.items():
        if key in known:
            continue
        if is_valid_property(*DEFINITIONS[kind], key, value):
            kept[key] = copy.deepcopy(value)
        else:
            warnings.append(f"{label}: '{key}' is not valid here and was left out.")
    return kept


def _foreign_properties(data: dict) -> list[dict]:
    """The properties of other tools."""
    found = []
    properties = data.get("properties")
    for item in properties if isinstance(properties, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            continue
        if item["name"].startswith(PROPERTY_PREFIX) or set(item) - {"name", "value"}:
            continue
        if isinstance(item.get("value", ""), str):
            found.append(dict(item))
    return found


def keep_unknown(row, data: dict, kind: str, warnings: list) -> bool:
    """Store ``data``'s unknown keys and foreign properties on ``row``.

    Returns True when something was kept; the caller saves the row.
    """
    label = f"{kind.replace('-', ' ').capitalize()} '{data.get('name') or data.get('refId')}'"
    data = without_own_references(data)
    unknown = _unknown(data, OBJECT_KNOWN[kind], kind, warnings, label)
    foreign = _foreign_properties(data)
    if not unknown and not foreign:
        return False
    cyclonedx = _cyclonedx(row)
    if unknown:
        cyclonedx["passthrough"] = unknown
    if foreign:
        cyclonedx["foreign_properties"] = foreign
    return True


def keep_document_level(threat_model, document: dict, warnings: list) -> None:
    """Unknown top-level sections and the unknown keys of the known sections."""
    kept = {}
    top = _unknown(document, DOCUMENT_KNOWN, "document", warnings, "Document")
    if top:
        kept["document"] = top
    for section, known in (
        ("threats", THREATS_SECTION_KNOWN),
        ("definitions", DEFINITIONS_KNOWN),
        ("metadata", METADATA_KNOWN),
    ):
        value = document.get(section)
        if isinstance(value, dict):
            unknown = _unknown(value, known, section, warnings, f"Section {section}")
            if unknown:
                kept[section] = unknown
    cyclonedx = _cyclonedx(threat_model)
    if kept:
        cyclonedx["passthrough"] = kept
    foreign = _foreign_properties(document)
    if foreign:
        cyclonedx["foreign_properties"] = foreign


def collect_refs(node, found=None) -> set:
    """Every ``refId`` value in the document."""
    if found is None:
        found = set()
    if isinstance(node, dict):
        value = node.get("refId")
        if isinstance(value, str):
            found.add(value)
        for item in node.values():
            collect_refs(item, found)
    elif isinstance(node, list):
        for item in node:
            collect_refs(item, found)
    return found


# Returned by ``_repair`` for an entry that lost a required ref: the caller
# leaves the entry out.
_LEFT_OUT = object()


def _describe(entry: dict, key: str) -> str:
    """How a warning names an entry: its key, then its name or refId."""
    name = entry.get("name") or entry.get("refId")
    return f"{key} '{name}'" if name else f"an entry in {key}"


def _is_stale(value: str, known: set) -> bool:
    return value not in known and not value.startswith("urn:cdx:")


def _repair(
    value, known: set, label: str, warnings: list, key: str = "", is_ref: bool = False
):
    """Remove refs that point at nothing from kept content.

    Only values under ref keys (``validation.holds_refs``) count as refs. A stale
    entry in a ref list goes; a stale optional ref field goes. An entry that
    loses a ref the schema requires somewhere (``required_ref_keys``) is left
    out whole, since it would not validate without it. Warnings name the
    entry, not only the section.
    """
    if isinstance(value, list):
        result = []
        for item in value:
            if isinstance(item, str):
                if is_ref and _is_stale(item, known):
                    warnings.append(
                        f"{label}: removed '{item}' from {key}; it no longer resolves."
                    )
                    continue
                result.append(item)
                continue
            repaired = _repair(item, known, label, warnings, key)
            if repaired is not _LEFT_OUT:
                result.append(repaired)
        return result
    if isinstance(value, dict):
        where = f"{label}, {_describe(value, key)}" if key else label
        result = {}
        lost_required = []
        for inner_key, item in value.items():
            inner_is_ref = holds_refs(value, inner_key)
            if inner_is_ref and isinstance(item, str) and _is_stale(item, known):
                warnings.append(
                    f"{where}: dropped {inner_key} '{item}'; it no longer resolves."
                )
                if inner_key in required_ref_keys():
                    lost_required.append(inner_key)
                continue
            repaired = _repair(item, known, where, warnings, inner_key, inner_is_ref)
            if repaired is _LEFT_OUT:
                continue
            if _emptied(item, repaired):
                if inner_key in required_ref_keys():
                    lost_required.append(inner_key)
                continue
            result[inner_key] = repaired
        if lost_required:
            warnings.append(
                f"{where}: left out of the file; its {', '.join(lost_required)} "
                "no longer resolves."
            )
            return _LEFT_OUT
        return result
    return value


def _emptied(original, repaired) -> bool:
    """True when a repair removed every entry of a list: the key goes with it."""
    return isinstance(original, list) and bool(original) and repaired == []


def _kept(original, repaired) -> bool:
    """True when a repaired top-level value still belongs in the export."""
    return repaired is not _LEFT_OUT and not _emptied(original, repaired)


# Kept lists merged entry by entry with what the export wrote, instead of
# being skipped when the export wrote the key: a blueprint's ``useCases``
# (by ``ref``; the link lists of an entry for the same use case are joined)
# the threats section's ``abuseCases`` (by ``refId``; ours wins), and the
# ``externalReferences`` of other tools (by ``url``; ours wins).
# An entry the export already wrote does not hide kept ones it did not.
MERGED_BY_ENTRY = {
    "useCases": "ref",
    "abuseCases": "refId",
    "externalReferences": "url",
}
_JOINED_LISTS = ("assets", "flows", "requirements")


def _merge_entries(key: str, written: list, kept: list) -> None:
    id_key = MERGED_BY_ENTRY[key]
    by_id = {
        item.get(id_key): item
        for item in written
        if isinstance(item, dict) and item.get(id_key)
    }
    for item in kept:
        if isinstance(item, str):
            # An asset's ``useCases`` is a plain list of refs.
            if item not in written:
                written.append(item)
            continue
        if not isinstance(item, dict):
            continue
        existing = by_id.get(item.get(id_key))
        if existing is None:
            written.append(item)
            continue
        if key != "useCases":
            continue
        for list_key in _JOINED_LISTS:
            for ref in item.get(list_key) or []:
                values = existing.setdefault(list_key, [])
                if ref not in values:
                    values.append(ref)


def _restore_key(target: dict, key: str, value, known, label, warnings) -> None:
    written = target.get(key)
    if written is not None and not (
        key in MERGED_BY_ENTRY and isinstance(written, list) and isinstance(value, list)
    ):
        return
    repaired = _repair(
        copy.deepcopy(value), known, label, warnings, key, holds_refs({}, key)
    )
    if not _kept(value, repaired):
        return
    if written is None:
        target[key] = repaired
    else:
        _merge_entries(key, written, repaired)


def restore_keys(entry: dict, kept: dict, known: set, label, warnings) -> None:
    for key, value in kept.items():
        _restore_key(entry, key, value, known, label, warnings)


def restore(entry: dict, row, *, known: set, warnings: list, label: str) -> None:
    """Merge a row's kept keys and foreign properties into its exported entry."""
    cyclonedx = (getattr(row, "format_metadata", None) or {}).get("cyclonedx") or {}
    kept = cyclonedx.get("passthrough")
    if isinstance(kept, dict):
        restore_keys(entry, kept, known, label, warnings)
    restore_foreign_properties(entry, cyclonedx.get("foreign_properties"))


def restore_foreign_properties(entry: dict, foreign) -> None:
    if not isinstance(foreign, list) or not foreign:
        return
    properties = list(entry.get("properties") or [])
    properties.extend(
        copy.deepcopy(item)
        for item in foreign
        if isinstance(item, dict) and item not in properties
    )
    entry["properties"] = properties


def restore_document_level(
    document: dict, threat_model, *, known: set, warnings: list
) -> None:
    cyclonedx = (threat_model.format_metadata or {}).get("cyclonedx") or {}
    kept = cyclonedx.get("passthrough")
    if isinstance(kept, dict):
        for key, value in kept.get("document", {}).items():
            if key in document:
                continue
            repaired = _repair(copy.deepcopy(value), known, "document", warnings, key)
            if _kept(value, repaired):
                document[key] = repaired
        for section in ("threats", "definitions", "metadata"):
            extra = kept.get(section)
            if not isinstance(extra, dict):
                continue
            target = document.setdefault(section, {})
            for key, value in extra.items():
                _restore_key(target, key, value, known, f"{section} section", warnings)
    restore_foreign_properties(document, cyclonedx.get("foreign_properties"))
