"""
Utility functions for organizations app.
Includes invitation acceptance helpers.
"""

from django.utils import timezone

from .models import (
    OrganizationMember,
    TeamInvitation,
)


def check_and_accept_invitations_on_login(user):
    """
    Called after successful login/registration to auto-accept pending invitations.
    """
    pending_invitations = TeamInvitation.objects.filter(
        email__iexact=user.email,
        status=TeamInvitation.Status.PENDING,
        expires_at__gt=timezone.now(),
    )

    accepted_count = 0
    for invitation in pending_invitations:
        invitation.accept(user)
        # Also add to organization
        OrganizationMember.objects.get_or_create(
            organization=invitation.team.organization,
            user=user,
            defaults={"role": OrganizationMember.Role.MEMBER},
        )
        accepted_count += 1

    return accepted_count


def setup_link(user):
    """Return a one-time link where `user` sets their password.

    Reuses the password reset token and page: the link stops working once the
    password is set, or after PASSWORD_RESET_TIMEOUT.
    """
    from allauth.account.utils import user_pk_to_url_str
    from django.conf import settings

    # The generator the reset-confirm endpoint checks against.
    from apps.core.forms import default_token_generator

    uid = user_pk_to_url_str(user)
    token = default_token_generator.make_token(user)
    return f"{settings.FRONTEND_URL}/reset-password/{uid}/{token}/"
