"""Controls, requirements and evidence: the rules behind every page and API."""

import pytest
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.compliance.models import (
    ItemFramework,
    StandardFramework,
    StandardRequirement,
)
from apps.controls import decisions, evidence, requirements, services
from apps.controls.models import (
    ChangeRequest,
    Control,
    ControlRequirement,
    ControlStatus,
    EvidenceRecord,
    VerificationPlan,
)
from apps.controls.status import control_states, requirement_states, threat_statuses
from apps.core.actors import Actor
from apps.organizations.models import Organization, User
from apps.organizations.testing import (
    add_member,
    make_item,
    make_organization,
    root_item,
)
from apps.packs.models import LibraryPack
from apps.threat_models.models import ThreatModel, ThreatModelChange
from apps.threats.models import CountermeasureLibrary
from apps.threats.services import create_threat, delete_threat, edit_threat

pytestmark = pytest.mark.django_db


class Setup:
    """Quillfin > Wallet > API and App, with a reviewer and an engineer."""

    def __init__(self):
        self.organization = make_organization("Quillfin")
        self.root = root_item(self.organization)
        self.wallet = make_item(self.root, "Wallet", type_name="Product")
        self.api = make_item(self.wallet, "Wallet API")
        self.app = make_item(self.wallet, "Mobile app")
        self.reviewer = self.person("reviewer", "security")
        self.engineer = self.person("engineer", "engineer")
        self.model = ThreatModel.objects.create(
            portfolio_item=self.api, name="Wallet API model"
        )

    def person(self, name, preset) -> Actor:
        user = User.objects.create_user(email=f"{name}@example.com", password="x")
        add_member(self.organization, user, preset)
        return Actor(user)

    def control(self, item=None, status=ControlStatus.PROPOSED, name="TLS", **values):
        return services.create_control(
            item or self.api, self.engineer, name=name, status=status, **values
        )

    def threat(self, name="Tampering", **fields):
        return create_threat(
            self.model, self.engineer, name=name, whole_system=True, **fields
        )

    def framework_requirement(self, item=None):
        pack = LibraryPack.objects.create(slug="std", name="Std", version="1.0.0")
        framework = StandardFramework.objects.create(
            source_pack=pack, slug="std", name="Std", version="1"
        )
        requirement = StandardRequirement.objects.create(
            organization=self.organization,
            source="framework",
            framework=framework,
            section_code="1.1",
            text_digest="digest",
            name="Encrypt",
        )
        ItemFramework.objects.create(
            portfolio_item=item or self.wallet, framework=framework
        )
        return requirement

    def prove(self, *, control=None, requirement=None, item=None, outcome="pass"):
        record = evidence.add_evidence(
            item or self.api,
            self.engineer,
            text="Scan",
            controls=[control] if control else [],
            requirements=[requirement] if requirement else [],
        )
        return self.review(record, outcome)

    def review(self, record, outcome="pass"):
        return evidence.review_evidence(
            record,
            {
                target.pk: {"outcome": outcome, "comment": "It does not work"}
                for target in record.targets.all()
            },
            self.reviewer,
        )


@pytest.fixture
def setup():
    return Setup()


def verification(control):
    return control_states([control.pk])[control.pk].verification


def requirement_status(item, requirement):
    return {
        state.requirement_id: state.status for state in requirement_states([item.pk])
    }.get(requirement.pk)


def countermeasure(version="1.0.0", slug="encrypt"):
    pack, _ = LibraryPack.objects.get_or_create(
        slug="cloud", version=version, defaults={"name": "Cloud"}
    )
    return CountermeasureLibrary.objects.create(
        source_pack=pack, slug=slug, name="Encrypt", category="preventive"
    )


# --- no duplicate controls ---------------------------------------------------


def test_a_countermeasure_reuses_the_control_in_any_pack_version(setup):
    first = services.control_from_countermeasure(
        setup.wallet, countermeasure("1.0.0"), setup.engineer
    )
    second = services.control_from_countermeasure(
        setup.api, countermeasure("2.0.0"), setup.engineer
    )
    assert first.created and first.control.category == "preventive"
    assert not second.created and second.control == first.control


def test_the_nearest_control_wins(setup):
    library = countermeasure()
    services.create_control(
        setup.wallet, setup.engineer, countermeasure_library=library
    )
    own = services.create_control(
        setup.api, setup.engineer, countermeasure_library=library
    )
    assert services.find_control(setup.api, library) == own


