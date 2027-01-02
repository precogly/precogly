"""Who reaches what: presets, moves, and one message for "missing" and "no access"."""

from rest_framework.test import APITestCase

from apps.core.actors import Actor
from apps.organizations.access import (
    NOT_FOUND_MESSAGE,
    Levels,
    approve_as,
    level_on,
    levels_by_item,
    people_who_reach,
)
from apps.organizations.models import (
    AccessChange,
    Organization,
    OrgUnitInvitation,
    User,
)
from apps.organizations.presets import PRESETS, Area
from apps.organizations.testing import (
    add_member,
    add_to_unit,
    make_item,
    make_organization,
    make_unit,
    root_item,
    root_unit,
)
from apps.systems.models import OrgUnitAccess, PortfolioItem
from apps.threat_models.models import ThreatModel
from apps.threat_models.versions import attest


class HarbourBank(APITestCase):
    """The example of the requirements: two OUs, a product line and two systems."""

    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("Harbour Bank")
        cls.retail = make_unit(root_unit(cls.organization), "Retail")
        cls.cards = make_unit(cls.retail, "Cards")
        cls.audit = make_unit(root_unit(cls.organization), "External audit")
        cls.payments = make_item(
            root_item(cls.organization), "Payments", cls.retail, "Product line"
        )
        cls.issuing = make_item(cls.payments, "Card Issuing", cls.cards, "Product")
        cls.authorization = make_item(cls.issuing, "Card authorization", cls.cards)
        cls.model = ThreatModel.objects.create(
            portfolio_item=cls.authorization, name="Checkout flow"
        )
        cls.admin = cls.person("admin")
        add_member(cls.organization, cls.admin)

    @staticmethod
    def person(name):
        return User.objects.create_user(f"{name}@harbour.test", "x", name=name)

    def sign_in(self, user):
        self.client.default_format = "json"
        self.client.force_authenticate(user)
        return self.client


class LevelTests(HarbourBank):
    def test_every_preset_on_every_action_of_a_threat_model(self):
        url = f"/api/threat-models/{self.model.pk}/"
        expected = {
            # preset: read, change, approve
            "engineer": (200, 200, 403),
            "security": (200, 200, 201),
            "grc": (200, 403, 403),
            "auditor": (200, 403, 403),
        }
        self.assertEqual(set(expected), set(PRESETS))
        attest(self.model, Actor(self.admin))
        for preset, statuses in expected.items():
            person = self.person(preset)
            add_to_unit(self.cards, person, preset)
            client = self.sign_in(person)
            with self.subTest(preset=preset):
                self.assertEqual(
                    (
                        client.get(url).status_code,
                        client.patch(url, {"description": preset}).status_code,
                        client.post(f"{url}versions/1/reviews/").status_code,
                    ),
                    statuses,
                )

    def test_a_membership_covers_the_ous_and_items_below(self):
        lead = self.person("lead")
        add_to_unit(self.retail, lead, "grc")
        self.assertEqual(
            set(levels_by_item(lead)),
            {self.payments.pk, self.issuing.pk, self.authorization.pk},
        )

    def test_the_highest_level_per_area_wins(self):
        person = self.person("both")
        add_to_unit(self.retail, person, "grc")
        add_to_unit(self.cards, person, "engineer")
        self.assertEqual(levels_by_item(person)[self.payments.pk], Levels(1, 3, 1))
        self.assertEqual(levels_by_item(person)[self.authorization.pk], Levels(2, 3, 2))

    def test_access_given_to_another_ou_covers_only_that_branch(self):
        auditor = self.person("auditor")
        add_to_unit(self.audit, auditor, "auditor")
        self.assertEqual(levels_by_item(auditor), {})
        OrgUnitAccess.objects.create(
            org_unit=self.audit, portfolio_item=self.authorization
        )
        self.assertEqual(set(levels_by_item(auditor)), {self.authorization.pk})

    def test_risk_assessments_off_reads_as_invisible(self):
        Organization.objects.update(risk_assessments_enabled=False)
        person = self.person("grc")
        add_to_unit(self.cards, person, "grc")
        self.assertEqual(
            level_on(person, Area.RISK_ASSESSMENTS, self.authorization.pk), 0
        )
        self.assertEqual(level_on(person, Area.THREAT_MODELS, self.authorization.pk), 1)

    def test_people_who_reach_an_item(self):
        lead, engineer, stranger = map(self.person, ("lead", "engineer", "stranger"))
        add_to_unit(self.retail, lead)
        add_to_unit(self.cards, engineer)
        add_to_unit(self.audit, stranger)
        self.assertEqual(set(people_who_reach(self.payments)), {self.admin, lead})
        self.assertEqual(
            set(people_who_reach(self.authorization)), {self.admin, lead, engineer}
        )


