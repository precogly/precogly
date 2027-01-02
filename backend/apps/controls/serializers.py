"""Serializers for controls, requirements, evidence, plans and approvals."""

from rest_framework import serializers

from apps.compliance.models import StandardRequirement
from apps.core.links import validate_links
from apps.organizations.serializers import OwnedSerializerMixin, PersonSerializer
from apps.references.serializers import WithExternalReferences
from apps.systems.models import PortfolioItem
from apps.threats.models import CountermeasureLibrary, InstanceThreat

from .decisions import item_of_change
from .models import (
    ActivityEntry,
    ChangeRequest,
    Control,
    ControlStatus,
    EvidenceRecord,
    EvidenceTarget,
    InheritanceOptOut,
    VerificationPlan,
)
from .status import NOT_APPLICABLE, applicable_requirement_keys, control_states


def attach_states(controls, item_id=None) -> list[Control]:
    """Work out the verification of a page of controls in one query.

    With ``item_id``, a control that item opted out of shows as Not applicable.
    Opting out is for what an item inherits, not for controls elsewhere.
    """
    from .status import ancestor_ids_of, controls_available_to

    controls = list(controls)
    states = control_states([control.pk for control in controls])
    available, offered_by = None, set()
    if item_id is not None:
        offered_by = ancestor_ids_of([item_id])
        available = set(
            Control.objects.filter(pk__in=controls_available_to(item_id)).values_list(
                "pk", flat=True
            )
        )
    for control in controls:
        state = states[control.pk]
        control.shown_verification = state.verification
        control.evidence_from = state.passed_at
        control.opted_out_here = (
            control.portfolio_item_id in offered_by and control.pk not in available
        )
        if control.opted_out_here:
            control.shown_verification = NOT_APPLICABLE
    return controls


class ControlSummarySerializer(serializers.ModelSerializer):
    """What everyone who can reach the control sees, also without its evidence."""

    display_number = serializers.CharField(read_only=True)
    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    verification = serializers.SerializerMethodField(
        help_text="verified, failing, not-checked or not-applicable"
    )
    evidence_from = serializers.SerializerMethodField(
        help_text="When the evidence that verified it was added"
    )

    class Meta:
        model = Control
        fields = [
            "id",
            "number",
            "display_number",
            "name",
            "portfolio_item",
            "item_name",
            "status",
            "verification",
            "evidence_from",
        ]
        read_only_fields = fields

    @staticmethod
    def _state(control):
        if not hasattr(control, "shown_verification"):
            attach_states([control])
        return control

    def get_verification(self, control) -> str:
        return self._state(control).shown_verification

    def get_evidence_from(self, control) -> str | None:
        control = self._state(control)
        if control.shown_verification != "verified":
            return None
        return control.evidence_from


