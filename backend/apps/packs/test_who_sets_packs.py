"""Who sets packs, requirement sets and taxonomies on an item, and what stays when
one is taken off again."""

from django.core.files.uploadedfile import SimpleUploadedFile

from apps.compliance.models import (
    ItemFramework,
    StandardFramework,
    StandardRequirement,
)
from apps.controls.evidence import add_evidence
from apps.controls.models import Control, ControlRequirement, InheritanceOptOut
from apps.core.actors import Actor
from apps.core.mcp.api import dispatch
from apps.organizations.models import AccessChange
from apps.organizations.testing import root_item
from apps.organizations.tests.test_managing import ManagingSetup
from apps.threats.models import (
    ExternalTaxonomy,
    InstanceThreat,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatLibraryTaxonomyEntry,
)

from .models import ItemPack, LibraryPack
from .placement import set_framework, set_pack


class PackSetup(ManagingSetup):
    """The lead looks after Retail, which owns Payments and, below it, Card
    Issuing. The Audit tool belongs to another OU."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.components = cls.pack("cloud", "Cloud", "components")
        cls.standard = cls.framework("2026.1.1.1", ("1.1", "1.2", "1.3"))

    @staticmethod
    def pack(slug, name, pack_type, version="2026.1.1.1"):
        return LibraryPack.objects.create(
            slug=slug, name=name, pack_type=pack_type, version=version
        )

    @classmethod
    def framework(cls, version, codes):
        framework = StandardFramework.objects.create(
            source_pack=cls.pack("pci", "PCI", "requirements", version),
            slug="pci-dss",
            name="PCI DSS",
        )
        for code in codes:
            StandardRequirement.objects.create(
                organization=cls.organization,
                framework=framework,
                source="framework",
                section_code=code,
                description=f"Text of {code}",
            )
        return framework

    def requirement(self, code, framework=None):
        return (framework or self.standard).requirements.get(section_code=code)

    def set(self, item, **chosen):
        kind = "item-frameworks" if "framework" in chosen else "item-packs"
        body = {key: getattr(value, "pk", value) for key, value in chosen.items()} | {
            "portfolioItem": item.pk
        }
        return self.client.post(f"/api/{kind}/", body)

    def remove(self, row):
        kind = "item-packs" if isinstance(row, ItemPack) else "item-frameworks"
        return self.client.delete(f"/api/{kind}/{row.pk}/")

    def evidence_for(self, code, item=None):
        return add_evidence(
            item or self.issuing,
            Actor(self.admin),
            text="Scan",
            requirements=[self.requirement(code)],
        )


class WhoMaySetTests(PackSetup):
    def setUp(self):
        self.sign_in(self.lead)

    def test_an_ou_admin_sets_and_removes_on_items_their_ous_own(self):
        for item in (self.payments, self.issuing):
            self.assertEqual(
                self.set(item, libraryPack=self.components).status_code, 201
            )
            self.assertEqual(self.set(item, framework=self.standard).status_code, 201)
        for row in (
            *ItemPack.objects.filter(portfolio_item=self.issuing),
            *ItemFramework.objects.filter(portfolio_item=self.issuing),
        ):
            self.assertEqual(self.remove(row).status_code, 204)

    def test_another_ous_item_is_refused(self):
        self.assertEqual(
            self.set(self.audited, libraryPack=self.components).status_code, 404
        )
        # They reach the root item now, and still don't look after it.
        self.share_root_with_lead()
        root = root_item(self.organization)
        self.assertEqual(self.set(root, libraryPack=self.components).status_code, 403)
        row = set_pack(root, self.components, self.admin)
        self.assertEqual(self.remove(row).status_code, 403)
        self.assertTrue(ItemPack.objects.filter(pk=row.pk).exists())

    def share_root_with_lead(self):
        self.sign_in(self.admin)
        response = self.share("lead@harbour.test", root_item(self.organization))
        self.assertEqual(response.status_code, 201, response.content)
        self.sign_in(self.lead)

    def test_an_engineer_reads_and_changes_nothing(self):
        row = set_pack(self.issuing, self.components, self.admin)
        self.sign_in(self.engineer)
        listed = self.client.get(f"/api/item-packs/?portfolio_item={self.issuing.pk}")
        self.assertEqual([entry["id"] for entry in listed.json()], [row.pk])
        self.assertEqual(self.remove(row).status_code, 403)
        self.assertEqual(
            self.set(self.issuing, framework=self.standard).status_code, 403
        )
        self.assertEqual(
            self.client.post("/api/packs/validate/", {"slug": "cloud"}).status_code,
            403,
        )

    def test_the_item_and_my_access_say_who_may(self):
        def may_set(item):
            found = self.client.get(f"/api/portfolio-items/{item.pk}/").json()
            return found["maySetPacks"]

        self.assertTrue(may_set(self.payments))
        self.assertTrue(self.client.get("/api/my-access/").json()["canImportPacks"])
        self.sign_in(self.engineer)
        self.assertFalse(may_set(self.issuing))
        self.assertFalse(self.client.get("/api/my-access/").json()["canImportPacks"])

    def test_uploading_by_hand_and_removing_a_version_need_admin(self):
        upload = self.client.post(
            "/api/packs/upload/",
            {"file": SimpleUploadedFile("pack.tar.gz", b"x")},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 403)
        by_hand = self.client.post("/api/by-hand/threats/", {"name": "Own"})
        self.assertEqual(by_hand.status_code, 403)
        version = self.client.delete(f"/api/packs/{self.components.pk}/unimport/")
        self.assertEqual(version.status_code, 403)

    def test_a_connected_app_changes_nothing(self):
        row = set_pack(self.payments, self.components, self.admin)
        for user in (self.admin, self.lead):
            created = dispatch(
                user,
                "POST",
                "/api/item-frameworks/",
                None,
                {"portfolioItem": self.payments.pk, "framework": self.standard.pk},
            )
            deleted = dispatch(user, "DELETE", f"/api/item-packs/{row.pk}/", None, None)
            self.assertEqual((created[0], deleted[0]), (403, 403))

    def test_another_version_in_the_branch_names_only_items_they_reach(self):
        newer = self.pack("cloud", "Cloud", "components", "2026.2.1.1")
        set_pack(root_item(self.organization), newer, self.admin)
        refused = self.set(self.issuing, libraryPack=self.components)
        self.assertEqual(refused.status_code, 400)
        self.assertIn("set on an item above", str(refused.json()))
        self.assertNotIn(root_item(self.organization).name, str(refused.json()))


class TakingOffAnItemTests(PackSetup):
    """Nothing is deleted, and an OU admin can't make tested work disappear."""

    def setUp(self):
        self.row, _ = set_framework(self.payments, self.standard, self.admin)
        self.sign_in(self.lead)

    def requirement_codes(self, item):
        self.sign_in(self.admin)
        rows = self.client.get(f"/api/requirements/?portfolio_item={item.pk}").json()
        rows = rows["results"] if isinstance(rows, dict) else rows
        self.sign_in(self.lead)
        return {row["code"] for row in rows}

    def test_a_requirement_set_put_back_brings_everything_back(self):
        control = Control.objects.create(
            portfolio_item=self.payments, organization=self.organization, name="Encrypt"
        )
        ControlRequirement.objects.create(
            control=control,
            requirement=self.requirement("1.1"),
            portfolio_item=self.payments,
        )
        record = self.evidence_for("1.2")
        opt_out = InheritanceOptOut.objects.create(
            portfolio_item=self.issuing,
            requirement=self.requirement("1.3"),
            reason="No cards here",
            submitted_by=self.admin,
        )
        before = self.requirement_codes(self.issuing)
        self.assertEqual(len(before), 3)

        def satisfied():
            self.sign_in(self.admin)
            return self.client.get(f"/api/controls/{control.pk}/").json()["satisfies"]

        self.assertEqual(len(satisfied()), 1)
        self.assertEqual(self.remove(self.row).status_code, 204)
        self.assertEqual(
            (satisfied(), self.requirement_codes(self.issuing)), ([], set())
        )
        self.assertTrue(record.targets.exists())
        opt_out.refresh_from_db()
        self.assertIsNone(opt_out.ended_at)

        self.assertEqual(
            self.set(self.payments, framework=self.standard).status_code, 201
        )
        self.assertEqual(self.requirement_codes(self.issuing), before)
        self.assertEqual(len(satisfied()), 1)

    def test_an_ou_admin_cannot_drop_what_has_evidence_in_any_way(self):
        self.evidence_for("1.2")
        without = self.framework("2026.2.1.1", ("1.1", "1.3"))
        for refused in (
            self.remove(self.row),
            self.set(
                self.payments,
                framework=self.standard,
                requirements=[self.requirement("1.1").pk],
            ),
            self.set(self.payments, framework=without),
        ):
            self.assertEqual(refused.status_code, 400)
            self.assertIn("1 requirement of PCI DSS", str(refused.json()))
            self.assertIn("Ask an Admin", str(refused.json()))
        self.row.refresh_from_db()
        self.assertEqual(
            (self.row.framework, self.row.includes_all), (self.standard, True)
        )

        # Dropping only what nobody worked on is fine.
        kept = [self.requirement("1.2").pk]
        response = self.set(self.payments, framework=self.standard, requirements=kept)
        self.assertEqual(response.status_code, 201, response.content)
        self.sign_in(self.admin)
        self.assertEqual(self.remove(self.row).status_code, 204)

    def test_a_live_opt_out_counts_and_an_ended_one_does_not(self):
        opt_out = InheritanceOptOut.objects.create(
            portfolio_item=self.issuing,
            requirement=self.requirement("1.3"),
            reason="No cards here",
            submitted_by=self.admin,
        )
        self.assertEqual(self.remove(self.row).status_code, 400)
        opt_out.delete()
        self.assertEqual(self.remove(self.row).status_code, 204)

    def test_one_that_still_applies_from_above_can_be_removed(self):
        self.evidence_for("1.2")
        lower, _ = set_framework(self.issuing, self.standard, self.admin)
        self.assertEqual(self.remove(lower).status_code, 204)

    def test_the_question_before_says_what_happens_and_changes_nothing(self):
        self.evidence_for("1.2")
        url = f"/api/item-frameworks/{self.row.pk}/removal-preview/"
        answer = self.client.get(url).json()
        self.assertEqual(
            {key: answer[key] for key in answer if key != "refusal"},
            {
                "name": "PCI DSS",
                "itemName": "Payments",
                "itemsBelow": 2,
                "stillAppliesFrom": "",
                "requirements": 3,
                "requirementsWithWork": 1,
            },
        )
        self.assertIn("Ask an Admin", answer["refusal"])
        self.assertEqual(self.sign_in(self.admin).get(url).json()["refusal"], "")
        self.assertTrue(ItemFramework.objects.filter(pk=self.row.pk).exists())

    def test_every_change_is_in_the_history(self):
        AccessChange.objects.all().delete()
        self.set(
            self.payments,
            framework=self.standard,
            requirements=[self.requirement("1.1").pk],
        )
        self.set(self.payments, libraryPack=self.components)
        self.remove(ItemPack.objects.get())
        changes = AccessChange.objects.filter(kind="item-libraries").order_by("id")
        self.assertEqual(
            [(change.before, change.after) for change in changes],
            [
                (
                    {"name": "PCI DSS 2026.1.1.1"},
                    {"name": "PCI DSS 2026.1.1.1 (1 of 3 requirements)"},
                ),
                (None, {"name": str(self.components)}),
                ({"name": str(self.components)}, None),
            ],
        )
        self.assertEqual({change.changed_by for change in changes}, {self.lead})


