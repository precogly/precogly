"""The ``precogly:`` property registry (plan section 9.6).

Every property Precogly writes into a TM-BOM document is declared here with the
object it sits on and the type of its value. Export and import both read this
list, a generator mirrors it into the guest editor, and the importing and
exporting guide prints it. Anything not in the registry is passthrough.
"""

import json
from dataclasses import dataclass
from enum import StrEnum

PROPERTY_PREFIX = "precogly:"


class PropertyOwner(StrEnum):
    """The TM-BOM object a property is attached to."""

    DOCUMENT = "document"
    THREAT = "threat"
    SCENARIO = "scenario"
    CONTROL = "control"
    ZONE = "zone"
    FLOW = "flow"
    ASSET = "asset"
    DATA_STORE = "data-store"
    SCOPE = "scope"
    VISUALIZATION = "visualization"
    ITEM = "item"
    PERSONA_PARTY = "persona-party"
    ACTOR = "actor"
    REQUIREMENT = "requirement"
    ASSESSMENT = "assessment"
    DATA_SET = "data-set"
    USE_CASE = "use-case"
    RISK = "risk"
    EXTERNAL_REFERENCE = "external-reference"


class PropertyValueType(StrEnum):
    """How the property's string value is encoded."""

    STRING = "string"
    INTEGER = "integer"
    BOOLEAN = "boolean"
    DATE = "date"
    JSON = "json"


@dataclass(frozen=True)
class PrecoglyProperty:
    """One registered property."""

    name: str
    owner: PropertyOwner
    value_type: PropertyValueType
    description: str

    def __post_init__(self) -> None:
        if not self.name.startswith(PROPERTY_PREFIX):
            raise ValueError(f"property name must start with {PROPERTY_PREFIX!r}")