class ControlSerializer(
    WithExternalReferences, OwnedSerializerMixin, ControlSummarySerializer
):
    """One control. The threats, requirements and rights come with the drawer."""

    countermeasure_name = serializers.CharField(
        source="countermeasure_library.name", read_only=True, default=None
    )
    countermeasure_key = serializers.SerializerMethodField(
        help_text="pack/entry: the same countermeasure in every pack version"
    )
    satisfies = serializers.SerializerMethodField()
    mitigates = serializers.SerializerMethodField(
        help_text="Threats in the threat models the person can read"
    )
    opted_out_here = serializers.SerializerMethodField()
    awaiting_review = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_see_proof = serializers.SerializerMethodField()
    has_reviewed_evidence = serializers.SerializerMethodField(
        help_text="Then it can't be deleted, only rejected or decommissioned"
    )
    waiting_change = serializers.SerializerMethodField()

    class Meta(ControlSummarySerializer.Meta):
        fields = [
            *ControlSummarySerializer.Meta.fields,
            "ref_id",
            "description",
            "category",
            "countermeasure_library",
            "countermeasure_name",
            "countermeasure_key",
            "effectiveness",
            "implemented_by_parties",
            "external_references",
            "owner",
            "owner_name",
            "owner_person",
            "satisfies",
            "mitigates",
            "opted_out_here",
            "awaiting_review",
            "can_edit",
            "can_see_proof",
            "has_reviewed_evidence",
            "waiting_change",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "number",
            "ref_id",
            "portfolio_item",
            "status",
            "countermeasure_library",
            "created_at",
            "updated_at",
        ]

    def get_countermeasure_key(self, control) -> str:
        library = control.countermeasure_library
        return f"{library.source_pack.slug}/{library.slug}" if library else ""

    def _applies(self, link) -> bool:
        """Whether a link's requirement still applies to the item it is on. Its
        requirement set can be off the item by now, and then the link only waits."""
        if link.requirement.framework_id is None:
            return True
        known = self.context.setdefault("applicable_keys", {})
        if link.portfolio_item_id not in known:
            known[link.portfolio_item_id] = applicable_requirement_keys(
                link.portfolio_item_id
            )
        return link.requirement.same_key in known[link.portfolio_item_id]

    def get_satisfies(self, control) -> list[dict]:
        """Each requirement once, also when it is linked in two versions of its
        set whose text is the same."""
        seen = {}
        links = [
            link for link in control.requirement_links.all() if self._applies(link)
        ]
        for link in sorted(links, key=lambda link: -link.requirement_id):
            requirement = link.requirement
            seen.setdefault(
                requirement.same_key,
                {
                    "id": requirement.pk,
                    "code": requirement.display_code,
                    "framework": requirement.framework.name
                    if requirement.framework_id
                    else "",
                    "name": requirement.name,
                    "description": requirement.description,
                },
            )
        return sorted(seen.values(), key=lambda row: row["id"])

    def get_mitigates(self, control) -> list[dict]:
        readable = self.context.get("readable_items", ())
        return [
            {
                "link": link.pk,
                "threat": link.threat_id,
                "display_number": link.threat.display_number,
                "name": link.threat.name,
                "threat_model": link.threat.threat_model_id,
                "threat_model_name": link.threat.threat_model.name,
            }
            for link in control.threat_links.all()
            if link.threat.threat_model.portfolio_item_id in readable
            and not link.threat.threat_model.is_retired
        ]

    def get_opted_out_here(self, control) -> bool:
        return getattr(control, "opted_out_here", False)

    def get_awaiting_review(self, control) -> int:
        return sum(
            target.record.state == EvidenceRecord.State.AWAITING_REVIEW
            for target in control.evidence_targets.all()
        )

    def get_can_edit(self, control) -> bool:
        return control.portfolio_item_id in self.context.get("writable_items", ())

    def get_can_see_proof(self, control) -> bool:
        return control.portfolio_item_id in self.context.get("proof_items", ())

    def get_has_reviewed_evidence(self, control) -> bool:
        return any(
            target.record.state == EvidenceRecord.State.REVIEWED
            for target in control.evidence_targets.all()
        )

    def get_waiting_change(self, control) -> dict | None:
        for request in control.change_requests.all():
            if request.state == "proposed" and request.requirement_id is None:
                return {"id": request.pk, "change": request.change}
        return None


class ControlCreateSerializer(ControlSerializer):
    """A new control: from a countermeasure, or written new."""

    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all()
    )
    countermeasure_library = serializers.PrimaryKeyRelatedField(
        queryset=CountermeasureLibrary.objects.select_related("source_pack"),
        required=False,
        allow_null=True,
    )
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    separate = serializers.BooleanField(
        write_only=True,
        default=False,
        help_text="Make a second control even when there is one from the same countermeasure",
    )
    reopen = serializers.BooleanField(
        write_only=True,
        default=False,
        help_text="Reopen a rejected or decommissioned one",
    )
    requirement_ids = serializers.PrimaryKeyRelatedField(
        source="requirements",
        queryset=StandardRequirement.objects.all(),
        many=True,
        write_only=True,
        required=False,
        help_text="Requirements it satisfies on this item",
    )

    class Meta(ControlSerializer.Meta):
        fields = [
            *ControlSerializer.Meta.fields,
            "separate",
            "reopen",
            "requirement_ids",
        ]
        read_only_fields = ["id", "number", "ref_id", "created_at", "updated_at"]

    def validate_status(self, status):
        if status in ("rejected", "decommissioned"):
            raise serializers.ValidationError("A new control can't start this way.")
        return refuse_file_status(status)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if not attrs.get("countermeasure_library") and not attrs.get("name"):
            raise serializers.ValidationError({"name": "Give the control a name."})
        return attrs


def refuse_file_status(status):
    """Recommended and Planned come only from files. A Recommended control is left
    out of every status, so setting it by hand would hide a Failing one."""
    if status in (ControlStatus.RECOMMENDED, ControlStatus.PLANNED):
        raise serializers.ValidationError(
            f"{ControlStatus(status).label} comes only from imported files. "
            "Use Proposed, Approved, In progress or Implemented."
        )
    return status


class StatusChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Control._meta.get_field("status").choices)
    reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_status(self, status):
        return refuse_file_status(status)


class ChangeDecisionSerializer(serializers.Serializer):
    """An approver's answer."""

    approve = serializers.BooleanField()
    comment = serializers.CharField(required=False, allow_blank=True, default="")
    override_reason = serializers.CharField(
        required=False, allow_blank=True, default=""
    )


# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------


class RequirementSerializer(
    WithExternalReferences, OwnedSerializerMixin, serializers.ModelSerializer
):
    """A requirement of an item. A framework's own fields are read-only."""

    code = serializers.CharField(source="display_code", read_only=True)
    framework_name = serializers.SerializerMethodField()
    acceptance_criteria = serializers.JSONField(required=False)
    threats = serializers.SerializerMethodField(
        help_text="The threats it addresses, in models the person can read"
    )
    threat_ids = serializers.PrimaryKeyRelatedField(
        queryset=InstanceThreat.objects.select_related("threat_model"),
        many=True,
        write_only=True,
        required=False,
    )
    source_test_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = StandardRequirement
        fields = [
            "id",
            "ref_id",
            "code",
            "source",
            "framework",
            "framework_name",
            "section_code",
            "portfolio_item",
            "number",
            "name",
            "description",
            "rationale",
            "acceptance_criteria",
            "priority",
            "owner",
            "owner_name",
            "owner_person",
            "source_label",
            "source_test_id",
            "source_deleted_at",
            "threats",
            "threat_ids",
            "external_references",
            "closed_at",
            "closed_reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "ref_id",
            "source",
            "framework",
            "section_code",
            "portfolio_item",
            "number",
            "source_label",
            "source_deleted_at",
            "closed_at",
            "closed_reason",
            "created_at",
            "updated_at",
        ]

    def get_framework_name(self, requirement) -> str:
        return str(requirement.framework) if requirement.framework_id else ""

    def validate_threat_ids(self, threats):
        """An id must not tell someone the name of a threat they can't read, and
        saving must not unlink the ones they don't see."""
        readable = self.context["readable_items"]
        linked = list(self.instance.threats.all()) if self.instance else []
        for threat in threats:
            if (
                threat.threat_model.portfolio_item_id not in readable
                and threat not in linked
            ):
                raise serializers.ValidationError(
                    "You can't read one of these threats."
                )
        hidden = [
            threat
            for threat in linked
            if threat.threat_model.portfolio_item_id not in readable
            and threat not in threats
        ]
        return [*threats, *hidden]

    def get_threats(self, requirement) -> list[dict]:
        readable = self.context.get("readable_items", ())
        return [
            {
                "id": threat.pk,
                "display_number": threat.display_number,
                "name": threat.name,
                "threat_model": threat.threat_model_id,
                "threat_model_name": threat.threat_model.name,
            }
            for threat in requirement.threats.all()
            if threat.threat_model.portfolio_item_id in readable
        ]

    def validate_acceptance_criteria(self, criteria):
        """A list of texts, or of the objects an import brought."""
        if not isinstance(criteria, list):
            raise serializers.ValidationError("Acceptance criteria are a list.")
        cleaned = []
        for criterion in criteria:
            text = (
                criterion.get("description")
                if isinstance(criterion, dict)
                else criterion
            )
            if not isinstance(text, str) or not text.strip():
                raise serializers.ValidationError("Each criterion is a text.")
            cleaned.append(
                {**criterion, "description": text.strip()}
                if isinstance(criterion, dict)
                else {"description": text.strip()}
            )
        return cleaned

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if "threat_ids" in attrs:
            attrs["threats"] = attrs.pop("threat_ids")
        return attrs


class RequirementCreateSerializer(RequirementSerializer):
    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all(), required=False
    )
    name = serializers.CharField(max_length=255)
    from_test = serializers.PrimaryKeyRelatedField(
        queryset=EvidenceRecord.objects.select_related("plan", "portfolio_item"),
        write_only=True,
        required=False,
        allow_null=True,
        help_text="The reviewed exploratory test it comes from",
    )

    class Meta(RequirementSerializer.Meta):
        fields = [*RequirementSerializer.Meta.fields, "from_test"]
        read_only_fields = [
            name
            for name in RequirementSerializer.Meta.read_only_fields
            if name != "portfolio_item"
        ]

    def validate(self, attrs):
        if attrs.get("from_test"):
            attrs["portfolio_item"] = attrs["from_test"].portfolio_item
        if not attrs.get("portfolio_item"):
            raise serializers.ValidationError(
                {"portfolio_item": "Say which portfolio item it belongs to."}
            )
        return super().validate(attrs)


