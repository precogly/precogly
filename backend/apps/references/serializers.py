"""External references: on their own, and as part of the record they are on."""

import re

from rest_framework import serializers

from apps.core.links import is_web_link

from .models import RECORD_FIELDS, ExternalReference
from .services import noun_of

Relation = ExternalReference.Relation
SOURCE_NAME = re.compile(r"[a-z0-9][a-z0-9._-]*")


class ExternalReferenceSerializer(serializers.ModelSerializer):
    """A reference as its record shows it, and as a new record is given one."""

    class Meta:
        model = ExternalReference
        fields = [
            "id",
            "relation",
            "source",
            "external_id",
            "url",
            "external_version",
            "last_synced_at",
        ]
        read_only_fields = ["id"]
        # A clash answers 409 and names the other record: see the services.
        validators = []

    def validate_source(self, source):
        source = source.lower()
        if source and not SOURCE_NAME.fullmatch(source):
            raise serializers.ValidationError(
                "Use a short name of letters, digits, dots, dashes and underscores, "
                "such as jira-acme."
            )
        return source

    def validate_url(self, url):
        if url and not is_web_link(url):
            raise serializers.ValidationError(
                "A link must start with http:// or https://."
            )
        return url

    def validate(self, attrs):
        attrs = super().validate(attrs)

        def value(name):
            return attrs.get(name, getattr(self.instance, name, ""))

        if value("external_id") and not value("source"):
            raise serializers.ValidationError(
                {"source": "Say which tool the ID is from."}
            )
        if value("external_id"):
            return attrs
        if value("relation") == Relation.SAME_AS:
            raise serializers.ValidationError(
                {"external_id": "Give the ID the record has in the other tool."}
            )
        if not value("url"):
            raise serializers.ValidationError({"url": "Give an ID or a link."})
        return attrs


class RecordReferenceSerializer(ExternalReferenceSerializer):
    """A reference with the record it is on. Name one record when adding it."""

    record_type = serializers.CharField(source="record_field", read_only=True)
    record_ref_id = serializers.CharField(source="record.ref_id", read_only=True)
    record_name = serializers.CharField(source="record.name", read_only=True)
    threat_model = serializers.SerializerMethodField(
        help_text="Of a threat or a component"
    )

    class Meta(ExternalReferenceSerializer.Meta):
        fields = [
            *ExternalReferenceSerializer.Meta.fields,
            *RECORD_FIELDS,
            "record_type",
            "record_ref_id",
            "record_name",
            "threat_model",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_threat_model(self, reference) -> int | None:
        if reference.threat_id:
            return reference.threat.threat_model_id
        if reference.component_id:
            return reference.component.blueprint.threat_model_id
        return None

    def validate(self, attrs):
        named = [name for name in RECORD_FIELDS if attrs.get(name) is not None]
        if self.instance is None and len(named) != 1:
            choices = ", ".join(RECORD_FIELDS)
            raise serializers.ValidationError(f"Name one record: {choices}.")
        if self.instance is not None and any(
            name in attrs and attrs[name] != getattr(self.instance, name)
            for name in RECORD_FIELDS
        ):
            raise serializers.ValidationError(
                f"A reference stays on its {noun_of(self.instance.record_field)}."
            )
        return super().validate(attrs)


class WithExternalReferences(serializers.Serializer):
    """For the serializer of a record that can have references.

    It shows them, and a new record can be sent together with them. The view
    then calls ``references.services.add_references`` with ``given_references``.
    """

    external_references = ExternalReferenceSerializer(
        many=True,
        required=False,
        help_text="Send them only with a new record. Later they are added, changed "
        "and removed at /api/external-references/",
    )
    given_references = ()

    def to_internal_value(self, data):
        values = super().to_internal_value(data)
        given = values.pop("external_references", None)
        if given and self.instance is not None:
            raise serializers.ValidationError(
                {
                    "external_references": "Change these at /api/external-references/, "
                    "one at a time."
                }
            )
        self.given_references = given or ()
        return values
