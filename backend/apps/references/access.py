"""Who sees and changes external references: whoever sees or changes the record
they are on."""

from django.db.models import Q
from rest_framework.exceptions import NotFound, PermissionDenied

from apps.core.permissions import refuse_app, refuse_retired, require_any_level
from apps.core.scope import portfolio_item_id_of
from apps.organizations.access import NOT_FOUND_MESSAGE, is_admin, levels_by_item
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.trees import unit_ids_of

from .models import ExternalReference

# Write on any of these areas is enough, as it is for the record itself.
WRITE_AREAS = {
    "requirement": (Area.VERIFICATIONS,),
    "control": (Area.THREAT_MODELS, Area.VERIFICATIONS),
    "threat": (Area.THREAT_MODELS,),
    "risk": (Area.RISK_ASSESSMENTS,),
    "component": (Area.THREAT_MODELS,),
}


def visible_references(user, *, as_admin=False):
    """Those on records the person can read. ``as_admin`` adds every portfolio
    item, for an Admin who edits items in Settings. An Admin always sees all OUs."""
    from apps.controls.status import ancestor_ids_of
    from apps.threat_models.models import ThreatModel

    levels = levels_by_item(user)

    def items_with(*areas) -> set[int]:
        return {
            item_id
            for item_id, row in levels.items()
            if any(row.on(area) >= AccessLevel.READ for area in areas)
        }

    models = ThreatModel.objects.visible_to(user)
    items = (
        Q(portfolio_item__isnull=False)
        if as_admin and is_admin(user)
        else Q(portfolio_item__in=list(levels))
    )
    units = (
        Q(org_unit__isnull=False)
        if is_admin(user)
        else Q(org_unit__in=unit_ids_of(user))
    )
    # Controls and requirements also show on the items below their own.
    return ExternalReference.objects.filter(
        items
        | units
        | Q(
            requirement__portfolio_item__in=ancestor_ids_of(
                items_with(*WRITE_AREAS["requirement"])
            )
        )
        | Q(
            control__portfolio_item__in=ancestor_ids_of(
                items_with(*WRITE_AREAS["control"])
            )
        )
        | Q(threat__threat_model__in=models)
        | Q(component__blueprint__threat_model__in=models)
        | Q(risk__portfolio_item__in=items_with(*WRITE_AREAS["risk"]))
    )


def require_write(request, record_field: str, record) -> None:
    """The same rule as for editing the record."""
    user = request.user
    if record_field == "org_unit":
        _require_admin(request, can_see=record.pk in unit_ids_of(user))
        return
    item_id = portfolio_item_id_of(record)
    if record_field == "portfolio_item":
        _require_admin(request, can_see=item_id in levels_by_item(user))
        return
    require_any_level(user, WRITE_AREAS[record_field], item_id, AccessLevel.WRITE)
    if record_field in ("threat", "component"):
        refuse_retired(record)


def _require_admin(request, *, can_see: bool) -> None:
    """Items and OUs are edited in Settings, by an Admin in the browser."""
    if not is_admin(request.user):
        if not can_see:
            raise NotFound(NOT_FOUND_MESSAGE)
        raise PermissionDenied("This needs the Admin setting.")
    refuse_app(request)
