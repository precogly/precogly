"""A file the guest editor saved imports with no warnings.

``fixtures/tmbom/guest-editor-export.cdx.json`` is a copy of the frontend's
fixture. Regenerate that one with ``GUEST_WRITE_FIXTURES=1 npx vitest run
src/features/guest-editor/__tests__/fixtures.test.ts`` when the adapter changes.
"""

import json
from pathlib import Path

import pytest

from apps.controls.tests.test_control_rules import Setup
from apps.threat_models.tmbom import export_threat_model, import_document
from apps.threat_models.tmbom.testing import assert_valid_tmbom

pytestmark = pytest.mark.django_db

FIXTURE = Path(__file__).parent / "fixtures" / "tmbom" / "guest-editor-export.cdx.json"


def test_it_imports_with_no_warnings_and_exports_again():
    setup = Setup()
    document = json.loads(FIXTURE.read_text())
    assert_valid_tmbom(document, context="guest editor export")

    model, summary = import_document(document, setup.api, setup.reviewer)

    other = [
        warning
        for warning in summary.get("warnings", [])
        if "is not in the library here" not in warning
    ]
    assert other == []
    threats = model.threats.order_by("number")
    assert [threat.number for threat in threats] == list(range(1, len(threats) + 1))
    assert threats
    assert_valid_tmbom(export_threat_model(model), context="re-export")
