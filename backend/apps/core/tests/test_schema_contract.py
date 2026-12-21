"""The current-user response matches the OpenAPI schema drf-spectacular generates."""

from django.contrib.auth import get_user_model
from drf_spectacular.generators import SchemaGenerator
from jsonschema import validate
from rest_framework.test import APITestCase


class SchemaContractTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(
            username="ana@kestrel.test",
            email="ana@kestrel.test",
            password="correct-horse-battery",
            first_name="Ana",
            last_name="Reyes",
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
        validate(response.json(), {**component_schema, "additionalProperties": False})
