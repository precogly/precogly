"""The language a person reads Precogly in. English is the only one so far (#688)."""

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

PROFILE = "/api/auth/user/"


class LanguageTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("ana@kestrel.test", "x")
        self.client.force_authenticate(self.user)

    def test_everyone_starts_in_english(self):
        self.assertEqual(
            self.client.get(PROFILE).json(),
            {"pk": self.user.pk, "email": "ana@kestrel.test", "language": "en"},
        )

    def test_a_language_precogly_has_is_saved(self):
        with self.settings(LANGUAGES=[("en", "English"), ("de", "German")]):
            answer = self.client.patch(PROFILE, {"language": "de"}, format="json")
        self.assertEqual(answer.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.language, "de")

    def test_any_other_is_refused(self):
        answer = self.client.patch(PROFILE, {"language": "xx"}, format="json")
        self.assertEqual(answer.status_code, 400)
        self.assertIn("language", answer.json())

    def test_a_browser_in_another_language_still_gets_english(self):
        answer = self.client.patch(
            PROFILE, {"language": "xx"}, format="json", HTTP_ACCEPT_LANGUAGE="de"
        )
        self.assertEqual(answer.headers["Content-Language"], "en")
        self.assertEqual(answer.json()["language"], ['"xx" is not a valid choice.'])
