"""Import one spec blueprint into one Precogly blueprint.

The first blueprint of the document reuses the model's default blueprint; the
rest are created. Zones come first (parents second pass), then boundaries,
assets, data stores, data sets, flows, scope and visualizations.
"""

import base64
import json

from apps.diagrams.canvas import normalize_canvas
from apps.diagrams.models import DFD
from apps.diagrams.services import update_crosses_boundary
from apps.systems.crossing import (
    ASSET_TYPES,
    BOUNDARY_TYPES,
    FLOW_TYPES,
    ZONE_TYPES,
    clean_session_management,
    clean_type_list,
)
from apps.systems.models import (
    Boundary,
    ComponentDataAsset,
    ComponentLibrary,
    DataAsset,
    Flow,
    FlowAsset,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import MODEL_TYPES, Blueprint, OutOfScopeItem

from ..dfd_layout import build_canvas
from ..external_references import import_references, read_references
from ..passthrough import keep_unknown
from ..properties import PropertyOwner, json_items, read_properties
from ..spec_values import (
    ASSET_TYPE_TO_CATEGORY,
    DEFAULT_CATEGORY,
    PRECOGLY_DFD_MEDIA_TYPE,
    SPEC_TO_DATA_STORE_TYPE,
    type_name,
)
from ..validation import is_valid_property
from .context import import_assumptions
from .state import as_dict, dicts_in, keep, label_of, refs_in, text_of

VALID_CATEGORIES = {
    "process",
    "datastore",
    "external_human_actor",
    "external_system_actor",
}


def _keep_rest(row, data: dict, kind: str, context) -> None:
    if keep_unknown(row, data, kind, context.warnings):
        row.save(update_fields=["format_metadata"])


def _model_types(data: dict, context) -> list[str]:
    raw = data.get("modelTypes")
    raw = raw if isinstance(raw, list) else []
    kept = [value for value in raw if isinstance(value, str) and value in MODEL_TYPES]
    kept = list(dict.fromkeys(kept))
    dropped = [value for value in raw if value not in kept]
    if dropped:
        context.warn(
            f"Blueprint '{label_of(data)}': model type(s) {dropped} are not spec "
            "values and were left out."
        )
    return kept or ["data-flow"]


def _blueprint_row(data: dict, threat_model, context, is_first: bool) -> Blueprint:
    blueprint = (
        threat_model.default_blueprint
        if is_first
        else Blueprint(
            threat_model=threat_model, display_order=threat_model.blueprints.count()
        )
    )
    blueprint.ref_id = context.ref_for(data)
    blueprint.name = label_of(data, threat_model.name)
    blueprint.description = text_of(data.get("description"))
    blueprint.model_types = _model_types(data, context)
    blueprint.scope_description = text_of(as_dict(data.get("scope")).get("description"))
    blueprint.save()
    _keep_rest(blueprint, data, "blueprint", context)
    context.register(data.get("refId"), "blueprint", blueprint)
    context.count("blueprints")
    return blueprint


def _custom_type(raw, name: str) -> dict:
    """The type to write back, in the only shape CycloneDX has for it."""
    kept = {"name": name}
    if isinstance(raw, dict) and isinstance(raw.get("description"), str):
        kept["description"] = raw["description"]
    return kept


def _spec_type(raw, allowed, default: str, context, label: str, what: str):
    """``(value, kept custom object)`` for a type field.

    A custom object, or a value outside the enum, gives the default with the
    original kept for export and a warning.
    """
    name = text_of(type_name(raw))
    if not name:
        return default, None
    if name in allowed:
        return name, None
    context.warn(
        f"{what} '{label}': type '{name}' is not one Precogly has; stored as "
        f"'{default}' and kept for export."
    )
    return default, _custom_type(raw, name)


def _keep_custom_type(row, kept) -> None:
    if kept is not None:
        keep(row, "custom_type", kept)
        row.save(update_fields=["format_metadata"])


def _import_zones(data: dict, blueprint, context) -> None:
    zones = dicts_in(data.get("zones"))
    created = []
    for zone_data in zones:
        label = label_of(zone_data, "zone")
        zone_type, kept = _spec_type(
            zone_data.get("type"), ZONE_TYPES, "trust", context, label, "Zone"
        )
        properties = read_properties(zone_data.get("properties"), PropertyOwner.ZONE)
        trust_level = properties.get("precogly:trust-level")
        if isinstance(trust_level, int) and not 0 <= trust_level <= 100:
            trust_level = None
        zone = Zone.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(zone_data),
            name=label,
            description=text_of(zone_data.get("description")),
            zone_type=zone_type,
            trust_level=trust_level if isinstance(trust_level, int) else None,
        )
        _keep_rest(zone, zone_data, "zone", context)
        _keep_custom_type(zone, kept)
        context.register(zone_data.get("refId"), "zone", zone)
        created.append((zone, zone_data))
        context.count("zones")
    for zone, zone_data in created:
        parent_ref = zone_data.get("parent")
        if not parent_ref:
            continue
        parent = context.resolve(parent_ref, "zone")
        if parent is None or parent.blueprint_id != blueprint.id:
            context.warn(
                f"Zone '{zone.name}': parent '{parent_ref}' is not a zone of this "
                "blueprint; the zone was imported without a parent."
            )
            continue
        zone.parent = parent
        zone.save(update_fields=["parent"])


