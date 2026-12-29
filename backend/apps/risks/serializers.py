"""Serializers for risks, responses and risk assessments."""

from rest_framework import serializers

from apps.controls.models import Control, ControlStatus
from apps.controls.serializers import ControlSummarySerializer
from apps.controls.status import control_states, threat_statuses
from apps.organizations.models import User
from apps.organizations.serializers import OwnedSerializerMixin, PersonSerializer
from apps.references.serializers import WithExternalReferences
from apps.systems.models import BusinessObjective
from apps.threat_models.models import ThreatModelVersion
from apps.threat_models.tmbom.spec_values import ASSESSMENT_TYPES, RISK_DOMAINS
from apps.threats.models import InstanceThreat

from . import services
from .models import Risk, RiskAssessment, RiskResponse
from .ratings import ratings_of

# Verified is proof, which a person can't set.
RESPONSE_STATUSES = [
    choice for choice in ControlStatus.choices if choice[0] != "verified"
]


def attach_figures(risks) -> list[Risk]:
    """Work out the ratings, and the statuses behind them, of a page of risks."""
    risks = list(risks)
    ratings = ratings_of(risks)
    threat_ids = {row.threat_id for risk in risks for row in risk.threat_links.all()}
    statuses = threat_statuses(threat_ids)
    controls = [
        link.control
        for risk in risks
        for response in risk.responses.all()
        for link in response.control_links.all()
    ]
    states = control_states({control.pk for control in controls})
    for control in controls:
        control.shown_verification = states[control.pk].verification
        control.evidence_from = states[control.pk].passed_at
        control.share = states[control.pk].share
    for risk in risks:
        risk.ratings = ratings[risk.pk]
        risk.threat_statuses = statuses
    return risks


class RiskResponseSerializer(OwnedSerializerMixin, serializers.ModelSerializer):
    """What is done about a risk."""

    controls = serializers.SerializerMethodField()
    control_ids = serializers.PrimaryKeyRelatedField(
        source="linked_controls",
        queryset=Control.objects.all(),
        many=True,
        write_only=True,
        required=False,
    )
    status = serializers.ChoiceField(
        choices=RESPONSE_STATUSES, default=ControlStatus.PLANNED
    )

    class Meta:
        model = RiskResponse
        fields = [
            "id",
            "risk",
            "strategy",
            "description",
            "status",
            "controls",
            "control_ids",
            "effectiveness",
            "cost",
            "priority",
            "target_date",
            "owner",
            "owner_name",
            "owner_person",
        ]

    def owned_item_id(self, attrs):
        risk = attrs.get("risk") or self.instance.risk
        return risk.portfolio_item_id

    def validate_risk(self, risk):
        if self.instance is not None and risk != self.instance.risk:
            raise serializers.ValidationError("A response stays with its risk.")
        return risk

    def validate(self, attrs):
        attrs = super().validate(attrs)
        strategy = attrs.get("strategy") or getattr(self.instance, "strategy", "")
        description = attrs.get(
            "description", getattr(self.instance, "description", "")
        )
        if strategy == RiskResponse.Strategy.ACCEPT and not description.strip():
            raise serializers.ValidationError(
                {"description": "Say why the risk is accepted."}
            )
        return attrs

    def get_controls(self, response) -> list[dict]:
        controls = [link.control for link in response.control_links.all()]
        return ControlSummarySerializer(controls, many=True, context=self.context).data


