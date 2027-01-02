"""The packs API: responses that the Libraries page relies on."""

import tempfile
from pathlib import Path
from unittest import mock

import requests
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.organizations.testing import add_member, make_organization
from apps.packs.fake_catalog import CATALOG_URL, FakeCatalog, write_pack_folder
from apps.packs.models import LibraryPack

User = get_user_model()


class PreviewOfAnImportedPackTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        organization = make_organization("Org")
        cls.user = User.objects.create_user(email="u@org.test")
        add_member(organization, cls.user, "engineer")
        cls.pack = LibraryPack.objects.create(
            slug="aws",
            name="AWS",
            pack_type=LibraryPack.PackType.COMPONENTS,
            version="4.0.0",
            author="Precogly",
        )

    def test_a_preview_reads_the_rows_and_needs_no_files(self):
        self.client.force_authenticate(user=self.user)
        with tempfile.TemporaryDirectory() as empty_libraries:
            (Path(empty_libraries) / "packs").mkdir()
            with override_settings(LIBRARIES_PATH=empty_libraries):
                response = self.client.get(f"/api/packs/{self.pack.id}/preview/")

        self.assertEqual(response.status_code, 200, response.content)


class CatalogPackViewsTests(APITestCase):
    """Preview and validate download a catalog pack once each."""

    @classmethod
    def setUpTestData(cls):
        organization = make_organization("Org")
        cls.user = User.objects.create_user(email="lead@org.test")
        add_member(organization, cls.user)

    def setUp(self):
        self.enterContext(override_settings(PACK_CATALOG_URL=CATALOG_URL))
        cache.clear()
        work_dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        write_pack_folder(
            work_dir / "libraries" / "packs" / "demo-taxonomies" / "stride-taxonomy",
            {"slug": "stride-taxonomy", "name": "STRIDE", "pack_type": "taxonomy"},
            {
                "taxonomy.yaml": {
                    "taxonomies": [{"slug": "stride", "name": "STRIDE", "entries": []}]
                }
            },
        )
        self.enterContext(override_settings(LIBRARIES_PATH=str(work_dir / "libraries")))
        self.catalog = FakeCatalog(work_dir / "catalog-source")
        self.catalog.add_pack("taxonomies", {"slug": "cwe", "pack_type": "taxonomy"})
        self.catalog.add_pack("component-libraries", {"slug": "base"})
        self.catalog.add_pack(
            "component-libraries",
            {
                "slug": "azure",
                "name": "Azure",
                "pack_type": "components",
                "depends_on": ["component-libraries/base"],
                "links_to": ["taxonomies/stride-taxonomy", "taxonomies/cwe"],
            },
            {
                "components.yaml": {
                    "components": [
                        {
                            "id": "vm",
                            "name": "Virtual Machine",
                            "category": "process",
                            "type": "Compute",
                        }
                    ]
                },
            },
        )
        self.enterContext(
            mock.patch(
                "apps.packs.catalog.requests.get", side_effect=self.catalog.fake_get
            )
        )
        self.temporary_root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(
            mock.patch.object(tempfile, "tempdir", str(self.temporary_root))
        )
        self.client.force_authenticate(user=self.user)

    def assert_one_download_and_nothing_left(self):
        self.assertEqual(
            self.catalog.downloads, ["component-libraries__azure-1.0.0.tar.gz"]
        )
        self.assertEqual(list(self.temporary_root.iterdir()), [])

    def test_preview_of_a_catalog_pack(self):
        response = self.client.get(
            "/api/packs/preview_from_source/", {"path": "component-libraries/azure"}
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["pack"]["name"], "Azure")
        self.assertEqual(
            [component["name"] for component in response.json()["components"]],
            ["Virtual Machine"],
        )
        self.assert_one_download_and_nothing_left()

    def test_the_list_says_what_a_pack_links_to_without_a_download(self):
        response = self.client.get("/api/packs/available_from_source/")

        self.assertEqual(response.status_code, 200, response.content)
        (azure,) = [
            pack for pack in response.json()["packs"] if pack["slug"] == "azure"
        ]
        self.assertEqual(
            [
                (link["slug"], link["packType"], link["isImported"])
                for link in azure["linksTo"]
            ],
            [("stride-taxonomy", "taxonomy", False), ("cwe", "taxonomy", False)],
        )
        self.assertEqual([needed["slug"] for needed in azure["dependsOn"]], ["base"])
        self.assertEqual(self.catalog.downloads, [])

    def test_validate_lists_the_dependencies_not_imported_yet(self):
        response = self.client.post(
            "/api/packs/validate/", {"slug": "azure"}, format="json"
        )

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        # What it only links to isn't needed, so it isn't waited for.
        self.assertEqual(body["pendingDependencies"], ["base"])
        self.assertEqual(body["errors"], [])
        self.assert_one_download_and_nothing_left()

    def test_a_download_failure_is_a_502_with_the_message(self):
        self.catalog.fail_download_of("azure")

        responses = [
            self.client.get(
                "/api/packs/preview_from_source/", {"path": "component-libraries/azure"}
            ),
            self.client.post("/api/packs/validate/", {"slug": "azure"}, format="json"),
        ]

        for response in responses:
            self.assertEqual(response.status_code, 502)
            self.assertEqual(
                response.json(),
                {
                    "error": "Pack 'azure' could not be downloaded from the pack library."
                },
            )
        self.assertEqual(list(self.temporary_root.iterdir()), [])

    def test_an_unknown_or_escaping_path_is_a_404(self):
        for unknown_path in (
            "component-libraries/nothing",
            "../../etc",
            "demo-taxonomies/../../..",
        ):
            with self.subTest(unknown_path):
                response = self.client.get(
                    "/api/packs/preview_from_source/", {"path": unknown_path}
                )
                self.assertEqual(response.status_code, 404)
        self.assertEqual(self.catalog.downloads, [])