def _crossing_fields(boundary_data: dict, context, label: str) -> dict:
    """The crossing requirement and session management fields of a boundary.

    A list that mixes ``none`` with other values, or a malformed object, is
    stored empty and warned about (M15); the original is not kept because the
    row has nothing to attach it to that export would read.
    """
    requirements = boundary_data.get("crossingRequirements")
    requirements = requirements if isinstance(requirements, dict) else {}
    fields = {}
    for key, field in (
        ("authentication", "authentication"),
        ("authorization", "authorization"),
    ):
        try:
            fields[field] = clean_type_list(requirements.get(key), field=field)
        except ValueError as error:
            context.warn(f"Boundary '{label}': {error} Stored empty.")
            fields[field] = []
    for key, field in (
        ("dataValidation", "data_validation"),
        ("dataTransformation", "data_transformation"),
        ("logging", "logging"),
        ("monitoring", "monitoring"),
    ):
        fields[field] = bool(requirements.get(key, False))
    fields["rate_limit"] = text_of(requirements.get("rateLimit"))[:255]
    try:
        fields["protocols"] = clean_type_list(
            requirements.get("protocols"), field="protocols"
        )
    except ValueError as error:
        context.warn(f"Boundary '{label}': {error} Stored empty.")
        fields["protocols"] = []
    try:
        fields["session_management"] = clean_session_management(
            boundary_data.get("sessionManagement")
        )
    except ValueError as error:
        context.warn(f"Boundary '{label}': {error} Session management stored empty.")
        fields["session_management"] = {}
    return fields


def _import_boundaries(data: dict, blueprint, context) -> None:
    for boundary_data in dicts_in(data.get("boundaries")):
        zone_refs = refs_in(boundary_data.get("zones"))
        zones = [context.resolve(ref, "zone") for ref in zone_refs]
        zones = [z for z in zones if z is not None and z.blueprint_id == blueprint.id]
        label = label_of(boundary_data, "boundary")
        if len(zones) < 2:
            context.warn(
                f"Boundary '{label}' does not join two zones of this blueprint "
                "and was skipped. Its zones must name the refIds of two zones "
                "in the same blueprint."
            )
            continue
        if len(zone_refs) > 2:
            context.warn(
                f"Boundary '{label}' joins {len(zone_refs)} zones; Precogly keeps "
                "the first two and writes the rest back on export."
            )
        boundary_type, kept = _spec_type(
            boundary_data.get("type"),
            BOUNDARY_TYPES,
            "trust",
            context,
            label,
            "Boundary",
        )
        boundary = Boundary.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(boundary_data),
            zone_a=zones[0],
            zone_b=zones[1],
            label=text_of(boundary_data.get("name"), 255),
            boundary_type=boundary_type,
            **_crossing_fields(boundary_data, context, label),
        )
        _keep_rest(boundary, boundary_data, "boundary", context)
        _keep_custom_type(boundary, kept)
        if len(zone_refs) > 2:
            keep(boundary, "extra_zones", zone_refs[2:])
            boundary.save(update_fields=["format_metadata"])
        context.register(boundary_data.get("refId"), "boundary", boundary)
        context.count("boundaries")


