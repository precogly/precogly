"""Assumptions, business objectives, methodologies and the lifecycle.

- ``blueprints[].assumptions[]`` from the ``Assumption`` rows of each
  blueprint.
- ``definitions.businessObjectives[]``: the objectives a threat or use case of
  the model points at. They belong to the portfolio item.
- ``threats.methodologies[]``: spec values as strings, custom names as
  ``{name}`` objects.
"""

from ..refs import RefRegistry
from ..spec_values import custom_type

METHODOLOGIES = (
    "STRIDE",
    "LINDDUN",
    "PASTA",
    "MAESTRO",
    "OWASP",
    "TRIKE",
    "VAST",
    "ATFAA",
    "attack-tree",
)
ASSUMPTION_TOPICS = (
    "availability",
    "business",
    "compliance",
    "operational",
    "performance",
    "security",
    "technical",
)


def export_assumptions(blueprint, refs: RefRegistry, parties) -> list[dict]:
    entries = []
    for assumption in blueprint.assumptions.select_related("owner").prefetch_related(
        "component_links__component"
    ):
        entry = {
            "refId": refs.ref(assumption),
            "description": assumption.description,
            "validity": assumption.validity,
        }
        kept = ((assumption.format_metadata or {}).get("cyclonedx") or {}).get(
            "custom_type"
        )
        if assumption.topic in ASSUMPTION_TOPICS:
            entry["topic"] = assumption.topic
        elif isinstance(kept, dict) and kept.get("name"):
            entry["topic"] = kept
        if assumption.impact:
            entry["impact"] = assumption.impact
        owner = parties.owner_of(assumption)
        if owner is not None:
            entry["owner"] = owner
        related = [
            refs.ref(link.component) for link in assumption.component_links.all()
        ]
        if related:
            entry["relatedAssets"] = related
        if assumption.validation_method:
            entry["validationMethod"] = assumption.validation_method
        if assumption.validation_date:
            entry["validationDate"] = assumption.validation_date.isoformat()
        entries.append(entry)
    return entries


class ObjectiveIndex:
    """The business objectives something in the document points at."""

    def __init__(self, refs: RefRegistry, parties):
        self.refs = refs
        self.parties = parties
        self.rows: dict[int, object] = {}
        self.entries: list[dict] = []

    def refs_of(self, objectives) -> list[str]:
        return [self._ref(objective) for objective in objectives]

    def _ref(self, objective) -> str:
        if objective.pk not in self.rows:
            self.rows[objective.pk] = objective
            entry = {"refId": self.refs.ref(objective), "name": objective.name}
            if objective.description:
                entry["description"] = objective.description
            if objective.criticality:
                entry["criticality"] = objective.criticality
            owner = self.parties.owner_of(objective)
            if owner is not None:
                entry["owner"] = owner
            self.entries.append(entry)
        return self.refs.ref(objective)


def export_methodologies(threat_model) -> list:
    return [
        name if name in METHODOLOGIES else custom_type(name)
        for name in dict.fromkeys(threat_model.methodologies or [])
    ]


def document_lifecycles(threat_model) -> list[dict]:
    if not threat_model.lifecycle_phase:
        return []
    return [{"phase": threat_model.lifecycle_phase}]


def blueprint_metadata(threat_model) -> dict | None:
    """The same block goes on every blueprint. Signing a version adds who signed
    it and when (``signing.sign_document``)."""
    lifecycles = document_lifecycles(threat_model)
    return {"lifecycles": lifecycles} if lifecycles else None
