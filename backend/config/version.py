"""Which Precogly this is: its release, and the commit it was built from."""

import re
from functools import lru_cache
from pathlib import Path

from django.conf import settings

REPOSITORY = "https://github.com/precogly/precogly"
# Written when the production image is built (backend/Dockerfile).
COMMIT_FILE = Path(__file__).resolve().parent.parent.parent / "commit.txt"


def release() -> str:
    return settings.SPECTACULAR_SETTINGS["VERSION"]


@lru_cache(maxsize=1)
def commit() -> str:
    """The full hash, or "" when it isn't known."""
    try:
        found = COMMIT_FILE.read_text().strip()
    except OSError:
        return ""
    return found if re.fullmatch(r"[0-9a-f]{40}", found) else ""
