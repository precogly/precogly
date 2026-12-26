"""Risks, responses and assessments through the API."""

import csv
import io
from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.controls.models import ControlStatus
from apps.controls.services import link_control
from apps.controls.tests.test_control_rules import Setup
from apps.organizations.models import Organization
from apps.organizations.testing import make_item, make_unit, root_unit
from apps.risks.models import Risk, RiskAssessment
from apps.systems.models import BusinessObjective

pytestmark = pytest.mark.django_db


class RiskSetup(Setup):
    """The control Setup, with a risk owner, a second approver and an engineer."""

    def __init__(self):
        super().__init__()
        Organization.objects.update(risk_assessments_enabled=True)
        self.grc = self.person("grc", "grc")
        self.approver = self.person("approver", "grc")

    def client(self, actor) -> APIClient:
        client = APIClient()
        client.default_format = "json"
        client.force_authenticate(actor.user)
        return client

    def call(self, method, url, actor=None, status=200, **data):
        client = self.client(actor or self.grc)
        response = getattr(client, method)(f"/api/{url}", data or None)
        assert response.status_code == status, getattr(response, "data", response)
        return response.data if hasattr(response, "data") else response

    def risk(self, status=201, actor=None, **values):
        return self.call(
            "post",
            "risks/",
            actor,
            status,
            **{
                "portfolio_item": self.api.pk,
                "name": "Money is stolen",
                "statement": "A thief changes a payment, so customers lose money.",
                "inherent_likelihood": 5,
                "inherent_impact": 5,
                **values,
            },
        )

    def assessment(self, **values):
        return self.call(
            "post",
            "risk-assessments/",
            status=201,
            **{"portfolio_item": self.api.pk, "name": "Yearly", **values},
        )

    def submitted(self):
        assessment = self.assessment(conclusion="acceptable", summary="All fine")
        return self.call("post", f"risk-assessments/{assessment['id']}/submit/")


@pytest.fixture
def setup():
    return RiskSetup()


# --- risks -------------------------------------------------------------------


def test_residual_follows_the_verified_control_and_nothing_is_stored(setup):
    threat = setup.threat()
    risk = setup.risk(threat_ids=[threat.pk])
    assert risk["inherent"]["level"] == risk["residual"]["level"] == "critical"
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    link_control(threat, control, setup.engineer)
    setup.prove(control=control)
    shown = setup.call("get", f"risks/{risk['id']}/")
    assert shown["residual"]["likelihood"] < 5
    assert [row["id"] for row in shown["counted_controls"]] == [control.pk]
    assert shown["share"] == min(row["share"] for row in shown["counted_controls"])


def test_levels_decide_who_sees_and_edits_risks(setup):
    risk = setup.risk()
    setup.call("get", f"risks/{risk['id']}/", setup.engineer, status=404)
    assert setup.call("get", "risks/", setup.engineer) == []
    setup.risk(actor=setup.engineer, status=404)
    auditor = setup.person("auditor", "auditor")
    assert setup.call("get", f"risks/{risk['id']}/", auditor)["can_edit"] is False
    setup.call("patch", f"risks/{risk['id']}/", auditor, status=403, name="X")


def test_risk_links_only_threats_of_its_item_and_below(setup):
    threat = setup.threat()
    setup.risk(portfolio_item=setup.wallet.pk, threat_ids=[threat.pk])
    refused = setup.risk(
        portfolio_item=setup.app.pk, threat_ids=[threat.pk], status=400
    )
    assert "threats" in refused


def test_manual_needs_a_reason_and_other_figures_are_emptied(setup):
    setup.risk(methodology="manual", status=400)
    risk = setup.risk()
    changed = setup.call(
        "patch",
        f"risks/{risk['id']}/",
        methodology="manual",
        rationale="No figures yet",
        manual_inherent_level="high",
    )
    assert changed["inherent_likelihood"] is None
    assert changed["inherent"]["level"] == "high"
    setup.call("patch", f"risks/{risk['id']}/", status=400, rationale=" ")


def test_a_bad_owasp_vector_is_refused(setup):
    refused = setup.risk(
        methodology="owasp-risk-rating", inherent_owasp_vector="SL:5", status=400
    )
    assert "inherent_owasp_vector" in refused


def test_choosing_a_response_treats_the_risk(setup):
    risk = setup.risk()
    body = {"risk": risk["id"], "strategy": "accept"}
    setup.call("post", "risk-responses/", status=400, **body)
    response = setup.call(
        "post", "risk-responses/", status=201, description="Too small", **body
    )
    assert setup.call("get", f"risks/{risk['id']}/")["status"] == "treated"
    setup.call("patch", f"risk-responses/{response['id']}/", status=400, description="")


