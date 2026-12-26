"""A template pack's templates are offered without setting the pack on the item.

Other templates are offered only where their pack is set, so that their
components bring that pack's suggestions. A template pack ships no components,
so gating it would make an Admin put a STRIDE worksheet on a portfolio item as
though it described it.
"""

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.diagrams.models import DFDTemplatesLibrary
from apps.organizations.testing import add_member, make_organization, root_item
from apps.packs.models import LibraryPack
from apps.threat_models.models import ThreatModel

User = get_user_model()


class TemplatePackVisibilityTests(APITestCase):
    """Neither pack is set on the item; only one should be hidden."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization("Org")
        cls.user = User.objects.create_user(email="f@org.test", password="pw")
        add_member(cls.org, cls.user, "engineer")
        cls.threat_model = ThreatModel.objects.create(
            portfolio_item=root_item(cls.org), created_by=cls.user, name="TM"
        )

        cls.worksheets = LibraryPack.objects.create(
            slug="worksheets",
            name="Worksheets",
            pack_type=LibraryPack.PackType.TEMPLATE,
            version="1.0.0",
            author="Precogly",
        )
        cls.technology = LibraryPack.objects.create(
            slug="technology",
            name="Technology",
            pack_type=LibraryPack.PackType.FULL,
            version="1.0.0",
            author="Precogly",
        )

        DFDTemplatesLibrary.objects.create(
            slug="stride-grid",
            name="STRIDE Grid",
            source_pack=cls.worksheets,
            category="worksheet",
            diagram_type="level1",
            canvas_data={"nodes": [], "edges": []},
        )
        DFDTemplatesLibrary.objects.create(
            slug="three-tier",
            name="Three Tier",
            source_pack=cls.technology,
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

    def test_template_pack_is_offered_without_being_set(self):
        self.assertIn("STRIDE Grid", self._template_names())

    def test_other_packs_are_still_gated(self):
        # The guard this relaxes has to keep holding for everything else, or a
        # technology template arrives with components that resolve to nothing.
        self.assertNotIn("Three Tier", self._template_names())
