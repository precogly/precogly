"""The threat model report, read from a CycloneDX document.

A version's report shows only what was frozen in it. The working copy's report
is read the same way, so both look alike and an old version stays readable
however the tables change. Two parts are live, labelled with the date the report
was made: the status of the controls, and the list of reference images, which no
document holds.
"""

import base64
import json

from django.utils import timezone

from apps.controls.models import Control
from apps.controls.services import available_controls
from apps.controls.status import control_states
from apps.threats.models import ACTIVE_TRIAGE_STATUSES
from apps.threats.severity import impact_score, likelihood_score, severity_of

from .tmbom.external_references import read_references
from .tmbom.properties import PropertyOwner, json_items, read_properties
from .tmbom.spec_values import PRECOGLY_DFD_MEDIA_TYPE, type_name

NOT_COUNTED = ("recommended", "rejected", "decommissioned")


class DocumentReader:
    """Names behind refIds, and the pieces that several sections need."""

    def __init__(self, document: dict):
        self.document = document
        self.definitions = document.get("definitions") or {}
        self.blueprints = document.get("blueprints") or []
        self.names: dict[str, str] = {}
        self.parties: dict[str, str] = {}
        for party in self.definitions.get("parties") or []:
            self.parties[party["refId"]] = self._party_name(party)
        for section in (
            self.definitions.get("components"),
            self.definitions.get("useCases"),
            self.definitions.get("businessObjectives"),
            (document.get("threats") or {}).get("abuseCases"),
            document.get("controls"),
        ):
            self._remember(section)
        for blueprint in self.blueprints:
            for key in (
                "assets",
                "dataStores",
                "dataSets",
                "zones",
                "boundaries",
                "flows",
            ):
                self._remember(blueprint.get(key))

    def _remember(self, entries) -> None:
        for entry in entries or []:
            if entry.get("refId"):
                self.names[entry["refId"]] = entry.get("name") or "Unnamed"

    @staticmethod
    def _party_name(party) -> str:
        person = party.get("person") or {}
        return (
            person.get("name")
            or (party.get("organization") or {}).get("name")
            or (party.get("persona") or {}).get("label")
            or next((row["address"] for row in person.get("email") or []), "")
        )

    def names_of(self, refs) -> list[str]:
        return [self.names[ref] for ref in refs or [] if ref in self.names]

    def party(self, value) -> str:
        ref = value.get("ref") if isinstance(value, dict) else value
        return self.parties.get(ref, "")


# ---------------------------------------------------------------------------
# Architecture
# ---------------------------------------------------------------------------


def _component(entry, reader, kind) -> dict:
    owner = PropertyOwner.DATA_STORE if kind == "data-store" else PropertyOwner.ASSET
    values = read_properties(entry.get("properties"), owner)
    return {
        "ref_id": entry["refId"],
        "name": entry.get("name") or "",
        "description": entry.get("description") or "",
        "kind": "data-store" if kind == "data-store" else type_name(entry.get("type")),
        "category": values.get("precogly:category")
        or ("datastore" if kind == "data-store" else "process"),
        "component_type": values.get("precogly:component-type", ""),
        "vendor": entry.get("vendor") or values.get("precogly:provider", ""),
        "zone": reader.names.get(entry.get("zone"), ""),
        "stores": reader.names_of(entry.get("dataSets")),
    }


def _protections(requirements) -> list[str]:
    return [type_name(value) for value in requirements or []]


def _boundary(entry, reader) -> dict:
    crossing = entry.get("crossingRequirements") or {}
    return {
        "ref_id": entry["refId"],
        "name": entry.get("name") or "",
        "description": entry.get("description") or "",
        "type": type_name(entry.get("type")),
        "zones": reader.names_of(entry.get("zones")),
        "authentication": _protections(crossing.get("authentication")),
        "authorization": _protections(crossing.get("authorization")),
        "data_validation": bool(crossing.get("dataValidation")),
        "logging": bool(crossing.get("logging")),
        "monitoring": bool(crossing.get("monitoring")),
        "rate_limit": crossing.get("rateLimit") or "",
    }


def _flow(entry, reader) -> dict:
    values = read_properties(entry.get("properties"), PropertyOwner.FLOW)
    data = [
        reader.names.get(row.get("dataSet"), "")
        for row in json_items(values, "precogly:flow-data")
        if isinstance(row, dict)
    ]
    return {
        "ref_id": entry["refId"],
        "name": entry.get("name") or "",
        "type": type_name(entry.get("type")),
        "source": reader.names.get(entry.get("source"), ""),
        "destination": reader.names.get(entry.get("destination"), ""),
        "bidirectional": bool(entry.get("bidirectional")),
        "protocols": entry.get("protocols") or [],
        "port": values.get("precogly:port"),
        "encrypted": entry.get("encrypted"),
        "authentication": _protections(entry.get("authentication")),
        "authorization": _protections(entry.get("authorization")),
        "has_sensitive_data": bool(values.get("precogly:has-sensitive-data")),
        "data": [name for name in data if name],
    }