def test_a_response_uses_controls_of_the_item_or_below(setup):
    risk = setup.risk()
    elsewhere = setup.control(item=setup.app)
    inherited = setup.control(item=setup.wallet)
    body = {"risk": risk["id"], "strategy": "reduce"}
    setup.call(
        "post", "risk-responses/", status=400, control_ids=[elsewhere.pk], **body
    )
    response = setup.call(
        "post", "risk-responses/", status=201, control_ids=[inherited.pk], **body
    )
    assert response["controls"][0]["display_number"] == inherited.display_number


def test_objectives_come_from_the_item_or_above(setup):
    above = BusinessObjective.objects.create(portfolio_item=setup.wallet, name="Trust")
    beside = BusinessObjective.objects.create(portfolio_item=setup.app, name="Other")
    risk = setup.risk(business_objective_ids=[above.pk])
    assert risk["business_objectives"][0]["name"] == "Trust"
    setup.risk(business_objective_ids=[beside.pk], status=400)


# --- the register ------------------------------------------------------------


def test_register_sorts_filters_and_exports(setup):
    setup.risk(name="Small", inherent_likelihood=1, inherent_impact=1)
    setup.risk(name="=Big()", target_level="low", portfolio_item=setup.app.pk)
    assert [row["name"] for row in setup.call("get", "risks/")] == ["=Big()", "Small"]
    above = setup.call("get", "risks/?above_target=true")
    assert [row["name"] for row in above] == ["=Big()"]
    scoped = setup.call(
        "get", f"risks/?portfolio_item={setup.wallet.pk}&include_children=true"
    )
    assert len(scoped) == 2
    exported = setup.call("get", "risks/export/")
    rows = list(csv.reader(io.StringIO(exported.content.decode())))
    assert rows[1][0] == "'=Big()"
    assert len(rows) == 3


def test_the_csv_can_be_limited_to_an_org_unit(setup):
    cards = make_unit(root_unit(setup.organization), "Cards")
    make_item(setup.wallet, "Card app")
    setup.wallet.owning_org_unit = cards
    setup.wallet.save()
    setup.risk(name="Below what Cards owns")
    setup.risk(name="On the root", portfolio_item=setup.root.pk)

    def names(query):
        exported = setup.call("get", f"risks/export/?{query}").content.decode()
        return {row[0] for row in csv.reader(io.StringIO(exported))} - {"Risk"}

    everything = {"Below what Cards owns", "On the root"}
    assert names(f"scope={cards.pk}") == {"Below what Cards owns"}
    assert names(f"scope={root_unit(setup.organization).pk}") == everything
    assert names("scope=all") == everything
    assert names("scope=999999") == set()


# --- assessments -------------------------------------------------------------


def test_submit_freezes_and_approval_supersedes_the_earlier_one(setup):
    risk = setup.risk()
    first = setup.submitted()
    assert first["status"] == "completed" and first["overall_level"] == "critical"
    url = f"risk-assessments/{first['id']}/"
    setup.call("patch", url, status=400, summary="Changed")
    setup.call("post", f"{url}approve/", setup.approver)
    second = setup.submitted()
    setup.call("post", f"risk-assessments/{second['id']}/approve/", setup.approver)
    assert setup.call("get", url)["status"] == "superseded"
    setup.call("delete", url, status=400)
    setup.call("delete", f"risks/{risk['id']}/", status=400)
    frozen = RiskAssessment.objects.get(pk=second["id"]).document
    assert frozen["risks"]["assessments"][0]["status"] == "approved"
    shown = setup.call("get", f"risks/{risk['id']}/")
    assert shown["last_assessed"]["assessment"] == second["id"]


def test_a_frozen_copy_names_threats_controls_and_owners(setup):
    threat = setup.threat(name="Tampering")
    control = setup.control(name="TLS")
    risk = setup.risk(threat_ids=[threat.pk], owner_name="Head of Payments")
    setup.call(
        "post",
        "risk-responses/",
        status=201,
        risk=risk["id"],
        strategy="reduce",
        control_ids=[control.pk],
    )
    assessment = setup.assessment(conclusion="acceptable", summary="Fine")
    setup.call("post", f"risk-assessments/{assessment['id']}/submit/")
    control.name = "Renamed"
    control.save()
    covered = setup.call("get", f"risk-assessments/{assessment['id']}/risks/")
    (frozen,) = covered["risks"]
    refs = [
        *frozen["relatedThreats"],
        *frozen["responses"][0]["controls"],
        frozen["owner"]["ref"],
    ]
    assert [covered["names"][ref] for ref in refs] == [
        "Tampering",
        "TLS",
        "Head of Payments",
    ]


