"""``definitions.parties[]``: people, teams and vendors, declared once each.

Everything else points at them with ``{"ref": ...}``. A party that is only a
name, such as "Platform team", gets a refId worked out from the name, so it is
the same in every file.
"""

from ..refs import RefRegistry, content_ref


class PartyIndex:
    def __init__(self, refs: RefRegistry):
        self.refs = refs
        self.entries: list[dict] = []
        self._by_key: dict[tuple, dict] = {}

    def _party(self, key, ref_id: str, role: str, body: dict) -> str:
        entry = self._by_key.get(key)
        if entry is None:
            entry = {"refId": self.refs.fixed(ref_id), "roles": [], **body}
            self._by_key[key] = entry
            self.entries.append(entry)
        if {"role": role} not in entry["roles"]:
            entry["roles"].append({"role": role})
        return entry["refId"]

    def user(self, user, role: str) -> dict:
        person = {"name": user.name or user.email, "email": [{"address": user.email}]}
        ref_id = self._party(("user", user.pk), user.ref_id, role, {"person": person})
        return {"ref": ref_id}

    def name_ref(self, name: str, role: str) -> str:
        return self._party(
            ("name", name),
            content_ref("party", name),
            role,
            {"organization": {"name": name}},
        )

    def owner_of(self, row) -> dict | None:
        """The owner of a row: a person, a name, or nobody."""
        if row.owner_id:
            return self.user(row.owner, "owner")
        if row.owner_name:
            return {"ref": self.name_ref(row.owner_name, "owner")}
        return None
