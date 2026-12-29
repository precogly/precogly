"""
Serializers for threat_models app.
"""

import uuid
from pathlib import PurePath

from django.db import transaction
from django.db.models import Max
from drf_spectacular.utils import extend_schema_serializer
from rest_framework import serializers

from apps.organizations.access import level_on, require_level
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.serializers import OwnedSerializerMixin, PersonSerializer
from apps.packs.placement import frameworks_of_item, packs_of_item

from .models import (
    MODEL_TYPES,
    AbuseCase,
    Assumption,
    AssumptionComponent,
    Blueprint,
    OutOfScopeItem,
    ThreatModel,
    ThreatModelChange,
    ThreatModelReferenceImage,
    ThreatModelVersion,
    UseCase,
    VersionReview,
)
from .relationships import RELATED_TO, add_relationship, relationships_of
from .versions import sign_off_summaries

# The picture formats people can upload. Not SVG, which can hold scripts.
IMAGE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
IMAGE_MAX_BYTES = 10 * 1024 * 1024


def content_type_of(filename) -> str:
    return IMAGE_TYPES.get(
        PurePath(filename).suffix.lower(), "application/octet-stream"
    )


class ThreatModelReferenceImageSerializer(serializers.ModelSerializer):
    """A picture of a threat model. The file itself is at ``image_url``."""

    image_url = serializers.SerializerMethodField(
        help_text="Needs the same sign-in as every other call"
    )
    uploaded_by_email = serializers.CharField(
        source="uploaded_by.email", read_only=True
    )

    class Meta:
        model = ThreatModelReferenceImage
        fields = [
            "id",
            "threat_model",
            "image_url",
            "filename",
            "description",
            "display_order",
            "uploaded_by",
            "uploaded_by_email",
            "created_at",
        ]
        read_only_fields = ["id", "threat_model", "uploaded_by", "created_at"]

    def get_image_url(self, image) -> str:
        return f"/api/reference-images/{image.pk}/file/"


class ThreatModelReferenceImageUploadSerializer(serializers.ModelSerializer):
    """Serializer for uploading reference images."""

    class Meta:
        model = ThreatModelReferenceImage
        fields = ["image", "filename", "description"]

    def validate_image(self, image):
        """Pillow already read it. Its content decides, not its name."""
        formats = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
        suffix = formats.get(image.image.format)
        if suffix is None:
            raise serializers.ValidationError("Upload a JPEG, PNG or WebP picture.")
        if image.size > IMAGE_MAX_BYTES:
            raise serializers.ValidationError("The picture is larger than 10 MB.")
        image.name = f"{uuid.uuid4().hex}{suffix}"
        return image


class BlueprintSerializer(serializers.ModelSerializer):
    """One structural model of a threat model."""

    class Meta:
        model = Blueprint
        fields = [
            "id",
            "threat_model",
            "name",
            "description",
            "model_types",
            "scope_description",
            "display_order",
            "format_metadata",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "threat_model",
            "format_metadata",
            "created_at",
            "updated_at",
        ]

    def validate_model_types(self, value):
        if not isinstance(value, list) or not value:
            raise serializers.ValidationError("At least one model type is required.")
        unknown = [entry for entry in value if entry not in MODEL_TYPES]
        if unknown:
            raise serializers.ValidationError(
                f"Unknown model type(s): {', '.join(map(str, unknown))}. "
                f"Choose from: {', '.join(MODEL_TYPES)}."
            )
        return value


def validate_methodologies(value):
    """Spec methodology values or non-empty custom names, deduplicated."""
    if not isinstance(value, list):
        raise serializers.ValidationError("methodologies must be a list.")
    cleaned = []
    for item in value:
        name = item.get("name") if isinstance(item, dict) else item
        if not isinstance(name, str) or not name.strip():
            raise serializers.ValidationError(
                "Each methodology must be a non-empty name."
            )
        name = name.strip()
        if name not in cleaned:
            cleaned.append(name)
    return cleaned