class RiskSerializer(
    WithExternalReferences, OwnedSerializerMixin, serializers.ModelSerializer
):
    """A risk with its three ratings. Residual is worked out from the controls."""

    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    domains = serializers.ListField(
        child=serializers.ChoiceField(choices=RISK_DOMAINS), required=False
    )
    inherent_likelihood = serializers.IntegerField(
        min_value=1, max_value=5, allow_null=True, required=False
    )
    inherent_impact = serializers.IntegerField(
        min_value=1, max_value=5, allow_null=True, required=False
    )
    inherent = serializers.SerializerMethodField()
    residual = serializers.SerializerMethodField()
    share = serializers.SerializerMethodField(
        help_text="How far the weakest control that counts lowers the likelihood"
    )
    above_target = serializers.SerializerMethodField()
    threats = serializers.SerializerMethodField(
        help_text="Linked threats, in models the person can read"
    )
    hidden_threats = serializers.SerializerMethodField(
        help_text="How many linked threats the person can't read"
    )
    threat_ids = serializers.PrimaryKeyRelatedField(
        queryset=InstanceThreat.objects.select_related("threat_model"),
        many=True,
        write_only=True,
        required=False,
    )
    business_objectives = serializers.SerializerMethodField()
    business_objective_ids = serializers.PrimaryKeyRelatedField(
        queryset=BusinessObjective.objects.all(),
        many=True,
        write_only=True,
        required=False,
    )
    responses = RiskResponseSerializer(many=True, read_only=True)
    last_assessed = serializers.SerializerMethodField(
        help_text="The approved assessment of its item, when it covers this risk"
    )
    can_edit = serializers.SerializerMethodField()

    class Meta:
        model = Risk
        fields = [
            "id",
            "ref_id",
            "portfolio_item",
            "item_name",
            "name",
            "statement",
            "description",
            "domains",
            "status",
            "methodology",
            "rationale",
            "inherent_likelihood",
            "inherent_impact",
            "inherent_owasp_vector",
            "manual_inherent_level",
            "manual_residual_level",
            "target_level",
            "inherent",
            "residual",
            "share",
            "above_target",
            "threats",
            "hidden_threats",
            "threat_ids",
            "business_objectives",
            "business_objective_ids",
            "responses",
            "last_assessed",
            "external_references",
            "owner",
            "owner_name",
            "owner_person",
            "can_edit",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "ref_id", "created_at", "updated_at"]
        extra_kwargs = {"statement": {"required": True, "allow_blank": False}}

    def validate_portfolio_item(self, item):
        if self.instance is not None and item != self.instance.portfolio_item:
            raise serializers.ValidationError("A risk stays with its portfolio item.")
        return item

    def validate_threat_ids(self, threats):
        """An id must not tell someone the name of a threat they can't read."""
        readable = self.context["readable_items"]
        linked = (
            set(self.instance.threat_links.values_list("threat_id", flat=True))
            if self.instance
            else set()
        )
        for threat in threats:
            if (
                threat.threat_model.portfolio_item_id not in readable
                and threat.pk not in linked
            ):
                raise serializers.ValidationError(
                    "You can't read one of these threats."
                )
        if self.instance is None:
            return threats
        # The ones the person doesn't see stay.
        hidden = InstanceThreat.objects.filter(risk_links__risk=self.instance).exclude(
            threat_model__portfolio_item_id__in=readable
        )
        return [*threats, *hidden]

    def _is_readable(self, threat) -> bool:
        return threat.threat_model.portfolio_item_id in self.context["readable_items"]

    def get_inherent(self, risk) -> dict:
        return risk.ratings.inherent.as_dict()

    def get_residual(self, risk) -> dict:
        return risk.ratings.residual.as_dict()

    def get_share(self, risk) -> float:
        return risk.ratings.share

    def get_above_target(self, risk) -> bool:
        return risk.ratings.is_above(risk.target_level)

    def get_threats(self, risk) -> list[dict]:
        return [
            {
                "id": threat.pk,
                "display_number": threat.display_number,
                "name": threat.name,
                "severity": threat.shown_severity,
                "status": risk.threat_statuses.get(threat.pk),
                "threat_model": threat.threat_model_id,
                "threat_model_name": threat.threat_model.name,
            }
            for threat in (link.threat for link in risk.threat_links.all())
            if self._is_readable(threat)
        ]

    def get_hidden_threats(self, risk) -> int:
        return sum(
            not self._is_readable(link.threat) for link in risk.threat_links.all()
        )

    def get_business_objectives(self, risk) -> list[dict]:
        return [
            {"id": row.pk, "name": row.name, "criticality": row.criticality}
            for row in risk.business_objectives.all()
        ]

    def get_last_assessed(self, risk) -> dict | None:
        for row in risk.assessment_rows.all():
            assessment = row.assessment
            if assessment.status == "approved" and not row.left_out_reason:
                return {
                    "assessment": assessment.pk,
                    "approved_at": assessment.decided_at,
                    "next_review": assessment.next_review,
                    "residual_level": row.residual_level,
                }
        return None

    def get_can_edit(self, risk) -> bool:
        return risk.portfolio_item_id in self.context["writable_risk_items"]


class RiskDetailSerializer(RiskSerializer):
    """One risk, with the controls that decide its residual."""

    counted_controls = serializers.SerializerMethodField()

    class Meta(RiskSerializer.Meta):
        fields = [*RiskSerializer.Meta.fields, "counted_controls"]

    def get_counted_controls(self, risk) -> list[dict]:
        from .ratings import counted_controls

        return [
            {**ControlSummarySerializer(control).data, "share": control.share}
            for control in counted_controls(risk)
        ]


# ---------------------------------------------------------------------------
# Assessments
# ---------------------------------------------------------------------------


class TriggersSerializer(serializers.Serializer):
    """What an assessment was triggered by."""

    controls = serializers.PrimaryKeyRelatedField(
        queryset=Control.objects.all(), many=True, required=False
    )
    threats = serializers.PrimaryKeyRelatedField(
        queryset=InstanceThreat.objects.select_related("threat_model"),
        many=True,
        required=False,
    )
    versions = serializers.PrimaryKeyRelatedField(
        queryset=ThreatModelVersion.objects.select_related("threat_model"),
        many=True,
        required=False,
    )


