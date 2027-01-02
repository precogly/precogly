"""The current-user response matches the OpenAPI schema drf-spectacular generates."""

from django.conf import settings
from django.contrib.auth import get_user_model
from drf_spectacular.generators import EndpointEnumerator, SchemaGenerator
from jsonschema import validate
from rest_framework.test import APITestCase

from config.version import release


class SchemaContractTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(
            email="ana@kestrel.test",
            password="correct-horse-battery",
            name="Ana Reyes",
        )

    def test_field_names_are_documented_as_the_api_renders_them(self):
        # The API renders camelCase (`firstName`); a schema naming the field
        # `first_name` describes a response nobody receives.
        path = "/api/auth/user/"
        self.client.force_authenticate(self.user)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)

        schema = SchemaGenerator().get_schema(public=True)
        documented_response = schema["paths"][path]["get"]["responses"]["200"]
        schema_reference = documented_response["content"]["application/json"]["schema"]
        component_name = schema_reference["$ref"].rsplit("/", 1)[-1]
        component_schema = schema["components"]["schemas"][component_name]

        # Without `additionalProperties: False`, JSON Schema accepts a response
        # field the schema does not mention.
        validate(
            response.json(),
            {
                **component_schema,
                "additionalProperties": False,
                "components": schema["components"],
            },
        )

    def test_a_release_can_find_the_version_in_the_committed_file(self):
        # release-please rewrites the version between its two markers, line by line.
        committed_lines = (settings.BASE_DIR / "openapi.yml").read_text().splitlines()
        start = committed_lines.index("  x-release-please-start-version: true")
        self.assertEqual(
            committed_lines[start + 1 : start + 3],
            [f"  version: {release()}", "  x-release-please-end: true"],
        )

        self.client.force_authenticate(self.user)
        served = self.client.get("/api/schema/?format=json")
        self.assertEqual(served.status_code, 200)
        served_info = served.json()["info"]
        self.assertEqual(served_info["version"], release())
        self.assertNotIn("x-release-please-end", served_info)

    def test_every_custom_action_says_what_it_takes_and_answers(self):
        # Without `extend_schema` an action is described as taking and answering
        # whatever its viewset's own rows look like.
        undescribed = {
            f"{callback.cls.__name__}.{action.__name__}"
            for _, _, _, callback in EndpointEnumerator().get_api_endpoints()
            if hasattr(callback.cls, "get_extra_actions")
            for action in callback.cls.get_extra_actions()
            if "schema" not in action.kwargs and not hasattr(action, "schema")
        }
        self.assertEqual(undescribed, set())
