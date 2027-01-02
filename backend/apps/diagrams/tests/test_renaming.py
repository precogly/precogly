"""A component, zone or flow renamed outside the diagram has that name on it."""

import pytest

from apps.diagrams.tests.test_diagram_write_checks import DiagramWorld, canvas
from apps.systems.models import Flow, OrgsystemComponent, Zone

pytestmark = pytest.mark.django_db


@pytest.fixture
def world():
    return DiagramWorld()


def drawn(world, side=None):
    side = side or world.mine
    dfd = world.diagram(side)
    dfd.canvas_data = canvas(
        component=side.source.pk, zone=side.zone.pk, flow=side.flow.pk
    )
    dfd.save()
    return dfd


def label(dfd, shape_id):
    dfd.refresh_from_db()
    shapes = dfd.canvas_data["nodes"] + dfd.canvas_data["edges"]
    return next(shape for shape in shapes if shape["id"] == shape_id)["data"]["label"]


@pytest.mark.parametrize(
    ("url", "row", "field", "shape_id", "model"),
    [
        ("components", "source", "name", "a", OrgsystemComponent),
        ("zones", "zone", "name", "z1", Zone),
        ("flows", "flow", "label", "e", Flow),
    ],
)
def test_a_new_name_is_on_the_diagram_and_stays_when_it_is_saved(
    world, url, row, field, shape_id, model
):
    dfd = drawn(world)
    row = getattr(world.mine, row)
    response = world.call("patch", f"{url}/{row.pk}/", {field: "Billing"})
    assert response.status_code == 200, response.data
    assert label(dfd, shape_id) == "Billing"
    assert label(dfd, "b") == "Planted b"

    # What the editor does: open the diagram, and save it as it is.
    saved = world.call("patch", f"diagrams/{dfd.pk}/", {"canvas_data": dfd.canvas_data})
    assert saved.status_code == 200, saved.data
    assert getattr(model.objects.get(pk=row.pk), field) == "Billing"


def test_a_flow_can_lose_its_name(world):
    dfd = drawn(world)
    world.call("patch", f"flows/{world.mine.flow.pk}/", {"label": "Orders"})
    response = world.call("patch", f"flows/{world.mine.flow.pk}/", {"label": ""})
    assert response.status_code == 200, response.data
    assert label(dfd, "e") == ""


def test_another_change_leaves_the_diagram_alone(world):
    dfd = drawn(world)
    before = dfd.updated_at
    world.call("patch", f"zones/{world.mine.zone.pk}/", {"description": "Inside"})
    dfd.refresh_from_db()
    assert dfd.updated_at == before


def test_diagrams_of_other_models_keep_their_names(world):
    theirs = drawn(world, world.theirs)
    url = f"components/{world.mine.source.pk}/"
    assert world.call("patch", url, {"name": "Billing"}).status_code == 200
    assert label(theirs, "a") == "Planted a"
    refused = world.call(
        "patch", f"components/{world.theirs.source.pk}/", {"name": "Billing"}
    )
    assert refused.status_code == 404
    assert label(theirs, "a") == "Planted a"


def test_a_reader_cannot_rename(world):
    dfd = drawn(world)
    url = f"components/{world.mine.source.pk}/"
    response = world.call("patch", url, {"name": "Billing"}, user=world.reader)
    assert response.status_code == 403
    assert label(dfd, "a") == "Planted a"
