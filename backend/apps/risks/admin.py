from django.contrib import admin

from .models import (
    Risk,
    RiskAssessment,
    RiskResponse,
)


@admin.register(Risk)
class RiskAdmin(admin.ModelAdmin):
    list_display = ["name", "portfolio_item", "status", "methodology", "owner"]
    list_filter = ["status", "methodology"]
    search_fields = ["name", "statement"]


@admin.register(RiskResponse)
class RiskResponseAdmin(admin.ModelAdmin):
    list_display = ["risk", "strategy", "status", "priority", "owner", "target_date"]
    list_filter = ["strategy", "status", "priority"]


@admin.register(RiskAssessment)
class RiskAssessmentAdmin(admin.ModelAdmin):
    list_display = ["name", "portfolio_item", "status", "conclusion", "performed_at"]
    list_filter = ["status", "conclusion"]
