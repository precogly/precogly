"""The change log of a threat model: who decided what, and through what.

It keeps what someone may have to answer for later: threats and controls that
came, went or changed status, severities, decisions, notes, and what happened to
the model itself. Other edits, such as moving a component or rewording a threat,
only mark the model as edited: enough to see that it changed since a version,
which can be compared with it.

Both take the lock on the model's state row, so two changes at the same moment
come one after the other, and signing a version sees all of the changes it
includes.
"""

from django.db import transaction
from django.utils import timezone

from apps.core.actors import SYSTEM, Actor
from apps.core.scope import threat_model_id_of

from .models import ThreatModel, ThreatModelChange, ThreatModelState


@transaction.atomic
def mark_edited(threat_model_id) -> None:
    """The working copy changed in a way the change log doesn't keep."""
    ThreatModelState.objects.select_for_update().get(threat_model_id=threat_model_id)
    ThreatModel.objects.filter(pk=threat_model_id).update(updated_at=timezone.now())


@transaction.atomic
def log_change(
    threat_model_id,
    actor: Actor | None,
    summary: str,
    *,
    object_type: str = "",
    object_label: str = "",
    kind: str = ThreatModelChange.Kind.CHANGE,
) -> ThreatModelChange:
    actor = actor or SYSTEM
    ThreatModelState.objects.select_for_update().get(threat_model_id=threat_model_id)
    change = ThreatModelChange.objects.create(
        threat_model_id=threat_model_id,
        actor=actor.user,
        client=actor.client,
        kind=kind,
        summary=summary,
        object_type=object_type,
        object_label=object_label[:255],
    )
    ThreatModel.objects.filter(pk=threat_model_id).update(updated_at=change.created_at)
    return change


def _models_using(control):
    return (
        ThreatModel.objects.in_use()
        .filter(threats__control_links__control=control)
        .order_by("pk")
        .values_list("pk", flat=True)
        .distinct()
    )


def mark_control_edited(control) -> None:
    for threat_model_id in _models_using(control):
        mark_edited(threat_model_id)


def log_control_change(control, actor, summary) -> None:
    """A change to a shared control shows in every threat model that uses it."""
    for threat_model_id in _models_using(control):
        log_change(
            threat_model_id,
            actor,
            summary,
            object_type="control",
            object_label=str(control),
        )


class MarksEditsMixin:
    """Creates, edits and deletes of a view's rows count as edits of their
    threat model, without a line in its change log."""

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        mark_edited(threat_model_id_of(serializer.instance))

    @transaction.atomic
    def perform_update(self, serializer):
        super().perform_update(serializer)
        mark_edited(threat_model_id_of(serializer.instance))

    @transaction.atomic
    def perform_destroy(self, instance):
        # First, while the row still leads to its threat model.
        threat_model_id = threat_model_id_of(instance)
        super().perform_destroy(instance)
        mark_edited(threat_model_id)