class RequirementLinkSerializer(serializers.Serializer):
    """Which control satisfies the requirement, and from which item down."""

    control = serializers.PrimaryKeyRelatedField(queryset=Control.objects.all())
    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all()
    )
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField()


# ---------------------------------------------------------------------------
# Evidence and plans
# ---------------------------------------------------------------------------


class LinksField(serializers.JSONField):
    """``[{"label": ..., "url": ...}]``, http or https only."""

    def __init__(self, **kwargs):
        super().__init__(validators=[self.check], **kwargs)

    @staticmethod
    def check(links):
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            validate_links(links)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error


class EvidenceTargetSerializer(serializers.ModelSerializer):
    label = serializers.SerializerMethodField()
    name = serializers.SerializerMethodField()

    class Meta:
        model = EvidenceTarget
        fields = [
            "id",
            "control",
            "requirement",
            "label",
            "name",
            "outcome",
            "comment",
        ]
        read_only_fields = fields

    def get_label(self, target) -> str:
        if target.control_id:
            return target.control.display_number
        requirement = target.requirement
        if requirement.framework_id:
            return f"{requirement.framework.name} {requirement.section_code}"
        return requirement.display_code

    def get_name(self, target) -> str:
        if target.control_id:
            return target.control.name
        # Those from packs mostly have a text and no name.
        return target.requirement.name or target.requirement.description


class EvidenceSerializer(serializers.ModelSerializer):
    """Evidence, or a plan's test."""

    links = LinksField(required=False, default=list)
    text = serializers.CharField(required=False, allow_blank=True, default="")
    targets = EvidenceTargetSerializer(many=True, read_only=True)
    controls = serializers.PrimaryKeyRelatedField(
        queryset=Control.objects.all(), many=True, write_only=True, required=False
    )
    requirements = serializers.PrimaryKeyRelatedField(
        queryset=StandardRequirement.objects.all(),
        many=True,
        write_only=True,
        required=False,
    )
    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True, default=None)
    added_by = PersonSerializer(read_only=True)
    reviewer = PersonSerializer(read_only=True)
    is_exploratory = serializers.SerializerMethodField()
    created_requirements = serializers.SerializerMethodField()

    class Meta:
        model = EvidenceRecord
        fields = [
            "id",
            "portfolio_item",
            "item_name",
            "plan",
            "plan_name",
            "name",
            "text",
            "links",
            "state",
            "targets",
            "controls",
            "requirements",
            "is_exploratory",
            "created_requirements",
            "added_by",
            "added_at",
            "reviewer",
            "reviewed_at",
            "approval_method",
            "override_reason",
        ]
        read_only_fields = [
            "id",
            "plan",
            "state",
            "added_at",
            "reviewed_at",
            "approval_method",
            "override_reason",
        ]

    def get_is_exploratory(self, record) -> bool:
        return record.plan_id is not None and not record.targets.all()

    def get_created_requirements(self, record) -> list[dict]:
        return [
            {"id": requirement.pk, "code": requirement.display_code}
            for requirement in record.created_requirements.all()
        ]


class ResultSerializer(serializers.Serializer):
    target = serializers.IntegerField(help_text="Id of what it covers, from `targets`")
    outcome = serializers.ChoiceField(choices=EvidenceTarget.Outcome.choices)
    comment = serializers.CharField(required=False, allow_blank=True, default="")


class ReviewSerializer(serializers.Serializer):
    results = ResultSerializer(many=True, required=False, default=list)
    override_reason = serializers.CharField(
        required=False, allow_blank=True, default=""
    )


class PlanTestSerializer(serializers.Serializer):
    """One test: of requirements and controls of one item, or exploratory."""

    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all()
    )
    name = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=""
    )
    controls = serializers.PrimaryKeyRelatedField(
        queryset=Control.objects.select_related("portfolio_item"),
        many=True,
        required=False,
        default=list,
    )
    requirements = serializers.PrimaryKeyRelatedField(
        queryset=StandardRequirement.objects.all(),
        many=True,
        required=False,
        default=list,
    )


