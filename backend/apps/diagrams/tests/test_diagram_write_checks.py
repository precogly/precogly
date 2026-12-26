"""Every id in a diagram request is checked: the ones in the address, the ones
in the body and the ones inside the canvas."""

import pytest

from apps.core.tests.test_write_scope import World
from apps.diagrams.models import DFD
from apps.systems.models import Boundary, Flow, OrgsystemComponent, Zone

pytestmark = pytest.mark.django_db


class DiagramWorld(World):
    def __init__(self):
        super().__init__()
        self.theirs_boundary = Boundary.objects.create(
            blueprint=self.theirs.blueprint,
            zone_a=self.theirs.zone,
            zone_b=self.theirs.zone,
            label="Their edge",
        )

    def diagram(self, side=None):
        return DFD.objects.create(
            blueprint=(side or self.mine).blueprint, name="D", is_primary=True
        )


@pytest.fixture
def world():
    return DiagramWorld()


def canvas(*, component=None, zone=None, flow=None, boundary=None, item=None):
    def node(node_id, node_type, **data):
        return {
            "id": node_id,
            "type": node_type,
            "position": {"x": 0, "y": 0},
            "data": {"label": f"Planted {node_id}", **data},
        }

    return {
        "nodes": [
            node("z1", "trustZone", **({"trust_zone_id": zone} if zone else {})),
            node("z2", "trustZone"),
            node("a", "process", **({"component_id": component} if component else {})),
            node("b", "process"),
            node("s", "systemScope", **({"portfolio_item_id": item} if item else {})),
        ],
        "edges": [
            {
                "id": "e",
                "type": "dataFlow",
                "source": "a",
                "target": "b",
                "data": {"label": "Planted", **({"dataflow_id": flow} if flow else {})},
            },
            {
                "id": "t",
                "type": "trustBoundary",
                "source": "z1",
                "target": "z2",
                "data": {
                    "label": "Planted",
                    **({"trust_boundary_id": boundary} if boundary else {}),
                },
            },
        ],
    }


def rows_of(side):
    return [
        list(model.objects.filter(blueprint=side.blueprint).order_by("pk").values())
        for model in (OrgsystemComponent, Zone, Flow, Boundary)
    ]


def test_ids_of_another_model_inside_a_canvas_are_never_written(world):
    dfd = world.diagram()
    before = rows_of(world.theirs)
    body = {
        "canvas_data": canvas(
            component=world.theirs.source.pk,
            zone=world.theirs.zone.pk,
            flow=world.theirs.flow.pk,
            boundary=world.theirs_boundary.pk,
            item=world.theirs.item.pk,
        )
    }
    response = world.call("patch", f"diagrams/{dfd.pk}/", body)
    assert response.status_code == 200, response.data
    assert rows_of(world.theirs) == before
    scope = OrgsystemComponent.objects.get(
        blueprint=world.mine.blueprint, name="Planted s"
    )
    assert scope.portfolio_item is None
    # Taking the nodes off again deletes only this model's rows.
    world.call(
        "patch", f"diagrams/{dfd.pk}/", {"canvas_data": {"nodes": [], "edges": []}}
    )
    assert rows_of(world.theirs) == before


def test_the_delete_preview_names_only_this_models_components(world):
    dfd = world.diagram()
    # Files and older rows can hold any id, so the canvas is written directly.
    dfd.canvas_data = {
        "nodes": [
            {"id": str(side.source.pk), "data": {"component_id": side.source.pk}}
            for side in (world.mine, world.theirs)
        ]
    }
    dfd.save()
    preview = world.call("get", f"diagrams/{dfd.pk}/delete_preview/").data
    named = [component["id"] for component in preview["orphaned_components"]]
    assert named == [world.mine.source.pk]


def test_who_may_draw(world):
    dfd = world.diagram()
    their_dfd = world.diagram(world.theirs)
    body = {"canvas_data": canvas()}
    assert world.call("patch", f"diagrams/{their_dfd.pk}/", body).status_code == 404
    assert world.call("delete", f"diagrams/{their_dfd.pk}/").status_code == 404
    reading = world.call("patch", f"diagrams/{dfd.pk}/", body, user=world.reader)
    assert reading.status_code == 403
    assert (
        world.call("get", f"diagrams/{dfd.pk}/", user=world.reader).status_code == 200
    )


def test_a_new_diagram_goes_only_into_a_model_the_person_writes(world):
    for name, side in (("blueprint_id", "blueprint"), ("threat_model_id", "model")):
        refused = world.call(
            "post",
            "diagrams/",
            {name: getattr(world.theirs, side).pk, "name": "Planted"},
        )
        assert refused.status_code == 404, name
        reading = world.call(
            "post",
            "diagrams/",
            {name: getattr(world.mine, side).pk, "name": "Planted"},
            user=world.reader,
        )
        assert reading.status_code == 403, name
    assert not DFD.objects.exists()
    made = world.call(
        "post", "diagrams/", {"threat_model_id": world.mine.model.pk, "name": "D"}
    )
    assert made.status_code == 201, made.data
    assert DFD.objects.get().is_primary


@pytest.mark.parametrize("action", ["generate-dfd", "analyze-image"])
def test_running_a_model_needs_write(world, action):
    from django.core.files.uploadedfile import SimpleUploadedFile
    from rest_framework.test import APIClient

    client = APIClient()
    client.force_authenticate(world.reader)
    body = {"threat_model_id": world.mine.model.pk, "app_name": "A"}
    if action == "generate-dfd":
        body["analysis"] = {"components": []}
        response = client.post(f"/api/diagrams/{action}/", body, format="json")
    else:
        body["image"] = SimpleUploadedFile("a.png", b"x", content_type="image/png")
        response = client.post(f"/api/diagrams/{action}/", body, format="multipart")
    assert response.status_code == 403, response.data