class AssumptionSerializer(OwnedSerializerMixin, serializers.ModelSerializer):
    """An assumption of a blueprint; ``component_ids`` must be of the same blueprint."""

    owner_email = serializers.EmailField(
        source="owner.email", read_only=True, default=None
    )
    component_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False
    )

    class Meta:
        model = Assumption
        fields = [
            "id",
            "blueprint",
            "description",
            "topic",
            "validity",
            "impact",
            "owner",
            "owner_email",
            "owner_name",
            "validation_method",
            "validation_date",
            "component_ids",
            "display_order",
            "format_metadata",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "owner_email",
            "format_metadata",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {"blueprint": {"required": False}}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        links = list(instance.component_links.all())
        data["component_ids"] = [link.component_id for link in links]
        data["components"] = [
            {"id": link.component_id, "name": link.component.name} for link in links
        ]
        return data

    def owned_item_id(self, attrs):
        return self.owned_by

    def validate(self, attrs):
        from apps.systems.models import OrgsystemComponent

        threat_model = self.context.get("threat_model")
        blueprint = attrs.get("blueprint") or getattr(self.instance, "blueprint", None)
        if blueprint is None and threat_model is not None:
            blueprint = threat_model.default_blueprint
            attrs["blueprint"] = blueprint
        if blueprint is None:
            raise serializers.ValidationError({"blueprint": "This field is required."})
        if threat_model is not None and blueprint.threat_model_id != threat_model.id:
            raise serializers.ValidationError(
                {"blueprint": "The blueprint is not part of this threat model."}
            )
        self.owned_by = blueprint.threat_model.portfolio_item_id
        attrs = super().validate(attrs)
        if "component_ids" in attrs:
            wanted = list(dict.fromkeys(attrs["component_ids"]))
            found = {
                c.id: c
                for c in OrgsystemComponent.objects.filter(
                    id__in=wanted, blueprint=blueprint
                )
            }
            missing = [i for i in wanted if i not in found]
            if missing:
                raise serializers.ValidationError(
                    {
                        "component_ids": f"component(s) {missing} are not part of "
                        "this blueprint."
                    }
                )
            attrs["component_ids"] = [found[i] for i in wanted]
        elif (
            self.instance is not None
            and blueprint.id != self.instance.blueprint_id
            and self.instance.component_links.exclude(
                component__blueprint=blueprint
            ).exists()
        ):
            # A move must not keep links into the old blueprint (plan 5.9, R42).
            raise serializers.ValidationError(
                {
                    "component_ids": "The assumption links components of its "
                    "current blueprint; send component_ids for the new one "
                    "(an empty list to clear them)."
                }
            )
        return attrs

    def _sync_components(self, instance, components):
        wanted = {c.id for c in components}
        existing = {link.component_id: link for link in instance.component_links.all()}
        for position, component in enumerate(components):
            link = existing.get(component.id)
            if link is None:
                AssumptionComponent.objects.create(
                    assumption=instance, component=component, display_order=position
                )
            elif link.display_order != position:
                link.display_order = position
                link.save(update_fields=["display_order"])
        for component_id, link in existing.items():
            if component_id not in wanted:
                link.delete()

    def create(self, validated_data):
        components = validated_data.pop("component_ids", [])
        instance = super().create(validated_data)
        self._sync_components(instance, components)
        return instance

    def update(self, instance, validated_data):
        components = validated_data.pop("component_ids", None)
        instance = super().update(instance, validated_data)
        if components is not None:
            self._sync_components(instance, components)
            instance.refresh_from_db()
        return instance


NOT_IN_MODEL = "Not part of this threat model."


def _id_list_field():
    return serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False
    )


def resolve_in_model(threat_model, field_name: str, ids, queryset):
    """The rows of ``queryset`` for ``ids``, in order, all of this model.

    ``queryset`` is already narrowed to ``threat_model``; an id outside it is
    a 400 on ``field_name``.
    """
    wanted = list(dict.fromkeys(ids))
    found = {row.pk: row for row in queryset.filter(pk__in=wanted)}
    if len(found) != len(wanted):
        raise serializers.ValidationError({field_name: NOT_IN_MODEL})
    return [found[row_id] for row_id in wanted]


def _next_display_order(queryset) -> int:
    """One past the highest ``display_order``, so a new row lands last."""
    highest = queryset.aggregate(highest=Max("display_order"))["highest"]
    return 0 if highest is None else highest + 1


def _component_refs(links) -> list[dict]:
    return [
        {
            "id": link.component_id,
            "name": link.component.name,
            "blueprint_id": link.component.blueprint_id,
        }
        for link in links
        if link.component_id
    ]


