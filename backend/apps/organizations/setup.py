"""The first run: a one-time link to the page that creates the organization.

While no organization exists, every start prints a link in the backend's logs.
The page opens only with that link, so nobody who reaches a fresh server first
can claim it. Creating the organization closes the page for good.
"""

from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.db import connection, transaction

from apps.core.sign_ins import end_access
from apps.organizations.models import (
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    User,
)
from apps.organizations.presets import PRESETS
from apps.systems.models import PortfolioItem, PortfolioItemType

SETUP_LINK_SALT = "precogly.setup-link"
SETUP_LINK_MAX_AGE_SECONDS = 24 * 60 * 60
# Any fixed number: it names the lock that lets one setup run at a time.
SETUP_LOCK_ID = 706_706


class SetupClosed(Exception):
    """An organization already exists."""


def make_setup_link() -> str:
    token = signing.dumps("setup", salt=SETUP_LINK_SALT)
    return f"{settings.FRONTEND_URL.rstrip('/')}/setup/{quote(token)}"


def setup_token_is_valid(token: str) -> bool:
    try:
        value = signing.loads(
            token, salt=SETUP_LINK_SALT, max_age=SETUP_LINK_MAX_AGE_SECONDS
        )
    except signing.BadSignature:
        return False
    return value == "setup"


@transaction.atomic
def create_organization(
    *, organization_name: str, email: str, password: str, name: str = ""
) -> User:
    """Create the organization, its two roots and its first Admin.

    Raises ``SetupClosed`` when there is an organization already.

    The lock makes two people submitting the page at once queue up, so the
    second one finds the organization of the first.
    """
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [SETUP_LOCK_ID])
    if Organization.objects.exists():
        raise SetupClosed
    organization = Organization.objects.create(name=organization_name)
    root_unit, _root_item = create_roots(organization)
    # An account can exist already, made in the Django admin. Whoever holds the
    # link decides the password, and earlier sign-ins end.
    user = User.objects.filter(email__iexact=email).first() or User(email=email)
    user.is_active = True
    user.name = name or user.name
    user.set_password(password)
    user.save()
    end_access(user)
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
    for position, type_name in enumerate(PortfolioItemType.STARTER_SET, start=1):
        PortfolioItemType.objects.create(
            organization=organization, name=type_name, position=position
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
