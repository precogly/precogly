"""What the import steps share: the document, the rows made so far, warnings."""

import logging
from dataclasses import dataclass, field
from functools import cached_property

from apps.core.links import is_web_link
from apps.core.models import new_ref_id
from apps.organizations.access import people_who_reach
from apps.packs.placement import packs_of_item

from ..spec_values import type_name

logger = logging.getLogger(__name__)


class TmBomImportError(Exception):
    """User-facing import error. Raised only when the file is not a TM-BOM."""


def as_dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def dicts_in(value) -> list[dict]:
    """The objects of a list, without anything that is not an object."""
    return (
        [item for item in value if isinstance(item, dict)]
        if isinstance(value, list)
        else []
    )


def refs_in(value) -> list[str]:
    """The refIds of a list, each once."""
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(ref for ref in value if isinstance(ref, str) and ref))


def text_of(value, limit: int | None = None) -> str:
    is_plain = isinstance(value, (str, int, float)) and not isinstance(value, bool)
    text = str(value) if is_plain else ""
    return text[:limit] if limit else text


def label_of(data: dict, fallback: str = "unnamed") -> str:
    named = text_of(data.get("name")) or text_of(data.get("refId")) or fallback
    return text_of(named, 255)


@dataclass
class ImportState:
    document: dict
    portfolio_item: object
    actor: object
    warnings: list[str] = field(default_factory=list)
    summary: dict = field(default_factory=dict)
    rows: dict = field(default_factory=dict)  # refId -> (kind, row)
    actors: dict = field(default_factory=dict)  # actor refId -> its data
    personas: dict = field(default_factory=dict)  # actor or party refId -> persona
    threats_by_ref: dict = field(default_factory=dict)  # threat refId -> rows
    used_refs: set = field(default_factory=set)
    left_out: set = field(default_factory=set)  # requirements with a warning already

    @property
    def user(self):
        return self.actor.user

    def warn(self, message: str) -> None:
        if message not in self.warnings:
            self.warnings.append(message)

    def count(self, key: str, amount: int = 1) -> None:
        self.summary[key] = self.summary.get(key, 0) + amount

    # -- refIds -----------------------------------------------------------

    def ref_for(self, data: dict, *, shared: bool = False) -> str:
        """The refId a new row gets: the file's, unless it can't be used. With
        ``shared``, one object of the file becomes several rows, and only the
        first keeps it."""
        ref_id = data.get("refId")
        if not isinstance(ref_id, str) or not ref_id:
            return new_ref_id()
        if shared and ref_id in self.used_refs:
            return new_ref_id()
        if ref_id in self.used_refs or len(ref_id) > 255:
            self.warn(
                f"'{label_of(data)}': refId '{ref_id[:80]}' can't be used twice or is "
                "too long; it got a new one."
            )
            return new_ref_id()
        self.used_refs.add(ref_id)
        return ref_id

    def register(self, ref_id, kind: str, row) -> None:
        if isinstance(ref_id, str) and ref_id:
            self.rows.setdefault(ref_id, (kind, row))

    def replace(self, ref_id, kind: str, row) -> None:
        self.rows[ref_id] = (kind, row)

    def resolve(self, ref_id, *kinds):
        """The row a ref points at, when it is one of ``kinds`` (any if empty)."""
        kind, row = (
            self.rows.get(ref_id, (None, None))
            if isinstance(ref_id, str)
            else (None, None)
        )
        return row if not kinds or kind in kinds else None

    # -- the file's own lists ----------------------------------------------

    @cached_property
    def definitions(self) -> dict:
        return as_dict(self.document.get("definitions"))

    @cached_property
    def threats_section(self) -> dict:
        return as_dict(self.document.get("threats"))

    @cached_property
    def parties(self) -> dict:
        return {
            row["refId"]: row
            for row in dicts_in(self.definitions.get("parties"))
            if isinstance(row.get("refId"), str)
        }

    @cached_property
    def declared_components(self) -> dict:
        return {
            row["refId"]: row
            for row in dicts_in(self.definitions.get("components"))
            if isinstance(row.get("refId"), str)
        }

    # -- people --------------------------------------------------------------

    @cached_property
    def _people(self) -> list:
        return list(people_who_reach(self.portfolio_item))

    def party_of(self, value) -> dict:
        """The party behind ``{"ref": ...}``, a plain refId or an inline party."""
        ref = value.get("ref") if isinstance(value, dict) else value
        if isinstance(ref, str):
            return self.parties.get(ref) or {}
        return as_dict(value)

    @staticmethod
    def party_name(party: dict) -> str:
        for key in ("person", "organization", "persona", "system"):
            body = as_dict(party.get(key))
            name = body.get("name") or body.get("label") or body.get("legalName")
            if name:
                return text_of(name, 255)
        return ""

    def owner_fields(self, value, label: str) -> dict:
        """``owner`` when the person can reach the item here, else their name."""
        if not value:
            return {}
        party = self.party_of(value)
        emails = {
            text_of(row.get("address")).lower()
            for row in dicts_in(as_dict(party.get("person")).get("email"))
        }
        for person in self._people:
            if person.email.lower() in emails:
                return {"owner": person}
        name = self.party_name(party)
        if emails:
            self.warn(
                f"{label}: nobody here with that email address can reach "
                f"{self.portfolio_item.name}, so the owner is only a name."
            )
        return {"owner_name": name} if name else {}

    # -- library ---------------------------------------------------------------

    @cached_property
    def packs(self) -> dict:
        return packs_of_item(self.portfolio_item.pk)

    def library_entry(self, model, value, label: str):
        """The library entry behind ``{pack, version, id}``: the same version, else
        the one the item uses, else the newest."""
        value = as_dict(value)
        pack_slug, entry_slug = text_of(value.get("pack")), text_of(value.get("id"))
        if not pack_slug or not entry_slug:
            return None
        found = list(
            model.objects.filter(
                source_pack__slug=pack_slug, slug=entry_slug
            ).select_related("source_pack")
        )
        if not found:
            self.warn(
                f"'{label}' comes from {pack_slug}/{entry_slug}, which is not in the "
                "library here; it keeps its own text without the link."
            )
            return None
        item_pack = self.packs.get(pack_slug)
        return max(
            found,
            key=lambda entry: (
                entry.source_pack.version == value.get("version"),
                item_pack is not None and entry.source_pack_id == item_pack.pk,
                entry.source_pack.version_key,
            ),
        )

    # -- values ----------------------------------------------------------------

    def web_link(self, value, label: str) -> str:
        link = text_of(value)
        if not link:
            return ""
        if is_web_link(link) and len(link) <= 500:
            return link
        self.warn(f"{label}: the link '{link[:80]}' was left out; only http and https.")
        return ""


def choice(value, allowed, default=""):
    """A plain spec value, or the default."""
    name = type_name(value)
    return name if name in allowed else default


def keep(row, key: str, value) -> None:
    """Store ``value`` under ``format_metadata.cyclonedx``; the caller saves."""
    if not value:
        return
    metadata = dict(row.format_metadata or {})
    metadata["cyclonedx"] = {**(metadata.get("cyclonedx") or {}), key: value}
    row.format_metadata = metadata
