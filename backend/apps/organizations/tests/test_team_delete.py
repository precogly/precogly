"""Deleting a team that owns threat models should be a 409 naming them, not a 500."""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.organizations.models import Organization, OrganizationMember, Team
from apps.threat_models.models import ThreatModel

User = get_user_model()


class TeamDeleteGuardTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = Organization.objects.create(name="Org", domain="org.test")
        cls.user = User.objects.create_user(
            username="sec", email="sec@org.test", password="x"
        )
        OrganizationMember.objects.create(
            organization=cls.organization, user=cls.user, role="security_team"
        )
        cls.owned_team = Team.objects.create(
            organization=cls.organization, name="Core", code="core"
        )
        cls.empty_team = Team.objects.create(
            organization=cls.organization, name="Empty", code="empty"
        )
        cls.model_one = ThreatModel.objects.create(
            name="Checkout", organization=cls.organization, owning_team=cls.owned_team
        )
        cls.model_two = ThreatModel.objects.create(
            name="Refunds", organization=cls.organization, owning_team=cls.owned_team
        )

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.user).access_token}"
        )

    def test_deleting_a_team_that_owns_models_is_a_409_naming_them(self):
        response = self.client.delete(f"/api/teams/{self.owned_team.id}/")
        self.assertEqual(response.status_code, 409, response.data)
        self.assertIn("Checkout", response.data["error"])
        self.assertIn("Refunds", response.data["error"])
        self.assertEqual(
            response.data["models"],
            [
                {"id": self.model_one.id, "name": "Checkout"},
                {"id": self.model_two.id, "name": "Refunds"},
            ],
        )
        self.assertTrue(Team.objects.filter(id=self.owned_team.id).exists())

    def test_deleting_a_team_without_models_succeeds(self):
        response = self.client.delete(f"/api/teams/{self.empty_team.id}/")
        self.assertEqual(response.status_code, 204, response.data)
        self.assertFalse(Team.objects.filter(id=self.empty_team.id).exists())
