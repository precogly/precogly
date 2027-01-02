"""Serializers for the organization, its OUs and its people."""

from django.utils.translation import gettext as _
from rest_framework import serializers

from apps.core.address import address_open_in
from apps.references.serializers import WithExternalReferences

from .models import (
    AccessChange,
    AccessLevel,
    EmailSettings,
    Membership,
    Organization,
    OrgUnit,
    OrgUnitInvitation,
    User,
)
from .presets import Levels, preset_of


class LevelField(serializers.ChoiceField):
    """A level as a word: invisible, read, write or approve."""

    def __init__(self, **kwargs):
        super().__init__(
            choices=[level.name.lower() for level in AccessLevel], **kwargs
        )

    def to_internal_value(self, data):
        return int(AccessLevel[super().to_internal_value(data).upper()])

    def to_representation(self, value):
        return AccessLevel(value).name.lower()


def levels_as_words(levels: Levels | None) -> dict | None:
    if levels is None:
        return None
    return {
        name: AccessLevel(level).name.lower()
        for name, level in levels.as_fields().items()
    }


class LevelsMixin(serializers.Serializer):
    threat_models_level = LevelField()
    risk_assessments_level = LevelField()
    verifications_level = LevelField()
    preset = serializers.SerializerMethodField()

    def get_preset(self, row) -> str:
        return preset_of(row)


LEVEL_FIELDS = [
    "threat_models_level",
    "risk_assessments_level",
    "verifications_level",
    "preset",
]


class PersonSerializer(serializers.ModelSerializer):
    """A person in a picker or next to something they did."""

    class Meta:
        model = User
        fields = ["id", "name", "email"]
        read_only_fields = fields


class OwnedSerializerMixin(serializers.Serializer):
    """An owner: a person who can reach the item, or a name. Never both.

    A serializer says which item in ``owned_item_id(attrs)``.
    """

    owner_person = PersonSerializer(source="owner", read_only=True)

    def owned_item_id(self, attrs):
        from apps.core.scope import portfolio_item_id_of

        return portfolio_item_id_of(attrs.get("portfolio_item") or self.instance)

    def validate(self, attrs):
        from apps.core.scope import refuse_people_outside

        attrs = super().validate(attrs)
        if attrs.get("owner") is not None:
            if attrs["owner"] != getattr(self.instance, "owner", None):
                refuse_people_outside(attrs, self.owned_item_id(attrs), "owner")
            attrs["owner_name"] = ""
        elif attrs.get("owner_name"):
            attrs["owner"] = None
        return attrs


class OrganizationSerializer(serializers.ModelSerializer):
    """The organization's settings. Everyone reads them; Admins change them."""

    last_change = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = [
            "id",
            "name",
            "threat_model_signoff",
            "second_approver",
            "risk_assessments_enabled",
            "last_change",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "last_change", "created_at", "updated_at"]

    def get_last_change(self, organization) -> dict | None:
        change = (
            organization.access_changes.filter(
                kind=AccessChange.Kind.ORGANIZATION_SETTING
            )
            .select_related("changed_by")
            .first()
        )
        if change is None:
            return None
        who = change.changed_by
        return {
            "changed_by": (who.name or who.email) if who else "",
            "created_at": change.created_at,
        }


class NodeTypeSerializer(serializers.Serializer):
    """One row of the "Edit types" list. No id means a new type."""

    id = serializers.IntegerField(required=False, allow_null=True)
    name = serializers.CharField(max_length=100)
    can_nest = serializers.BooleanField(default=False)
    position = serializers.IntegerField(read_only=True)


