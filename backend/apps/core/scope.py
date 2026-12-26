"""Scope checks for ids a client can send.

Two questions, answered in one place so every serializer and service that
accepts an id asks them the same way: which threat model, and which portfolio
item, does this row belong to. Model-scoped rows reach their model through
``threat_model`` or ``blueprint.threat_model``; rows that hang off a component,
flow or threat go one hop further.
"""


def threat_model_id_of(row):
    """The id of the threat model ``row`` belongs to, or None."""
    if row is None:
        return None
    if getattr(row, "threat_model_id", None):
        return row.threat_model_id
    if getattr(row, "blueprint_id", None):
        return row.blueprint.threat_model_id
    for attribute in (
        "component",
        "flow",
        "threat",
        "link",
        "assumption",
        "version",
        "source_component",
        "source_threat_model",
        "dfd",
    ):
        if getattr(row, f"{attribute}_id", None):
            return threat_model_id_of(getattr(row, attribute))
    return None


def belongs_to_threat_model(row, threat_model) -> bool:
    """True when ``row`` is part of ``threat_model`` (an instance or an id)."""
    wanted = getattr(threat_model, "pk", threat_model)
    found = threat_model_id_of(row)
    return found is not None and wanted is not None and found == wanted


def portfolio_item_id_of(row):
    """The id of the portfolio item ``row`` belongs to, or None (library rows)."""
    from apps.systems.models import PortfolioItem

    if row is None:
        return None
    if isinstance(row, PortfolioItem):
        return row.pk
    # A component's own ``portfolio_item`` is the system it stands for, which
    # may be anywhere in the portfolio. It belongs to its threat model's item.
    if not getattr(row, "blueprint_id", None) and getattr(
        row, "portfolio_item_id", None
    ):
        return row.portfolio_item_id
    model_id = threat_model_id_of(row)
    if model_id is None:
        return None
    from apps.threat_models.models import ThreatModel

    return (
        ThreatModel.objects.filter(pk=model_id)
        .values_list("portfolio_item_id", flat=True)
        .first()
    )


def refuse_people_outside(attrs, item_id, *field_names):
    """Refuse an owner who can't reach the item.

    The response carries that person's email, so an unchecked id would let a
    caller read any email address.
    """
    from rest_framework import serializers

    from apps.organizations.access import people_who_reach
    from apps.systems.models import PortfolioItem

    for field_name in field_names:
        person = attrs.get(field_name)
        if person is None:
            continue
        item = PortfolioItem.objects.filter(pk=item_id).first()
        if item is None or not people_who_reach(item).filter(pk=person.pk).exists():
            raise serializers.ValidationError(
                {field_name: "This person can't reach this portfolio item."}
            )
