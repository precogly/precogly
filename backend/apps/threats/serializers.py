"""Serializers for the threat library and the threats of a threat model."""

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.controls.models import Control, ControlStatus
from apps.controls.serializers import (
    ControlSummarySerializer,
    attach_states,
)
from apps.controls.status import threat_statuses
from apps.core.links import is_web_link, validate_links
from apps.core.scope import refuse_people_outside
from apps.organizations.serializers import PersonSerializer
from apps.systems.models import BusinessObjective, DataAsset, OrgsystemComponent
from apps.threat_models.models import ThreatModel

from .models import (
    CountermeasureLibrary,
    DismissedSuggestion,
    ExternalTaxonomy,
    InstanceThreat,
    InstanceThreatTarget,
    TaxonomyEntry,
    ThreatControlLink,
    ThreatLibrary,
    ThreatModelVulnerability,
    ThreatPersona,
    ThreatSource,
)

# ---------------------------------------------------------------------------
# Library
# ---------------------------------------------------------------------------


class ExternalTaxonomySerializer(serializers.ModelSerializer):
    entry_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = ExternalTaxonomy
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "source_url",
            "version",
            "source_pack",
            "entry_count",
        ]
        read_only_fields = fields


class TaxonomyEntrySerializer(serializers.ModelSerializer):
    """One category: STRIDE tampering, CWE-319."""

    taxonomy_slug = serializers.CharField(source="taxonomy.slug", read_only=True)
    taxonomy_name = serializers.CharField(source="taxonomy.name", read_only=True)

    class Meta:
        model = TaxonomyEntry
        fields = [
            "id",
            "taxonomy_slug",
            "taxonomy_name",
            "external_id",
            "title",
            "description",
            "reference_url",
        ]
        read_only_fields = fields


class _LibraryEntrySerializer(serializers.ModelSerializer):
    key = serializers.SerializerMethodField(
        help_text="pack/entry: the same entry in every version of its pack"
    )
    source_pack_name = serializers.CharField(source="source_pack.name", read_only=True)
    source_pack_slug = serializers.CharField(source="source_pack.slug", read_only=True)
    source_pack_version = serializers.CharField(
        source="source_pack.version", read_only=True
    )

    ENTRY_FIELDS = [
        "id",
        "key",
        "slug",
        "name",
        "description",
        "source_pack",
        "source_pack_name",
        "source_pack_slug",
        "source_pack_version",
    ]

    def get_key(self, entry) -> str:
        return f"{entry.source_pack.slug}/{entry.slug}"


class ThreatLibrarySerializer(_LibraryEntrySerializer):
    taxonomy_entries = serializers.SerializerMethodField()

    class Meta:
        model = ThreatLibrary
        fields = [*_LibraryEntrySerializer.ENTRY_FIELDS, "taxonomy_entries"]
        read_only_fields = fields

    def get_taxonomy_entries(self, threat) -> list[dict]:
        """With ``taxonomies_in_use`` in the context, only those of the item, in
        the version it uses."""
        entries = {
            link.taxonomy_entry_id: link.taxonomy_entry
            for link in threat.taxonomy_entries.all()
        }
        in_use = self.context.get("taxonomies_in_use")
        if in_use is not None:
            keys = {
                (entry.taxonomy.slug, entry.external_id) for entry in entries.values()
            }
            entries = {key: in_use[key] for key in sorted(keys & in_use.keys())}
        return TaxonomyEntrySerializer(entries.values(), many=True).data


class CountermeasureLibrarySerializer(_LibraryEntrySerializer):
    satisfies = serializers.SerializerMethodField(
        help_text="The requirements the library links it to"
    )

    class Meta:
        model = CountermeasureLibrary
        fields = [
            *_LibraryEntrySerializer.ENTRY_FIELDS,
            "category",
            "satisfies",
        ]
        read_only_fields = fields

    def get_satisfies(self, countermeasure) -> list[dict]:
        found = {
            link.requirement_id: {
                "id": link.requirement_id,
                "framework": link.requirement.framework.name,
                "section_code": link.requirement.section_code,
            }
            for link in countermeasure.standard_mappings.all()
        }
        return list(found.values())


# ---------------------------------------------------------------------------
# Threats
# ---------------------------------------------------------------------------


