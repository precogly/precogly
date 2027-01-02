"""The threat analysis payload: every threat once, with where it sits on the
diagrams, so the editor can show it under each of its targets."""

from apps.systems.models import Flow, OrgsystemComponent


def flow_display_label(flow):
    if flow is None:
        return None
    if flow.label:
        return flow.label
    if flow.source_component and flow.dest_component:
        return f"{flow.source_component.name} → {flow.dest_component.name}"
    return None


def target_name(row):
    """The name a target is shown under: the row's name, or a flow's label."""
    if isinstance(row, Flow):
        return flow_display_label(row)
    return getattr(row, "name", None) or getattr(row, "label", None)


class CanvasIndex:
    """Where each row sits on the model's diagrams.

    Analysis-only rows (on no canvas) get synthetic ids, as the editor expects.
    """

    def __init__(self, threat_model):
        self.node_component_map = {}
        self.edge_flow_map = {}
        self.component_nodes = {}
        self.flow_edges = {}
        self.zone_nodes = {}
        self.boundary_edges = {}
        for dfd in threat_model.dfds.all():
            canvas_data = dfd.canvas_data or {}
            placement = {"dfd_id": str(dfd.id), "dfd_name": dfd.name}
            for node in canvas_data.get("nodes", []):
                node_id = node.get("id")
                data = node.get("data", {})
                if not node_id:
                    continue
                if data.get("component_id"):
                    self.node_component_map[node_id] = {
                        "component_id": data["component_id"],
                        **placement,
                    }
                    self.component_nodes.setdefault(
                        data["component_id"], {"node_id": node_id, **placement}
                    )
                if data.get("trust_zone_id"):
                    self.zone_nodes.setdefault(
                        data["trust_zone_id"], {"node_id": node_id, **placement}
                    )
            for edge in canvas_data.get("edges", []):
                edge_id = edge.get("id")
                data = edge.get("data", {})
                if not edge_id:
                    continue
                if data.get("dataflow_id"):
                    self.edge_flow_map[edge_id] = {
                        "flow_id": data["dataflow_id"],
                        **placement,
                    }
                    self.flow_edges.setdefault(
                        data["dataflow_id"], {"edge_id": edge_id, **placement}
                    )
                if data.get("trust_boundary_id"):
                    self.boundary_edges.setdefault(
                        data["trust_boundary_id"], {"edge_id": edge_id, **placement}
                    )

    def place(self, kind, row):
        """node_id or edge_id plus the diagram for a target row."""
        empty = {"dfd_id": None, "dfd_name": None}
        if kind == "component":
            found = self.component_nodes.get(row.id)
            if found is None:
                node_id = f"analysis-{row.id}"
                self.node_component_map.setdefault(
                    node_id, {"component_id": row.id, **empty, "is_analysis_only": True}
                )
                return {"node_id": node_id, "edge_id": None, **empty}
            return {"node_id": found["node_id"], "edge_id": None, **_placement(found)}
        if kind == "flow":
            found = self.flow_edges.get(row.id)
            if found is None:
                edge_id = f"analysis-flow-{row.id}"
                self.edge_flow_map.setdefault(
                    edge_id, {"flow_id": row.id, **empty, "is_analysis_only": True}
                )
                return {"node_id": None, "edge_id": edge_id, **empty}
            return {"node_id": None, "edge_id": found["edge_id"], **_placement(found)}
        if kind == "zone":
            found = self.zone_nodes.get(row.id)
            if found is None:
                return {"node_id": None, "edge_id": None, **empty}
            return {"node_id": found["node_id"], "edge_id": None, **_placement(found)}
        found = self.boundary_edges.get(row.id)
        if found is None:
            return {"node_id": None, "edge_id": None, **empty}
        return {"node_id": None, "edge_id": found["edge_id"], **_placement(found)}


def _placement(found):
    return {"dfd_id": found["dfd_id"], "dfd_name": found["dfd_name"]}


def serialize_targets(owner, index: CanvasIndex | None = None):
    """The ``targets`` list of a scenario or control: type, id, name, blueprint, canvas spot."""
    result = []
    for target_row in owner.targets.all():
        kind = target_row.target_kind
        row = target_row.target
        if row is None:
            continue
        entry = {
            "type": kind,
            "id": row.id,
            "name": target_name(row),
            "blueprint_id": row.blueprint_id,
        }
        if index is not None:
            entry.update(index.place(kind, row))
        result.append(entry)
    return result


def build_threat_analysis(threat_model, context=None):
    """Every threat of a model with its controls and canvas positions."""
    from apps.threats.models import InstanceThreat
    from apps.threats.serializers import (
        ThreatSerializer,
        attach_threat_details,
        threats_for_reading,
    )

    index = CanvasIndex(threat_model)
    # Every component and flow appears in the maps, canvas or not, so the
    # editor can list targets that carry no threat yet.
    for component in OrgsystemComponent.objects.filter(
        blueprint__threat_model=threat_model
    ):
        index.place("component", component)
    for flow in Flow.objects.filter(
        blueprint__threat_model=threat_model
    ).select_related("source_component", "dest_component"):
        index.place("flow", flow)

    threats = attach_threat_details(
        threats_for_reading(
            InstanceThreat.objects.filter(threat_model=threat_model)
        ).order_by("display_order", "number")
    )
    rows = ThreatSerializer(
        threats, many=True, context={**(context or {}), "canvas": index}
    ).data
    return {
        "threat_model_id": str(threat_model.id),
        "threats": rows,
        "total_count": len(rows),
        "node_component_map": index.node_component_map,
        "edge_flow_map": index.edge_flow_map,
    }
