"""Adding, changing and removing external references."""

from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError

from apps.controls.activity import Kind, add_activity
from apps.core.scope import threat_model_id_of
from apps.threat_models.changes import mark_control_edited, mark_edited

from .models import UNIQUE_RECORD_FIELDS, ExternalReference

SAME_AS = ExternalReference.Relation.SAME_AS
# What a sync writes about itself. Changing it is not an edit of the record.
SYNC_FIELDS = {"last_synced_at"}


class AlreadyReferenced(APIException):
    """Another record is the same outside record already. Names it when the
    person may see it, so a repeated call finds what the first one made."""

    status_code = status.HTTP_409_CONFLICT

    def __init__(self, existing: ExternalReference, is_visible: bool):
        noun = noun_of(existing.record_field)
        article = "An" if noun[0] in "aeiouAEIOU" else "A"
        message = f"{article} {noun} here is already the same as {existing.label}."
        super().__init__(message)
        # Set directly: DRF would turn the id into a text.
        self.detail = {"detail": message}
        if is_visible:
            self.detail["existing"] = {
                "reference": existing.pk,
                "record_type": existing.record_field,
                "id": existing.record.pk,
                "ref_id": existing.record.ref_id,
            }


def noun_of(record_field: str) -> str:
    return "OU" if record_field == "org_unit" else record_field.replace("_", " ")


def find_same(record_field: str, source: str, external_id: str):
    """The reference that makes another record the same as this outside one."""
    if record_field not in UNIQUE_RECORD_FIELDS:
        return None
    return ExternalReference.objects.filter(
        relation=SAME_AS,
        source=source,
        external_id=external_id,
        **{f"{record_field}__isnull": False},
    ).first()


def _refuse_clash(reference: ExternalReference, user) -> None:
    from .access import visible_references

    record_field = reference.record_field
    if reference.relation == SAME_AS:
        existing = find_same(record_field, reference.source, reference.external_id)
        if existing is not None and existing.pk != reference.pk:
            raise AlreadyReferenced(
                existing, visible_references(user).filter(pk=existing.pk).exists()
            )
    twice = ExternalReference.objects.filter(
        **{record_field: reference.record},
        source=reference.source,
        external_id=reference.external_id,
    ).exclude(pk=reference.pk)
    if not reference.external_id:
        twice = twice.filter(url=reference.url)
    if twice.exists():
        raise ValidationError(
            f"This {noun_of(record_field)} already has a reference to {reference.label}."
        )


def save_reference(reference: ExternalReference, user) -> None:
    """Check the one-record rule and save, without telling anyone."""
    _refuse_clash(reference, user)
    try:
        with transaction.atomic():
            reference.save()
    except IntegrityError:
        # Someone else added the same one a moment ago.
        _refuse_clash(reference, user)
        raise


def _tell(reference: ExternalReference, actor, what: str) -> None:
    """The record changed: on its Activity list, and in its threat model."""
    record_field, record = reference.record_field, reference.record
    if record_field in ("control", "requirement", "risk"):
        text = f"External reference {what}: {reference.label}"
        add_activity(record, actor, Kind.EDITED, text=text)
    if record_field == "control":
        mark_control_edited(record)
    elif record_field in ("threat", "component"):
        mark_edited(threat_model_id_of(record))


@transaction.atomic
def add_reference(record_field: str, record, values: dict, actor) -> ExternalReference:
    if record_field == "requirement" and record.framework_id is not None:
        raise ValidationError(
            "A requirement set's own requirements can't have external references."
        )
    reference = ExternalReference(**{record_field: record}, **values)
    save_reference(reference, actor.user)
    _tell(reference, actor, "added")
    return reference


def add_references(record_field: str, record, rows: list[dict], actor) -> None:
    """The references given together with a new record. The caller's transaction
    takes the record back when one of them is refused."""
    for values in rows:
        add_reference(record_field, record, values, actor)


@transaction.atomic
def edit_reference(reference: ExternalReference, values: dict, actor) -> None:
    changed = {
        name for name, value in values.items() if value != getattr(reference, name)
    }
    for name in changed:
        setattr(reference, name, values[name])
    if not changed:
        return
    save_reference(reference, actor.user)
    if changed - SYNC_FIELDS:
        _tell(reference, actor, "changed")


@transaction.atomic
def remove_reference(reference: ExternalReference, actor) -> None:
    _tell(reference, actor, "removed")
    reference.delete()
