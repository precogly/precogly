"""Who signed a version, written into its frozen document."""

from ..refs import RefRegistry
from ..validation import refuse_findings
from .parties import PartyIndex


def sign_document(document: dict, *, number: int, signed_by, signed_at) -> None:
    """Add the version number, the person and the time to every blueprint.

    The document was exported before, so the person may already be a party of it.
    """
    definitions = document.setdefault("definitions", {})
    parties = definitions.setdefault("parties", [])
    entry = next((row for row in parties if row.get("refId") == signed_by.ref_id), None)
    if entry is None:
        index = PartyIndex(RefRegistry())
        index.user(signed_by, "reviewer")
        parties.extend(index.entries)
    elif {"role": "reviewer"} not in entry["roles"]:
        entry["roles"].append({"role": "reviewer"})
    for blueprint in document["blueprints"]:
        blueprint["metadata"] = {
            **blueprint.get("metadata", {}),
            "ordinalVersion": str(number),
            "approver": {"ref": signed_by.ref_id},
            "approvalDate": signed_at.isoformat(),
            "frozen": True,
        }
    refuse_findings(document)
