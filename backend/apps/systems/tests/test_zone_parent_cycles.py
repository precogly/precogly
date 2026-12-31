"""A zone parent chain that loops must not hang the layout or the import.

Zones carry a self-referencing ``parent``. ``Component`` refuses a circular
parent in ``clean()``; zones had no such check, so a file whose zones name each
other as parent was stored, and the layout walk in ``dfd_layout`` then followed
the chain forever: the import never returned and every later layout of that
blueprint hung again. The guest editor had the same two walks.
"""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.organizations.models import Organization, OrganizationMember
from apps.systems.models import Zone
from apps.threat_models.models import ThreatModel
from apps.threat_models.tmbom.dfd_layout import build_canvas
from apps.threat_models.tmbom.importer.blueprint import _import_zones
from apps.threat_models.tmbom.importer.document import ImportContext

User = get_user_model()


class ZoneParentFixture:
    @classmethod
    def setUpTestData(cls):
        cls.organization = Organization.objects.create(name="Acme", domain="acme.test")
        cls.user = User.objects.create_user(
            username="member", email="member@acme.test", password="pw"
        )
        OrganizationMember.objects.create(organization=cls.organization, user=cls.user)
        cls.threat_model = ThreatModel.objects.create(
            organization=cls.organization,
            created_by=cls.user,
            name="Acme threat model",
        )
        cls.blueprint = cls.threat_model.default_blueprint


class LayoutTests(ZoneParentFixture, TestCase):
    def test_zones_that_parent_each_other_are_laid_out_as_top_level(self):
        first = Zone.objects.create(blueprint=self.blueprint, name="First")
        second = Zone.objects.create(blueprint=self.blueprint, name="Second")
        # Straight to the table, the way a row written before this check, an
        # admin edit or a management command can leave it.
        Zone.objects.filter(pk=first.pk).update(parent=second)
        Zone.objects.filter(pk=second.pk).update(parent=first)

        canvas = build_canvas(self.blueprint)

        zone_nodes = [node for node in canvas["nodes"] if node["type"] == "trustZone"]
        self.assertEqual(len(zone_nodes), 2)
        self.assertTrue(all("parent_id" not in node for node in zone_nodes))
        self.assertNotEqual(
            zone_nodes[0]["position"]["x"], zone_nodes[1]["position"]["x"]
        )

    def test_a_zone_inside_another_is_still_placed_inside_it(self):
        outer = Zone.objects.create(blueprint=self.blueprint, name="Outer")
        inner = Zone.objects.create(
            blueprint=self.blueprint, name="Inner", parent=outer
        )

        canvas = build_canvas(self.blueprint)

        nodes = {
            node["data"]["trust_zone_id"]: node
            for node in canvas["nodes"]
            if node["type"] == "trustZone"
        }
        self.assertNotIn("parent_id", nodes[outer.id])
        self.assertEqual(nodes[inner.id]["parent_id"], f"z-{outer.id}")
        self.assertGreater(nodes[inner.id]["position"]["y"], 0)


class ZoneParentApiTests(ZoneParentFixture, APITestCase):
    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_a_zone_cannot_be_its_own_ancestor(self):
        outer = Zone.objects.create(blueprint=self.blueprint, name="Outer")
        inner = Zone.objects.create(
            blueprint=self.blueprint, name="Inner", parent=outer
        )

        response = self.client.patch(
            f"/api/zones/{outer.id}/", {"parent": inner.id}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn(
            "Circular parent reference detected", str(response.data["parent"])
        )

    def test_a_zone_cannot_be_its_own_parent(self):
        zone = Zone.objects.create(blueprint=self.blueprint, name="Alone")

        response = self.client.patch(
            f"/api/zones/{zone.id}/", {"parent": zone.id}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn(
            "Circular parent reference detected", str(response.data["parent"])
        )


class ImportTests(ZoneParentFixture, TestCase):
    def test_the_link_that_would_loop_is_dropped_with_a_warning(self):
        data = {
            "zones": [
                {"bom-ref": "z-a", "name": "A", "type": "trust", "parent": "z-b"},
                {"bom-ref": "z-b", "name": "B", "type": "trust", "parent": "z-a"},
            ]
        }
        context = ImportContext(
            document={"blueprints": [data]},
            organization=self.organization,
            user=self.user,
        )

        _import_zones(data, self.blueprint, context)

        zones = {zone.name: zone for zone in self.blueprint.zones.all()}
        self.assertEqual(sum(1 for zone in zones.values() if zone.parent_id), 1)
        self.assertEqual(len(context.warnings), 1)
        self.assertIn("own ancestor", context.warnings[0])

        # And the layout of what was imported still finishes.
        canvas = build_canvas(self.blueprint)
        self.assertEqual(
            len([node for node in canvas["nodes"] if node["type"] == "trustZone"]), 2
        )