def _flow_refs(links) -> list[dict]:
    return [
        {
            "id": link.flow_id,
            "name": link.flow.label,
            "source_name": link.flow.source_component.name,
            "destination_name": link.flow.dest_component.name,
            "blueprint_id": link.flow.blueprint_id,
        }
        for link in links
        if link.flow_id
    ]


class _FlowDataMixin:
    """``flow_data`` checked by ``normalize_flow_data``; problems are a 400."""

    flow_data_kind = "use_case"

    def validate_flow_data(self, value):
        from .flow_data import normalize_flow_data

        normalized, problems = normalize_flow_data(value, self.flow_data_kind)
        if problems:
            raise serializers.ValidationError(problems)
        return normalized


def objectives_for_item(item_id):
    """The business objectives of an item, its own and those of items above."""
    from apps.organizations.trees import ids_above
    from apps.systems.models import BusinessObjective, PortfolioItem

    return BusinessObjective.objects.filter(
        portfolio_item_id__in=ids_above(PortfolioItem, item_id)
    )


def _target_querysets(threat_model):
    from apps.systems.models import Flow, OrgsystemComponent

    return (
        OrgsystemComponent.objects.filter(blueprint__threat_model=threat_model),
        Flow.objects.filter(blueprint__threat_model=threat_model),
    )


