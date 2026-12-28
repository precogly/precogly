"""OU admins and sharing: who may give access, and never more than their own."""

from urllib.parse import unquote

from apps.core.mcp.api import dispatch
from apps.organizations.access import Levels, levels_by_item, people_who_reach
from apps.organizations.invitations import invite
from apps.organizations.models import (
    AccessChange,
    Membership,
    Organization,
    OrgUnitInvitation,
    User,
)
from apps.organizations.presets import PRESETS
from apps.organizations.testing import add_to_unit, make_item, root_unit
from apps.systems.models import OrgUnitAccess, PersonAccess

from .test_access import HarbourBank


def words(threat_models, risks, verifications):
    return {
        "threatModelsLevel": threat_models,
        "riskAssessmentsLevel": risks,
        "verificationsLevel": verifications,
    }


ENGINEER = words("write", "invisible", "write")
SECURITY = words("approve", "read", "approve")
READER = words("read", "invisible", "read")


class ManagingSetup(HarbourBank):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # An engineer who looks after Retail, and so Cards below it.
        cls.lead = cls.person("lead")
        cls.lead_membership = add_to_unit(cls.retail, cls.lead)
        cls.lead_membership.is_org_unit_admin = True
        cls.lead_membership.save()
        cls.engineer = cls.person("engineer")
        cls.in_cards = add_to_unit(cls.cards, cls.engineer, "auditor")
        cls.outsider = cls.person("outsider")
        cls.in_audit = add_to_unit(cls.audit, cls.outsider, "auditor")
        cls.audited = make_item(cls.payments.parent, "Audit tool", cls.audit)

    def add(self, email, unit, levels=ENGINEER, **more):
        return self.client.post(
            "/api/memberships/", {"email": email, "orgUnit": unit.pk, **levels, **more}
        )

    def share(self, email, item, levels=ENGINEER):
        return self.client.post(
            "/api/person-access/",
            {"email": email, "portfolioItem": item.pk, **levels},
        )


