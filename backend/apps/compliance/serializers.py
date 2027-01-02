"""Serializers for frameworks and their requirements, as the library lists them."""

from rest_framework import serializers

from .models import (
    CountermeasureLibraryStandard,
    StandardFramework,
    StandardRequirement,
)


class StandardFrameworkSerializer(serializers.ModelSerializer):
    pack_slug = serializers.CharField(source="source_pack.slug", read_only=True)
    pack_version = serializers.CharField(source="source_pack.version", read_only=True)
    requirement_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = StandardFramework
        fields = [
            "id",
            "slug",
            "name",
            "version",
            "kind",
            "issuer",
            "description",
            "source_pack",
            "pack_slug",
            "pack_version",
            "requirement_count",
        ]
        read_only_fields = fields


class FrameworkRequirementSerializer(serializers.ModelSerializer):
    framework_name = serializers.CharField(source="framework.name", read_only=True)

    class Meta:
        model = StandardRequirement
        fields = [
            "id",
            "framework",
            "framework_name",
            "section_code",
            "name",
            "description",
        ]
        read_only_fields = fields


class CountermeasureLibraryStandardSerializer(serializers.ModelSerializer):
    """The library says this countermeasure satisfies this requirement."""

    countermeasure_name = serializers.CharField(
        source="countermeasure_library.name", read_only=True
    )
    countermeasure_key = serializers.SerializerMethodField(
        help_text="pack/entry: the same countermeasure in every pack version"
    )
    requirement_code = serializers.CharField(
        source="requirement.section_code", read_only=True
    )
    framework_name = serializers.CharField(
        source="requirement.framework.name", read_only=True
    )

    class Meta:
        model = CountermeasureLibraryStandard
        fields = [
            "id",
            "countermeasure_library",
            "countermeasure_name",
            "countermeasure_key",
            "requirement",
            "requirement_code",
            "framework_name",
        ]
        read_only_fields = fields

    def get_countermeasure_key(self, mapping) -> str:
        library = mapping.countermeasure_library
        return f"{library.source_pack.slug}/{library.slug}"
