"""Blueprints: one per model from the start, never none, rows stay inside one."""

import pytest
from django.db import IntegrityError, transaction

from apps.diagrams.models import DFD
from apps.systems.models import Flow, OrgsystemComponent, Zone
from apps.threat_models.models import Blueprint, OutOfScopeItem
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return ThreatSetup()


def base(model):
    return f"threat-models/{model.pk}/blueprints/"


def test_a_new_model_has_a_blueprint_that_follows_its_name(setup):
    model, blueprint = setup.model, setup.blueprint
    assert blueprint.name == model.name
    model.name = "Renamed"
    model.save()
    blueprint.refresh_from_db()
    assert blueprint.name == "Renamed"
    blueprint.name = "Own name"
    blueprint.save()
    model.name = "Again"
    model.save()
    blueprint.refresh_from_db()
    assert blueprint.name == "Own name"


def test_one_primary_diagram_per_blueprint(setup):
    DFD.objects.create(blueprint=setup.blueprint, name="A", is_primary=True)
    with pytest.raises(IntegrityError), transaction.atomic():
        DFD.objects.create(blueprint=setup.blueprint, name="B", is_primary=True)


def test_blueprints_are_added_changed_and_listed(setup):
    added = setup.call(
        "post", base(setup.model), status=201, data={"name": "Deployment"}
    )
    url = f"{base(setup.model)}{added['id']}/"
    setup.call("patch", url, data={"description": "Racks"})
    setup.call("patch", url, status=400, data={"model_types": ["nonsense"]})
    assert [row["name"] for row in setup.call("get", base(setup.model))] == [
        setup.blueprint.name,
        "Deployment",
    ]
    detail = setup.call("get", f"threat-models/{setup.model.pk}/")
    assert len(detail["blueprints"]) == 2


def test_deleting_says_what_goes_and_the_last_one_stays(setup):
    last = f"{base(setup.model)}{setup.blueprint.pk}/"
    setup.call("delete", last, status=400)
    setup.call("post", base(setup.model), status=201, data={"name": "Second"})
    setup.add_threat(
        whole_system=False, targets=[{"type": "component", "id": setup.web.pk}]
    )
    preview = setup.call("get", f"{last}delete_preview/")
    assert (preview["components"], preview["flows"]) == (2, 1)
    assert (preview["threats_deleted"], preview["is_last"]) == (1, False)
    told = setup.call("delete", last)
    assert told["deleted_threats"] == ["T1 Tampering"]
    assert not OrgsystemComponent.objects.filter(pk=setup.web.pk).exists()


def test_who_may(setup):
    reader = setup.person("reader", "auditor")
    setup.call("post", base(setup.model), reader, 403, {"name": "X"})
    setup.call("get", base(setup.model), reader)
    outsider = setup.outsider()
    setup.call("get", base(setup.model), outsider, 404)
    setup.call("post", base(setup.model), outsider, 404, {"name": "X"})
    url = f"{base(setup.model)}{setup.blueprint.pk}/"
    setup.call("patch", url, outsider, 404, {"name": "X"})
    assert Blueprint.objects.filter(threat_model=setup.model).count() == 1


def test_rows_cannot_reach_into_another_blueprint(setup):
    other = Blueprint.objects.create(threat_model=setup.model, name="Other")
    zone = Zone.objects.create(blueprint=other, name="Zone")
    away = OrgsystemComponent.objects.create(blueprint=other, name="Away")
    setup.call(
        "patch", f"components/{setup.web.pk}/", status=400, data={"zone": zone.pk}
    )
    setup.call(
        "post",
        "flows/",
        status=400,
        data={"source_component": setup.web.pk, "dest_component": away.pk},
    )
    assert not Flow.objects.filter(dest_component=away).exists()


def test_an_out_of_scope_item_gets_the_first_blueprint(setup):
    url = f"threat-models/{setup.model.pk}/out-of-scope-items/"
    item = setup.call("post", url, status=201, data={"name": "Billing"})
    assert OutOfScopeItem.objects.get(pk=item["id"]).blueprint == setup.blueprint
    setup.call(
        "post",
        url,
        status=400,
        data={"name": "X", "blueprint": setup.other_model.default_blueprint.pk},
    )
