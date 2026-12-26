"""Assumptions of a blueprint, and the methodologies of a model."""

import pytest

from apps.threat_models.models import Assumption, Blueprint
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return ThreatSetup()


def test_an_assumption_links_components_of_its_blueprint(setup):
    url = f"threat-models/{setup.model.pk}/assumptions/"
    added = setup.call(
        "post",
        url,
        status=201,
        data={"description": "TLS ends at the edge", "component_ids": [setup.web.pk]},
    )
    assert added["blueprint"] == setup.blueprint.pk
    assert [row["name"] for row in added["components"]] == ["Web"]
    one = f"{url}{added['id']}/"
    setup.call("patch", one, status=400, data={"component_ids": [setup.foreign.pk]})
    second = Blueprint.objects.create(threat_model=setup.model, name="Second")
    setup.call("patch", one, status=400, data={"blueprint": second.pk})
    setup.call("patch", one, data={"blueprint": second.pk, "component_ids": []})

    reader = setup.person("reader", "auditor")
    setup.call("patch", one, reader, 403, {"description": "x"})
    setup.call("delete", one, setup.outsider(), 404)
    assert Assumption.objects.get().blueprint == second


def test_methodologies_are_names_without_doubles(setup):
    url = f"threat-models/{setup.model.pk}/"
    changed = setup.call(
        "patch", url, data={"methodologies": ["STRIDE", " STRIDE ", "Ours"]}
    )
    assert changed["methodologies"] == ["STRIDE", "Ours"]
    setup.call("patch", url, status=400, data={"methodologies": [""]})
    setup.call("patch", url, status=400, data={"methodologies": "STRIDE"})
