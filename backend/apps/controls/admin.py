from django.contrib import admin

from .models import (
    ChangeRequest,
    Control,
    ControlRequirement,
    EvidenceRecord,
    InheritanceOptOut,
    VerificationPlan,
)


@admin.register(Control)
class ControlAdmin(admin.ModelAdmin):
    list_display = ["display_number", "name", "portfolio_item", "status", "category"]
    list_filter = ["status", "category"]
    search_fields = ["name", "number"]


@admin.register(ControlRequirement)
class ControlRequirementAdmin(admin.ModelAdmin):
    list_display = ["control", "requirement", "portfolio_item", "from_threat"]


@admin.register(EvidenceRecord)
class EvidenceRecordAdmin(admin.ModelAdmin):
    list_display = ["__str__", "portfolio_item", "plan", "state", "added_by"]
    list_filter = ["state"]


@admin.register(VerificationPlan)
class VerificationPlanAdmin(admin.ModelAdmin):
    list_display = ["name", "portfolio_item", "type", "owner", "closed_at"]
    list_filter = ["type"]


@admin.register(InheritanceOptOut)
class InheritanceOptOutAdmin(admin.ModelAdmin):
    list_display = ["portfolio_item", "control", "requirement", "state", "ended_at"]
    list_filter = ["state"]


@admin.register(ChangeRequest)
class ChangeRequestAdmin(admin.ModelAdmin):
    list_display = ["change", "control", "requirement", "state"]
    list_filter = ["change", "state"]
