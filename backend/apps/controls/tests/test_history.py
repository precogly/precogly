"""What history keeps: threats, decisions, controls, proof and access. Other
edits show only as "changed since" the signed version."""

import pytest

from apps.controls import services
from apps.controls.models import ActivityEntry
from apps.organizations.models import AccessChange
from apps.risks.tests.test_risk_api import RiskSetup
from apps.systems.models import OrgsystemComponent
from apps.threat_models.models import ThreatModel
from apps.threats.services import before_deleting_rows, edit_threat, set_targets

pytestmark = pytest.mark.django_db


class HistorySetup(RiskSetup):
    def lines(self):
        return [row.summary for row in self.model.changes.order_by("id")]

    def changed_since(self):
        url = f"threat-models/{self.model.pk}/"
        return self.call("get", url, self.engineer)["sign_off"]["changed_since"]

    def attest(self):
        url = f"threat-models/{self.model.pk}/attest/"
        self.call("post", url, self.engineer, 201)

    def component(self, name="Web"):
        return OrgsystemComponent.objects.create(
            blueprint=self.model.default_blueprint, name=name
        )


@pytest.fixture
def setup():
    return HistorySetup()


def test_rewording_a_threat_writes_no_line_but_counts_as_a_change(setup):
    threat = setup.threat()
    setup.attest()
    before = setup.lines()
    edit_threat(threat, {"description": "More words"}, setup.engineer)
    assert setup.lines() == before
    assert setup.changed_since() is True


def test_a_diagram_edit_writes_no_line_but_counts_as_a_change(setup):
    component = setup.component()
    setup.attest()
    before = setup.lines()
    assert setup.changed_since() is False
    url = f"components/{component.pk}/"
    setup.call("patch", url, setup.engineer, name="Web server")
    assert setup.lines() == before
    assert setup.changed_since() is True


def test_a_new_severity_is_logged_with_the_old_one(setup):
    threat = setup.threat(severity="high")
    edit_threat(threat, {"severity": "low"}, setup.engineer)
    assert setup.lines()[-1] == "changed the severity of T1 from High to Low"
    edit_threat(threat, {"likelihood": 5, "impact": 5}, setup.engineer)
    assert setup.lines()[-1] == "changed the severity of T1 from Low to Critical"


def test_a_decision_is_logged_with_its_reason(setup):
    threat = setup.threat()
    values = {"triage_status": "accept", "decision_rationale": "Internal only"}
    edit_threat(threat, values, setup.engineer)
    assert setup.lines()[-1] == "triaged T1 Accept: Internal only"
    edit_threat(threat, {"decision_rationale": "Low value"}, setup.engineer)
    assert setup.lines()[-1] == "changed the reason for T1: Low value"


def test_a_threat_that_goes_with_its_component_is_logged(setup):
    component = setup.component()
    threat = setup.threat()
    set_targets(threat, [component], whole_system=False)
    setup.call("delete", f"components/{component.pk}/", setup.engineer)
    assert not setup.model.threats.exists()
    change = setup.model.changes.first()
    assert change.summary == (
        "deleted T1 Tampering, with the part of the diagram it applied to"
    )
    assert change.actor == setup.engineer.user


def test_ids_of_another_model_are_neither_told_nor_logged(setup):
    component = setup.component()
    set_targets(setup.threat(), [component], whole_system=False)
    other = ThreatModel.objects.create(portfolio_item=setup.api, name="Other")
    before = setup.lines()
    told = before_deleting_rows(other.pk, setup.engineer, component_ids=[component.pk])
    assert told["deleted_threats"] == []
    assert setup.lines() == before


def test_a_control_keeps_status_changes_and_not_rewording(setup):
    control = setup.control()
    services.update_control(control, {"description": "More"}, setup.engineer)
    services.change_status(control, "implemented", setup.engineer)
    kinds = control.activity.order_by("id").values_list("kind", flat=True)
    assert list(kinds) == ["created", "status-changed"]


def test_who_deleted_a_control_or_a_risk_outlives_it(setup):
    control = setup.control()
    name = f"{control.display_number} {control.name}"
    setup.call("delete", f"controls/{control.pk}/", setup.engineer, 204)
    row = AccessChange.objects.get(kind="control")
    assert (row.before, row.changed_by) == ({"name": name}, setup.engineer.user)

    risk = setup.risk()
    setup.call("delete", f"risks/{risk['id']}/", status=204)
    row = AccessChange.objects.get(kind="risk")
    assert (row.before, row.portfolio_item) == ({"name": risk["name"]}, setup.api)
    assert row.changed_by == setup.grc.user


def test_a_risk_keeps_ratings_and_not_rewording(setup):
    risk = setup.risk()
    url = f"risks/{risk['id']}/"
    setup.call("patch", url, statement="Other words")
    setup.call("patch", url, target_level="low")
    edits = ActivityEntry.objects.filter(risk_id=risk["id"], kind="edited")
    assert [list(row.details) for row in edits] == [["target_level"]]
