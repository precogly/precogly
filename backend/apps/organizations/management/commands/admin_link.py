"""Print a link that lets someone with access to the server get in.

Before setup it is the link to the setup page. Afterwards it is a password
reset link for an active Admin, for one who is locked out.
"""

from django.core.management.base import BaseCommand, CommandError

from apps.core.forms import password_reset_link
from apps.organizations.models import Organization, OrganizationMember
from apps.organizations.setup import make_setup_link


class Command(BaseCommand):
    help = "Print a setup link, or a password reset link for an Admin."

    def add_arguments(self, parser):
        parser.add_argument("--email", help="Which Admin, when there are several")
        parser.add_argument(
            "--setup-only",
            action="store_true",
            help="Print nothing once the organization exists (used at every start)",
        )

    def handle(self, *args, **options):
        if not Organization.objects.exists():
            self.stdout.write(
                "\nPrecogly is not set up yet. Open this link within 24 hours to "
                f"create your organization:\n\n  {make_setup_link()}\n"
            )
            return
        if options["setup_only"]:
            return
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
        self.stdout.write(
            f"\nPassword reset link for {users[0].email}. Whoever opens it can sign "
            f"in as this person:\n\n  {password_reset_link(users[0])}\n"
        )
