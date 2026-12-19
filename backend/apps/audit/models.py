"""
Audit events: security-relevant actions that change no row, such as logins.

Data changes are recorded separately, by row history. An `AuditEvent` holds the
OCSF event exactly as `apps.audit.events.emit` logged it, plus copies of the
fields a query filters on, as columns; `time`, `user` and `user_name` are indexed.
"""

from django.conf import settings
from django.db import models


class AuditEvent(models.Model):
    """One OCSF event, stored as written and never updated."""

    time = models.DateTimeField(db_index=True)
    class_uid = models.PositiveIntegerField()
    activity_id = models.PositiveSmallIntegerField()
    status_id = models.PositiveSmallIntegerField()

    # A plain foreign key would make deleting a user write to this table:
    # SET_NULL issues an UPDATE here, CASCADE a DELETE, PROTECT refuses the
    # deletion. The audit table is append-only, so none of those may happen.
    # With no database constraint, the id points at nothing once the user is
    # deleted, but `user_name` still records who it was.
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        on_delete=models.DO_NOTHING,
        db_constraint=False,
        related_name="+",
    )
    # The name as submitted. For a failed login it may belong to no account.
    user_name = models.CharField(max_length=254, blank=True)
    src_ip = models.GenericIPAddressField(null=True)

    event = models.JSONField()

    class Meta:
        indexes = [
            models.Index(fields=["user_name", "time"]),
        ]

    def __str__(self):
        return f"{self.time:%Y-%m-%dT%H:%M:%SZ} {self.class_uid}/{self.activity_id} {self.user_name}"
