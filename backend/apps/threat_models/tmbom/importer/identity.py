"""Threat models that relate to each other, on import.

A system asset with a ``threat-model`` external reference stands for another
threat model. Its BOM-Link's serial number is looked up among the models the
person can read, by the model's own serial number first, then by the one it was
imported with. A match becomes a ``ThreatModelRelationship``, and the asset is
not kept as a component. Without a match, or with two, the asset stays a plain
component and a warning says so.
"""

import re

from apps.systems.models import OrgsystemComponent
from apps.threat_models.models import ThreatModel, ThreatModelRelationship
from apps.threat_models.relationships import RelationshipError, add_relationship

from ..properties import PropertyOwner, read_properties
from .state import dicts_in, label_of, text_of

# A BOM-Link names a document by its serial number, a UUID. Anything else is not
# a BOM-Link and is never looked up.
BOM_LINK = re.compile(
    r"^urn:cdx:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
    r"/([1-9][0-9]*)",
    re.IGNORECASE,
)
RELATION_TYPES = {choice for choice, _ in ThreatModelRelationship.RelationType.choices}


def _models_with_serial(serial: str, user):
    """Models ``user`` can read that carry ``serial``."""
    visible = ThreatModel.objects.visible_to(user)
    own = list(visible.filter(serial_number=serial))
    if own:
        return own
    return list(
        visible.filter(
            format_metadata__cyclonedx__imported_serial_number__in=[
                f"urn:uuid:{serial}",
                serial,
            ],
        )
    )


def _threat_model_link(asset_data: dict) -> str | None:
    for reference in dicts_in(asset_data.get("externalReferences")):
        if reference.get("type") == "threat-model":
            return text_of(reference.get("url"))
    return None


def import_relationships(threat_model, context) -> None:
    for blueprint_data in dicts_in(context.document.get("blueprints")):
        for asset_data in dicts_in(blueprint_data.get("assets")):
            link = _threat_model_link(asset_data)
            if link is None:
                continue
            problem = _relate(threat_model, asset_data, link, context)
            if problem:
                context.warn(
                    f"Asset '{label_of(asset_data)}': {problem}; it stays a component."
                )


def _relate(threat_model, asset_data: dict, link: str, context) -> str | None:
    """Link the model the asset stands for. Returns why not, if it can't."""
    match = BOM_LINK.match(link)
    if match is None:
        return f"the threat model reference '{link[:80]}' is not a BOM-Link"
    serial = match.group(1).lower()
    found = _models_with_serial(serial, context.user)
    if not found:
        return f"no threat model you can open has serial number {serial}"
    if len(found) > 1:
        names = ", ".join(sorted(model.name for model in found))
        return f"{len(found)} threat models have serial number {serial} ({names})"
    properties = read_properties(asset_data.get("properties"), PropertyOwner.ASSET)
    relation_type = properties.get("precogly:relationship")
    if relation_type not in RELATION_TYPES:
        relation_type = ThreatModelRelationship.RelationType.RELATED_TO
    try:
        add_relationship(threat_model, found[0], relation_type)
    except RelationshipError as error:
        return f"it could not be linked ({error})"
    context.count("relationships")
    component = context.resolve(asset_data.get("refId"), "asset")
    if isinstance(component, OrgsystemComponent):
        component.delete()
        del context.rows[asset_data["refId"]]
        context.count("components", -1)
    return None