class TaxonomiesOfAnItemTests(PackSetup):
    """A threat model offers, and a new threat gets, only what its item uses."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.taxonomies = {
            slug: cls.taxonomy(slug, code)
            for slug, code in (("stride", "tampering"), ("cwe", "CWE-89"))
        }
        cls.library_threat = ThreatLibrary.objects.create(
            source_pack=cls.components, slug="inject", name="Injection"
        )
        for entry in TaxonomyEntry.objects.all():
            ThreatLibraryTaxonomyEntry.objects.create(
                source_pack=cls.components,
                threat_library=cls.library_threat,
                taxonomy_entry=entry,
            )

    @classmethod
    def taxonomy(cls, slug, code):
        pack = cls.pack(f"{slug}-taxonomy", slug.upper(), "taxonomy")
        taxonomy = ExternalTaxonomy.objects.create(
            source_pack=pack, slug=slug, name=slug.upper()
        )
        TaxonomyEntry.objects.create(taxonomy=taxonomy, external_id=code, title=code)
        return pack

    def setUp(self):
        self.sign_in(self.admin)

    def offered(self):
        rows = self.client.get(
            f"/api/taxonomy-entries/?threat_model={self.model.pk}"
        ).json()
        rows = rows["results"] if isinstance(rows, dict) else rows
        return {row["externalId"] for row in rows}

    def add_threat(self):
        response = self.client.post(
            "/api/threats/",
            {
                "threatModel": self.model.pk,
                "threatLibrary": self.library_threat.pk,
                "wholeSystem": True,
            },
        )
        self.assertEqual(response.status_code, 201, response.content)
        threat = InstanceThreat.objects.get(pk=response.json()["id"])
        return {entry.external_id for entry in threat.taxonomy_entries.all()}

    def test_only_those_set_on_the_item_or_above(self):
        self.assertEqual((self.offered(), self.add_threat()), (set(), set()))
        set_pack(self.payments, self.taxonomies["stride"], self.admin)
        self.assertEqual(self.offered(), {"tampering"})
        self.assertEqual(self.add_threat(), {"tampering"})

    def test_tags_stay_when_the_taxonomy_is_taken_off(self):
        row = set_pack(self.payments, self.taxonomies["stride"], self.admin)
        self.add_threat()
        self.assertEqual(self.remove(row).status_code, 204)
        self.assertEqual(self.offered(), set())
        threat = InstanceThreat.objects.get()
        self.assertEqual(threat.taxonomy_entries.get().external_id, "tampering")
