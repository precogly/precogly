"""Locks an account after too many wrong passwords, using django-axes.

The limits are the `AXES_*` settings. This module decides whose count a failure goes
to, and turns a lock into a 429 on API requests.
"""

import math

from axes.helpers import get_cool_off
from axes.models import AccessAttempt
from axes.signals import user_locked_out
from django.contrib.auth import get_user_model
from django.db.models import Max
from django.dispatch import receiver
from django.utils import timezone
from rest_framework.exceptions import Throttled
from rest_framework.request import Request


def account_key(user):
    """The name a user's failures are counted under."""
    return (user.email or user.get_username()).lower()


def credentials_key(request, credentials):
    """`AXES_USERNAME_CALLABLE`: the same key, from what was typed."""
    credentials = credentials or {}
    if email := credentials.get("email"):
        return email.lower()
    if username := credentials.get("username"):
        user = get_user_model().objects.filter(username=username).first()
        return account_key(user) if user else username.lower()
    return None


def seconds_until_unlocked(key):
    cool_off = get_cool_off()
    last_failure = AccessAttempt.objects.filter(username=key).aggregate(
        last=Max("attempt_time")
    )["last"]
    if last_failure is None:
        return 0
    return max(0, math.ceil((last_failure + cool_off - timezone.now()).total_seconds()))


@receiver(user_locked_out)
def answer_429(sender, request, username, **kwargs):
    # axes marks the request as locked for its middleware to answer, but on an API
    # request it marks DRF's wrapper, which the middleware never sees. Other requests
    # (Django admin) are left to the middleware: nothing there handles `Throttled`.
    if isinstance(request, Request):
        raise Throttled(wait=seconds_until_unlocked(username))
