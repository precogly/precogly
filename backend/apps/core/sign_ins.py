"""Ending someone's sign-ins and the access they gave to apps.

Sign-in tokens carry a hash of the password (``CHECK_REVOKE_TOKEN``), so the ones
issued before a new password stop working at once. This covers the rest: refresh
tokens, and what authorized apps hold.
"""

from django.db import transaction
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)


@transaction.atomic
def end_access(user) -> None:
    """For a new password, or an account that is deactivated."""
    from apps.oauth.views import revoke_all_access

    BlacklistedToken.objects.bulk_create(
        [
            BlacklistedToken(token=token)
            for token in OutstandingToken.objects.filter(
                user=user, blacklistedtoken__isnull=True
            )
        ],
        ignore_conflicts=True,
    )
    revoke_all_access(user)
