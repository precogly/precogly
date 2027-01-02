"""Import entry point: a CycloneDX 2.0 document into a new threat model.

Import warns, it does not reject. The document is checked against the bundled
schema and each finding becomes a warning, as does anything left out. Refused
are a file that is no CycloneDX 2.0 threat model at all, and one written for the
draft that Precogly 0.5 used.

The new model goes on the portfolio item the person chose. The item itself is
never overwritten: its controls and requirements are matched, not replaced.
"""

from django.db import transaction

from apps.core.actors import Actor
from apps.threat_models.changes import log_change
from apps.threat_models.models import ThreatModel

from ..import_hints import custom_properties_warning, with_hint
from ..passthrough import keep_document_level
from ..producer import made_by_another_version
from ..properties import PropertyOwner, read_properties
from ..validation import check_ref_integrity, validate_document
from .abuse_cases import import_abuse_cases
from .blueprint import generate_missing_canvases, import_blueprint
from .context import (
    import_business_objectives,
    import_lifecycle,
    import_methodologies,
)
from .controls import import_controls, import_requirements, link_requirements
from .identity import import_relationships
from .state import ImportState, TmBomImportError, as_dict, dicts_in, text_of
from .threats import import_threats, triage_threats
from .use_cases import import_use_cases

RISK_LISTS = {
    "risks": "risk(s)",
    "assessments": "risk assessment(s)",
    "appetites": "risk appetite(s)",
}
MOST_SCHEMA_WARNINGS = 50


def _has_key(node, key: str) -> bool:
    if isinstance(node, dict):
        return key in node or any(_has_key(value, key) for value in node.values())
    if isinstance(node, list):
        return any(_has_key(value, key) for value in node)
    return False


def _cleaned(node):
    """A copy that can be read and stored: PostgreSQL has no NUL character, and
    a refId is text."""
    if isinstance(node, str):
        return node.replace("\x00", "")
    if isinstance(node, list):
        return [_cleaned(item) for item in node]
    if isinstance(node, dict):
        return {
            _cleaned(key): _cleaned(value)
            for key, value in node.items()
            if key != "refId" or (isinstance(value, str) and value)
        }
    return node


def _is_older_draft(document: dict) -> bool:
    """The draft that Precogly 0.5 wrote: ``bom-ref`` instead of ``refId``."""
    return (
        "component" in as_dict(document.get("metadata"))
        or "scenarios" in as_dict(document.get("threats"))
        or _has_key(document, "bom-ref")
    )


def _refuse_unless_tmbom(document) -> None:
    try:
        _check_is_tmbom(document)
    except TmBomImportError as error:
        made_by = made_by_another_version(document)
        if made_by:
            raise TmBomImportError(f"{error} {made_by}") from error
        raise


def _check_is_tmbom(document) -> None:
    if not isinstance(document, dict):
        raise TmBomImportError(
            "The uploaded file does not contain a JSON object. "
            "CycloneDX TM-BOM files must be a JSON object at the top level."
        )
    spec_format = document.get("specFormat") or document.get("bomFormat")
    if spec_format != "CycloneDX":
        found = (
            f"has specFormat '{spec_format}'" if spec_format else "has no specFormat"
        )
        raise TmBomImportError(
            f"This file {found}. CycloneDX TM-BOM files declare specFormat: CycloneDX."
        )
    spec_version = text_of(document.get("specVersion"))
    if not spec_version.startswith("2."):
        raise TmBomImportError(
            f"This file declares specVersion '{spec_version}'; only CycloneDX 2.x "
            "TM-BOM files can be imported."
        )
    if _is_older_draft(document):
        raise TmBomImportError(
            "This file uses an earlier draft of CycloneDX 2.0, as Precogly 0.5 and "
            "older wrote it, and can't be imported. A file saved by the guest editor "
            "can be opened there and saved again."
        )
    if not dicts_in(document.get("blueprints")) and not as_dict(
        document.get("threats")
    ):
        raise TmBomImportError(
            "This CycloneDX file holds no blueprint and no threats, so it is not a "
            "threat model."
        )


