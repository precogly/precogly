"""Serializers for the portfolio tree and OU access."""

from rest_framework import serializers

from apps.core.links import validate_links
from apps.organizations.models import AccessLevel
from apps.organizations.presets import NO_ACCESS, Area
from apps.organizations.serializers import PersonSerializer

from .models import OrgUnitAccess, PortfolioItem


class PortfolioItemSerializer(serializers.ModelSerializer):
    """One item. The view puts the caller's ``levels`` and all ``names`` in the
    context, so a list makes no query per row."""

    type_name = serializers.CharField(source="type.name", read_only=True, default=None)
    owning_org_unit_name = serializers.CharField(
        source="owning_org_unit.name", read_only=True
    )
    owner_person = PersonSerializer(source="owner", read_only=True)
    path = serializers.SerializerMethodField(
        help_text="The items above this one, from the root down"
    )
    my_levels = serializers.SerializerMethodField()
    threat_model_count = serializers.IntegerField(read_only=True, default=0)
    links = serializers.JSONField(required=False)

    class Meta:
        model = PortfolioItem
        fields = [
            "id",
            "name",
            "type",
            "type_name",
            "parent",
            "path",
            "owning_org_unit",
            "owning_org_unit_name",
            "owner",
            "owner_name",
            "owner_person",
            "description",
            "criticality",
            "lifecycle_state",
            "data_handled",
            "data_classification",
            "certifications",
            "links",
            "my_levels",
            "threat_model_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {
            "parent": {"required": True, "allow_null": True},
            "type": {"required": False, "allow_null": True},
            "owning_org_unit": {"required": False},
        }
        # Names among siblings are checked by the view, with a plain message.
        validators = []

    def get_path(self, item) -> list[dict]:
        nodes = self.context["nodes"]
        levels = self.context["levels"]
        path, parent_id = [], item.parent_id
        while parent_id is not None:
            name, above_id = nodes[parent_id]
            path.append(
                {"id": parent_id, "name": name, "can_open": parent_id in levels}
            )
            parent_id = above_id
        return path[::-1]

    def get_my_levels(self, item) -> dict:
        levels = self.context["levels"].get(item.pk, NO_ACCESS)
        return {area.value: AccessLevel(levels.on(area)).name.lower() for area in Area}

    def validate_links(self, links):
        return self._checked(validate_links, links)

    def validate_certifications(self, certifications):
        if not isinstance(certifications, list) or not all(
            isinstance(entry, dict) and entry.get("standard")
            for entry in certifications
        ):
            raise serializers.ValidationError("Each certification needs a standard.")
        return certifications

    @staticmethod
    def _checked(validator, value):
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            validator(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value

    def validate(self, attrs):
        if attrs.get("owner") is not None:
            attrs["owner_name"] = ""
        elif attrs.get("owner_name"):
            attrs["owner"] = None
        return attrs


class OrgUnitAccessSerializer(serializers.ModelSerializer):
    org_unit_name = serializers.CharField(source="org_unit.name", read_only=True)
    granted_by = PersonSerializer(read_only=True)

    class Meta:
        model = OrgUnitAccess
        fields = [
            "id",
            "portfolio_item",
            "org_unit",
            "org_unit_name",
            "granted_by",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]
