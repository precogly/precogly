"""Roll-up: a parent adds up what is under it, each thing once."""

import pytest

from apps.controls import requirements
from apps.controls.services import link_control
from apps.risks.tests.test_risk_api import RiskSetup
from apps.systems.models import PortfolioItem
from apps.threat_models.models import ThreatModel
from apps.threats.services import create_threat, edit_threat

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return RiskSetup()


def figures(setup, item, actor=None):
    found = setup.call("get", "portfolio-items/figures/", actor or setup.reviewer)
    return found["items"][str(item.pk)]


def test_a_shared_control_counts_once_at_its_owner(setup):
    shared = setup.control(item=setup.wallet, status="implemented")
    link_control(setup.threat(), shared, setup.engineer)
    setup.prove(control=shared, item=setup.wallet)
    setup.control(item=setup.app, status="planned", name="Other")
    setup.control(item=setup.app, status="recommended", name="Advice")
    total = figures(setup, setup.wallet)["total"]["controls"]
    assert (total["total"], total["verified"], total["not_checked"]) == (2, 1, 1)
    assert figures(setup, setup.api)["total"]["controls"]["total"] == 0
    assert figures(setup, setup.root)["children_with_work"] == 3


def test_set_aside_threats_are_left_out_but_shown(setup):
    setup.threat(name="Open")
    aside = setup.threat(name="Accepted", severity="high")
    edit_threat(
        aside,
        {"triage_status": "accept", "decision_rationale": "Small"},
        setup.engineer,
    )
    threats = figures(setup, setup.root)["total"]["threats"]
    assert (threats["total"], threats["exposed"]) == (1, 1)
    assert (threats["set_aside"], threats["set_aside_high"]) == (1, 1)


def test_a_retired_model_counts_nowhere(setup):
    setup.threat()
    other = ThreatModel.objects.create(portfolio_item=setup.api, name="Second")
    create_threat(other, setup.engineer, name="Second threat", whole_system=True)
    assert figures(setup, setup.root)["total"]["threats"]["total"] == 2
    setup.call("post", f"threat-models/{other.pk}/retire/", setup.engineer)
    assert figures(setup, setup.root)["total"]["threats"]["total"] == 1


def test_a_grouping_item_does_not_count_requirements_itself(setup):
    setup.framework_requirement(item=setup.wallet)
    counted = figures(setup, setup.wallet)["total"]["requirements"]
    # API and App, not Wallet, which has no work of its own.
    assert (counted["total"], counted["no_control"]) == (2, 2)
    setup.control(item=setup.wallet)
    assert figures(setup, setup.wallet)["total"]["requirements"]["total"] == 3


def test_levels_hide_the_areas_a_person_cannot_read(setup):
    shown = figures(setup, setup.api, setup.grc)
    assert shown["total"]["threats"] is not None
    blind = setup.person("blind", "engineer")
    blind.user.memberships.update(verifications_level=0)
    shown = figures(setup, setup.api, blind)
    assert shown["total"]["controls"] is None and shown["total"]["threats"]


def test_what_waits_for_me_follows_the_approve_level(setup):
    control = setup.control(status="implemented")
    from apps.controls import evidence

    evidence.add_evidence(
        setup.api, setup.engineer, text="Scan", controls=[control], requirements=[]
    )
    waiting = setup.call("get", "portfolio-items/figures/", setup.reviewer)
    assert waiting["waiting_for_me"]["evidence"] == [setup.api.pk]
    waiting = setup.call("get", "portfolio-items/figures/", setup.engineer)
    assert waiting["waiting_for_me"]["evidence"] == []


def test_overview_names_the_failing_control_and_the_failed_requirement(setup):
    control = setup.control(status="implemented", name="Key rotation")
    setup.prove(control=control, outcome="fail")
    written = requirements.write_requirement(
        setup.api, setup.engineer, name="Encrypt backups"
    )
    setup.prove(requirement=written, outcome="fail")
    overview = setup.call("get", f"portfolio-items/{setup.wallet.pk}/overview/")
    messages = [row["message"] for row in overview["needs_attention"]]
    assert any("Key rotation" in message for message in messages)
    assert any("Encrypt backups failed its test" in message for message in messages)
    assert {row["name"] for row in overview["children"]} == {"Wallet API", "Mobile app"}


def test_overview_and_report_need_access_to_the_item(setup):
    outsider = setup.person("outsider", "security")
    outsider.user.memberships.all().delete()
    for name in ("overview", "report"):
        setup.call("get", f"portfolio-items/{setup.api.pk}/{name}/", outsider, 404)


def test_the_item_report_holds_every_section_the_person_may_see(setup):
    requirement = setup.framework_requirement()
    control = setup.control(status="implemented")
    requirements.link_requirement(requirement, control, setup.api, setup.engineer)
    setup.prove(control=control)
    inherited = setup.control(item=setup.wallet, name="WAF")
    setup.risk()
    setup.submitted()
    url = f"portfolio-items/{setup.api.pk}/report/"
    report = setup.call("get", url)
    controls = {row["name"]: row for row in report["controls"]}
    assert controls["TLS"]["evidence"][0]["outcome"] == "pass"
    assert controls["WAF"]["is_inherited"] and inherited.pk
    assert report["compliance"]["requirements"][0]["status"] == "met"
    assert len(report["risks"]) == 1
    shown = setup.call("get", url, setup.engineer)
    assert shown["risks"] is None and shown["controls"]


def test_the_root_item_is_in_the_figures(setup):
    assert PortfolioItem.objects.get(parent=None).pk == setup.root.pk
    assert figures(setup, setup.root)["has_own_work"] is False
