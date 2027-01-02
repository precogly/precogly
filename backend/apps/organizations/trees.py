"""The rules both trees share: OUs and portfolio items.

A child's type comes later in the Admin's list than its parent's, or is the
same type if that can nest. Nothing sits below itself, and names are unique
among siblings (the database checks that one).
"""

from django.db import connection
from rest_framework.exceptions import ValidationError

from .models import Organization, OrgUnit


def lock_trees():
    """One change to a tree at a time, or two moves at once could make a loop."""
    return Organization.objects.select_for_update().first()


def ids_below(model, node_id) -> set[int]:
    """The node and every node under it."""
    return _walk(
        model, node_id, "child.parent_id = found.id", "child.id, child.parent_id"
    )


def unit_ids_of(user) -> set[int]:
    """The person's OUs and those below: the ones they see without being Admin."""
    visible = set()
    for unit_id in user.memberships.values_list("org_unit_id", flat=True):
        visible |= ids_below(OrgUnit, unit_id)
    return visible


def ids_above(model, node_id) -> set[int]:
    """The node and every node above it."""
    return _walk(
        model, node_id, "child.id = found.parent_id", "child.id, child.parent_id"
    )


def _walk(model, node_id, step, columns) -> set[int]:
    table = connection.ops.quote_name(model._meta.db_table)
    with connection.cursor() as cursor:
        cursor.execute(
            f"WITH RECURSIVE found AS (SELECT id, parent_id FROM {table} WHERE id = %s "  # noqa: S608
            f"UNION SELECT {columns} FROM {table} child JOIN found ON {step}) "
            "SELECT id FROM found",
            [node_id],
        )
        return {row_id for (row_id,) in cursor.fetchall()}


def path_to(node) -> list:
    """The nodes from the root down to ``node``, itself included."""
    model = type(node)
    by_id = model.objects.in_bulk(ids_above(model, node.pk))
    path, current = [], by_id.get(node.pk)
    while current is not None:
        path.append(current)
        current = by_id.get(current.parent_id)
    return path[::-1]


def _nearest_type(node):
    """The type of the node, or of the closest typed node above it."""
    for ancestor in reversed(path_to(node)):
        if ancestor.type_id:
            return ancestor.type
    return None


def check_place(model, *, parent, node_type, node=None):
    """Refuse a parent or type that breaks the tree's rules."""
    if parent is None:
        raise ValidationError({"parent": "Only the organization itself has no parent."})
    if node is not None and parent.pk in ids_below(model, node.pk):
        raise ValidationError({"parent": f"{node.name} can't be moved below itself."})
    if node_type is None:
        return
    above = _nearest_type(parent)
    _check_order(parent.name, above, node_type, "type")
    if node is None:
        return
    # What sits below moves along, or keeps its place when only the type changes.
    for child in _typed_children(model, node.pk):
        _check_order(node.name, node_type, child.type, "type")


def _typed_children(model, node_id):
    """The nearest typed nodes below a node, looking through untyped ones."""
    waiting, found = [node_id], []
    while waiting:
        children = model.objects.filter(parent_id__in=waiting).select_related("type")
        waiting = []
        for child in children:
            if child.type_id:
                found.append(child)
            else:
                waiting.append(child.pk)
    return found


def _check_order(parent_name, parent_type, child_type, field):
    if parent_type is None or parent_type.position < child_type.position:
        return
    if parent_type.pk == child_type.pk and child_type.can_nest:
        return
    raise ValidationError(
        {
            field: f"{child_type.name} can't sit under {parent_name} "
            f"({parent_type.name}). A lower level has to come later in the list of types."
        }
    )


def check_type_changes(model, type_model):
    """After types were reordered or changed: does the tree still follow them?"""
    for node in model.objects.filter(type__isnull=False).select_related("type"):
        if node.parent_id is None:
            continue
        parent = model.objects.get(pk=node.parent_id)
        _check_order(parent.name, _nearest_type(parent), node.type, "position")
