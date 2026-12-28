"""Links to a requirement set or taxonomy that is not imported yet.

Nobody has to import what a pack links to. Every link is kept as waiting
(PendingMapping) and turns on when its target is imported, without importing the
pack again. A later version of the target keeps the links.
"""

import tempfile
from pathlib import Path

from django.test import TestCase, override_settings

from apps.compliance.models import CountermeasureLibraryStandard
from apps.organizations.testing import make_organization
from apps.packs.fake_catalog import write_pack_folder
from apps.packs.importing import (
    ImportResult,
    import_pack_from_path,
    waiting_framework_mappings,
)
from apps.packs.models import LibraryPack, PendingMapping
from apps.packs.services import validate_pack
from apps.threats.models import ThreatLibraryTaxonomyEntry


def write_standards_pack(root: Path, version: str = "1.0.0") -> Path:
    pack_dir = root / f"std-{version}" / "std"
    pack_dir.mkdir(parents=True)
    (pack_dir / "pack.yaml").write_text(
        "pack:\n"
        "  schema_version: 1\n"
        "  slug: std\n"
        "  name: Standard\n"
        f"  version: {version}\n"
        "  pack_type: requirements\n"
        "frameworks:\n"
        "- slug: std-1\n"
        "  name: Standard One\n"
        "  version: '1'\n"
        "  issuer: Test\n"
        "  requirements:\n"
        "  - section_code: R1\n"
        "    description: First requirement\n"
        "  - section_code: R2\n"
        "    description: Second requirement\n"
    )
    return pack_dir


def write_mapping_pack(root: Path, requirement_codes: list[str]) -> Path:
    return write_pack_folder(
        root / "lib",
        {
            "slug": "lib",
            "name": "Library",
            "version": "1.0.0",
            "pack_type": "components",
            "links_to": ["std", "cwe-pack"],
        },
        {
            "threats.yaml": {"threats": [{"id": "t1", "name": "Threat one"}]},
            "joins/threats-cwe.yaml": {
                "taxonomy": "cwe",
                "mappings": [{"threat": "t1", "entries": ["CWE-79"]}],
            },
            "countermeasures.yaml": {
                "countermeasures": [
                    {
                        "id": "c1",
                        "name": "Control one",
                        "description": "x",
                        "control_functions": ["preventive"],
                    }
                ]
            },
            "joins/countermeasures-std.yaml": {
                "framework": "std-1",
                "mappings": [
                    {
                        "countermeasure": "c1",
                        "requirements": requirement_codes,
                    }
                ],
            },
        },
    )


def write_taxonomy_pack(root: Path) -> Path:
    return write_pack_folder(
        root / "cwe-pack",
        {
            "slug": "cwe-pack",
            "name": "CWE",
            "version": "1.0.0",
            "pack_type": "taxonomy",
        },
        {
            "taxonomy.yaml": {
                "taxonomies": [
                    {
                        "slug": "cwe",
                        "name": "CWE",
                        "entries": [{"external_id": "CWE-79", "title": "XSS"}],
                    }
                ]
            }
        },
    )


class WaitingFrameworkMappingTests(TestCase):
    def setUp(self):
        make_organization()
        libraries_dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(override_settings(LIBRARIES_PATH=str(libraries_dir)))
        self.root = libraries_dir / "packs"
        # On disk, so the validator knows them, but not imported.
        self.standards_pack = write_standards_pack(self.root)
        self.taxonomy_pack = write_taxonomy_pack(self.root)

    def import_ok(self, pack_dir: Path, **options) -> ImportResult:
        result = import_pack_from_path(pack_dir, **options)
        self.assertIsInstance(
            result, ImportResult, getattr(result, "to_dict", lambda: result)()
        )
        self.assertTrue(result.success, result.message)
        return result

    def mapped_codes(self) -> set[str]:
        return set(
            CountermeasureLibraryStandard.objects.filter(
                countermeasure_library__slug="c1"
            ).values_list("requirement__section_code", flat=True)
        )

    def tagged(self) -> set[str]:
        return set(
            ThreatLibraryTaxonomyEntry.objects.values_list(
                "taxonomy_entry__external_id", flat=True
            )
        )

    def test_links_wait_without_a_warning_and_then_turn_on(self):
        mapping_pack = write_mapping_pack(self.root, ["R1", "R2"])
        validation = validate_pack(mapping_pack)
        self.assertEqual((validation.errors, validation.warnings), ([], []))

        self.import_ok(mapping_pack)
        library_pack = LibraryPack.objects.get(slug="lib")
        self.assertEqual(
            waiting_framework_mappings(library_pack),
            [{"framework_slug": "std-1", "mapping_count": 1}],
        )
        self.assertEqual((self.mapped_codes(), self.tagged()), (set(), set()))

        # Importing the same version again keeps what waits.
        self.import_ok(mapping_pack)
        self.assertTrue(
            PendingMapping.objects.filter(
                pack__slug="lib", target_slugs=["std-1"]
            ).exists()
        )

        self.import_ok(self.standards_pack)
        self.assertEqual(self.mapped_codes(), {"R1", "R2"})
        self.assertEqual(waiting_framework_mappings(library_pack), [])
        self.assertEqual(self.tagged(), set())

        self.import_ok(self.taxonomy_pack)
        self.assertEqual(self.tagged(), {"CWE-79"})
        self.assertFalse(PendingMapping.objects.exists())

    def test_a_later_standards_version_keeps_the_mappings(self):
        self.import_ok(self.standards_pack)
        self.import_ok(write_mapping_pack(self.root, ["R1", "R2"]))
        mappings_before = CountermeasureLibraryStandard.objects.count()
        self.assertEqual(self.mapped_codes(), {"R1", "R2"})

        self.import_ok(write_standards_pack(self.root, "1.1.0"))

        self.assertGreaterEqual(
            CountermeasureLibraryStandard.objects.count(), mappings_before
        )
        self.assertEqual(self.mapped_codes(), {"R1", "R2"})

    def test_a_waiting_mapping_with_a_code_the_framework_lacks(self):
        """Records today's behaviour; see the issue draft on silent drops."""
        self.import_ok(write_mapping_pack(self.root, ["R1", "R9"]))

        with self.assertNoLogs("apps.packs.services", level="WARNING"):
            result = self.import_ok(self.standards_pack)

        # R1 turns on. R9 is dropped: no log line at warning level, and nothing
        # in the import's own warnings.
        self.assertEqual(self.mapped_codes(), {"R1"})
        self.assertFalse(any("R9" in warning for warning in result.warnings))
