"""A risk is rescored when a scenario it cites is deleted, by any path."""

from apps.systems.models import OrgsystemComponent, Zone
from apps.threats.models import Risk
from apps.threats.services import (
    create_instance_countermeasure,
    create_instance_threat,
    create_risk,
    link_countermeasure,
)

from .test_risk_lifecycle import LifecycleFixture


class ResidualAfterThreatDeleteTests(LifecycleFixture):
    """The risk cites two scenarios and only the doomed one has a control."""

    def cite(self, target):
        """A risk on ``target``'s mitigated scenario and on an open one."""
        mitigated = create_instance_threat(
            self.threat_model, targets=[target], threat_name="Mitigated"
        )
        control = create_instance_countermeasure(
            self.threat_model, countermeasure_name="WAF", status="verified"
        )
        link_countermeasure(control, mitigated)
        risk = create_risk(
            self.threat_model,
            name="Cites both",
            rating_inputs={"likelihood": "likely", "impact": "major"},
            threat_ids=[mitigated.id, self.threat.id],
        )
        self.assertLess(risk.residual.score, risk.inherent.score)
        return risk, mitigated

    def assert_no_credit_left(self, risk):
        risk = Risk.objects.select_related("inherent", "residual").get(pk=risk.pk)
        self.assertEqual(risk.residual.score, risk.inherent.score)

    def component(self):
        return OrgsystemComponent.objects.create(
            blueprint=self.threat_model.default_blueprint, name="Gateway"
        )

    def test_deleting_the_threat(self):
        risk, mitigated = self.cite(self.component())
        response = self.api_client().delete(f"/api/threats/{mitigated.id}/")
        self.assertEqual(response.status_code, 204)
        self.assert_no_credit_left(risk)

    def test_deleting_the_component_it_sits_on(self):
        component = self.component()
        risk, _ = self.cite(component)
        response = self.api_client().delete(f"/api/components/{component.id}/")
        self.assertIn(response.status_code, (200, 204))
        self.assert_no_credit_left(risk)

    def test_deleting_the_zone_it_sits_on(self):
        zone = Zone.objects.create(
            blueprint=self.threat_model.default_blueprint, name="DMZ"
        )
        risk, _ = self.cite(zone)
        zone.delete()
        self.assert_no_credit_left(risk)

    def test_deleting_the_threat_model_still_works(self):
        self.cite(self.component())
        self.threat_model.delete()
        self.assertFalse(Risk.objects.exists())

    def test_deleting_the_risk_still_works(self):
        risk, _ = self.cite(self.component())
        risk.delete()
        self.assertFalse(Risk.objects.filter(name="Cites both").exists())
