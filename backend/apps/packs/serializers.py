"""
Serializers for packs app.
"""

from django.db import connection, transaction
from django.db.models import Count
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from apps.compliance.models import (
    CountermeasureLibraryStandard,
    ItemFramework,
    StandardFramework,
    StandardRequirement,
)
from apps.organizations.models import Organization
from apps.systems.crossing import ASSET_TYPES
from apps.systems.models import ComponentLibrary, PortfolioItem
from apps.threats.models import (
    CountermeasureLibrary,
    Severity,
    TaxonomyEntry,
    ThreatLibrary,
)

from .by_hand import (
    by_hand_framework,
    by_hand_framework_is_set,
    by_hand_pack,
    free_slug,
    linked_ids,
    set_links,
)
from .importing import waiting_framework_mappings
from .models import ItemPack, LibraryPack
from .placement import newer_framework, newer_version, set_framework

CONTENT = {
    "components": "componentlibrary_entries",
    "threats": "threatlibrary_entries",
    "countermeasures": "countermeasurelibrary_entries",
    "templates": "dfdtemplateslibrary_entries",
    "taxonomies": "taxonomies",
    "frameworks": "frameworks",
}


def item_counts_by_pack() -> dict[int, int]:
    """How many items use each pack version: those it is set on, itself or
    through one of its frameworks, with every item below."""
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT used.pack_id, count(DISTINCT line.item_id) FROM (
                SELECT library_pack_id AS pack_id, portfolio_item_id
                FROM packs_itempack
                UNION
                SELECT framework.source_pack_id, chosen.portfolio_item_id
                FROM compliance_itemframework chosen
                JOIN compliance_standardframework framework
                  ON framework.id = chosen.framework_id
            ) used
            JOIN status_item_ancestor line ON line.ancestor_id = used.portfolio_item_id
            GROUP BY used.pack_id
            """
        )
        return dict(cursor.fetchall())


class LibraryPackListSerializer(serializers.ModelSerializer):
    """One version of a pack. The page groups them by slug."""

    waiting_frameworks = serializers.SerializerMethodField()
    items_using = serializers.SerializerMethodField()
    is_newest = serializers.SerializerMethodField()
    content_summary = serializers.SerializerMethodField()
    taxonomy_versions = serializers.SerializerMethodField()

    class Meta:
        model = LibraryPack
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "version",
            "source",
            "pack_type",
            "author",
            "created_at",
            "waiting_frameworks",
            "items_using",
            "is_newest",
            "content_summary",
            "taxonomy_versions",
        ]
        read_only_fields = fields

    def get_waiting_frameworks(self, pack) -> list[dict]:
        return waiting_framework_mappings(pack)

    def get_items_using(self, pack) -> int:
        if "items_using" not in self.context:
            self.context["items_using"] = item_counts_by_pack()
        return self.context["items_using"].get(pack.pk, 0)

    def get_is_newest(self, pack) -> bool:
        return newer_version(pack) is None

    def get_content_summary(self, pack) -> dict[str, int]:
        return {
            **{name: getattr(pack, rows).count() for name, rows in CONTENT.items()},
            "requirements": StandardRequirement.objects.filter(
                framework__source_pack=pack
            ).count(),
            "taxonomy_entries": TaxonomyEntry.objects.filter(
                taxonomy__source_pack=pack
            ).count(),
        }

    def get_taxonomy_versions(self, pack) -> list[dict]:
        return list(pack.taxonomies.values("name", "version"))


class PackToApplySerializer(serializers.ModelSerializer):
    """A pack that was just imported, for the question where it should apply.
    Requirement sets are chosen one by one, since a pack can hold several."""

    frameworks = serializers.SerializerMethodField()

    class Meta:
        model = LibraryPack
        fields = ["id", "slug", "name", "version", "pack_type", "frameworks"]
        read_only_fields = fields

    def get_frameworks(self, pack) -> list[dict]:
        return list(
            pack.frameworks.annotate(requirement_count=Count("requirements")).values(
                "id", "slug", "name", "version", "requirement_count"
            )
        )


class LibraryPackDetailSerializer(LibraryPackListSerializer):
    dependencies = serializers.SlugRelatedField(
        slug_field="depends_on_slug", many=True, read_only=True
    )
    frameworks = serializers.SerializerMethodField()

    class Meta(LibraryPackListSerializer.Meta):
        fields = [*LibraryPackListSerializer.Meta.fields, "dependencies", "frameworks"]
        read_only_fields = fields

    def get_frameworks(self, pack) -> list[dict]:
        return list(pack.frameworks.values("id", "slug", "name", "version", "kind"))


class ItemPackSerializer(serializers.ModelSerializer):
    """A pack version set on an item, or inherited from one above."""

    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True
    )
    slug = serializers.CharField(source="library_pack.slug", read_only=True)
    pack_type = serializers.CharField(source="library_pack.pack_type", read_only=True)
    name = serializers.CharField(source="library_pack.name", read_only=True)
    version = serializers.CharField(source="library_pack.version", read_only=True)
    newer_version = serializers.SerializerMethodField()

    class Meta:
        model = ItemPack
        fields = [
            "id",
            "portfolio_item",
            "portfolio_item_name",
            "library_pack",
            "slug",
            "pack_type",
            "name",
            "version",
            "newer_version",
        ]
        # The rules in placement.py answer in words, and a switch is an update.
        validators = []

    def get_newer_version(self, row) -> dict | None:
        newer = newer_version(row.library_pack)
        return {"id": newer.pk, "version": newer.version} if newer else None


class ItemFrameworkSerializer(serializers.ModelSerializer):
    """A framework set on an item, or inherited from one above."""

    portfolio_item_name = serializers.CharField(
        source="portfolio_item.name", read_only=True
    )
    slug = serializers.CharField(source="framework.slug", read_only=True)
    name = serializers.CharField(source="framework.name", read_only=True)
    version = serializers.CharField(source="framework.version", read_only=True)
    kind = serializers.CharField(source="framework.kind", read_only=True)
    pack_version = serializers.CharField(
        source="framework.source_pack.version", read_only=True
    )
    requirement_count = serializers.SerializerMethodField()
    requirements = serializers.PrimaryKeyRelatedField(
        queryset=StandardRequirement.objects.filter(framework__isnull=False),
        many=True,
        required=False,
        allow_null=True,
        help_text="The chosen ones. Leave out for the whole set",
    )
    newer_version = serializers.SerializerMethodField()

    class Meta:
        model = ItemFramework
        fields = [
            "id",
            "portfolio_item",
            "portfolio_item_name",
            "framework",
            "slug",
            "name",
            "version",
            "kind",
            "pack_version",
            "includes_all",
            "requirements",
            "requirement_count",
            "newer_version",
        ]
        read_only_fields = ["includes_all"]
        validators = []

    def get_requirement_count(self, row) -> int:
        chosen = row.framework if row.includes_all else row
        return chosen.requirements.count()

    def get_newer_version(self, row) -> dict | None:
        newer = newer_framework(row.framework)
        if newer is None:
            return None
        return {
            "id": newer.pk,
            "version": newer.version,
            "pack_version": newer.source_pack.version,
        }


# ---------------------------------------------------------------------------
# Entries added by hand
# ---------------------------------------------------------------------------


class ByHandEntrySerializer(serializers.ModelSerializer):
    """An entry of the organization's own library, with the links of its form."""

    link_fields: tuple[str, ...] = ()

    def to_representation(self, instance):
        shown = super().to_representation(instance)
        for link_name in self.link_fields:
            shown[link_name] = linked_ids(instance, link_name)
        return shown

    @transaction.atomic
    def create(self, validated_data):
        links = self._take_links(validated_data)
        pack = by_hand_pack(self.context["request"].user)
        model = self.Meta.model
        entry = model.objects.create(
            source_pack=pack,
            slug=free_slug(model, pack, validated_data["name"]),
            **validated_data,
        )
        self._set_links(entry, links)
        return entry

    @transaction.atomic
    def update(self, instance, validated_data):
        links = self._take_links(validated_data)
        entry = super().update(instance, validated_data)
        self._set_links(entry, links)
        return entry

    def _take_links(self, validated_data):
        return {
            link_name: validated_data.pop(link_name)
            for link_name in self.link_fields
            if link_name in validated_data
        }

    def _set_links(self, entry, links):
        for link_name, others in links.items():
            set_links(entry, link_name, others)