class OrgUnitSerializer(WithExternalReferences, serializers.ModelSerializer):
    type_name = serializers.CharField(source="type.name", read_only=True, default=None)
    member_count = serializers.IntegerField(read_only=True, default=0)
    items = serializers.SerializerMethodField(
        help_text="The items the OU owns or was given. Items below are included."
    )
    may_give = serializers.SerializerMethodField(
        help_text="The most the caller may give someone here. Null: not theirs to manage"
    )

    class Meta:
        model = OrgUnit
        fields = [
            "id",
            "ref_id",
            "name",
            "code",
            "type",
            "type_name",
            "parent",
            "member_count",
            "items",
            "may_give",
            "external_references",
        ]
        read_only_fields = ["id", "ref_id"]
        extra_kwargs = {
            "parent": {"required": True, "allow_null": True},
            "type": {"allow_null": True, "required": False},
        }
        # Names among siblings are checked by the view, with a plain message.
        validators = []

    def validate_code(self, code):
        others = OrgUnit.objects.filter(code=code)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if code and (other := others.first()):
            raise serializers.ValidationError(
                _("%(name)s already has the code %(code)s.")
                % {"name": other.name, "code": code}
            )
        return code

    def get_items(self, unit) -> list[dict]:
        if not self.context.get("with_items"):
            return []
        given = [access.portfolio_item for access in unit.given_items.all()]
        items = {item.pk: item for item in [*unit.owned_items.all(), *given]}
        return [{"id": item.pk, "name": item.name} for item in items.values()]

    def get_may_give(self, unit) -> dict | None:
        return levels_as_words(self.context["manager"].may_give_in(unit.pk))


class MembershipSerializer(LevelsMixin, serializers.ModelSerializer):
    person = PersonSerializer(source="user", read_only=True)
    org_unit_name = serializers.CharField(source="org_unit.name", read_only=True)

    class Meta:
        model = Membership
        fields = [
            "id",
            "person",
            "org_unit",
            "org_unit_name",
            *LEVEL_FIELDS,
            "is_org_unit_admin",
            "source",
            "created_at",
        ]
        read_only_fields = ["id", "org_unit", "source", "created_at"]


class AddMemberSerializer(LevelsMixin, serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    org_unit = serializers.PrimaryKeyRelatedField(queryset=OrgUnit.objects.all())
    is_org_unit_admin = serializers.BooleanField(default=False)


class InvitationSerializer(LevelsMixin, serializers.ModelSerializer):
    """An invitation to an OU or to an item; the other one is null."""

    org_unit_name = serializers.CharField(
        source="org_unit.name", read_only=True, default=None
    )
    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True, default=None
    )
    link = serializers.SerializerMethodField(
        help_text="Empty when it gives more than the caller may give"
    )

    class Meta:
        model = OrgUnitInvitation
        fields = [
            "id",
            "email",
            "org_unit",
            "org_unit_name",
            "portfolio_item",
            "portfolio_item_name",
            *LEVEL_FIELDS,
            "is_org_unit_admin",
            "expires_at",
            "link",
        ]
        read_only_fields = [
            "id",
            "email",
            "org_unit",
            "portfolio_item",
            "expires_at",
        ]

    def get_link(self, invitation) -> str:
        """Whoever opens it can create the account, so an OU admin gets only the
        links of invitations they could have made themselves."""
        from .invitations import invitation_link, levels_of

        manager = self.context["manager"]
        if not manager.holds(manager.limit_of(invitation), levels_of(invitation)):
            return ""
        return invitation_link(invitation, address_open_in(self.context["request"]))


class AccountSerializer(serializers.ModelSerializer):
    """A person in People and access, whether they are in an OU or not."""

    is_admin = serializers.SerializerMethodField()
    has_signed_in = serializers.SerializerMethodField()
    memberships = MembershipSerializer(many=True, read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "name",
            "email",
            "is_active",
            "is_admin",
            "has_signed_in",
            "memberships",
        ]
        read_only_fields = ["id", "email"]

    def get_is_admin(self, user) -> bool:
        return any(member.is_admin for member in user.organization_memberships.all())

    def get_has_signed_in(self, user) -> bool:
        return user.last_login is not None


class EmailSettingsSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True, required=False, allow_blank=True, trim_whitespace=False
    )
    has_password = serializers.SerializerMethodField()

    class Meta:
        model = EmailSettings
        fields = [
            "host",
            "port",
            "security",
            "username",
            "password",
            "has_password",
            "from_address",
        ]

    def get_has_password(self, email_settings) -> bool:
        return bool(email_settings.encrypted_password)


class AccessChangeSerializer(serializers.ModelSerializer):
    changed_by = PersonSerializer(read_only=True)
    person = PersonSerializer(read_only=True)
    org_unit_name = serializers.CharField(
        source="org_unit.name", read_only=True, default=None
    )
    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True, default=None
    )

    class Meta:
        model = AccessChange
        fields = [
            "id",
            "kind",
            "changed_by",
            "person",
            "org_unit",
            "org_unit_name",
            "portfolio_item",
            "portfolio_item_name",
            "before",
            "after",
            "created_at",
        ]
        read_only_fields = fields
