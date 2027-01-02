"""External references through the API: the one-record rule, looking a record up,
who may, and that a sync doesn't make approved work look changed."""

import pytest

from apps.controls.models import ActivityEntry, Control
from apps.controls.requirements import write_requirement
from apps.diagrams.models import DFD
from apps.diagrams.services import sync_dfd_nodes_to_components
from apps.organizations.models import Organization
from apps.organizations.testing import add_to_unit, make_item, make_unit, root_unit
from apps.references.models import ExternalReference
from apps.risks.models import Risk
from apps.risks.services import risk_digests
from apps.systems.models import OrgsystemComponent, PortfolioItem
from apps.threat_models.compare import compare_documents, content_digest
from apps.threat_models.tmbom import export_threat_model
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db
URL = "external-references/"


class ReferenceSetup(ThreatSetup):
    def __init__(self):
        super().__init__()
        Organization.objects.update(risk_assessments_enabled=True)
        self.admin = self.person("admin", "security")
        self.admin.user.organization_memberships.update(is_admin=True)
        self.grc = self.person("grc", "grc")

    def outsider_user(self):
        if not hasattr(self, "_outsider"):
            self._outsider = self.outsider()
        return self._outsider

    def refer(self, status=201, actor=None, **values):
        body = {"relation": "same-as", "source": "cmdb", "external_id": "APP-1"}
        return self.call("post", URL, actor, status, {**body, **values})

    def find(self, query, actor=None):
        return self.call("get", f"{URL}?{query}", actor)["results"]


@pytest.fixture
def setup():
    return ReferenceSetup()


def records(setup):
    """A record of every kind, with someone who may edit it."""
    risk = setup.call(
        "post",
        "risks/",
        setup.grc,
        201,
        {"portfolio_item": setup.api.pk, "name": "Loss", "statement": "Money is lost"},
    )
    return {
        "portfolio_item": (setup.api.pk, setup.admin),
        "requirement": (
            write_requirement(setup.api, setup.engineer, name="Encrypt").pk,
            setup.engineer,
        ),
        "control": (setup.control().pk, setup.engineer),
        "threat": (setup.threat().pk, setup.engineer),
        "risk": (risk["id"], setup.grc),
        "component": (setup.web.pk, setup.engineer),
        "org_unit": (root_unit(setup.organization).pk, setup.admin),
    }


def test_every_kind_of_record_can_have_references(setup):
    for kind, (record_id, actor) in records(setup).items():
        made = setup.refer(actor=actor, **{kind: record_id})
        assert (made["record_type"], made[kind]) == (kind, record_id)
        assert made["record_ref_id"]
        url = f"{URL}{made['id']}/"
        changed = setup.call(
            "patch", url, actor, data={"external_version": "4", "url": "https://x.io/1"}
        )
        assert changed["external_version"] == "4"
    # The same outside record can be a product, a control, a risk and so on.
    assert ExternalReference.objects.count() == 7
    for reference in list(ExternalReference.objects.all()):
        actor = {
            "portfolio_item": setup.admin,
            "org_unit": setup.admin,
            "risk": setup.grc,
        }.get(reference.record_field)
        setup.call("delete", f"{URL}{reference.pk}/", actor, 204)


def test_only_one_record_of_a_kind_is_the_same_as_an_outside_one(setup):
    first, second = setup.control(), setup.control(name="Second")
    setup.refer(control=first.pk)
    refused = setup.refer(409, control=second.pk, source="CMDB")
    assert refused["existing"]["ref_id"] == first.ref_id
    assert refused["existing"]["id"] == first.pk
    other = setup.refer(control=second.pk, external_id="APP-2")
    setup.call(
        "patch", f"{URL}{other['id']}/", status=409, data={"external_id": "APP-1"}
    )
    for control in (first, second):
        setup.refer(control=control.pk, relation="related", external_id="EPIC-1")


def test_many_components_can_be_the_same_outside_record(setup):
    for component in (setup.web, setup.database):
        setup.refer(component=component.pk, external_id="arn:aws:rds:1:db")
    found = setup.find("source=cmdb&external_id=arn:aws:rds:1:db")
    assert {row["component"] for row in found} == {setup.web.pk, setup.database.pk}
    setup.refer(400, component=setup.web.pk, external_id="arn:aws:rds:1:db")


