"""Who may do what on which portfolio item.

A person's level on an item, for one area: take the item and the items above
it; find the OUs with access to any of them (the owning OU, plus
``OrgUnitAccess``); take the person's memberships in those OUs or in any OU
above them, and what was shared with the person directly (``PersonAccess``); the
highest level wins. Every page, API call, MCP call and import
asks here.
"""

from dataclasses import replace

from django.db import connection
from django.db.models.expressions import RawSQL
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.core.models import ApprovalMethod

from .models import AccessChange, AccessLevel, Organization
from .presets import NO_ACCESS, Area, Levels

# One message for "missing" and "no access", so a link never confirms that
# something exists.
NOT_FOUND_MESSAGE = "This page doesn't exist, or you don't have access to it."


# The person's OUs with every OU below them, then the items those OUs own or
# were given with every item below them. Levels are carried down and the
# highest is kept.
_LEVELS_SQL = """
WITH RECURSIVE person_unit AS (
    SELECT org_unit_id AS unit_id, threat_models_level AS threat_models,
           risk_assessments_level AS risk_assessments,
           verifications_level AS verifications
    FROM organizations_membership WHERE user_id = %s
    UNION
    SELECT unit.id, above.threat_models, above.risk_assessments, above.verifications
    FROM person_unit above JOIN organizations_orgunit unit
      ON unit.parent_id = above.unit_id
), opened AS (
    SELECT item.id AS item_id, threat_models, risk_assessments, verifications
    FROM systems_portfolioitem item
    JOIN person_unit ON person_unit.unit_id = item.owning_org_unit_id
    UNION
    SELECT given.portfolio_item_id, threat_models, risk_assessments, verifications
    FROM systems_orgunitaccess given
    JOIN person_unit ON person_unit.unit_id = given.org_unit_id
    UNION
    SELECT portfolio_item_id, threat_models_level, risk_assessments_level,
           verifications_level
    FROM systems_personaccess WHERE user_id = %s
), reached AS (
    SELECT item_id, threat_models, risk_assessments, verifications FROM opened
    UNION
    SELECT item.id, above.threat_models, above.risk_assessments, above.verifications
    FROM reached above JOIN systems_portfolioitem item
      ON item.parent_id = above.item_id
)
"""


def risk_assessments_are_on() -> bool:
    return (
        Organization.objects.values_list("risk_assessments_enabled", flat=True).first()
        is not False
    )


def stored_levels_by_item(user) -> dict[int, Levels]:
    """As ``levels_by_item``, also with Risk Assessments switched off."""
    if not user or not user.is_authenticated:
        return {}
    with connection.cursor() as cursor:
        cursor.execute(
            _LEVELS_SQL  # noqa: S608 - no input in it
            + "SELECT item_id, max(threat_models), max(risk_assessments), "
            "max(verifications) FROM reached GROUP BY item_id",
            [user.pk, user.pk],
        )
        return {item_id: Levels(*levels) for item_id, *levels in cursor.fetchall()}


def levels_by_item(user) -> dict[int, Levels]:
    """Every item the person can reach, with their level per area on it."""
    levels = stored_levels_by_item(user)
    if not levels or risk_assessments_are_on():
        return levels
    return {
        item_id: replace(row, risk_assessments=AccessLevel.INVISIBLE)
        for item_id, row in levels.items()
    }


def level_on(user, area, item_id) -> int:
    """The person's level on one item, for one area. The one permission check."""
    if item_id is None:
        return AccessLevel.INVISIBLE
    return levels_by_item(user).get(item_id, NO_ACCESS).on(area)


