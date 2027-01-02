"""Flow types, component kinds, applicability and boundary crossing (step 7, section 4.6)."""

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from apps.diagrams.models import DFD
from apps.diagrams.services import sync_dfd_nodes_to_components
from apps.organizations.testing import add_member, make_organization, root_item
from apps.packs.models import LibraryPack
from apps.packs.placement import set_pack
from apps.systems.crossing import link_applies_to_flow_type
from apps.systems.models import (
    Boundary,
    ComponentLibrary,
    Flow,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import ThreatModel
from apps.threats.models import ComponentLibraryThreat, ThreatLibrary
from apps.threats.suggestions import ThreatSuggestions

User = get_user_model()


class CrossingRuleTests(SimpleTestCase):
    """R16: nested zones (P holds C, C holds G; S is P's sibling)."""

    ZONE_PARENTS = {"P": None, "C": "P", "G": "C", "S": None}

    def crosses(self, source_zone, dest_zone, boundaries):
        from types import SimpleNamespace

        from apps.diagrams.services import crosses_a_boundary

        flow = SimpleNamespace(
            source_component=SimpleNamespace(zone_id=source_zone),
            dest_component=SimpleNamespace(zone_id=dest_zone),
        )
        return crosses_a_boundary(flow, boundaries, self.ZONE_PARENTS)

    def test_both_ends_inside_the_child_do_not_cross(self):
        self.assertFalse(self.crosses("C", "C", [("P", "C")]))
        self.assertFalse(self.crosses("G", "C", [("P", "C")]))
        self.assertFalse(self.crosses("C", "G", [("C", "P")]))

    def test_child_to_parent_crosses_in_either_direction(self):
        self.assertTrue(self.crosses("C", "P", [("P", "C")]))
        self.assertTrue(self.crosses("P", "G", [("C", "P")]))

    def test_siblings_cross_and_outside_ends_do_not(self):
        self.assertTrue(self.crosses("C", "S", [("P", "S")]))
        self.assertFalse(self.crosses("C", None, [("P", "S")]))
        self.assertFalse(self.crosses("C", "S", [("C", "G")]))


class ApplicabilityTests(TestCase):
    def test_flow_types_rule(self):
        self.assertTrue(link_applies_to_flow_type([], "data"))
        self.assertTrue(link_applies_to_flow_type([], "message"))
        self.assertFalse(link_applies_to_flow_type([], "signal"))
        self.assertTrue(link_applies_to_flow_type(["signal"], "signal"))
        self.assertFalse(link_applies_to_flow_type(["signal"], "data"))
        self.assertTrue(link_applies_to_flow_type(["any"], "energy"))


class Fixture(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("Org")
        cls.user = User.objects.create_user(email="u@org.test", password="x")
        add_member(cls.organization, cls.user)
        item = root_item(cls.organization)
        cls.threat_model = ThreatModel.objects.create(name="TM", portfolio_item=item)
        cls.blueprint = cls.threat_model.default_blueprint
        cls.pack = LibraryPack.objects.create(slug="ot", name="OT", version="1.0.0")
        set_pack(item, cls.pack, cls.user)
        cls.sensor = ComponentLibrary.objects.create(
            source_pack=cls.pack,
            slug="sensor",
            name="Sensor",
            category=ComponentLibrary.Category.PROCESS,
            kind="device",
        )
        for slug, flow_types in (
            ("eavesdropping", []),
            ("signal-spoofing", ["signal", "control"]),
        ):
            ComponentLibraryThreat.objects.create(
                source_pack=cls.pack,
                component_library=cls.sensor,
                threat_library=ThreatLibrary.objects.create(
                    source_pack=cls.pack, slug=slug, name=slug
                ),
                applies_to=ComponentLibraryThreat.AppliesTo.FLOW,
                flow_types=flow_types,
            )

    def _components(self):
        source = OrgsystemComponent.objects.create(
            blueprint=self.blueprint,
            name="Field sensor",
            component_library=self.sensor,
            category="process",
            kind="device",
        )
        dest = OrgsystemComponent.objects.create(
            blueprint=self.blueprint,
            name="PLC",
            component_library=self.sensor,
            category="process",
        )
        return source, dest


class SuggestionAndKindTests(Fixture):
    def test_a_flow_is_suggested_only_what_its_type_allows(self):
        source, dest = self._components()
        for flow_type, expected in (
            ("signal", {"signal-spoofing"}),
            ("data", {"eavesdropping"}),
        ):
            flow = Flow.objects.create(
                blueprint=self.blueprint,
                source_component=source,
                dest_component=dest,
                flow_type=flow_type,
            )
            found = ThreatSuggestions(self.threat_model).matching("flow", flow)
            self.assertEqual({slug for _, slug in found}, expected)

    def test_kind_defaults_from_category(self):
        source, dest = self._components()
        self.assertEqual(source.effective_kind, "device")
        self.assertEqual(dest.effective_kind, "process")
        store = OrgsystemComponent.objects.create(
            blueprint=self.blueprint, name="DB", category="datastore"
        )
        actor = OrgsystemComponent.objects.create(
            blueprint=self.blueprint, name="User", category="external_human_actor"
        )
        self.assertEqual(
            (store.effective_kind, actor.effective_kind), ("data-store", "actor")
        )


class SyncTests(Fixture):
    def _canvas(self, edge_data=None, boundary=False, nested=False):
        nodes = [
            {
                "id": "z1",
                "type": "trustZone",
                "position": {"x": 0, "y": 0},
                "data": {"label": "Plant"},
            },
            {
                "id": "z2",
                "type": "trustZone",
                "position": {"x": 0, "y": 0},
                "data": {"label": "Cell"},
                **({"parent_id": "z1"} if nested else {}),
            },
            {
                "id": "n1",
                "type": "process",
                "position": {"x": 0, "y": 0},
                "parent_id": "z1",
                "data": {"label": "Sensor", "component_library_id": self.sensor.id},
            },
            {
                "id": "n2",
                "type": "process",
                "position": {"x": 0, "y": 0},
                "parent_id": "z2",
                "data": {
                    "label": "PLC",
                    "component_library_id": self.sensor.id,
                    "kind": "system",
                },
            },
        ]
        edges = [
            {
                "id": "e1",
                "type": "dataFlow",
                "source": "n1",
                "target": "n2",
                "data": {"label": "Reading", **(edge_data or {})},
            }
        ]
        if boundary:
            edges.append(
                {
                    "id": "b1",
                    "type": "trustBoundary",
                    "source": "z1",
                    "target": "z2",
                    "data": {"label": "Cell edge"},
                }
            )
        return {"nodes": nodes, "edges": edges}

    def test_flow_type_authentication_and_kind_from_the_canvas(self):
        dfd = DFD.objects.create(
            blueprint=self.blueprint,
            name="D",
            is_primary=True,
            canvas_data=self._canvas(
                {
                    "flow_type": "signal",
                    "protocol": "Modbus",
                    "encrypted": True,
                    "authenticated": True,
                }
            ),
        )
        sync_dfd_nodes_to_components(dfd, self.blueprint)
        flow = self.blueprint.flows.get()
        self.assertEqual(flow.flow_type, "signal")
        self.assertEqual(flow.protocol, "")  # not a data-like flow
        self.assertFalse(flow.encrypted)
        self.assertEqual(flow.authentication, ["unspecified"])
        self.assertTrue(flow.requires_authentication)
        sensor = self.blueprint.components.get(name="Sensor")
        self.assertEqual(sensor.kind, "device")  # copied from the library
        plc = self.blueprint.components.get(name="PLC")
        self.assertEqual(plc.kind, "system")  # named on the canvas

        # The ids on the canvas update the same rows.
        old = dfd.canvas_data
        canvas = self._canvas(
            {"flow_type": "data", "protocol": "Modbus", "authentication": ["psk"]}
        )
        canvas["edges"][0]["data"]["dataflow_id"] = flow.id
        for node, name in ((canvas["nodes"][2], "Sensor"), (canvas["nodes"][3], "PLC")):
            node["data"]["component_id"] = self.blueprint.components.get(name=name).id
        for node, name in ((canvas["nodes"][0], "Plant"), (canvas["nodes"][1], "Cell")):
            node["data"]["trust_zone_id"] = self.blueprint.zones.get(name=name).id
        dfd.canvas_data = canvas
        sync_dfd_nodes_to_components(dfd, self.blueprint, old_canvas_data=old)
        flow.refresh_from_db()
        self.assertEqual(
            (flow.flow_type, flow.protocol, flow.authentication),
            ("data", "Modbus", ["psk"]),
        )

    def test_crosses_boundary_needs_a_boundary_row(self):
        dfd = DFD.objects.create(
            blueprint=self.blueprint,
            name="D",
            is_primary=True,
            canvas_data=self._canvas(nested=True),
        )
        sync_dfd_nodes_to_components(dfd, self.blueprint)
        self.assertFalse(self.blueprint.flows.get().crosses_boundary)
        dfd2 = DFD.objects.create(
            blueprint=self.threat_model.blueprints.create(name="B2"),
            name="D2",
            is_primary=True,
            canvas_data=self._canvas(boundary=True),
        )
        sync_dfd_nodes_to_components(dfd2, dfd2.blueprint)
        self.assertTrue(dfd2.blueprint.flows.get().crosses_boundary)
        self.assertEqual(Boundary.objects.filter(blueprint=dfd2.blueprint).count(), 1)

    def test_an_unchanged_save_writes_no_row(self):
        """R41, section 15: saving a DFD unchanged changes no row field."""
        dfd = DFD.objects.create(
            blueprint=self.blueprint,
            name="D",
            is_primary=True,
            canvas_data=self._canvas({"flow_type": "data"}, boundary=True),
        )
        sync_dfd_nodes_to_components(dfd, self.blueprint)
        dfd.refresh_from_db()

        def stamps():
            return {
                model.__name__: sorted(
                    model.objects.filter(blueprint=self.blueprint).values_list(
                        "id", "updated_at"
                    )
                )
                for model in (OrgsystemComponent, Flow, Zone, Boundary)
            }

        before = stamps()
        self.assertTrue(all(before.values()))
        sync_dfd_nodes_to_components(
            dfd, self.blueprint, old_canvas_data=dfd.canvas_data
        )
        self.assertEqual(stamps(), before)

    def test_choosing_default_clears_a_chosen_kind(self):
        """R14: no ``kind`` on the node means the library's kind, not "keep"."""
        dfd = DFD.objects.create(
            blueprint=self.blueprint,
            name="D",
            is_primary=True,
            canvas_data=self._canvas(),
        )
        sync_dfd_nodes_to_components(dfd, self.blueprint)
        plc = self.blueprint.components.get(name="PLC")
        self.assertEqual(plc.kind, "system")

        old = dfd.canvas_data
        canvas = self._canvas()
        for node, name in ((canvas["nodes"][2], "Sensor"), (canvas["nodes"][3], "PLC")):
            node["data"]["component_id"] = self.blueprint.components.get(name=name).id
        del canvas["nodes"][3]["data"]["kind"]
        dfd.canvas_data = canvas
        sync_dfd_nodes_to_components(dfd, self.blueprint, old_canvas_data=old)
        plc.refresh_from_db()
        self.assertEqual(plc.kind, "device")

    def test_a_generated_canvas_lets_a_technology_change_copy_the_kind(self):
        """R15: generated nodes carry ``kind`` only when it is the user's own."""
        from apps.threat_models.tmbom.dfd_layout import build_canvas

        gateway = ComponentLibrary.objects.create(
            source_pack=self.pack,
            slug="gateway",
            name="Gateway",
            category=ComponentLibrary.Category.PROCESS,
            kind="gateway",
        )
        library_kind = OrgsystemComponent.objects.create(
            blueprint=self.blueprint,
            name="Field sensor",
            component_library=self.sensor,
            category="process",
            kind="device",
        )
        own_kind = OrgsystemComponent.objects.create(
            blueprint=self.blueprint,
            name="Edge box",
            component_library=self.sensor,
            category="process",
            kind="system",
        )
        canvas = build_canvas(self.blueprint)
        node_data = {
            node["data"]["component_id"]: node["data"]
            for node in canvas["nodes"]
            if node["data"].get("component_id")
        }
        self.assertNotIn("kind", node_data[library_kind.id])
        self.assertEqual(node_data[own_kind.id]["kind"], "system")

        node_data[library_kind.id]["component_library_id"] = gateway.id
        dfd = DFD.objects.create(
            blueprint=self.blueprint, name="D", is_primary=True, canvas_data=canvas
        )
        sync_dfd_nodes_to_components(dfd, self.blueprint)
        library_kind.refresh_from_db()
        own_kind.refresh_from_db()
        self.assertEqual(library_kind.kind, "gateway")
        self.assertEqual(own_kind.kind, "system")


class ApiTests(Fixture):
    def test_flow_and_component_fields_and_crossing(self):
        source, dest = self._components()
        client = APIClient()
        client.force_authenticate(self.user)
        ends = {"source_component": source.id, "dest_component": dest.id}

        refused = client.post(
            "/api/flows/", {**ends, "authentication": ["none", "psk"]}, format="json"
        )
        self.assertEqual(refused.status_code, 400)
        created = client.post(
            "/api/flows/",
            {**ends, "protocol": "Modbus", "encrypted": True},
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.content)
        flow = Flow.objects.get(pk=created.data["id"])

        # R23: protocol and encryption mean nothing on a signal flow.
        changed = client.patch(
            f"/api/flows/{flow.id}/", {"flow_type": "signal"}, format="json"
        )
        self.assertEqual(changed.status_code, 200, changed.content)
        flow.refresh_from_db()
        self.assertEqual((flow.protocol, flow.encrypted), ("", None))
        by_type = client.get("/api/flows/", {"flow_type": "signal"})
        self.assertEqual(len(by_type.data["results"]), 1)

        component = client.patch(
            f"/api/components/{dest.id}/", {"kind": "gateway"}, format="json"
        )
        self.assertEqual(component.data["effective_kind"], "gateway")
        bad_kind = client.patch(
            f"/api/components/{dest.id}/", {"kind": "toaster"}, format="json"
        )
        self.assertEqual(bad_kind.status_code, 400)

        plant = Zone.objects.create(blueprint=self.blueprint, name="Plant")
        cell = Zone.objects.create(blueprint=self.blueprint, name="Cell", parent=plant)
        Boundary.objects.create(blueprint=self.blueprint, zone_a=plant, zone_b=cell)
        for component, zone in ((source, plant), (dest, cell)):
            response = client.patch(
                f"/api/components/{component.id}/", {"zone": zone.id}, format="json"
            )
            self.assertEqual(response.status_code, 200, response.content)
        flow.refresh_from_db()
        self.assertTrue(flow.crosses_boundary)
        client.patch(f"/api/components/{source.id}/", {"zone": cell.id}, format="json")
        flow.refresh_from_db()
        self.assertFalse(flow.crosses_boundary)