def threats_for_reading(queryset):
    """``queryset`` with everything ``ThreatSerializer`` reads joined in."""
    from apps.controls.status import threat_status_expression

    from .severity import severity_rank_expression, shown_severity_expression

    return (
        queryset.select_related(
            "threat_library__source_pack",
            "actor_persona",
            "threat_model",
            "saved_requirement",
        )
        .annotate(
            current_status=threat_status_expression(),
            severity_shown=shown_severity_expression(),
        )
        .annotate(severity_rank=severity_rank_expression("severity_shown"))
        .prefetch_related(
            "taxonomy_links__taxonomy_entry__taxonomy",
            "targets__component",
            "targets__flow__source_component",
            "targets__flow__dest_component",
            "targets__zone",
            "targets__boundary",
            "abuse_case_links__abuse_case",
            "business_objectives",
            "data_at_stake",
            "source_links__source",
            "vulnerabilities",
            "control_links__control__portfolio_item",
            "control_links__targets",
            "control_links__implemented_by",
        )
    )


def attach_threat_details(threats) -> list[InstanceThreat]:
    """Work out the verification of every control on a page of threats at once."""
    threats = list(threats)
    if not threats:
        return threats
    by_item: dict[int, dict[int, list]] = {}
    for threat in threats:
        item_controls = by_item.setdefault(threat.threat_model.portfolio_item_id, {})
        for link in threat.control_links.all():
            item_controls.setdefault(link.control_id, []).append(link.control)
    for item_id, item_controls in by_item.items():
        # Controls are shared, so the page can hold several copies of one row.
        attach_states(
            [control for copies in item_controls.values() for control in copies],
            item_id,
        )
    return threats


class _TargetSerializer(serializers.Serializer):
    """How a target reads; writing one takes its type and id."""

    type = serializers.ChoiceField(choices=InstanceThreatTarget.TARGET_KINDS)
    id = serializers.IntegerField()
    name = serializers.CharField(read_only=True)
    blueprint_id = serializers.IntegerField(read_only=True)


@extend_schema_field(_TargetSerializer(many=True))
class TargetsField(serializers.Field):
    """Where a threat, or a control for it, applies.

    Reads as ``[{type, id, name, blueprint_id}]``; writes take ``[{type, id}]``.
    """

    default_error_messages = {
        "not_a_list": "targets must be a list of {type, id} objects.",
        "bad_entry": "Each target needs a type (component, flow, zone, boundary) and an id.",
    }

    def get_attribute(self, instance):
        return instance

    def to_representation(self, owner):
        from apps.threat_models.analysis_service import serialize_targets

        return serialize_targets(owner, self.context.get("canvas"))

    def to_internal_value(self, data):
        if not isinstance(data, list):
            self.fail("not_a_list")
        entries = []
        for item in data:
            if (
                not isinstance(item, dict)
                or item.get("type") not in InstanceThreatTarget.TARGET_KINDS
                or not str(item.get("id", "")).isdecimal()
            ):
                self.fail("bad_entry")
            entries.append((item["type"], int(item["id"])))
        return entries


def resolve_targets(entries, threat_model) -> list:
    from .services import resolve_target

    rows = []
    for kind, target_id in dict.fromkeys(entries):
        row = resolve_target(kind, target_id, threat_model)
        if row is None:
            raise serializers.ValidationError(
                {"targets": f"{kind} {target_id} is not part of this threat model."}
            )
        rows.append(row)
    return rows


class VulnerabilitySerializer(serializers.ModelSerializer):
    vulnerability_id = serializers.CharField(max_length=100)

    class Meta:
        model = ThreatModelVulnerability
        fields = ["id", "vulnerability_id", "description", "severity", "url"]
        read_only_fields = ["id"]

    def validate_url(self, url):
        if url and not is_web_link(url):
            raise serializers.ValidationError(
                "A link must start with http:// or https://."
            )
        return url


class ThreatControlLinkSerializer(serializers.ModelSerializer):
    """A control on a threat: where it applies, and what implements it."""

    control = ControlSummarySerializer(read_only=True)
    targets = TargetsField(
        required=False, help_text="Empty: everywhere the threat applies"
    )
    implemented_by = serializers.PrimaryKeyRelatedField(
        queryset=OrgsystemComponent.objects.all(), many=True, required=False
    )

    class Meta:
        model = ThreatControlLink
        fields = [
            "id",
            "threat",
            "control",
            "targets",
            "implemented_by",
            "display_order",
        ]
        read_only_fields = ["id", "threat", "display_order"]