def _data_asset(entry, reader) -> dict:
    values = read_properties(entry.get("properties"), PropertyOwner.DATA_SET)
    profile = next(iter(entry.get("dataProfiles") or []), {})
    return {
        "ref_id": entry["refId"],
        "name": entry.get("name") or "",
        "description": entry.get("description") or "",
        "classification": type_name(profile.get("classification")),
        "regulations": [type_name(row) for row in profile.get("regulations") or []],
        "confidentiality": values.get("precogly:confidentiality", ""),
        "integrity": values.get("precogly:integrity", ""),
        "availability": values.get("precogly:availability", ""),
        "stored_in": [
            {
                "component": reader.names.get(row.get("dataStore"), ""),
                "encrypted": row.get("encrypted"),
            }
            for row in entry.get("placements") or []
        ],
    }


def _diagram(entry) -> dict:
    values = read_properties(entry.get("properties"), PropertyOwner.VISUALIZATION)
    attachment = entry.get("attachment") or {}
    canvas = None
    if attachment.get("mediaType") == PRECOGLY_DFD_MEDIA_TYPE:
        try:
            canvas = json.loads(base64.b64decode(attachment.get("content") or ""))
        except ValueError:
            canvas = None
    return {
        "ref_id": entry.get("refId", ""),
        "name": entry.get("name") or "",
        "type": values.get("precogly:diagram-type", ""),
        "is_primary": bool(values.get("precogly:primary")),
        "canvas_data": canvas,
    }


def _assumption(entry, reader) -> dict:
    return {
        "description": entry.get("description") or "",
        "validity": entry.get("validity") or "unknown",
        "topic": type_name(entry.get("topic")),
        "impact": entry.get("impact") or "",
        "owner": reader.party(entry.get("owner")),
        "components": reader.names_of(entry.get("relatedAssets")),
    }


def _related_models(blueprint) -> list[dict]:
    found = []
    for asset in blueprint.get("assets") or []:
        values = read_properties(asset.get("properties"), PropertyOwner.ASSET)
        relation = values.get("precogly:relationship")
        if relation:
            found.append({"name": asset.get("name") or "", "relation_type": relation})
    return found


def _blueprint(blueprint, reader) -> dict:
    scope = blueprint.get("scope") or {}
    out_of_scope = read_properties(scope.get("properties"), PropertyOwner.SCOPE)
    return {
        "ref_id": blueprint.get("refId", ""),
        "name": blueprint.get("name") or "",
        "description": blueprint.get("description") or "",
        "model_types": [type_name(row) for row in blueprint.get("modelTypes") or []],
        "scope": scope.get("description") or "",
        "out_of_scope": [
            {"name": row.get("name", ""), "reason": row.get("reason", "")}
            for row in json_items(out_of_scope, "precogly:out-of-scope")
            if isinstance(row, dict)
        ],
        "diagrams": [_diagram(row) for row in blueprint.get("visualizations") or []],
        "zones": [
            {
                "ref_id": zone["refId"],
                "name": zone.get("name") or "",
                "description": zone.get("description") or "",
                "type": type_name(zone.get("type")),
                "trust_level": read_properties(
                    zone.get("properties"), PropertyOwner.ZONE
                ).get("precogly:trust-level"),
            }
            for zone in blueprint.get("zones") or []
        ],
        "boundaries": [
            _boundary(row, reader) for row in blueprint.get("boundaries") or []
        ],
        "components": [
            _component(row, reader, "asset")
            for row in blueprint.get("assets") or []
            if "precogly:relationship"
            not in read_properties(row.get("properties"), PropertyOwner.ASSET)
        ]
        + [
            _component(row, reader, "data-store")
            for row in blueprint.get("dataStores") or []
        ],
        "flows": [_flow(row, reader) for row in blueprint.get("flows") or []],
        "data_assets": [
            _data_asset(row, reader) for row in blueprint.get("dataSets") or []
        ],
        "assumptions": [
            _assumption(row, reader) for row in blueprint.get("assumptions") or []
        ],
        "related_models": _related_models(blueprint),
    }


# ---------------------------------------------------------------------------
# Controls and threats
# ---------------------------------------------------------------------------