class RiskAssessmentSerializer(serializers.ModelSerializer):
    """A dated review of an item's risks. Read-only once it is submitted."""

    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    types = serializers.ListField(
        child=serializers.ChoiceField(choices=ASSESSMENT_TYPES),
        required=False,
        allow_empty=False,
    )
    performed_at = serializers.DateField(required=False)
    status = serializers.ChoiceField(
        choices=RiskAssessment.Status.choices, required=False
    )
    assessors = PersonSerializer(many=True, read_only=True)
    assessor_ids = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(), many=True, write_only=True, required=False
    )
    triggers = TriggersSerializer(write_only=True, required=False)
    triggered_by = serializers.SerializerMethodField()
    submitted_by = PersonSerializer(read_only=True)
    decided_by = PersonSerializer(read_only=True)
    is_frozen = serializers.BooleanField(read_only=True)
    risk_count = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_approve = serializers.SerializerMethodField()

    class Meta:
        model = RiskAssessment
        # The service supersedes the earlier approved one, so nothing to check here.
        validators = []
        fields = [
            "id",
            "ref_id",
            "portfolio_item",
            "item_name",
            "name",
            "types",
            "cadence",
            "status",
            "performed_at",
            "scope",
            "summary",
            "conclusion",
            "assumptions",
            "recommendations",
            "next_review",
            "assessors",
            "assessor_ids",
            "triggers",
            "triggered_by",
            "overall_level",
            "is_frozen",
            "risk_count",
            "submitted_by",
            "submitted_at",
            "decided_by",
            "decided_at",
            "approval_method",
            "override_reason",
            "decision_comment",
            "can_edit",
            "can_approve",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "ref_id",
            "overall_level",
            "submitted_at",
            "decided_at",
            "approval_method",
            "override_reason",
            "decision_comment",
            "created_at",
            "updated_at",
        ]

    def validate_portfolio_item(self, item):
        if self.instance is not None and item != self.instance.portfolio_item:
            raise serializers.ValidationError(
                "An assessment stays with its portfolio item."
            )
        return item

    def validate_status(self, status):
        if status not in services.OPEN_ASSESSMENTS:
            raise serializers.ValidationError("Submit the assessment for approval.")
        return status

    def validate(self, attrs):
        from apps.organizations.access import people_who_reach

        item = attrs.get("portfolio_item") or self.instance.portfolio_item
        assessors = attrs.get("assessor_ids", [])
        known = set(self.instance.assessors.all()) if self.instance else set()
        reach = set(people_who_reach(item)) if set(assessors) - known else set()
        if set(assessors) - known - reach:
            raise serializers.ValidationError(
                {"assessor_ids": "This person can't reach this portfolio item."}
            )
        readable = self.context["readable_items"]
        triggers = attrs.get("triggers") or {}
        for threat in triggers.get("threats", []):
            if threat.threat_model.portfolio_item_id not in readable:
                raise serializers.ValidationError(
                    {"triggers": "You can't read one of these threats."}
                )
        for version in triggers.get("versions", []):
            if version.threat_model.portfolio_item_id not in readable:
                raise serializers.ValidationError(
                    {"triggers": "You can't read one of these threat models."}
                )
        return attrs

    def get_triggered_by(self, assessment) -> list[dict]:
        readable = self.context["readable_items"]
        rows = []
        for trigger in assessment.triggers.all():
            if trigger.control_id:
                rows.append(
                    {
                        "kind": "control",
                        "id": trigger.control_id,
                        "label": f"{trigger.control.display_number} {trigger.control.name}",
                    }
                )
                continue
            source = trigger.threat or trigger.threat_model_version
            if source.threat_model.portfolio_item_id not in readable:
                rows.append(
                    {"kind": "hidden", "id": None, "label": "Something you can't read"}
                )
            elif trigger.threat_id:
                rows.append({"kind": "threat", "id": source.pk, "label": str(source)})
            else:
                rows.append(
                    {
                        "kind": "version",
                        "id": source.pk,
                        "label": f"{source.threat_model.name} v{source.number}",
                    }
                )
        return rows

    def get_risk_count(self, assessment) -> int:
        rows = list(assessment.risk_rows.all())
        left_out = sum(bool(row.left_out_reason) for row in rows)
        if assessment.is_frozen:
            return len(rows) - left_out
        return services.open_risks(assessment.portfolio_item).count() - left_out

    def get_can_edit(self, assessment) -> bool:
        return (
            not assessment.is_frozen
            and assessment.portfolio_item_id in self.context["writable_risk_items"]
        )

    def get_can_approve(self, assessment) -> bool:
        return (
            assessment.status == RiskAssessment.Status.COMPLETED
            and assessment.portfolio_item_id in self.context["approvable_risk_items"]
        )


class LeaveOutSerializer(serializers.Serializer):
    risk = serializers.PrimaryKeyRelatedField(queryset=Risk.objects.all())
    reason = serializers.CharField(
        allow_blank=True, default="", help_text="Empty takes the risk back in"
    )


class ApprovalSerializer(serializers.Serializer):
    comment = serializers.CharField(allow_blank=True, default="")
    override_reason = serializers.CharField(allow_blank=True, default="")


class CommentSerializer(serializers.Serializer):
    comment = serializers.CharField()
