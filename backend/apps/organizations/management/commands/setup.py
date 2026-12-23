"""Create the organization and its first Admin on a fresh install."""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.organizations.models import (
    Organization,
    OrganizationMember,
    Team,
    TeamMembership,
)
from apps.organizations.utils import setup_link


class Command(BaseCommand):
    help = (
        "Create the organization and first Admin from PRECOGLY_ORG_NAME and "
        "PRECOGLY_FIRST_ADMIN_EMAIL, and print a one-time link to set the password. "
        "Does nothing once an organization exists."
    )

    def handle(self, *args, **options):
        # Runs on every start, so an installed server must not be claimable again.
        if Organization.objects.exists():
            self.stdout.write("Already set up: an organization exists.")
            return

        org_name = settings.PRECOGLY_ORG_NAME.strip()
        email = settings.PRECOGLY_FIRST_ADMIN_EMAIL.strip()
        if not org_name or not email:
            self.stdout.write(
                "Skipping setup: set PRECOGLY_ORG_NAME and PRECOGLY_FIRST_ADMIN_EMAIL."
            )
            return

        with transaction.atomic():
            org = Organization.objects.create(name=org_name, is_primary=True)
            team = Team.objects.create(
                organization=org, name="My Team", is_default=True
            )
            # The post_save signal joins the user to the primary org and its default
            # team as a member; the roles are raised below.
            # No password: the Admin sets one through the printed link.
            user = get_user_model().objects.create_superuser(
                username=email, email=email
            )
            OrganizationMember.objects.update_or_create(
                organization=org,
                user=user,
                defaults={"role": OrganizationMember.Role.SECURITY_TEAM},
            )
            TeamMembership.objects.update_or_create(
                team=team, user=user, defaults={"role": TeamMembership.Role.LEAD}
            )

        self.stdout.write(self.style.SUCCESS(f'Created organization "{org_name}"'))
        self.stdout.write(self.style.SUCCESS(f"First Admin: {email}"))
        self.stdout.write(
            f"Set the Admin's password here (one-time link): {setup_link(user)}"
        )