class MoveTests(HarbourBank):
    def test_moving_an_ou_changes_access_at_once(self):
        lead = self.person("lead")
        add_to_unit(self.retail, lead)
        response = self.sign_in(self.admin).patch(
            f"/api/org-units/{self.cards.pk}/", {"parent": self.audit.pk}
        )
        self.assertEqual(response.status_code, 200, response.content)
        # Payments is Retail's own, and passes down whoever owns what is below.
        self.assertEqual(len(levels_by_item(lead)), 3)
        auditor = self.person("auditor")
        add_to_unit(self.audit, auditor, "auditor")
        self.assertEqual(
            set(levels_by_item(auditor)), {self.issuing.pk, self.authorization.pk}
        )

    def test_moving_an_item_changes_access_at_once(self):
        lead = self.person("lead")
        add_to_unit(self.retail, lead)
        response = self.sign_in(self.admin).patch(
            f"/api/portfolio-items/{self.issuing.pk}/",
            {"parent": root_item(self.organization).pk},
        )
        self.assertEqual(response.status_code, 200, response.content)
        # Cards is under Retail, so its own items stay reachable for the lead.
        self.assertIn(self.issuing.pk, levels_by_item(lead))
        self.client.patch(
            f"/api/portfolio-items/{self.issuing.pk}/",
            {"owningOrgUnit": self.audit.pk},
        )
        self.assertNotIn(self.issuing.pk, levels_by_item(lead))
        self.assertEqual(AccessChange.objects.filter(kind="org-unit-access").count(), 1)

    def test_nothing_moves_below_itself_or_out_of_order(self):
        client = self.sign_in(self.admin)
        loop = client.patch(
            f"/api/portfolio-items/{self.payments.pk}/",
            {"parent": self.authorization.pk},
        )
        self.assertEqual(loop.status_code, 400)
        order = client.post(
            "/api/portfolio-items/",
            {
                "name": "Too deep",
                "parent": self.authorization.pk,
                "type": self.payments.type_id,
            },
        )
        self.assertEqual(order.status_code, 400)
        root = root_item(self.organization)
        self.assertEqual(
            client.delete(f"/api/portfolio-items/{root.pk}/").status_code, 400
        )

    def test_a_new_item_starts_with_its_parents_owner(self):
        response = self.sign_in(self.admin).post(
            "/api/portfolio-items/",
            {
                "name": "Tokenization",
                "parent": self.issuing.pk,
                "type": self.authorization.type_id,
            },
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["owningOrgUnit"], self.cards.pk)
        self.assertEqual(
            [step["name"] for step in response.json()["path"]],
            ["Harbour Bank", "Payments", "Card Issuing"],
        )


