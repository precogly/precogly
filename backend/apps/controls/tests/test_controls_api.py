"""Controls, requirements, evidence, plans, approvals and Activity through the
API, with each level on Verifications."""

import pytest

from apps.controls.models import (
    ActivityEntry,
    ChangeRequest,
    Control,
    ControlStatus,
    EvidenceRecord,
    VerificationPlan,
)
from apps.controls.services import link_control
from apps.organizations.models import User
from apps.organizations.testing import (
    add_to_unit,
    make_item,
    make_unit,
    root_unit,
)
from apps.systems.models import OrgUnitAccess
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db

INVISIBLE, READ, WRITE, APPROVE = 0, 1, 2, 3


class ApiSetup(ThreatSetup):
    def verifier(self, level, unit=None, name=None):
        """Someone whose only level is on Verifications."""
        name = name or f"verifier{level}"
        user = User.objects.create_user(email=f"{name}@example.com", password="x")
        add_to_unit(
            unit or root_unit(self.organization),
            user,
            threat_models_level=INVISIBLE,
            risk_assessments_level=INVISIBLE,
            verifications_level=level,
        )
        return user


@pytest.fixture
def setup():
    return ApiSetup()


def expected(level, needed, success=200):
    if level == INVISIBLE:
        return 404
    return success if level >= needed else 403


@pytest.mark.parametrize("level", [INVISIBLE, READ, WRITE, APPROVE])
def test_each_level_on_verifications(setup, level):
    control = setup.control()
    added = setup.call(
        "post",
        "evidence/",
        setup.verifier(WRITE, name="adder"),
        201,
        {"portfolio_item": setup.api.pk, "text": "Scan", "controls": [control.pk]},
    )
    user = setup.verifier(level)
    item = setup.api.pk

    def call(method, url, needed, success=200, data=None):
        setup.call(method, url, user, expected(level, needed, success), data)

    call("get", f"controls/?portfolio_item={item}", READ)
    call("get", f"controls/{control.pk}/", READ)
    call("get", f"requirements/?portfolio_item={item}", READ)
    call("get", f"evidence/?portfolio_item={item}", READ)
    call("get", f"verification-plans/?portfolio_item={item}", READ)
    call("get", f"opt-outs/?portfolio_item={item}", READ)
    call("get", f"change-requests/?portfolio_item={item}", READ)
    call("post", "controls/", WRITE, 201, {"portfolio_item": item, "name": "New"})
    call("patch", f"controls/{control.pk}/", WRITE, data={"description": "More"})
    call(
        "post",
        f"controls/{control.pk}/change_status/",
        WRITE,
        data={"status": "approved"},
    )
    call("post", "requirements/", WRITE, 201, {"portfolio_item": item, "name": "Sign"})
    call(
        "post",
        "evidence/",
        WRITE,
        201,
        {"portfolio_item": item, "text": "Log", "controls": [control.pk]},
    )
    call(
        "post",
        "verification-plans/",
        WRITE,
        201,
        {"portfolio_item": item, "name": "Pentest", "type": "pentest"},
    )
    call("post", "activity/", WRITE, 201, {"control": control.pk, "text": "Hello"})
    target = EvidenceRecord.objects.get(pk=added["id"]).targets.get()
    call(
        "post",
        f"evidence/{added['id']}/review/",
        APPROVE,
        data={"results": [{"target": target.pk, "outcome": "pass"}]},
    )
    call("delete", f"controls/{setup.control(name='Spare').pk}/", WRITE, 204)


def test_threat_models_write_is_enough_for_controls_but_not_for_proof(setup):
    user = User.objects.create_user(email="modeller@example.com", password="x")
    add_to_unit(root_unit(setup.organization), user, verifications_level=INVISIBLE)
    item = setup.api.pk
    control = setup.call(
        "post", "controls/", user, 201, {"portfolio_item": item, "name": "WAF"}
    )
    url = f"controls/{control['id']}/"
    setup.call("post", f"{url}change_status/", user, data={"status": "implemented"})
    shown = setup.call("get", url, user)
    assert (shown["verification"], shown["can_see_proof"]) == ("not-checked", False)
    setup.call("delete", url, user, 404)
    setup.call("get", f"evidence/?portfolio_item={item}", user, 404)
    body = {"portfolio_item": item, "text": "x", "controls": [control["id"]]}
    setup.call("post", "evidence/", user, 404, body)
    setup.call(
        "post", "requirements/", user, 404, {"portfolio_item": item, "name": "R"}
    )
    assert (
        setup.call("get", f"activity/?control={control['id']}", user)["results"] == []
    )


