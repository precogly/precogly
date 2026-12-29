"""CycloneDX export and import: what goes out comes back, and an import never
overwrites the portfolio item it goes into."""

import copy

import pytest

from apps.compliance.models import StandardRequirement
from apps.controls.models import Control, ControlRequirement
from apps.controls.status import threat_statuses
from apps.core.actors import SYSTEM
from apps.threat_models.lifecycle import delete_model
from apps.threat_models.models import ThreatModelChange
from apps.threat_models.tmbom import (
    TmBomImportError,
    export_threat_model,
    import_document,
)
from apps.threat_models.tmbom.validation import (
    InvalidDocumentError,
    check_ref_integrity,
    validate_document,
)
from apps.threats.models import InstanceThreat

from .tmbom_compare import comparable, differences
from .tmbom_example import Example

pytestmark = pytest.mark.django_db


@pytest.fixture
def example():
    example = Example()
    example.full_model()
    return example


def small_document(**sections):
    """The least a file needs: one blueprint with one component."""
    return {
        "specFormat": "CycloneDX",
        "specVersion": "2.0",
        "serialNumber": "urn:uuid:11111111-1111-4111-8111-111111111111",
        "version": 1,
        "blueprints": [
            {
                "refId": "bp",
                "name": "Shop",
                "modelTypes": ["data-flow"],
                "assets": [{"refId": "web", "name": "Web", "type": "service"}],
                "dataSets": [
                    {
                        "refId": "cards",
                        "name": "Cards",
                        "dataProfiles": [{"classification": "confidential"}],
                    }
                ],
            }
        ],
        **sections,
    }


def imported(example, document, *, item=None, actor=None):
    threat_model, summary = import_document(
        document, item or example.api, actor or example.reviewer
    )
    return threat_model, "\n".join(summary.get("warnings", []))


def controls_of(threat):
    return Control.objects.filter(threat_links__threat=threat)


# -- export -------------------------------------------------------------------


def test_export_is_valid(example):
    document = export_threat_model(example.model)
    assert validate_document(document) == []
    assert check_ref_integrity(document) == []


def test_export_import_export_is_the_same(example):
    first = export_threat_model(example.model)
    second = export_threat_model(imported(example, first)[0])
    found = differences(comparable(first), comparable(second))
    assert not found, "\n".join(found)


def test_verified_is_never_written(example):
    document = export_threat_model(example.model)
    assert "verified" not in {row["status"] for row in document["controls"]}


def test_closed_requirement_is_left_out(example):
    from apps.controls.requirements import close_requirement

    close_requirement(example.written, "Not needed", example.reviewer)
    document = export_threat_model(example.model)
    names = {row["name"] for row in document["definitions"]["requirements"]}
    assert "Encrypt backups" not in names


def test_version_goes_up_only_when_the_content_changes(example):
    first = export_threat_model(example.model)
    assert export_threat_model(example.model)["version"] == first["version"]
    example.injection.name = "Another name"
    example.injection.save()
    assert export_threat_model(example.model)["version"] == first["version"] + 1


def test_invalid_document_is_refused_by_name(example):
    example.blueprint.assumptions.update(validity="maybe")
    with pytest.raises(InvalidDocumentError, match="Wallet API model"):
        export_threat_model(example.model)


# -- the item is never overwritten ------------------------------------------------


def test_matched_controls_and_requirements_are_not_made_again(example):
    document = export_threat_model(example.model)
    numbers = set(StandardRequirement.objects.values_list("pk", flat=True))
    for control in document["controls"]:
        if control["name"] == "TLS everywhere":
            control["status"] = "planned"
    copied, warnings = imported(example, document)
    assert Control.objects.count() == 2
    assert set(StandardRequirement.objects.values_list("pk", flat=True)) == numbers
    example.tls.refresh_from_db()
    assert example.tls.status == "implemented"
    assert "kept its own status (Implemented, not Planned)" in warnings
    assert copied.threats.count() == 3


def test_control_matches_by_countermeasure(example):
    document = export_threat_model(example.model)
    for control in document["controls"]:
        control["refId"] = f"other-{control['refId']}"
    for threat in document["threats"]["threats"]:
        threat["mitigations"] = [
            f"other-{ref}" for ref in threat.get("mitigations", [])
        ]
        if not threat["mitigations"]:
            del threat["mitigations"]
    document["threats"].pop("trustBoundaries")
    copied, _ = imported(example, document)
    linked = set(controls_of(copied.threats.get(name="SQL injection")))
    assert example.tls in linked
    # The other one is custom, so nothing says it is the same.
    assert example.parameters not in linked
    assert Control.objects.count() == 3


