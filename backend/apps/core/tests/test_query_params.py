"""What an address reads from its query string is in the API schema, and a wrong
value never ends in a server error (#266, #261)."""

import re
from unittest import mock

import pytest
from drf_spectacular.generators import SchemaGenerator
from rest_framework.request import Request
from rest_framework.test import APIClient

from apps.organizations.models import User
from apps.organizations.testing import add_to_unit

from .test_write_scope import world  # noqa: F401

pytestmark = pytest.mark.django_db


class _Recorder(dict):
    """A query string that remembers which options were asked for."""

    def __init__(self, values, asked):
        super().__init__(values)
        self.asked = asked

    def get(self, name, default=None):
        self.asked.add(name)
        return super().get(name, default)


@pytest.fixture(scope="module")
def paths():
    return SchemaGenerator().get_schema(public=True)["paths"]


def documented(operation) -> set[str]:
    return {
        parameter["name"]
        for parameter in operation.get("parameters", [])
        if parameter["in"] == "query"
    }


def address(path, side) -> str:
    """The path with a real threat model, and row 1 of anything else."""
    path = path.replace("/threat-models/{id}/", f"/threat-models/{side.model.pk}/")
    path = path.replace("{threat_model_pk}", str(side.model.pk))
    return re.sub(r"{\w+}", "1", path)


def clients(world):  # noqa: F811
    admin = User.objects.create_user("admin@example.com", "x")
    add_to_unit(world.mine.unit, admin, is_admin=True)
    for user in (world.engineer, admin):
        client = APIClient(raise_request_exception=False)
        client.force_authenticate(user)
        yield client


def test_a_wrong_value_is_never_a_server_error(world, paths):  # noqa: F811
    failed = []
    for client in clients(world):
        for path, operations in paths.items():
            if "get" not in operations:
                continue
            for name in documented(operations["get"]):
                for value in ("abc", "9" * 30):
                    answer = client.get(address(path, world.mine), {name: value})
                    if answer.status_code >= 500:
                        failed.append(f"{path}?{name}={value}")
    assert not failed, "\n".join(failed)


def test_every_option_a_list_reads_is_documented(world, paths):  # noqa: F811
    missing = set()
    for client in clients(world):
        for path, operations in paths.items():
            # One record's address reads the options of its list without needing them.
            if "get" not in operations or re.search(r"{(id|number)}", path):
                continue
            asked = set()
            with mock.patch.object(
                Request,
                "query_params",
                property(lambda request, asked=asked: _Recorder({}, asked)),
            ):
                client.get(address(path, world.mine))
            # DRF's own, for choosing a format.
            for name in asked - documented(operations["get"]) - {"format"}:
                missing.add(f"{path}?{name}")
    assert not missing, "\n".join(sorted(missing))


@pytest.mark.parametrize(
    ("address", "name"),
    [
        ("/api/zones/", "threat_model"),
        ("/api/diagrams/", "blueprint"),
        ("/api/diagrams/ai-availability/", "threat_model_id"),
        ("/api/threats/suggested/", "threat_model"),
        ("/api/item-frameworks/size/", "portfolio_item"),
    ],
)
def test_an_id_that_is_no_number_is_a_bad_request(world, address, name):  # noqa: F811
    client = APIClient()
    client.force_authenticate(world.engineer)
    answer = client.get(address, {name: "abc"})
    assert answer.status_code == 400
    [message] = answer.json().values()
    assert message == ["Must be a number."]


@pytest.mark.parametrize("wrong", ["abc", True, [1], {"id": 1}])
def test_the_same_goes_for_an_id_in_a_body(world, wrong):  # noqa: F811
    client = APIClient()
    client.force_authenticate(world.engineer)
    model = f"/api/threat-models/{world.mine.model.pk}"
    for address, name in (
        ("/api/diagrams/", "threatModelId"),
        ("/api/diagrams/", "blueprintId"),
        ("/api/diagrams/generate-dfd/", "threatModelId"),
        (f"{model}/add_referenced_model/", "targetModelId"),
        (f"{model}/remove_referenced_model/", "targetModelId"),
    ):
        answer = client.post(address, {name: wrong}, format="json")
        assert answer.status_code == 400, address
        assert answer.json()[name] == ["Must be a number."]
