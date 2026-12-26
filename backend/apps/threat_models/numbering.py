"""Threat numbers: `T7`.

A number is handed out once, under a row lock on the model's state row, and
never used again: deleting `T4` leaves a gap. The database holds the integer;
serializers add the prefix.
"""

from django.db import transaction

from .models import ThreatModelState


def allocate_threat_numbers(threat_model_id, count: int = 1) -> list[int]:
    """Return ``count`` consecutive threat numbers and advance the counter."""
    if count < 1:
        return []
    with transaction.atomic():
        state = ThreatModelState.objects.select_for_update().get(
            threat_model_id=threat_model_id
        )
        first = state.next_threat_number
        state.next_threat_number = first + count
        state.save(update_fields=["next_threat_number", "updated_at"])
    return list(range(first, first + count))


def raise_threat_counter_to(threat_model_id, minimum_next: int) -> None:
    """Make sure the next number is at least ``minimum_next`` (import)."""
    ThreatModelState.objects.filter(
        threat_model_id=threat_model_id, next_threat_number__lt=minimum_next
    ).update(next_threat_number=minimum_next)