class OutsiderTests(HarbourBank):
    def test_missing_and_no_access_read_the_same(self):
        outsider = self.person("outsider")
        add_to_unit(self.audit, outsider, "security")
        client = self.sign_in(outsider)
        for path, missing in (
            (f"/api/threat-models/{self.model.pk}/", "/api/threat-models/999999/"),
            (
                f"/api/portfolio-items/{self.authorization.pk}/",
                "/api/portfolio-items/999999/",
            ),
            (
                f"/api/threat-models/{self.model.pk}/assumptions/",
                "/api/threat-models/999999/assumptions/",
            ),
        ):
            with self.subTest(path=path):
                hidden, absent = client.get(path), client.get(missing)
                self.assertEqual((hidden.status_code, absent.status_code), (404, 404))
                self.assertEqual(hidden.content, absent.content)
                self.assertEqual(hidden.json()["detail"], NOT_FOUND_MESSAGE)
        created = client.post(
            "/api/threat-models/",
            {"name": "Planted", "portfolioItem": self.authorization.pk},
        )
        self.assertEqual(created.status_code, 404, created.content)

    def test_settings_are_for_admins(self):
        engineer = self.person("engineer")
        add_member(self.organization, engineer, "engineer")
        client = self.sign_in(engineer)
        for path in (
            "/api/people/",
            "/api/memberships/",
            "/api/invitations/",
            "/api/org-unit-access/",
            "/api/access-changes/",
            "/api/email-settings/",
            "/api/setup-checklist/",
        ):
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 403)
        for method, path, body in (
            ("post", "/api/org-units/", {"name": "X", "parent": self.retail.pk}),
            ("patch", f"/api/organizations/{self.organization.pk}/", {"name": "X"}),
            ("put", "/api/org-unit-types/", []),
            ("patch", f"/api/portfolio-items/{self.payments.pk}/", {"name": "X"}),
        ):
            with self.subTest(path=path, method=method):
                response = getattr(client, method)(path, body)
                self.assertEqual(response.status_code, 403, response.content)

    def test_an_admin_with_no_membership_manages_items_but_opens_none(self):
        manager = self.person("manager")
        self.organization.members.create(user=manager, is_admin=True)
        client = self.sign_in(manager)
        self.assertEqual(client.get("/api/portfolio-items/").json(), [])
        self.assertEqual(
            len(client.get("/api/portfolio-items/?manage=true").json()),
            PortfolioItem.objects.count(),
        )
        self.assertEqual(
            client.get(f"/api/threat-models/{self.model.pk}/").status_code, 404
        )


class ApprovalTests(HarbourBank):
    def approve(self, user, setting, submitted_by, reason=""):
        Organization.objects.update(second_approver=setting)
        return approve_as(
            user,
            Area.THREAT_MODELS,
            self.authorization.pk,
            submitted_by_id=submitted_by.pk,
            override_reason=reason,
        )["approval_method"]

    def test_the_second_approver_setting(self):
        from rest_framework.exceptions import PermissionDenied, ValidationError

        security = self.person("security")
        add_to_unit(self.cards, security, "security")
        self.assertEqual(self.approve(security, "strict", self.admin), "second-person")
        self.assertEqual(self.approve(security, "off", security), "self")
        with self.assertRaises(PermissionDenied):
            self.approve(security, "admin-override", security, "holiday")
        with self.assertRaises(ValidationError):
            self.approve(self.admin, "admin-override", self.admin)
        self.assertEqual(
            self.approve(self.admin, "admin-override", self.admin, "holiday"),
            "admin-override",
        )
        with self.assertRaises(PermissionDenied):
            self.approve(self.admin, "strict", self.admin, "holiday")


LEVELS = {
    "threatModelsLevel": "write",
    "riskAssessmentsLevel": "invisible",
    "verificationsLevel": "write",
}


