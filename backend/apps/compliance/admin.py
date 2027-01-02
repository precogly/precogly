from django.contrib import admin

from .models import (
    CountermeasureLibraryStandard,
    ItemFramework,
    StandardFramework,
    StandardRequirement,
    StandardRequirementMapping,
)


@admin.register(StandardFramework)
class StandardFrameworkAdmin(admin.ModelAdmin):
    list_display = ["name", "version", "kind", "issuer", "source_pack"]
    list_filter = ["kind"]
    search_fields = ["name", "issuer"]


@admin.register(StandardRequirement)
class StandardRequirementAdmin(admin.ModelAdmin):
    list_display = ["display_code", "name", "source", "framework", "portfolio_item"]
    list_filter = ["source", "framework"]
    search_fields = ["section_code", "name", "description"]
    raw_id_fields = ["source_threat", "source_test", "threats"]


@admin.register(ItemFramework)
class ItemFrameworkAdmin(admin.ModelAdmin):
    list_display = ["portfolio_item", "framework", "includes_all", "set_by"]
    raw_id_fields = ["requirements"]


@admin.register(CountermeasureLibraryStandard)
class CountermeasureLibraryStandardAdmin(admin.ModelAdmin):
    list_display = ["countermeasure_library", "requirement"]
    list_filter = ["requirement__framework"]


@admin.register(StandardRequirementMapping)
class StandardRequirementMappingAdmin(admin.ModelAdmin):
    list_display = ["from_requirement", "to_requirement", "source_pack"]
    list_filter = ["from_requirement__framework", "to_requirement__framework"]