def _live_controls(threat_model, ref_ids) -> dict[str, dict]:
    """How the controls stand today, by refId."""
    controls = list(
        Control.objects.filter(ref_id__in=ref_ids).select_related("portfolio_item")
    )
    states = control_states([control.pk for control in controls])
    available = set(
        available_controls(threat_model.portfolio_item_id)
        .filter(pk__in=[control.pk for control in controls])
        .values_list("pk", flat=True)
    )
    return {
        control.ref_id: {
            "id": control.pk,
            "display_number": control.display_number,
            "item_name": control.portfolio_item.name,
            "status": control.status,
            "verification": states[control.pk].verification,
            "evidence_from": states[control.pk].passed_at,
            "counts": control.pk in available and control.status not in NOT_COUNTED,
        }
        for control in controls
    }


def _references(entry) -> list[dict]:
    """The records in other tools, as a line of text and a link when it has one."""
    return [
        {
            "relation": row.get("relation", ""),
            "label": " ".join(filter(None, (row.get("source"), row.get("external_id"))))
            or row.get("url", ""),
            "url": row.get("url", ""),
        }
        for row in read_references(entry, PropertyOwner.CONTROL)
    ]


def _controls(document, reader, live) -> list[dict]:
    threats_of: dict[str, list[str]] = {}
    for threat in (document.get("threats") or {}).get("threats") or []:
        for ref in threat.get("mitigations") or []:
            threats_of.setdefault(ref, []).append(threat["refId"])
    return [
        {
            "ref_id": entry["refId"],
            "name": entry.get("name") or "",
            "description": entry.get("description") or "",
            "category": type_name(entry.get("category")),
            "status": entry.get("status") or "",
            "owner": reader.party(entry.get("owner")),
            "implemented_by": [
                reader.names.get(ref) or reader.parties.get(ref, "")
                for ref in entry.get("implementedBy") or []
            ],
            "applies_to": reader.names_of(entry.get("appliesTo")),
            "threats": threats_of.get(entry["refId"], []),
            "external_references": _references(entry),
            # None: it was deleted since.
            "now": live.get(entry["refId"]),
        }
        for entry in document.get("controls") or []
    ]


def _threat_status(triage, control_refs, live) -> str | None:
    """The rule of the ``status_threat`` view, on the frozen links."""
    if triage not in ACTIVE_TRIAGE_STATUSES:
        return None
    counted = [live[ref] for ref in control_refs if ref in live and live[ref]["counts"]]
    if any(row["verification"] == "failing" for row in counted) or not any(
        row["status"] != "proposed" for row in counted
    ):
        return "exposed"
    if all(row["verification"] == "verified" for row in counted):
        return "mitigated"
    return "being-addressed"


def _taxonomies(threat, values) -> list[dict]:
    found = [
        {"taxonomy": type_name(row.get("taxonomy")), "id": row.get("category", "")}
        for row in threat.get("categories") or []
    ]
    found += [
        {"taxonomy": "CWE", "id": identifier.get("value", "")}
        for weakness in threat.get("weaknesses") or []
        for identifier in weakness.get("identifiers") or []
    ]
    found += [
        {
            "taxonomy": str(row.get("taxonomy_slug", "")).upper(),
            "id": row.get("external_id", ""),
            "title": row.get("title", ""),
        }
        for row in json_items(values, "precogly:taxonomy")
        if isinstance(row, dict)
    ]
    return found


def _actors(blueprints) -> dict[str, str]:
    return {
        actor["refId"]: ((actor.get("party") or {}).get("persona") or {}).get(
            "label", ""
        )
        for blueprint in blueprints
        for actor in blueprint.get("actors") or []
        if actor.get("refId")
    }