class PlanSerializer(OwnedSerializerMixin, serializers.ModelSerializer):
    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    counts = serializers.SerializerMethodField(
        help_text="tests, reviewed, awaiting_review, passed, failed, exploratory"
    )
    can_manage = serializers.SerializerMethodField(
        help_text="Edit, close, remove tests: its owner with Write, or Approve"
    )
    new_tests = PlanTestSerializer(many=True, write_only=True, required=False)

    class Meta:
        model = VerificationPlan
        fields = [
            "id",
            "portfolio_item",
            "item_name",
            "name",
            "type",
            "description",
            "start_date",
            "due_date",
            "owner",
            "owner_person",
            "closed_at",
            "counts",
            "can_manage",
            "new_tests",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "closed_at", "created_at", "updated_at"]
        extra_kwargs = {"owner": {"required": False, "allow_null": False}}

    def get_counts(self, plan) -> dict[str, int]:
        tests = list(plan.tests.all())
        states = EvidenceRecord.State
        reviewed = [test for test in tests if test.state == states.REVIEWED]
        # A test counts once: failed when anything it covers failed.
        outcomes = [
            {target.outcome for target in test.targets.all()} for test in reviewed
        ]
        return {
            "tests": len(tests),
            "reviewed": len(reviewed),
            "awaiting_review": sum(
                test.state == states.AWAITING_REVIEW for test in tests
            ),
            "passed": sum(found == {"pass"} for found in outcomes),
            "failed": sum("fail" in found for found in outcomes),
            "exploratory": sum(not found for found in outcomes),
        }

    def get_can_manage(self, plan) -> bool:
        may_manage = self.context.get("may_manage_plan")
        return bool(may_manage and may_manage(plan))

    def validate(self, attrs):
        attrs = super().validate(attrs)
        attrs.pop("owner_name", None)  # Owning a plan gives rights: always a user.
        if (
            self.instance is not None
            and attrs.get("portfolio_item", self.instance.portfolio_item)
            != self.instance.portfolio_item
        ):
            raise serializers.ValidationError(
                {"portfolio_item": "A plan stays on its portfolio item."}
            )
        return attrs


# ---------------------------------------------------------------------------
# Approvals and activity
# ---------------------------------------------------------------------------


class _DecidedSerializer(serializers.ModelSerializer):
    submitted_by = PersonSerializer(read_only=True)
    decided_by = PersonSerializer(read_only=True)
    control_label = serializers.SerializerMethodField()
    requirement_label = serializers.SerializerMethodField()

    DECISION_FIELDS = [
        "id",
        "portfolio_item",
        "control",
        "control_label",
        "requirement",
        "requirement_label",
        "reason",
        "state",
        "submitted_by",
        "submitted_at",
        "decided_by",
        "decided_at",
        "approval_method",
        "override_reason",
        "decision_comment",
    ]

    def get_control_label(self, row) -> str:
        return str(row.control) if row.control_id else ""

    def get_requirement_label(self, row) -> str:
        return str(row.requirement) if row.requirement_id else ""


class ChangeRequestSerializer(_DecidedSerializer):
    decided_on_item = serializers.SerializerMethodField(
        help_text="The item whose approvers decide"
    )

    class Meta:
        model = ChangeRequest
        fields = [*_DecidedSerializer.DECISION_FIELDS, "change", "decided_on_item"]
        read_only_fields = fields

    def get_decided_on_item(self, change_request) -> int:
        return item_of_change(change_request)


class OptOutSerializer(_DecidedSerializer):
    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)

    class Meta:
        model = InheritanceOptOut
        fields = [*_DecidedSerializer.DECISION_FIELDS, "item_name", "ended_at"]
        read_only_fields = [
            "id",
            "state",
            "submitted_at",
            "decided_at",
            "approval_method",
            "override_reason",
            "decision_comment",
            "ended_at",
        ]

    def validate(self, attrs):
        if bool(attrs.get("control")) == bool(attrs.get("requirement")):
            raise serializers.ValidationError("Name one control or one requirement.")
        return attrs


class ActivitySerializer(serializers.ModelSerializer):
    """One row of an Activity list. People add comments; the rest is automatic."""

    actor = PersonSerializer(read_only=True)

    class Meta:
        model = ActivityEntry
        fields = [
            "id",
            "control",
            "requirement",
            "evidence",
            "risk",
            "kind",
            "text",
            "details",
            "actor",
            "client",
            "created_at",
        ]
        read_only_fields = ["id", "kind", "details", "client", "created_at"]
        extra_kwargs = {"text": {"required": True, "allow_blank": False}}

    def validate(self, attrs):
        subjects = [name for name in ActivityEntry.SUBJECTS if attrs.get(name)]
        if len(subjects) != 1:
            raise serializers.ValidationError("Comment on one thing at a time.")
        return attrs
