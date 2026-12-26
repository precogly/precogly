"""The project's DRF exception handler.

DRF turns its own exceptions into responses and leaves everything else as a
500. Service-layer errors that mean "this request is invalid" are mapped to
400 here, so a check that slipped past a serializer still answers as a bad
request rather than a server error (R11).
"""

from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler
from rest_framework.views import set_rollback


def exception_handler(exc, context):
    from apps.organizations.access import NOT_FOUND_MESSAGE
    from apps.threats.services import TargetError

    if isinstance(exc, TargetError):
        set_rollback()
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    if isinstance(exc, (Http404, NotFound)) and _is_plain(exc):
        # One message for "missing" and "no access", so a link never confirms
        # that something exists.
        exc = NotFound(NOT_FOUND_MESSAGE)
    return drf_exception_handler(exc, context)


def _is_plain(exc) -> bool:
    """A 404 nobody gave a message of its own."""
    return isinstance(exc, Http404) or exc.detail == NotFound.default_detail
