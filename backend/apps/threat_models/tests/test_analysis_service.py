"""The threat list of the diagram: every threat once, placed on the canvas."""

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.controls.services import link_control
from apps.diagrams.models import DFD
from apps.threats.models import InstanceThreat
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


def analysis(setup):
    return setup.call("get", f"threat-models/{setup.model.pk}/threats/")


def test_targets_are_placed_and_controls_come_with_the_threat():
    setup = ThreatSetup()
    DFD.objects.create(
        blueprint=setup.blueprint,
        name="Main",
        canvas_data={
            "nodes": [{"id": "n1", "data": {"component_id": setup.web.pk}}],
            "edges": [{"id": "e1", "data": {"dataflow_id": setup.flow.pk}}],
        },
    )
    threat = setup.add_threat(
        whole_system=False,
        targets=[
            {"type": "component", "id": setup.web.pk},
            {"type": "component", "id": setup.database.pk},
            {"type": "flow", "id": setup.flow.pk},
        ],
    )
    link_control(
        InstanceThreat.objects.get(pk=threat["id"]), setup.control(), setup.engineer
    )

    result = analysis(setup)

    (row,) = result["threats"]
    placed = {
        target["name"]: (target["node_id"], target["edge_id"])
        for target in row["targets"]
    }
    assert placed == {
        "Web": ("n1", None),
        "Database": (f"analysis-{setup.database.pk}", None),
        "Query": (None, "e1"),
    }
    assert [link["control"]["name"] for link in row["controls"]] == ["TLS"]
    assert result["total_count"] == 1
    assert set(result["node_component_map"]) == {
        "n1",
        f"analysis-{setup.database.pk}",
    }
    setup.call("get", f"threat-models/{setup.model.pk}/threats/", setup.outsider(), 404)


def test_more_threats_cost_no_more_queries():
    setup = ThreatSetup()

    def add():
        threat = setup.add_threat(
            whole_system=False, targets=[{"type": "component", "id": setup.web.pk}]
        )
        control = setup.control(name=f"Control {threat['number']}")
        link_control(
            InstanceThreat.objects.get(pk=threat["id"]), control, setup.engineer
        )

    def queries():
        with CaptureQueriesContext(connection) as captured:
            analysis(setup)
        return len(captured)

    add()
    before = queries()
    for _ in range(3):
        add()
    assert queries() == before