def test_evidence_on_an_inherited_control_stays_out_of_sight(setup):
    """Someone given the API sees the Wallet's control, not its proof."""
    unit = make_unit(root_unit(setup.organization), "API unit")
    OrgUnitAccess.objects.create(org_unit=unit, portfolio_item=setup.api)
    user = setup.verifier(APPROVE, unit)
    control = setup.control(item=setup.wallet, status=ControlStatus.IMPLEMENTED)
    record = setup.prove(control=control, item=setup.wallet, outcome="fail")

    (shown,) = setup.call("get", f"controls/?portfolio_item={setup.api.pk}", user)[
        "results"
    ]
    assert (shown["verification"], shown["can_see_proof"]) == ("failing", False)
    assert shown["can_edit"] is False
    for query in (f"control={control.pk}", f"portfolio_item={setup.api.pk}"):
        assert setup.call("get", f"evidence/?{query}", user)["results"] == []
    setup.call("get", f"evidence/{record.pk}/", user, 404)
    setup.call("post", f"evidence/{record.pk}/review/", user, 404, {"results": []})
    assert setup.call("get", f"activity/?control={control.pk}", user)["results"] == []
    comment = {"control": control.pk, "text": "Hello"}
    setup.call("post", "activity/", user, 404, comment)
    body = {"text": "x", "controls": [control.pk]}
    for item, status in ((setup.wallet, 404), (setup.api, 400)):
        setup.call(
            "post", "evidence/", user, status, {**body, "portfolio_item": item.pk}
        )
    setup.call("patch", f"controls/{control.pk}/", user, 404, {"name": "Mine"})
    setup.call("delete", f"controls/{control.pk}/", user, 404)
    setup.call(
        "post",
        f"controls/{control.pk}/change_status/",
        user,
        404,
        {"status": "approved"},
    )
    assert EvidenceRecord.objects.count() == 1


def test_ids_from_a_sibling_item_are_refused(setup):
    sibling = make_item(setup.wallet, "Admin console")
    theirs = setup.control(item=sibling)
    theirs_requirement = setup.call(
        "post",
        "requirements/",
        setup.reviewer,
        201,
        {"portfolio_item": sibling.pk, "name": "Theirs"},
    )
    mine = setup.call(
        "post",
        "requirements/",
        setup.reviewer,
        201,
        {"portfolio_item": setup.api.pk, "name": "Mine"},
    )
    item = setup.api.pk
    setup.call(
        "post",
        f"requirements/{mine['id']}/link_control/",
        status=400,
        data={"control": theirs.pk, "portfolio_item": item},
    )
    setup.call(
        "post",
        "controls/",
        status=400,
        data={
            "portfolio_item": item,
            "name": "New",
            "requirement_ids": [theirs_requirement["id"]],
        },
    )
    for field, value in (
        ("controls", theirs.pk),
        ("requirements", theirs_requirement["id"]),
    ):
        setup.call(
            "post",
            "evidence/",
            status=400,
            data={"portfolio_item": item, "text": "x", field: [value]},
        )


def test_a_refused_new_control_is_not_left_behind(setup):
    theirs = setup.call(
        "post",
        "requirements/",
        setup.reviewer,
        201,
        {"portfolio_item": setup.app.pk, "name": "Theirs"},
    )
    body = {
        "portfolio_item": setup.api.pk,
        "name": "New",
        "requirement_ids": [theirs["id"]],
    }
    setup.call("post", "controls/", status=400, data=body)
    assert not Control.objects.exists()


