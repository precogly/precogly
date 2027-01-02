"""External references in CycloneDX files."""

import copy

import pytest

from apps.references.models import ExternalReference
from apps.systems.models import OrgsystemComponent
from apps.threat_models.report import build_report
from apps.threat_models.tests.test_tmbom_import_rules import (
    controls_of,
    imported,
    small_document,
    threats,
)
from apps.threat_models.tests.tmbom_example import Example
from apps.threat_models.tmbom import export_threat_model
from apps.threat_models.tmbom.exporter.portfolio import export_portfolio
from apps.threat_models.tmbom.external_references import PROPERTY_NAME

pytestmark = pytest.mark.django_db


@pytest.fixture
def example():
    example = Example()
    example.full_model()
    return example


def own_properties(entry):
    return [
        row["value"]
        for row in entry.get("properties", [])
        if row["name"] == PROPERTY_NAME
    ]


def test_with_a_link_it_is_an_external_reference_and_without_one_a_property(example):
    document = export_threat_model(example.model)
    blueprint = document["blueprints"][0]
    control = next(
        row for row in document["controls"] if row["refId"] == example.parameters.ref_id
    )
    assert [row["url"] for row in control["externalReferences"]] == [
        "https://tickets.example.com/7",
        "https://grc.example.com/7",
    ]
    assert own_properties(control) == []
    assert '"externalId":"CTL-7"' in own_properties(control["externalReferences"][1])[0]
    service = next(
        row for row in blueprint["assets"] if row["refId"] == example.service.ref_id
    )
    assert "externalReferences" not in service
    assert len(own_properties(service)) == 1
    store = next(
        row
        for row in blueprint["dataStores"]
        if row["refId"] == example.database.ref_id
    )
    assert "https://cmdb.example.com/DB-9" in own_properties(store)[0]


def test_a_component_and_its_reference_come_back(example):
    copied, warnings = imported(example, export_threat_model(example.model))
    found = ExternalReference.objects.filter(component__blueprint__threat_model=copied)
    assert {(row.source, row.external_id, row.url) for row in found} == {
        ("aws", "arn:aws:ecs:eu-west-1:1:service/api", ""),
        ("cmdb", "DB-9", "https://cmdb.example.com/DB-9"),
    }
    assert "external reference" not in warnings


def test_one_that_belongs_to_another_record_is_left_out_with_a_warning(example):
    ExternalReference.objects.create(
        threat=example.edge_threat, relation="same-as", source="grc", external_id="T-1"
    )
    copied, warnings = imported(example, export_threat_model(example.model))
    assert "its reference to grc T-1 was left out" in warnings
    assert not ExternalReference.objects.filter(
        threat__threat_model=copied, external_id="T-1"
    ).exists()


def test_the_links_of_other_tools(example):
    """A control's ticket becomes a reference. Anything else is written back."""
    wiki = {"type": "documentation", "url": "https://wiki.example.com", "comment": "Hi"}
    document = small_document(
        controls=[
            {
                "refId": "c",
                "name": "WAF",
                "externalReferences": [
                    {"type": "issue-tracker", "url": "https://jira.example.com/1"}
                ],
            }
        ],
        threats=threats(mitigations=["c"], externalReferences=[wiki]),
    )
    document["blueprints"][0]["assets"][0]["externalReferences"] = [wiki]
    copied, _ = imported(example, copy.deepcopy(document))
    threat = copied.threats.get()
    reference = controls_of(threat).get().external_references.get()
    assert (reference.relation, reference.url) == (
        "related",
        "https://jira.example.com/1",
    )
    web = OrgsystemComponent.objects.get(blueprint__threat_model=copied, name="Web")
    ExternalReference.objects.create(
        component=web, relation="related", url="https://jira.example.com/2"
    )
    written = export_threat_model(copied)
    assert written["threats"]["threats"][0]["externalReferences"] == [wiki]
    asset = written["blueprints"][0]["assets"][0]
    assert [row["url"] for row in asset["externalReferences"]] == [
        "https://jira.example.com/2",
        "https://wiki.example.com",
    ]


def test_a_reference_that_is_not_valid_is_left_out(example):
    bad = {"name": PROPERTY_NAME, "value": '{"relation":"same-as","source":"grc"}'}
    junk = {"name": PROPERTY_NAME, "value": '["text",3]'}
    document = small_document()
    document["blueprints"][0]["assets"][0]["properties"] = [bad, junk]
    copied, warnings = imported(example, document)
    assert "Asset 'Web': an external reference was left out" in warnings
    assert not ExternalReference.objects.filter(
        component__blueprint__threat_model=copied
    ).exists()


def test_products_have_them_in_the_portfolio_document(example):
    ExternalReference.objects.create(
        portfolio_item=example.api,
        relation="same-as",
        source="cmdb",
        external_id="APP-1042",
    )
    document = export_portfolio(example.api.organization)
    entry = next(
        row
        for row in document["definitions"]["components"]
        if row["refId"] == example.api.ref_id
    )
    assert "APP-1042" in own_properties(entry)[0]


def test_the_report_lists_those_of_a_control(example):
    report = build_report(export_threat_model(example.model), example.model)
    control = next(
        row for row in report["controls"] if row["ref_id"] == example.parameters.ref_id
    )
    assert [row["label"] for row in control["external_references"]] == [
        "https://tickets.example.com/7",
        "grc CTL-7",
    ]
