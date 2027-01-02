"""Adding people to OUs and items, with or without an account.

The invitation link is signed from the row's id and never stored. Accepting
needs both the link and an account with the invited address. A new account needs
the link as well, so nobody can take an address before its owner does. Creating
the account accepts the invitation; someone who has one presses Accept.
"""

from datetime import timedelta
from urllib.parse import quote

from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .access import record_access_change
from .mail import try_to_send
from .models import (
    AccessChange,
    Membership,
    Organization,
    OrganizationMember,
    OrgUnitInvitation,
    User,
)
from .presets import Area

INVITATION_SALT = "precogly.invitation"
INVITATION_DAYS = 14
NOT_USABLE = "This invitation can't be used any more. Ask an Admin for a new one."
ALREADY_USED = (
    "You've already used this invitation. Sign in with your email and password."
)


def levels_of(row) -> dict[str, int]:
    """The three level columns of a membership or invitation."""
    return {f"{area.value}_level": getattr(row, f"{area.value}_level") for area in Area}


def membership_values(membership) -> dict:
    """What the change history keeps of a membership."""
    return {
        **levels_of(membership),
        "is_org_unit_admin": membership.is_org_unit_admin,
    }


def invitation_link(invitation, address: str) -> str:
    token = signing.dumps(invitation.pk, salt=INVITATION_SALT)
    return f"{address}/invite/{quote(token)}"


def invitation_behind(token: str):
    """The invitation behind a link, used or not. None when a newer one replaced it,
    it was cancelled, or the link is not ours."""
    try:
        invitation_id = signing.loads(token, salt=INVITATION_SALT)
    except signing.BadSignature:
        return None
    return (
        OrgUnitInvitation.objects.filter(pk=invitation_id)
        .select_related("org_unit", "portfolio_item", "invited_by")
        .first()
    )


def open_invitation(token: str):
    """The invitation behind a link, or None when it can't be used any more."""
    invitation = invitation_behind(token)
    if invitation is None or invitation.accepted_at is not None:
        return None
    return invitation if invitation.expires_at > timezone.now() else None


@transaction.atomic
def add_membership(
    *, user, org_unit, levels, source, added_by, is_org_unit_admin=False
) -> Membership:
    """Put a person in an OU, or set their levels when they are in it already.

    Adding someone who is an admin of the OU already leaves them one.
    """
    OrganizationMember.objects.get_or_create(
        organization=org_unit.organization, user=user
    )
    existing = Membership.objects.filter(user=user, org_unit=org_unit).first()
    before = membership_values(existing) if existing else None
    if is_org_unit_admin:
        levels = {**levels, "is_org_unit_admin": True}
    membership, _ = Membership.objects.update_or_create(
        user=user,
        org_unit=org_unit,
        defaults=levels,
        create_defaults={**levels, "source": source, "added_by": added_by},
    )
    record_access_change(
        AccessChange.Kind.MEMBERSHIP,
        changed_by=added_by,
        person=user,
        org_unit=org_unit,
        before=before,
        after=membership_values(membership),
    )
    return membership


def active_account(email: str):
    """The account behind an email address, or None when there is none yet."""
    person = User.objects.filter(email__iexact=email).first()
    if person is not None and not person.is_active:
        raise ValidationError(
            {"email": "This account is deactivated. An Admin has to activate it first."}
        )
    return person


def invite(
    *,
    email,
    levels,
    invited_by,
    org_unit=None,
    portfolio_item=None,
    is_org_unit_admin=False,
) -> OrgUnitInvitation:
    """Save an invitation, replacing an open one for the same OU or item."""
    OrgUnitInvitation.objects.filter(
        email__iexact=email,
        org_unit=org_unit,
        portfolio_item=portfolio_item,
        accepted_at=None,
    ).delete()
    return OrgUnitInvitation.objects.create(
        email=email.lower(),
        org_unit=org_unit,
        portfolio_item=portfolio_item,
        is_org_unit_admin=is_org_unit_admin,
        invited_by=invited_by,
        expires_at=timezone.now() + timedelta(days=INVITATION_DAYS),
        **levels,
    )


def send_invitation(invitation, address: str) -> str:
    """Email the link. Returns why it wasn't sent, or "" when it was."""
    organization = Organization.objects.get()
    inviter = invitation.invited_by
    invited_by = (inviter.name or inviter.email) if inviter else "An Admin"
    return try_to_send(
        subject=f"You're invited to {organization.name} on Precogly",
        body=(
            f"{invited_by} invited you to {invitation.place.name} at "
            f"{organization.name} on Precogly.\n\n"
            f"Open this link within {INVITATION_DAYS} days, and sign up with this "
            f"email address:\n\n{invitation_link(invitation, address)}\n"
        ),
        to=invitation.email,
    )


@transaction.atomic
def accept(invitation, user: User) -> None:
    """Give the person an open invitation names what it promised."""
    locked = (
        OrgUnitInvitation.objects.select_for_update(of=("self",))
        .filter(pk=invitation.pk, accepted_at=None)
        .first()
    )
    if locked is None:
        # Used, cancelled or replaced since the page was opened.
        raise ValidationError({"detail": NOT_USABLE})
    if locked.portfolio_item is not None:
        from apps.systems.sharing import PersonAccess, share_item

        share_item(
            user=user,
            item=locked.portfolio_item,
            levels=levels_of(locked),
            source=PersonAccess.Source.INVITATION,
            granted_by=locked.invited_by,
        )
    else:
        add_membership(
            user=user,
            org_unit=locked.org_unit,
            levels=levels_of(locked),
            source=Membership.Source.INVITATION,
            added_by=locked.invited_by,
            is_org_unit_admin=locked.is_org_unit_admin,
        )
    locked.accepted_at = timezone.now()
    locked.save(update_fields=["accepted_at", "updated_at"])