def _name_and_description(document: dict) -> tuple[str, str]:
    properties = read_properties(document.get("properties"), PropertyOwner.DOCUMENT)
    own_name = text_of(properties.get("precogly:threat-model-name"), 255)
    if own_name:
        return own_name, text_of(properties.get("precogly:threat-model-description"))
    named = [
        *dicts_in(document.get("blueprints")),
        *dicts_in(as_dict(document.get("definitions")).get("components")),
    ]
    first = next((row for row in named if row.get("name")), {})
    return (
        text_of(first.get("name"), 255) or "Imported threat model",
        text_of(first.get("description")),
    )


def _warn_about_earlier_copies(state: ImportState) -> None:
    """Name the models made from the same file before. Importing a model's own
    export is a plain copy and gives no warning."""
    serial = text_of(state.document.get("serialNumber"))
    if not serial:
        return
    earlier = sorted(
        ThreatModel.objects.visible_to(state.user)
        .filter(
            format_metadata__cyclonedx__imported_serial_number__in=[
                serial,
                serial.removeprefix("urn:uuid:"),
            ],
        )
        .values_list("name", flat=True)
    )
    if earlier:
        state.warn(
            "This file was imported here before; a new model was "
            f"created. Existing models from the same file: {', '.join(earlier)}."
        )


def _findings(document: dict) -> list[str]:
    return [with_hint(error) for error in validate_document(document)] + [
        f"References: {finding}" for finding in check_ref_integrity(document)
    ]


def _warn_about_findings(state: ImportState, findings: list[str]) -> None:
    made_by = made_by_another_version(state.document)
    if findings and made_by:
        state.warn(f"Something in it could not be read as it should. {made_by}")
    for finding in findings[:MOST_SCHEMA_WARNINGS]:
        state.warn(finding)
    if len(findings) > MOST_SCHEMA_WARNINGS:
        state.warn(f"{len(findings) - MOST_SCHEMA_WARNINGS} more findings like these.")
    custom_properties = custom_properties_warning(state.document)
    if custom_properties:
        state.warn(custom_properties)


def _warn_about_risks(state: ImportState) -> None:
    risks = as_dict(state.document.get("risks"))
    left = [
        f"{len(rows)} {name}"
        for key, name in RISK_LISTS.items()
        if (rows := dicts_in(risks.get(key)))
    ]
    if left:
        state.warn(
            f"{', '.join(left)} were not imported: risks belong to the portfolio item, "
            "not to a threat model."
        )


@transaction.atomic
def import_document(document, portfolio_item, actor: Actor):
    """Create a threat model on ``portfolio_item`` from ``document``.

    Returns ``(threat_model, summary)``. The caller has checked that the person
    may write threat models on the item.
    """
    _refuse_unless_tmbom(document)
    findings = _findings(document)
    document = _cleaned(document)
    state = ImportState(document=document, portfolio_item=portfolio_item, actor=actor)
    _warn_about_findings(state, findings)
    _warn_about_earlier_copies(state)
    _warn_about_risks(state)

    name, description = _name_and_description(document)
    threat_model = ThreatModel.objects.create(
        portfolio_item=portfolio_item,
        created_by=actor.user,
        name=name,
        description=description,
        format_metadata={
            "cyclonedx": {
                "spec_version": text_of(document.get("specVersion")),
                "imported_serial_number": document.get("serialNumber"),
                "imported_version": document.get("version"),
            }
        },
    )
    state.count("threat_model")

    blueprints = dicts_in(document.get("blueprints"))
    if not blueprints:
        state.warn("The document has no blueprints; the model has no structure.")
    for index, blueprint_data in enumerate(blueprints):
        import_blueprint(blueprint_data, threat_model, state, is_first=index == 0)
    import_use_cases(threat_model, state)
    import_business_objectives(state)
    import_methodologies(threat_model, state)
    import_lifecycle(threat_model, state)
    import_relationships(threat_model, state)
    generate_missing_canvases(threat_model, state)

    decisions = import_threats(threat_model, state)
    controls = import_controls(state)
    import_requirements(state)
    triage_threats(decisions, state)
    link_requirements(controls, state)
    import_abuse_cases(threat_model, state)

    keep_document_level(threat_model, document, state.warnings)
    threat_model.save()
    log_change(threat_model.pk, actor, "imported the threat model from a file")

    summary = dict(state.summary)
    if state.warnings:
        summary["warnings"] = list(state.warnings)
    return threat_model, summary
