"""Main, retired, deleted: what happens to a threat model as a whole.

An item has one main model while it has any in use. A model with a signed
version is retired instead of deleted: read-only, and its threats count
nowhere, as if it were gone. Only an Admin can delete it.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.core.signed_records import deleting_signed_records
from apps.organizations.access import is_admin, record_access_change
from apps.organizations.models import AccessChange
from apps.threats.models import InstanceThreat
from apps.threats.services import requirements_left_by

from .changes import log_change
from .models import ThreatModel, ThreatModelVersion


def _others_in_use(threat_model):
    """The other models of the item, locked, so there is always one main."""
    rows = list(
        ThreatModel.objects.select_for_update()
        .filter(portfolio_item_id=threat_model.portfolio_item_id)
        .order_by("pk")
    )
    return [row for row in rows if row.pk != threat_model.pk and not row.is_retired]


def _next_main(threat_model, new_main_id):
    """The model that becomes main when this one goes, or None."""
    others = _others_in_use(threat_model)
    if not threat_model.is_main or not others:
        return None
    if len(others) == 1 and new_main_id is None:
        return others[0]
    for other in others:
        if str(other.pk) == str(new_main_id):
            return other
    raise ValidationError(
        {
            "new_main": "This is the main model. Pick the one that becomes main: "
            + ", ".join(f"{other.name} ({other.pk})" for other in others)
            + "."
        }
    )


def _set_main(threat_model) -> None:
    ThreatModel.objects.filter(pk=threat_model.pk).update(is_main=True)


def signed_versions(threat_model):
    return threat_model.versions.filter(state__in=ThreatModelVersion.SIGNED_STATES)


def may_delete(threat_model, actor) -> bool:
    """With a signed version, only an Admin in the browser may."""
    return not signed_versions(threat_model).exists() or (
        is_admin(actor.user) and not actor.through_app
    )


def _requirements_left(threat_model, what_happened) -> list[dict]:
    return requirements_left_by(
        InstanceThreat.objects.filter(threat_model=threat_model), what_happened
    )


@transaction.atomic
def make_main(threat_model) -> None:
    if threat_model.is_retired:
        raise ValidationError("A retired threat model can't be the main one.")
    _others_in_use(threat_model)
    ThreatModel.objects.filter(
        portfolio_item_id=threat_model.portfolio_item_id, is_main=True
    ).update(is_main=False)
    _set_main(threat_model)


@transaction.atomic
def retire(threat_model, actor, *, new_main_id=None) -> list[dict]:
    """Returns the requirements it leaves open, for a person to close."""
    if threat_model.is_retired:
        raise ValidationError("This threat model is already retired.")
    next_main = _next_main(threat_model, new_main_id)
    left = _requirements_left(threat_model, "retired with its threat model")
    log_change(
        threat_model.pk,
        actor,
        "retired the threat model",
        object_type="threat-model",
        object_label=threat_model.name,
    )
    threat_model.is_main = False
    threat_model.retired_at = timezone.now()
    threat_model.retired_by = actor.user
    threat_model.save(
        update_fields=["is_main", "retired_at", "retired_by", "updated_at"]
    )
    # A copy that waits for approval has nothing left to approve.
    threat_model.versions.filter(state=ThreatModelVersion.State.IN_REVIEW).update(
        state=ThreatModelVersion.State.REPLACED
    )
    if next_main is not None:
        _set_main(next_main)
    return left


@transaction.atomic
def bring_back(threat_model, actor) -> None:
    if not threat_model.is_retired:
        raise ValidationError("This threat model is not retired.")
    others = _others_in_use(threat_model)
    threat_model.retired_at = threat_model.retired_by = None
    threat_model.is_main = not any(other.is_main for other in others)
    threat_model.save(
        update_fields=["is_main", "retired_at", "retired_by", "updated_at"]
    )
    log_change(
        threat_model.pk,
        actor,
        "brought the threat model back",
        object_type="threat-model",
        object_label=threat_model.name,
    )


@transaction.atomic
def delete_model(threat_model, actor, *, new_main_id=None) -> list[dict]:
    """The item keeps every control. Returns the requirements left open.

    The change log goes with the model, so who deleted it is kept with the
    organization's record of changes.
    """
    next_main = _next_main(threat_model, new_main_id)
    if not may_delete(threat_model, actor):
        raise ValidationError(
            "This threat model has a signed version, so only an Admin can delete "
            "it. Retire it instead."
        )
    signed = signed_versions(threat_model).count()
    left = _requirements_left(threat_model, "deleted with its threat model")
    record_access_change(
        AccessChange.Kind.THREAT_MODEL,
        changed_by=actor.user,
        item=threat_model.portfolio_item,
        before={
            "name": threat_model.name,
            **({"signed_versions": signed} if signed else {}),
        },
    )
    if signed:
        with deleting_signed_records():
            threat_model.versions.all().delete()
    else:
        threat_model.versions.all().delete()
    threat_model.delete()
    if next_main is not None:
        _set_main(next_main)
    return left