class PeopleTests(HarbourBank):
    def add(self, email):
        return self.sign_in(self.admin).post(
            "/api/memberships/", {"email": email, "orgUnit": self.cards.pk, **LEVELS}
        )

    def test_someone_with_an_account_is_added_at_once(self):
        person = self.person("okafor")
        response = self.add("Okafor@harbour.test")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["membership"]["preset"], "engineer")
        self.assertIn(self.authorization.pk, levels_by_item(person))
        self.assertEqual(AccessChange.objects.get().person, person)

    def test_an_invitation_needs_the_link_and_the_right_account(self):
        response = self.add("kim@harbour.test").json()
        self.assertFalse(response["emailSent"])
        token = response["invitation"]["link"].rsplit("/", 1)[-1]
        path = f"/api/invite/{token}/"

        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(path).json()["email"], "kim@harbour.test")
        self.assertEqual(self.client.post(path).status_code, 401)

        # Signing up with the address opens nothing on its own.
        kim = self.person("kim")
        self.assertEqual(levels_by_item(kim), {})
        thief = self.person("thief")
        self.assertEqual(self.sign_in(thief).post(path).status_code, 403)
        self.assertEqual(self.sign_in(kim).post(path).status_code, 200)
        self.assertIn(self.authorization.pk, levels_by_item(kim))
        self.assertEqual(self.client.post(path).status_code, 410)

    def test_a_cancelled_or_forged_invitation_is_refused(self):
        response = self.add("kim@harbour.test").json()["invitation"]
        token = response["link"].rsplit("/", 1)[-1]
        self.client.delete(f"/api/invitations/{response['id']}/")
        self.assertFalse(OrgUnitInvitation.objects.exists())
        for value in (token, "forged"):
            self.assertEqual(self.client.get(f"/api/invite/{value}/").status_code, 404)

    def test_the_last_admin_stays(self):
        client = self.sign_in(self.admin)
        for change in ({"isAdmin": False}, {"isActive": False}):
            response = client.patch(f"/api/people/{self.admin.pk}/", change)
            self.assertEqual(response.status_code, 400, response.content)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

    def test_only_someone_who_has_signed_in_becomes_admin(self):
        from django.utils import timezone

        person = self.person("diaz")
        client = self.sign_in(self.admin)
        path = f"/api/people/{person.pk}/"
        self.assertEqual(client.patch(path, {"isAdmin": True}).status_code, 400)
        User.objects.filter(pk=person.pk).update(last_login=timezone.now())
        response = client.patch(path, {"isAdmin": True})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["isAdmin"])
        self.assertEqual(AccessChange.objects.get(kind="admin").person, person)

    def test_a_copied_reset_link_is_recorded(self):
        person = self.person("diaz")
        response = self.sign_in(self.admin).post(f"/api/people/{person.pk}/reset-link/")
        self.assertIn("/reset-password/", response.json()["link"])
        self.assertEqual(
            AccessChange.objects.get(kind="password-reset-link").person, person
        )


