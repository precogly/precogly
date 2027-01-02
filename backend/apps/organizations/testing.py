"""Building blocks for tests: an organization with both trees, and its people."""

from .models import Membership, Organization, OrganizationMember, OrgUnit
from .presets import PRESETS
from .setup import create_roots


def make_organization(name="Org") -> Organization:
    """An organization with its root OU and root item, as setup creates it, and the
    item types an Admin would add first."""
    from apps.systems.models import PortfolioItemType

    organization = Organization.objects.create(name=name)
    create_roots(organization)
    for position, type_name in enumerate(("Product line", "Product", "System"), 1):
        PortfolioItemType.objects.create(
            organization=organization, name=type_name, position=position
        )
    return organization


def root_unit(organization) -> OrgUnit:
    return OrgUnit.objects.get(organization=organization, parent=None)


def root_item(organization):
    from apps.systems.models import PortfolioItem

    return PortfolioItem.objects.get(organization=organization, parent=None)


def make_unit(parent, name) -> OrgUnit:
    return OrgUnit.objects.create(
        organization=parent.organization, parent=parent, name=name
    )


def make_item(parent, name, owning_org_unit=None, type_name="System"):
    from apps.systems.models import PortfolioItem, PortfolioItemType

    return PortfolioItem.objects.create(
        organization=parent.organization,
        parent=parent,
        name=name,
        type=PortfolioItemType.objects.get(
            organization=parent.organization, name=type_name
        ),
        owning_org_unit=owning_org_unit or parent.owning_org_unit,
    )


def add_to_unit(org_unit, user, preset="engineer", is_admin=False, **levels):
    """Put someone in an OU with a preset, or with levels given one by one."""
    member, _ = OrganizationMember.objects.get_or_create(
        organization=org_unit.organization, user=user
    )
    if is_admin:
        member.is_admin = True
        member.save()
    return Membership.objects.create(
        user=user, org_unit=org_unit, **{**PRESETS[preset].as_fields(), **levels}
    )


def add_member(organization, user, preset="security", is_admin=None) -> None:
    """Someone in the root OU, who reaches every item. Security is Admin too."""
    add_to_unit(
        root_unit(organization),
        user,
        preset,
        is_admin=preset == "security" if is_admin is None else is_admin,
    )
