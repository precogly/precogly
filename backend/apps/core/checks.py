"""Startup checks that hold conventions the type system cannot.

Registered from `CoreConfig.ready`.
"""

from urllib.parse import urlsplit

from django.conf import settings
from django.core.checks import Error, register


@register()
def pack_catalog_url_is_http(app_configs, **kwargs):
    """Refuse to start if PACK_CATALOG_URL is set but is not http:// or https://.

    Without this, a file:// or ftp:// address would turn the pack catalog off
    quietly, and the Libraries page would look the same as a catalog turned off
    on purpose. An empty address is the way to turn it off.
    """
    catalog_url = (settings.PACK_CATALOG_URL or "").strip()
    if catalog_url and urlsplit(catalog_url).scheme.lower() not in ("http", "https"):
        return [
            Error(
                "PACK_CATALOG_URL must start with http:// or https://, "
                f"got {catalog_url!r}.",
                hint="Set it to a catalog.json address, or to empty to turn the "
                "pack catalog off.",
                id="precogly.E002",
            )
        ]
    return []