def test_links_must_be_web_links(setup):
    control = setup.control()
    for url in ("javascript:alert(1)", "file:///etc/passwd"):
        setup.call(
            "post",
            "evidence/",
            status=400,
            data={
                "portfolio_item": setup.api.pk,
                "links": [{"label": "x", "url": url}],
                "controls": [control.pk],
            },
        )
        setup.call(
            "patch",
            f"controls/{control.pk}/",
            status=400,
            data={"external_ticket_url": url},
        )


def test_an_owner_must_reach_the_item(setup):
    outsider = setup.outsider()
    control = setup.control()
    setup.call(
        "patch", f"controls/{control.pk}/", status=400, data={"owner": outsider.pk}
    )


@pytest.mark.parametrize("status", ["recommended", "planned"])
def test_a_status_from_files_cannot_be_set_by_hand(setup, status):
    """Recommended controls are left out of every status: it would hide a failure."""
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    url = f"controls/{control.pk}/change_status/"
    setup.call("post", url, status=400, data={"status": status})
    new = {"portfolio_item": setup.api.pk, "name": "New", "status": status}
    setup.call("post", "controls/", status=400, data=new)
    control.refresh_from_db()
    assert control.status == ControlStatus.IMPLEMENTED


def test_a_rejection_waits_until_someone_with_approve_decides(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    answer = setup.call(
        "post",
        f"controls/{control.pk}/change_status/",
        status=202,
        data={"status": "rejected", "reason": "Gone"},
    )
    request = answer["waiting_for_approval"]["id"]
    assert answer["waiting_for_approval"]["decided_on_item"] == setup.api.pk
    url = f"change-requests/{request}/decide/"
    setup.call("post", url, setup.verifier(WRITE), 403, {"approve": True})
    setup.call("delete", f"change-requests/{request}/", setup.verifier(APPROVE), 400)
    control.refresh_from_db()
    assert control.status == ControlStatus.IMPLEMENTED
    decided = setup.call("post", url, setup.reviewer, data={"approve": True})
    assert (decided["state"], decided["approval_method"]) == (
        "approved",
        "second-person",
    )
    control.refresh_from_db()
    assert control.status == ControlStatus.REJECTED
    assert ChangeRequest.objects.count() == 1


def test_editing_a_requirement_keeps_the_threats_the_person_cannot_read(setup):
    threat = setup.threat()
    body = {
        "portfolio_item": setup.api.pk,
        "name": "Encrypt",
        "threat_ids": [threat.pk],
    }
    url = f"requirements/{setup.call('post', 'requirements/', status=201, data=body)['id']}/"
    verifier = setup.verifier(WRITE)
    assert setup.call("patch", url, verifier, data={"threat_ids": []})["threats"] == []
    assert len(setup.call("get", url)["threats"]) == 1
    setup.call(
        "post",
        "requirements/",
        verifier,
        400,
        {**body, "name": "Learn a threat's name"},
    )


def test_a_requirement_says_where_it_comes_from_and_what_was_taken_off(setup):
    framework_requirement = setup.framework_requirement()
    threat = setup.threat(triage_status="mitigate")
    control = setup.control()
    link_control(threat, control, setup.engineer)
    listed = f"requirements/?portfolio_item={setup.api.pk}"

    def row(source):
        return next(row for row in setup.call("get", listed) if row["source"] == source)

    assert row("framework")["id"] == framework_requirement.pk
    assert row("framework")["framework_from_item"] == {
        "id": setup.wallet.pk,
        "name": "Wallet",
    }
    link = {"control": control.pk, "portfolio_item": setup.api.pk}
    url = f"requirements/{row('threat')['id']}/"
    setup.call("post", f"{url}unlink_control/", data=link)
    assert [each["id"] for each in row("threat")["removed_controls"]] == [control.pk]
    setup.call("post", f"{url}link_control/", data=link)
    assert row("threat")["removed_controls"] == []
    assert [each["id"] for each in row("threat")["controls"]] == [control.pk]


def test_a_control_of_an_item_below_is_not_opted_out_of(setup):
    control = setup.control(item=setup.api)
    (row,) = setup.call(
        "get", f"controls/?portfolio_item={setup.wallet.pk}&include_children=true"
    )["results"]
    assert (row["id"], row["opted_out_here"], row["verification"]) == (
        control.pk,
        False,
        "not-checked",
    )


def test_a_control_says_whether_its_evidence_keeps_it(setup):
    control = setup.control(item=setup.api)
    url = f"controls/{control.pk}/"
    assert not setup.call("get", url)["has_reviewed_evidence"]
    setup.prove(control=control)
    assert setup.call("get", url)["has_reviewed_evidence"]


def test_an_opt_out_needs_write_to_ask_and_approve_to_decide(setup):
    control = setup.control(item=setup.wallet)
    body = {"portfolio_item": setup.api.pk, "control": control.pk, "reason": "N/A"}
    reader, writer = setup.verifier(READ), setup.verifier(WRITE)
    setup.call("post", "opt-outs/", reader, 403, body)
    opt_out = setup.call("post", "opt-outs/", writer, 201, body)
    url = f"opt-outs/{opt_out['id']}/"
    setup.call("post", f"{url}decide/", writer, 403, {"approve": True})
    setup.call("post", f"{url}decide/", setup.reviewer, data={"approve": True})
    listed = setup.call("get", f"controls/?portfolio_item={setup.api.pk}")
    assert [row["verification"] for row in listed["results"]] == ["not-applicable"]
    seen_here = setup.call(
        "get", f"controls/{control.pk}/?portfolio_item={setup.api.pk}"
    )
    assert (seen_here["opted_out_here"], seen_here["verification"]) == (
        True,
        "not-applicable",
    )
    assert not setup.call("get", f"controls/{control.pk}/")["opted_out_here"]
    setup.call("post", f"{url}end/", reader, 403)
    assert setup.call("post", f"{url}end/", writer)["ended_at"]


def test_a_plan_is_managed_by_its_owner_or_an_approver(setup):
    owner, other = setup.verifier(WRITE), setup.verifier(WRITE, name="other")
    control = setup.control()
    plan = setup.call(
        "post",
        "verification-plans/",
        owner,
        201,
        {
            "portfolio_item": setup.api.pk,
            "name": "Pentest",
            "type": "pentest",
            "new_tests": [{"portfolio_item": setup.api.pk, "controls": [control.pk]}],
        },
    )
    url = f"verification-plans/{plan['id']}/"
    test = EvidenceRecord.objects.get()
    setup.call("patch", url, other, 403, {"name": "Mine"})
    setup.call("delete", f"evidence/{test.pk}/", other, 403)
    setup.call("post", f"{url}close/", other, 403)
    setup.call("patch", url, owner, data={"name": "Yearly"})
    setup.call("patch", url, setup.reviewer, data={"name": "Half-yearly"})
    setup.call("patch", url, owner, 400, {"portfolio_item": setup.app.pk})
    setup.call("delete", f"evidence/{test.pk}/", owner, 204)
    setup.call("post", f"{url}close/", owner)
    assert VerificationPlan.objects.get().closed_at


def test_a_plan_takes_no_test_of_an_item_it_does_not_cover(setup):
    setup.call(
        "post",
        "verification-plans/",
        setup.reviewer,
        400,
        {
            "portfolio_item": setup.api.pk,
            "name": "Pentest",
            "type": "pentest",
            "new_tests": [{"portfolio_item": setup.app.pk, "name": "Explore"}],
        },
    )
    assert not VerificationPlan.objects.exists()


def test_activity_records_what_happened_and_takes_comments(setup):
    control = setup.control()
    setup.call(
        "post", "activity/", status=201, data={"control": control.pk, "text": "Why?"}
    )
    rows = setup.call("get", f"activity/?control={control.pk}")["results"]
    assert {row["kind"] for row in rows} == {"created", "comment"}
    setup.call("get", "activity/", status=400)
    setup.call("post", "activity/", status=400, data={"text": "Nothing"})
    assert ActivityEntry.objects.count() == 2
