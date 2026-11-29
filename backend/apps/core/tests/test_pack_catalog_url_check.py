"""The startup check that refuses a PACK_CATALOG_URL that is not http(s)."""

from django.test import SimpleTestCase, override_settings

from apps.core.checks import pack_catalog_url_is_http


def _ids(errors):
    return [error.id for error in errors]


class PackCatalogUrlCheckTests(SimpleTestCase):
    def test_an_http_or_https_address_passes(self):
        for address in (
            "https://github.com/precogly/library-packs/releases/latest/download/catalog.json",
            "http://packs.example.internal/catalog.json",
            "  HTTPS://packs.example.test/catalog.json  ",
        ):
            with self.subTest(address), override_settings(PACK_CATALOG_URL=address):
                self.assertEqual(pack_catalog_url_is_http(app_configs=None), [])

    def test_an_empty_address_passes_since_it_turns_the_catalog_off(self):
        for address in ("", "   ", None):
            with self.subTest(address), override_settings(PACK_CATALOG_URL=address):
                self.assertEqual(pack_catalog_url_is_http(app_configs=None), [])

    def test_any_other_scheme_is_an_error(self):
        for address in (
            "file:///etc/passwd",
            "ftp://host/catalog.json",
            "packs.example.test/catalog.json",
        ):
            with self.subTest(address), override_settings(PACK_CATALOG_URL=address):
                errors = pack_catalog_url_is_http(app_configs=None)
                self.assertEqual(_ids(errors), ["precogly.E002"])
                self.assertIn(address, errors[0].msg)