class UseCaseSerializer(_FlowDataMixin, serializers.ModelSerializer):
    """A use case of the model, with its optional links.

    ``component_ids``, ``flow_ids`` and ``business_objective_ids`` replace the
    links they name; ``[]`` clears, an omitted field leaves the links alone.
    """

    component_ids = _id_list_field()
    flow_ids = _id_list_field()
    business_objective_ids = _id_list_field()
    abuse_case_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = UseCase
        fields = [
            "id",
            "name",
            "description",
            "flow_data",
            "display_order",
            "component_ids",
            "flow_ids",
            "business_objective_ids",
            "abuse_case_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "abuse_case_count", "created_at", "updated_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        target_links = list(instance.target_links.all())
        data["components"] = _component_refs(target_links)
        data["flows"] = _flow_refs(target_links)
        data["business_objectives"] = [
            {"id": link.business_objective_id, "name": link.business_objective.name}
            for link in instance.business_objective_links.all()
        ]
        if not hasattr(instance, "abuse_case_count"):
            data["abuse_case_count"] = instance.abuse_case_links.count()
        return data

    def validate(self, attrs):
        threat_model = self.context.get("threat_model") or getattr(
            self.instance, "threat_model", None
        )
        components, flows = _target_querysets(threat_model)
        for field_name, queryset in (
            ("component_ids", components),
            ("flow_ids", flows),
            (
                "business_objective_ids",
                objectives_for_item(threat_model.portfolio_item_id),
            ),
        ):
            if field_name in attrs:
                attrs[field_name] = resolve_in_model(
                    threat_model, field_name, attrs[field_name], queryset
                )
        return attrs

    def _save_links(self, instance, links):
        from .use_cases import set_use_case_links

        set_use_case_links(
            instance,
            components=links.get("component_ids"),
            flows=links.get("flow_ids"),
            business_objectives=links.get("business_objective_ids"),
        )

    @staticmethod
    def _pop_links(validated_data) -> dict:
        return {
            key: validated_data.pop(key)
            for key in ("component_ids", "flow_ids", "business_objective_ids")
            if key in validated_data
        }

    @transaction.atomic
    def create(self, validated_data):
        links = self._pop_links(validated_data)
        threat_model = self.context["threat_model"]
        validated_data.setdefault(
            "display_order", _next_display_order(threat_model.use_cases.all())
        )
        instance = UseCase.objects.create(threat_model=threat_model, **validated_data)
        self._save_links(instance, links)
        return instance

    @transaction.atomic
    def update(self, instance, validated_data):
        links = self._pop_links(validated_data)
        instance = super().update(instance, validated_data)
        self._save_links(instance, links)
        return instance


def _kept_abuse_case_metadata(abuse_case) -> dict:
    return (abuse_case.format_metadata or {}).get("cyclonedx") or {}


class AbuseCaseSerializer(_FlowDataMixin, serializers.ModelSerializer):
    """An abuse case of the model, with its optional links.

    Link fields replace the links they name; ``[]`` clears, an omitted field
    leaves the links alone. ``abuser_id`` is a persona of this model or null.
    """

    flow_data_kind = "abuse_case"

    use_case_ids = _id_list_field()
    component_ids = _id_list_field()
    flow_ids = _id_list_field()
    threat_ids = _id_list_field()
    abuser_id = serializers.IntegerField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = AbuseCase
        fields = [
            "id",
            "name",
            "description",
            "flow_data",
            "display_order",
            "use_case_ids",
            "component_ids",
            "flow_ids",
            "threat_ids",
            "abuser_id",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        target_links = list(instance.target_links.all())
        threat_links = list(instance.threat_links.all())
        data["abuser"] = (
            {"id": instance.abuser_id, "name": instance.abuser.name}
            if instance.abuser_id
            else None
        )
        data["use_cases"] = [
            {"id": link.use_case_id, "name": link.use_case.name}
            for link in instance.use_case_links.all()
        ]
        data["components"] = _component_refs(target_links)
        data["flows"] = _flow_refs(target_links)
        data["threats"] = [
            {
                "id": link.threat_id,
                "number": link.threat.number,
                "display_number": link.threat.display_number,
                "name": link.threat.name,
            }
            for link in threat_links
        ]
        data["mitigations"] = self._mitigations(instance)
        return data

    @staticmethod
    def _mitigations(instance) -> list[dict]:
        """Controls an imported abuse case names; read-only, written back."""
        from apps.controls.models import Control

        kept = _kept_abuse_case_metadata(instance).get("mitigations") or []
        control_ids = [
            entry["control"]
            for entry in kept
            if isinstance(entry, dict) and isinstance(entry.get("control"), int)
        ]
        if not control_ids:
            return []
        controls = Control.objects.filter(
            pk__in=control_ids,
            threat_links__threat__threat_model_id=instance.threat_model_id,
        )
        by_id = {control.pk: control for control in controls}
        return [
            {
                "id": control_id,
                "display_number": by_id[control_id].display_number,
                "name": by_id[control_id].name,
            }
            for control_id in control_ids
            if control_id in by_id
        ]

    def validate(self, attrs):
        from apps.threats.models import InstanceThreat, ThreatPersona

        threat_model = self.context.get("threat_model") or getattr(
            self.instance, "threat_model", None
        )
        components, flows = _target_querysets(threat_model)
        for field_name, queryset in (
            ("use_case_ids", threat_model.use_cases.all()),
            ("component_ids", components),
            ("flow_ids", flows),
            ("threat_ids", InstanceThreat.objects.filter(threat_model=threat_model)),
        ):
            if field_name in attrs:
                attrs[field_name] = resolve_in_model(
                    threat_model, field_name, attrs[field_name], queryset
                )
        if "abuser_id" in attrs:
            abuser_id = attrs.pop("abuser_id")
            attrs["abuser"] = (
                resolve_in_model(
                    threat_model,
                    "abuser_id",
                    [abuser_id],
                    ThreatPersona.objects.filter(threat_model=threat_model),
                )[0]
                if abuser_id is not None
                else None
            )
        return attrs

    @staticmethod
    def _pop_links(validated_data) -> dict:
        return {
            key: validated_data.pop(key)
            for key in ("use_case_ids", "component_ids", "flow_ids", "threat_ids")
            if key in validated_data
        }

    def _save_links(self, instance, links):
        from .use_cases import set_abuse_case_links

        set_abuse_case_links(
            instance,
            use_cases=links.get("use_case_ids"),
            components=links.get("component_ids"),
            flows=links.get("flow_ids"),
            threats=links.get("threat_ids"),
        )

    @transaction.atomic
    def create(self, validated_data):
        links = self._pop_links(validated_data)
        threat_model = self.context["threat_model"]
        validated_data.setdefault(
            "display_order", _next_display_order(threat_model.abuse_cases.all())
        )
        instance = AbuseCase.objects.create(threat_model=threat_model, **validated_data)
        self._save_links(instance, links)
        return instance

    @transaction.atomic
    def update(self, instance, validated_data):
        links = self._pop_links(validated_data)
        if "abuser" in validated_data:
            # Setting or clearing the abuser here replaces an imported abuser
            # ref, so a cleared abuser stays cleared on export.
            cyclonedx = (instance.format_metadata or {}).get("cyclonedx") or {}
            if "abuser_ref" in cyclonedx:
                instance.format_metadata = {
                    **instance.format_metadata,
                    "cyclonedx": {
                        k: v for k, v in cyclonedx.items() if k != "abuser_ref"
                    },
                }
        instance = super().update(instance, validated_data)
        self._save_links(instance, links)
        return instance


class ThreatModelSerializer(serializers.ModelSerializer):
    """One threat model, with what its pages need."""

    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True
    )
    created_by_email = serializers.EmailField(
        source="created_by.email", read_only=True, default=None
    )
    retired_by_email = serializers.EmailField(
        source="retired_by.email", read_only=True, default=None
    )
    my_level = serializers.SerializerMethodField(
        help_text="The caller's level on Threat Models here: read, write or approve"
    )
    sign_off = serializers.SerializerMethodField(
        help_text="Draft, attested, approved and so on, with the last version"
    )
    dfds = serializers.SerializerMethodField()
    library_packs = serializers.SerializerMethodField(
        help_text="The packs its portfolio item uses. Admins set them on the item"
    )
    frameworks = serializers.SerializerMethodField(
        help_text="The frameworks that apply to its portfolio item"
    )
    related_models = serializers.SerializerMethodField()
    reference_images = ThreatModelReferenceImageSerializer(many=True, read_only=True)
    blueprints = BlueprintSerializer(many=True, read_only=True)

    class Meta:
        model = ThreatModel
        fields = [
            "id",
            "name",
            "description",
            "portfolio_item",
            "portfolio_item_name",
            "is_main",
            "my_level",
            "sign_off",
            "retired_at",
            "retired_by_email",
            "created_by",
            "created_by_email",
            "methodologies",
            "lifecycle_phase",
            "blueprints",
            "dfds",
            "frameworks",
            "library_packs",
            "related_models",
            "reference_images",
            "serial_number",
            "format_metadata",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "portfolio_item",
            "is_main",
            "created_by",
            "retired_at",
            "serial_number",
            "format_metadata",
        ]

    def validate_methodologies(self, value):
        return validate_methodologies(value)

    def _user(self):
        request = self.context.get("request")
        return request.user if request is not None else None

    def get_my_level(self, threat_model) -> str | None:
        user = self._user()
        if user is None:
            return None
        level = level_on(user, Area.THREAT_MODELS, threat_model.portfolio_item_id)
        return AccessLevel(level).name.lower()

    def get_sign_off(self, threat_model) -> dict:
        return sign_off_summaries([threat_model])[threat_model.pk]

    def get_dfds(self, threat_model) -> list[dict]:
        from apps.diagrams.serializers import DFDSerializer

        return DFDSerializer(threat_model.dfds.all(), many=True).data

    def get_library_packs(self, threat_model) -> list[dict]:
        packs = packs_of_item(threat_model.portfolio_item_id).values()
        return [
            {
                "id": pack.pk,
                "name": pack.name,
                "slug": pack.slug,
                "version": pack.version,
                "pack_type": pack.pack_type,
            }
            for pack in sorted(packs, key=lambda pack: pack.name)
        ]

    def get_frameworks(self, threat_model) -> list[dict]:
        return [
            {
                "id": row.framework_id,
                "name": row.framework.name,
                "version": row.framework.version,
            }
            for row in frameworks_of_item(threat_model.portfolio_item_id)
        ]

    def get_related_models(self, threat_model) -> list[dict]:
        """Only the models the person can open: a name says enough to leak."""
        user = self._user()
        return relationships_of(
            threat_model,
            readable=ThreatModel.objects.visible_to(user) if user else None,
        )


class _ListOfModelsSerializer(serializers.ListSerializer):
    """Works out the sign-off state of the whole page at once."""

    def to_representation(self, data):
        rows = list(data.all() if hasattr(data, "all") else data)
        self.context["sign_offs"] = sign_off_summaries(rows)
        return super().to_representation(rows)


class ThreatModelListSerializer(serializers.ModelSerializer):
    """A row of a threat model list."""

    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True
    )
    created_by_email = serializers.EmailField(
        source="created_by.email", read_only=True, default=None
    )
    sign_off = serializers.SerializerMethodField()
    blueprint_count = serializers.IntegerField(
        source="listed_blueprint_count", read_only=True
    )

    class Meta:
        model = ThreatModel
        list_serializer_class = _ListOfModelsSerializer
        fields = [
            "id",
            "name",
            "description",
            "portfolio_item",
            "portfolio_item_name",
            "is_main",
            "sign_off",
            "retired_at",
            "created_by_email",
            "methodologies",
            "lifecycle_phase",
            "serial_number",
            "blueprint_count",
            "created_at",
            "updated_at",
        ]

    def get_sign_off(self, threat_model) -> dict:
        known = self.context.get("sign_offs")
        if known is None:
            known = sign_off_summaries([threat_model])
        return known[threat_model.pk]