def test_refs_of_another_item_are_not_shared(example):
    """A sibling can't use the API's own control, and learns nothing about it."""
    document = export_threat_model(example.model)
    copied, warnings = imported(example, document, item=example.app)
    control = controls_of(copied.threats.get(name="SQL injection")).get(
        name="Parameterized queries"
    )
    assert control.portfolio_item == example.app
    assert control.ref_id != example.parameters.ref_id
    assert "its refId belongs to one this portfolio item can't use" in warnings
    assert example.parameters.display_number not in warnings


def test_deleted_model_comes_back_with_its_requirement(example):
    document = export_threat_model(example.model)
    requirement = example.injection.saved_requirement
    delete_model(example.model, SYSTEM)
    copied, _ = imported(example, document)
    requirement.refresh_from_db()
    assert requirement.source_threat == copied.threats.get(name="SQL injection")
    assert requirement.source_deleted_at is None


def test_requirements_need_write_on_verifications(example):
    example.engineer.user.memberships.update(verifications_level=1)
    document = export_threat_model(example.model)
    before = ControlRequirement.objects.count()
    copied, warnings = imported(example, document, actor=example.engineer)
    assert "you don't have Write on Verifications" in warnings
    assert copied.threats.count() == 3
    links = ControlRequirement.objects.count() - before
    # Only the ones that follow the threat to mitigate, as triaging it does.
    assert links == 2


def test_change_log_has_one_line(example):
    copied, _ = imported(example, export_threat_model(example.model))
    changes = ThreatModelChange.objects.filter(threat_model=copied)
    assert [row.summary for row in changes] == ["imported the threat model from a file"]


# -- files of other tools ------------------------------------------------------------


def threats(**fields):
    return {"threats": [{"refId": "t", "name": "Theft", **fields}]}


def test_verified_control_becomes_implemented(example):
    document = small_document(
        controls=[{"refId": "c", "name": "WAF", "status": "verified"}],
        threats=threats(mitigations=["c"]),
    )
    copied, warnings = imported(example, document)
    control = controls_of(copied.threats.get()).get()
    assert (control.status, control.portfolio_item) == ("implemented", example.api)
    assert "its proof has to be collected again" in warnings


def test_threat_without_scenario(example):
    copied, _ = imported(example, small_document(threats=threats(affects=["web"])))
    threat = copied.threats.get()
    assert (threat.likelihood, threat.impact, threat.severity) == (None, None, "")
    assert [row.component.name for row in threat.targets.all()] == ["Web"]


def test_scenario_of_two_threats_becomes_two(example):
    document = small_document(
        threats={
            "threats": [{"refId": "a", "name": "A"}, {"refId": "b", "name": "B"}],
            "threatScenarios": [
                {
                    "refId": "s",
                    "name": "Both",
                    "threats": ["a", "b"],
                    "affects": ["web"],
                }
            ],
        }
    )
    copied, warnings = imported(example, document)
    assert set(copied.threats.values_list("name", "ref_id")) == {("A", "a"), ("B", "b")}
    assert "became one threat for each" in warnings


def test_worst_damage_and_very_high_likelihood(example):
    scenario = {
        "refId": "s",
        "name": "Theft",
        "threats": ["t"],
        "likelihood": {"level": "very-high"},
        "damageScenarios": ["d1", "d2"],
    }
    document = small_document(
        threats={**threats(), "threatScenarios": [scenario]},
        risks={
            "damageScenarios": [
                {"refId": "d1", "name": "Small", "impacts": [{"level": "low"}]},
                {
                    "refId": "d2",
                    "name": "Large",
                    "impacts": [{"level": "major"}],
                    "affects": ["cards"],
                },
            ]
        },
    )
    copied, warnings = imported(example, document)
    threat = copied.threats.get()
    assert (threat.likelihood, threat.impact) == (4, 4)
    assert [row.name for row in threat.data_at_stake.all()] == ["Cards"]
    assert "the worst one, major, is used" in warnings
    written = export_threat_model(copied)
    assert written["threats"]["threatScenarios"][0]["likelihood"] == {
        "level": "very-high"
    }
    assert written["risks"]["damageScenarios"][0]["name"] == "Large"
    threat.likelihood = 3
    threat.save()
    written = export_threat_model(copied)
    assert written["threats"]["threatScenarios"][0]["likelihood"] == {"level": "medium"}


