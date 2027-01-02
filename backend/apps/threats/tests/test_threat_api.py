"""Threats through the API: create, edit, targets, triage, links, and who may."""

import threading

import pytest
from django.db import connection, transaction
from rest_framework.test import APIClient

from apps.controls.models import Control, ControlRequirement, ControlStatus
from apps.controls.services import link_control
from apps.controls.tests.test_control_rules import Setup
from apps.organizations.models import User
from apps.organizations.testing import add_to_unit, make_item, make_unit, root_unit
from apps.systems.models import (
    BusinessObjective,
    DataAsset,
    Flow,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import ThreatModel
from apps.threat_models.numbering import allocate_threat_numbers
from apps.threats.models import (
    ExternalTaxonomy,
    InstanceThreat,
    TaxonomyEntry,
    ThreatModelVulnerability,
    ThreatPersona,
    ThreatSource,
)

pytestmark = pytest.mark.django_db


class ThreatSetup(Setup):
    """The control Setup with a small diagram and another item's model."""

    def __init__(self):
        super().__init__()
        self.blueprint = self.model.default_blueprint
        self.web, self.database = (
            OrgsystemComponent.objects.create(blueprint=self.blueprint, name=name)
            for name in ("Web", "Database")
        )
        self.flow = Flow.objects.create(
            blueprint=self.blueprint,
            source_component=self.web,
            dest_component=self.database,
            label="Query",
        )
        self.other_model = ThreatModel.objects.create(
            portfolio_item=self.app, name="App model"
        )
        self.foreign = OrgsystemComponent.objects.create(
            blueprint=self.other_model.default_blueprint, name="Phone"
        )

    def outsider(self):
        """Someone who reaches no item of the model."""
        user = User.objects.create_user(email="out@example.com", password="x")
        add_to_unit(make_unit(root_unit(self.organization), "Elsewhere"), user)
        return user

    def call(self, method, url, actor=None, status=200, data=None):
        client = APIClient()
        client.force_authenticate(getattr(actor, "user", actor) or self.engineer.user)
        response = getattr(client, method)(f"/api/{url}", data, format="json")
        assert response.status_code == status, getattr(response, "data", response)
        return getattr(response, "data", None)

    def add_threat(self, status=201, actor=None, **values):
        return self.call(
            "post",
            "threats/",
            actor,
            status,
            {
                "threat_model": self.model.pk,
                "name": "Tampering",
                "whole_system": True,
                **values,
            },
        )

    def patch(self, threat, status=200, actor=None, **values):
        return self.call("patch", f"threats/{threat['id']}/", actor, status, values)


@pytest.fixture
def setup():
    return ThreatSetup()


def on(*rows):
    kinds = {OrgsystemComponent: "component", Flow: "flow", Zone: "zone"}
    return [{"type": kinds[type(row)], "id": row.pk} for row in rows]


def places(threat):
    return {(target["type"], target["id"]) for target in threat["targets"]}


# --- create, edit and targets ------------------------------------------------


def test_a_threat_has_targets_or_applies_to_the_whole_system(setup):
    threat = setup.add_threat(targets=on(setup.web, setup.flow), whole_system=False)
    assert threat["display_number"] == "T1"
    assert places(threat) == {("component", setup.web.pk), ("flow", setup.flow.pk)}
    assert (threat["status"], threat["shown_severity"]) == ("exposed", "")

    setup.add_threat(400, whole_system=False)
    setup.add_threat(400, targets=on(setup.web), whole_system=True)
    setup.add_threat(400, name="")
    setup.add_threat(400, targets=on(setup.foreign), whole_system=False)
    setup.add_threat(400, targets=[{"type": "printer", "id": 1}])

    edited = setup.patch(threat, targets=on(setup.database))
    assert places(edited) == {("component", setup.database.pk)}
    setup.patch(threat, 400, targets=[])
    setup.patch(threat, 400, targets=on(setup.foreign))
    setup.patch(threat, 400, threat_model=setup.other_model.pk)
    whole = setup.patch(threat, whole_system=True, targets=[])
    assert whole["whole_system"] and whole["targets"] == []


def test_severity_follows_likelihood_and_impact_when_both_are_set(setup):
    threat = setup.add_threat(severity="low", likelihood=5)
    assert threat["shown_severity"] == "low"
    assert setup.patch(threat, impact=5)["shown_severity"] == "critical"
    setup.patch(threat, 400, impact=6)


def test_a_narrowed_control_follows_its_threat(setup):
    threat = setup.add_threat(targets=on(setup.web, setup.flow), whole_system=False)
    control = setup.control()
    link = setup.call(
        "post",
        "threat-control-links/",
        status=201,
        data={"threat": threat["id"], "control": control.pk, "targets": on(setup.flow)},
    )
    assert places(link) == {("flow", setup.flow.pk)}
    edited = setup.patch(threat, targets=on(setup.web))
    assert edited["controls"][0]["targets"] == []


def test_numbers_are_never_used_again(setup):
    first = setup.add_threat()
    setup.call("delete", f"threats/{first['id']}/")
    assert setup.add_threat()["number"] == 2


def test_deleting_the_last_target_deletes_the_threat_and_says_so(setup):
    both = setup.add_threat(targets=on(setup.web, setup.database), whole_system=False)
    only = setup.add_threat(targets=on(setup.web), whole_system=False)
    whole = setup.add_threat()
    told = setup.call("delete", f"components/{setup.web.pk}/")
    assert told["deleted_threats"] == ["T2 Tampering"]
    left = set(InstanceThreat.objects.values_list("pk", flat=True))
    assert left == {both["id"], whole["id"]}
    assert only["id"] not in left


def test_triage_saves_a_requirement_and_never_closes_it(setup):
    threat = setup.add_threat()
    mitigate = setup.patch(threat, triage_status="mitigate")
    assert mitigate["requirement_saved"]["code"] == "R1"
    accepted = setup.patch(threat, triage_status="accept", decision_rationale="Fine")
    assert accepted["status"] is None
    assert [row["code"] for row in accepted["requirements_left_open"]] == ["R1"]
    told = setup.call("delete", f"threats/{threat['id']}/")
    assert [row["code"] for row in told["requirements_left_open"]] == ["R1"]


def test_filters_and_search(setup):
    setup.add_threat(name="Spoofing", targets=on(setup.web), whole_system=False)
    tampering = setup.add_threat(severity="high")
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    link_control(
        InstanceThreat.objects.get(pk=tampering["id"]), control, setup.engineer
    )

    def names(query):
        rows = setup.call("get", f"threats/?threat_model={setup.model.pk}&{query}")
        return [row["name"] for row in rows["results"]]

    assert names("search=T2") == ["Tampering"]
    assert names("search=spoof") == ["Spoofing"]
    assert names("severity=high") == ["Tampering"]
    assert names("severity=not-rated") == ["Spoofing"]
    assert names(f"component={setup.web.pk}") == ["Spoofing"]
    assert names("status=being-addressed") == ["Tampering"]


def test_threats_are_put_in_order(setup):
    first, second = setup.add_threat(name="A"), setup.add_threat(name="B")
    order = {"ordered_ids": [second["id"], first["id"]]}
    setup.call("post", "threats/reorder/", data=order)
    rows = setup.call("get", f"threats/?threat_model={setup.model.pk}")["results"]
    assert [row["name"] for row in rows] == ["B", "A"]
    setup.call("post", "threats/reorder/", data={"ordered_ids": ["x"]}, status=400)


# --- what a threat links to --------------------------------------------------


def test_an_actor_is_a_persona_of_the_model_or_a_few_words(setup):
    persona = ThreatPersona.objects.create(
        threat_model=setup.model, name="Insider", symbolic_name="insider"
    )
    foreign = ThreatPersona.objects.create(
        threat_model=setup.other_model, name="Other", symbolic_name="other"
    )
    setup.add_threat(400, actor_persona=foreign.pk)
    setup.add_threat(400, actor_persona=persona.pk, threat_actor_text="Thief")
    threat = setup.add_threat(threat_actor_text="Thief")
    setup.patch(threat, 400, actor_persona=persona.pk)
    changed = setup.patch(threat, actor_persona=persona.pk, threat_actor_text="")
    assert changed["actor_persona_name"] == "Insider"
    setup.patch(threat, 400, threat_actor_text="Thief")
    assert persona.threats.count() == 1
    persona.delete()
    assert InstanceThreat.objects.get(pk=threat["id"]).actor_persona is None


def test_personas_belong_to_the_model_in_the_address(setup):
    base = f"threat-models/{setup.model.pk}/threat-personas/"
    body = {"name": "Insider", "symbolic_name": "insider"}
    persona = setup.call("post", base, status=201, data=body)
    setup.add_threat(actor_persona=persona["id"])
    assert [row["threat_count"] for row in setup.call("get", base)] == [1]
    reader = setup.person("reader", "auditor")
    setup.call("post", base, reader, 403, {"name": "X", "symbolic_name": "x"})
    setup.call("get", base, setup.outsider(), 404)


def test_sources_and_categories_are_replaced_only_when_sent(setup):
    one = ThreatSource.objects.create(slug="one", name="One")
    two = ThreatSource.objects.create(slug="two", name="Two")
    taxonomy = ExternalTaxonomy.objects.create(
        source_pack=_pack(), slug="cwe", name="CWE"
    )
    entry = TaxonomyEntry.objects.create(
        taxonomy=taxonomy, external_id="CWE-89", title="SQL injection"
    )
    threat = setup.add_threat(threat_source_ids=[one.pk], taxonomy_entry_ids=[entry.pk])
    assert [row["slug"] for row in threat["threat_sources"]] == ["one"]
    assert [row["external_id"] for row in threat["taxonomy_entries"]] == ["CWE-89"]
    kept = setup.patch(threat, description="More")
    assert kept["threat_sources"] and kept["taxonomy_entries"]
    replaced = setup.patch(threat, threat_source_ids=[two.pk])
    assert [row["slug"] for row in replaced["threat_sources"]] == ["two"]
    setup.patch(threat, 400, threat_source_ids=[999999])
    cleared = setup.patch(threat, threat_source_ids=[], taxonomy_entry_ids=[])
    assert cleared["threat_sources"] == cleared["taxonomy_entries"] == []


def _pack():
    from apps.packs.models import LibraryPack

    return LibraryPack.objects.create(slug="tax", name="Tax", version="1")


def test_cves_are_shared_in_the_model_and_go_with_their_last_threat(setup):
    cve = {"vulnerability_id": "CVE-2026-1", "url": "https://example.com/1"}
    first = setup.add_threat(vulnerabilities=[cve])
    second = setup.add_threat(vulnerabilities=[{"vulnerability_id": "CVE-2026-1"}])
    assert ThreatModelVulnerability.objects.count() == 1
    assert second["vulnerabilities"][0]["url"] == cve["url"]
    setup.patch(first, 400, vulnerabilities=[{**cve, "url": "javascript:alert(1)"}])
    setup.patch(first, 400, vulnerabilities=[{"vulnerability_id": " "}])
    setup.patch(first, vulnerabilities=[])
    assert ThreatModelVulnerability.objects.count() == 1
    setup.patch(second, vulnerabilities=[])
    assert not ThreatModelVulnerability.objects.exists()


def test_data_and_objectives_come_from_the_model_and_the_items_above(setup):
    def asset(model):
        return DataAsset.objects.create(
            blueprint=model.default_blueprint, name="Records"
        )

    above = BusinessObjective.objects.create(portfolio_item=setup.wallet, name="Up")
    beside = BusinessObjective.objects.create(portfolio_item=setup.app, name="Beside")
    threat = setup.add_threat(
        data_at_stake=[asset(setup.model).pk], business_objective_ids=[above.pk]
    )
    assert threat["business_objective_ids"] == [above.pk]
    setup.patch(threat, 400, data_at_stake=[asset(setup.other_model).pk])
    setup.patch(threat, 400, business_objective_ids=[beside.pk])


# --- who may -----------------------------------------------------------------


def test_reading_is_not_writing_and_no_access_reads_as_missing(setup):
    threat = setup.add_threat()
    reader = setup.person("reader", "auditor")
    outsider = setup.outsider()
    control = setup.control()
    for actor, refused in ((reader, 403), (outsider, 404)):
        setup.add_threat(refused, actor)
        setup.patch(threat, refused, actor, description="x")
        setup.call("delete", f"threats/{threat['id']}/", actor, refused)
        setup.call(
            "post",
            "threat-control-links/",
            actor,
            refused,
            {"threat": threat["id"], "control": control.pk},
        )
    setup.call(
        "post",
        "threats/reorder/",
        reader,
        403,
        {"ordered_ids": [threat["id"]]},
    )
    setup.call(
        "post", "threats/reorder/", outsider, 400, {"ordered_ids": [threat["id"]]}
    )
    setup.call("get", f"threats/{threat['id']}/", reader)
    setup.call("get", f"threats/{threat['id']}/", outsider, 404)
    assert setup.call("get", "threats/", outsider)["results"] == []


def test_a_retired_model_takes_no_threats(setup):
    threat = setup.add_threat()
    setup.call("post", f"threat-models/{setup.model.pk}/retire/")
    setup.add_threat(403)
    setup.patch(threat, 403, description="x")


def test_a_control_of_another_item_cannot_be_linked(setup):
    threat = setup.add_threat()
    sideways = setup.control(item=make_item(setup.wallet, "Admin console"))
    setup.call(
        "post",
        "threat-control-links/",
        status=400,
        data={"threat": threat["id"], "control": sideways.pk},
    )


# --- numbering under load ----------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_two_transactions_get_different_numbers():
    model = ThreatSetup().model
    first_locked, release_first = threading.Event(), threading.Event()
    results = {}

    def allocate(name, wait_for, then):
        try:
            wait_for()
            with transaction.atomic():
                results[name] = allocate_threat_numbers(model.pk, 2)
                then()
        finally:
            connection.close()

    def hold():
        first_locked.set()
        release_first.wait(timeout=5)

    first = threading.Thread(target=allocate, args=("first", lambda: None, hold))
    second = threading.Thread(
        target=allocate,
        args=("second", lambda: first_locked.wait(timeout=5), lambda: None),
    )
    first.start()
    second.start()
    first_locked.wait(timeout=5)
    second.join(timeout=0.5)
    assert second.is_alive()
    release_first.set()
    first.join(timeout=5)
    second.join(timeout=5)
    assert results == {"first": [1, 2], "second": [3, 4]}


# --- adding a control --------------------------------------------------------


def add_control(setup, threat, *, status=201, **data):
    return setup.call(
        "post",
        "threat-control-links/",
        status=status,
        data={"threat": threat["id"], **data},
    )


def test_a_new_control_takes_every_field_it_can_be_edited_with(setup):
    details = {
        "name": "Rate limit",
        "description": "Per card",
        "category": "preventive",
        "owner": setup.person("owner", "engineer").user.pk,
        "implemented_by_parties": ["Payments"],
        "effectiveness": 0.8,
    }
    link = add_control(setup, setup.add_threat(), new_control=details)
    control = setup.call("get", f"controls/{link['control']['id']}/")
    assert {name: control[name] for name in details} == details


@pytest.mark.parametrize(
    "details",
    [
        {"description": "No name"},
        {"name": "  "},
    ],
)
def test_a_new_control_needs_a_name(setup, details):
    add_control(setup, setup.add_threat(), status=400, new_control=details)
    assert not Control.objects.exists()


def test_the_owner_of_a_new_control_can_reach_its_item(setup):
    details = {"name": "Rate limit", "owner": setup.outsider().pk}
    add_control(setup, setup.add_threat(), status=400, new_control=details)


# --- removing a control ------------------------------------------------------


def test_removing_a_control_nothing_else_needs_can_delete_it(setup):
    threat = setup.patch(setup.add_threat(), triage_status="mitigate")
    link = add_control(setup, threat, new_control={"name": "Rate limit"})
    url = f"threat-control-links/{link['id']}/"
    # The threat's own requirement has it too, and does not count as a use.
    assert setup.call("get", f"{url}removal/") == {"stays_because": ""}
    told = setup.call("delete", f"{url}?delete_control=true")
    assert told == {"control_deleted": True, "stays_because": ""}
    assert not Control.objects.filter(pk=link["control"]["id"]).exists()


def test_a_control_is_deleted_only_when_asked(setup):
    link = add_control(setup, setup.add_threat(), new_control={"name": "Rate limit"})
    told = setup.call("delete", f"threat-control-links/{link['id']}/")
    assert told == {
        "control_deleted": False,
        "stays_because": "Nothing uses it now. It stays on Wallet API until someone "
        "deletes it.",
    }
    assert Control.objects.filter(pk=link["control"]["id"]).exists()


@pytest.mark.parametrize(
    ("need", "reason"),
    [
        ("threat", "T2 still uses it."),
        ("model", "Another threat model still uses it."),
        ("requirement", "A requirement still uses it."),
        ("evidence", "It has evidence. It stays on Wallet API."),
        ("higher item", "It stays on Wallet."),
    ],
)
def test_a_control_something_else_needs_only_comes_off_the_threat(setup, need, reason):
    threat = setup.add_threat()
    shared = need in ("model", "higher item")
    control = setup.control(item=setup.wallet if shared else None)
    link = add_control(setup, threat, control=control.pk)
    if need == "threat":
        add_control(setup, setup.add_threat(), control=control.pk)
    elif need == "model":
        # On the higher item it stays anyway, so move it down to test this alone.
        other = setup.add_threat(threat_model=setup.other_model.pk)
        add_control(setup, other, control=control.pk)
        Control.objects.filter(pk=control.pk).update(portfolio_item=setup.api)
    elif need == "requirement":
        ControlRequirement.objects.create(
            control=control,
            requirement=setup.framework_requirement(),
            portfolio_item=setup.api,
        )
    elif need == "evidence":
        setup.prove(control=control)
    url = f"threat-control-links/{link['id']}/"
    assert setup.call("get", f"{url}removal/") == {"stays_because": reason}
    told = setup.call("delete", f"{url}?delete_control=true")
    assert told == {"control_deleted": False, "stays_because": reason}
    assert Control.objects.filter(pk=control.pk).exists()
    assert setup.call("get", f"threats/{threat['id']}/")["controls"] == []


def test_only_someone_who_may_delete_the_control_deletes_it(setup):
    link = add_control(setup, setup.add_threat(), new_control={"name": "Rate limit"})
    url = f"threat-control-links/{link['id']}/"
    setup.call("delete", url, setup.person("reader", "auditor"), 403)
    setup.call("delete", url, setup.outsider(), 404)
    modeler = setup.person("modeler", "engineer")
    modeler.user.memberships.update(verifications_level=1)
    told = setup.call("delete", f"{url}?delete_control=true", modeler)
    assert not told["control_deleted"]
