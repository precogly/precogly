"""The computed answers: verified, met, exposed, residual risk.

Defined once, in the database views of the ``computed_status`` migration, and
read here by every page, API call, report and export. Nothing is stored.
"""

import math
from dataclasses import dataclass
from datetime import datetime

from django.db import connection
from django.db.models.expressions import RawSQL

VERIFIED, FAILING = "verified", "failing"
NOT_CHECKED, NOT_APPLICABLE = "not-checked", "not-applicable"
MET, NO_CONTROL = "met", "no-control"


def _rows(sql: str, parameters: list) -> list[tuple]:
    with connection.cursor() as cursor:
        cursor.execute(sql, parameters)
        return cursor.fetchall()


@dataclass(frozen=True)
class ControlState:
    verification: str
    passed_at: datetime | None
    share: float


def control_states(control_ids) -> dict[int, ControlState]:
    """The verification of each control, and how far it lowers a likelihood."""
    return {
        control_id: ControlState(verification, passed_at, float(share))
        for control_id, verification, passed_at, share in _rows(
            "SELECT state.control_id, state.verification, state.passed_at, share.share "
            "FROM status_control state "
            "JOIN status_control_share share ON share.control_id = state.control_id "
            "WHERE state.control_id = ANY (%s)",
            [list(control_ids)],
        )
    }


def controls_available_to(item_id):
    """The ids of the item's own and inherited controls, without the ones it
    opted out of, for ``filter(pk__in=...)``."""
    return RawSQL(
        "SELECT control_id FROM status_available_control WHERE item_id = %s", [item_id]
    )


@dataclass(frozen=True)
class RequirementState:
    item_id: int
    requirement_id: int
    status: str
    opted_out: bool


def requirement_states(item_ids) -> list[RequirementState]:
    """Every requirement that applies to each item, with its status there."""
    return [
        RequirementState(*row)
        for row in _rows(
            "SELECT item_id, requirement_id, status, opted_out "
            "FROM status_requirements(%s::bigint[]) ORDER BY item_id, requirement_id",
            [list(item_ids)],
        )
    ]


def applicable_requirement_ids(item_id) -> set[int]:
    return {
        requirement_id
        for (requirement_id,) in _rows(
            "SELECT requirement_id "
            "FROM status_applicable_requirements(ARRAY[%s]::bigint[])",
            [item_id],
        )
    }


def applicable_requirement_keys(item_id) -> set[str]:
    """``StandardRequirement.same_key`` of what applies to an item."""
    return {
        same_key
        for (same_key,) in _rows(
            "SELECT keys.same_key "
            "FROM status_applicable_requirements(ARRAY[%s]::bigint[]) applies "
            "JOIN status_requirement_key keys "
            "  ON keys.requirement_id = applies.requirement_id",
            [item_id],
        )
    }


def same_requirement_ids(requirement_ids) -> dict[int, set[int]]:
    """Each requirement with its twins in other versions of its framework."""
    found: dict[int, set[int]] = {}
    for requirement_id, twin_id in _rows(
        "SELECT mine.requirement_id, twin.requirement_id "
        "FROM status_requirement_key mine "
        "JOIN status_requirement_key twin ON twin.same_key = mine.same_key "
        "WHERE mine.requirement_id = ANY (%s)",
        [list(requirement_ids)],
    ):
        found.setdefault(requirement_id, set()).add(twin_id)
    return found


def threat_statuses(threat_ids) -> dict[int, str | None]:
    """Exposed, being addressed or mitigated. None for a threat set aside."""
    return dict(
        _rows(
            "SELECT threat_id, status FROM status_threat WHERE threat_id = ANY (%s)",
            [list(threat_ids)],
        )
    )


def threat_status_expression():
    """The status of the threat of the outer query, for ``annotate``."""
    return RawSQL(
        "(SELECT status_threat.status FROM status_threat "
        "WHERE status_threat.threat_id = threats_instancethreat.id)",
        [],
    )


def risk_shares(risk_ids) -> dict[int, float]:
    """How far the weakest control that counts lowers each risk's likelihood."""
    return {
        risk_id: float(share)
        for risk_id, share in _rows(
            "SELECT risk_id, share FROM status_risk_share WHERE risk_id = ANY (%s)",
            [list(risk_ids)],
        )
    }


def residual_likelihood(likelihood: int, share: float) -> int:
    """Rounded half up, and never below 1. The impact stays."""
    return max(1, math.floor(likelihood * (1 - share) + 0.5 + 1e-9))


def items_that_count(item_id) -> list[int]:
    """The item and those below it, for figures that roll up.

    An item that only groups others, with no threat model or control of its own,
    is left out: it would show every requirement as "No control".
    """
    return [
        found_id
        for (found_id,) in _rows(
            """
            SELECT line.item_id FROM status_item_ancestor line
            WHERE line.ancestor_id = %s AND (
                NOT EXISTS (SELECT 1 FROM systems_portfolioitem child
                            WHERE child.parent_id = line.item_id)
                OR EXISTS (SELECT 1 FROM controls_control control
                           WHERE control.portfolio_item_id = line.item_id)
                OR EXISTS (SELECT 1 FROM threat_models_threatmodel model
                           WHERE model.portfolio_item_id = line.item_id
                             AND model.retired_at IS NULL))
            ORDER BY line.item_id
            """,
            [item_id],
        )
    ]


@dataclass(frozen=True)
class RequirementControl:
    """A control linked to a requirement that applies to an item."""

    item_id: int
    requirement_id: int
    link_id: int
    control_id: int
    linked_on_id: int
    from_threat: bool
    counts: bool


def requirement_controls(item_ids) -> list[RequirementControl]:
    """The controls behind each requirement of each item, also the ones linked
    to the same requirement in another version of its framework. ``counts`` is
    false for a control the item opted out of, no longer inherits, or that is
    only recommended, rejected or decommissioned."""
    return [
        RequirementControl(*row)
        for row in _rows(
            """
            SELECT applies.item_id, applies.requirement_id, link.id, link.control_id,
                   link.portfolio_item_id, link.from_threat,
                   available.control_id IS NOT NULL
                   AND control.status NOT IN
                       ('recommended', 'rejected', 'decommissioned')
            FROM status_applicable_requirements(%s::bigint[]) applies
            JOIN status_requirement_key mine
              ON mine.requirement_id = applies.requirement_id
            JOIN status_requirement_key twin ON twin.same_key = mine.same_key
            JOIN controls_controlrequirement link
              ON link.requirement_id = twin.requirement_id
            JOIN status_item_ancestor line
              ON line.item_id = applies.item_id
             AND line.ancestor_id = link.portfolio_item_id
            JOIN controls_control control ON control.id = link.control_id
            LEFT JOIN status_available_control available
              ON available.item_id = applies.item_id
             AND available.control_id = link.control_id
            ORDER BY applies.item_id, applies.requirement_id, control.number
            """,
            [list(item_ids)],
        )
    ]


def ancestor_ids_of(item_ids) -> set[int]:
    """The items and every item above them."""
    return {
        ancestor_id
        for (ancestor_id,) in _rows(
            "SELECT DISTINCT ancestor_id FROM status_item_ancestor "
            "WHERE item_id = ANY (%s)",
            [list(item_ids)],
        )
    }
