"""Versions of a threat model: freezing, signing, reviewing, comparing.

The working copy is always open. Signing freezes its CycloneDX document as the
next version, and a signed version never changes. With "Team attests" one click
makes a version. With "Security approves" a frozen copy waits for approval.

Every way in locks the model's state row first, as adding to the change log
does, so a version includes exactly the changes logged before it.
"""

from django.core.cache import cache
from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.organizations.access import approve_as, require_level
from apps.organizations.models import AccessLevel, Organization
from apps.organizations.presets import Area

from .compare import compare_documents, content_digest
from .models import (
    ThreatModelChange,
    ThreatModelState,
    ThreatModelVersion,
    VersionReview,
)
from .overview import ModelFacts, checks, set_aside_table
from .tmbom import export_threat_model, sign_document

State = ThreatModelVersion.State


def working_document(threat_model, *, check=False) -> dict:
    """The CycloneDX document of the working copy. Checked only when it is
    about to be stored or handed out."""
    return export_threat_model(threat_model, check=check)


def last_change_id(threat_model_id) -> int | None:
    return ThreatModelChange.objects.filter(threat_model_id=threat_model_id).aggregate(
        latest=Max("pk")
    )["latest"]


def _working_digest(threat_model) -> str:
    """The digest of the working copy. Every change is logged, so it holds
    until the log grows."""
    key = f"threat-model-digest:{threat_model.pk}:{last_change_id(threat_model.pk)}"
    digest = cache.get(key)
    if digest is None:
        digest = content_digest(working_document(threat_model))
        cache.set(key, digest, timeout=24 * 60 * 60)
    return digest


def needs_approval() -> bool:
    return (
        Organization.objects.values_list("threat_model_signoff", flat=True).get()
        == Organization.ThreatModelSignoff.SECURITY_APPROVES
    )


# ---------------------------------------------------------------------------
# Where a model stands
# ---------------------------------------------------------------------------


def _version_line(version) -> dict:
    return {
        "id": version.pk,
        "number": version.number,
        "state": version.state,
        "signed_at": version.signed_at,
        "signed_by": _name(version.signed_by),
        "submitted_at": version.submitted_at,
        "submitted_by": _name(version.submitted_by),
    }


def _name(person) -> str | None:
    return (person.name or person.email) if person is not None else None


def sign_off_summaries(threat_models) -> dict[int, dict]:
    """``draft``, ``attested``, ``approved``, ``in-review`` or
    ``changes-requested`` for each model, with its last signed version and what
    changed since."""
    threat_models = list(threat_models)
    versions: dict[int, list] = {model.pk: [] for model in threat_models}
    for version in (
        ThreatModelVersion.objects.filter(threat_model__in=threat_models)
        .exclude(state=State.REPLACED)
        .select_related("signed_by", "submitted_by")
        .defer("document")
        .prefetch_related("reviews__reviewer")
        .order_by("-pk")
    ):
        versions[version.threat_model_id].append(version)
    summaries = {}
    for threat_model in threat_models:
        rows = versions[threat_model.pk]
        signed = next((row for row in rows if row.is_signed), None)
        latest = rows[0] if rows else None
        changes = 0
        if signed is not None:
            changes = ThreatModelChange.objects.filter(
                threat_model=threat_model,
                kind=ThreatModelChange.Kind.CHANGE,
                pk__gt=signed.last_change_id or 0,
            ).count()
        # Undone changes, and progress on a control, leave the content the same.
        changed = bool(changes) and _working_digest(threat_model) != (
            signed.content_digest
        )
        review = signed.reviews.all()[::-1][:1] if signed is not None else []
        summaries[threat_model.pk] = {
            "state": latest.state if latest is not None else "draft",
            "changed_since": changed,
            "changes_since": changes if changed else 0,
            "last_version": _version_line(signed) if signed is not None else None,
            "waiting_version": _version_line(latest)
            if latest is not None and not latest.is_signed
            else None,
            "last_review": {
                "kind": review[0].kind,
                "reviewer": _name(review[0].reviewer),
                "reviewed_at": review[0].created_at,
            }
            if review
            else None,
        }
    return summaries


def before_signing(threat_model) -> dict:
    """What the "Attest as v4" and "Submit for review" pages show."""
    facts = ModelFacts(threat_model)
    last = _last_signed(threat_model)
    return {
        "next_number": _next_number(threat_model),
        "needs_approval": needs_approval(),
        "last_version": _version_line(last) if last is not None else None,
        "changes": compare_documents(
            last.document if last is not None else None, working_document(threat_model)
        ),
        "checks": checks(facts),
        "set_aside": set_aside_table(facts),
    }


def _last_signed(threat_model):
    return (
        threat_model.versions.filter(state__in=ThreatModelVersion.SIGNED_STATES)
        .select_related("signed_by", "submitted_by")
        .first()
    )


def _next_number(threat_model) -> int:
    highest = threat_model.versions.aggregate(highest=Max("number"))["highest"]
    return (highest or 0) + 1


# ---------------------------------------------------------------------------
# Making a version
# ---------------------------------------------------------------------------


def _only_in_the_browser(actor) -> None:
    """A version is a person's statement, so an app can't make one."""
    if not actor.is_web:
        raise PermissionDenied(
            "A version is a person's statement about the system. Open the threat "
            "model in Precogly to sign it."
        )