def _zone_for(data: dict, blueprint, context, label: str):
    zone_ref = data.get("zone")
    if not zone_ref:
        return None
    zone = context.resolve(zone_ref, "zone")
    if zone is None or zone.blueprint_id != blueprint.id:
        context.warn(
            f"'{label}': zone '{zone_ref}' was not found; left without a zone."
        )
        return None
    return zone


def _library_fields(properties: dict, context, label: str) -> dict:
    """The library link and the copies a component carries. The copies in the
    file win: they are what the exporting model had."""
    fields = {
        "component_type": text_of(properties.get("precogly:component-type"), 100),
        "provider": text_of(properties.get("precogly:provider"), 100),
    }
    named = json_items(properties, "precogly:library-component")
    library = context.library_entry(
        ComponentLibrary, named[0] if named else None, label
    )
    if library is not None:
        fields["component_library"] = library
        for key in ("component_type", "provider"):
            fields[key] = fields[key] or getattr(library, key) or ""
    return fields


def _link_parents(data: dict, blueprint, context) -> None:
    """``precogly:parent`` refs, applied once every component of the blueprint exists."""
    for key, owner in (
        ("assets", PropertyOwner.ASSET),
        ("dataStores", PropertyOwner.ASSET),
    ):
        for entry in dicts_in(data.get(key)):
            parent_ref = read_properties(entry.get("properties"), owner).get(
                "precogly:parent"
            )
            if not parent_ref:
                continue
            component = context.resolve(entry.get("refId"), "asset", "datastore")
            parent = context.resolve(parent_ref, "asset", "datastore")
            if component is None:
                continue
            if (
                parent is None
                or parent.blueprint_id != blueprint.id
                or parent == component
            ):
                context.warn(
                    f"'{component.name}': parent '{parent_ref}' is not a component of "
                    "this blueprint; imported without a parent."
                )
                continue
            component.parent_component = parent
            component.save(update_fields=["parent_component"])


def _import_assets(data: dict, blueprint, context) -> None:
    for asset_data in dicts_in(data.get("assets")):
        # An asset can stand for a component or a party declared elsewhere.
        declared = context.declared_components.get(asset_data.get("componentRef"), {})
        named = {
            "name": declared.get("name")
            or context.party_name(context.party_of(asset_data.get("partyRef"))),
            "description": declared.get("description"),
            **{key: value for key, value in asset_data.items() if value},
        }
        label = label_of(named, "asset")
        properties = read_properties(asset_data.get("properties"), PropertyOwner.ASSET)
        category = properties.get("precogly:category")
        if category not in VALID_CATEGORIES:
            category = ASSET_TYPE_TO_CATEGORY.get(
                type_name(asset_data.get("type")), DEFAULT_CATEGORY
            )
        kind_name = type_name(asset_data.get("type"))
        kind, kept = (kind_name, None) if kind_name in ASSET_TYPES else ("", None)
        if kind_name and kind_name not in ASSET_TYPES:
            kept = _custom_type(asset_data.get("type"), kind_name)
            context.warn(
                f"Asset '{label}': type '{kind_name}' is not a CycloneDX asset type; "
                "the kind derives from the category and the type is kept for export."
            )
        component = OrgsystemComponent.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(asset_data),
            name=label,
            description=text_of(named.get("description")),
            category=category,
            kind=kind,
            actor_type=text_of(properties.get("precogly:actor-type"))[:20],
            data_sensitivity_level=text_of(properties.get("precogly:data-sensitivity"))[
                :20
            ],
            zone=_zone_for(asset_data, blueprint, context, label),
            **_library_fields(properties, context, label),
        )
        import_references(
            "component",
            component,
            read_references(asset_data, PropertyOwner.ASSET),
            context,
            f"Asset '{label}'",
        )
        _keep_rest(component, asset_data, "asset", context)
        _keep_custom_type(component, kept)
        ref_kind = "datastore" if category == "datastore" else "asset"
        context.register(asset_data.get("refId"), ref_kind, component)
        context.register(asset_data.get("componentRef"), ref_kind, component)
        context.count("components")


def _data_store_type(store_data: dict, properties: dict) -> str:
    own = properties.get("precogly:data-store-type")
    if own:
        return str(own)[:20]
    raw = store_data.get("type")
    name = type_name(raw)
    if isinstance(raw, dict):
        return "" if name == "unspecified" else name[:20]
    return SPEC_TO_DATA_STORE_TYPE.get(name, name)[:20]


