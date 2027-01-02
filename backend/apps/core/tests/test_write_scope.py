"""An id in a request body is checked, not only the id in the address.

An engineer reaches "Mine" and not "Theirs". Nothing of Theirs can be written,
linked to or read by naming its id, and someone who only reads writes nothing.
"""

import pytest
from rest_framework.test import APIClient

from apps.organizations.models import User
from apps.organizations.testing import (
    add_to_unit,
    make_item,
    make_organization,
    make_unit,
    root_item,
    root_unit,
)
from apps.systems.models import (
    BusinessObjective,
    ComponentDataAsset,
    DataAsset,
    Flow,
    FlowAsset,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import (
    Assumption,
    Blueprint,
    OutOfScopeItem,
    ThreatModel,
    ThreatModelRelationship,
)

pytestmark = pytest.mark.django_db


class Side:
    """One item with its OU, a model and one of each structural row."""

    def __init__(self, organization, name):
        self.unit = make_unit(root_unit(organization), name)
        self.item = make_item(root_item(organization), name, self.unit)
        self.model = ThreatModel.objects.create(portfolio_item=self.item, name=name)
        self.blueprint = self.model.default_blueprint
        self.zone = Zone.objects.create(blueprint=self.blueprint, name="Zone")
        self.source, self.destination = (
            OrgsystemComponent.objects.create(blueprint=self.blueprint, name=label)
            for label in ("Source", "Destination")
        )
        self.flow = Flow.objects.create(
            blueprint=self.blueprint,
            source_component=self.source,
            dest_component=self.destination,
        )
        self.asset = DataAsset.objects.create(blueprint=self.blueprint, name="Records")


class World:
    def __init__(self):
        organization = make_organization()
        self.mine = Side(organization, "Mine")
        self.theirs = Side(organization, "Theirs")
        self.engineer = self.person(self.mine.unit, "engineer")
        self.reader = self.person(self.mine.unit, "auditor")
        self.stranger = self.person(self.theirs.unit, "engineer")

    @staticmethod
    def person(unit, preset):
        user = User.objects.create_user(f"{unit.name}-{preset}@example.com", "x")
        add_to_unit(unit, user, preset)
        return user

    def call(self, method, url, body=None, user=None):
        client = APIClient()
        client.force_authenticate(user or self.engineer)
        return getattr(client, method)(f"/api/{url}", body, format="json")


@pytest.fixture
def world():
    return World()


def new_rows(side):
    """What can be posted into a side, by address."""
    return {
        "zones/": {"blueprint": side.blueprint.pk, "name": "Planted"},
        "components/": {"blueprint": side.blueprint.pk, "name": "Planted"},
        "data-assets/": {
            "blueprint": side.blueprint.pk,
            "name": "Planted",
            "classification": "confidential",
        },
        "boundaries/": {
            "blueprint": side.blueprint.pk,
            "zone_a": side.zone.pk,
            "zone_b": side.zone.pk,
        },
        "flows/": {
            "source_component": side.source.pk,
            "dest_component": side.destination.pk,
        },
        "component-data-assets/": {
            "component": side.source.pk,
            "data_asset": side.asset.pk,
            "data_state": "at_rest",
        },
        "flow-assets/": {
            "flow": side.flow.pk,
            "data_asset": side.asset.pk,
            "protection_method": "none",
        },
    }


def counts():
    return [
        model.objects.count()
        for model in (
            Zone,
            OrgsystemComponent,
            DataAsset,
            Flow,
            ComponentDataAsset,
            FlowAsset,
        )
    ]


def test_rows_go_into_a_model_the_person_writes(world):
    for url, body in new_rows(world.mine).items():
        if url == "boundaries/":
            continue
        response = world.call("post", url, body)
        assert response.status_code == 201, (url, response.data)


def test_nothing_is_made_in_a_model_out_of_reach_or_only_read(world):
    before = counts()
    for url, body in new_rows(world.theirs).items():
        assert world.call("post", url, body).status_code == 404, url
    for url, body in new_rows(world.mine).items():
        status = world.call("post", url, body, user=world.reader).status_code
        assert status == 403, url
    assert counts() == before


def test_rows_do_not_move_or_point_across_models(world):
    mine, theirs = world.mine, world.theirs
    second = Blueprint.objects.create(threat_model=mine.model, name="Second")
    elsewhere = DataAsset.objects.create(blueprint=second, name="Elsewhere")
    cases = [
        ("patch", f"zones/{mine.zone.pk}/", {"blueprint": theirs.blueprint.pk}),
        ("patch", f"zones/{mine.zone.pk}/", {"parent": theirs.zone.pk}),
        ("patch", f"components/{mine.source.pk}/", {"blueprint": second.pk}),
        ("patch", f"components/{mine.source.pk}/", {"zone": theirs.zone.pk}),
        ("patch", f"components/{mine.source.pk}/", {"portfolio_item": theirs.item.pk}),
        ("patch", f"flows/{mine.flow.pk}/", {"dest_component": theirs.source.pk}),
        (
            "post",
            "component-data-assets/",
            {
                "component": mine.source.pk,
                "data_asset": elsewhere.pk,
                "data_state": "at_rest",
            },
        ),
    ]
    for method, url, body in cases:
        response = world.call(method, url, body)
        assert response.status_code in (400, 404), (url, body, response.data)


def test_nested_rows_keep_to_their_model(world):
    mine, theirs = world.mine, world.theirs
    base = f"threat-models/{mine.model.pk}"
    for url, body in (
        ("assumptions", {"description": "A", "blueprint": theirs.blueprint.pk}),
        ("assumptions", {"description": "A", "component_ids": [theirs.source.pk]}),
        ("use-cases", {"name": "U", "component_ids": [theirs.source.pk]}),
        ("abuse-cases", {"name": "A", "flow_ids": [theirs.flow.pk]}),
        ("out-of-scope-items", {"name": "O", "blueprint": theirs.blueprint.pk}),
    ):
        response = world.call("post", f"{base}/{url}/", body)
        assert response.status_code == 400, (url, response.data)
    for route in ("assumptions", "use-cases", "abuse-cases", "blueprints"):
        response = world.call("get", f"{base}/{route}/", user=world.stranger)
        assert response.status_code == 404, route


def test_an_out_of_scope_item_cannot_be_moved_to_another_model(world):
    row = OutOfScopeItem.objects.create(blueprint=world.mine.blueprint, name="O")
    response = world.call(
        "patch",
        f"threat-models/{world.mine.model.pk}/out-of-scope-items/{row.pk}/",
        {"blueprint": world.theirs.blueprint.pk},
    )
    assert response.status_code == 400
    row.refresh_from_db()
    assert row.blueprint == world.mine.blueprint


def test_an_owner_must_reach_the_item(world):
    base = f"threat-models/{world.mine.model.pk}"
    for url, body in (
        (f"{base}/assumptions/", {"description": "A"}),
        ("business-objectives/", {"portfolio_item": world.mine.item.pk, "name": "R"}),
    ):
        refused = world.call("post", url, {**body, "owner": world.stranger.pk})
        assert refused.status_code == 400, (url, refused.data)
        assert world.stranger.email not in refused.content.decode()
        accepted = world.call("post", url, {**body, "owner": world.reader.pk})
        assert accepted.status_code == 201, (url, accepted.data)
    assert Assumption.objects.count() == BusinessObjective.objects.count() == 1


def test_a_threat_model_is_created_only_where_the_person_writes(world):
    def create(item, **more):
        return world.call(
            "post",
            "threat-models/",
            {"name": "New", "portfolio_item": item.pk, **more},
        )

    assert create(world.theirs.item).status_code == 404
    hidden = create(world.mine.item, referenced_model_ids=[world.theirs.model.pk])
    assert hidden.status_code == 400
    assert not ThreatModel.objects.filter(name="New").exists()
    made = create(world.mine.item, referenced_model_ids=[world.mine.model.pk])
    assert made.status_code == 201, made.data
    assert ThreatModelRelationship.objects.count() == 1

    world.call(
        "patch",
        f"threat-models/{world.mine.model.pk}/",
        {"portfolio_item": world.theirs.item.pk},
    )
    world.mine.model.refresh_from_db()
    assert world.mine.model.portfolio_item == world.mine.item

    linked = world.call(
        "post",
        f"threat-models/{world.mine.model.pk}/add_referenced_model/",
        {"target_model_id": world.theirs.model.pk},
    )
    assert linked.status_code == 404
