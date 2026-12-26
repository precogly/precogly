"""The change log of a threat model: who changed what, and through what.

Adding a row takes the lock on the model's state row, so two changes at the
same moment are logged one after the other, and signing a version sees all of
the changes it includes.
"""

from django.db import transaction

from apps.core.actors import SYSTEM, Actor, actor_of
from apps.core.scope import threat_model_id_of

from .models import ThreatModel, ThreatModelChange, ThreatModelState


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


def log_control_change(control, actor, summary) -> None:
    """A change to a shared control shows in every threat model that uses it."""
    for threat_model_id in (
        ThreatModel.objects.in_use()
        .filter(threats__control_links__control=control)
        .order_by("pk")
        .values_list("pk", flat=True)
        .distinct()
    ):
        log_change(
            threat_model_id,
            actor,
            summary,
            object_type="control",
            object_label=str(control),
        )


class LogsChangesMixin:
    """Write creates, edits and deletes of a view's rows to the change log.

    ``logged_as`` is what the log calls a row: "added the use case Pay by card".
    """

    logged_as = ""

    def _log(self, verb, row):
        label = str(row)
        log_change(
            threat_model_id_of(row),
            actor_of(self.request),
            f"{verb} the {self.logged_as} {label}",
            object_type=self.logged_as.replace(" ", "-"),
            object_label=label,
        )

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        self._log("added", serializer.instance)

    @transaction.atomic
    def perform_update(self, serializer):
        super().perform_update(serializer)
        self._log("edited", serializer.instance)

    @transaction.atomic
    def perform_destroy(self, instance):
        # First, while the row still leads to its threat model.
        self._log("deleted", instance)
        super().perform_destroy(instance)
