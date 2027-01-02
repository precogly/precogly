"""Which Precogly wrote a document.

The format changes between releases. Someone whose file can't be read any more
has to know which version to start, so every file says so and every import
problem repeats it.
"""

import re

from config import version

COMMIT_LINK = re.compile(
    re.escape(version.REPOSITORY) + r"/commit/([0-9a-f]{40})", re.ASCII
)
OLD_FILES_GUIDE = (
    "https://precogly.github.io/precogly/guides/importing-exporting/"
    "#open-a-file-from-another-version"
)


def this_tool() -> dict:
    tool = {"type": "application", "name": "Precogly", "version": version.release()}
    if version.commit():
        tool["externalReferences"] = [
            {
                "type": "vcs",
                "url": f"{version.REPOSITORY}/commit/{version.commit()}",
            }
        ]
    return tool


def _dicts(value) -> list[dict]:
    return (
        [row for row in value if isinstance(row, dict)]
        if isinstance(value, list)
        else []
    )


def _producer(document) -> tuple[str, str] | None:
    """The release and commit of the Precogly that wrote it, if one did."""
    metadata = document.get("metadata") if isinstance(document, dict) else None
    tools = metadata.get("tools") if isinstance(metadata, dict) else None
    rows = tools.get("components") if isinstance(tools, dict) else tools
    for tool in _dicts(rows):
        name, number = tool.get("name"), tool.get("version")
        if (
            isinstance(name, str)
            and name.startswith("Precogly")
            and isinstance(number, str)
        ):
            links = [
                COMMIT_LINK.fullmatch(str(reference.get("url")))
                for reference in _dicts(tool.get("externalReferences"))
            ]
            return number[:50], next((link[1] for link in links if link), "")
    return None


def made_by_another_version(document) -> str:
    """A sentence naming the version that wrote the file, and how to open it
    there. "" for a file of this version or of another tool."""
    found = _producer(document)
    if found is None or found == (version.release(), version.commit()):
        return ""
    number, commit = found
    shown = f"{number} (commit {commit[:8]})" if commit else number
    return (
        f"This file was made by Precogly {shown}. You can start that version to "
        f"open it: {OLD_FILES_GUIDE}"
    )
