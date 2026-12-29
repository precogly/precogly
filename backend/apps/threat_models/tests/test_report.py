"""The threat model report: frozen content, live control status."""

import pytest

from apps.controls.services import change_status, link_control
from apps.threat_models.report import build_report
from apps.threat_models.tmbom import export_threat_model
from apps.threats.services import edit_threat

from .test_versions_api import VersionSetup
from .tmbom_example import Example

pytestmark = pytest.mark.django_db


def test_the_report_reads_everything_the_document_holds():
    threat_model = Example().full_model()
    report = build_report(export_threat_model(threat_model), threat_model)
    first = report["blueprints"][0]
    assert [row["name"] for row in first["components"]] == [
        "Customer",
        "API server",
        "Accounts",
    ]
    assert first["related_models"] == [
        {"name": "App model", "relation_type": "depends-on"}
    ]
    assert first["out_of_scope"][0]["name"] == "Card network"
    assert first["diagrams"][0]["canvas_data"]["nodes"]
    assert first["data_assets"][0]["stored_in"][0]["component"] == "Accounts"
    injection, fire, spoofed = report["threats"]
    assert injection["targets"] == ["Accounts", "Query"]
    assert injection["severity"] == "critical"
    assert injection["actor"] == "Malicious insider"
    assert {row["id"] for row in injection["taxonomies"]} >= {"CWE-89", "CAPEC-66"}
    assert fire["whole_system"] and fire["status"] is None
    assert spoofed["status"] == "being-addressed"
    assert report["controls"][0]["owner"] == "Platform team"
    assert report["methodologies"] == ["STRIDE", "Our own checklist"]


def test_the_report_lists_the_reference_images():
    threat_model = Example().full_model()
    threat_model.reference_images.create(
        filename="whiteboard.png", description="First sketch"
    )
    report = build_report(export_threat_model(threat_model), threat_model)
    assert report["reference_images"] == [
        {"filename": "whiteboard.png", "description": "First sketch"}
    ]


def test_a_version_report_is_frozen_but_control_status_is_live():
    setup = VersionSetup()
    threat = setup.threat()
    control = setup.control(status="planned")
    link_control(threat, control, setup.engineer)
    setup.attest()
    edit_threat(threat, {"name": "Later"}, setup.engineer)
    change_status(control, "implemented", setup.engineer)
    setup.prove(control=control)
    report = setup.call("get", f"{setup.url}versions/1/report/", setup.engineer)
    assert report["threats"][0]["name"] == "Tampering"
    assert report["threats"][0]["status"] == "mitigated"
    assert report["controls"][0]["status"] == "planned"
    assert report["controls"][0]["now"]["verification"] == "verified"
    working = setup.call("get", f"{setup.url}report/", setup.engineer)
    assert working["threats"][0]["name"] == "Later" and working["version"] is None
