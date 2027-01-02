"""``format_metadata`` cannot be written through the API.

It holds what an import kept, to write it back. A client that could change or
drop it would break the next export.
"""

import inspect

import pytest
from rest_framework import serializers as drf_serializers
from rest_framework.test import APIClient

from apps.compliance import serializers as compliance_serializers
from apps.organizations.models import User
from apps.organizations.testing import add_member, make_organization, root_item
from apps.systems import serializers as systems_serializers
from apps.systems.models import OrgsystemComponent
from apps.threat_models import serializers as threat_model_serializers
from apps.threat_models.models import ThreatModel
from apps.threats import serializers as threats_serializers


def test_every_serializer_exposing_format_metadata_marks_it_read_only():
    offenders = []
    for module in (
        compliance_serializers,
        systems_serializers,
        threats_serializers,
        threat_model_serializers,
    ):
        for name, serializer_class in inspect.getmembers(module, inspect.isclass):
            if not issubclass(serializer_class, drf_serializers.ModelSerializer):
                continue
            meta = getattr(serializer_class, "Meta", None)
            if "format_metadata" not in (getattr(meta, "fields", None) or ()):
                continue
            if "format_metadata" not in (getattr(meta, "read_only_fields", None) or ()):
                offenders.append(f"{module.__name__}.{name}")
    assert offenders == []


@pytest.mark.django_db
def test_a_patch_leaves_format_metadata_alone():
    organization = make_organization()
    user = User.objects.create_user("writer@example.com", "x")
    add_member(organization, user)
    kept = {"cyclonedx": {"serial": "kept"}}
    threat_model = ThreatModel.objects.create(
        name="TM", portfolio_item=root_item(organization), format_metadata=kept
    )
    component = OrgsystemComponent.objects.create(
        blueprint=threat_model.default_blueprint, name="API", format_metadata=kept
    )
    client = APIClient()
    client.force_authenticate(user)
    for url, row in (
        (f"/api/threat-models/{threat_model.pk}/", threat_model),
        (f"/api/components/{component.pk}/", component),
    ):
        response = client.patch(
            url, {"format_metadata": {}, "description": "changed"}, format="json"
        )
        assert response.status_code == 200, response.data
        row.refresh_from_db()
        assert (row.description, row.format_metadata) == ("changed", kept)
