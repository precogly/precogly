"""Print a new one-time password link, for an Admin whose setup link expired."""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.organizations.utils import setup_link


class Command(BaseCommand):
    help = "Print a new one-time link where the user with this email sets a password."

    def add_arguments(self, parser):
        parser.add_argument("email")

    def handle(self, *args, **options):
        user = get_user_model().objects.filter(email__iexact=options["email"]).first()
        if user is None:
            raise CommandError(f"No user with email {options['email']}.")
        self.stdout.write(setup_link(user))