def test_a_clash_with_a_record_someone_cannot_see_does_not_name_it(setup):
    hidden = setup.control(item=setup.app, name="Secret plan")
    setup.refer(control=hidden.pk)
    unit = make_unit(root_unit(setup.organization), "Shop team")
    outsider = setup.outsider()
    item = make_item(setup.root, "Shop")
    item.owning_org_unit = unit
    item.save()
    add_to_unit(unit, outsider, threat_models_level=2, verifications_level=2)
    own = setup.control(item=item, name="Own")
    refused = setup.refer(409, outsider, control=own.pk)
    assert "existing" not in refused
    assert "Secret" not in str(refused)
    assert setup.find("source=cmdb", outsider) == []


@pytest.mark.parametrize(
    ("values", "field"),
    [
        ({"external_id": ""}, "external_id"),
        ({"source": ""}, "source"),
        ({"source": "https://jira.example.com"}, "source"),
        ({"url": "javascript:alert(1)"}, "url"),
        ({"relation": "related", "source": "", "external_id": ""}, "url"),
        ({"relation": "parent"}, "relation"),
    ],
)
def test_what_a_reference_needs(setup, values, field):
    assert field in setup.refer(400, control=setup.control().pk, **values)


def test_a_related_link_needs_no_source(setup):
    made = setup.refer(
        control=setup.control().pk,
        relation="related",
        source="",
        external_id="",
        url="https://jira.example.com/browse/SEC-1",
    )
    assert made["source"] == ""


def test_a_reference_names_one_record_and_stays_there(setup):
    control, second = setup.control(), setup.control(name="Second")
    setup.refer(400)
    setup.refer(400, control=control.pk, component=setup.web.pk)
    made = setup.refer(control=control.pk)
    url = f"{URL}{made['id']}/"
    setup.call("patch", url, status=400, data={"control": second.pk})


def test_a_record_and_its_reference_are_made_together(setup):
    given = [{"relation": "same-as", "source": "grc", "external_id": "CTL-1"}]
    body = {"portfolio_item": setup.api.pk, "name": "TLS", "external_references": given}
    made = setup.call("post", "controls/", status=201, data=body)
    assert made["external_references"][0]["external_id"] == "CTL-1"
    refused = setup.call("post", "controls/", status=409, data=body)
    assert refused["existing"]["ref_id"] == made["ref_id"]
    assert Control.objects.count() == 1
    setup.call(
        "patch",
        f"controls/{made['id']}/",
        status=400,
        data={"external_references": given},
    )
    threat = setup.add_threat(external_references=given)
    component = setup.call(
        "post",
        "components/",
        status=201,
        data={
            "name": "Queue",
            "blueprint": setup.blueprint.pk,
            "external_references": given,
        },
    )
    requirement = setup.call("post", "requirements/", status=201, data=body)
    risk = setup.call(
        "post", "risks/", setup.grc, 201, {**body, "statement": "Money is lost"}
    )
    item = setup.call(
        "post",
        "portfolio-items/",
        setup.admin,
        201,
        {
            "name": "Shop",
            "parent": setup.root.pk,
            "type": setup.wallet.type_id,
            "external_references": given,
        },
    )
    unit = setup.call(
        "post",
        "org-units/",
        setup.admin,
        201,
        {
            "name": "Payments",
            "parent": root_unit(setup.organization).pk,
            "external_references": given,
        },
    )
    for row in (threat, component, requirement, risk, item, unit):
        assert row["ref_id"]
        assert [each["source"] for each in row["external_references"]] == ["grc"]


def test_a_refused_reference_leaves_no_product_behind(setup):
    setup.refer(actor=setup.admin, portfolio_item=setup.wallet.pk)
    body = {
        "name": "Copy",
        "parent": setup.root.pk,
        "type": setup.wallet.type_id,
        "external_references": [
            {"relation": "same-as", "source": "cmdb", "external_id": "APP-1"}
        ],
    }
    setup.call("post", "portfolio-items/", setup.admin, 409, body)
    assert not PortfolioItem.objects.filter(name="Copy").exists()