def test_a_separate_control_is_made_when_asked_for(setup):
    library = countermeasure()
    first = services.control_from_countermeasure(setup.api, library, setup.engineer)
    other = services.control_from_countermeasure(
        setup.api, library, setup.engineer, separate=True
    )
    assert other.created and other.control != first.control


def test_a_rejected_control_comes_back_only_when_reopened(setup):
    library = countermeasure()
    control = services.control_from_countermeasure(
        setup.api, library, setup.engineer
    ).control
    services.change_status(control, "rejected", setup.engineer, reason="No budget")
    with pytest.raises(ValidationError):
        services.control_from_countermeasure(setup.api, library, setup.engineer)
    reopened = services.control_from_countermeasure(
        setup.api, library, setup.engineer, reopen=True
    ).control
    assert reopened == control
    control.refresh_from_db()
    assert control.status == ControlStatus.PROPOSED


# --- status ------------------------------------------------------------------


def test_only_reviewed_evidence_on_an_implemented_control_verifies_it(setup):
    control = setup.control(status=ControlStatus.PLANNED)
    setup.prove(control=control)
    assert verification(control) == "not-checked"
    implemented = setup.control(status=ControlStatus.IMPLEMENTED)
    record = evidence.add_evidence(
        setup.api, setup.engineer, text="Scan", controls=[implemented]
    )
    assert verification(implemented) == "not-checked"
    setup.review(record)
    assert verification(implemented) == "verified"