def reachable_item_ids(user, area=None, minimum=AccessLevel.READ):
    """The ids of the items the person can reach, for ``filter(..., __in=...)``.

    With an ``area``, only those where their level is at least ``minimum``.
    Runs inside the query it is used in.
    """
    if not user or not user.is_authenticated:
        return []
    if area is None:
        condition = ""
    else:
        area = Area(area)
        if area == Area.RISK_ASSESSMENTS and not risk_assessments_are_on():
            return []
        condition = f"WHERE {area.value} >= {int(minimum)}"
    return RawSQL(  # noqa: S611 - the area and level are ours, the user is a parameter
        f"{_LEVELS_SQL} SELECT item_id FROM reached {condition}",  # noqa: S608
        [user.pk, user.pk],
    )


def is_admin(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and user.organization_memberships.filter(is_admin=True).exists()
    )


def require_level(user, area, item_id, minimum) -> int:
    """Raise unless the person has ``minimum`` on the item. Returns their level."""
    level = level_on(user, area, item_id)
    if level < AccessLevel.READ:
        raise NotFound(NOT_FOUND_MESSAGE)
    if level < minimum:
        raise PermissionDenied(
            f"This needs {AccessLevel(minimum).label} on {Area(area).label}."
        )
    return level


def approve_as(user, area, item_id, *, submitted_by_id, override_reason="") -> dict:
    """Check that the person may approve this, and say how the approval was given.

    The Second approver setting decides about the person's own submissions.
    Returns the values of ``approval_method`` and ``override_reason``.
    """
    require_level(user, area, item_id, AccessLevel.APPROVE)
    if submitted_by_id != user.pk:
        return {
            "approval_method": ApprovalMethod.SECOND_PERSON,
            "override_reason": "",
        }
    setting = Organization.objects.values_list("second_approver", flat=True).get()
    if setting == Organization.SecondApprover.OFF:
        return {"approval_method": ApprovalMethod.SELF, "override_reason": ""}
    if setting == Organization.SecondApprover.STRICT or not is_admin(user):
        raise PermissionDenied("You submitted this, so someone else has to approve it.")
    if not override_reason.strip():
        raise ValidationError(
            {
                "override_reason": "You submitted this yourself. As an Admin you can "
                "approve it with a reason."
            }
        )
    return {
        "approval_method": ApprovalMethod.ADMIN_OVERRIDE,
        "override_reason": override_reason.strip(),
    }


def people_who_reach(item):
    """The active people who can reach an item, for owner pickers."""
    from .models import User

    with connection.cursor() as cursor:
        cursor.execute(
            """
            WITH RECURSIVE line AS (
                SELECT id, parent_id, owning_org_unit_id FROM systems_portfolioitem
                WHERE id = %s
                UNION
                SELECT above.id, above.parent_id, above.owning_org_unit_id
                FROM systems_portfolioitem above JOIN line ON line.parent_id = above.id
            ), unit AS (
                SELECT ou.id, ou.parent_id FROM organizations_orgunit ou
                WHERE ou.id IN (SELECT owning_org_unit_id FROM line)
                   OR ou.id IN (SELECT org_unit_id FROM systems_orgunitaccess
                                WHERE portfolio_item_id IN (SELECT id FROM line))
                UNION
                SELECT above.id, above.parent_id
                FROM organizations_orgunit above JOIN unit ON unit.parent_id = above.id
            )
            SELECT user_id FROM organizations_membership
            WHERE org_unit_id IN (SELECT id FROM unit)
            UNION
            SELECT user_id FROM systems_personaccess
            WHERE portfolio_item_id IN (SELECT id FROM line)
            """,
            [item.pk],
        )
        user_ids = [user_id for (user_id,) in cursor.fetchall()]
    return User.objects.filter(id__in=user_ids, is_active=True).order_by(
        "name", "email"
    )


def record_access_change(
    kind, *, changed_by, person=None, org_unit=None, item=None, before=None, after=None
):
    """Add a row to the record of who changed access, settings or the portfolio."""
    return AccessChange.objects.create(
        organization=Organization.objects.get(),
        kind=kind,
        changed_by=changed_by,
        person=person,
        org_unit=org_unit,
        portfolio_item=item,
        before=before,
        after=after,
    )
