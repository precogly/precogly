"""Rules of the file format itself: the pinned schema, refs, warnings that say
how to fix a file, and what an import does with a doubtful one."""

import json

import pytest
from rest_framework.test import APIClient

from apps.controls.tests.test_control_rules import Setup
from apps.threat_models.tmbom import export_threat_model, import_document, spec_values
from apps.threat_models.tmbom.import_hints import (
    STANDARD_REQUIREMENTS,
    custom_properties_warning,
    schema_hint,
)
from apps.threat_models.tmbom.passthrough import _kept, _repair
from apps.threat_models.tmbom.properties import PROPERTY_PREFIX, REGISTRY
from apps.threat_models.tmbom.schema import SCHEMA_ID, load_schema
from apps.threat_models.tmbom.spec_values import REF_KEYS
from apps.threat_models.tmbom.validation import (
    SchemaError,
    check_ref_integrity,
    ref_keys_in_schema,
    validate_document,
)
from apps.threats.tests.test_threat_api import ThreatSetup

from .tmbom_example import Example

MINIMAL = {"specFormat": "CycloneDX", "specVersion": "2.0"}

BLUEPRINT = "/$defs/cyclonedx-blueprint-2.0/$defs"
EXACT = {
    "ASSET_TYPES": f"{BLUEPRINT}/asset/properties/type/oneOf/0",
    "BOUNDARY_TYPES": f"{BLUEPRINT}/boundary/properties/type/oneOf/0",
    "DATA_STORE_TYPES": f"{BLUEPRINT}/dataStore/properties/type/oneOf/0",
    "FLOW_TYPES": f"{BLUEPRINT}/flow/properties/type/oneOf/0",
    "MODEL_TYPES": f"{BLUEPRINT}/modelType/oneOf/0",
    "VISUALIZATION_TYPES": (f"{BLUEPRINT}/visualizationType/oneOf/0/properties/type"),
    "ZONE_TYPES": f"{BLUEPRINT}/zone/properties/type/oneOf/0",
    "CONTROL_CATEGORIES": (
        "/$defs/cyclonedx-control-2.0/$defs/control/properties/category/oneOf/0"
    ),
    "IMPLEMENTATION_STATUSES": (
        "/$defs/cyclonedx-control-2.0/$defs/implementationStatus/oneOf/0"
    ),
    "DATA_CLASSIFICATIONS": (
        "/$defs/cyclonedx-data-2.0/$defs/dataClassification/oneOf/0"
    ),
    "METADATA_COMPONENT_TYPES": (
        "/$defs/cyclonedx-component-2.0/$defs/component/properties/type"
    ),
    "PERSONA_ARCHETYPES": (
        "/$defs/cyclonedx-party-2.0/$defs/persona/properties/archetype/oneOf/0"
    ),
    "SCENARIO_ACCESS_LEVELS": (
        "/$defs/cyclonedx-threat-2.0/$defs/threatScenario/properties/accessLevel"
    ),
    "SCENARIO_INTENTS": (
        "/$defs/cyclonedx-threat-2.0/$defs/threatScenario/properties/intent"
    ),
    "THREAT_ORIGINS": (
        "/$defs/cyclonedx-threat-2.0/$defs/threat/properties/origin/oneOf/0"
    ),
    "THREAT_TAXONOMIES": (
        "/$defs/cyclonedx-threat-2.0/$defs/threat/properties/categories"
        "/items/properties/taxonomy"
    ),
    "TRUST_LEVELS": (
        "/$defs/cyclonedx-threat-2.0/$defs/trustBoundary/properties/trustLevel"
    ),
}
# Lists that are a chosen part of a larger enum, on purpose.
SUBSET = {
    "ATTACKER_ARCHETYPES": EXACT["PERSONA_ARCHETYPES"],
}


def test_the_pinned_schema_reports_errors_by_path_and_checks_formats():
    assert load_schema()["$id"] == SCHEMA_ID
    assert validate_document(MINIMAL) == []
    errors = validate_document({**MINIMAL, "blueprints": [{"refId": "bp"}]})
    assert errors[0].path.startswith("blueprints/0")
    author = {"name": "Dana", "email": "not an address"}
    errors = validate_document({**MINIMAL, "metadata": {"authors": [author]}})
    assert [error.path for error in errors] == ["metadata/authors/0/email"]


