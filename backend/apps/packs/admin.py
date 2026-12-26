from django.contrib import admin

from .models import (
    ItemPack,
    LibraryPack,
    PendingMapping,
)


@admin.register(LibraryPack)
class LibraryPackAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "version", "source", "pack_type"]
    list_filter = ["source", "pack_type"]
    search_fields = ["name", "slug", "description", "author"]


@admin.register(ItemPack)
class ItemPackAdmin(admin.ModelAdmin):
    list_display = ["portfolio_item", "library_pack", "set_by"]


@admin.register(PendingMapping)
class PendingMappingAdmin(admin.ModelAdmin):
    list_display = ["pack", "kind", "target_slugs", "file_name"]
    list_filter = ["kind"]
