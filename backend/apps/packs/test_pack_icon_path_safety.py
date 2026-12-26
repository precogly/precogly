"""Component icons: a pack's icon path cannot read files outside the pack."""

import os
import tempfile
from pathlib import Path

from django.test import SimpleTestCase

from apps.packs.importing import MAX_ICON_BYTES, read_pack_icon


class PackIconPathSafetyTests(SimpleTestCase):
    def setUp(self):
        root_dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.secret_file = root_dir / "secret.svg"
        self.secret_file.write_text("SECRET")
        self.pack_dir = root_dir / "pack"
        (self.pack_dir / "icons").mkdir(parents=True)
        (self.pack_dir / "icons" / "good.svg").write_text("<svg>good</svg>")
        (self.pack_dir / "icons" / "big.svg").write_text("x" * (MAX_ICON_BYTES + 1))
        (self.pack_dir / "icons" / "secret.txt").write_text("SECRET")
        os.symlink(self.secret_file, self.pack_dir / "icons" / "link.svg")

    def read(self, icon_path):
        warnings = []
        icon = read_pack_icon(self.pack_dir, icon_path, "web-server", warnings.append)
        return icon, warnings

    def test_an_icon_that_leaves_the_pack_or_is_no_small_svg_is_refused(self):
        for icon_path in (
            "../secret.svg",
            str(self.secret_file),
            "icons/link.svg",
            "icons/secret.txt",
            "icons/big.svg",
        ):
            with self.subTest(icon_path=icon_path):
                icon, warnings = self.read(icon_path)
                self.assertEqual(icon, "")
                self.assertEqual(len(warnings), 1)

    def test_an_icon_inside_the_pack_is_read(self):
        self.assertEqual(self.read("icons/good.svg"), ("<svg>good</svg>", []))
