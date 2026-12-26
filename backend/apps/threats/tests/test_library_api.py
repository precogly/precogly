"""The threat and countermeasure library: listing, search and query count."""

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.organizations.models import User
from apps.packs.models import LibraryPack
from apps.packs.placement import set_pack
from apps.threats.models import (
    CountermeasureLibrary,
    ExternalTaxonomy,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatLibraryTaxonomyEntry,
)

from .test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def client():
    client = APIClient()
    client.force_authenticate(User.objects.create_user("u@example.com", "x"))
    return client


@pytest.fixture
def pack():
    return LibraryPack.objects.create(slug="core", name="Core", version="1")


def threat(pack, slug, entries=(), **values):
    row = ThreatLibrary.objects.create(
        source_pack=pack, slug=slug, name=values.pop("name", slug), **values
    )
    for entry in entries:
        ThreatLibraryTaxonomyEntry.objects.create(
            source_pack=pack, threat_library=row, taxonomy_entry=entry
        )
    return row


def cwe(pack, code, title):
    taxonomy, _ = ExternalTaxonomy.objects.get_or_create(
        source_pack=pack, slug="cwe", defaults={"name": "CWE"}
    )
    return TaxonomyEntry.objects.create(
        taxonomy=taxonomy, external_id=code, title=title
    )


def names(client, url, **params):
    response = client.get(f"/api/{url}/", params)
    assert response.status_code == 200, response.data
    return [row["name"] for row in response.data]


def test_search_covers_name_description_and_taxonomy_and_lists_once(client, pack):
    injection = cwe(pack, "CWE-89", "SQL injection weakness")
    second = cwe(pack, "CWE-943", "Query injection weakness")
    threat(pack, "queries", [injection, second], name="Database theft")
    threat(pack, "noise", description="A loud neighbour")
    for search in ("cwe-89", "weakness", "database"):
        assert names(client, "threat-library", search=search) == ["Database theft"]
    assert names(client, "threat-library", search="neighbour") == ["noise"]


def test_the_list_costs_the_same_for_one_threat_or_many(client, pack):
    def queries():
        with CaptureQueriesContext(connection) as captured:
            names(client, "threat-library")
        return len(captured)

    threat(pack, "one", [cwe(pack, "CWE-1", "One")])
    before = queries()
    for number in range(2, 6):
        threat(pack, f"t{number}", [cwe(pack, f"CWE-{number}", "More")])
    assert queries() == before


def test_countermeasures_give_and_search_their_description(client, pack):
    CountermeasureLibrary.objects.create(
        source_pack=pack, slug="tls", name="TLS", description="Encrypt the wire"
    )
    response = client.get("/api/countermeasure-library/", {"search": "wire"})
    assert [row["description"] for row in response.data] == ["Encrypt the wire"]


def test_with_a_threat_model_only_the_items_packs_are_listed(pack):
    setup = ThreatSetup()
    other = LibraryPack.objects.create(slug="other", name="Other", version="1")
    threat(pack, "set-here")
    threat(other, "not-set")
    set_pack(setup.wallet, pack, setup.reviewer.user)
    url = f"threat-library/?threat_model={setup.model.pk}"
    assert [row["name"] for row in setup.call("get", url)] == ["set-here"]
    setup.call("get", url, setup.outsider(), 404)
