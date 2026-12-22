"""Component icons: a pack's icon path cannot read files outside the pack.

These go through _load_components and check what is stored, so they catch
any future change that reads icons some other way.
"""

import tempfile
from pathlib import Path

from django.test import TestCase

from apps.packs.models import LibraryPack
from apps.packs.services import _load_components
from apps.systems.models import ComponentLibrary


class PackIconPathSafetyTests(TestCase):
    def setUp(self):
        self.library_pack = LibraryPack.objects.create(
            slug="icon-test",
            name="Icon Test",
            pack_type=LibraryPack.PackType.FULL,
            version="1.0.0",
            author="Precogly",
        )
        temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(temporary_directory.cleanup)
        root_dir = Path(temporary_directory.name)

        self.secret_file = root_dir / "secret.svg"
        self.secret_file.write_text("SECRET", encoding="utf-8")

        self.pack_dir = root_dir / "pack"
        (self.pack_dir / "icons").mkdir(parents=True)
        (self.pack_dir / "icons" / "good.svg").write_text(
            "<svg>good</svg>", encoding="utf-8"
        )

    def load_component_with_icon(self, icon_path: str) -> tuple[str, list[str]]:
        components_file = self.pack_dir / "components.yaml"
        components_file.write_text(
            f"components:\n  - id: web-server\n    icon: '{icon_path}'\n",
            encoding="utf-8",
        )
        import_warnings: list[str] = []
        _load_components(self.library_pack, components_file, import_warnings)
        stored_component = ComponentLibrary.objects.get(
            qualified_slug="icon-test/web-server"
        )
        return stored_component.icon_svg, import_warnings

    def test_a_relative_path_out_of_the_pack_is_refused(self):
        icon_svg, import_warnings = self.load_component_with_icon("../secret.svg")

        self.assertEqual(icon_svg, "")
        self.assertEqual(len(import_warnings), 1)
        self.assertIn("outside the pack folder", import_warnings[0])

    def test_an_absolute_path_is_refused(self):
        icon_svg, import_warnings = self.load_component_with_icon(str(self.secret_file))

        self.assertEqual(icon_svg, "")
        self.assertEqual(len(import_warnings), 1)
        self.assertIn("outside the pack folder", import_warnings[0])

    def test_an_icon_inside_the_pack_is_stored(self):
        icon_svg, import_warnings = self.load_component_with_icon("icons/good.svg")

        self.assertEqual(icon_svg, "<svg>good</svg>")
        self.assertEqual(import_warnings, [])
