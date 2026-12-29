from django.contrib import admin

from .models import RECORD_FIELDS, ExternalReference


@admin.register(ExternalReference)
class ExternalReferenceAdmin(admin.ModelAdmin):
    list_display = ["relation", "source", "external_id", "url", "record_field"]
    list_filter = ["relation", "source"]
    search_fields = ["external_id", "url"]
    raw_id_fields = RECORD_FIELDS