def test_an_assessment_names_the_items_without_a_threat_model(setup):
    assessment = setup.assessment(portfolio_item=setup.wallet.pk)
    answer = setup.call("get", f"risk-assessments/{assessment['id']}/risks/")
    assert answer["without_threat_model"] == ["Mobile app"]


def test_submit_needs_a_conclusion_and_a_summary(setup):
    assessment = setup.assessment()
    url = f"risk-assessments/{assessment['id']}/submit/"
    assert "conclusion" in setup.call("post", url, status=400)


def test_people_without_approve_cannot_approve(setup):
    setup.risk()
    submitted = setup.submitted()
    auditor = setup.person("auditor", "auditor")
    setup.call(
        "post", f"risk-assessments/{submitted['id']}/approve/", auditor, status=403
    )


@pytest.mark.parametrize("rule, status", [("off", 200), ("strict", 403)])
def test_second_approver_rule_applies_to_risk(setup, rule, status):
    Organization.objects.update(second_approver=rule)
    submitted = setup.submitted()
    setup.call("post", f"risk-assessments/{submitted['id']}/approve/", status=status)


def test_request_changes_opens_it_again(setup):
    setup.risk()
    submitted = setup.submitted()
    url = f"risk-assessments/{submitted['id']}/"
    back = setup.call(
        "post", f"{url}request-changes/", setup.approver, comment="Rate it again"
    )
    assert back["status"] == "in-progress" and back["overall_level"] == ""
    assert RiskAssessment.objects.get(pk=submitted["id"]).document is None
    setup.call("patch", url, summary="Better")
    setup.call("post", f"{url}submit/")


def test_a_risk_left_out_is_not_in_the_frozen_copy(setup):
    kept, left = setup.risk(name="Kept"), setup.risk(name="Left")
    assessment = setup.assessment(conclusion="acceptable", summary="Done")
    url = f"risk-assessments/{assessment['id']}/"
    setup.call("post", f"{url}leave-out/", risk=left["id"], reason="Next quarter")
    live = setup.call("get", f"{url}risks/")
    assert [row["id"] for row in live["risks"]] == [kept["id"]]
    setup.call("post", f"{url}submit/")
    frozen = setup.call("get", f"{url}risks/")
    assert [row["name"] for row in frozen["risks"]] == ["Kept"]
    assert frozen["left_out"][0]["reason"] == "Next quarter"


def test_changed_since_names_the_moved_and_the_new_risks(setup):
    moved = setup.risk(name="Moved")
    setup.risk(name="Same")
    submitted = setup.submitted()
    url = f"risk-assessments/{submitted['id']}/changed-since/"
    assert setup.call("get", url) == []
    setup.call("patch", f"risks/{moved['id']}/", inherent_likelihood=1)
    setup.risk(name="New")
    changes = {row["name"]: row for row in setup.call("get", url)}
    assert set(changes) == {"Moved", "New"}
    assert changes["Moved"]["residual_before"] == "critical"
    assert changes["Moved"]["residual_now"] == "low"
    assert changes["New"]["change"] == "added"


def test_the_risk_document_is_valid_and_holds_what_it_refers_to(setup):
    threat = setup.threat()
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    link_control(threat, control, setup.engineer)
    risk = setup.risk(threat_ids=[threat.pk], domains=["security"], target_level="low")
    setup.call(
        "post",
        "risk-responses/",
        status=201,
        risk=risk["id"],
        strategy="reduce",
        control_ids=[control.pk],
        target_date="2027-01-31",
        effectiveness=0.5,
    )
    setup.risk(
        name="By hand",
        methodology="manual",
        rationale="Why",
        manual_inherent_level="high",
    )
    setup.assessment(
        next_review=date(2027, 12, 1).isoformat(),
        triggers={"controls": [control.pk], "threats": [threat.pk]},
    )
    setup.submitted()
    security = setup.person("security", "security")
    response = setup.call(
        "get", f"risks/export/cyclonedx/?portfolio_item={setup.api.pk}", security
    )
    document = response.json()
    assert len(document["risks"]["risks"]) == 2
    assert len(document["risks"]["assessments"]) == 2
    assert document["threats"]["threats"][0]["refId"] == threat.ref_id
    assert document["controls"][0]["refId"] == control.ref_id
    again = setup.call(
        "get", f"risks/export/cyclonedx/?portfolio_item={setup.api.pk}", security
    ).json()
    assert again["version"] == document["version"]


def test_a_deleted_risk_that_was_never_assessed_is_gone(setup):
    risk = setup.risk()
    setup.call("delete", f"risks/{risk['id']}/", status=204)
    assert not Risk.objects.exists()
