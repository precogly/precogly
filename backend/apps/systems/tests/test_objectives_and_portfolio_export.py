"""Business objectives on items, and the portfolio document."""

import pytest

from apps.risks.tests.test_risk_api import RiskSetup
from apps.systems.models import OrgUnitAccess, PortfolioItem

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    return RiskSetup()


def test_an_item_shows_its_own_and_inherited_objectives(setup):
    for item in (setup.wallet, setup.api, setup.app):
        setup.call(
            "post",
            "business-objectives/",
            setup.engineer,
            201,
            portfolio_item=item.pk,
            name=f"Keep {item.name}",
        )
    shown = setup.call("get", f"business-objectives/?portfolio_item={setup.api.pk}")
    assert {row["item_name"] for row in shown} == {"Wallet", "Wallet API"}


def test_write_on_either_area_edits_and_read_does_not(setup):
    body = {"portfolio_item": setup.wallet.pk, "name": "Trust"}
    made = setup.call("post", "business-objectives/", setup.grc, 201, **body)
    auditor = setup.person("auditor", "auditor")
    setup.call("post", "business-objectives/", auditor, 403, **body)
    url = f"business-objectives/{made['id']}/"
    setup.call("patch", url, auditor, 403, name="X")
    setup.call("patch", url, setup.engineer, name="Customer trust")
    setup.call("delete", url, setup.engineer, 204)


def test_an_objective_tells_what_points_at_it(setup):
    objective = setup.call(
        "post",
        "business-objectives/",
        setup.grc,
        201,
        portfolio_item=setup.wallet.pk,
        name="Trust",
    )
    setup.threat().business_objectives.add(objective["id"])
    setup.risk(business_objective_ids=[objective["id"]])
    url = f"business-objectives/{objective['id']}/"
    assert setup.call("get", url)["traced_from"] == {
        "risks": 1,
        "threats": [{"item_name": "Wallet API", "count": 1}],
    }


def test_the_portfolio_document_holds_both_trees(setup):
    PortfolioItem.objects.filter(pk=setup.wallet.pk).update(
        criticality="high",
        certifications=[{"standard": "ISO 27001"}],
        links=[{"label": "Wiki", "url": "https://example.com"}],
    )
    unit = setup.wallet.owning_org_unit
    OrgUnitAccess.objects.get_or_create(portfolio_item=setup.wallet, org_unit=unit)
    admin = setup.person("admin", "security")
    setup.call("get", "portfolio-items/export/cyclonedx/", setup.grc, 403)
    document = setup.call("get", "portfolio-items/export/cyclonedx/", admin).json()
    names = {row["refId"]: row["name"] for row in document["definitions"]["components"]}
    children = {
        names[row["subject"]["ref"]]: {
            names[child["ref"]] for child in row["components"]
        }
        for row in document["inventories"]
    }
    assert children["Wallet"] == {"Wallet API", "Mobile app"}
    assert document["definitions"]["parties"][0]["organization"]["name"]
    again = setup.call("get", "portfolio-items/export/cyclonedx/", admin).json()
    assert again["version"] == document["version"]
