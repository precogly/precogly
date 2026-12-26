"""Adding people to OUs, with or without an account.

The invitation link is signed from the row's id and never stored. Accepting
needs both the link and an account with the invited address. A new account needs
the link as well, so nobody can take an address before its owner does.
"""

from datetime import timedelta
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.utils import timezone

from .access import record_access_change
from .mail import try_to_send
from .models import (
    AccessChange,
    Membership,
    OrganizationMember,
    OrgUnitInvitation,
    User,
)
from .presets import Area

INVITATION_SALT = "precogly.invitation"
INVITATION_DAYS = 14


def levels_of(row) -> dict[str, int]:
    """The three level columns of a membership or invitation."""
    return {f"{area.value}_level": getattr(row, f"{area.value}_level") for area in Area}


def invitation_link(invitation) -> str:
    token = signing.dumps(invitation.pk, salt=INVITATION_SALT)
    return f"{settings.FRONTEND_URL.rstrip('/')}/invite/{quote(token)}"


def open_invitation(token: str):
    """The invitation behind a link, or None when it can't be used any more."""
    try:
        invitation_id = signing.loads(token, salt=INVITATION_SALT)
    except signing.BadSignature:
        return None
    return (
        OrgUnitInvitation.objects.filter(
            pk=invitation_id, accepted_at=None, expires_at__gt=timezone.now()
        )
        .select_related("org_unit__organization", "invited_by")
        .first()
    )


@transaction.atomic
def add_membership(*, user, org_unit, levels, source, added_by) -> Membership:
    """Put a person in an OU, or set their levels when they are in it already."""
    OrganizationMember.objects.get_or_create(
        organization=org_unit.organization, user=user
    )
    existing = Membership.objects.filter(user=user, org_unit=org_unit).first()
    before = levels_of(existing) if existing else None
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
        after=levels_of(membership),
    )
    return membership


def invite(*, email, org_unit, levels, invited_by) -> OrgUnitInvitation:
    """Save an invitation, replacing an open one for the same OU."""
    OrgUnitInvitation.objects.filter(
        email__iexact=email, org_unit=org_unit, accepted_at=None
    ).delete()
    return OrgUnitInvitation.objects.create(
        email=email.lower(),
        org_unit=org_unit,
        invited_by=invited_by,
        expires_at=timezone.now() + timedelta(days=INVITATION_DAYS),
        **levels,
    )


def send_invitation(invitation) -> str:
    """Email the link. Returns why it wasn't sent, or "" when it was."""
    organization = invitation.org_unit.organization
    inviter = invitation.invited_by
    invited_by = (inviter.name or inviter.email) if inviter else "An Admin"
    return try_to_send(
        subject=f"You're invited to {organization.name} on Precogly",
        body=(
            f"{invited_by} invited you to {invitation.org_unit.name} at "
            f"{organization.name} on Precogly.\n\n"
            f"Open this link within {INVITATION_DAYS} days, and sign up with this "
            f"email address:\n\n{invitation_link(invitation)}\n"
        ),
        to=invitation.email,
    )


@transaction.atomic
def accept(invitation, user: User) -> Membership:
    """Turn an open invitation into a membership for the person it names."""
    locked = OrgUnitInvitation.objects.select_for_update().get(pk=invitation.pk)
    membership = add_membership(
        user=user,
        org_unit=locked.org_unit,
        levels=levels_of(locked),
        source=Membership.Source.INVITATION,
        added_by=locked.invited_by,
    )
    locked.accepted_at = timezone.now()
    locked.save(update_fields=["accepted_at", "updated_at"])
    return membership
