"""API-level regression test: GET /api/threat-models/ does not leak foreign organizations.

The queryset-level read boundary (``ThreatModelQuerySet.visible_to``) is pinned by
``test_visible_to.py``, but that file never exercises the HTTP list endpoint. This
test pins the boundary at the API level: an authenticated caller's threat-model list
must contain only their own organizations' models and must not return another
organization's private threat models.
"""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.organizations.models import Organization, OrganizationMember
from apps.threat_models.models import ThreatModel

User = get_user_model()
LIST_URL = "/api/threat-models/"


class ThreatModelListOrgIsolationTests(TestCase):
    """An authenticated user's threat-model list contains only their own orgs' models."""

    @classmethod
    def setUpTestData(cls):
        # Org A is the primary organization so new users land there as members
        # and no personal workspace is created for them.
        cls.org_a = Organization.objects.create(
            name="Org A", domain="a.test", is_primary=True
        )
        cls.org_b = Organization.objects.create(name="Org B", domain="b.test")

        cls.user_a = User.objects.create_user(
            username="user_a", email="a@a.test", password="testpass123"
        )
        # The account signal adds user_a to Org A (primary) as a member.
        # Org B is foreign: user_a is not a member of it.

        cls.model_a = ThreatModel.objects.create(
            name="Accessible model", organization=cls.org_a, owning_team=None
        )
        cls.model_b = ThreatModel.objects.create(
            name="Private model", organization=cls.org_b, owning_team=None
        )

    def api_client(self):
        client = APIClient()
        client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.user_a).access_token}"
        )
        return client

    def test_list_contains_only_calling_users_organizations(self):
        response = self.api_client().get(LIST_URL)
        self.assertEqual(response.status_code, 200, response.content)
        data = response.data
        ids = {str(row["id"]) for row in data["results"]}
        self.assertIn(str(self.model_a.id), ids)
        self.assertNotIn(str(self.model_b.id), ids)
        self.assertEqual(data["count"], 1)
