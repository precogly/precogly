"""A diagram template is offered only where its pack is set on the item, so that
its components bring that pack's suggestions."""

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.diagrams.models import DFDTemplatesLibrary
from apps.organizations.testing import add_member, make_organization, root_item
from apps.packs.models import LibraryPack
from apps.packs.placement import set_pack
from apps.threat_models.models import ThreatModel

User = get_user_model()


class TemplatePackVisibilityTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization("Org")
        cls.user = User.objects.create_user(email="f@org.test", password="pw")
        add_member(cls.org, cls.user, "engineer")
        cls.threat_model = ThreatModel.objects.create(
            portfolio_item=root_item(cls.org), created_by=cls.user, name="TM"
        )
        cls.pack = LibraryPack.objects.create(
            slug="cloud",
            name="Cloud",
            pack_type=LibraryPack.PackType.COMPONENTS,
            version="1.0.0",
            author="Precogly",
        )
        DFDTemplatesLibrary.objects.create(
            slug="three-tier",
            name="Three Tier",
            source_pack=cls.pack,
            category="webapp",
            diagram_type="level1",
            canvas_data={"nodes": [], "edges": []},
        )

    def _template_names(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get(
            "/api/dfd-templates/", {"threat_model": self.threat_model.id}
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        rows = payload["results"] if isinstance(payload, dict) else payload
        return {row["name"] for row in rows}

    def test_offered_once_its_pack_is_set(self):
        self.assertEqual(self._template_names(), set())
        set_pack(root_item(self.org), self.pack, self.user)
        self.assertEqual(self._template_names(), {"Three Tier"})