def _import_data_stores(data: dict, blueprint, context) -> None:
    for store_data in dicts_in(data.get("dataStores")):
        label = label_of(store_data, "data store")
        properties = read_properties(
            store_data.get("properties"), PropertyOwner.DATA_STORE
        )
        properties.update(
            read_properties(store_data.get("properties"), PropertyOwner.ASSET)
        )
        component = OrgsystemComponent.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(store_data),
            name=label,
            description=text_of(store_data.get("description")),
            category="datastore",
            data_store_type=_data_store_type(store_data, properties),
            data_sensitivity_level=text_of(properties.get("precogly:data-sensitivity"))[
                :20
            ],
            zone=_zone_for(store_data, blueprint, context, label),
            **_library_fields(
                {**properties, "precogly:provider": store_data.get("vendor")},
                context,
                label,
            ),
        )
        import_references(
            "component",
            component,
            read_references(store_data, PropertyOwner.DATA_STORE),
            context,
            f"Data store '{label}'",
        )
        _keep_rest(component, store_data, "data-store", context)
        context.register(store_data.get("refId"), "datastore", component)
        context.count("components")


def _classification(dataset_data: dict) -> str:
    for profile in dicts_in(dataset_data.get("dataProfiles")):
        if profile.get("classification"):
            return type_name(profile["classification"])[:100]
    return ""


def _import_data_sets(data: dict, blueprint, context) -> None:
    for dataset_data in dicts_in(data.get("dataSets")):
        label = label_of(dataset_data, "data set")
        regulations = []
        for profile in dicts_in(dataset_data.get("dataProfiles")):
            regulations.extend(refs_in(profile.get("regulations")))
        properties = read_properties(
            dataset_data.get("properties"), PropertyOwner.DATA_SET
        )
        needs = {}
        for key in ("confidentiality", "integrity", "availability"):
            value = properties.get(f"precogly:{key}")
            if value in DataAsset.Sensitivity.values:
                needs[key] = value
            elif value:
                context.warn(
                    f"Data set '{label}': {key} '{value}' is not low, medium or high."
                )
        tags = json_items(properties, "precogly:data-sensitivity-tags")
        data_asset = DataAsset.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(dataset_data),
            name=label,
            description=text_of(dataset_data.get("description")),
            classification=_classification(dataset_data),
            compliance_tags=regulations,
            data_sensitivity=[str(t) for t in tags],
            **needs,
        )
        _keep_rest(data_asset, dataset_data, "data-set", context)
        context.register(dataset_data.get("refId"), "dataset", data_asset)
        for profile in dicts_in(dataset_data.get("dataProfiles")):
            if profile.get("refId"):
                context.register(profile["refId"], "profile", data_asset)
        context.count("data_assets")
        details = {
            detail.get("dataStore"): detail
            for detail in json_items(properties, "precogly:placements")
            if isinstance(detail, dict)
        }
        for placement in dicts_in(dataset_data.get("placements")):
            store = context.resolve(placement.get("dataStore"), "datastore")
            if store is None or store.blueprint_id != blueprint.id:
                context.warn(
                    f"Data set '{label}': placement on '{placement.get('dataStore')}' "
                    "points at no data store of this blueprint and was skipped."
                )
                continue
            detail = details.get(placement.get("dataStore"), {})
            data_state = detail.get("dataState")
            if data_state not in ComponentDataAsset.DataState.values:
                data_state = ComponentDataAsset.DataState.AT_REST
            ComponentDataAsset.objects.get_or_create(
                component=store,
                data_asset=data_asset,
                defaults={
                    "data_state": data_state,
                    "volume": text_of(detail.get("volume"))[:100],
                    "encrypted": bool(placement.get("encrypted", False)),
                },
            )

    # A data store may also list its data sets directly.
    for store_data in dicts_in(data.get("dataStores")):
        store = context.resolve(store_data.get("refId"), "datastore")
        if store is None:
            continue
        for dataset_ref in refs_in(store_data.get("dataSets")):
            data_asset = context.resolve(dataset_ref, "dataset")
            if data_asset is None:
                context.warn(
                    f"Data store '{store.name}': data set '{dataset_ref}' was not found."
                )
                continue
            ComponentDataAsset.objects.get_or_create(
                component=store,
                data_asset=data_asset,
                defaults={"data_state": ComponentDataAsset.DataState.AT_REST},
            )


