"""Relationships between threat models, through the API."""

import pytest

from apps.organizations.models import User
from apps.organizations.testing import add_to_unit, make_item, make_unit, root_unit
from apps.threat_models.models import ThreatModel
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return ThreatSetup()


def relate(setup, source, target, kind=None, actor=None, status=200, verb="add"):
    body = {"target_model_id": target.pk}
    if kind:
        body["relation_type"] = kind
    url = f"threat-models/{source.pk}/{verb}_referenced_model/"
    return setup.call("post", url, actor, status, body)


def related(setup, model, actor=None):
    detail = setup.call("get", f"threat-models/{model.pk}/", actor)
    return [
        (row["relation_type"], row["direction"], row["model"]["name"])
        for row in detail["related_models"]
    ]


def test_the_types_and_their_rules(setup):
    first, second = setup.model, setup.other_model
    third = ThreatModel.objects.create(portfolio_item=setup.api, name="Third")
    added = relate(setup, first, second)
    assert added["relationship"]["relation_type"] == "related-to"
    assert relate(setup, second, first, "related-to")["created"] is False
    assert related(setup, second) == [("related-to", "incoming", first.name)]

    relate(setup, first, second, "superseded-by")
    relate(setup, second, third, "superseded-by")
    relate(setup, third, first, "superseded-by", status=400)
    relate(setup, first, second, "depends-on")
    relate(setup, second, first, "depends-on")
    relate(setup, first, first, status=400)
    relate(setup, first, second, "cousin-of", status=400)

    relate(setup, first, second, "depends-on", verb="remove")
    relate(setup, first, second, "depends-on", status=404, verb="remove")
    kinds = {(kind, way) for kind, way, _ in related(setup, first)}
    assert kinds == {
        ("related-to", "outgoing"),
        ("superseded-by", "outgoing"),
        ("depends-on", "incoming"),
    }


def test_only_models_the_person_can_open_are_linked_or_named(setup):
    relate(setup, setup.model, setup.other_model)
    reader = setup.person("reader", "auditor")
    relate(setup, setup.model, setup.other_model, actor=reader, status=403)
    outsider = setup.outsider()
    relate(setup, setup.model, setup.other_model, actor=outsider, status=404)

    unit = make_unit(root_unit(setup.organization), "Side")
    person = User.objects.create_user(email="side@example.com", password="x")
    add_to_unit(unit, person)
    item = make_item(setup.wallet, "Side item", owning_org_unit=unit)
    mine = ThreatModel.objects.create(portfolio_item=item, name="Mine")
    relate(setup, mine, setup.model, actor=person, status=404)
    relate(setup, setup.model, mine)
    assert related(setup, mine, person) == []
