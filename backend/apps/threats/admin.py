from django.contrib import admin

from .models import (
    ComponentLibraryThreat,
    CountermeasureLibrary,
    ExternalTaxonomy,
    InstanceThreat,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatLibraryTaxonomyEntry,
    ThreatModelVulnerability,
    ThreatPersona,
    ThreatSource,
)


@admin.register(ThreatLibrary)
class ThreatLibraryAdmin(admin.ModelAdmin):
    list_display = ["name", "source_pack"]
    list_filter = ["source_pack"]
    search_fields = ["name", "description"]


@admin.register(CountermeasureLibrary)
class CountermeasureLibraryAdmin(admin.ModelAdmin):
    list_display = ["name", "category", "cost", "source_pack"]
    list_filter = ["category", "cost"]
    search_fields = ["name", "description"]


@admin.register(ComponentLibraryThreat)
class ComponentLibraryThreatAdmin(admin.ModelAdmin):
    list_display = [
        "component_library",
        "threat_library",
        "default_level",
        "applies_to",
    ]
    list_filter = ["applies_to", "default_level"]


@admin.register(InstanceThreat)
class InstanceThreatAdmin(admin.ModelAdmin):
    list_display = [
        "display_number",
        "threat_model",
        "name",
        "triage_status",
        "shown_severity",
        "whole_system",
    ]
    list_filter = ["triage_status", "whole_system"]
    search_fields = ["name", "number"]


@admin.register(ThreatModelVulnerability)
class ThreatModelVulnerabilityAdmin(admin.ModelAdmin):
    list_display = ["vulnerability_id", "threat_model", "severity"]
    list_filter = ["severity"]
    search_fields = ["vulnerability_id"]


@admin.register(ExternalTaxonomy)
class ExternalTaxonomyAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "version"]
    search_fields = ["name", "slug"]


@admin.register(TaxonomyEntry)
class TaxonomyEntryAdmin(admin.ModelAdmin):
    list_display = ["taxonomy", "external_id", "title"]
    list_filter = ["taxonomy"]
    search_fields = ["external_id", "title"]


@admin.register(ThreatLibraryTaxonomyEntry)
class ThreatLibraryTaxonomyEntryAdmin(admin.ModelAdmin):
    list_display = ["threat_library", "taxonomy_entry"]
    list_filter = ["taxonomy_entry__taxonomy"]


@admin.register(ThreatPersona)
class ThreatPersonaAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "symbolic_name",
        "threat_model",
        "is_person",
        "malicious_intent",
    ]
    list_filter = ["is_person", "malicious_intent"]
    search_fields = ["name", "symbolic_name"]


@admin.register(ThreatSource)
class ThreatSourceAdmin(admin.ModelAdmin):
    list_display = ["name", "slug"]
    search_fields = ["name", "slug"]