def test_duplicate_and_dangling_refs_are_found_and_urls_are_not_refs():
    findings = check_ref_integrity(
        {
            **MINIMAL,
            "controls": [{"refId": "c", "name": "A"}, {"refId": "c", "name": "B"}],
            "threats": {"abuseCases": [{"refId": "a", "abuser": "actor-gone"}]},
            "externalReferences": [{"type": "website", "url": "https://x.test"}],
        }
    )
    assert sorted(finding.path for finding in findings) == [
        "controls/1/refId",
        "threats/abuseCases/0/abuser",
    ]
    assert set(REF_KEYS) == set(ref_keys_in_schema())


def test_the_value_lists_match_the_schema():
    def enum(pointer):
        node = load_schema()
        for part in pointer.strip("/").split("/"):
            node = node[int(part)] if isinstance(node, list) else node[part]
        return set(node["enum"])

    for name, pointer in EXACT.items():
        assert set(getattr(spec_values, name)) == enum(pointer), name
    for name, pointer in SUBSET.items():
        assert set(getattr(spec_values, name)) <= enum(pointer), name


def test_our_properties_are_prefixed_and_unique():
    names = [(entry.name, entry.owner) for entry in REGISTRY]
    assert len(names) == len(set(names))
    assert all(name.startswith(PROPERTY_PREFIX) for name, _ in names)


def test_kept_content_loses_only_refs_that_no_longer_resolve():
    def repair(value, key, is_ref=False):
        warnings = []
        repaired = _repair(value, set(), "section", warnings, key, is_ref)
        return (repaired if _kept(value, repaired) else None), warnings

    kept, warnings = repair(
        [{"refId": "scenario", "name": "gone", "actor": "gone"}], "threatScenarios"
    )
    assert kept == [{"refId": "scenario", "name": "gone"}] and warnings
    kept, warnings = repair(["gone"], "relatedRisks", is_ref=True)
    assert kept is None and warnings


@pytest.mark.parametrize(
    "path,message,expected",
    [
        ("blueprints/0", "'modelTypes' is a required property", '["data-flow"]'),
        ("controls/0", "'name' is a required property", 'Add "name"'),
        (
            "definitions/requirements/0",
            "Additional properties are not allowed ('identifier' was unexpected)",
            STANDARD_REQUIREMENTS,
        ),
        (
            "controls/0",
            "Additional properties are not allowed ('vendor' was unexpected)",
            '"properties"',
        ),
        ("controls/2/satisfies/0", "{} is not of type 'string'", "refId"),
    ],
)
def test_a_warning_says_how_to_fix_the_file(path, message, expected):
    assert expected in schema_hint(SchemaError(path=path, message=message))


def test_properties_of_other_tools_are_named_with_counts():
    ours = {"controls": [{"properties": [{"name": "precogly:number", "value": "1"}]}]}
    assert custom_properties_warning(ours) is None
    theirs = {"controls": 2 * [{"properties": [{"name": "tool:due", "value": "x"}]}]}
    assert "tool:due (2)" in custom_properties_warning(theirs)


@pytest.mark.django_db
def test_an_import_survives_doubled_numbers_and_targets_and_no_canvas():
    example = Example()
    document = export_threat_model(example.full_model())
    scenarios = document["threats"]["threatScenarios"]
    scenarios[1]["properties"] = scenarios[0]["properties"]
    scenarios[0]["affects"] = 2 * scenarios[0]["affects"]
    for blueprint in document["blueprints"]:
        blueprint.pop("visualizations", None)

    model, summary = import_document(document, example.api, example.reviewer)

    numbers = list(model.threats.values_list("number", flat=True))
    assert len(numbers) == len(set(numbers)) == len(scenarios)
    assert "it got a new one" in " ".join(summary["warnings"])
    assert all(blueprint.dfds.exists() for blueprint in model.blueprints.all())


@pytest.mark.django_db
def test_a_control_that_satisfies_nothing_in_the_file_is_named():
    setup = Setup()
    document = {
        **MINIMAL,
        "blueprints": [{"refId": "bp", "name": "Main", "modelTypes": ["data-flow"]}],
        "controls": [
            {
                "refId": "c1",
                "name": "Backups",
                "status": "planned",
                "satisfies": ["req-missing"],
            }
        ],
    }
    _, summary = import_document(document, setup.api, setup.reviewer)
    assert "req-missing" in " ".join(summary["warnings"])


@pytest.mark.django_db
def test_the_export_endpoint_lists_what_it_left_out():
    setup = ThreatSetup()
    client = APIClient()
    client.force_authenticate(setup.engineer.user)
    response = client.get(f"/api/threat-models/{setup.model.pk}/export/cyclonedx/")
    assert json.loads(response["X-Export-Warnings"]) == []
