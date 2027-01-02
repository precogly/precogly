"""The pinned CycloneDX 2.0 bundled schema.

``cyclonedx-2.0-bundled.schema.json`` is a byte-for-byte copy of
``schema/2.0/cyclonedx-2.0-bundled.schema.json`` from the ``2.0-dev`` branch of
https://github.com/CycloneDX/specification at ``PINNED_COMMIT``. Re-pin by
replacing the file and updating the two constants; the spec value tests in
``tmbom`` then show exactly what changed.
"""

import json
from functools import cache
from pathlib import Path

# The last commit on 2.0-dev that changed the bundled schema when it was copied.
# Compared with the branch once more just before each release.
PINNED_COMMIT = "480d561acd3ef8848f8f2b90a3a25be56c45a450"
PINNED_COMMIT_DATE = "2026-12-23"
SCHEMA_ID = "https://cyclonedx.org/schema/2.0/cyclonedx-2.0-bundled.schema.json"

SCHEMA_PATH = Path(__file__).resolve().parent / "cyclonedx-2.0-bundled.schema.json"


@cache
def load_schema() -> dict:
    """Return the parsed bundled schema. Parsed once; the file is about 1 MB."""
    with SCHEMA_PATH.open(encoding="utf-8") as schema_file:
        return json.load(schema_file)