def _lock(threat_model) -> None:
    ThreatModelState.objects.select_for_update().get(threat_model=threat_model)


def _freeze(threat_model, **values) -> ThreatModelVersion:
    blocking = [
        row for row in checks(ModelFacts(threat_model)) if row["effect"] == "blocks"
    ]
    if blocking:
        names = ", ".join(
            threat["display_number"] for row in blocking for threat in row["threats"]
        )
        raise ValidationError(f"Give the reason for setting these aside: {names}.")
    document = working_document(threat_model, check=True)
    return ThreatModelVersion(
        threat_model=threat_model,
        document=document,
        content_digest=content_digest(document),
        last_change_id=last_change_id(threat_model.pk),
        **values,
    )


def _sign(version) -> None:
    """Who signed it, and when, go into the frozen document."""
    sign_document(
        version.document,
        number=version.number,
        signed_by=version.signed_by,
        signed_at=version.signed_at,
    )


@transaction.atomic
def attest(threat_model, actor, *, note="") -> ThreatModelVersion:
    """Freeze the working copy as the next version."""
    _only_in_the_browser(actor)
    if needs_approval():
        raise ValidationError(
            "Your organization asks for approval. Submit the threat model for review."
        )
    _lock(threat_model)
    version = _freeze(
        threat_model,
        state=State.ATTESTED,
        number=_next_number(threat_model),
        note=note,
        signed_by=actor.user,
        signed_at=timezone.now(),
        sign_method=ThreatModelVersion.SignMethod.ATTESTED,
    )
    _sign(version)
    version.save()
    return version


@transaction.atomic
def submit(threat_model, actor, *, note="") -> ThreatModelVersion:
    """Freeze a copy for approval. It replaces one that is still waiting."""
    _only_in_the_browser(actor)
    if not needs_approval():
        raise ValidationError(
            "Your organization doesn't ask for approval. Attest the threat model."
        )
    _lock(threat_model)
    version = _freeze(
        threat_model,
        state=State.IN_REVIEW,
        note=note,
        submitted_by=actor.user,
        submitted_at=timezone.now(),
    )
    threat_model.versions.filter(state=State.IN_REVIEW).update(state=State.REPLACED)
    version.save()
    return version


def _waiting(version) -> ThreatModelVersion:
    _lock(version.threat_model)
    version = ThreatModelVersion.objects.select_for_update().get(pk=version.pk)
    if version.state != State.IN_REVIEW:
        raise ValidationError("This copy is not in review any more.")
    return version


@transaction.atomic
def approve(version, actor, *, override_reason="", comment="") -> ThreatModelVersion:
    _only_in_the_browser(actor)
    version = _waiting(version)
    given = approve_as(
        actor.user,
        Area.THREAT_MODELS,
        version.threat_model.portfolio_item_id,
        submitted_by_id=version.submitted_by_id,
        override_reason=override_reason,
    )
    version.state = State.APPROVED
    version.number = _next_number(version.threat_model)
    version.signed_by = actor.user
    version.signed_at = timezone.now()
    version.sign_method = given["approval_method"]
    version.override_reason = given["override_reason"]
    _sign(version)
    version.save()
    if comment.strip():
        VersionReview.objects.create(
            version=version,
            reviewer=actor.user,
            kind=VersionReview.Kind.COMMENT,
            comment=comment.strip(),
        )
    return version


@transaction.atomic
def request_changes(version, actor, comment) -> ThreatModelVersion:
    require_level(
        actor.user,
        Area.THREAT_MODELS,
        version.threat_model.portfolio_item_id,
        AccessLevel.APPROVE,
    )
    if not comment.strip():
        raise ValidationError({"comment": "Say what has to change."})
    version = _waiting(version)
    version.state = State.CHANGES_REQUESTED
    version.save(update_fields=["state", "updated_at"])
    VersionReview.objects.create(
        version=version,
        reviewer=actor.user,
        kind=VersionReview.Kind.CHANGES_REQUESTED,
        comment=comment.strip(),
    )
    return version


def mark_reviewed(version, actor, kind, comment="") -> VersionReview:
    """Someone with Approve looked at a signed version. It stays as it is."""
    require_level(
        actor.user,
        Area.THREAT_MODELS,
        version.threat_model.portfolio_item_id,
        AccessLevel.APPROVE,
    )
    if not version.is_signed:
        raise ValidationError("Only a signed version can be reviewed.")
    if kind not in (
        VersionReview.Kind.NO_CONCERNS,
        VersionReview.Kind.CHANGES_SUGGESTED,
    ):
        raise ValidationError({"kind": "Choose no-concerns or changes-suggested."})
    if kind == VersionReview.Kind.CHANGES_SUGGESTED and not comment.strip():
        raise ValidationError({"comment": "Say which changes you suggest."})
    return VersionReview.objects.create(
        version=version, reviewer=actor.user, kind=kind, comment=comment.strip()
    )


def compare_with(version, other) -> dict:
    """What changed from ``version`` to ``other`` (None: the working copy)."""
    after = (
        other.document if other is not None else working_document(version.threat_model)
    )
    return compare_documents(version.document, after)
