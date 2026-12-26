"""REST authentication classes that Precogly adds on top of its libraries'."""

from drf_spectacular.contrib.django_oauth_toolkit import DjangoOAuthToolkitScheme
from oauth2_provider.contrib.rest_framework import OAuth2Authentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS
from rest_framework_simplejwt.exceptions import AuthenticationFailed


class ActiveUserOAuth2Authentication(OAuth2Authentication):
    """OAuth2Authentication that refuses disabled accounts.

    django-oauth-toolkit checks that the token is a live grant (not expired, scopes
    allowed) and nothing about the account it names. simplejwt refuses an inactive
    user, so without this a disabled account would be refused with its JWT and
    allowed with an OAuth token. It raises simplejwt's own AuthenticationFailed, which
    puts `code` in the body beside `detail`, so a client gets the same 401 body
    whichever credential it sent. The MCP endpoint makes the same check in
    `apps.core.mcp.token_verifier`.

    The check is here, not in `AccessToken.is_valid()`: that method also answers
    `/o/introspect/`, whose `active` is a claim about the token, not the user.
    """

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        # A client-credentials token names no user. Every API view acts as a user,
        # so refuse it here, as the MCP token verifier does, with simplejwt's error
        # for a token whose user does not exist.
        if user is None:
            raise AuthenticationFailed("User not found", code="user_not_found")
        if not user.is_active:
            raise AuthenticationFailed("User is inactive", code="user_inactive")
        # The MCP server checks this for its tools. This covers an app that calls
        # the API directly.
        if request.method not in SAFE_METHODS and not token.allow_scopes(["write"]):
            raise PermissionDenied("This app was only given read access.")
        return user, token


class ActiveUserOAuth2Scheme(DjangoOAuthToolkitScheme):
    """Documents ActiveUserOAuth2Authentication as the `oauth2` scheme.

    drf-spectacular matches authentication extensions by exact class, so without this
    the subclass would drop out of `openapi.yml`. Defined in this module so it is
    registered whenever the class it describes is imported.
    """

    target_class = ActiveUserOAuth2Authentication