class NewControlSerializer(serializers.ModelSerializer):
    """The same fields the control has when it is edited later."""

    class Meta:
        model = Control
        fields = [
            "name",
            "description",
            "category",
            "owner",
            "owner_name",
            "implemented_by_parties",
            "effectiveness",
            "external_ticket_url",
        ]
        extra_kwargs = {"name": {"required": False, "allow_blank": True}}

    def validate_external_ticket_url(self, url):
        if url:
            validate_links([{"label": "", "url": url}])
        return url


class ThreatControlLinkCreateSerializer(serializers.Serializer):
    """Put a control on a threat: an existing one, one from the library, or new.

    Give ``control``, or ``countermeasure_library``, or ``new_control``. Next to
    a ``countermeasure_library``, ``new_control`` changes what the library says.
    """

    threat = serializers.PrimaryKeyRelatedField(
        queryset=InstanceThreat.objects.select_related("threat_model__portfolio_item")
    )
    control = serializers.PrimaryKeyRelatedField(
        queryset=Control.objects.all(), required=False, allow_null=True
    )
    countermeasure_library = serializers.PrimaryKeyRelatedField(
        queryset=CountermeasureLibrary.objects.select_related("source_pack"),
        required=False,
        allow_null=True,
    )
    new_control = NewControlSerializer(required=False, allow_null=True)
    status = serializers.ChoiceField(
        choices=[
            choice
            for choice in ControlStatus.choices
            if choice[0] not in ("rejected", "decommissioned")
        ],
        required=False,
        default=ControlStatus.PROPOSED,
        help_text="For a new control",
    )
    separate = serializers.BooleanField(default=False)
    reopen = serializers.BooleanField(default=False)
    targets = TargetsField(required=False)
    implemented_by = serializers.PrimaryKeyRelatedField(
        queryset=OrgsystemComponent.objects.all(), many=True, required=False
    )

    def validate(self, attrs):
        makes_one = attrs.get("countermeasure_library") or attrs.get("new_control")
        if bool(attrs.get("control")) == bool(makes_one):
            raise serializers.ValidationError(
                "Give control, or countermeasure_library or new_control."
            )
        new_control = attrs.get("new_control") or {}
        if not (
            attrs.get("control")
            or attrs.get("countermeasure_library")
            or new_control.get("name")
        ):
            raise serializers.ValidationError(
                {"new_control": {"name": ["Give the control a name."]}}
            )
        if new_control.get("owner"):
            refuse_people_outside(
                new_control, attrs["threat"].threat_model.portfolio_item_id, "owner"
            )
            new_control["owner_name"] = ""
        attrs["targets"] = resolve_targets(
            attrs.get("targets", []), attrs["threat"].threat_model
        )
        return attrs


