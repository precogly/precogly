"""
Core models - base classes and shared models.
"""

import uuid

from django.conf import settings
from django.db import models


def new_ref_id() -> str:
    """A CycloneDX refId for something made in Precogly. Imported ones are kept."""
    return str(uuid.uuid4())


class RefIdModel(models.Model):
    """Something exported to CycloneDX, with the refId it has in every file."""

    ref_id = models.CharField(max_length=255, default=new_ref_id, db_index=True)

    class Meta:
        abstract = True


class TimestampedModel(models.Model):
    """Abstract base model with created/updated timestamps."""

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class OwnedModel(models.Model):
    """Something a person owns, or a name such as "Platform team". Never both."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="owned_%(class)ss",
    )
    owner_name = models.CharField(
        max_length=255, blank=True, default="", help_text="An owner who is not a user"
    )

    class Meta:
        abstract = True
        constraints = [
            models.CheckConstraint(
                condition=models.Q(owner__isnull=True) | models.Q(owner_name=""),
                name="%(app_label)s_%(class)s_one_owner",
            )
        ]


class ApprovalMethod(models.TextChoices):
    """How an approval was given, so an auditor can see who was involved."""

    SECOND_PERSON = "second-person", "Second person"
    SELF = "self", "Self-approved"
    ADMIN_OVERRIDE = "admin-override", "Admin override"


class ApprovalModel(models.Model):
    """A decision that someone submits and someone approves."""

    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="submitted_%(class)ss",
    )
    submitted_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="decided_%(class)ss",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    approval_method = models.CharField(
        max_length=20, choices=ApprovalMethod.choices, blank=True, default=""
    )
    override_reason = models.TextField(blank=True, default="")
    decision_comment = models.TextField(blank=True, default="")

    class Meta:
        abstract = True


def exactly_one_set(field_names) -> models.Q:
    """A condition: one of these foreign keys is set, and the others are empty."""
    condition = models.Q()
    for chosen in field_names:
        clause = models.Q()
        for name in field_names:
            clause &= models.Q(**{f"{name}__isnull": name != chosen})
        condition |= clause
    return condition