class OrgUnitAdminTests(ManagingSetup):
    def setUp(self):
        self.sign_in(self.lead)

    def test_they_see_only_their_ous_and_the_people_in_them(self):
        # The engineer is also in an OU that is not the lead's.
        add_to_unit(self.audit, self.engineer, "grc")
        people = self.client.get("/api/people/").json()
        self.assertEqual({row["name"] for row in people}, {"lead", "engineer"})
        shown = {
            membership["orgUnitName"]
            for row in people
            for membership in row["memberships"]
        }
        self.assertEqual(shown, {"Retail", "Cards"})
        self.assertEqual(
            self.client.get(f"/api/people/{self.outsider.pk}/").status_code, 404
        )
        url = f"/api/memberships/{self.in_audit.pk}/"
        self.assertEqual(self.client.patch(url, READER).status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)

    def test_they_add_people_in_their_ous_only(self):
        self.assertEqual(self.add("outsider@harbour.test", self.cards).status_code, 201)
        self.assertEqual(self.add("new@harbour.test", self.retail).status_code, 201)
        self.assertEqual(self.add("new@harbour.test", self.audit).status_code, 403)
        root = root_unit(self.organization)
        self.assertEqual(self.add("new@harbour.test", root).status_code, 403)

    def test_they_give_at_most_their_own_level_in_each_area(self):
        response = self.add("new@harbour.test", self.cards, SECURITY)
        self.assertEqual(response.status_code, 403)
        self.assertIn("Threat Models", response.json()["detail"])
        risks_only = words("read", "read", "read")
        self.assertEqual(
            self.add("new@harbour.test", self.cards, risks_only).status_code, 403
        )
        # A level they have through another membership above counts too.
        add_to_unit(root_unit(self.organization), self.lead, "auditor")
        self.assertEqual(
            self.add("new@harbour.test", self.cards, risks_only).status_code, 201
        )

    def test_they_lower_someone_who_has_more_but_never_raise(self):
        senior = add_to_unit(self.cards, self.person("senior"), "security")
        url = f"/api/memberships/{senior.pk}/"
        lowered = words("write", "read", "approve")
        self.assertEqual(self.client.patch(url, lowered).status_code, 200)
        self.assertEqual(self.client.patch(url, SECURITY).status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 204)

    def test_they_cannot_raise_themselves(self):
        self.lead_membership.threat_models_level = 1
        self.lead_membership.save()
        # They have more through another OU admin row, and still can't.
        add_to_unit(root_unit(self.organization), self.lead, "security")
        url = f"/api/memberships/{self.lead_membership.pk}/"
        self.assertEqual(self.client.patch(url, ENGINEER).status_code, 403)
        self.assertEqual(self.add("lead@harbour.test", self.cards).status_code, 403)
        self.assertEqual(
            self.share("lead@harbour.test", self.issuing, SECURITY).status_code, 403
        )

    def test_they_make_someone_an_ou_admin_and_it_is_recorded(self):
        url = f"/api/memberships/{self.in_cards.pk}/"
        response = self.client.patch(url, {"isOrgUnitAdmin": True})
        self.assertEqual(response.status_code, 200, response.content)
        change = AccessChange.objects.first()
        self.assertEqual((change.changed_by, change.person), (self.lead, self.engineer))
        self.assertFalse(change.before["is_org_unit_admin"])
        self.assertTrue(change.after["is_org_unit_admin"])
        self.assertTrue(
            self.sign_in(self.engineer).get("/api/my-access/").json()["managesPeople"]
        )

    def test_an_invitation_can_make_an_ou_admin(self):
        response = self.add("new@harbour.test", self.cards, isOrgUnitAdmin=True)
        token = response.json()["invitation"]["link"].rsplit("/", 1)[1]
        newcomer = User.objects.create_user("new@harbour.test", "x")
        self.sign_in(newcomer).post(f"/api/invite/{token}/")
        self.assertTrue(Membership.objects.get(user=newcomer).is_org_unit_admin)
        # Adding them again with other levels leaves them one.
        self.sign_in(self.lead)
        self.add("new@harbour.test", self.cards, READER)
        self.assertTrue(Membership.objects.get(user=newcomer).is_org_unit_admin)

    def test_no_link_or_renewal_of_an_invitation_that_gives_more(self):
        """Whoever has the link creates the account, with everything in it."""
        big = invite(
            email="big@harbour.test",
            org_unit=self.cards,
            levels=PRESETS["security"].as_fields(),
            invited_by=self.admin,
        )
        row = self.client.get("/api/invitations/").json()[0]
        self.assertEqual((row["id"], row["link"]), (big.pk, ""))
        url = f"/api/invitations/{big.pk}/"
        self.assertEqual(self.client.post(f"{url}renew/").status_code, 403)
        lowered = self.client.patch(url, words("write", "invisible", "write"))
        self.assertIn("/invite/", lowered.json()["link"])

    def test_the_account_itself_the_trees_and_the_settings_are_for_admins(self):
        for method, path in (
            ("patch", f"people/{self.engineer.pk}/"),
            ("post", f"people/{self.engineer.pk}/reset-link/"),
            ("post", f"people/{self.engineer.pk}/send-reset/"),
            ("patch", f"org-units/{self.cards.pk}/"),
            ("delete", f"org-units/{self.cards.pk}/"),
            ("patch", f"portfolio-items/{self.issuing.pk}/"),
            ("delete", f"portfolio-items/{self.issuing.pk}/"),
            ("get", "access-changes/"),
            ("get", "email-settings/"),
            ("get", "setup-checklist/"),
            ("patch", f"organizations/{self.organization.pk}/"),
        ):
            with self.subTest(path=path, method=method):
                response = getattr(self.client, method)(f"/api/{path}", {})
                self.assertEqual(response.status_code, 403)

    def test_an_app_cannot_use_it(self):
        for method, path in (
            ("GET", "people/"),
            ("GET", f"portfolio-items/{self.payments.pk}/sharing/"),
            ("POST", "memberships/"),
            ("POST", "person-access/"),
            ("POST", "org-unit-access/"),
        ):
            status = dispatch(self.lead, method, f"/api/{path}", None, {})[0]
            self.assertEqual(status, 403, path)

    def test_a_plain_member_manages_nobody(self):
        client = self.sign_in(self.engineer)
        self.assertEqual(client.get("/api/people/").status_code, 403)
        self.assertEqual(self.add("x@harbour.test", self.cards).status_code, 403)
        self.assertEqual(self.share("x@harbour.test", self.issuing).status_code, 403)
        unit = client.get(f"/api/org-units/{self.cards.pk}/").json()
        self.assertIsNone(unit["mayGive"])


