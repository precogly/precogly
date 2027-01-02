"""What two copies of a threat model differ in.

Both work on CycloneDX documents, so a version from last year compares with
today's working copy, however the tables changed since. Objects are matched by
refId.
"""

import base64
import json

from .tmbom.exporter.identity import digest_of, without_identity
from .tmbom.external_references import drop_references
from .tmbom.spec_values import PRECOGLY_DFD_MEDIA_TYPE

# Where each kind of object sits, and what a person calls it.
KINDS = (
    ("threat", "Threats", ("threats", "threats")),
    ("scenario", "Threats", ("threats", "threatScenarios")),
    ("control", "Controls", ("controls",)),
    ("requirement", "Requirements", ("definitions", "requirements")),
    ("standard", "Frameworks", ("definitions", "standards")),
    ("vulnerability", "Vulnerabilities", ("vulnerabilities",)),
    ("use-case", "Use cases", ("definitions", "useCases")),
    ("abuse-case", "Abuse cases", ("threats", "abuseCases")),
    ("objective", "Business objectives", ("definitions", "businessObjectives")),
)
BLUEPRINT_KINDS = (
    ("component", "Components", "assets"),
    ("component", "Components", "dataStores"),
    ("flow", "Data flows", "flows"),
    ("zone", "Zones", "zones"),
    ("boundary", "Boundaries", "boundaries"),
    ("data-asset", "Data assets", "dataSets"),
    ("assumption", "Assumptions", "assumptions"),
    ("actor", "Attackers", "actors"),
    ("diagram", "Diagrams", "visualizations"),
)
# The parts of a blueprint that are objects of their own, or say who signed it.
_BLUEPRINT_PARTS = {key for _, _, key in BLUEPRINT_KINDS}
_SIGNATURE = {"approver", "approvalDate", "ordinalVersion", "frozen"}


def _drawn_notes(visualization: dict) -> list:
    """What a Precogly canvas holds beyond its rows, such as text and tables.

    Moving a box is no change to the design, and the boxes and arrows are
    compared as components and flows.
    """
    content = visualization["attachment"].get("content") or ""
    try:
        canvas = json.loads(base64.b64decode(content))
    except ValueError:
        return [content]
    return [
        {
            "type": item.get("type"),
            "data": item.get("data"),
            "source": item.get("source"),
            "target": item.get("target"),
        }
        for item in [*(canvas.get("nodes") or []), *(canvas.get("edges") or [])]
        if not (item.get("data") or {}).get("ref_id")
    ]


def _design_of(document: dict) -> dict:
    """The document without its identity, its signature, its links to other tools
    and the progress of the work: a control that is implemented now is still the
    same design."""
    design = without_identity(document)
    drop_references(design)
    parties = {
        row.get("refId"): row
        for row in (design.get("definitions") or {}).get("parties") or []
    }
    for control in design.get("controls") or []:
        control.pop("status", None)
    approvers = set()
    for blueprint in design.get("blueprints") or []:
        metadata = blueprint.get("metadata") or {}
        approver = metadata.get("approver")
        if isinstance(approver, dict):
            approvers.add(approver.get("ref"))
        kept = {key: value for key, value in metadata.items() if key not in _SIGNATURE}
        blueprint.pop("metadata", None)
        if kept:
            blueprint["metadata"] = kept
        for visualization in blueprint.get("visualizations") or []:
            attachment = visualization.get("attachment") or {}
            if attachment.get("mediaType") == PRECOGLY_DFD_MEDIA_TYPE:
                visualization["attachment"] = _drawn_notes(visualization)
    _drop_approver_parties(design, parties, approvers)
    # The number a new threat would get, and the version of the item's file.
    design["properties"] = [
        row
        for row in design.get("properties") or []
        if row.get("name") != "precogly:next-threat-number"
    ]
    return design


def _drop_approver_parties(design: dict, parties: dict, approvers: set) -> None:
    """Signing adds the role "reviewer", and the person when they had no other."""
    for ref_id in approvers:
        party = parties.get(ref_id)
        if party is None:
            continue
        party["roles"] = [
            role for role in party["roles"] if role != {"role": "reviewer"}
        ]
        if not party["roles"]:
            definitions = design["definitions"]
            definitions["parties"] = [
                row for row in definitions["parties"] if row is not party
            ]
            if not definitions["parties"]:
                del definitions["parties"]


def content_digest(document: dict) -> str:
    return digest_of(_design_of(document))


def _value_at(document: dict, location: tuple) -> list:
    node = document
    for key in location:
        node = (node or {}).get(key)
    return node or []


