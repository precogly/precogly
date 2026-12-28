from datetime import timedelta

import pytest
from axes.models import AccessAttempt
from django.contrib.auth import get_user_model
from django.db.models import F
from django.test import TestCase

PASSWORD = "testpass123"
WRONG = "wrong"
EMAIL = "victim@test.org"


class TestLoginLockout(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(
            username="victim", email=EMAIL, password=PASSWORD
        )

    def login(self, email=EMAIL, password=WRONG, **headers):
        return self.client.post(
            "/api/auth/login/",
            {"email": email, "password": password},
            content_type="application/json",
            **headers,
        )

    def fail(self, times, **kwargs):
        return [self.login(**kwargs).status_code for _ in range(times)]

    def age_failures(self, **delta):
        AccessAttempt.objects.update(
            attempt_time=F("attempt_time") - timedelta(**delta)
        )

    def test_the_tenth_failure_locks_the_account(self):
        assert self.fail(10) == [400] * 9 + [429]
        # The right password is refused too, or a guesser would learn it.
        assert self.login(password=PASSWORD).status_code == 429

    def test_every_casing_of_an_email_shares_one_count(self):
        self.fail(5)
        self.fail(4, email="VICTIM@test.org")
        assert self.login("Victim@test.org").status_code == 429

    def test_an_unknown_email_locks_the_same_way(self):
        assert self.fail(10, email="nobody@test.org") == [400] * 9 + [429]

    def test_changing_browser_or_address_does_not_avoid_the_lock(self):
        for i in range(9):
            self.login(HTTP_USER_AGENT=f"browser-{i}", REMOTE_ADDR=f"10.0.0.{i}")
        assert self.login(HTTP_USER_AGENT="another").status_code == 429

    def test_retry_after_is_the_time_left(self):
        self.fail(10)
        self.age_failures(minutes=5)

        response = self.login()

        assert response.status_code == 429
        assert int(response["Retry-After"]) == pytest.approx(600, abs=5)

    def test_the_lock_ends_15_minutes_after_the_last_counted_failure(self):
        self.fail(10)
        self.age_failures(minutes=14)
        # Refused while locked, so it must not start the 15 minutes again.
        assert self.login().status_code == 429
        self.age_failures(minutes=1, seconds=1)

        assert self.login(password=PASSWORD).status_code == 200

    def test_a_locked_admin_login_is_a_429(self):
        self.user.is_staff = True
        self.user.save()
        self.fail(9)

        response = self.client.post(
            "/admin/login/", {"username": "victim", "password": "wrong"}
        )

        assert response.status_code == 429

    def test_a_success_clears_the_count(self):
        self.fail(9)
        assert self.login(password=PASSWORD).status_code == 200
        assert self.fail(9) == [400] * 9

    def test_one_locked_account_does_not_lock_another(self):
        assert self.fail(10, email="nobody@test.org") == [400] * 9 + [429]
        assert self.login(password=PASSWORD).status_code == 200
