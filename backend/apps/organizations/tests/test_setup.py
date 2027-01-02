"""The first run: whoever opens a new server first claims it, once."""

from datetime import timedelta
from io import StringIO
from urllib.parse import unquote

from allauth.account.models import EmailAddress
from django.core import mail
from django.core.management import CommandError, call_command
from django.db import IntegrityError, transaction
from django.utils import timezone
from oauth2_provider.models import AccessToken
from rest_framework.test import APITestCase

from apps.core.forms import password_reset_link
from apps.organizations.invitations import invitation_link, invite
from apps.organizations.models import (
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    User,
)
from apps.organizations.presets import PRESETS, preset_of
from apps.organizations.setup import (
    SetupClosed,
    create_organization,
)
from apps.organizations.testing import add_member, make_organization, root_unit
from apps.systems.models import PortfolioItem, PortfolioItemType

PASSWORD = "correct-horse-battery"


def token_from(link: str) -> str:
    return unquote(link.rsplit("/", 1)[-1])


def admin_link(*arguments) -> str:
    output = StringIO()
    call_command("admin_link", *arguments, stdout=output)
    return output.getvalue()


class FirstScreenTests(APITestCase):
    details = {
        "email": "Vikram@Harbour.test",
        "name": "Vikram",
        "password": PASSWORD,
        "organizationName": "Harbour Bank",
    }

    def submit(self, **changes):
        return self.client.post("/api/setup/", self.details | changes, format="json")

    def is_open(self):
        return self.client.get("/api/setup/").json()["isOpen"]

    def test_it_creates_the_organization_and_its_first_admin(self):
        self.assertTrue(self.is_open())
        response = self.submit()
        self.assertEqual(response.status_code, 201, response.content)
        organization = Organization.objects.get()
        self.assertEqual(organization.name, "Harbour Bank")
        self.assertEqual(organization.state.next_control_number, 1)
        member = OrganizationMember.objects.get()
        self.assertEqual(
            (member.user.email, member.user.name), ("vikram@harbour.test", "Vikram")
        )
        self.assertTrue(member.is_admin)
        self.assertFalse(member.user.is_staff)
        root_unit = OrgUnit.objects.get()
        root_item = PortfolioItem.objects.get()
        self.assertEqual({root_unit.name, root_item.name}, {"Harbour Bank"})
        self.assertEqual(root_item.owning_org_unit, root_unit)
        # The organization names its own types first.
        self.assertFalse(PortfolioItemType.objects.exists())
        membership = Membership.objects.get()
        self.assertEqual(
            (membership.org_unit, membership.source), (root_unit, "install")
        )
        self.assertEqual(preset_of(membership), "security")
        signed_in = self.client.post(
            "/api/auth/login/",
            {"email": "VIKRAM@harbour.test", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(signed_in.status_code, 200, signed_in.content)

    def test_it_closes_for_good(self):
        self.submit()
        self.assertFalse(self.is_open())
        # The same answer for a new address and for one with an account.
        for email in ("thief@evil.test", "vikram@harbour.test"):
            again = self.submit(email=email)
            self.assertEqual(again.status_code, 410)
        self.assertEqual(Organization.objects.count(), 1)
        self.assertEqual(User.objects.count(), 1)
        with self.assertRaises(SetupClosed):
            create_organization(
                organization_name="Second", email="a@b.test", password=PASSWORD
            )

    def test_every_field_is_needed_and_a_weak_password_is_refused(self):
        for changes in (
            {"password": "password"},
            {"name": ""},
            {"email": "nobody"},
            {"organizationName": " "},
        ):
            response = self.submit(**changes)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(set(response.json()), set(changes))
        self.assertFalse(Organization.objects.exists())

    def test_it_never_takes_over_an_existing_account(self):
        User.objects.create_superuser("root@harbour.test", PASSWORD)
        response = self.submit(email="Root@harbour.test", password="another-secret-9")
        self.assertEqual(response.status_code, 400)
        self.assertTrue(User.objects.get().check_password(PASSWORD))
        self.assertFalse(Organization.objects.exists())


class AdminLinkCommandTests(APITestCase):
    def test_before_setup_it_points_to_the_browser(self):
        with self.assertRaisesMessage(CommandError, "Open it in your browser"):
            admin_link()

    def test_it_prints_a_working_reset_link(self):
        create_organization(
            organization_name="Org", email="admin@org.test", password=PASSWORD
        )
        uid, token = admin_link().strip().rsplit("/", 2)[-2:]
        response = self.client.post(
            "/api/auth/password/reset/confirm/",
            {
                "uid": uid,
                "token": token,
                "new_password1": "another-long-phrase",
                "new_password2": "another-long-phrase",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(User.objects.get().check_password("another-long-phrase"))

    def test_it_never_resets_someone_who_is_not_an_active_admin(self):
        admin = create_organization(
            organization_name="Org", email="admin@org.test", password=PASSWORD
        )
        User.objects.create_user("member@org.test", PASSWORD)
        with self.assertRaises(CommandError):
            admin_link("--email", "member@org.test")
        admin.is_active = False
        admin.save()
        with self.assertRaises(CommandError):
            admin_link()


class AccountTests(APITestCase):
    def invitation(self, email):
        organization = Organization.objects.first() or make_organization()
        invitation = invite(
            email=email,
            org_unit=root_unit(organization),
            levels=PRESETS["engineer"].as_fields(),
            invited_by=None,
        )
        return token_from(invitation_link(invitation, "https://org.test"))

    def sign_up(self, email, invitation):
        return self.client.post(
            "/api/auth/registration/",
            {
                "email": email,
                "password1": PASSWORD,
                "password2": PASSWORD,
                "invitation": invitation,
            },
            format="json",
        )

    def test_signing_up_accepts_the_invitation(self):
        token = self.invitation("new@org.test")
        self.assertEqual(self.client.get(f"/api/invite/{token}/").status_code, 200)
        response = self.sign_up("new@org.test", token)
        self.assertEqual(response.status_code, 201, response.content)
        membership = Membership.objects.get()
        self.assertEqual(membership.user.email, "new@org.test")
        self.assertEqual(
            (preset_of(membership), membership.source), ("engineer", "invitation")
        )
        self.assertEqual(Organization.objects.count(), 1)

        # Whoever opens the link again is told that it worked.
        again = self.client.get(f"/api/invite/{token}/")
        self.assertEqual(again.status_code, 410)
        self.assertIn("already used", again.json()["detail"])
        unknown = self.client.get("/api/invite/made-up/")
        self.assertEqual(unknown.status_code, 404)

    def test_a_refused_password_leaves_the_invitation_open(self):
        token = self.invitation("new@org.test")
        response = self.client.post(
            "/api/auth/registration/",
            {
                "email": "new@org.test",
                "password1": "password",
                "password2": "password",
                "invitation": token,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get(f"/api/invite/{token}/").status_code, 200)

    def test_nobody_signs_up_without_an_invitation_for_that_address(self):
        token = self.invitation("kim@org.test")
        for email, invitation in (
            ("boss@org.test", ""),
            ("boss@org.test", "made-up"),
            ("boss@org.test", token),
        ):
            response = self.sign_up(email, invitation)
            self.assertEqual(response.status_code, 400, invitation)
        self.assertFalse(User.objects.exists())

    def test_a_refused_sign_up_does_not_tell_who_has_an_account(self):
        User.objects.create_user("ana@x.test", PASSWORD)
        self.assertEqual(
            self.sign_up("ana@x.test", "made-up").json(),
            self.sign_up("nobody@x.test", "made-up").json(),
        )

    def sign_in(self, email, password=PASSWORD):
        response = self.client.post(
            "/api/auth/login/", {"email": email, "password": password}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def still_works(self, tokens):
        """Whether the access token and the refresh token are accepted."""
        reads = self.client.get(
            "/api/auth/user/", HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )
        refreshes = self.client.post(
            "/api/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        return reads.status_code == 200, refreshes.status_code == 200

    def app_token(self, user):
        return AccessToken.objects.create(
            user=user,
            token="t",
            scope="read",
            expires=timezone.now() + timedelta(hours=1),
        )

    def test_a_password_reset_ends_sign_ins_and_app_access(self):
        ana = User.objects.create_user("ana@x.test", PASSWORD)
        tokens = self.sign_in("ana@x.test")
        self.app_token(ana)
        ana.refresh_from_db()  # The link depends on the last sign-in.
        *_, uid, token = (
            password_reset_link(ana, "https://org.test").rstrip("/").split("/")
        )
        new = "another-long-secret-9"
        response = self.client.post(
            "/api/auth/password/reset/confirm/",
            {"uid": uid, "token": token, "new_password1": new, "new_password2": new},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.still_works(tokens), (False, False))
        self.assertFalse(AccessToken.objects.filter(user=ana).exists())
        self.assertEqual(
            self.still_works(self.sign_in("ana@x.test", new)), (True, True)
        )

    def test_a_changed_password_ends_other_sign_ins(self):
        User.objects.create_user("ana@x.test", PASSWORD)
        elsewhere, here = self.sign_in("ana@x.test"), self.sign_in("ana@x.test")
        new = "another-long-secret-9"
        response = self.client.post(
            "/api/auth/password/change/",
            {"old_password": PASSWORD, "new_password1": new, "new_password2": new},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {here['access']}",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.still_works(elsewhere), (False, False))

    def test_deactivating_an_account_ends_its_access_for_good(self):
        organization = make_organization()
        admin = User.objects.create_user("boss@x.test", PASSWORD)
        add_member(organization, admin)
        ana = User.objects.create_user("ana@x.test", PASSWORD)
        tokens = self.sign_in("ana@x.test")
        self.app_token(ana)
        bearer = {
            "HTTP_AUTHORIZATION": f"Bearer {self.sign_in('boss@x.test')['access']}"
        }
        for active in (False, True):
            response = self.client.patch(
                f"/api/people/{ana.pk}/", {"isActive": active}, format="json", **bearer
            )
            self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(self.still_works(tokens)[1])
        self.assertFalse(AccessToken.objects.filter(user=ana).exists())

    def test_an_email_is_one_account_however_it_is_typed(self):
        first, second = (self.invitation("ana@x.test") for _ in range(2))
        # A new invitation replaces the first one for the same OU.
        self.assertEqual(self.sign_up("ana@x.test", first).status_code, 400)
        self.assertEqual(self.sign_up("ana@x.test", second).status_code, 201)
        self.assertEqual(self.sign_up("Ana@X.test", second).status_code, 400)
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.bulk_create([User(email="ANA@x.test")])
        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(EmailAddress.objects.count(), 1)

    def ask_for_a_reset(self):
        """As an attacker would: the request names another site as its own."""
        response = self.client.post(
            "/api/auth/password/reset/",
            {"email": "Ana@x.test"},
            format="json",
            HTTP_ORIGIN="https://evil.test",
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_a_password_reset_email_uses_only_the_address_of_the_server(self):
        User.objects.create_user("ana@x.test", PASSWORD)
        with self.settings(FRONTEND_URL="https://precogly.org.test"):
            self.ask_for_a_reset()
        self.assertIn("https://precogly.org.test/reset-password/", mail.outbox[0].body)
        with self.settings(FRONTEND_URL=""):
            self.ask_for_a_reset()
            options = self.client.get("/api/sign-in-options/").json()
        self.assertEqual(len(mail.outbox), 1)
        self.assertFalse(options["canResetByEmail"])

    def test_an_admin_gets_links_to_the_address_they_have_open(self):
        organization = make_organization()
        admin = User.objects.create_user("boss@x.test", PASSWORD)
        add_member(organization, admin)
        self.client.force_authenticate(admin)
        self.invitation("kim@org.test")
        page = {"HTTP_REFERER": "http://threats.corp:8080/settings/people"}
        [invitation] = self.client.get("/api/invitations/", **page).json()
        self.assertTrue(
            invitation["link"].startswith("http://threats.corp:8080/invite/")
        )
        reset = self.client.post(
            f"/api/people/{admin.pk}/reset-link/",
            HTTP_ORIGIN="http://threats.corp:8080",
        )
        self.assertTrue(
            reset.json()["link"].startswith("http://threats.corp:8080/reset-password/")
        )

    def test_the_admin_site_can_list_and_add_accounts(self):
        self.client.force_login(User.objects.create_superuser("root@x.test", PASSWORD))
        base = "/admin/organizations/user/"
        self.assertEqual(self.client.get(base).status_code, 200)
        self.client.post(
            f"{base}add/",
            {
                "email": "added@x.test",
                "name": "Added",
                "usable_password": "true",
                "password1": PASSWORD,
                "password2": PASSWORD,
                "organization_memberships-TOTAL_FORMS": "0",
                "organization_memberships-INITIAL_FORMS": "0",
            },
        )
        added = User.objects.get(email="added@x.test")
        self.assertEqual(self.client.get(f"{base}{added.pk}/change/").status_code, 200)
