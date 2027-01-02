"""An Admin deletes an item or an OU, whatever is in it."""

import pytest
from django.db import IntegrityError, transaction

from apps.compliance.models import StandardRequirement
from apps.controls import evidence, requirements
from apps.controls.models import Control, EvidenceRecord, VerificationPlan
from apps.controls.services import link_control
from apps.core.signed_records import deleting_signed_records
from apps.core.tests.test_app_limits import AppSetup
from apps.organizations.models import AccessChange, OrganizationMember, OrgUnit
from apps.organizations.testing import add_to_unit, make_item, make_unit, root_unit
from apps.risks.models import Risk, RiskAssessment
from apps.systems.models import OrgUnitAccess, PortfolioItem
from apps.threat_models.models import ThreatModel
from apps.threat_models.versions import attest

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    setup = AppSetup()
    OrganizationMember.objects.filter(user=setup.engineer.user).update(is_admin=False)
    return setup


def fill(setup):
    """The API with one of everything that can't be deleted by itself, tested from
    a plan of the product above it."""
    control = setup.control(status="implemented")
    link_control(setup.threat(), control, setup.engineer)
    requirement = requirements.write_requirement(
        setup.api, setup.engineer, name="Sign requests"
    )
    requirements.link_requirement(requirement, control, setup.api, setup.engineer)
    attest(setup.model, setup.engineer)
    setup.prove(control=control, requirement=requirement)
    plan = VerificationPlan.objects.create(
        portfolio_item=setup.wallet,
        name="Pentest",
        type="pentest",
        owner=setup.reviewer.user,
    )
    test = evidence.add_test(
        plan, setup.api, setup.engineer, controls=[control], requirements=[requirement]
    )
    setup.risk()
    submitted = setup.submitted()
    setup.call("post", f"risk-assessments/{submitted['id']}/approve/", setup.approver)
    return control, requirement, test


def test_an_item_goes_with_everything_in_it(setup):
    fill(setup)
    url = f"portfolio-items/{setup.wallet.pk}/"
    # A requirement elsewhere that a test in here led to stays.
    outside = requirements.write_requirement(setup.root, setup.reviewer, name="Outside")
    StandardRequirement.objects.filter(pk=outside.pk).update(
        source_test=EvidenceRecord.objects.first()
    )
    preview = setup.call("get", f"{url}delete-preview/", setup.reviewer)
    assert preview["items"] == ["Mobile app", "Wallet API"]
    assert preview["threat_models"] == ["Wallet API model"]
    assert (preview["signed_versions"], preview["evidence"]) == (1, 2)
    assert (preview["risks"], preview["risk_assessments"]) == (1, 1)

    setup.call("delete", url, setup.reviewer, 204)
    assert list(PortfolioItem.objects.values_list("name", flat=True)) == ["Quillfin"]
    for model in (ThreatModel, Control, EvidenceRecord, Risk, RiskAssessment):
        assert not model.objects.exists(), model
    assert list(StandardRequirement.objects.values_list("pk", "source_test")) == [
        (outside.pk, None)
    ]
    change = AccessChange.objects.get(kind="portfolio-item")
    assert change.before["name"] == "Wallet"
    assert change.before["signed_versions"] == 1
    assert change.changed_by == setup.reviewer.user


def test_a_plan_of_the_item_above_loses_only_the_link(setup):
    fill(setup)
    setup.call("delete", f"portfolio-items/{setup.api.pk}/", setup.reviewer, 204)
    assert VerificationPlan.objects.get().portfolio_item == setup.wallet
    assert set(PortfolioItem.objects.values_list("name", flat=True)) == {
        "Quillfin",
        "Wallet",
        "Mobile app",
    }


def test_only_an_admin_in_the_browser_deletes(setup):
    url = f"portfolio-items/{setup.api.pk}/"
    setup.call("delete", url, setup.engineer, 403)
    setup.call("get", f"{url}delete-preview/", setup.engineer, 403)
    assert setup.through_app("DELETE", url) == 403
    setup.call("delete", f"portfolio-items/{setup.root.pk}/", setup.reviewer, 400)
    assert PortfolioItem.objects.count() == 4


def test_a_signed_threat_model_goes_only_through_an_admin(setup):
    attest(setup.model, setup.engineer)
    url = f"threat-models/{setup.model.pk}/"
    assert not setup.call("get", f"{url}delete_preview/", setup.engineer)[
        "can_be_deleted"
    ]
    setup.call("delete", url, setup.engineer, 400)
    assert setup.through_app("DELETE", url) == 400
    preview = setup.call("get", f"{url}delete_preview/", setup.reviewer)
    assert (preview["can_be_deleted"], preview["signed_versions"]) == (True, 1)
    setup.call("delete", url, setup.reviewer)
    change = AccessChange.objects.get(kind="threat-model")
    assert change.before == {"name": "Wallet API model", "signed_versions": 1}


def test_the_database_still_guards_signed_records(setup):
    fill(setup)
    for signed in (setup.model.versions.all(), RiskAssessment.objects.all()):
        with pytest.raises(IntegrityError), transaction.atomic():
            signed.delete()
    with deleting_signed_records(), pytest.raises(IntegrityError), transaction.atomic():
        setup.model.versions.update(number=9)
    with pytest.raises(IntegrityError), transaction.atomic():
        setup.model.versions.all().delete()


def test_an_ou_goes_and_its_items_move_up(setup):
    root = root_unit(setup.organization)
    retail = make_unit(root, "Retail")
    cards = make_unit(retail, "Cards")
    kim = setup.person("kim", "auditor").user
    add_to_unit(cards, kim)
    item = make_item(setup.wallet, "Cards app", cards)
    OrgUnitAccess.objects.create(org_unit=root, portfolio_item=item)
    OrgUnitAccess.objects.create(org_unit=cards, portfolio_item=setup.wallet)

    url = f"org-units/{retail.pk}/"
    preview = setup.call("get", f"{url}delete-preview/", setup.reviewer)
    assert (preview["org_units"], preview["items"]) == (["Cards"], ["Cards app"])
    assert (preview["members"], preview["moved_to"]) == (["kim@example.com"], root.name)
    setup.call("delete", url, setup.engineer, 403)
    setup.call("delete", url, setup.reviewer, 204)

    item.refresh_from_db()
    assert item.owning_org_unit == root
    assert list(OrgUnit.objects.all()) == [root]
    assert not OrgUnitAccess.objects.exists()
    kim.refresh_from_db()
    assert kim.is_active
    change = AccessChange.objects.get(kind="org-unit")
    assert (change.before["name"], change.before["members"]) == (
        "Retail",
        ["kim@example.com"],
    )
    setup.call("delete", f"org-units/{root.pk}/", setup.reviewer, 400)