# Keep names in one place. Grouped by the object they sit on.
REGISTRY: tuple[PrecoglyProperty, ...] = (
    PrecoglyProperty(
        "precogly:threat-model-name",
        PropertyOwner.DOCUMENT,
        PropertyValueType.STRING,
        "The threat model's own name. CycloneDX names the system, not the model.",
    ),
    PrecoglyProperty(
        "precogly:threat-model-description",
        PropertyOwner.DOCUMENT,
        PropertyValueType.STRING,
        "The threat model's own description.",
    ),
    PrecoglyProperty(
        "precogly:item",
        PropertyOwner.DOCUMENT,
        PropertyValueType.STRING,
        "The portfolio item the model belongs to: a BOM-Link into the portfolio document.",
    ),
    PrecoglyProperty(
        "precogly:next-threat-number",
        PropertyOwner.DOCUMENT,
        PropertyValueType.INTEGER,
        "The model's next threat number, so a reopened file never reuses one.",
    ),
    PrecoglyProperty(
        "precogly:out-of-scope",
        PropertyOwner.SCOPE,
        PropertyValueType.JSON,
        "An out-of-scope item whose name matches no component: {name, reason}.",
    ),
    PrecoglyProperty(
        "precogly:diagram-type",
        PropertyOwner.VISUALIZATION,
        PropertyValueType.STRING,
        "The DFD level (context, level1, level2) of a Precogly canvas visualization.",
    ),
    PrecoglyProperty(
        "precogly:primary",
        PropertyOwner.VISUALIZATION,
        PropertyValueType.BOOLEAN,
        "True on the blueprint's primary DFD, the one that syncs to rows.",
    ),
    PrecoglyProperty(
        "precogly:category",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "Precogly's DFD role of a component: process, datastore, external_human_actor or external_system_actor.",
    ),
    PrecoglyProperty(
        "precogly:actor-type",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "The actor or system type chosen on an external actor component.",
    ),
    PrecoglyProperty(
        "precogly:data-sensitivity",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "The data sensitivity level chosen on a process or data store.",
    ),
    PrecoglyProperty(
        "precogly:library-component",
        PropertyOwner.ASSET,
        PropertyValueType.JSON,
        "The library component it was made from: {pack, version, id}. Also read on data stores.",
    ),
    PrecoglyProperty(
        "precogly:component-type",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "The component type copied from the library. Also read on data stores.",
    ),
    PrecoglyProperty(
        "precogly:provider",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "The provider copied from the library; a data store writes it as vendor instead.",
    ),
    PrecoglyProperty(
        "precogly:parent",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "refId of the component this one sits inside. Also read on data stores.",
    ),
    PrecoglyProperty(
        "precogly:relationship",
        PropertyOwner.ASSET,
        PropertyValueType.STRING,
        "On a system asset that stands for another threat model: depends-on, related-to or superseded-by.",
    ),
    PrecoglyProperty(
        "precogly:data-store-type",
        PropertyOwner.DATA_STORE,
        PropertyValueType.STRING,
        "Precogly's own data store type value when it is not a spec value.",
    ),
    PrecoglyProperty(
        "precogly:library-threat",
        PropertyOwner.THREAT,
        PropertyValueType.JSON,
        "The library threat it came from: {pack, version, id}.",
    ),
    PrecoglyProperty(
        "precogly:severity",
        PropertyOwner.THREAT,
        PropertyValueType.STRING,
        "The severity a person picked, while likelihood or impact is not set.",
    ),
    PrecoglyProperty(
        "precogly:taxonomy",
        PropertyOwner.THREAT,
        PropertyValueType.JSON,
        "A taxonomy entry that is no spec category and no weakness: {taxonomy_slug, external_id, title}.",
    ),
    PrecoglyProperty(
        "precogly:threat-sources",
        PropertyOwner.THREAT,
        PropertyValueType.JSON,
        "Slugs of the NIST SP 800-30 threat sources, when they are not one origin.",
    ),
    PrecoglyProperty(
        "precogly:number",
        PropertyOwner.SCENARIO,
        PropertyValueType.INTEGER,
        "The threat's number (T7 is 7).",
    ),
    PrecoglyProperty(
        "precogly:triage-status",
        PropertyOwner.SCENARIO,
        PropertyValueType.STRING,
        "Triage decision: open, accept, mitigate, delegate or eliminate.",
    ),
    PrecoglyProperty(
        "precogly:decision-rationale",
        PropertyOwner.SCENARIO,
        PropertyValueType.STRING,
        "Why the threat was triaged this way.",
    ),
    PrecoglyProperty(
        "precogly:impact-description",
        PropertyOwner.SCENARIO,
        PropertyValueType.STRING,
        "What the attacker achieves.",
    ),
    PrecoglyProperty(
        "precogly:actor-text",
        PropertyOwner.ACTOR,
        PropertyValueType.STRING,
        "The free-text attacker of a threat, declared once as an actor.",
    ),
    PrecoglyProperty(
        "precogly:persona-symbolic-name",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.STRING,
        "The persona's symbolic name.",
    ),
    PrecoglyProperty(
        "precogly:persona-is-person",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.BOOLEAN,
        "Whether the persona is a person rather than a system or group.",
    ),
    PrecoglyProperty(
        "precogly:persona-malicious-intent",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.BOOLEAN,
        "Whether the persona acts with malicious intent.",
    ),
    PrecoglyProperty(
        "precogly:persona-skill-level",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.STRING,
        "The persona's skill level.",
    ),
    PrecoglyProperty(
        "precogly:persona-motivation",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.STRING,
        "The persona's motivation, as text.",
    ),
    PrecoglyProperty(
        "precogly:persona-resources",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.STRING,
        "The persona's resources, as text.",
    ),
    PrecoglyProperty(
        "precogly:persona-objectives",
        PropertyOwner.PERSONA_PARTY,
        PropertyValueType.STRING,
        "The persona's objectives, as text.",
    ),
    PrecoglyProperty(
        "precogly:owning-item",
        PropertyOwner.CONTROL,
        PropertyValueType.STRING,
        "refId of the portfolio item the control belongs to.",
    ),
    PrecoglyProperty(
        "precogly:library-countermeasure",
        PropertyOwner.CONTROL,
        PropertyValueType.JSON,
        "The library countermeasure it came from: {pack, version, id}. Not on a custom control.",
    ),
    PrecoglyProperty(
        "precogly:addresses",
        PropertyOwner.REQUIREMENT,
        PropertyValueType.JSON,
        "refIds of the threats the requirement addresses.",
    ),
    PrecoglyProperty(
        "precogly:source",
        PropertyOwner.REQUIREMENT,
        PropertyValueType.STRING,
        "threat or test, for a requirement that came from one.",
    ),
    PrecoglyProperty(
        "precogly:trust-level",
        PropertyOwner.ZONE,
        PropertyValueType.INTEGER,
        "The zone's trust level, 0 to 100; absent when not set.",
    ),
    PrecoglyProperty(
        "precogly:port",
        PropertyOwner.FLOW,
        PropertyValueType.INTEGER,
        "The flow's port.",
    ),
    PrecoglyProperty(
        "precogly:has-sensitive-data",
        PropertyOwner.FLOW,
        PropertyValueType.BOOLEAN,
        "True when the flow carries sensitive data.",
    ),
    PrecoglyProperty(
        "precogly:data-classification",
        PropertyOwner.FLOW,
        PropertyValueType.JSON,
        "The flow's data classification tags.",
    ),
    PrecoglyProperty(
        "precogly:flow-data",
        PropertyOwner.FLOW,
        PropertyValueType.JSON,
        "Per data set the flow carries, how it is protected: "
        "[{dataSet, protectionMethod, encryptionType, format, sensitivityOverride}].",
    ),
    PrecoglyProperty(
        "precogly:confidentiality",
        PropertyOwner.DATA_SET,
        PropertyValueType.STRING,
        "The data set's confidentiality need: low, medium or high.",
    ),
    PrecoglyProperty(
        "precogly:integrity",
        PropertyOwner.DATA_SET,
        PropertyValueType.STRING,
        "The data set's integrity need: low, medium or high.",
    ),
    PrecoglyProperty(
        "precogly:availability",
        PropertyOwner.DATA_SET,
        PropertyValueType.STRING,
        "The data set's availability need: low, medium or high.",
    ),
    PrecoglyProperty(
        "precogly:data-sensitivity-tags",
        PropertyOwner.DATA_SET,
        PropertyValueType.JSON,
        "The data set's sensitivity tags (pii, phi, pci and so on).",
    ),
    PrecoglyProperty(
        "precogly:placements",
        PropertyOwner.DATA_SET,
        PropertyValueType.JSON,
        "Per placement, what the spec placement cannot hold: [{dataStore, dataState, volume}].",
    ),
    PrecoglyProperty(
        "precogly:abuse-cases",
        PropertyOwner.USE_CASE,
        PropertyValueType.JSON,
        "refIds of the abuse cases that misuse this use case.",
    ),
    PrecoglyProperty(
        "precogly:triggered-by-version",
        PropertyOwner.ASSESSMENT,
        PropertyValueType.STRING,
        "BOM-Link of the threat model version that triggered the assessment.",
    ),
    PrecoglyProperty(
        "precogly:ownership",
        PropertyOwner.ITEM,
        PropertyValueType.JSON,
        "The owning OU and the OUs with access: {owner, access}, as party refIds.",
    ),
    PrecoglyProperty(
        "precogly:item-type",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "The item's type, such as Product.",
    ),
    PrecoglyProperty(
        "precogly:criticality",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "critical, high, moderate or low.",
    ),
    PrecoglyProperty(
        "precogly:lifecycle-state",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "development, production or decommissioned.",
    ),
    PrecoglyProperty(
        "precogly:placed-on-market-on",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "The date the item was placed on the market, as YYYY-MM-DD.",
    ),
    PrecoglyProperty(
        "precogly:support-ends-on",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "The date its support ends, as YYYY-MM-DD.",
    ),
    PrecoglyProperty(
        "precogly:data-handled",
        PropertyOwner.ITEM,
        PropertyValueType.JSON,
        "The kinds of data the item handles.",
    ),
    PrecoglyProperty(
        "precogly:data-classification",
        PropertyOwner.ITEM,
        PropertyValueType.STRING,
        "The item's data classification.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.EXTERNAL_REFERENCE,
        PropertyValueType.JSON,
        "The record in another tool that the link goes to: "
        "{relation, source, externalId, externalVersion, lastSyncedAt}.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.ASSET,
        PropertyValueType.JSON,
        "A record in another tool, without a link: {relation, source, externalId, externalVersion, lastSyncedAt}.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.DATA_STORE,
        PropertyValueType.JSON,
        "A record in another tool: {relation, source, externalId, url, externalVersion, "
        "lastSyncedAt}. A data store has no externalReferences.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.THREAT,
        PropertyValueType.JSON,
        "A record in another tool, without a link. As on an asset.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.CONTROL,
        PropertyValueType.JSON,
        "A record in another tool, without a link. As on an asset.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.REQUIREMENT,
        PropertyValueType.JSON,
        "A record in another tool, without a link. As on an asset.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.RISK,
        PropertyValueType.JSON,
        "A record in another tool, without a link. As on an asset.",
    ),
    PrecoglyProperty(
        "precogly:external-reference",
        PropertyOwner.ITEM,
        PropertyValueType.JSON,
        "A record in another tool, without a link. As on an asset.",
    ),
)

