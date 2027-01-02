"""A disabled account is refused on the REST API whichever credential it presents.

simplejwt refuses an inactive user; django-oauth-toolkit's authentication class does
not, so `ActiveUserOAuth2Authentication` adds the check (#306). The tokens are built
rows with no `resource`, like those issued before `/o/authorize/` started requiring
one: a token bound to the MCP endpoint is refused on `/api/` anyway, which the last
test pins.
"""

import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from oauth2_provider.models import get_access_token_model, set_token_value
from rest_framework_simplejwt.tokens import AccessToken as JwtAccessToken

User = get_user_model()
OAuthAccessToken = get_access_token_model()

ENDPOINT = "/api/auth/user/"
RESOURCE = "https://precogly.example/mcp"


class ADisabledAccount(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            email="disabled@test.org", password="testpass123"
        )

    def issue_oauth_token(self, resource=(), with_user=True, scope="read write"):
        raw_token = secrets.token_urlsafe(30)
        access_token = OAuthAccessToken(
            user=self.user if with_user else None,
            scope=scope,
            expires=timezone.now() + timedelta(hours=1),
            resource=list(resource),
        )
        set_token_value(access_token, raw_token)
        access_token.save()
        return raw_token

    def get_with(self, bearer_token):
        return self.client.get(ENDPOINT, HTTP_AUTHORIZATION=f"Bearer {bearer_token}")

    def disable(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

    def test_an_oauth_token_works_while_the_account_is_enabled(self):
        assert self.get_with(self.issue_oauth_token()).status_code == 200

    def test_an_oauth_token_without_the_write_scope_only_reads(self):
        for scope, status in (("read", 403), ("read write", 200)):
            response = self.client.patch(
                ENDPOINT,
                {"name": "New"},
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.issue_oauth_token(scope=scope)}",
            )
            assert response.status_code == status, response.json()

    def test_an_oauth_token_is_refused_once_the_account_is_disabled(self):
        oauth_token = self.issue_oauth_token()
        self.disable()

        response = self.get_with(oauth_token)

        assert response.status_code == 401

    def test_both_credentials_get_the_same_refusal(self):
        oauth_token = self.issue_oauth_token()
        jwt = str(JwtAccessToken.for_user(self.user))
        self.disable()

        oauth_response = self.get_with(oauth_token)
        jwt_response = self.get_with(jwt)

        assert oauth_response.status_code == jwt_response.status_code == 401
        assert oauth_response.json() == jwt_response.json()

    def test_a_token_that_names_no_user_is_refused_without_a_server_error(self):
        # A client-credentials grant issues tokens with no user. Reading `is_active`
        # off None used to raise and answer 500.
        response = self.get_with(self.issue_oauth_token(with_user=False))

        assert response.status_code == 401
        assert response.json()["code"] == "user_not_found"

    @override_settings(MCP_RESOURCE_URL=RESOURCE)
    def test_a_token_for_the_mcp_endpoint_is_refused_on_the_rest_api(self):
        # Tokens /o/authorize/ issues today name the MCP endpoint as their audience.
        # django-oauth-toolkit compares it with the request URL, so they never reach
        # the is_active check on /api/: that check is for older, unbound tokens.
        oauth_token = self.issue_oauth_token(resource=[RESOURCE])

        assert self.get_with(oauth_token).status_code == 401
