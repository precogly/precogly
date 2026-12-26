"""The Activity list of controls, requirements, evidence and risks."""

from apps.core.actors import SYSTEM

from .models import ActivityEntry

Kind = ActivityEntry.Kind


def add_activity(subject, actor, kind, text="", details=None) -> ActivityEntry:
    """One row on the Activity list of ``subject``."""
    from apps.compliance.models import StandardRequirement
    from apps.risks.models import Risk

    from .models import Control, EvidenceRecord

    field = {
        Control: "control",
        StandardRequirement: "requirement",
        EvidenceRecord: "evidence",
        Risk: "risk",
    }[type(subject)]
    actor = actor or SYSTEM
    return ActivityEntry.objects.create(
        **{field: subject},
        actor=actor.user,
        client=actor.client,
        kind=kind,
        text=text,
        details=details or {},
    )


def _readable(value):
    if value is None or isinstance(value, (str, int, float, bool, list, dict)):
        return value
    return str(value)


def changed_values(before: dict, after) -> dict:
    """``{field: {"from": ..., "to": ...}}`` for the fields that changed."""
    return {
        name: {"from": _readable(old), "to": _readable(getattr(after, name))}
        for name, old in before.items()
        if old != getattr(after, name)
    }


def save_edits(subject, values: dict, actor, *, keep=()) -> dict:
    """Save edited fields and return what changed. Activity gets the fields in
    ``keep``: ratings and statuses, not rewording."""
    before = {name: getattr(subject, name) for name in values}
    for name, value in values.items():
        setattr(subject, name, value)
    changed = changed_values(before, subject)
    if changed:
        subject.save()
        kept = {name: change for name, change in changed.items() if name in keep}
        if kept:
            add_activity(subject, actor, Kind.EDITED, details=kept)
    return changed