def _import_actors(data: dict, blueprint, context) -> None:
    """Note the blueprint's actors; what each becomes is decided later.

    An actor that is an end of a flow becomes an external actor component
    (``_component_for_actor``); one a scenario cites, or whose party is an
    attacker, becomes a persona (the threats importer); the rest are kept on
    the blueprint and written back.
    """
    kept = []
    for actor_data in dicts_in(data.get("actors")):
        ref_id = actor_data.get("refId")
        if not isinstance(ref_id, str) or not ref_id:
            continue
        entry = {"blueprint": blueprint, "data": actor_data}
        context.actors[ref_id] = entry
        context.register(ref_id, "actor", entry)
        if is_valid_property("blueprint", "blueprint", "actors", [actor_data]):
            kept.append(actor_data)
    if kept:
        keep(blueprint, "actors", kept)
        blueprint.save(update_fields=["format_metadata"])


def _component_for_actor(ref, blueprint, context):
    """An actor used as a flow end becomes an external actor component (M10)."""
    entry = context.resolve(ref, "actor")
    if entry is None:
        return None
    actor_data = entry["data"]
    party = context.party_of(actor_data.get("party"))
    is_system = "system" in party or "organization" in party
    label = text_of(
        context.party_name(party) or actor_data.get("description") or ref, 255
    )
    component = OrgsystemComponent.objects.create(
        blueprint=entry["blueprint"],
        ref_id=context.ref_for(actor_data),
        name=label,
        category="external_system_actor" if is_system else "external_human_actor",
        zone=_zone_for(actor_data, entry["blueprint"], context, label),
    )
    context.replace(ref, "asset", component)
    context.count("components")
    return component


def _flow_end(ref, blueprint, context):
    end = context.resolve(ref, "asset", "datastore")
    if end is None:
        end = _component_for_actor(ref, blueprint, context)
    return end


def _import_flows(data: dict, blueprint, context) -> None:
    for flow_data in dicts_in(data.get("flows")):
        label = label_of(flow_data, "flow")
        source = _flow_end(flow_data.get("source"), blueprint, context)
        destination = _flow_end(flow_data.get("destination"), blueprint, context)
        ends = [end for end in (source, destination) if end is not None]
        if len(ends) < 2 or any(end.blueprint_id != blueprint.id for end in ends):
            context.warn(
                f"Flow '{label}' was skipped: its source or destination is not a "
                "component of this blueprint. Point both at the refId of an asset "
                "or data store in the same blueprint."
            )
            continue
        protocols = refs_in(flow_data.get("protocols"))
        flow_type, kept = _spec_type(
            flow_data.get("type"), FLOW_TYPES, "data", context, label, "Flow"
        )
        lists = {}
        for key in ("authentication", "authorization"):
            try:
                lists[key] = clean_type_list(flow_data.get(key), field=key)
            except ValueError as error:
                context.warn(f"Flow '{label}': {error} Stored empty.")
                lists[key] = []
        properties = read_properties(flow_data.get("properties"), PropertyOwner.FLOW)
        port = properties.get("precogly:port")
        classification = [
            str(tag)
            for value in properties.get("precogly:data-classification", [])
            for tag in (value if isinstance(value, list) else [value])
        ]
        flow = Flow.objects.create(
            blueprint=blueprint,
            ref_id=context.ref_for(flow_data),
            source_component=source,
            dest_component=destination,
            label=text_of(flow_data.get("name"))[:255],
            description=text_of(flow_data.get("description")),
            flow_type=flow_type,
            protocol=text_of(protocols[0], 50) if protocols else "",
            port=port if isinstance(port, int) and not isinstance(port, bool) else None,
            encrypted=(
                flow_data["encrypted"]
                if isinstance(flow_data.get("encrypted"), bool)
                else None
            ),
            authentication=lists["authentication"],
            authorization=lists["authorization"],
            has_sensitive_data=bool(
                properties.get("precogly:has-sensitive-data", False)
            ),
            data_classification=classification,
        )
        _keep_rest(flow, flow_data, "flow", context)
        _keep_custom_type(flow, kept)
        context.register(flow_data.get("refId"), "flow", flow)
        context.count("flows")
        _link_flow_data(flow, flow_data, properties, blueprint, context, label)


