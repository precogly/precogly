"""
Authentication audit events, raised from Django's auth signals.

`AuditConfig.ready` connects these receivers. The API login, through
dj-rest-auth, and the admin login both authenticate through
`django.contrib.auth`, so its signals record them without code in either
view. The OAuth consent page checks the password with `check_password`,
which sends no signal, so that view emits its own event.
"""

from apps.audit.events import (
    AuthenticationActivity,
    EventClass,
    EventCode,
    Status,
    emit,
)


def record_logon(sender, request, user, **kwargs):
    emit(
        request,
        EventClass.AUTHENTICATION,
        AuthenticationActivity.LOGON,
        Status.SUCCESS,
        event_code=EventCode.LOGIN,
        user=user,
    )


def record_failed_logon(sender, credentials, request=None, **kwargs):
    # Django masks the password in `credentials`. The API submits an email
    # and the admin a username.
    user_name = credentials.get("email") or credentials.get("username") or ""
    emit(
        request,
        EventClass.AUTHENTICATION,
        AuthenticationActivity.LOGON,
        Status.FAILURE,
        event_code=EventCode.LOGIN,
        user_name=user_name,
    )


def record_logoff(sender, request, user, **kwargs):
    # `user` is None when the request was not authenticated.
    if user is None:
        return
    emit(
        request,
        EventClass.AUTHENTICATION,
        AuthenticationActivity.LOGOFF,
        Status.SUCCESS,
        event_code=EventCode.LOGOUT,
        user=user,
    )