class SettingsTests(HarbourBank):
    def test_types_are_named_ordered_and_protected(self):
        client = self.sign_in(self.admin)
        path = "/api/portfolio-item-types/"
        line, product, system = client.get(path).json()
        swapped = client.put(path, [system, product, line])
        self.assertEqual(swapped.status_code, 400, "the tree still uses this order")
        removed = client.put(path, [product, system])
        self.assertEqual(removed.status_code, 400)
        saved = client.put(
            path, [line, {**product, "name": "Service"}, {"name": "Part"}, system]
        )
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(
            [row["name"] for row in saved.json()],
            ["Product line", "Service", "Part", "System"],
        )

    def test_the_name_is_shared_with_both_roots(self):
        self.sign_in(self.admin).patch(
            f"/api/org-units/{root_unit(self.organization).pk}/", {"name": "HB"}
        )
        self.organization.refresh_from_db()
        self.assertEqual(self.organization.name, "HB")
        self.assertEqual(root_item(self.organization).name, "HB")

    def test_setting_changes_are_recorded(self):
        self.sign_in(self.admin).patch(
            f"/api/organizations/{self.organization.pk}/", {"secondApprover": "strict"}
        )
        change = AccessChange.objects.get(kind="organization-setting")
        self.assertEqual(change.after, {"second_approver": "strict"})
        self.assertEqual(change.changed_by, self.admin)

    def test_the_life_of_an_item_is_recorded(self):
        client = self.sign_in(self.admin)
        items = "/api/portfolio-items/"
        created = client.post(
            items,
            {
                "name": "Gateway",
                "parent": self.issuing.pk,
                "type": self.authorization.type_id,
            },
        )
        self.assertEqual(created.status_code, 201, created.data)
        item = PortfolioItem.objects.get(name="Gateway")
        client.patch(f"{items}{item.pk}/", {"description": "No new name"})
        client.patch(f"{items}{item.pk}/", {"name": "Pay gateway"})
        ThreatModel.objects.create(portfolio_item=item, name="Refunds")
        self.assertEqual(client.delete(f"{items}{item.pk}/").status_code, 204)

        rows = AccessChange.objects.filter(kind="portfolio-item").order_by("id")
        self.assertEqual(
            [(row.before, row.after) for row in rows],
            [
                (None, {"name": "Gateway"}),
                ({"name": "Gateway"}, {"name": "Pay gateway"}),
                ({"name": "Pay gateway", "threat_models": ["Refunds"]}, None),
            ],
        )
        self.assertEqual({row.changed_by for row in rows}, {self.admin})

    def test_an_item_that_stays_is_not_recorded_as_deleted(self):
        response = self.sign_in(self.admin).delete(
            f"/api/portfolio-items/{root_item(self.organization).pk}/"
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(AccessChange.objects.filter(kind="portfolio-item").exists())

    def test_a_deleted_threat_model_leaves_a_record(self):
        engineer = self.person("engineer")
        add_to_unit(self.cards, engineer)
        response = self.sign_in(engineer).delete(f"/api/threat-models/{self.model.pk}/")
        self.assertEqual(response.status_code, 200, response.data)

        change = AccessChange.objects.get(kind="threat-model")
        self.assertEqual(change.before, {"name": "Checkout flow"})
        self.assertEqual(change.changed_by, engineer)
        self.assertEqual(change.portfolio_item, self.authorization)

    def test_the_mail_password_is_never_returned_and_stays_with_its_server(self):
        client = self.sign_in(self.admin)
        details = {
            "host": "smtp.harbour.test",
            "port": 587,
            "security": "starttls",
            "username": "precogly",
            "fromAddress": "precogly@harbour.test",
        }
        with self.settings(AI_SECRET_KEY="a-long-test-secret"):
            saved = client.put(
                "/api/email-settings/", {**details, "password": "hunter2"}
            )
            self.assertEqual(saved.status_code, 200, saved.content)
            self.assertTrue(saved.json()["hasPassword"])
            self.assertNotIn(
                "hunter2", client.get("/api/email-settings/").content.decode()
            )
            moved = client.put("/api/email-settings/", {**details, "host": "evil.test"})
            self.assertEqual(moved.status_code, 400)
        with self.settings(AI_SECRET_KEY=""):
            refused = client.put(
                "/api/email-settings/", {**details, "password": "other"}
            )
            self.assertEqual(refused.status_code, 400)

    def test_the_setup_list_is_ticked_by_hand_only(self):
        client = self.sign_in(self.admin)
        url = "/api/setup-checklist/"

        def done():
            steps = client.get(url).json()["steps"]
            self.assertEqual(len(steps), 11)
            return [step["id"] for step in steps if step["done"]]

        # There are OUs and items, and still nothing is ticked.
        self.assertEqual(done(), [])
        client.post(url, {"step": "email", "done": True})
        client.post(url, {"step": "library-pack", "done": True})
        self.assertEqual(done(), ["library-pack", "email"])
        client.post(url, {"step": "email", "done": False})
        self.assertEqual(done(), ["library-pack"])
        self.assertEqual(
            client.post(url, {"step": "nope", "done": True}).status_code, 400
        )
        self.assertTrue(client.post(url, {"hidden": True}).json()["hidden"])
        self.assertFalse(client.post(url, {"hidden": False}).json()["hidden"])
        self.assertEqual(done(), ["library-pack"])
        engineer = self.person("engineer")
        add_to_unit(self.cards, engineer)
        self.assertEqual(self.sign_in(engineer).get(url).status_code, 403)

    def test_the_scope_is_remembered_and_limited_to_own_ous(self):
        lead = self.person("lead")
        add_to_unit(self.retail, lead)
        client = self.sign_in(lead)
        saved = client.put(
            "/api/my-scope/", {"orgUnit": self.cards.pk, "includesChildren": False}
        )
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(client.get("/api/my-scope/").json()["orgUnit"], self.cards.pk)
        refused = client.put("/api/my-scope/", {"orgUnit": self.audit.pk})
        self.assertEqual(refused.status_code, 400)
