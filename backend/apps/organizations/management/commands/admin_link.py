"""Print a password reset link, for an Admin who is locked out.

Only someone with access to the server can run it.
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.core.forms import password_reset_link
from apps.organizations.models import Organization, OrganizationMember


class Command(BaseCommand):
    help = "Print a password reset link for an Admin who is locked out."

    def add_arguments(self, parser):
        parser.add_argument("--email", help="Which Admin, when there are several")

    def handle(self, *args, **options):
        if not Organization.objects.exists():
            raise CommandError(
                "Precogly is not set up yet. Open it in your browser to create your "
                "organization."
            )
        admins = OrganizationMember.objects.filter(
            is_admin=True, user__is_active=True
        ).select_related("user")
        if options["email"]:
            admins = admins.filter(user__email__iexact=options["email"])
        users = [admin.user for admin in admins]
        if not users:
            raise CommandError("No active Admin has that email address.")
        if len(users) > 1:
            choices = "\n".join(f"  --email {user.email}" for user in users)
            raise CommandError(f"There are several Admins. Choose one:\n{choices}")
        address = settings.FRONTEND_URL or "http://localhost"
        link = password_reset_link(users[0], address)
        self.stdout.write(
            f"\nPassword reset link for {users[0].email}. Whoever opens it can sign "
            f"in as this person:\n\n  {link}\n"
        )
        if not settings.FRONTEND_URL:
            self.stdout.write(
                "If you open Precogly at another address, put that in place of "
                f"{address}.\n"
            )
