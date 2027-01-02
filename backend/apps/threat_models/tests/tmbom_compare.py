"""Compare two documents as a person would: identity and list order aside."""

import base64
import json

from apps.threat_models.tmbom.exporter.identity import without_identity
from apps.threat_models.tmbom.spec_values import PRECOGLY_DFD_MEDIA_TYPE


def _plain_canvas(attachment):
    canvas = json.loads(base64.b64decode(attachment["content"]))
    # Database ids of the two copies differ.
    for item in [*canvas.get("nodes", []), *canvas.get("edges", [])]:
        for key in ("component_id", "zone_id", "flow_id", "boundary_id"):
            (item.get("data") or {}).pop(key, None)
    return canvas


def comparable(document):
    """The document without what belongs to the copy: who made it and when, its
    serial number and version, and the ids of its diagrams."""
    document = without_identity(json.loads(json.dumps(document)))
    document["metadata"].pop("authors", None)
    for blueprint in document.get("blueprints", []):
        for number, visualization in enumerate(blueprint.get("visualizations", [])):
            attachment = visualization.get("attachment") or {}
            if attachment.get("mediaType") == PRECOGLY_DFD_MEDIA_TYPE:
                visualization["refId"] = f"diagram {number}"
                visualization["attachment"] = _plain_canvas(attachment)
    return document


def differences(before, after, path=""):
    """``["controls[2].name: 'a' became 'b'"]``."""
    if isinstance(before, dict) and isinstance(after, dict):
        found = []
        for key in sorted({*before, *after}):
            found += differences(before.get(key), after.get(key), f"{path}.{key}")
        return found
    if isinstance(before, list) and isinstance(after, list):
        by_ref = [
            {
                row["refId"]: row
                for row in rows
                if isinstance(row, dict) and "refId" in row
            }
            for rows in (before, after)
        ]
        if len(by_ref[0]) == len(before) and len(by_ref[1]) == len(after):
            return differences(*by_ref, path)
        key = lambda value: json.dumps(value, sort_keys=True)  # noqa: E731
        before, after = sorted(before, key=key), sorted(after, key=key)
        if len(before) != len(after):
            return [f"{path}: {before!r} became {after!r}"]
        return [
            line
            for number, (old, new) in enumerate(zip(before, after, strict=True))
            for line in differences(old, new, f"{path}[{number}]")
        ]
    return [] if before == after else [f"{path}: {before!r} became {after!r}"]