def test_one_ou_is_the_same_as_an_outside_one_and_only_its_people_see_it(setup):
    root = root_unit(setup.organization)
    payments, shop = make_unit(root, "Payments"), make_unit(root, "Shop team")
    setup.refer(actor=setup.admin, org_unit=payments.pk, source="hr")
    refused = setup.refer(409, setup.admin, org_unit=shop.pk, source="hr")
    assert refused["detail"] == "An OU here is already the same as hr APP-1."
    assert refused["existing"]["id"] == payments.pk

    member = setup.outsider()
    assert setup.find("source=hr", member) == []
    # Being the admin of an OU is not enough to change its references.
    add_to_unit(payments, member, is_org_unit_admin=True)
    (found,) = setup.find("source=hr", member)
    assert found["record_name"] == "Payments"
    setup.call("delete", f"{URL}{found['id']}/", member, 403)

    rows = {row["id"]: row for row in setup.call("get", "org-units/", setup.admin)}
    assert rows[payments.pk]["external_references"][0]["external_id"] == "APP-1"
    assert rows[shop.pk]["external_references"] == []


def test_who_may_change_a_record_may_change_its_references(setup):
    auditor = setup.person("auditor", "auditor")
    rows = records(setup)
    for kind, (record_id, editor) in rows.items():
        body = {"external_id": kind, kind: record_id}
        setup.refer(403, auditor, **body)
        setup.refer(404, setup.outsider_user(), **body)
        made = setup.refer(actor=editor, **body)
        url = f"{URL}{made['id']}/"
        setup.call("get", url, auditor)
        setup.call("patch", url, auditor, 403, {"external_version": "2"})
        setup.call("delete", url, auditor, 403)
        setup.call("get", url, setup.outsider_user(), 404)
        setup.call("delete", url, setup.outsider_user(), 404)
    # An engineer edits controls, not products or OUs.
    setup.refer(403, external_id="x", portfolio_item=setup.api.pk)
    setup.refer(403, external_id="x", org_unit=root_unit(setup.organization).pk)


def test_a_requirement_of_a_set_has_no_references(setup):
    setup.refer(
        404, setup.reviewer, requirement=setup.framework_requirement(setup.api).pk
    )


def test_adding_one_is_on_the_activity_list_and_a_sync_is_not(setup):
    control = setup.control()
    made = setup.refer(control=control.pk)
    entries = ActivityEntry.objects.filter(control=control)
    count = entries.count()
    assert entries.filter(text="External reference added: cmdb APP-1").exists()
    setup.call(
        "patch",
        f"{URL}{made['id']}/",
        data={"last_synced_at": "2026-12-28T10:00:00Z"},
    )
    assert entries.count() == count


def test_a_reference_does_not_change_the_design(setup):
    setup.add_threat(
        whole_system=False, targets=[{"type": "component", "id": setup.web.pk}]
    )
    before = export_threat_model(setup.model)
    setup.refer(component=setup.web.pk)
    setup.refer(component=setup.database.pk, url="https://cmdb.example.com/1")
    after = export_threat_model(setup.model)
    assert before["blueprints"] != after["blueprints"]
    assert content_digest(before) == content_digest(after)
    assert compare_documents(before, after) == []


def test_a_sync_does_not_make_an_assessed_risk_look_changed(setup):
    risk_id, actor = records(setup)["risk"]
    before = risk_digests(Risk.objects.all())
    setup.refer(actor=actor, risk=risk_id, url="https://grc.example.com/1")
    assert risk_digests(Risk.objects.all()) == before


def test_a_component_keeps_its_reference_when_the_diagram_is_saved(setup):
    setup.refer(component=setup.web.pk)
    node = {
        "id": "web",
        "type": "process",
        "position": {"x": 0, "y": 0},
        "data": {"label": "Web shop", "component_id": setup.web.pk},
    }
    diagram = DFD.objects.create(
        name="Main",
        blueprint=setup.blueprint,
        is_primary=True,
        canvas_data={"nodes": [node], "edges": []},
    )
    sync_dfd_nodes_to_components(
        diagram, setup.blueprint, old_canvas_data=diagram.canvas_data
    )
    component = OrgsystemComponent.objects.get(pk=setup.web.pk)
    assert component.name == "Web shop"
    assert component.external_references.get().external_id == "APP-1"
