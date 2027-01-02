"""Control and requirement numbers: C9, R4.

Unique in the organization, handed out once under a row lock, and never used
again: deleting C4 leaves a gap.
"""

from django.db import transaction

from apps.organizations.models import OrganizationState


def _take(field: str, count: int) -> list[int]:
    with transaction.atomic():
        state = OrganizationState.objects.select_for_update().get()
        first = getattr(state, field)
        setattr(state, field, first + count)
        state.save(update_fields=[field])
    return list(range(first, first + count))


def next_control_number() -> int:
    return _take("next_control_number", 1)[0]


def next_requirement_number() -> int:
    return _take("next_requirement_number", 1)[0]