class ThreatSerializer(serializers.ModelSerializer):
    """One threat: what can go wrong, where, and how bad."""

    display_number = serializers.CharField(read_only=True)
    targets = TargetsField(required=False)
    status = serializers.SerializerMethodField(
        help_text="exposed, being-addressed or mitigated. Null when set aside"
    )
    shown_severity = serializers.CharField(
        read_only=True,
        help_text="From likelihood and impact when both are set, else `severity`",
    )
    taxonomy_entries = serializers.SerializerMethodField()
    taxonomy_entry_ids = serializers.PrimaryKeyRelatedField(
        queryset=TaxonomyEntry.objects.all(),
        many=True,
        write_only=True,
        required=False,
    )
    actor_persona_name = serializers.CharField(
        source="actor_persona.name", read_only=True, default=None
    )
    data_at_stake = serializers.PrimaryKeyRelatedField(
        queryset=DataAsset.objects.select_related("blueprint"),
        many=True,
        required=False,
    )
    business_objective_ids = serializers.PrimaryKeyRelatedField(
        source="business_objectives",
        queryset=BusinessObjective.objects.all(),
        many=True,
        required=False,
    )
    threat_sources = serializers.SerializerMethodField()
    threat_source_ids = serializers.PrimaryKeyRelatedField(
        queryset=ThreatSource.objects.all(),
        many=True,
        write_only=True,
        required=False,
    )
    abuse_cases = serializers.SerializerMethodField()
    abuse_case_ids = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False
    )
    vulnerabilities = VulnerabilitySerializer(many=True, required=False)
    controls = serializers.SerializerMethodField()
    requirement = serializers.SerializerMethodField(
        help_text="The requirement saved when it was first triaged Mitigate"
    )
    pack_name = serializers.CharField(
        source="threat_library.source_pack.name", read_only=True, default=None
    )

    class Meta:
        model = InstanceThreat
        fields = [
            "id",
            "ref_id",
            "threat_model",
            "number",
            "display_number",
            "threat_library",
            "pack_name",
            "name",
            "description",
            "whole_system",
            "targets",
            "triage_status",
            "decision_rationale",
            "status",
            "severity",
            "likelihood",
            "impact",
            "shown_severity",
            "taxonomy_entries",
            "taxonomy_entry_ids",
            "actor_persona",
            "actor_persona_name",
            "threat_actor_text",
            "intent",
            "access_level",
            "impact_description",
            "data_at_stake",
            "business_objective_ids",
            "threat_sources",
            "threat_source_ids",
            "abuse_cases",
            "abuse_case_ids",
            "vulnerabilities",
            "controls",
            "requirement",
            "flagged_at",
            "display_order",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "ref_id",
            "number",
            "flagged_at",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "name": {"required": False},
            "likelihood": {"min_value": 1, "max_value": 5},
            "impact": {"min_value": 1, "max_value": 5},
        }

    def get_status(self, threat) -> str | None:
        if hasattr(threat, "current_status"):
            return threat.current_status
        return threat_statuses([threat.pk]).get(threat.pk)

    def get_taxonomy_entries(self, threat) -> list[dict]:
        return TaxonomyEntrySerializer(
            [link.taxonomy_entry for link in threat.taxonomy_links.all()], many=True
        ).data

    def get_threat_sources(self, threat) -> list[dict]:
        return [
            {"id": link.source_id, "name": link.source.name, "slug": link.source.slug}
            for link in threat.source_links.all()
        ]

    def get_abuse_cases(self, threat) -> list[dict]:
        return [
            {"id": link.abuse_case_id, "name": link.abuse_case.name}
            for link in threat.abuse_case_links.all()
        ]

    def get_controls(self, threat) -> list[dict]:
        return ThreatControlLinkSerializer(
            threat.control_links.all(), many=True, context=self.context
        ).data

    def get_requirement(self, threat) -> dict | None:
        requirement = getattr(threat, "saved_requirement", None)
        if requirement is None:
            return None
        return {
            "id": requirement.pk,
            "code": requirement.display_code,
            "is_closed": requirement.is_closed,
        }

    def validate(self, attrs):
        threat_model = attrs.get("threat_model") or getattr(
            self.instance, "threat_model", None
        )
        if self.instance is not None:
            for name, noun in (
                ("threat_model", "threat model"),
                ("threat_library", "library threat"),
            ):
                if name in attrs and attrs[name] != getattr(self.instance, name):
                    raise serializers.ValidationError(
                        {name: f"A threat keeps its {noun}."}
                    )
                attrs.pop(name, None)
            if attrs.get("name") == "":
                raise serializers.ValidationError({"name": "Give the threat a name."})
        elif not attrs.get("name") and not attrs.get("threat_library"):
            raise serializers.ValidationError({"name": "Give the threat a name."})

        if "targets" in attrs:
            attrs["targets"] = resolve_targets(attrs["targets"], threat_model)
            attrs.setdefault("whole_system", False)
        self._check_actor(attrs, threat_model)
        if "abuse_case_ids" in attrs:
            wanted = set(attrs.pop("abuse_case_ids"))
            found = list(threat_model.abuse_cases.filter(pk__in=wanted))
            if len(found) != len(wanted):
                raise serializers.ValidationError(
                    {"abuse_case_ids": "Not an abuse case of this threat model."}
                )
            attrs["abuse_cases"] = found
        for written, setter in (
            ("taxonomy_entry_ids", "taxonomy_entries"),
            ("threat_source_ids", "threat_sources"),
        ):
            if written in attrs:
                attrs[setter] = attrs.pop(written)
        return attrs

    def _check_actor(self, attrs, threat_model):
        persona = attrs.get(
            "actor_persona", getattr(self.instance, "actor_persona", None)
        )
        text = attrs.get(
            "threat_actor_text", getattr(self.instance, "threat_actor_text", "")
        )
        if persona is None:
            return
        if text:
            raise serializers.ValidationError(
                {"threat_actor_text": "Choose a persona or type an actor, not both."}
            )
        if persona.threat_model_id != threat_model.pk:
            raise serializers.ValidationError(
                {"actor_persona": "The persona must belong to this threat model."}
            )


