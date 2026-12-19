"""
Audit events in OCSF, recorded in the database and written to the `audit` log.

Each event is stored as an `AuditEvent` row, which the application queries, and
logged as one JSON line, which a log shipper forwards to a SIEM. Both carry the
same OCSF dict, built in one place by `emit` so that every event has the same
actor, source and time fields whichever code raised it.
"""

import json
import logging
from enum import IntEnum, StrEnum

from django.utils import timezone

from apps.audit.models import AuditEvent

logger = logging.getLogger("audit")

# Sent as `metadata.version`. The field names and enums in this module were
# checked against https://schema.ocsf.io/api/1.1.0/classes/authentication.
#
# 1.1.0 rather than the latest because consumers pin old versions: Google
# SecOps parses only 1.0.0-rc.3 and 1.1.0, and AWS Security Lake accepts custom
# sources up to 1.3. If an event needs a field 1.1.0 lacks, 1.3.0 is the
# highest version that keeps Security Lake.
OCSF_VERSION = "1.1.0"


class EventClass(IntEnum):
    AUTHENTICATION = 3002


class AuthenticationActivity(IntEnum):
    LOGON = 1
    LOGOFF = 2


class Status(IntEnum):
    SUCCESS = 1
    FAILURE = 2


class Severity(IntEnum):
    INFORMATIONAL = 1


class EventCode(StrEnum):
    """Precogly's name for an event, sent as `metadata.event_code`.

    The OCSF class and activity say what kind of event it is; the code says
    which of Precogly's events it is. A wrong password on the OAuth consent
    page and one on the login form are both an OCSF failed logon, so only the
    code tells them apart. The outcome is in `status_id`, not the code.
    """

    LOGIN = "user.login"
    LOGOUT = "user.logout"
    OAUTH_CONSENT_VERIFY = "oauth.consent.verify_password"


def client_ip(request):
    """Return the address the request came from, or None without a request."""
    if request is None:
        return None
    # TODO(AlvinKuruvilla): behind the bundled nginx this is nginx's address
    # for every request. Read X-Forwarded-For, trusting a configured number of
    # proxy hops, before any detection groups events by source address.
    return request.META.get("REMOTE_ADDR") or None


def emit(
    request,
    event_class,
    activity_id,
    status_id,
    *,
    event_code,
    user=None,
    user_name="",
    severity_id=Severity.INFORMATIONAL,
):
    """Record an audit event and log it as an OCSF JSON line.

    `request` may be None, in which case the event has no source address or
    user agent. `user_name` is the name as submitted; for a known user it
    defaults to their email, or their username if they have no email. The row
    is inserted in the caller's transaction: if that transaction rolls back
    the row is lost, though the log line is not.
    """
    now = timezone.now()

    # Failed logins carry only the submitted email. A detection that counts
    # attempts per account matches failures against successes by name, so a
    # known user is named by email too.
    if user is not None and not user_name:
        user_name = user.email or user.get_username()

    event_user = {"name": user_name}
    if user is not None:
        event_user["uid"] = str(user.pk)
        if user.email:
            event_user["email_addr"] = user.email

    # The OCSF event. OCSF derives two of its ids from the others:
    # class_uid is category_uid * 1000 plus the class's number within its
    # category, and type_uid is class_uid * 100 + activity_id.
    event = {
        "class_uid": event_class,
        "category_uid": event_class // 1000,
        "activity_id": activity_id,
        "type_uid": event_class * 100 + activity_id,
        "status_id": status_id,
        "severity_id": severity_id,
        "time": int(now.timestamp() * 1000),
        "user": event_user,
        "metadata": {
            "version": OCSF_VERSION,
            "event_code": event_code,
            "product": {"name": "Precogly", "vendor_name": "Precogly"},
        },
        # Authentication requires `service` or `dst_endpoint`, naming what
        # was logged in to.
        "service": {"name": "Precogly"},
    }

    src_ip = client_ip(request)
    if src_ip is not None:
        event["src_endpoint"] = {"ip": src_ip}
    user_agent = request.META.get("HTTP_USER_AGENT") if request is not None else None
    if user_agent:
        event["http_request"] = {"user_agent": user_agent}

    # Insert before logging, so a failed insert raises before anything is
    # shipped. A later rollback of the caller's transaction still leaves the
    # log line without a row.
    record = AuditEvent.objects.create(
        time=now,
        class_uid=event_class,
        activity_id=activity_id,
        status_id=status_id,
        user=user,
        user_name=user_name,
        src_ip=src_ip,
        event=event,
    )
    logger.info(json.dumps(event, separators=(",", ":")))
    return record
