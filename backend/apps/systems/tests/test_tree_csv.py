"""The OU tree and the portfolio tree as CSV files."""

from django.core.files.uploadedfile import SimpleUploadedFile

from apps.organizations.models import OrgUnit, OrgUnitType
from apps.organizations.tests.test_access import HarbourBank
from apps.systems.models import PortfolioItem, PortfolioItemType

UNITS = "/api/org-units"
ITEMS = "/api/portfolio-items"


class TreeCsvTests(HarbourBank):
    def setUp(self):
        self.sign_in(self.admin)

    def send(self, tree, text, confirm=True):
        upload = SimpleUploadedFile("tree.csv", text.encode())
        data = {"file": upload, **({"confirm": "true"} if confirm else {})}
        return self.client.post(f"{tree}/import-csv/", data, format="multipart")

    def example(self, tree):
        """As it is copied into a spreadsheet, and saved as tab-separated text."""
        found = self.client.get(f"{tree}/example-csv/").json()
        return "\n".join("\t".join(row) for row in [found["columns"], *found["rows"]])

    def test_a_preview_saves_nothing(self):
        found = self.send(UNITS, "path,type\nEngineering,Department", confirm=False)
        self.assertEqual(found.json()["added"], ["Engineering"])
        self.assertEqual(found.json()["newTypes"], ["Department"])
        self.assertFalse(found.json()["saved"])
        self.assertFalse(OrgUnit.objects.filter(name="Engineering").exists())
        self.assertFalse(OrgUnitType.objects.exists())

    def test_the_examples_import_one_after_the_other(self):
        for tree in (UNITS, ITEMS):
            example = self.example(tree)
            result = self.send(tree, example).json()
            self.assertEqual(result["errors"], [])
            self.assertTrue(result["saved"])
        product = PortfolioItem.objects.get(name="Product A")
        self.assertEqual(product.owning_org_unit.name, "Team A")
        self.assertEqual(product.criticality, "high")
        self.assertEqual(
            list(OrgUnitType.objects.values_list("name", flat=True)),
            ["Department", "Team"],
        )

    def test_an_example_has_a_level_for_every_type(self):
        for position, name in enumerate(("Department", "Tribe", "Team", "Sub-Team"), 1):
            OrgUnitType.objects.create(
                organization=self.organization, name=name, position=position
            )
        deepest = "Department A/Tribe A/Team A/Sub-Team A"
        self.assertIn(f"\n{deepest}\tSub-Team\t", self.example(UNITS))
        for tree in (UNITS, ITEMS):
            result = self.send(tree, self.example(tree)).json()
            self.assertEqual((result["errors"], result["newTypes"]), ([], []))
            self.assertTrue(result["saved"])

    def test_an_export_comes_back_without_a_change(self):
        PortfolioItem.objects.filter(pk=self.issuing.pk).update(
            name="Cards / Issuing", description="=1+1", criticality="moderate"
        )
        for tree in (UNITS, ITEMS):
            exported = self.client.get(f"{tree}/export-csv/").content.decode()
            result = self.send(tree, exported).json()
            self.assertEqual(result["errors"], [])
            self.assertEqual((result["added"], result["changed"]), ([], []))
            self.assertEqual(result["unchanged"], 3)

    def test_filled_in_cells_change_a_row_and_empty_ones_do_not(self):
        PortfolioItem.objects.filter(pk=self.payments.pk).update(description="Kept")
        result = self.send(
            ITEMS,
            "path;type;owning_ou;criticality;description\npayments;;External audit;medium;",
        ).json()
        self.assertEqual(result["changed"], ["payments"])
        self.payments.refresh_from_db()
        self.assertEqual(self.payments.name, "Payments")
        self.assertEqual(self.payments.owning_org_unit, self.audit)
        self.assertEqual(self.payments.criticality, "moderate")
        self.assertEqual(self.payments.description, "Kept")

    def test_one_wrong_row_saves_none(self):
        result = self.send(
            ITEMS,
            "path,type,owning_ou,criticality,Cost center\n"
            "Lending,Product line,,,7\n"
            "Lending,Product line,,,\n"
            "Nowhere/Loans,Product,,,\n"
            "Savings,Product line,Mars,,\n"
            "Funds,Product line,,huge,\n"
            "Stocks,,,,\n"
            "Payments/Wrong way,Product line,,,\n",
        ).json()
        self.assertEqual(
            [error["row"] for error in result["errors"]], [3, 4, 5, 6, 7, 8]
        )
        self.assertIn("row 2", result["errors"][0]["message"])
        self.assertEqual(result["ignoredColumns"], ["Cost center"])
        self.assertFalse(result["saved"])
        self.assertFalse(PortfolioItem.objects.filter(name="Lending").exists())

    def test_new_types_follow_the_tree_not_the_file(self):
        result = self.send(
            UNITS,
            "path,type\nBank/Loans/Desk,Squad\nBank/Loans,Area\nBank,Area\n",
        ).json()
        self.assertEqual(result["errors"], [])
        types = OrgUnitType.objects.values_list("name", "can_nest")
        self.assertEqual(list(types), [("Area", True), ("Squad", False)])

    def test_a_code_is_used_once(self):
        result = self.send(UNITS, "path,code\nLegal,L\nLogistics,L\n").json()
        self.assertEqual([error["row"] for error in result["errors"]], [3])

    def test_a_file_that_is_no_tree_is_refused(self):
        for text in ("", "name,type\nA,B", "path,type\n"):
            self.assertEqual(self.send(UNITS, text).status_code, 400)

    def test_it_is_for_admins(self):
        self.sign_in(self.person("reader"))
        for tree in (UNITS, ITEMS):
            self.assertEqual(self.send(tree, "path\nA").status_code, 403)
            for name in ("export-csv", "example-csv"):
                self.assertEqual(self.client.get(f"{tree}/{name}/").status_code, 403)
        self.assertEqual(PortfolioItemType.objects.count(), 3)
