"""External references in a CycloneDX file, both ways.

One with a link is an ``externalReferences`` entry, and the rest of it is a
``precogly:external-reference`` property of that entry. One without a link has
no place there, because CycloneDX requires a url, so it is a property of the
record itself. A data store has no ``externalReferences`` at all: there every
reference is a property.
"""

from rest_framework.exceptions import ValidationError

from .properties import PropertyOwner, json_items, make_property, read_properties

PROPERTY_NAME = "precogly:external-reference"
FILE_KEYS = {
    "relation": "relation",
    "source": "source",
    "external_id": "externalId",
    "external_version": "externalVersion",
    "last_synced_at": "lastSyncedAt",
}


def _values_in_file(reference) -> dict:
    values = {
        key: getattr(reference, name)
        for name, key in FILE_KEYS.items()
        if getattr(reference, name)
    }
    if reference.last_synced_at:
        values["lastSyncedAt"] = reference.last_synced_at.isoformat()
    return values


def write_references(entry: dict, record, owner: PropertyOwner) -> None:
    """Add the record's references to its entry in the file."""
    for reference in record.external_references.all():
        values = _values_in_file(reference)
        if reference.url and owner != PropertyOwner.DATA_STORE:
            entry.setdefault("externalReferences", []).append(
                {
                    "type": "other",
                    "url": reference.url,
                    "properties": [
                        make_property(
                            PROPERTY_NAME, PropertyOwner.EXTERNAL_REFERENCE, values
                        )
                    ],
                }
            )
            continue
        if reference.url:
            values["url"] = reference.url
        entry.setdefault("properties", []).append(
            make_property(PROPERTY_NAME, owner, values)
        )


def _is_ours(row) -> bool:
    """An entry, or a property, that holds one of Precogly's references."""
    if not isinstance(row, dict):
        return False
    if row.get("name") == PROPERTY_NAME:
        return True
    properties = row.get("properties")
    return isinstance(properties, list) and any(
        isinstance(item, dict) and item.get("name") == PROPERTY_NAME
        for item in properties
    )


def read_references(entry: dict, owner: PropertyOwner) -> list[dict]:
    """The references of a record in the file, as the API takes them. Values are
    as the file has them: not checked yet."""
    found = json_items(read_properties(entry.get("properties"), owner), PROPERTY_NAME)
    rows = entry.get("externalReferences")
    for row in rows if isinstance(rows, list) else []:
        if _is_ours(row):
            found.extend(
                {**value, "url": row.get("url")}
                for value in json_items(
                    read_properties(
                        row.get("properties"), PropertyOwner.EXTERNAL_REFERENCE
                    ),
                    PROPERTY_NAME,
                )
                if isinstance(value, dict)
            )
    return [
        {name: value[key] for name, key in FILE_KEYS.items() if value.get(key)}
        | ({"url": value["url"]} if value.get("url") else {})
        for value in found
        if isinstance(value, dict)
    ]


def without_own_references(entry: dict) -> dict:
    """The entry with only the external references of other tools, which are kept
    as they are. A link to another threat model is read as a relationship."""
    rows = entry.get("externalReferences")
    if not isinstance(rows, list):
        return entry
    others = [
        row
        for row in rows
        if not _is_ours(row)
        and not (isinstance(row, dict) and row.get("type") == "threat-model")
    ]
    kept = {key: value for key, value in entry.items() if key != "externalReferences"}
    return {**kept, "externalReferences": others} if others else kept


def drop_references(node) -> None:
    """Take every reference out of a document, in place.

    They are not part of the design or of the risk. A sync that writes its time
    must not make a signed version or an approved risk look changed.
    """
    if isinstance(node, list):
        for item in node:
            drop_references(item)
    if not isinstance(node, dict):
        return
    for key in ("externalReferences", "properties"):
        rows = node.get(key)
        if isinstance(rows, list) and any(_is_ours(row) for row in rows):
            node[key] = [row for row in rows if not _is_ours(row)]
            if not node[key]:
                del node[key]
    for value in node.values():
        drop_references(value)


def import_references(record_field: str, record, rows: list[dict], state, label: str):
    """Give a new record the references the file has for it. One that is not
    valid, or that already belongs to another record here, is left out."""
    from apps.references.models import ExternalReference
    from apps.references.serializers import ExternalReferenceSerializer
    from apps.references.services import AlreadyReferenced, save_reference

    for row in rows:
        serializer = ExternalReferenceSerializer(data=row)
        if not serializer.is_valid():
            problems = "; ".join(
                str(message)
                for messages in serializer.errors.values()
                for message in messages
            )
            state.warn(f"{label}: an external reference was left out. {problems}")
            continue
        reference = ExternalReference(
            **{record_field: record}, **serializer.validated_data
        )
        try:
            save_reference(reference, state.user)
        except AlreadyReferenced:
            state.warn(
                f"{label}: its reference to {reference.label} was left out, because "
                "another record here already is the same as that one."
            )
        except ValidationError:
            continue  # The file has it twice.
        else:
            state.count("external_references")
