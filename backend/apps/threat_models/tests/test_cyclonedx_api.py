"""The CycloneDX import and export endpoints: who may, and what is refused."""

import json
import uuid

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.organizations.models import User
from apps.organizations.testing import add_to_unit, make_item, make_unit, root_unit
from apps.systems.models import OrgsystemComponent
from apps.threat_models.models import ThreatModel
from apps.threat_models.tmbom import export_threat_model
from apps.threat_models.tmbom.testing import assert_valid_tmbom
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db

IMPORT = "/api/threat-models/import/cyclonedx/"


@pytest.fixture
def setup():
    return ThreatSetup()


def client_of(actor):
    client = APIClient()
    client.force_authenticate(getattr(actor, "user", actor))
    return client


def document_of(model) -> dict:
    return export_threat_model(model)


def send(user, item, content=None, body=None):
    client = client_of(user)
    if body is not None:
        return client.post(f"{IMPORT}?portfolio_item={item}", body, format="json")
    upload = SimpleUploadedFile("model.cdx.json", content)
    return client.post(
        IMPORT, {"portfolio_item": item, "file": upload}, format="multipart"
    )


def test_a_reader_exports_and_an_outsider_finds_nothing(setup):
    url = f"/api/threat-models/{setup.model.pk}/export/cyclonedx/"
    response = client_of(setup.person("reader", "auditor")).get(url)
    assert response.status_code == 200
    assert "attachment" in response["Content-Disposition"]
    assert_valid_tmbom(response.json())
    assert client_of(setup.outsider()).get(url).status_code == 404
    assert APIClient().get(url).status_code == 401


def test_import_takes_a_file_or_a_body_and_needs_write_on_the_item(setup):
    document = document_of(setup.model)
    content = json.dumps(document).encode()
    item = setup.api.pk
    reader = setup.person("reader", "auditor")
    assert send(reader, item, content).status_code == 403
    assert send(setup.outsider(), item, content).status_code == 404
    assert APIClient().post(IMPORT).status_code == 401
    assert ThreatModel.objects.count() == 2

    by_file = send(setup.engineer, item, content)
    assert by_file.status_code == 201, by_file.data
    assert send(setup.engineer, item, body=document).status_code == 201
    assert ThreatModel.objects.filter(portfolio_item=setup.api).count() == 3


def test_a_person_of_one_item_cannot_import_into_another(setup):
    unit = make_unit(root_unit(setup.organization), "Side")
    user = User.objects.create_user(email="side@example.com", password="x")
    add_to_unit(unit, user)
    item = make_item(setup.wallet, "Side item", owning_org_unit=unit)
    content = json.dumps(document_of(setup.model)).encode()
    assert send(user, item.pk, content).status_code == 201
    assert send(user, setup.api.pk, content).status_code == 404


@pytest.mark.parametrize("item", ["", "abc", "999999"])
def test_import_needs_a_portfolio_item(setup, item):
    response = send(setup.engineer, item, b"{}")
    assert response.status_code == 400
    assert "portfolio_item" in response.data


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"not json",
        b"\xff\xfe\x00",
        b"[1, 2]",
        b'"CycloneDX"',
        b'{"bomFormat": "SPDX"}',
        b'{"specFormat": "CycloneDX", "specVersion": "1.6"}',
        b'{"specFormat": "CycloneDX", "specVersion": "2.0"}',
    ],
)
def test_a_wrong_file_is_refused_and_makes_nothing(setup, content):
    response = send(setup.engineer, setup.api.pk, content)
    assert response.status_code == 400, response.data
    assert response.data["detail"]
    assert ThreatModel.objects.count() == 2


def test_importing_the_same_file_again_names_the_first_copy(setup):
    document = document_of(setup.model)
    document["serialNumber"] = f"urn:uuid:{uuid.uuid4()}"
    first = send(setup.engineer, setup.api.pk, body=document).data
    second = send(setup.engineer, setup.api.pk, body=document).data
    assert "imported here before" not in str(first["summary"])
    warnings = " ".join(second["summary"]["warnings"])
    assert "imported here before" in warnings
    assert first["threat_model"]["name"] in warnings


def test_a_link_to_a_model_the_importer_cannot_open_is_not_made(setup):
    hidden_item = make_item(setup.wallet, "Hidden")
    unit = make_unit(root_unit(setup.organization), "Side")
    user = User.objects.create_user(email="side@example.com", password="x")
    add_to_unit(unit, user)
    item = make_item(setup.wallet, "Side item", owning_org_unit=unit)
    hidden = ThreatModel.objects.create(portfolio_item=hidden_item, name="Secret")
    document = document_of(setup.model)
    document["blueprints"][0].setdefault("assets", []).append(
        {
            "bom-ref": "linked",
            "refId": "linked",
            "name": "Other system",
            "type": "system",
            "externalReferences": [
                {"type": "threat-model", "url": f"urn:cdx:{hidden.serial_number}/1"}
            ],
        }
    )
    del document["blueprints"][0]["assets"][-1]["bom-ref"]

    def import_as(person, portfolio_item):
        response = send(person, portfolio_item.pk, body=document)
        assert response.status_code == 201, response.data
        model = ThreatModel.objects.get(pk=response.data["threat_model"]["id"])
        return model, " ".join(response.data["summary"].get("warnings", []))

    model, warnings = import_as(user, item)
    assert not model.outgoing_relationships.exists()
    assert "no threat model you can open" in warnings
    assert "Secret" not in warnings
    assert OrgsystemComponent.objects.filter(
        blueprint__threat_model=model, name="Other system"
    ).exists()

    model, _ = import_as(setup.reviewer, setup.api)
    assert [row.target_threat_model for row in model.outgoing_relationships.all()] == [
        hidden
    ]