class ThreatModelCreateSerializer(serializers.ModelSerializer):
    """A new threat model on a portfolio item the person can write."""

    referenced_model_ids = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False
    )

    class Meta:
        model = ThreatModel
        fields = [
            "id",
            "name",
            "description",
            "portfolio_item",
            "is_main",
            "referenced_model_ids",
            "methodologies",
            "lifecycle_phase",
        ]
        read_only_fields = ["id", "is_main"]

    def validate_methodologies(self, value):
        return validate_methodologies(value)

    def validate_portfolio_item(self, item):
        require_level(
            self.context["request"].user, Area.THREAT_MODELS, item.pk, AccessLevel.WRITE
        )
        return item

    def validate_referenced_model_ids(self, value):
        """Every referenced model is one the caller can read."""
        wanted = list(dict.fromkeys(value))
        found = {
            model.id: model
            for model in ThreatModel.objects.visible_to(
                self.context["request"].user
            ).filter(id__in=wanted)
        }
        missing = [model_id for model_id in wanted if model_id not in found]
        if missing:
            raise serializers.ValidationError(f"Threat model(s) {missing} not found.")
        return [found[model_id] for model_id in wanted]

    @transaction.atomic
    def create(self, validated_data):
        referenced_models = validated_data.pop("referenced_model_ids", [])
        threat_model = super().create(validated_data)
        for referenced_model in referenced_models:
            add_relationship(threat_model, referenced_model, RELATED_TO)
        return threat_model


