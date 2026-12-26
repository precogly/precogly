"""
Seed the database with demo data for new contributors.

Creates a demo organization with its OU tree and portfolio, three accounts,
imports the three demo packs bundled with the app (STRIDE, a subset of OWASP
ASVS and a small AWS pack), and fills two sample threat models. Never touches
the network: the full packs come from the pack catalog on the Libraries page.

Usage:
    python manage.py seed

It can run on every start: what is there stays as it is.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.core.actors import Actor
from apps.core.demo import DemoPeople, create_demo
from apps.organizations.access import is_admin
from apps.organizations.models import (
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    OrgUnitType,
)
from apps.organizations.presets import PRESETS, Levels, preset_of
from apps.organizations.setup import create_roots
from apps.packs.importing import import_pack_from_path
from apps.packs.models import LibraryPack
from apps.packs.services import get_libraries_path, validate_pack
from apps.systems.models import PortfolioItem, PortfolioItemType

User = get_user_model()

ADMIN_EMAIL = "admin@precogly.dev"
# An engineer of one team, who reaches only its items.
ENGINEER_EMAIL = "analyst@precogly.dev"
# Rates and accepts risks everywhere. Approvals take someone else than the asker.
GRC_EMAIL = "grc@precogly.dev"
# Published in the setup docs on purpose, so a new contributor can sign in to a
# freshly seeded database. It grants nothing beyond a local demo organization.
DEMO_PASSWORD = "admin123"  # noqa: S105
DEMO_ORG_NAME = "Demo Organization"

# The OU tree and the portfolio tree the samples sit in: name, type, parent.
DEMO_ORG_UNITS = [
    ("Engineering", "Department", None),
    ("Web team", "Team", "Engineering"),
    ("Platform team", "Team", "Engineering"),
]
DEMO_PORTFOLIO = [
    # name, type, parent, owning OU, criticality
    ("Online services", "Product", None, "Engineering", "high"),
    ("Web app", "System", "Online services", "Web team", "high"),
    ("Tenant platform", "System", "Online services", "Platform team", "high"),
]

# The packs bundled under libraries/packs. The order matters: taxonomies first,
# then standards, then the threat library that maps to both.
DEMO_PACKS = [
    "taxonomies/stride-taxonomy",
    "demo-standards/demo-asvs",
    "demo-threat-libraries/demo-aws",
]


class Command(BaseCommand):
    help = "Seed database with demo data for development"

    def handle(self, *args, **options):
        organization = self._organization()
        items = self._trees(organization)
        self._import_packs()
        root_unit = OrgUnit.objects.get(organization=organization, parent=None)
        web_team = OrgUnit.objects.get(organization=organization, name="Web team")
        everything = Levels(3, 3, 3)
        people = DemoPeople(
            admin=self._person(ADMIN_EMAIL, root_unit, everything, admin=True),
            engineer=self._person(ENGINEER_EMAIL, web_team, PRESETS["engineer"]),
            grc=self._person(GRC_EMAIL, root_unit, PRESETS["grc"]),
        )
        for name in create_demo(items, people):
            self.stdout.write(self.style.SUCCESS(f"Created: {name}"))
        self._report_accounts()

    def _organization(self) -> Organization:
        """The installation's organization: the existing one, or a new demo one."""
        organization = Organization.objects.first()
        if organization:
            self.stdout.write(f"Using existing organization: {organization.name}")
            return organization
        organization = Organization.objects.create(name=DEMO_ORG_NAME)
        create_roots(organization)
        self.stdout.write(self.style.SUCCESS(f"Created organization: {DEMO_ORG_NAME}"))
        return organization

    def _trees(self, org) -> dict[str, PortfolioItem]:
        """The demo OUs and portfolio items, where they don't exist yet."""
        for position, name in enumerate(("Department", "Team"), start=1):
            if not OrgUnitType.objects.filter(organization=org, name=name).exists():
                OrgUnitType.objects.create(
                    organization=org,
                    name=name,
                    position=position + OrgUnitType.objects.count(),
                )
        root_unit = OrgUnit.objects.get(organization=org, parent=None)
        units = {None: root_unit}
        for name, type_name, parent_name in DEMO_ORG_UNITS:
            units[name], _ = OrgUnit.objects.get_or_create(
                organization=org,
                parent=units[parent_name],
                name=name,
                defaults={
                    "type": OrgUnitType.objects.get(organization=org, name=type_name)
                },
            )
        items = {None: PortfolioItem.objects.get(organization=org, parent=None)}
        for name, type_name, parent_name, unit_name, criticality in DEMO_PORTFOLIO:
            items[name], _ = PortfolioItem.objects.get_or_create(
                organization=org,
                parent=items[parent_name],
                name=name,
                defaults={
                    "type": PortfolioItemType.objects.get(
                        organization=org, name=type_name
                    ),
                    "owning_org_unit": units[unit_name],
                    "criticality": criticality,
                },
            )
        return items

    def _person(self, email, org_unit, levels, admin=False) -> Actor:
        """A demo account in one OU. What an Admin changed about it stays."""
        user = User.objects.filter(email=email).first()
        if user is None:
            create = (
                User.objects.create_superuser if admin else User.objects.create_user
            )
            user = create(email=email, password=DEMO_PASSWORD)
            self.stdout.write(self.style.SUCCESS(f"Created account: {email}"))
        _, is_new = OrganizationMember.objects.get_or_create(
            organization=org_unit.organization, user=user, defaults={"is_admin": admin}
        )
        if is_new:
            Membership.objects.create(
                user=user, org_unit=org_unit, **levels.as_fields()
            )
        return Actor(user)

    def _import_packs(self):
        libraries_path = get_libraries_path()
        if not libraries_path.exists():
            # Loud on purpose: a database with empty libraries looks seeded from
            # the outside.
            raise CommandError(
                f"Libraries path not found: {libraries_path}. "
                "Set LIBRARIES_PATH to the directory holding packs/."
            )
        for relative_path in DEMO_PACKS:
            pack_path = libraries_path / relative_path
            if not pack_path.exists():
                raise CommandError(
                    f"Demo pack not found: {pack_path}. The seed needs every pack "
                    "in DEMO_PACKS."
                )
            if LibraryPack.objects.filter(slug=pack_path.name).exists():
                continue
            checked = validate_pack(pack_path)
            if not checked.success or checked.warnings:
                problems = [*checked.errors, *checked.warnings]
                raise CommandError(
                    f"Demo pack {relative_path} is not valid: "
                    + "; ".join(problem.message for problem in problems)
                )
            result = import_pack_from_path(pack_path, skip_validation=True)
            if not result.success:
                raise CommandError(f"{relative_path}: {result.message}")
            self.stdout.write(self.style.SUCCESS(f"Imported: {relative_path}"))

    def _report_accounts(self):
        """Print the seeded logins as a table.

        This is the last thing `docker compose up` prints before the dev server starts,
        and it has to be findable in a scrollback that already holds a dozen pack-import
        lines, so the summary names each account and what it can do.

        Rows are read back out of the database rather than off the constants above, so
        the table cannot report a membership that was not actually written.
        """
        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS("Seed complete!"))
        self.stdout.write("")
        self.stdout.write("  URL:      http://localhost:5173")
        self.stdout.write(f"  Password: {DEMO_PASSWORD}   (every account below)")
        self.stdout.write("")
        self.stdout.write(
            self.style.MIGRATE_HEADING(f"  {'EMAIL':<22} {'OU':<20} PRESET")
        )
        memberships = (
            Membership.objects.filter(
                user__email__in=[ADMIN_EMAIL, ENGINEER_EMAIL, GRC_EMAIL]
            )
            .select_related("org_unit", "user")
            .order_by("user__email")
        )
        for membership in memberships:
            preset = {"grc": "GRC"}.get(name := preset_of(membership), name.title())
            if is_admin(membership.user):
                preset += " (Admin)"
            self.stdout.write(
                f"  {membership.user.email:<22} {membership.org_unit.name:<20} {preset}"
            )
        self.stdout.write("")
