from django.contrib import admin

from .models import (
    Blueprint,
    OutOfScopeItem,
    ThreatModel,
    ThreatModelChange,
    ThreatModelReferenceImage,
    ThreatModelRelationship,
    ThreatModelVersion,
)


@admin.register(ThreatModel)
class ThreatModelAdmin(admin.ModelAdmin):
    list_display = ["name", "portfolio_item", "is_main", "created_by", "updated_at"]
    search_fields = ["name", "description"]
    readonly_fields = ["created_at", "updated_at"]


@admin.register(ThreatModelRelationship)
class ThreatModelRelationshipAdmin(admin.ModelAdmin):
    list_display = ["source_threat_model", "relation_type", "target_threat_model"]
    list_filter = ["relation_type"]


@admin.register(ThreatModelReferenceImage)
class ThreatModelReferenceImageAdmin(admin.ModelAdmin):
    list_display = [
        "filename",
        "threat_model",
        "uploaded_by",
        "display_order",
        "created_at",
    ]
    list_filter = ["threat_model", "uploaded_by"]
    search_fields = ["filename", "description"]
    readonly_fields = ["created_at", "uploaded_by"]


@admin.register(ThreatModelVersion)
class ThreatModelVersionAdmin(admin.ModelAdmin):
    list_display = ["threat_model", "number", "state", "signed_by", "signed_at"]
    list_filter = ["state"]


@admin.register(ThreatModelChange)
class ThreatModelChangeAdmin(admin.ModelAdmin):
    list_display = ["threat_model", "kind", "summary", "actor", "client", "created_at"]
    list_filter = ["kind"]


@admin.register(Blueprint)
class BlueprintAdmin(admin.ModelAdmin):
    list_display = ["name", "threat_model", "display_order", "updated_at"]
    list_filter = ["threat_model"]
    search_fields = ["name", "description"]


@admin.register(OutOfScopeItem)
class OutOfScopeItemAdmin(admin.ModelAdmin):
    list_display = ["name", "blueprint", "created_at"]
    list_filter = ["blueprint"]
    search_fields = ["name", "reason"]