def test_leaving_implemented_needs_new_proof(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    setup.prove(control=control)
    services.change_status(control, "in-progress", setup.engineer)
    services.change_status(control, "implemented", setup.engineer)
    assert verification(control) == "not-checked"
    setup.prove(control=control)
    assert verification(control) == "verified"


def test_a_failure_counts_until_newer_evidence_is_accepted(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    older = evidence.add_evidence(
        setup.api, setup.engineer, text="Earlier", controls=[control]
    )
    setup.prove(control=control, outcome="fail")
    assert verification(control) == "failing"
    setup.review(older)
    assert verification(control) == "failing", "older evidence can't clear it"
    setup.prove(control=control)
    assert verification(control) == "verified"


def test_rejecting_a_committed_control_waits_for_approval(setup):
    control = setup.control(status=ControlStatus.PLANNED)
    request = services.change_status(
        control, "rejected", setup.engineer, reason="Not needed"
    )
    control.refresh_from_db()
    assert request.change == ChangeRequest.Change.REJECT
    assert control.status == ControlStatus.PLANNED
    with pytest.raises(PermissionDenied):
        decisions.decide_change(request, True, setup.engineer)
    decisions.decide_change(request, True, setup.reviewer)
    control.refresh_from_db()
    assert control.status == ControlStatus.REJECTED


def test_turning_down_a_change_leaves_the_control_alone(setup):
    control = setup.control(status=ControlStatus.PLANNED)
    request = services.change_status(
        control, "decommissioned", setup.engineer, reason="Old"
    )
    decisions.decide_change(request, False, setup.reviewer, comment="Still used")
    control.refresh_from_db()
    assert control.status == ControlStatus.PLANNED
    with pytest.raises(ValidationError):
        decisions.decide_change(request, True, setup.reviewer)


def test_stopping_a_control_needs_a_reason(setup):
    with pytest.raises(ValidationError):
        services.change_status(setup.control(), "rejected", setup.engineer)


def test_a_control_with_reviewed_evidence_is_not_deleted(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    setup.prove(control=control, outcome="fail")
    with pytest.raises(ValidationError):
        services.delete_control(control, setup.reviewer)
    unproven = setup.control()
    services.delete_control(unproven, setup.engineer)
    assert not Control.objects.filter(pk=unproven.pk).exists()


# --- evidence ----------------------------------------------------------------


def test_reviewed_evidence_is_locked(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    record = setup.prove(control=control)
    with pytest.raises(ValidationError):
        evidence.edit_evidence(record, setup.engineer, text="Changed", links=[])
    with pytest.raises(ValidationError):
        evidence.delete_evidence(record, setup.engineer)
    with pytest.raises(ValidationError):
        setup.review(record)


def test_a_failure_says_what_does_not_work(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    record = evidence.add_evidence(
        setup.api, setup.engineer, text="Scan", controls=[control]
    )
    target = record.targets.get()
    with pytest.raises(ValidationError):
        evidence.review_evidence(
            record, {target.pk: {"outcome": "fail", "comment": " "}}, setup.reviewer
        )


def test_an_engineer_cannot_review(setup):
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    record = evidence.add_evidence(
        setup.api, setup.reviewer, text="Scan", controls=[control]
    )
    with pytest.raises(PermissionDenied):
        evidence.review_evidence(
            record, {record.targets.get().pk: {"outcome": "pass"}}, setup.engineer
        )


def test_an_inherited_control_is_tested_where_it_belongs(setup):
    control = setup.control(item=setup.wallet, status=ControlStatus.IMPLEMENTED)
    with pytest.raises(ValidationError):
        evidence.add_evidence(
            setup.api, setup.engineer, text="Scan", controls=[control]
        )


# --- threats and their requirement -------------------------------------------


def test_a_threat_follows_its_controls(setup):
    threat = setup.threat()
    assert threat_statuses([threat.pk])[threat.pk] == "exposed"
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    services.link_control(threat, control, setup.engineer)
    setup.prove(control=control)
    assert threat_statuses([threat.pk])[threat.pk] == "mitigated"


def test_the_first_mitigate_saves_a_requirement_that_follows_the_threat(setup):
    threat = setup.threat()
    first, second = setup.control(), setup.control(name="WAF")
    services.link_control(threat, first, setup.engineer)
    told = edit_threat(threat, {"triage_status": "mitigate"}, setup.engineer)
    requirement = threat.saved_requirement
    assert told["requirement_saved"]["code"] == requirement.display_code
    assert requirement.source_label == "T1 · Wallet API model"
    link, _ = services.link_control(threat, second, setup.engineer)
    assert {row.control for row in requirement.control_links.all()} == {first, second}
    services.unlink_control(link, setup.engineer)
    assert {row.control for row in requirement.control_links.all()} == {first}


def test_a_control_a_person_took_off_does_not_come_back(setup):
    threat = setup.threat(triage_status="mitigate")
    control = setup.control()
    services.link_control(threat, control, setup.engineer)
    requirement = threat.saved_requirement
    requirements.unlink_requirement(requirement.control_links.get(), setup.engineer)
    services.link_control(threat, setup.control(name="WAF"), setup.engineer)
    assert not requirement.control_links.filter(control=control).exists()


def test_unlinking_a_failing_control_from_the_threat_keeps_it_on_the_requirement(
    setup,
):
    threat = setup.threat(triage_status="mitigate")
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    link, _ = services.link_control(threat, control, setup.engineer)
    setup.prove(control=control, outcome="fail")
    services.unlink_control(link, setup.engineer)
    requirement = threat.saved_requirement
    assert requirement_status(setup.api, requirement) == "failing"


def test_deleting_a_threat_names_the_requirement_it_leaves_open(setup):
    threat = setup.threat(triage_status="mitigate")
    requirement = threat.saved_requirement
    told = delete_threat(threat, setup.engineer)
    requirement.refresh_from_db()
    assert [row["code"] for row in told["requirements_left_open"]] == [
        requirement.display_code
    ]
    assert not requirement.is_closed
    assert requirement.source_deleted_at


def test_changes_are_logged_with_who_and_through_what(setup):
    create_threat(
        setup.model,
        Actor(setup.engineer.user, "Claude Code"),
        name="Spoofing",
        whole_system=True,
    )
    change = ThreatModelChange.objects.filter(threat_model=setup.model).first()
    assert (change.actor, change.client) == (setup.engineer.user, "Claude Code")
    assert change.summary == "added T1 Spoofing"


# --- requirements ------------------------------------------------------------


def test_a_failed_requirement_test_beats_verified_controls(setup):
    requirement = setup.framework_requirement()
    assert requirement_status(setup.api, requirement) == "no-control"
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    requirements.link_requirement(requirement, control, setup.api, setup.engineer)
    setup.prove(control=control)
    assert requirement_status(setup.api, requirement) == "met"
    assert requirement_status(setup.app, requirement) == "no-control"
    setup.prove(requirement=requirement, outcome="fail")
    assert requirement_status(setup.api, requirement) == "failing"
    setup.prove(requirement=requirement)
    assert requirement_status(setup.api, requirement) == "met"


def test_unlinking_a_failing_control_waits_for_approval(setup):
    requirement = setup.framework_requirement()
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    link = requirements.link_requirement(
        requirement, control, setup.api, setup.engineer
    )
    setup.prove(control=control, outcome="fail")
    request = requirements.unlink_requirement(link, setup.engineer, reason="Wrong one")
    assert ControlRequirement.objects.filter(pk=link.pk).exists()
    decisions.decide_change(request, True, setup.reviewer)
    assert not ControlRequirement.objects.filter(pk=link.pk).exists()


def test_closing_a_failing_requirement_waits_for_approval(setup):
    requirement = requirements.write_requirement(
        setup.wallet, setup.engineer, name="Data stays in the EU"
    )
    assert requirement_status(setup.app, requirement) == "no-control"
    setup.prove(requirement=requirement, outcome="fail")
    request = requirements.close_requirement(
        requirement, "Contract ended", setup.engineer
    )
    requirement.refresh_from_db()
    assert not requirement.is_closed
    decisions.decide_change(request, True, setup.reviewer)
    requirement.refresh_from_db()
    assert requirement.is_closed and requirement.closed_reason == "Contract ended"


def test_a_tested_requirement_is_closed_not_deleted(setup):
    requirement = requirements.write_requirement(
        setup.api, setup.engineer, name="Links expire"
    )
    setup.prove(requirement=requirement)
    with pytest.raises(ValidationError):
        requirements.delete_requirement(requirement, setup.engineer)


# --- opt-outs ----------------------------------------------------------------


def test_an_opt_out_counts_only_once_approved_and_ends_without_approval(setup):
    requirement = setup.framework_requirement()
    opt_out = decisions.request_opt_out(
        setup.app, setup.engineer, reason="No card data", requirement=requirement
    )
    assert requirement_status(setup.app, requirement) == "no-control"
    decisions.decide_opt_out(opt_out, True, setup.reviewer)
    assert requirement_status(setup.app, requirement) == "not-applicable"
    assert requirement_status(setup.api, requirement) == "no-control"
    opt_out.refresh_from_db()
    decisions.end_opt_out(opt_out, setup.engineer)
    assert requirement_status(setup.app, requirement) == "no-control"


def test_an_item_opts_out_only_of_what_it_inherits(setup):
    control = setup.control()
    with pytest.raises(ValidationError):
        decisions.request_opt_out(
            setup.api, setup.engineer, reason="No", control=control
        )


def test_the_second_approver_setting_decides_about_own_submissions(setup):
    control = setup.control(status=ControlStatus.PLANNED)
    Organization.objects.update(second_approver="strict")
    request = services.change_status(
        control, "rejected", setup.reviewer, reason="Not needed"
    )
    with pytest.raises((PermissionDenied, ValidationError)):
        decisions.decide_change(request, True, setup.reviewer)
    Organization.objects.update(second_approver="off")
    done = decisions.decide_change(request, True, setup.reviewer)
    assert done.approval_method == "self"


# --- plans -------------------------------------------------------------------


def make_plan(setup, item=None):
    return VerificationPlan.objects.create(
        portfolio_item=item or setup.wallet,
        name="Pentest",
        type="pentest",
        owner=setup.reviewer.user,
    )


def test_a_plan_closes_only_when_every_test_is_reviewed(setup):
    plan = make_plan(setup)
    control = setup.control(status=ControlStatus.IMPLEMENTED)
    test = evidence.add_test(plan, setup.api, setup.engineer, controls=[control])
    assert (test.name, test.state) == ("TLS", EvidenceRecord.State.OPEN)
    with pytest.raises(ValidationError):
        evidence.close_plan(plan, setup.reviewer)
    evidence.edit_evidence(test, setup.engineer, text="Tried it", links=[])
    setup.review(EvidenceRecord.objects.get(pk=test.pk))
    assert verification(control) == "verified"
    with pytest.raises(ValidationError):
        evidence.delete_plan(plan)
    evidence.close_plan(plan, setup.reviewer)
    with pytest.raises(ValidationError):
        evidence.add_test(plan, setup.api, setup.engineer, controls=[control])


def test_an_exploratory_test_leads_to_a_requirement_once_reviewed(setup):
    plan = make_plan(setup)
    test = evidence.add_test(plan, setup.api, setup.engineer, name="Refund export")
    evidence.edit_evidence(test, setup.engineer, text="Old links work", links=[])
    test.refresh_from_db()
    with pytest.raises(ValidationError):
        requirements.create_from_test(test, setup.engineer, name="Links expire")
    test = evidence.review_evidence(test, {}, setup.reviewer)
    requirement = requirements.create_from_test(
        test, setup.engineer, name="Links expire"
    )
    assert requirement.source_label == "Refund export · Pentest"
    assert requirement_status(setup.api, requirement) == "no-control"


def test_a_plan_covers_only_its_item_and_those_below(setup):
    plan = make_plan(setup, setup.api)
    with pytest.raises(ValidationError):
        evidence.add_test(plan, setup.app, setup.engineer, name="Explore")
