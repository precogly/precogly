"""Who may give access, and how much.

An Admin gives anything to anyone. An OU admin looks after the people of their
OU and the OUs below it, and shares the items those OUs own. They give at most
their own levels, area by area, and can't raise their own. They also choose which
library packs apply to the items those OUs own.
"""

from functools import cached_property

from django.db import connection
from django.db.models import Q
from rest_framework import permissions
from rest_framework.exceptions import PermissionDenied

from apps.core.permissions import refuse_app

from .access import is_admin, stored_levels_by_item
from .models import AccessLevel, Membership, OrgUnit
from .presets import NO_ACCESS, Area, Levels

EVERY_LEVEL = Levels(AccessLevel.APPROVE, AccessLevel.APPROVE, AccessLevel.APPROVE)

_MANAGED_UNITS_SQL = """
WITH RECURSIVE person_unit AS (
    SELECT org_unit_id AS unit_id, threat_models_level AS threat_models,
           risk_assessments_level AS risk_assessments,
           verifications_level AS verifications, is_org_unit_admin AS manages
    FROM organizations_membership WHERE user_id = %s
    UNION
    SELECT unit.id, above.threat_models, above.risk_assessments,
           above.verifications, above.manages
    FROM person_unit above JOIN organizations_orgunit unit
      ON unit.parent_id = above.unit_id
)
SELECT unit_id, max(threat_models), max(risk_assessments), max(verifications)
FROM person_unit GROUP BY unit_id HAVING bool_or(manages)
"""


def _levels_in(fields) -> Levels:
    return Levels(**{area.value: fields[f"{area.value}_level"] for area in Area})


class Manager:
    """What one person may give to others. Made once per request."""

    def __init__(self, user):
        self.user = user
        self.is_admin = is_admin(user)

    @cached_property
    def units(self) -> dict[int, Levels]:
        """The OUs an OU admin looks after, with their own levels there."""
        if not self.user.is_authenticated:
            return {}
        with connection.cursor() as cursor:
            cursor.execute(_MANAGED_UNITS_SQL, [self.user.pk])
            return {unit_id: Levels(*levels) for unit_id, *levels in cursor.fetchall()}

    @cached_property
    def _item_levels(self) -> dict[int, Levels]:
        return stored_levels_by_item(self.user)

    @property
    def manages_people(self) -> bool:
        return self.is_admin or bool(self.units)

    def may_give_in(self, org_unit_id) -> Levels | None:
        """The most they may give in an OU. None when it isn't theirs to manage."""
        return EVERY_LEVEL if self.is_admin else self.units.get(org_unit_id)

    def may_share(self, item) -> Levels | None:
        """The most they may give on an item. None when they can't share it."""
        if self.is_admin:
            return EVERY_LEVEL
        if item.owning_org_unit_id not in self.units:
            return None
        return self._item_levels.get(item.pk, NO_ACCESS)

    def may_set_packs(self, item) -> bool:
        """Whether they choose what applies to an item: its packs, requirement
        sets and taxonomies. Decided by who owns it, as sharing is."""
        return self.is_admin or item.owning_org_unit_id in self.units

    def limit_of(self, invitation) -> Levels | None:
        if invitation.portfolio_item is not None:
            return self.may_share(invitation.portfolio_item)
        return self.may_give_in(invitation.org_unit_id)

    def in_reach(self, *, org_unit="", item="") -> Q:
        """A filter for rows that belong to their OUs, or to items those own.

        ``org_unit`` and ``item`` name the row's own fields.
        """
        if self.is_admin:
            return Q()
        condition = Q(pk__in=[])
        if org_unit:
            condition |= Q(**{f"{org_unit}__in": list(self.units)})
        if item:
            condition |= Q(**{f"{item}__owning_org_unit__in": list(self.units)})
        return condition

    def check_gives(self, limit, after, *, before=None, person=None) -> None:
        """Raise unless they may set these levels.

        Someone who has more already can keep it or be lowered, never raised.
        """
        if self.is_admin:
            return
        if limit is None:
            raise PermissionDenied("You don't manage access here.")
        if person is not None and person.pk == self.user.pk:
            limit = NO_ACCESS
        had = _levels_in(before) if before else NO_ACCESS
        wanted = _levels_in(after)
        for area in Area:
            if wanted.on(area) > max(limit.on(area), had.on(area)):
                if person is not None and person.pk == self.user.pk:
                    raise PermissionDenied("You can't raise your own access.")
                raise PermissionDenied(
                    f"On {area.label} you can give at most your own level, "
                    f"{AccessLevel(limit.on(area)).label}."
                )

    def holds(self, limit, fields) -> bool:
        """Whether these levels are within ``limit``."""
        return limit is not None and all(
            _levels_in(fields).on(area) <= limit.on(area) for area in Area
        )


def member_levels_by_unit(already_in) -> dict[int, Levels]:
    """The highest level each OU's members would bring to an item.

    Members of the OUs above count too. Those of the OUs in ``already_in``, or of
    any OU above one of them, don't: they have those levels on the item already.
    """
    highest = {}
    for unit_id, *levels in Membership.objects.values_list(
        "org_unit_id",
        "threat_models_level",
        "risk_assessments_level",
        "verifications_level",
    ):
        highest[unit_id] = _highest(highest.get(unit_id, NO_ACCESS), Levels(*levels))
    parents = dict(OrgUnit.objects.values_list("pk", "parent_id"))
    for unit_id in already_in:
        while unit_id is not None:
            highest.pop(unit_id, None)
            unit_id = parents[unit_id]
    found = {}
    for unit_id in parents:
        above, total = unit_id, NO_ACCESS
        while above is not None:
            total = _highest(total, highest.get(above, NO_ACCESS))
            above = parents[above]
        found[unit_id] = total
    return found


def _highest(first: Levels, second: Levels) -> Levels:
    return Levels(*(max(first.on(area), second.on(area)) for area in Area))


class ManagesAccess(permissions.BasePermission):
    """Admins and OU admins, in the browser only. The view limits which rows."""

    message = "This needs the Admin setting, or to be an admin of the OU."

    def has_permission(self, request, view):
        refuse_app(request)
        return bool(
            request.user
            and request.user.is_authenticated
            and Manager(request.user).manages_people
        )