class OutOfScopeItemSerializer(serializers.ModelSerializer):
    """Serializer for OutOfScopeItem model.

    `blueprint` is optional on create; the view defaults it to the threat
    model's default blueprint.
    """

    threat_model = serializers.IntegerField(
        source="blueprint.threat_model_id", read_only=True
    )

    class Meta:
        model = OutOfScopeItem
        fields = [
            "id",
            "threat_model",
            "blueprint",
            "name",
            "reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "threat_model", "created_at", "updated_at"]
        extra_kwargs = {"blueprint": {"required": False}}

    def validate_blueprint(self, blueprint):
        threat_model = self.context.get("threat_model")
        if threat_model is not None and blueprint.threat_model_id != threat_model.pk:
            raise serializers.ValidationError(
                "The blueprint must belong to this threat model."
            )
        return blueprint


class ThreatModelChangeSerializer(serializers.ModelSerializer):
    """A line of the change log: "A. Osei added T14", through the web or an app."""

    actor = PersonSerializer(read_only=True)

    class Meta:
        model = ThreatModelChange
        fields = [
            "id",
            "kind",
            "summary",
            "object_type",
            "object_label",
            "actor",
            "client",
            "created_at",
        ]
        read_only_fields = fields


class VersionReviewSerializer(serializers.ModelSerializer):
    reviewer = PersonSerializer(read_only=True)

    class Meta:
        model = VersionReview
        fields = ["id", "kind", "comment", "reviewer", "created_at"]
        read_only_fields = fields


class ThreatModelVersionSerializer(serializers.ModelSerializer):
    """A frozen copy, without its document, which has its own address."""

    signed_by = PersonSerializer(read_only=True)
    submitted_by = PersonSerializer(read_only=True)
    reviews = VersionReviewSerializer(many=True, read_only=True)

    class Meta:
        model = ThreatModelVersion
        fields = [
            "id",
            "threat_model",
            "number",
            "state",
            "note",
            "submitted_by",
            "submitted_at",
            "signed_by",
            "signed_at",
            "sign_method",
            "override_reason",
            "last_change",
            "reviews",
            "created_at",
        ]
        read_only_fields = fields


class SigningSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, default="")


# Evidence has a ReviewSerializer too, and the API schema needs two names.
@extend_schema_serializer(component_name="ReviewDecision")
class ReviewSerializer(serializers.Serializer):
    """What an approver or reviewer sends."""

    kind = serializers.ChoiceField(
        choices=["no-concerns", "changes-suggested"], default="no-concerns"
    )
    comment = serializers.CharField(required=False, allow_blank=True, default="")
    override_reason = serializers.CharField(
        required=False, allow_blank=True, default=""
    )
