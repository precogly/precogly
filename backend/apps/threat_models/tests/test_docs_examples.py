"""The example in the authoring guide is valid and imports cleanly.

Skips when ``docs/`` is not on disk.
"""

import json
import re
from pathlib import Path

import pytest

from apps.controls.tests.test_control_rules import Setup
from apps.threat_models.tmbom import import_document
from apps.threat_models.tmbom.testing import assert_valid_tmbom

pytestmark = pytest.mark.django_db

REPO_ROOT = Path(__file__).resolve().parents[4]
GUIDE = REPO_ROOT / "docs" / "guides" / "ai-threat-model-generation.md"


@pytest.mark.skipif(not GUIDE.exists(), reason="docs/ is not on disk")
def test_the_guide_has_one_example_that_imports_without_warnings():
    documents = []
    for block in re.findall(r"```json\n(.*?)\n```", GUIDE.read_text(), re.DOTALL):
        try:
            parsed = json.loads(block)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict) and parsed.get("specFormat") == "CycloneDX":
            documents.append(parsed)
    (document,) = documents
    assert_valid_tmbom(document, context="the example of the guide")

    setup = Setup()
    model, summary = import_document(document, setup.api, setup.reviewer)

    assert summary.get("warnings", []) == []
    assert model.threats.exists()