def _name_of(kind: str, entry: dict) -> str:
    if kind == "actor":
        return ((entry.get("party") or {}).get("persona") or {}).get("label") or "Actor"
    return (
        entry.get("name")
        or entry.get("id")
        or (entry.get("description") or "")[:80]
        or entry.get("refId", "")
    )


def _objects_of(document: dict) -> dict:
    """Every object by refId: its kind, its name and its content."""
    found: dict[str, dict] = {}

    def add(kind, group, entry):
        ref_id = entry.get("refId")
        if ref_id:
            found[ref_id] = {
                "kind": kind,
                "group": group,
                "name": _name_of(kind, entry),
                "content": entry,
            }

    for kind, group, location in KINDS:
        for entry in _value_at(document, location):
            add(kind, group, entry)
    for blueprint in document.get("blueprints") or []:
        for kind, group, key in BLUEPRINT_KINDS:
            for entry in blueprint.get(key) or []:
                add(kind, group, entry)
        rest = {
            key: value
            for key, value in blueprint.items()
            if key not in _BLUEPRINT_PARTS
        }
        add("blueprint", "Views of the system", rest)
    damages = {
        row["refId"]: row
        for row in _value_at(document, ("risks", "damageScenarios"))
        if row.get("refId")
    }
    _join_scenarios(found, damages)
    return found


def _join_scenarios(found: dict, damages: dict) -> None:
    """A threat, its scenario and its damage are one thing to a person."""
    for ref_id in [key for key, row in found.items() if row["kind"] == "scenario"]:
        scenario = found[ref_id]["content"]
        threat_refs = [ref for ref in scenario.get("threats") or [] if ref in found]
        if not threat_refs:
            found[ref_id]["kind"] = "threat"
            continue
        del found[ref_id]
        content = dict(scenario)
        content.pop("refId", None)
        content.pop("threats", None)
        content.pop("name", None)
        content["damageScenarios"] = [
            {
                "impacts": damages[ref].get("impacts"),
                "affects": damages[ref].get("affects"),
            }
            for ref in scenario.get("damageScenarios") or []
            if ref in damages
        ]
        threat = found[threat_refs[0]]
        threat["content"] = {**threat["content"], "scenario": content}


def _fields_of(content: dict) -> dict:
    """One value per field, with the scenario and Precogly's own properties next
    to the rest."""
    fields = {}
    for key, value in content.items():
        if key == "scenario":
            fields.update(_fields_of(value))
        elif key == "properties":
            for row in value:
                fields.setdefault(row["name"].removeprefix("precogly:"), []).append(
                    row.get("value")
                )
        elif key != "refId":
            fields[key] = value
    return fields


def _changed_fields(before: dict, after: dict) -> list[dict]:
    old, new = _fields_of(before), _fields_of(after)
    return [
        {"field": name, "before": old.get(name), "after": new.get(name)}
        for name in sorted(set(old) | set(new))
        if old.get(name) != new.get(name)
    ]


def _names_in(value, names: dict):
    """The same value with the name of an object in place of its refId."""
    if isinstance(value, str):
        return names.get(value, value)
    if isinstance(value, list):
        return [_names_in(item, names) for item in value]
    if isinstance(value, dict):
        return {key: _names_in(item, names) for key, item in value.items()}
    return value


def compare_documents(before: dict | None, after: dict) -> list[dict]:
    """What was added, removed and changed, grouped by kind of object."""
    old = _objects_of(_design_of(before)) if before else {}
    new = _objects_of(_design_of(after))
    names = {ref_id: row["name"] for ref_id, row in {**old, **new}.items()}
    groups: dict[str, dict] = {}
    for ref_id, row in {**old, **new}.items():
        line = {"ref_id": ref_id, "kind": row["kind"], "name": row["name"]}
        if ref_id not in old:
            change = "added"
        elif ref_id not in new:
            change = "removed"
        else:
            fields = _changed_fields(old[ref_id]["content"], new[ref_id]["content"])
            if not fields:
                continue
            change = "changed"
            line["fields"] = [
                {
                    "field": field["field"],
                    "before": _names_in(field["before"], names),
                    "after": _names_in(field["after"], names),
                }
                for field in fields
            ]
        group = groups.setdefault(
            row["group"],
            {"group": row["group"], "added": [], "removed": [], "changed": []},
        )
        group[change].append(line)
    order = list(dict.fromkeys(group for _, group, _ in KINDS + BLUEPRINT_KINDS))
    return sorted(
        groups.values(),
        key=lambda group: (
            order.index(group["group"]) if group["group"] in order else len(order)
        ),
    )
