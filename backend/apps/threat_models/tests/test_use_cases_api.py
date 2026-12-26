"""Use cases and abuse cases, with their links."""

import pytest

from apps.systems.models import BusinessObjective
from apps.threats.models import InstanceThreat, ThreatPersona
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return ThreatSetup()


def use_cases(setup):
    return f"threat-models/{setup.model.pk}/use-cases/"


def abuse_cases(setup):
    return f"threat-models/{setup.model.pk}/abuse-cases/"


def ids(rows):
    return [row["id"] for row in rows]


def test_links_are_replaced_only_when_sent(setup):
    objective = BusinessObjective.objects.create(
        portfolio_item=setup.wallet, name="Uptime"
    )
    case = setup.call("post", use_cases(setup), status=201, data={"name": "Pay"})
    url = f"{use_cases(setup)}{case['id']}/"
    linked = setup.call(
        "patch",
        url,
        data={
            "component_ids": [setup.web.pk],
            "flow_ids": [setup.flow.pk],
            "business_objective_ids": [objective.pk],
        },
    )
    assert ids(linked["components"]) == [setup.web.pk]
    assert ids(linked["flows"]) == [setup.flow.pk]
    assert ids(linked["business_objectives"]) == [objective.pk]
    kept = setup.call("patch", url, data={"description": "More"})
    assert ids(kept["components"]) == [setup.web.pk]
    assert setup.call("patch", url, data={"component_ids": []})["components"] == []
    setup.call("patch", url, status=400, data={"component_ids": [setup.foreign.pk]})


def test_an_abuse_case_links_only_rows_of_its_model(setup):
    case = setup.call("post", use_cases(setup), status=201, data={"name": "Pay"})
    threat = setup.add_threat()
    abuser = ThreatPersona.objects.create(
        threat_model=setup.model, name="Thief", symbolic_name="thief"
    )
    stranger = ThreatPersona.objects.create(
        threat_model=setup.other_model, name="Other", symbolic_name="other"
    )
    abuse = setup.call(
        "post",
        abuse_cases(setup),
        status=201,
        data={
            "name": "Steal",
            "use_case_ids": [case["id"]],
            "threat_ids": [threat["id"]],
            "abuser_id": abuser.pk,
        },
    )
    assert abuse["abuser"]["name"] == "Thief"
    assert ids(abuse["threats"]) == [threat["id"]]
    other = InstanceThreat.objects.create(
        threat_model=setup.other_model, number=1, name="Theirs", whole_system=True
    )
    url = f"{abuse_cases(setup)}{abuse['id']}/"
    for body in (
        {"abuser_id": stranger.pk},
        {"threat_ids": [other.pk]},
        {"component_ids": [setup.foreign.pk]},
    ):
        setup.call("patch", url, status=400, data=body)
    setup.call("post", f"{url}link-threat/", status=400, data={"threat_id": other.pk})
    abuser.delete()
    setup.call("delete", f"threats/{threat['id']}/")
    left = setup.call("get", url)
    assert (left["abuser"], left["threats"]) == (None, [])


def test_who_may(setup):
    case = setup.call("post", abuse_cases(setup), status=201, data={"name": "Steal"})
    threat = setup.add_threat()
    reader = setup.person("reader", "auditor")
    outsider = setup.outsider()
    url = f"{abuse_cases(setup)}{case['id']}/"
    for actor, refused in ((reader, 403), (outsider, 404)):
        setup.call("post", use_cases(setup), actor, refused, {"name": "X"})
        setup.call("patch", url, actor, refused, {"name": "X"})
        setup.call("delete", url, actor, refused)
        setup.call(
            "post", f"{url}link-threat/", actor, refused, {"threat_id": threat["id"]}
        )
    setup.call("get", abuse_cases(setup), outsider, 404)
