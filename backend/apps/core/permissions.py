"""Permission classes.

Everything in a threat model, and every risk, control, requirement and plan,
belongs to a portfolio item. What a person may do with it is their level on
that item for one area (``apps.organizations.access``). Library content and
settings belong to the installation, and only Admins change them.

An authorized app never gets the Admin setting, whoever it acts for. It reads
text that others wrote, such as an imported file, and that text must not be able
to talk it into giving someone access.
"""

from rest_framework import permissions
from rest_framework.exceptions import NotFound, PermissionDenied

from apps.core.actors import is_through_app
from apps.core.scope import portfolio_item_id_of, threat_model_id_of
from apps.organizations.access import (
    NOT_FOUND_MESSAGE,
    is_admin,
    levels_by_item,
    require_level,
)
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area


def refuse_app(request) -> None:
    if is_through_app(request):
        raise PermissionDenied(
            "An app can't use the Admin setting. An Admin does this in Precogly itself."
        )


class IsAdmin(permissions.BasePermission):
    """Only Admins in the browser, for reading as well."""

    message = "This needs the Admin setting."

    def has_permission(self, request, view):
        refuse_app(request)
        return is_admin(request.user)


class IsAdminOrReadOnly(permissions.BasePermission):
    """Anyone signed in reads; only Admins in the browser change."""

    message = "This needs the Admin setting."

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return bool(request.user and request.user.is_authenticated)
        refuse_app(request)
        return is_admin(request.user)


class SignedInAndNoAppWrites(permissions.BasePermission):
    """Anyone signed in reads. A change is made in the browser only, and the view
    checks who may make it: that depends on the row."""

    def has_permission(self, request, view):
        if request.method not in permissions.SAFE_METHODS:
            refuse_app(request)
        return bool(request.user and request.user.is_authenticated)


def _highest_level(user, item_id, areas) -> int:
    levels = levels_by_item(user).get(item_id)
    if levels is None:
        return AccessLevel.INVISIBLE
    return max(levels.on(area) for area in areas)


def require_any_level(user, areas, item_id, minimum) -> None:
    """Raise unless the person has ``minimum`` on the item in one of the areas."""
    if len(areas) == 1:
        require_level(user, areas[0], item_id, minimum)
        return
    level = _highest_level(user, item_id, areas)
    if level < AccessLevel.READ:
        raise NotFound(NOT_FOUND_MESSAGE)
    if level < minimum:
        names = " or ".join(Area(area).label for area in areas)
        raise PermissionDenied(f"This needs {AccessLevel(minimum).label} on {names}.")


def refuse_retired(row) -> None:
    """A retired threat model is read-only, and so is everything in it."""
    from apps.threat_models.models import ThreatModel

    model_id = row.pk if isinstance(row, ThreatModel) else threat_model_id_of(row)
    if (
        model_id is not None
        and ThreatModel.objects.filter(pk=model_id, retired_at__isnull=False).exists()
    ):
        raise PermissionDenied("This threat model is retired, so it can't change.")


class HasItemAccess(permissions.BasePermission):
    """The person's level on the object's portfolio item.

    A view may set:

    - ``access_area``: the area it belongs to, Threat Models by default.
    - ``write_areas``: when Write on any one of several areas is enough.
    - ``approve_actions``: the actions that need Approve rather than Write.
    - ``retired_actions``: the actions a retired threat model still allows.
    """

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        item_id = portfolio_item_id_of(obj)
        area = getattr(view, "access_area", Area.THREAT_MODELS)
        if request.method in permissions.SAFE_METHODS:
            minimum, areas = AccessLevel.READ, (area,)
        elif getattr(view, "action", None) in getattr(view, "approve_actions", ()):
            minimum, areas = AccessLevel.APPROVE, (area,)
        else:
            minimum, areas = AccessLevel.WRITE, getattr(view, "write_areas", (area,))
        require_any_level(request.user, areas, item_id, minimum)
        if minimum > AccessLevel.READ and getattr(view, "action", None) not in getattr(
            view, "retired_actions", ()
        ):
            refuse_retired(obj)
        return True


def check_write_access(view, row):
    """Refuse a write that points at ``row`` unless the caller may write its item.

    Object permissions run only for rows that already exist, so an id sent in
    a request body (a threat model, a blueprint, a threat, a control, a
    component, a flow) is checked here instead. A row the caller can't see
    reads as missing (404); one they can only read is refused (403).
    """
    if portfolio_item_id_of(row) is None:
        raise NotFound(NOT_FOUND_MESSAGE)
    view.check_object_permissions(view.request, row)


class WritableParentsMixin:
    """Run ``check_write_access`` on every parent a create or update names.

    ``writable_parent_fields`` lists the serializer fields that point at a row
    of a portfolio item. Each one present in ``validated_data`` is checked
    before the row is saved, so neither a create nor a PATCH can attach a row
    to an item the caller cannot write.
    """

    writable_parent_fields = ()

    def check_writable_parents(self, serializer):
        for field_name in self.writable_parent_fields:
            row = serializer.validated_data.get(field_name)
            if row is not None:
                check_write_access(self, row)

    def perform_create(self, serializer):
        self.check_writable_parents(serializer)
        super().perform_create(serializer)

    def perform_update(self, serializer):
        self.check_writable_parents(serializer)
        super().perform_update(serializer)