class PackListCatalogFlagsTests(APITestCase):
    """available_from_source says whether the catalog is on, reachable and which release."""

    @classmethod
    def setUpTestData(cls):
        organization = make_organization("Org")
        cls.user = User.objects.create_user(email="reader@org.test")
        add_member(organization, cls.user, "engineer")

    def setUp(self):
        cache.clear()
        work_dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        write_pack_folder(
            work_dir / "libraries" / "packs" / "demo-component-libraries" / "demo-aws",
            {"slug": "demo-aws", "name": "Demo: AWS", "pack_type": "components"},
        )
        self.enterContext(override_settings(LIBRARIES_PATH=str(work_dir / "libraries")))
        self.catalog = FakeCatalog(work_dir / "catalog-source")
        self.catalog.add_pack(
            "component-libraries", {"slug": "azure", "pack_type": "components"}
        )
        self.mock_get = self.enterContext(mock.patch("apps.packs.catalog.requests.get"))
        self.client.force_authenticate(user=self.user)

    def list_packs(self) -> dict:
        response = self.client.get("/api/packs/available_from_source/")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_catalog_off(self):
        self.enterContext(override_settings(PACK_CATALOG_URL=""))
        body = self.list_packs()
        self.assertEqual(
            (body["catalogEnabled"], body["catalogAvailable"], body["catalogRelease"]),
            (False, False, ""),
        )
        self.assertEqual([pack["slug"] for pack in body["packs"]], ["demo-aws"])
        self.mock_get.assert_not_called()

    def test_catalog_unreachable(self):
        self.enterContext(override_settings(PACK_CATALOG_URL=CATALOG_URL))
        self.mock_get.side_effect = requests.ConnectionError("refused")
        body = self.list_packs()
        self.assertEqual(
            (body["catalogEnabled"], body["catalogAvailable"], body["catalogRelease"]),
            (True, False, ""),
        )
        self.assertEqual([pack["slug"] for pack in body["packs"]], ["demo-aws"])

    def test_catalog_fine(self):
        self.enterContext(override_settings(PACK_CATALOG_URL=CATALOG_URL))
        self.mock_get.side_effect = self.catalog.fake_get
        body = self.list_packs()
        self.assertEqual(
            (body["catalogEnabled"], body["catalogAvailable"], body["catalogRelease"]),
            (True, True, "v-test"),
        )
        self.assertEqual(
            {pack["slug"]: pack["source"] for pack in body["packs"]},
            {"demo-aws": "bundled", "azure": "catalog"},
        )
        self.assertEqual(body["total"], 2)
        self.assertEqual(self.catalog.downloads, [], "listing downloads no pack")