class SharingTests(ManagingSetup):
    def test_a_share_covers_the_items_below_and_adds_to_other_access(self):
        self.sign_in(self.admin)
        response = self.share("outsider@harbour.test", self.issuing)
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(
            levels_by_item(self.outsider),
            {
                self.issuing.pk: Levels(2, 0, 2),
                self.authorization.pk: Levels(2, 0, 2),
                self.audited.pk: Levels(1, 1, 1),
            },
        )
        self.assertIn(self.outsider, people_who_reach(self.authorization))
        self.assertNotIn(self.outsider, people_who_reach(self.payments))
        # The highest level wins: sharing less than someone has takes nothing.
        self.share("lead@harbour.test", self.issuing, READER)
        self.assertEqual(levels_by_item(self.lead)[self.issuing.pk], Levels(2, 0, 2))

    def test_someone_without_an_account_is_invited_to_the_item(self):
        self.sign_in(self.admin)
        invitation = self.share("guest@partner.test", self.issuing, READER).json()[
            "invitation"
        ]
        self.assertEqual(invitation["portfolioItemName"], "Card Issuing")
        token = unquote(invitation["link"].rsplit("/", 1)[1])
        self.client.force_authenticate(None)
        details = self.client.get(f"/api/invite/{token}/").json()
        self.assertEqual(
            (details["placeName"], details["portfolioItem"]),
            ("Card Issuing", self.issuing.pk),
        )
        response = self.client.post(
            "/api/auth/registration/",
            {
                "email": "guest@partner.test",
                "password1": "correct-horse-battery",
                "password2": "correct-horse-battery",
                "invitation": token,
            },
        )
        self.assertEqual(response.status_code, 201, response.content)
        guest = User.objects.get(email="guest@partner.test")
        self.assertFalse(guest.memberships.exists())
        access = self.sign_in(guest).get("/api/my-access/").json()
        self.assertEqual(access["reachableItemCount"], 2)
        self.assertEqual(
            self.client.get(f"/api/threat-models/{self.model.pk}/").status_code, 200
        )

    def test_change_and_removal_take_effect_and_are_recorded(self):
        self.sign_in(self.admin)
        self.share("outsider@harbour.test", self.issuing)
        access = PersonAccess.objects.get()
        url = f"/api/person-access/{access.pk}/"
        self.assertEqual(self.client.patch(url, READER).status_code, 200)
        self.assertEqual(
            levels_by_item(self.outsider)[self.issuing.pk].threat_models, 1
        )
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertNotIn(self.issuing.pk, levels_by_item(self.outsider))
        kinds = AccessChange.objects.filter(kind="person-access")
        self.assertEqual(
            [(bool(row.before), bool(row.after)) for row in kinds.order_by("pk")],
            [(False, True), (True, True), (True, False)],
        )

    def test_an_ou_admin_shares_the_items_of_their_ous_up_to_their_level(self):
        self.sign_in(self.lead)
        email = "outsider@harbour.test"
        self.assertEqual(self.share(email, self.issuing).status_code, 201)
        self.assertEqual(self.share(email, self.issuing, SECURITY).status_code, 403)
        self.assertEqual(self.share(email, self.audited, READER).status_code, 403)
        # Reaching an item is not enough: another OU owns this one.
        OrgUnitAccess.objects.create(org_unit=self.retail, portfolio_item=self.audited)
        self.assertEqual(self.share(email, self.audited, READER).status_code, 403)
        for item, status in ((self.issuing, 200), (self.audited, 404)):
            url = f"/api/portfolio-items/{item.pk}/sharing/"
            self.assertEqual(self.client.get(url).status_code, status)

    def test_an_ou_admin_adds_only_ous_whose_members_get_no_more_than_they_have(self):
        self.sign_in(self.lead)
        url = "/api/org-unit-access/"
        body = {"portfolioItem": self.issuing.pk, "orgUnit": self.audit.pk}
        # An auditor reads Risk Assessments, which the lead can't see.
        self.assertEqual(self.client.post(url, body).status_code, 403)
        sharing = f"/api/portfolio-items/{self.issuing.pk}/sharing/"
        self.assertNotIn("External audit", str(self.client.get(sharing).json()))
        Membership.objects.filter(pk=self.in_audit.pk).update(risk_assessments_level=0)
        offered = self.client.get(sharing).json()["orgUnitsToAdd"]
        self.assertIn("External audit", [unit["name"] for unit in offered])
        self.assertEqual(self.client.post(url, body).status_code, 201)

    def test_the_dialog_says_where_access_comes_from(self):
        self.sign_in(self.admin)
        self.share("outsider@harbour.test", self.payments, READER)
        self.share("guest@partner.test", self.issuing, READER)
        shown = self.client.get(
            f"/api/portfolio-items/{self.issuing.pk}/sharing/"
        ).json()
        self.assertEqual(
            [
                (row["orgUnitName"], row["owns"], row["via"])
                for row in shown["orgUnits"]
            ],
            [
                ("Cards", True, None),
                ("Retail", True, "Payments"),
                ("Harbour Bank", True, "Harbour Bank"),
            ],
        )
        self.assertEqual(
            [(row["person"]["name"], row["via"]) for row in shown["people"]],
            [("outsider", "Payments")],
        )
        self.assertEqual(len(shown["invitations"]), 1)

    def test_risk_assessments_off_hides_the_level_and_keeps_it(self):
        self.sign_in(self.admin)
        self.share(
            "outsider@harbour.test", self.issuing, words("read", "write", "read")
        )
        Organization.objects.update(risk_assessments_enabled=False)
        self.assertEqual(
            levels_by_item(self.outsider)[self.issuing.pk], Levels(1, 0, 1)
        )
        self.share(
            "outsider@harbour.test", self.issuing, words("write", "write", "read")
        )
        Organization.objects.update(risk_assessments_enabled=True)
        self.assertEqual(
            levels_by_item(self.outsider)[self.issuing.pk], Levels(2, 2, 1)
        )

    def test_deleting_the_item_takes_its_shares_and_invitations(self):
        self.sign_in(self.admin)
        self.share("outsider@harbour.test", self.issuing)
        self.share("guest@partner.test", self.issuing)
        url = f"/api/portfolio-items/{self.issuing.pk}/"
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(PersonAccess.objects.exists())
        self.assertFalse(OrgUnitInvitation.objects.exists())
