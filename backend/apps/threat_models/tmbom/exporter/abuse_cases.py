"""``threats.abuseCases[]``: how the system could be misused, step by step."""

from ..refs import RefRegistry
from .threats import kept_values
from .use_cases import steps_of_flow, text_list, unique


def _kept_refs(abuse_case, key: str) -> list[str]:
    value = kept_values(abuse_case).get(key)
    return [ref for ref in value or [] if isinstance(ref, str)]


def _abuse_case(abuse_case, refs: RefRegistry, actors) -> dict:
    """Kept refs that point at things since deleted are dropped at the end of
    the export (``use_cases.drop_unresolved_refs``)."""
    entry = {"refId": refs.ref(abuse_case), "name": abuse_case.name}
    if abuse_case.description:
        entry["description"] = abuse_case.description
    if abuse_case.abuser_id:
        entry["abuser"] = actors.persona_ref(abuse_case.abuser)
    else:
        kept_abuser = kept_values(abuse_case).get("abuser_ref")
        if isinstance(kept_abuser, str) and kept_abuser:
            entry["abuser"] = kept_abuser
    flow_data = abuse_case.flow_data or {}
    links = {
        "preconditions": text_list(flow_data.get("preconditions")),
        "detectionOpportunities": text_list(flow_data.get("detection_opportunities")),
        "mainFlow": unique(steps_of_flow(flow_data.get("main_flow"))),
        "targets": unique(
            [
                refs.ref(link.component or link.flow)
                for link in abuse_case.target_links.all()
            ]
            + _kept_refs(abuse_case, "extra_targets")
        ),
        "realizes": unique(
            [refs.ref(link.threat) for link in abuse_case.threat_links.all()]
            + _kept_refs(abuse_case, "extra_realizes")
        ),
        "mitigations": unique(_kept_refs(abuse_case, "mitigations")),
    }
    entry.update({key: value for key, value in links.items() if value})
    return entry


def export_abuse_cases(threat_model, refs: RefRegistry, actors) -> list[dict]:
    return [
        _abuse_case(abuse_case, refs, actors)
        for abuse_case in threat_model.abuse_cases.order_by("display_order", "id")
        .select_related("abuser")
        .prefetch_related(
            "target_links__component", "target_links__flow", "threat_links__threat"
        )
    ]
