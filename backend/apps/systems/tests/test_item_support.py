"""The version and support dates of an item."""

from apps.organizations.tests.test_access import HarbourBank
from apps.systems.models import PortfolioItem
from apps.threat_models.tmbom.exporter.portfolio import export_portfolio


class SupportDateTests(HarbourBank):
    def change(self, item, **values):
        return self.client.patch(f"/api/portfolio-items/{item.pk}/", values)

    def setUp(self):
        self.sign_in(self.admin)

    def test_they_are_optional_kept_and_in_order(self):
        response = self.change(
            self.issuing,
            lifecycleState="production",
            version="2026 Q1",
            placedOnMarketOn="2026-01-15",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(response.json()["supportEndsOn"])
        refused = self.change(self.issuing, supportEndsOn="2025-12-31")
        self.assertIn("supportEndsOn", refused.json())
        self.assertEqual(
            self.change(self.issuing, supportEndsOn="2031-01-15").status_code, 200
        )
        self.change(self.issuing, lifecycleState="decommissioned")
        item = PortfolioItem.objects.get(pk=self.issuing.pk)
        self.assertEqual(str(item.support_ends_on), "2031-01-15")
        report = self.client.get(f"/api/portfolio-items/{item.pk}/report/").json()
        self.assertEqual(report["item"]["placedOnMarketOn"], "2026-01-15")

    def test_the_organization_itself_has_none(self):
        self.assertEqual(
            self.change(self.payments.parent, version="1").status_code, 400
        )

    def test_the_portfolio_document_holds_them(self):
        PortfolioItem.objects.filter(pk=self.issuing.pk).update(
            version="4.2.1", support_ends_on="2031-01-15"
        )
        document = export_portfolio(self.organization)
        component = next(
            entry
            for entry in document["definitions"]["components"]
            if entry["name"] == "Card Issuing"
        )
        self.assertEqual(component["version"], "4.2.1")
        self.assertIn(
            {"name": "precogly:support-ends-on", "value": "2031-01-15"},
            component["properties"],
        )
