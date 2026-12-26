"""The threat model document: the skeleton every other part plugs into.

Reads live rows only. Every document the server hands out or stores is checked
first, and refused when it would not be valid CycloneDX.
"""

from django.conf import settings
from django.utils.timezone import now

from apps.organizations.models import Organization
from apps.threat_models.models import ThreatModelState

from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry
from ..validation import refuse_findings
from .abuse_cases import export_abuse_cases
from .blueprint import claim_blueprint_refs, export_blueprint
from .context import (
    ObjectiveIndex,
    blueprint_metadata,
    document_lifecycles,
    export_assumptions,
    export_methodologies,
)
from .controls import write_controls
from .identity import (
    item_component,
    item_link,
    relationship_assets,
    serial_urn,
    version_for,
)
from .parties import PartyIndex
from .passthrough import apply_passthrough, kept_content_refs
from .threats import claim_threat_refs, write_threats
from .trust_boundaries import export_trust_boundaries
from .use_cases import (
    add_use_case_links,
    drop_unresolved_refs,
    export_use_cases,
)


def new_document(serial_number, *, author=None) -> dict:
    """What every document starts with."""
    metadata = {
        "timestamp": now().isoformat(),
        "tools": {
            "components": [
                {
                    "type": "application",
                    "name": "Precogly",
                    "version": settings.SPECTACULAR_SETTINGS["VERSION"],
                }
            ]
        },
    }
    if author is not None:
        metadata["authors"] = [
            {"name": author.name or author.email, "email": author.email}
        ]
    return {
        "specFormat": "CycloneDX",
        "specVersion": "2.0",
        "serialNumber": serial_urn(serial_number),
        "metadata": metadata,
        "definitions": {},
    }


def export_threat_model(
    threat_model, warnings: list | None = None, *, check: bool = True
) -> dict:
    """Build the TM-BOM document for ``threat_model``.

    ``warnings`` collects what the export had to leave out, such as kept refs
    that point at nothing any more. ``check=False`` is for work inside Precogly,
    such as a comparison: the result must not be handed out or stored.
    """
    warnings = warnings if warnings is not None else []
    refs = RefRegistry()
    parties = PartyIndex(refs)
    objectives = ObjectiveIndex(refs, parties)
    blueprints = list(threat_model.blueprints.all())
    item = threat_model.portfolio_item
    claim_blueprint_refs(blueprints, refs)
    claim_threat_refs(threat_model, refs)
    item_ref = refs.ref(item)
    refs.reserve_kept(kept_content_refs(threat_model))

    document = new_document(threat_model.serial_number, author=threat_model.created_by)
    document["definitions"]["components"] = [item_component(item, refs)]
    lifecycles = document_lifecycles(threat_model)
    if lifecycles:
        document["metadata"]["lifecycles"] = lifecycles
    document["blueprints"] = [
        export_blueprint(blueprint, refs) for blueprint in blueprints
    ]
    _finish_blueprints(document, threat_model, blueprints, refs, parties, item_ref)

    actors = write_threats(document, threat_model, refs, objectives, item_ref=item_ref)
    write_controls(document, threat_model, refs, parties, item_ref=item_ref)
    threats = document.setdefault("threats", {})
    for key, entries in (
        ("abuseCases", export_abuse_cases(threat_model, refs, actors)),
        ("trustBoundaries", export_trust_boundaries(threat_model, refs)),
        ("methodologies", export_methodologies(threat_model)),
    ):
        if entries:
            threats[key] = entries
    if not threats:
        del document["threats"]
    if actors.entries:
        document["blueprints"][0]["actors"] = list(actors.entries.values())

    definitions = document["definitions"]
    use_cases = export_use_cases(threat_model, refs, objectives)
    add_use_case_links(document, blueprints, threat_model, refs)
    for key, entries in (
        ("useCases", use_cases),
        ("businessObjectives", objectives.entries),
        ("parties", parties.entries),
    ):
        if entries:
            definitions[key] = entries

    document["properties"] = _document_properties(threat_model)
    apply_passthrough(document, threat_model, refs, warnings)
    drop_unresolved_refs(document, warnings)
    if check:
        refuse_findings(document)
        # A copy inside Precogly must not raise the version, so only this does.
        document["version"] = version_for(_state_of(threat_model), document)
    return document


def _state_of(threat_model) -> ThreatModelState:
    # Read the row, not the instance's cached relation: the counters move under
    # row locks while the model instance stays in memory.
    return ThreatModelState.objects.get(threat_model_id=threat_model.pk)


def _finish_blueprints(document, threat_model, blueprints, refs, parties, item_ref):
    assets, relationships = relationship_assets(threat_model, refs, item_ref)
    first = document["blueprints"][0]
    if assets:
        first["assets"] = [*first.get("assets", []), *assets]
    if relationships:
        first["relationships"] = relationships
    metadata = blueprint_metadata(threat_model)
    for blueprint, entry in zip(blueprints, document["blueprints"], strict=True):
        assumptions = export_assumptions(blueprint, refs, parties)
        if assumptions:
            entry["assumptions"] = assumptions
        if metadata:
            entry["metadata"] = dict(metadata)


def _document_properties(threat_model) -> list[dict]:
    organization = Organization.objects.select_related("state").get(
        pk=threat_model.organization_id
    )
    item = threat_model.portfolio_item
    item.organization = organization
    return [
        make_property(name, PropertyOwner.DOCUMENT, value)
        for name, value in (
            ("precogly:threat-model-name", threat_model.name),
            ("precogly:threat-model-description", threat_model.description),
            ("precogly:item", item_link(item)),
            (
                "precogly:next-threat-number",
                _state_of(threat_model).next_threat_number,
            ),
        )
        if value
    ]