def _links_to(queryset):
    return serializers.PrimaryKeyRelatedField(
        queryset=queryset, many=True, required=False, write_only=True
    )


class ByHandComponentSerializer(ByHandEntrySerializer):
    class Meta:
        model = ComponentLibrary
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "category",
            "kind",
            "component_type",
            "provider",
        ]
        read_only_fields = ["slug"]

    def validate_kind(self, kind):
        if kind and kind not in ASSET_TYPES:
            raise ValidationError("Unknown kind.")
        return kind


class ByHandThreatSerializer(ByHandEntrySerializer):
    link_fields = ("components", "taxonomy_entries")
    components = _links_to(ComponentLibrary.objects.all())
    taxonomy_entries = _links_to(TaxonomyEntry.objects.all())
    default_level = serializers.ChoiceField(
        choices=Severity.choices,
        required=False,
        write_only=True,
        help_text="The severity it starts with on every component above",
    )

    class Meta:
        model = ThreatLibrary
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "components",
            "taxonomy_entries",
            "default_level",
        ]
        read_only_fields = ["slug"]

    def create(self, validated_data):
        level = validated_data.pop("default_level", None)
        return self._set_level(super().create(validated_data), level)

    def update(self, instance, validated_data):
        level = validated_data.pop("default_level", None)
        return self._set_level(super().update(instance, validated_data), level)

    def _own_component_links(self, threat):
        return threat.component_associations.filter(source_pack=threat.source_pack)

    def _set_level(self, threat, level):
        if level:
            self._own_component_links(threat).update(default_level=level)
        return threat

    def to_representation(self, instance):
        shown = super().to_representation(instance)
        first = self._own_component_links(instance).first()
        shown["default_level"] = first.default_level if first else Severity.MEDIUM
        return shown


