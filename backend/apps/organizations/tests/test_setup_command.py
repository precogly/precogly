"""First-run install: `manage.py setup` and `manage.py issue_setup_link`."""

from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.organizations.models import Organization, OrganizationMember, TeamMembership

User = get_user_model()

INSTALL = {
    "PRECOGLY_ORG_NAME": "Quillfin",
    "PRECOGLY_FIRST_ADMIN_EMAIL": "maya@quillfin.example",
    "FRONTEND_URL": "http://localhost",
}


def run(*args):
    out = StringIO()
    call_command(*args, stdout=out)
    return out.getvalue()


def link_parts(output):
    """Return (uid, token) from the last /reset-password/<uid>/<token>/ link printed."""
    link = output.strip().splitlines()[-1].split()[-1]
    assert link.startswith("http://localhost/reset-password/"), link
    uid, token = link.rstrip("/").split("/")[-2:]
    return uid, token


PASSWORD = "a-Long-new-passw0rd"


def set_password(uid, token, password=PASSWORD):
    return APIClient().post(
        "/api/auth/password/reset/confirm/",
        {
            "uid": uid,
            "token": token,
            "new_password1": password,
            "new_password2": password,
        },
        format="json",
    )


@override_settings(**INSTALL)
class SetupCommandTests(TestCase):
    def test_creates_org_and_admin_whose_link_sets_the_password_once(self):
        output = run("setup")

        org = Organization.objects.get()
        self.assertEqual((org.name, org.is_primary), ("Quillfin", True))
        admin = User.objects.get(email="maya@quillfin.example")
        self.assertTrue(admin.is_superuser)
        self.assertFalse(admin.has_usable_password())
        self.assertEqual(
            OrganizationMember.objects.get(user=admin).role,
            OrganizationMember.Role.SECURITY_TEAM,
        )
        self.assertEqual(
            TeamMembership.objects.get(user=admin).role, TeamMembership.Role.LEAD
        )

        uid, token = link_parts(output)
        self.assertEqual(set_password(uid, token).status_code, 200)
        admin.refresh_from_db()
        self.assertTrue(admin.check_password(PASSWORD))
        # The link is spent: it cannot reset the password a second time.
        self.assertEqual(set_password(uid, token, "another-Passw0rd!").status_code, 400)

    def test_does_nothing_once_an_organization_exists(self):
        Organization.objects.create(name="Existing")

        self.assertIn("Already set up", run("setup"))
        self.assertFalse(User.objects.exists())

    @override_settings(PRECOGLY_FIRST_ADMIN_EMAIL="")
    def test_skips_without_install_settings(self):
        self.assertIn("Skipping setup", run("setup"))
        self.assertFalse(Organization.objects.exists())


@override_settings(**INSTALL)
class IssueSetupLinkTests(TestCase):
    def test_new_link_sets_the_password(self):
        run("setup")

        uid, token = link_parts(run("issue_setup_link", "MAYA@quillfin.example"))
        self.assertEqual(set_password(uid, token).status_code, 200)

    def test_unknown_email_fails(self):
        with self.assertRaises(CommandError):
            run("issue_setup_link", "nobody@quillfin.example")
