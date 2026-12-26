"""The refIds of one exported document.

Every row has its refId in a column (``ref_id``): a UUID, or the one it arrived
with. Objects that have no row of their own get one worked out from a row or
from their content, so it is the same in every export.

Two rows can share a refId, because files from other tools use short ones: a
model can hold an imported ``c-1`` while a control of its item, from another
file, is ``c-1`` too. The rows of the model come first and keep theirs; the
other gets a suffix in this file.
"""

import hashlib
from dataclasses import dataclass, field

from django.utils.text import slugify

LOCAL_SUFFIX = "-local"


def content_ref(prefix: str, *parts) -> str:
    """The same refId for the same content, in every file."""
    text = "\x1f".join(str(part) for part in parts)
    digest = hashlib.sha256(text.encode()).hexdigest()[:12]
    readable = slugify(str(parts[0]))[:40] if parts else ""
    return "-".join(part for part in (prefix, readable, digest) if part)


@dataclass
class RefRegistry:
    """Hands out one refId per row for one export, unique in the document."""

    _kept: set[str] = field(default_factory=set)
    _issued: dict[tuple, str] = field(default_factory=dict)
    _used: set[str] = field(default_factory=set)

    def claim(self, rows) -> None:
        """Give the rows of the model their own refIds, before any other row."""
        for row in rows:
            self.ref(row)

    def reserve_kept(self, ref_ids) -> None:
        """Note the refIds that content kept from an import defines. Called
        after ``claim``: a refId a row has is written by that row."""
        self._kept.update(set(ref_ids) - self._used)

    def ref(self, row) -> str:
        key = (type(row), row.pk)
        if key not in self._issued:
            self._issued[key] = self.fixed(row.ref_id)
        return self._issued[key]

    def part(self, row, name: str) -> str:
        """The refId of a part of a row that CycloneDX makes its own object."""
        key = (type(row), row.pk, name)
        if key not in self._issued:
            self._issued[key] = self.fixed(f"{row.ref_id}-{name}")
        return self._issued[key]

    def fixed(self, ref_id: str) -> str:
        """Claim a refId that is not tied to a row."""
        while ref_id in self._used or ref_id in self._kept:
            ref_id += LOCAL_SUFFIX
        self._used.add(ref_id)
        return ref_id

    def is_issued(self, ref_id: str) -> bool:
        return ref_id in self._used

    def will_resolve(self, ref_id) -> bool:
        """Whether ``ref_id`` names something in the finished document: issued
        here, or defined by kept content that is written back later."""
        return isinstance(ref_id, str) and (
            ref_id in self._used or ref_id in self._kept
        )