def _threats(document, reader, live) -> list[dict]:
    section = document.get("threats") or {}
    scenarios = {
        ref: scenario
        for scenario in section.get("threatScenarios") or []
        for ref in scenario.get("threats") or []
    }
    damages = {
        row["refId"]: row
        for row in (document.get("risks") or {}).get("damageScenarios") or []
        if row.get("refId")
    }
    vulnerabilities = {
        row["refId"]: row
        for row in document.get("vulnerabilities") or []
        if "refId" in row
    }
    item_refs = {row["refId"] for row in reader.definitions.get("components") or []}
    actors = _actors(reader.blueprints)
    found = []
    for threat in section.get("threats") or []:
        scenario = scenarios.get(threat["refId"], {})
        values = read_properties(threat.get("properties"), PropertyOwner.THREAT)
        details = read_properties(scenario.get("properties"), PropertyOwner.SCENARIO)
        likelihood = (scenario.get("likelihood") or {}).get("level", "")
        damage = [
            damages[ref]
            for ref in scenario.get("damageScenarios") or []
            if ref in damages
        ]
        impact = next(
            (
                row["level"]
                for each in damage
                for row in each.get("impacts") or []
                if row.get("level")
            ),
            "",
        )
        triage = details.get("precogly:triage-status", "open")
        number = details.get("precogly:number")
        affects = scenario.get("affects") or []
        found.append(
            {
                "ref_id": threat["refId"],
                "number": number,
                "display_number": f"T{number}" if number else "",
                "name": threat.get("name") or "",
                "description": threat.get("description") or "",
                "whole_system": any(ref in item_refs for ref in affects),
                "targets": reader.names_of(
                    ref for ref in affects if ref not in item_refs
                ),
                "severity": severity_of(
                    likelihood_score(likelihood), impact_score(impact)
                )
                or values.get("precogly:severity", ""),
                "likelihood": likelihood,
                "impact": impact,
                "impact_description": details.get("precogly:impact-description", ""),
                "data_at_stake": [
                    name
                    for each in damage
                    for name in reader.names_of(each.get("affects"))
                ],
                "actor": actors.get(scenario.get("actor"), ""),
                "intent": scenario.get("intent") or "",
                "access_level": type_name(scenario.get("accessLevel")),
                "triage_status": triage,
                "decision_rationale": details.get("precogly:decision-rationale", ""),
                "status": _threat_status(triage, threat.get("mitigations") or [], live),
                "taxonomies": _taxonomies(threat, values),
                "business_objectives": reader.names_of(
                    threat.get("relatedBusinessObjectives")
                ),
                "vulnerabilities": [
                    {
                        "id": row.get("id", ""),
                        "description": row.get("description", ""),
                        "url": next(
                            (
                                each.get("url", "")
                                for each in row.get("advisories") or []
                            ),
                            "",
                        ),
                    }
                    for row in (
                        vulnerabilities[ref]
                        for ref in threat.get("relatedVulnerabilities") or []
                        if ref in vulnerabilities
                    )
                ],
                "controls": threat.get("mitigations") or [],
            }
        )
    return sorted(found, key=lambda row: row["number"] or 0)


def _steps(entry) -> list[str]:
    return [step.get("description", "") for step in entry.get("mainFlow") or []]


def build_report(document: dict, threat_model, version=None) -> dict:
    """``version`` is None for the working copy."""
    from .serializers import ThreatModelVersionSerializer

    reader = DocumentReader(document)
    live = _live_controls(
        threat_model, [row["refId"] for row in document.get("controls") or []]
    )
    values = read_properties(document.get("properties"), PropertyOwner.DOCUMENT)
    section = document.get("threats") or {}
    return {
        "generated_at": timezone.now(),
        "version": ThreatModelVersionSerializer(version).data if version else None,
        "name": values.get("precogly:threat-model-name") or threat_model.name,
        "description": values.get("precogly:threat-model-description", ""),
        "portfolio_item": {
            "id": threat_model.portfolio_item_id,
            "name": next(
                (
                    row.get("name", "")
                    for row in reader.definitions.get("components") or []
                ),
                threat_model.portfolio_item.name,
            ),
        },
        "methodologies": [type_name(row) for row in section.get("methodologies") or []],
        "blueprints": [_blueprint(row, reader) for row in reader.blueprints],
        "threats": _threats(document, reader, live),
        "controls": _controls(document, reader, live),
        "requirements": [
            {
                "name": row.get("name") or "",
                "description": row.get("description") or "",
                "priority": row.get("priority") or "",
                "acceptance_criteria": [
                    each.get("description", "")
                    for each in row.get("acceptanceCriteria") or []
                ],
            }
            for row in reader.definitions.get("requirements") or []
        ],
        "business_objectives": [
            {
                "name": row.get("name") or "",
                "description": row.get("description") or "",
                "criticality": row.get("criticality") or "",
                "owner": reader.party(row.get("owner")),
            }
            for row in reader.definitions.get("businessObjectives") or []
        ],
        "reference_images": [
            {"filename": image.filename, "description": image.description}
            for image in threat_model.reference_images.all()
        ],
        "use_cases": [
            {
                "name": row.get("name") or "",
                "description": row.get("description") or "",
                "steps": _steps(row),
            }
            for row in reader.definitions.get("useCases") or []
        ],
        "abuse_cases": [
            {
                "name": row.get("name") or "",
                "description": row.get("description") or "",
                "steps": _steps(row),
                "targets": reader.names_of(row.get("targets")),
            }
            for row in section.get("abuseCases") or []
        ],
    }