_BY_NAME = {(entry.name, entry.owner): entry for entry in REGISTRY}


def encode_value(value, value_type: PropertyValueType) -> str:
    """The string form a property carries in the document."""
    if value_type == PropertyValueType.JSON:
        return json.dumps(value, separators=(",", ":"), sort_keys=True)
    if value_type == PropertyValueType.BOOLEAN:
        return "true" if value else "false"
    return str(value)


def decode_value(raw: str, value_type: PropertyValueType):
    """The Python value of a property string, by its registered type."""
    if value_type == PropertyValueType.JSON:
        return json.loads(raw)
    if value_type == PropertyValueType.BOOLEAN:
        return str(raw).strip().lower() in {"true", "1", "yes"}
    if value_type == PropertyValueType.INTEGER:
        return int(raw)
    return raw


def make_property(name: str, owner: PropertyOwner, value) -> dict:
    """A `{name, value}` property for a registered name, value encoded by type."""
    entry = _BY_NAME.get((name, owner))
    if entry is None:
        raise KeyError(f"{name!r} is not registered for {owner}")
    return {"name": name, "value": encode_value(value, entry.value_type)}


def read_properties(properties, owner: PropertyOwner) -> dict:
    """Registered properties of an object, decoded, keyed by name.

    Unknown names are left out; a name registered with another owner is
    treated as unknown. A value that does not decode is skipped. Duplicate
    names keep every value in a list under the name when the registered type
    is JSON, else the last one wins.
    """
    decoded: dict = {}
    for item in properties if isinstance(properties, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            continue
        name = item["name"]
        entry = _BY_NAME.get((name, owner))
        raw = item.get("value", "")
        if entry is None or not isinstance(raw, str):
            continue
        try:
            value = decode_value(raw, entry.value_type)
        except (ValueError, TypeError):
            continue
        if entry.value_type == PropertyValueType.JSON:
            decoded.setdefault(name, []).append(value)
        else:
            decoded[name] = value
    return decoded


def json_items(properties: dict, name: str) -> list:
    """The items of a JSON property; repeated ones and lists are joined."""
    items = []
    for value in properties.get(name) or []:
        items.extend(value if isinstance(value, list) else [value])
    return items
