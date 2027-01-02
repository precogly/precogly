"""Keys that Precogly makes for itself on the first start."""

import os
import secrets
import tempfile
from pathlib import Path


def stored_key(name: str, directory: str) -> str:
    """The key kept in the file ``directory/name``. Made at random the first time."""
    path = Path(directory) / name
    if not path.exists():
        # Written in full before it gets its name, and never over an existing key:
        # two processes that start at once end up with the same one.
        descriptor, unfinished = tempfile.mkstemp(dir=directory)
        with os.fdopen(descriptor, "w") as key_file:
            key_file.write(secrets.token_urlsafe(50))
        try:
            os.link(unfinished, path)
        except FileExistsError:
            pass
        finally:
            os.unlink(unfinished)
    return path.read_text().strip()
