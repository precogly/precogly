"""Changing a threat's triage_status recalculates linked risks' residual ratings."""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.organizations.models import Organization, OrganizationMember
from apps.systems.models import OrgsystemComponent
from apps.threat_models.models import ThreatModel
from apps.threats.models import CountermeasureThreatLink, InstanceCountermeasure
from apps.threats.services import create_instance_threat

User = get_user_model()


class TriageStatusRiskRecalculationTests(TestCase):
    """PATCH /api/threats/{id}/ recalculates risk residuals on triage_status change."""

    @classmethod
    def setUpTestData(cls):
        cls.org = Organization.objects.create(name="Triage Org", domain="triage.test")
        cls.user = User.objects.create_user(
            username="triageuser", email="triage@triage.test", password="testpass123"
        )
        OrganizationMember.objects.create(
            organization=cls.org, user=cls.user, role="security_team"
        )
        cls.tm = ThreatModel.objects.create(
            name="Triage TM",
            organization=cls.org,
            risk_scoring_method="qualitative-matrix",
        )
        cls.component = OrgsystemComponent.objects.create(
            blueprint=cls.tm.default_blueprint, name="API"
        )
        cls.threat = create_instance_threat(
            cls.tm,
            targets=[cls.component],
            threat_name="SQLi",
            level="high",
            triage_status="open",
        )
        cls.countermeasure = InstanceCountermeasure.objects.create(
            threat_model=cls.tm,
            countermeasure_name="Prepared statements",
            status=InstanceCountermeasure.Status.VERIFIED,
            effectiveness=1.0,
        )
        CountermeasureThreatLink.objects.create(
            countermeasure=cls.countermeasure, threat=cls.threat
        )

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.user).access_token}"
        )
        risk_response = self.client.post(
            f"/api/threat-models/{self.tm.id}/risks/",
            {
                "name": "Data exposure",
                "rating_inputs": {"likelihood": "likely", "impact": "major"},
                "threat_ids": [self.threat.id],
            },
            format="json",
        )
        self.assertEqual(risk_response.status_code, 201, risk_response.data)
        self.risk_id = risk_response.data["id"]
        self.inherent_score = risk_response.data["inherent"]["score"]
        self.initial_residual_score = risk_response.data["residual"]["score"]
        self.assertLess(self.initial_residual_score, self.inherent_score)

    def test_triage_status_recalculates_residual_across_active_boundary(self):
        """Moving triage_status off/on active recalculates linked risk residual."""
        patch_inactive = self.client.patch(
            f"/api/threats/{self.threat.id}/",
            {"triage_status": "accept"},
            format="json",
        )
        self.assertEqual(patch_inactive.status_code, 200)

        risk_after_accept = self.client.get(
            f"/api/threat-models/{self.tm.id}/risks/{self.risk_id}/"
        )
        self.assertEqual(risk_after_accept.status_code, 200)
        self.assertEqual(
            risk_after_accept.data["residual"]["score"], self.inherent_score
        )

        patch_active = self.client.patch(
            f"/api/threats/{self.threat.id}/",
            {"triage_status": "mitigate"},
            format="json",
        )
        self.assertEqual(patch_active.status_code, 200)

        risk_after_mitigate = self.client.get(
            f"/api/threat-models/{self.tm.id}/risks/{self.risk_id}/"
        )
        self.assertEqual(risk_after_mitigate.status_code, 200)
        self.assertEqual(
            risk_after_mitigate.data["residual"]["score"], self.initial_residual_score
        )
