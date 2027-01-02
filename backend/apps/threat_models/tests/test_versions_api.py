"""Attest, submit, approve, compare and export versions through the API."""

import pytest

from apps.controls.services import change_status, link_control
from apps.organizations.models import Organization
from apps.risks.tests.test_risk_api import RiskSetup
from apps.threat_models.models import ThreatModelVersion
from apps.threats.services import edit_threat

pytestmark = pytest.mark.django_db


class VersionSetup(RiskSetup):
    def __init__(self):
        super().__init__()
        self.url = f"threat-models/{self.model.pk}/"

    def attest(self, **values):
        return self.call("post", f"{self.url}attest/", self.engineer, 201, **values)

    def sign_off(self):
        return self.call("get", self.url, self.engineer)["sign_off"]


@pytest.fixture
def setup():
    return VersionSetup()


def test_attesting_freezes_a_numbered_version(setup):
    threat = setup.threat()
    assert setup.sign_off()["state"] == "draft"
    setup.attest(note="First")
    summary = setup.sign_off()
    assert summary["state"] == "attested" and summary["changed_since"] is False
    edit_threat(threat, {"name": "Spoofing"}, setup.engineer)
    assert setup.sign_off()["changed_since"] is True
    compared = setup.call("get", f"{setup.url}versions/1/compare/", setup.engineer)
    fields = compared[0]["changed"][0]["fields"]
    assert {"field": "name", "before": "Tampering", "after": "Spoofing"} in fields
    document = ThreatModelVersion.objects.get(number=1).document
    assert document["threats"]["threats"][0]["name"] == "Tampering"
    setup.attest()
    assert setup.sign_off()["last_version"]["number"] == 2


def test_progress_on_a_control_is_no_change_to_the_design(setup):
    threat = setup.threat()
    control = setup.control(status="proposed")
    link_control(threat, control, setup.engineer)
    setup.attest()
    change_status(control, "implemented", setup.engineer)
    assert setup.sign_off()["changed_since"] is False


def test_an_undone_edit_is_no_change(setup):
    threat = setup.threat()
    setup.attest()
    edit_threat(threat, {"name": "Other"}, setup.engineer)
    edit_threat(threat, {"name": "Tampering"}, setup.engineer)
    assert setup.sign_off()["changed_since"] is False


def test_readers_cannot_attest_and_outsiders_see_nothing(setup):
    auditor = setup.person("auditor", "auditor")
    setup.call("post", f"{setup.url}attest/", auditor, 403)
    setup.attest()
    setup.call("get", f"{setup.url}versions/1/", auditor)
    outsider = setup.person("outsider", "engineer")
    outsider.user.memberships.all().delete()
    setup.call("get", f"{setup.url}versions/1/", outsider, 404)


def test_security_approves_a_submitted_copy(setup):
    Organization.objects.update(threat_model_signoff="security-approves")
    setup.call("post", f"{setup.url}attest/", setup.engineer, 400)
    threat = setup.threat()
    setup.call("post", f"{setup.url}submit/", setup.engineer, 201)
    assert setup.sign_off()["state"] == "in-review"
    # An edit while it waits does not reach the frozen copy.
    edit_threat(threat, {"name": "Later"}, setup.engineer)
    url = f"{setup.url}versions/review/"
    setup.call("post", f"{url}approve/", setup.engineer, 403)
    approved = setup.call("post", f"{url}approve/", setup.reviewer)
    assert (approved["number"], approved["state"]) == (1, "approved")
    document = ThreatModelVersion.objects.get().document
    assert document["threats"]["threats"][0]["name"] == "Tampering"
    assert document["blueprints"][0]["metadata"]["approver"]
    assert setup.sign_off()["changed_since"] is True


def test_changes_requested_needs_a_comment_and_a_new_copy(setup):
    Organization.objects.update(threat_model_signoff="security-approves")
    setup.call("post", f"{setup.url}submit/", setup.engineer, 201)
    url = f"{setup.url}versions/review/"
    setup.call("post", f"{url}request-changes/", setup.reviewer, 400)
    setup.call("post", f"{url}request-changes/", setup.reviewer, comment="Add CSRF")
    assert setup.sign_off()["state"] == "changes-requested"
    setup.call("post", f"{url}approve/", setup.reviewer, 404)
    setup.call("post", f"{setup.url}submit/", setup.engineer, 201)
    assert setup.sign_off()["state"] == "in-review"


def test_setting_aside_without_a_reason_blocks_signing(setup):
    threat = setup.threat()
    type(threat).objects.filter(pk=threat.pk).update(
        triage_status="accept", decision_rationale=""
    )
    refused = setup.call("post", f"{setup.url}attest/", setup.engineer, 400)
    assert "T1" in str(refused)


def test_a_retired_model_can_only_be_read(setup):
    setup.attest()
    setup.call("post", f"{setup.url}retire/", setup.engineer)
    setup.call("patch", setup.url, setup.engineer, 403, name="X")
    setup.call("post", f"{setup.url}attest/", setup.engineer, 403)
    setup.call("get", f"{setup.url}versions/1/export/cyclonedx/", setup.engineer)
    setup.call("post", f"{setup.url}bring-back/", setup.engineer)
    setup.call("patch", setup.url, setup.engineer, name="Back")
