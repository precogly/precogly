"""Files from every release still import, and say which Precogly wrote them.

``fixtures/releases/`` holds one threat model file per release, from 0.6.0 on,
with one of everything. To add the file of a new release, run this in the backend
container after the version was raised:

    WRITE_RELEASE_FILE=1 python -m pytest apps/threat_models/tests/test_release_files.py

Never change the file of an older release: people have files like it.
"""

import copy
import json
import os
from pathlib import Path

import pytest

from apps.controls.tests.test_control_rules import Setup
from apps.threat_models.tmbom import (
    TmBomImportError,
    export_threat_model,
    import_document,
)
from apps.threat_models.tmbom.producer import made_by_another_version
from config import version

from .tmbom_example import Example

pytestmark = pytest.mark.django_db

FOLDER = Path(__file__).parent / "fixtures" / "releases"
COMMIT = "ae329098ba7c2829aeec0b30fd15b933c5692f75"


@pytest.mark.skipif(not os.environ.get("WRITE_RELEASE_FILE"), reason="writes a file")
def test_write_the_file_of_this_release():
    FOLDER.mkdir(exist_ok=True)
    document = export_threat_model(Example().full_model())
    path = FOLDER / f"{version.release()}.cdx.json"
    path.write_text(json.dumps(document, indent=2) + "\n")


@pytest.mark.parametrize(
    "path", sorted(FOLDER.glob("*.cdx.json")), ids=lambda path: path.name
)
def test_the_file_of_a_release_still_imports(path):
    setup = Setup()
    document = json.loads(path.read_text())
    model, summary = import_document(document, setup.api, setup.reviewer)
    assert model.threats.count() == len(document["threats"]["threats"])
    assert model.blueprints.count() == len(document["blueprints"])
    # The schema and the references still hold, so nothing was read wrongly.
    unread = [
        warning
        for warning in summary.get("warnings", [])
        if warning.startswith(("Schema", "References", "Something in it"))
    ]
    assert unread == []


def test_there_is_a_file():
    assert list(FOLDER.glob("*.cdx.json"))


def _made_by(number, commit=""):
    tool = {"type": "application", "name": "Precogly", "version": number}
    if commit:
        tool["externalReferences"] = [
            {"type": "vcs", "url": f"{version.REPOSITORY}/commit/{commit}"}
        ]
    return {"tools": {"components": [tool]}}


def test_an_export_names_the_commit_when_it_is_known(monkeypatch):
    model = Example().full_model()
    tools = export_threat_model(model)["metadata"]["tools"]["components"]
    assert "externalReferences" not in tools[0]
    monkeypatch.setattr(version, "commit", lambda: COMMIT)
    document = export_threat_model(model)
    [tool] = document["metadata"]["tools"]["components"]
    assert tool["version"] == version.release()
    assert tool["externalReferences"][0]["url"].endswith(f"/commit/{COMMIT}")
    # A new commit alone is no new version of the document.
    assert document["version"] == export_threat_model(model)["version"]


def test_a_refused_file_says_which_version_opens_it():
    setup = Setup()
    old = {
        "specFormat": "CycloneDX",
        "specVersion": "2.0",
        "metadata": {**_made_by("0.5.0", COMMIT), "component": {}},
    }
    with pytest.raises(TmBomImportError, match=r"Precogly 0\.5\.0 \(commit ae329098\)"):
        import_document(old, setup.api, setup.reviewer)


def test_the_message_is_only_for_other_versions_and_survives_junk():
    assert made_by_another_version({"metadata": _made_by(version.release())}) == ""
    assert "0.7.0" in made_by_another_version({"metadata": _made_by("0.7.0")})
    for junk in (None, [], {"metadata": 3}, {"metadata": {"tools": [1, {}]}}):
        assert made_by_another_version(copy.deepcopy(junk)) == ""