_FLOW_DATA_FIELDS = {
    "protectionMethod": "protection_method",
    "encryptionType": "encryption_type",
    "format": "format",
    "sensitivityOverride": "sensitivity_override",
}


def _link_flow_data(flow, flow_data: dict, properties: dict, blueprint, context, label):
    """The data sets a flow carries: profile refs, with ``precogly:flow-data`` details."""
    details = {
        detail.get("dataSet"): detail
        for detail in json_items(properties, "precogly:flow-data")
        if isinstance(detail, dict)
    }
    inline = []
    for entry in dicts_in(flow_data.get("dataProfiles")):
        ref = entry.get("ref")
        if not isinstance(ref, str):
            inline.append(entry)
            continue
        data_asset = context.resolve(ref, "profile")
        if data_asset is None or data_asset.blueprint_id != blueprint.id:
            context.warn(
                f"Flow '{label}': data profile '{ref}' is not a data set of this "
                "blueprint; the link was skipped."
            )
            continue
        detail = details.get(data_asset.ref_id, {})
        fields = {
            field: text_of(detail.get(key), 50)
            for key, field in _FLOW_DATA_FIELDS.items()
        }
        if fields["protection_method"] not in ("", *FlowAsset.ProtectionMethod.values):
            context.warn(
                f"Flow '{label}': protection method '{fields['protection_method']}' "
                "is not one of ours; left empty."
            )
            fields["protection_method"] = ""
        fields["sensitivity_override"] = fields["sensitivity_override"][:20]
        FlowAsset.objects.get_or_create(
            flow=flow, data_asset=data_asset, defaults=fields
        )
    if inline and is_valid_property("blueprint", "flow", "dataProfiles", inline):
        keep(flow, "inline_data_profiles", inline)
        flow.save(update_fields=["format_metadata"])
        context.warn(
            f"Flow '{label}': {len(inline)} inline data profile(s) are kept for export "
            "but not linked to a data set."
        )


def _import_scope(data: dict, blueprint, context) -> None:
    scope = as_dict(data.get("scope"))
    for ref in refs_in(scope.get("excludedComponents")):
        component = context.resolve(ref, "asset", "datastore")
        if component is None:
            context.warn(f"Scope: excluded component '{ref}' was not found; skipped.")
            continue
        OutOfScopeItem.objects.create(blueprint=blueprint, name=component.name)
        context.count("out_of_scope_items")
    unknown = {
        key: value
        for key, value in scope.items()
        if key not in ("name", "description", "excludedComponents", "properties")
        and is_valid_property("blueprint", "scope", key, value)
    }
    if unknown:
        keep(blueprint, "scope_passthrough", unknown)
        blueprint.save(update_fields=["format_metadata"])
    properties = read_properties(scope.get("properties"), PropertyOwner.SCOPE)
    for item in properties.get("precogly:out-of-scope", []):
        if not isinstance(item, dict) or not item.get("name"):
            continue
        OutOfScopeItem.objects.create(
            blueprint=blueprint,
            name=text_of(item["name"], 255),
            reason=text_of(item.get("reason")),
        )
        context.count("out_of_scope_items")


def _decode_canvas(attachment: dict):
    content = attachment.get("content")
    if not isinstance(content, str):
        return None
    try:
        if attachment.get("encoding") == "base64":
            content = base64.b64decode(content).decode("utf-8")
        return json.loads(content)
    except (ValueError, TypeError):
        return None


