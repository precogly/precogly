"""What a document is about: its serial number and version, the portfolio item,
and the threat models it relates to.

- ``version`` goes up when the exported content changes. The digest is taken
  over the document without the serial number, version, timestamps and the
  version part of every BOM-Link.
- The item is declared once in ``definitions.components``, with the refId it has
  in the portfolio document. ``precogly:item`` is the BOM-Link to it there.
- Each related threat model is a ``system`` asset on the first blueprint, with a
  ``threat-model`` external reference that holds the BOM-Link to it.
"""

import copy
import hashlib
import json
import re
from urllib.parse import quote

from django.db import transaction

from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry

BOM_LINK_VERSION = re.compile(r"^(urn:cdx:[0-9a-f-]{36})/[1-9][0-9]*(#.*)?$")


def serial_urn(serial_number) -> str:
    return f"urn:uuid:{serial_number}"


def bom_link(serial_number, version, ref_id: str = "") -> str:
    fragment = f"#{quote(ref_id, safe='')}" if ref_id else ""
    return f"urn:cdx:{serial_number}/{max(version, 1)}{fragment}"


def threat_model_link(threat_model) -> str:
    return bom_link(threat_model.serial_number, threat_model.state.document_version)


def item_component(item, refs: RefRegistry) -> dict:
    """The portfolio item, as every document declares it."""
    component = {"type": "application", "refId": refs.ref(item), "name": item.name}
    if item.version:
        component["version"] = item.version
    if item.description:
        component["description"] = item.description
    return component


def item_link(item) -> str:
    """The BOM-Link of an item in the portfolio document."""
    organization = item.organization
    return bom_link(
        organization.portfolio_serial_number,
        organization.state.document_version,
        item.ref_id,
    )


def relationship_assets(threat_model, refs: RefRegistry, item_ref: str):
    """``(assets, relationships)`` for the model's outgoing relationships."""
    assets = []
    depends_on = []
    for relationship in threat_model.outgoing_relationships.select_related(
        "target_threat_model__state"
    ).order_by("id"):
        target = relationship.target_threat_model
        ref_id = refs.fixed(f"model-{target.serial_number}")
        asset = {
            "refId": ref_id,
            "name": target.name,
            "type": "system",
            "externalReferences": [
                {"type": "threat-model", "url": threat_model_link(target)}
            ],
            "properties": [
                make_property(
                    "precogly:relationship",
                    PropertyOwner.ASSET,
                    relationship.relation_type,
                )
            ],
        }
        assets.append(asset)
        if relationship.relation_type == relationship.RelationType.DEPENDS_ON:
            depends_on.append(ref_id)
    relationships = [{"ref": item_ref, "dependsOn": depends_on}] if depends_on else []
    return assets, relationships


def without_identity(document: dict) -> dict:
    """A copy without what changes while the content stays the same."""
    stripped = copy.deepcopy(document)
    stripped.pop("serialNumber", None)
    stripped.pop("version", None)
    metadata = stripped.get("metadata")
    if isinstance(metadata, dict):
        metadata.pop("timestamp", None)
        metadata.pop("tools", None)

    def walk(node):
        if isinstance(node, (dict, list)):
            pairs = node.items() if isinstance(node, dict) else enumerate(node)
            for key, value in list(pairs):
                match = (
                    BOM_LINK_VERSION.match(value) if isinstance(value, str) else None
                )
                if match:
                    node[key] = match.group(1) + (match.group(2) or "")
                else:
                    walk(value)

    walk(stripped)
    return stripped


def digest_of(value) -> str:
    payload = json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def version_for(state, document: dict) -> int:
    """The document version to write, raised when the content changed. ``state``
    is the row that holds the counter of this kind of document."""
    digest = digest_of(without_identity(document))
    with transaction.atomic():
        state = type(state).objects.select_for_update().get(pk=state.pk)
        if state.document_digest != digest:
            state.document_version += 1
            state.document_digest = digest
            state.save(update_fields=["document_version", "document_digest"])
        return state.document_version