class ByHandCountermeasureSerializer(ByHandEntrySerializer):
    link_fields = ("threats", "requirements")
    threats = _links_to(ThreatLibrary.objects.all())
    requirements = _links_to(
        StandardRequirement.objects.filter(framework__isnull=False)
    )

    class Meta:
        model = CountermeasureLibrary
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "category",
            "threats",
            "requirements",
        ]
        read_only_fields = ["slug"]


class ByHandRequirementSerializer(serializers.ModelSerializer):
    """A requirement of the framework named after the organization."""

    portfolio_item = serializers.PrimaryKeyRelatedField(
        queryset=PortfolioItem.objects.all(),
        required=False,
        write_only=True,
        allow_null=True,
        help_text="Where its framework should apply. Asked the first time",
    )
    countermeasures = serializers.PrimaryKeyRelatedField(
        queryset=CountermeasureLibrary.objects.all(),
        many=True,
        required=False,
        write_only=True,
        help_text="The library countermeasures that satisfy it",
    )
    framework_is_set = serializers.SerializerMethodField()

    class Meta:
        model = StandardRequirement
        fields = [
            "id",
            "section_code",
            "name",
            "description",
            "portfolio_item",
            "countermeasures",
            "framework_is_set",
        ]
        extra_kwargs = {
            "section_code": {"required": True, "allow_blank": False},
            "name": {"required": True, "allow_blank": False},
        }

    def get_framework_is_set(self, _requirement) -> bool:
        return by_hand_framework_is_set()

    def validate_section_code(self, section_code):
        same = StandardRequirement.objects.filter(
            framework__source_pack__source=LibraryPack.Source.BY_HAND,
            section_code=section_code,
        )
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise ValidationError("Another requirement here has this code.")
        return section_code

    @transaction.atomic
    def create(self, validated_data):
        item = validated_data.pop("portfolio_item", None)
        countermeasures = validated_data.pop("countermeasures", [])
        user = self.context["request"].user
        framework: StandardFramework = by_hand_framework(user)
        requirement = StandardRequirement.objects.create(
            organization=Organization.objects.get(),
            framework=framework,
            source=StandardRequirement.Source.FRAMEWORK,
            **validated_data,
        )
        self._link(requirement, countermeasures)
        if item is not None and not by_hand_framework_is_set():
            set_framework(item, framework, user)
        return requirement

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop("portfolio_item", None)
        countermeasures = validated_data.pop("countermeasures", None)
        requirement = super().update(instance, validated_data)
        if countermeasures is not None:
            self._link(requirement, countermeasures)
        return requirement

    def _link(self, requirement, countermeasures):
        pack = requirement.framework.source_pack
        own = CountermeasureLibraryStandard.objects.filter(
            source_pack=pack, requirement=requirement
        )
        own.exclude(countermeasure_library__in=countermeasures).delete()
        for countermeasure in countermeasures:
            CountermeasureLibraryStandard.objects.get_or_create(
                source_pack=pack,
                requirement=requirement,
                countermeasure_library=countermeasure,
            )

    def to_representation(self, instance):
        shown = super().to_representation(instance)
        shown["countermeasures"] = list(
            instance.countermeasure_mappings.filter(
                source_pack__source=LibraryPack.Source.BY_HAND
            ).values_list("countermeasure_library_id", flat=True)
        )
        return shown


class PackUploadSerializer(serializers.Serializer):
    """The file of an uploaded pack. Without ``confirm`` it only shows what is
    in it."""

    file = serializers.FileField()
    confirm = serializers.BooleanField(default=False)
    accept_warnings = serializers.BooleanField(default=False)
    also_import = serializers.ListField(
        child=serializers.SlugField(max_length=100),
        required=False,
        default=list,
        help_text="Taxonomy and requirement packs from the catalog it links to",
    )
