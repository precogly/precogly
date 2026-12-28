"""The first run: whoever opens Precogly first creates its organization.

While there is no organization every page shows the first screen. Creating the
organization closes it for good. Until then the install is empty, so if the wrong
person gets there first, nothing is lost: wipe it and start again.
"""

from django.db import connection, transaction

from apps.organizations.models import (
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    User,
)
from apps.organizations.presets import PRESETS
from apps.systems.models import PortfolioItem

# Any fixed number: it names the lock that lets one setup run at a time.
SETUP_LOCK_ID = 706_706


class SetupClosed(Exception):
    """An organization already exists."""


@transaction.atomic
def create_organization(
    *, organization_name: str, email: str, password: str, name: str = ""
) -> User:
    """Create the organization, its two roots and its first Admin.

    Raises ``SetupClosed`` when there is an organization already.

    The lock makes two people submitting the first screen at once queue up, so
    the second one finds the organization of the first.
    """
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [SETUP_LOCK_ID])
    if Organization.objects.exists():
        raise SetupClosed
    organization = Organization.objects.create(name=organization_name)
    root_unit, _root_item = create_roots(organization)
    user = User.objects.create_user(email, password, name=name)
    OrganizationMember.objects.create(
        organization=organization, user=user, is_admin=True
    )
    Membership.objects.create(
        user=user,
        org_unit=root_unit,
        source=Membership.Source.INSTALL,
        **PRESETS["security"].as_fields(),
    )
    return user


def create_roots(organization) -> tuple[OrgUnit, PortfolioItem]:
    """The root OU and the root item: both are the organization itself."""
    root_unit = OrgUnit.objects.create(
        organization=organization, name=organization.name
    )
    root_item = PortfolioItem.objects.create(
        organization=organization, name=organization.name, owning_org_unit=root_unit
    )
    return root_unit, root_item


@transaction.atomic
def rename_organization(organization, name: str) -> None:
    """The organization, the root OU and the root item always share one name."""
    organization.name = name
    organization.save(update_fields=["name", "updated_at"])
    OrgUnit.objects.filter(organization=organization, parent=None).update(name=name)
    PortfolioItem.objects.filter(organization=organization, parent=None).update(
        name=name
    )
