"""Organization delete should cascade through teams that own threat models."""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.organizations.models import Organization, OrganizationMember, Team
from apps.threat_models.models import ThreatModel

User = get_user_model()


class OrganizationDeleteTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = Organization.objects.create(name="Org", domain="org.test")
        cls.other_organization = Organization.objects.create(
            name="Other", domain="other.test"
        )
        cls.user = User.objects.create_user(
            username="sec", email="sec@org.test", password="x"
        )
        OrganizationMember.objects.create(
            organization=cls.organization, user=cls.user, role="security_team"
        )

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.user).access_token}"
        )

    def test_delete_organization_with_team_owned_threat_model(self):
        """Deleting an org cascades to its team and the team's threat models (#771)."""
        team = Team.objects.create(organization=self.organization, name="Core")
        threat_model = ThreatModel.objects.create(
            name="TM", organization=self.organization, owning_team=team
        )

        response = self.client.delete(f"/api/organizations/{self.organization.id}/")

        self.assertEqual(response.status_code, 204, response.data)
        self.assertFalse(Organization.objects.filter(id=self.organization.id).exists())
        self.assertFalse(Team.objects.filter(id=team.id).exists())
        self.assertFalse(ThreatModel.objects.filter(id=threat_model.id).exists())
        self.assertTrue(
            Organization.objects.filter(id=self.other_organization.id).exists()
        )

    def test_delete_organization_without_owned_threat_models(self):
        org = Organization.objects.create(name="Empty Org", domain="empty.test")
        OrganizationMember.objects.create(
            organization=org, user=self.user, role="security_team"
        )
        team = Team.objects.create(organization=org, name="Empty Team")

        response = self.client.delete(f"/api/organizations/{org.id}/")

        self.assertEqual(response.status_code, 204, response.data)
        self.assertFalse(Organization.objects.filter(id=org.id).exists())
        self.assertFalse(Team.objects.filter(id=team.id).exists())
