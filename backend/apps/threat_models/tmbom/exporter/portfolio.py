"""The portfolio document: the organization's OUs and its portfolio items.

- Each OU is an organization in ``definitions.parties[]``, inside the one above
  it (``relations.parent``), with the role of its type.
- Each item is declared once in ``definitions.components[]``.
- The tree is in ``inventories[]``: one entry per item with children, with the
  item as subject and its children as components.
"""

from apps.organizations.models import OrganizationState, OrgUnit
from apps.systems.models import OrgUnitAccess, PortfolioItem

from ..external_references import write_references
from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry
from ..spec_values import custom_type
from ..validation import refuse_findings
from .document import new_document
from .identity import item_component, version_for
from .use_cases import unique

DEFAULT_ROLE = "Organizational unit"


def _unit(org_unit, refs) -> dict:
    role = org_unit.type.name if org_unit.type_id else DEFAULT_ROLE
    entry = {
        "refId": refs.ref(org_unit),
        "roles": [custom_type(role)],
        "organization": {"name": org_unit.name},
    }
    if org_unit.parent_id:
        entry["relations"] = {"parent": refs.ref(org_unit.parent)}
    return entry


def _item_properties(item, refs, access) -> list[dict]:
    ownership = {"owner": refs.ref(item.owning_org_unit)}
    if access:
        ownership["access"] = [refs.ref(org_unit) for org_unit in access]
    values = (
        ("precogly:ownership", ownership),
        ("precogly:item-type", item.type.name if item.type_id else ""),
        ("precogly:criticality", item.criticality),
        ("precogly:lifecycle-state", item.lifecycle_state),
        ("precogly:placed-on-market-on", item.placed_on_market_on),
        ("precogly:support-ends-on", item.support_ends_on),
        ("precogly:data-handled", item.data_handled),
        ("precogly:data-classification", item.data_classification),
    )
    return [
        make_property(name, PropertyOwner.ITEM, value)
        for name, value in values
        if value
    ]


def _item(item, refs, access) -> dict:
    entry = item_component(item, refs)
    if item.certifications:
        entry["certifications"] = unique(
            [{"standard": row["standard"]} for row in item.certifications]
        )
    if item.links:
        entry["externalReferences"] = [
            {"type": "other", "url": link["url"]}
            | ({"comment": link["label"]} if link.get("label") else {})
            for link in item.links
        ]
    entry["properties"] = _item_properties(item, refs, access)
    write_references(entry, item, PropertyOwner.ITEM)
    return entry


def _inventories(items, refs) -> list[dict]:
    children: dict[int, list] = {}
    for item in items:
        if item.parent_id:
            children.setdefault(item.parent_id, []).append(item)
    return [
        {
            "refId": refs.part(item, "inventory"),
            "subject": {"ref": refs.ref(item)},
            "components": [{"ref": refs.ref(child)} for child in children[item.pk]],
        }
        for item in items
        if item.pk in children
    ]


def export_portfolio(organization) -> dict:
    refs = RefRegistry()
    org_units = list(
        OrgUnit.objects.filter(organization=organization)
        .select_related("type", "parent")
        .order_by("pk")
    )
    items = list(
        PortfolioItem.objects.filter(organization=organization)
        .select_related("type", "owning_org_unit")
        .prefetch_related("external_references")
        .order_by("pk")
    )
    access: dict[int, list] = {}
    for row in OrgUnitAccess.objects.filter(
        portfolio_item__organization=organization
    ).select_related("org_unit"):
        access.setdefault(row.portfolio_item_id, []).append(row.org_unit)
    refs.claim(org_units)
    refs.claim(items)
    document = new_document(organization.portfolio_serial_number)
    document["definitions"] = {
        "parties": [_unit(org_unit, refs) for org_unit in org_units],
        "components": [_item(item, refs, access.get(item.pk)) for item in items],
    }
    inventories = _inventories(items, refs)
    if inventories:
        document["inventories"] = inventories
    refuse_findings(document)
    document["version"] = version_for(
        OrganizationState.objects.get(organization=organization), document
    )
    return document