def test_only_web_links_come_in(example):
    document = small_document(
        controls=[
            {
                "refId": "c",
                "name": "WAF",
                "externalReferences": [
                    {"type": "issue-tracker", "url": "javascript:alert(1)"}
                ],
            }
        ],
        vulnerabilities=[
            {
                "refId": "v",
                "id": "CVE-1",
                "advisories": [{"url": "javascript:alert(1)"}],
                "ratings": [{"severity": "unknown"}],
            },
            {"refId": "unused", "id": "CVE-2"},
        ],
        threats=threats(mitigations=["c"], relatedVulnerabilities=["v"]),
    )
    copied, warnings = imported(example, document)
    vulnerability = copied.vulnerabilities.get()
    assert (vulnerability.url, vulnerability.severity) == ("", "")
    assert not Control.objects.get(name="WAF").external_references.exists()
    assert "1 vulnerabilities that no threat points to were not imported" in warnings


def test_taxonomies_match_and_missing_ones_are_written_back(example):
    document = small_document(
        threats=threats(
            categories=[
                {"taxonomy": "STRIDE", "category": "tampering"},
                {"taxonomy": "LINDDUN", "category": "linkability"},
            ],
            weaknesses=[{"identifiers": [{"scheme": "cwe", "value": "CWE-89"}]}],
        )
    )
    copied, warnings = imported(example, document)
    entries = {str(entry) for entry in copied.threats.get().taxonomy_entries.all()}
    assert entries == {"stride:tampering", "cwe:CWE-89"}
    assert "LINDDUN linkability is not in the library here" in warnings
    written = export_threat_model(copied)["threats"]["threats"][0]
    assert {row["category"] for row in written["categories"]} == {
        "tampering",
        "linkability",
    }


def test_unknown_content_is_written_back(example):
    document = small_document(
        threats={
            **threats(properties=[{"name": "acme:owner", "value": "Red team"}]),
            "attackTrees": [
                {
                    "refId": "tree",
                    "name": "Steal cards",
                    "root": {"refId": "root", "name": "Steal", "type": "goal"},
                }
            ],
        }
    )
    valid = not validate_document(document)
    copied, _ = imported(example, document)
    written = export_threat_model(copied)
    assert {"name": "acme:owner", "value": "Red team"} in written["threats"]["threats"][
        0
    ]["properties"]
    assert ("attackTrees" in written["threats"]) == valid


def test_risks_are_not_imported(example):
    document = small_document(
        risks={"risks": [{"refId": "r", "name": "Fine", "statement": "A fine"}]}
    )
    _, warnings = imported(example, document)
    assert "1 risk(s) were not imported" in warnings


def test_numbers_are_kept_and_not_used_again(example):
    first = export_threat_model(example.model)
    document = copy.deepcopy(first)
    document["threats"]["threats"].append({"refId": "extra", "name": "Extra"})
    copied, _ = imported(example, document)
    kept = {
        row.name: row.number
        for row in InstanceThreat.objects.filter(threat_model=copied)
    }
    assert kept["SQL injection"] == example.injection.number
    assert (
        kept["Extra"] == max(example.model.threats.values_list("number", flat=True)) + 1
    )


def test_statuses_come_from_the_controls(example):
    copied, _ = imported(example, export_threat_model(example.model))
    threat = copied.threats.get(name="SQL injection")
    before = threat_statuses([example.injection.pk])[example.injection.pk]
    assert threat_statuses([threat.pk])[threat.pk] == before


# -- refused -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("document", "message"),
    [
        ([], "does not contain a JSON object"),
        ({}, "has no specFormat"),
        ({"bomFormat": "CycloneDX", "specVersion": "1.6"}, "only CycloneDX 2.x"),
        ({"specFormat": "CycloneDX", "specVersion": "2.0"}, "is not a threat model"),
        (
            small_document(metadata={"component": {"name": "Shop"}}),
            "earlier draft of CycloneDX",
        ),
        (small_document(controls=[{"bom-ref": "c"}]), "earlier draft of CycloneDX"),
    ],
)
def test_refused_files(example, document, message):
    before = InstanceThreat.objects.count()
    with pytest.raises(TmBomImportError, match=message):
        import_document(document, example.api, example.reviewer)
    assert InstanceThreat.objects.count() == before
