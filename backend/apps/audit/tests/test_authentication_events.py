"""Authentication audit events raised by the API login and logout."""

import json

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.audit.events import AuthenticationActivity, EventClass, Status
from apps.audit.models import AuditEvent

User = get_user_model()

LOGIN_URL = "/api/auth/login/"
LOGOUT_URL = "/api/auth/logout/"


class AuthenticationEventTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username="dana", email="dana@example.com", password="correct-horse-battery"
        )

    def setUp(self):
        self.client = APIClient()

    def test_failed_login_for_unknown_email_is_recorded_and_logged(self):
        # The brute-force detection counts these per submitted name, so the
        # name has to be recorded even when no account has it.
        with self.assertLogs("audit", level="INFO") as logs:
            response = self.client.post(
                LOGIN_URL,
                {"email": "nobody@example.com", "password": "guess"},
                format="json",
            )
        self.assertEqual(response.status_code, 400)

        record = AuditEvent.objects.get()
        self.assertEqual(record.activity_id, AuthenticationActivity.LOGON)
        self.assertEqual(record.status_id, Status.FAILURE)
        self.assertIsNone(record.user_id)
        self.assertEqual(record.user_name, "nobody@example.com")
        self.assertEqual(record.event["metadata"]["event_code"], "user.login")
        # The SIEM and the database must hold the same event.
        self.assertEqual(len(logs.records), 1)
        self.assertEqual(json.loads(logs.records[0].getMessage()), record.event)

    def test_successful_login_names_the_user_as_a_failed_login_would(self):
        # A successful API login is recorded only because dj-rest-auth's
        # SESSION_LOGIN, on by default, calls django.contrib.auth.login. It
        # must name the account by email, as a failure does, or a detection
        # cannot match a success to the failures before it.
        response = self.client.post(
            LOGIN_URL,
            {"email": "dana@example.com", "password": "correct-horse-battery"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        record = AuditEvent.objects.get()
        self.assertEqual(record.status_id, Status.SUCCESS)
        self.assertEqual(record.user_id, self.user.pk)
        self.assertEqual(record.user_name, "dana@example.com")

    def test_event_has_the_fields_ocsf_authentication_requires(self):
        self.client.post(
            LOGIN_URL, {"email": "dana@example.com", "password": "x"}, format="json"
        )

        event = AuditEvent.objects.get().event
        # Required in OCSF 1.10.0 Authentication with no profiles, plus one of
        # `service` or `dst_endpoint`.
        for field in (
            "activity_id",
            "category_uid",
            "class_uid",
            "metadata",
            "severity_id",
            "time",
            "type_uid",
            "user",
            "service",
        ):
            self.assertIn(field, event)
        self.assertEqual(event["category_uid"], 3)
        self.assertEqual(event["type_uid"], 300201)
        self.assertEqual(event["metadata"]["version"], "1.10.0")

    def test_api_logout_is_recorded(self):
        # dj-rest-auth passes Django's logout a DRF request, so the user must
        # be read from that request or the event has no user_id and user_name.
        self.client.force_authenticate(self.user)
        self.client.post(LOGOUT_URL)

        record = AuditEvent.objects.get()
        self.assertEqual(record.activity_id, AuthenticationActivity.LOGOFF)
        self.assertEqual(record.user_id, self.user.pk)

    def test_deleting_a_user_leaves_their_events_untouched(self):
        # Guards the foreign key's DO_NOTHING with no database constraint.
        # SET_NULL would UPDATE audit rows and CASCADE would DELETE them, and
        # an append-only database role refuses both, failing the deletion.
        self.client.post(
            LOGIN_URL,
            {"email": "dana@example.com", "password": "correct-horse-battery"},
            format="json",
        )
        user_pk = self.user.pk
        self.user.delete()

        record = AuditEvent.objects.get()
        self.assertEqual(record.user_id, user_pk)
        self.assertEqual(record.class_uid, EventClass.AUTHENTICATION)
        self.assertEqual(record.user_name, "dana@example.com")