class LibraryPickSerializer(serializers.Serializer):
    """One library threat to add, where it applies, and its severity if not the
    pack's."""

    threat_library = serializers.PrimaryKeyRelatedField(
        queryset=ThreatLibrary.objects.select_related("source_pack")
    )
    targets = TargetsField(required=False)
    whole_system = serializers.BooleanField(default=False)
    severity = serializers.ChoiceField(
        choices=InstanceThreat._meta.get_field("severity").choices,
        required=False,
        allow_blank=True,
    )


class AddFromLibrarySerializer(serializers.Serializer):
    threat_model = serializers.PrimaryKeyRelatedField(
        queryset=ThreatModel.objects.all()
    )
    picks = LibraryPickSerializer(many=True, allow_empty=False)

    def validate(self, attrs):
        for pick in attrs["picks"]:
            pick["targets"] = resolve_targets(
                pick.get("targets", []), attrs["threat_model"]
            )
        return attrs


class DismissedSuggestionSerializer(serializers.ModelSerializer):
    """ "Not relevant": name the component, flow or threat, and the entry."""

    threat_library = serializers.PrimaryKeyRelatedField(
        queryset=ThreatLibrary.objects.select_related("source_pack"),
        write_only=True,
        required=False,
    )
    countermeasure_library = serializers.PrimaryKeyRelatedField(
        queryset=CountermeasureLibrary.objects.select_related("source_pack"),
        write_only=True,
        required=False,
    )
    name = serializers.SerializerMethodField()
    dismissed_by = PersonSerializer(read_only=True)

    class Meta:
        model = DismissedSuggestion
        fields = [
            "id",
            "threat_model",
            "component",
            "flow",
            "threat",
            "threat_library",
            "countermeasure_library",
            "pack_slug",
            "entry_slug",
            "name",
            "dismissed_by",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "threat_model",
            "pack_slug",
            "entry_slug",
            "created_at",
        ]

    def get_name(self, row) -> str:
        library = CountermeasureLibrary if row.threat_id else ThreatLibrary
        entry = (
            library.objects.filter(slug=row.entry_slug, source_pack__slug=row.pack_slug)
            .order_by("-id")
            .first()
        )
        return entry.name if entry else row.entry_slug

    def validate(self, attrs):
        subjects = [name for name in ("component", "flow", "threat") if attrs.get(name)]
        if len(subjects) != 1:
            raise serializers.ValidationError("Name one component, flow or threat.")
        wanted = (
            "countermeasure_library" if subjects == ["threat"] else "threat_library"
        )
        if not attrs.get(wanted):
            raise serializers.ValidationError({wanted: "This field is required."})
        return {
            "subject": {subjects[0]: attrs[subjects[0]]},
            "entry": attrs[wanted],
        }


# ---------------------------------------------------------------------------
# Personas and sources
# ---------------------------------------------------------------------------


class ThreatPersonaSerializer(serializers.ModelSerializer):
    """A persona. The threat model comes from the URL; ``threat_count`` is the
    number of threats that cite it."""

    threat_count = serializers.SerializerMethodField()

    class Meta:
        model = ThreatPersona
        fields = [
            "id",
            "threat_model",
            "symbolic_name",
            "name",
            "description",
            "is_person",
            "malicious_intent",
            "skill_level",
            "motivation",
            "resources",
            "objectives",
            "format_metadata",
            "threat_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "format_metadata",
            "id",
            "threat_model",
            "created_at",
            "updated_at",
        ]

    def get_threat_count(self, persona) -> int:
        annotated = getattr(persona, "threat_count", None)
        return persona.threats.count() if annotated is None else annotated


class ThreatSourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = ThreatSource
        fields = ["id", "slug", "name", "description", "created_at", "updated_at"]
        read_only_fields = fields