def _remap_canvas(canvas: dict, blueprint, context) -> dict:
    """Point node and edge ids at the rows this import created, by refId.

    When the canvas and the blueprint disagree on a name, the blueprint wins
    and the correction is warned.
    """
    for node in canvas.get("nodes", []):
        data = node.setdefault("data", {})
        ref = data.pop("ref_id", None)
        row = context.resolve(ref) if ref else None
        if isinstance(row, OrgsystemComponent) and row.blueprint_id == blueprint.id:
            data["component_id"] = row.id
            if data.get("label") not in (None, row.name):
                context.warn(
                    f"Canvas node '{data.get('label')}' renamed to '{row.name}' to "
                    "match the blueprint."
                )
                data["label"] = row.name
        elif isinstance(row, Zone) and row.blueprint_id == blueprint.id:
            data["trust_zone_id"] = row.id
            if data.get("label") not in (None, row.name):
                context.warn(
                    f"Canvas zone '{data.get('label')}' renamed to '{row.name}' to "
                    "match the blueprint."
                )
                data["label"] = row.name
        else:
            data.pop("component_id", None)
            data.pop("trust_zone_id", None)
        data.pop("orgsystem_id", None)
    for edge in canvas.get("edges", []):
        data = edge.setdefault("data", {})
        ref = data.pop("ref_id", None)
        row = context.resolve(ref) if ref else None
        if isinstance(row, Flow) and row.blueprint_id == blueprint.id:
            data["dataflow_id"] = row.id
        elif isinstance(row, Boundary) and row.blueprint_id == blueprint.id:
            data["trust_boundary_id"] = row.id
        else:
            data.pop("dataflow_id", None)
            data.pop("trust_boundary_id", None)
    return canvas


def _import_visualizations(data: dict, blueprint, context) -> None:
    passthrough = []
    for visualization in dicts_in(data.get("visualizations")):
        attachment = as_dict(visualization.get("attachment"))
        if attachment.get("mediaType") != PRECOGLY_DFD_MEDIA_TYPE:
            passthrough.append(visualization)
            continue
        canvas = _decode_canvas(attachment)
        if not isinstance(canvas, dict):
            context.warn(
                f"Visualization '{label_of(visualization, 'diagram')}' carries a "
                "Precogly canvas that could not be decoded; skipped."
            )
            continue
        properties = read_properties(
            visualization.get("properties"), PropertyOwner.VISUALIZATION
        )
        diagram_type = properties.get("precogly:diagram-type") or "level1"
        if diagram_type not in DFD.DiagramType.values:
            diagram_type = "level1"
        is_primary = bool(properties.get("precogly:primary", False))
        if is_primary and blueprint.dfds.filter(is_primary=True).exists():
            is_primary = False
        dfd = DFD.objects.create(
            blueprint=blueprint,
            name=label_of(visualization, "Diagram"),
            diagram_type=diagram_type,
            is_primary=is_primary,
            canvas_data=_remap_canvas(normalize_canvas(canvas), blueprint, context),
        )
        context.register(visualization.get("refId"), "visualization", dfd)
        context.count("diagrams")
    if blueprint.dfds.exists() and not blueprint.dfds.filter(is_primary=True).exists():
        first = blueprint.dfds.order_by("id").first()
        first.is_primary = True
        first.save(update_fields=["is_primary"])
    kept = [
        entry
        for entry in passthrough
        if is_valid_property("blueprint", "blueprint", "visualizations", [entry])
    ]
    if kept:
        keep(blueprint, "visualizations", kept)
        blueprint.save(update_fields=["format_metadata"])
        context.warn(
            f"{len(kept)} visualization(s) are not Precogly canvases; "
            "kept for export, not shown."
        )


def generate_missing_canvases(threat_model, context) -> None:
    """A blueprint with no Precogly canvas gets one drawn from its rows.

    Runs after the whole document is in, so assets that stood for other models
    (and were turned into relationships) are not drawn.
    """
    for blueprint in threat_model.blueprints.order_by("id"):
        if blueprint.dfds.exists():
            continue
        DFD.objects.create(
            blueprint=blueprint,
            name=blueprint.name,
            diagram_type="level1",
            is_primary=True,
            canvas_data=build_canvas(blueprint),
        )
        context.count("diagrams_generated")


def import_blueprint(data: dict, threat_model, context, *, is_first: bool) -> Blueprint:
    blueprint = _blueprint_row(data, threat_model, context, is_first)
    _import_zones(data, blueprint, context)
    _import_boundaries(data, blueprint, context)
    _import_assets(data, blueprint, context)
    _import_data_stores(data, blueprint, context)
    _link_parents(data, blueprint, context)
    _import_data_sets(data, blueprint, context)
    _import_actors(data, blueprint, context)
    _import_flows(data, blueprint, context)
    _import_scope(data, blueprint, context)
    _import_visualizations(data, blueprint, context)
    import_assumptions(data, blueprint, context)
    update_crosses_boundary(blueprint)
    return blueprint
