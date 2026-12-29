"""Serializers for the portfolio tree and OU access."""

from rest_framework import serializers

from apps.core.links import validate_links
from apps.organizations.models import AccessLevel
from apps.organizations.presets import NO_ACCESS, Area
from apps.organizations.serializers import (
    LEVEL_FIELDS,
    LevelsMixin,
    PersonSerializer,
    levels_as_words,
)
from apps.references.serializers import WithExternalReferences

from .models import OrgUnitAccess, PersonAccess, PortfolioItem


class PortfolioItemSerializer(WithExternalReferences, serializers.ModelSerializer):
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
    may_share = serializers.SerializerMethodField(
        help_text="The most the caller may give on this item. Null: they can't share it"
    )
    may_set_packs = serializers.SerializerMethodField(
        help_text="Whether the caller chooses its packs and requirement sets"
    )
    threat_model_count = serializers.IntegerField(read_only=True, default=0)
    links = serializers.JSONField(required=False)

    class Meta:
        model = PortfolioItem
        fields = [
            "id",
            "ref_id",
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
            "version",
            "placed_on_market_on",
            "support_ends_on",
            "data_handled",
            "data_classification",
            "certifications",
            "links",
            "external_references",
            "my_levels",
            "may_share",
            "may_set_packs",
            "threat_model_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "ref_id", "created_at", "updated_at"]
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

    def get_may_share(self, item) -> dict | None:
        return levels_as_words(self.context["manager"].may_share(item))

    def get_may_set_packs(self, item) -> bool:
        return self.context["manager"].may_set_packs(item)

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
        self._check_dates(attrs)
        return attrs

    def _check_dates(self, attrs):
        placed, ends = (
            attrs.get(name, getattr(self.instance, name, None))
            for name in ("placed_on_market_on", "support_ends_on")
        )
        if placed and ends and ends < placed:
            raise serializers.ValidationError(
                {
                    "support_ends_on": "Support can't end before the date of placing "
                    "on the market."
                }
            )
        is_root = self.instance is not None and self.instance.parent_id is None
        if is_root and (placed or ends or attrs.get("version")):
            raise serializers.ValidationError(
                "The organization itself has no version or support dates."
            )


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


class PersonAccessSerializer(LevelsMixin, serializers.ModelSerializer):
    person = PersonSerializer(source="user", read_only=True)
    granted_by = PersonSerializer(read_only=True)

    class Meta:
        model = PersonAccess
        fields = [
            "id",
            "portfolio_item",
            "person",
            *LEVEL_FIELDS,
            "granted_by",
            "source",
            "created_at",
        ]
        read_only_fields = ["id", "portfolio_item", "source", "created_at"]


class ShareItemSerializer(LevelsMixin, serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all()
    )
