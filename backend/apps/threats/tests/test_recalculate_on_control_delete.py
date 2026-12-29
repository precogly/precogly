"""Deleting a control takes its credit away from the scenarios it covered."""

from apps.threats.models import InstanceCountermeasure, Risk
from apps.threats.services import (
    create_instance_countermeasure,
    create_risk,
    link_countermeasure,
    recalculate_residual,
    recalculate_threat_status,
)

from .test_risk_lifecycle import LifecycleFixture


class RecalculateAfterControlDeleteTests(LifecycleFixture):
    def setUp(self):
        self.control = create_instance_countermeasure(
            self.threat_model, countermeasure_name="WAF", status="verified"
        )
        link_countermeasure(self.control, self.threat)
        recalculate_threat_status(self.threat)
        self.rated = create_risk(
            self.threat_model,
            name="Rated",
            rating_inputs={"likelihood": "likely", "impact": "major"},
            threat_ids=[self.threat.id],
        )
        recalculate_residual(self.rated)

    def delete_control(self):
        response = self.api_client().delete(f"/api/countermeasures/{self.control.id}/")
        self.assertEqual(response.status_code, 204)

    def test_the_threat_stops_reading_as_mitigated(self):
        self.assertEqual(self.threat.status, "mitigated")
        self.delete_control()
        self.threat.refresh_from_db()
        self.assertEqual(self.threat.status, "exposed")

    def test_the_risk_loses_the_reduction(self):
        risk = Risk.objects.get(pk=self.rated.pk)
        self.assertLess(risk.residual.score, risk.inherent.score)
        self.delete_control()
        risk = Risk.objects.get(pk=self.rated.pk)
        self.assertEqual(risk.residual.score, risk.inherent.score)

    def test_a_remaining_control_still_counts(self):
        other = create_instance_countermeasure(
            self.threat_model, countermeasure_name="Input check", status="verified"
        )
        link_countermeasure(other, self.threat)
        self.delete_control()
        self.threat.refresh_from_db()
        self.assertEqual(self.threat.status, "mitigated")

    def test_deleting_the_threat_model_still_works(self):
        self.threat_model.delete()
        self.assertFalse(InstanceCountermeasure.objects.exists())
