"""Validate a TM-BOM document against the pinned schema.

Two checks, both reported as plain data so callers can turn them into test
failures or import warnings:

- ``validate_document``: JSON Schema validation. Zero errors is the export gate
  (plan section 9.2), and on import every error becomes a warning.
- ``check_ref_integrity``: what JSON Schema cannot say. Every ``refId`` must be
  unique and every reference must resolve to one (H18). Added with the first
  adapter slice; the function is declared here so the gate has one entry point.
"""

from dataclasses import dataclass
from functools import cache

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match
from referencing import Registry
from referencing.jsonschema import DRAFT202012
from rest_framework.exceptions import ValidationError

from .schema import load_schema
from .spec_values import REF_KEYS

# A value may also be a BOM-Link into another document, which is not checked.
_REF_KEYS = frozenset(REF_KEYS)


@dataclass(frozen=True)
class SchemaError:
    """One validation finding, located by its JSON path."""

    path: str
    message: str

    def __str__(self) -> str:
        return f"{self.path or '<document>'}: {self.message}"


@cache
def _validator() -> Draft202012Validator:
    """The pinned schema's validator, with ``format`` keywords checked (R49).

    jsonschema checks the formats it has a checker for: email, date, uuid and
    IP addresses here. ``date-time`` and ``uri`` need its ``format-nongpl``
    extra and are skipped without it.
    """
    schema = load_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(
        schema,
        registry=Registry(retrieve=_accept_anything),
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


_CRYPTOGRAPHY_DEFINITIONS = (
    "algorithmFamiliesEnum",
    "composition",
    "ellipticCurvesEnum",
    "protocolFamiliesEnum",
    "relatedCryptographicAsset",
)


def _accept_anything(uri: str):
    """The licence, cryptography and behavior lists sit in separate files, which
    Precogly doesn't use. Nothing is ever fetched from the internet."""
    return DRAFT202012.create_resource(
        {"definitions": {name: {} for name in _CRYPTOGRAPHY_DEFINITIONS}}
    )


def _json_path(error) -> str:
    return "/".join(str(part) for part in error.absolute_path)


def validate_document(document: dict) -> list[SchemaError]:
    """Return every schema error in ``document``, ordered by path.

    For ``anyOf`` and ``oneOf`` it is the error of the closest alternative.
    """
    errors = sorted(
        _validator().iter_errors(document),
        key=lambda error: [str(part) for part in error.absolute_path],
    )
    closest = [best_match([error]) or error for error in errors]
    return [
        SchemaError(path=_json_path(error), message=error.message[:300])
        for error in closest
    ]


@cache
def _property_validators(module: str, definition: str) -> dict:
    schema = load_schema()
    node = schema
    if module:
        node = schema["$defs"][f"cyclonedx-{module}-2.0"]["$defs"][definition]
    return {
        name: _validator().evolve(schema=subschema)
        for name, subschema in node.get("properties", {}).items()
    }


def is_valid_property(module: str, definition: str, name: str, value) -> bool:
    """Whether ``value`` may stand under ``name`` in an object of this kind, for
    content that is kept from an import. An empty ``module`` is the document."""
    validator = _property_validators(module, definition).get(name)
    return validator is not None and validator.is_valid(value)


class InvalidDocumentError(ValidationError):
    """Precogly would have written a file that isn't valid CycloneDX."""


def _object_name(document, path: str) -> str:
    """The innermost named object on ``path``."""
    name = ""
    node = document
    for part in path.split("/"):
        try:
            node = node[int(part)] if isinstance(node, list) else node[part]
        except (KeyError, IndexError, TypeError, ValueError):
            break
        if isinstance(node, dict) and isinstance(node.get("name"), str):
            name = node["name"]
    return name


def refuse_findings(document: dict) -> None:
    """Every document the server writes passes both checks, or isn't written."""
    findings = [
        f"{_object_name(document, finding.path) or 'The document'}: {finding}"[:400]
        for finding in [*validate_document(document), *check_ref_integrity(document)]
    ]
    if findings:
        raise InvalidDocumentError(
            {
                "detail": "The file would not be valid CycloneDX, so nothing was "
                f"saved. {findings[0]}",
                "findings": findings[:50],
            }
        )


# Schema definitions whose value is a ref to an element (H18).
_REF_DEFINITIONS = ("/refLinkType", "/bomLinkElementType", "/bomLink", "/elementLink")

# Keys that hold a ref in some places and a plain string (a URL, a name) in
# others are left out, because checking them by name would report ordinary
# strings as dangling. ``source`` is the exception: it is a ref on a flow, which
# ``holds_refs`` tells from the other places by its ``destination``.
_PLAIN_STRING_KEYS_CHECKED = frozenset({"source"})


def holds_refs(node: dict, key: str) -> bool:
    """Whether ``node[key]`` points at other elements of the document."""
    return key in _REF_KEYS and (key != "source" or "destination" in node)


def _value_kinds(schema: dict, node, depth: int = 0):
    """Yield ``"ref"``, ``"string"`` or ``"other"`` for each form a value can take."""
    if not isinstance(node, dict) or depth > 12:
        yield "other"
        return
    reference = node.get("$ref")
    if reference:
        if reference.endswith(_REF_DEFINITIONS):
            yield "ref"
        elif reference.startswith("#/"):
            target = schema
            for part in reference[2:].split("/"):
                target = target[part]
            yield from _value_kinds(schema, target, depth + 1)
        else:
            yield "other"
        return
    branches = node.get("anyOf") or node.get("oneOf")
    if branches:
        for branch in branches:
            yield from _value_kinds(schema, branch, depth + 1)
        return
    if node.get("type") == "array":
        yield from _value_kinds(schema, node.get("items", {}), depth + 1)
        return
    yield "string" if node.get("type") == "string" else "other"


@cache
def required_ref_keys() -> frozenset:
    """Ref keys some schema object requires (a flow's ``source``, a relationship's
    ``ref``, a boundary's ``zones``). Kept content that loses one of these is
    left out whole on export rather than written without it (R19)."""
    schema = load_schema()
    found: set = set()

    def walk(node):
        if isinstance(node, dict):
            if isinstance(node.get("properties"), dict):
                found.update(
                    name for name in node.get("required", ()) if name in _REF_KEYS
                )
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(schema)
    return frozenset(found)


def ref_keys_in_schema() -> frozenset:
    """Every property name the pinned schema types as a ref, or a list of refs.

    ``spec_values.REF_KEYS`` is the list the check uses; a test compares it
    with this, so a re-pin that adds ref fields fails until they are listed.
    """
    schema = load_schema()
    kinds: dict[str, set] = {}

    def walk(node):
        if isinstance(node, dict):
            properties = node.get("properties")
            if isinstance(properties, dict):
                for name, definition in properties.items():
                    kinds.setdefault(name, set()).update(
                        _value_kinds(schema, definition)
                    )
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(schema)
    return frozenset(
        name
        for name, found in kinds.items()
        if "ref" in found
        and name != "refId"
        and ("string" not in found or name in _PLAIN_STRING_KEYS_CHECKED)
    )


def check_ref_integrity(document: dict) -> list[SchemaError]:
    """Return duplicate ``refId`` values and references that resolve to nothing (H18)."""
    findings = _duplicate_ref_ids(document)
    refs = _collect_refs(document)
    findings.extend(_dangling_refs(document, refs))
    return findings


def _collect_refs(node, found=None) -> set:
    if found is None:
        found = set()
    if isinstance(node, dict):
        value = node.get("refId")
        if isinstance(value, str):
            found.add(value)
        for item in node.values():
            _collect_refs(item, found)
    elif isinstance(node, list):
        for item in node:
            _collect_refs(item, found)
    return found


def _is_bom_link(value: str) -> bool:
    return value.startswith("urn:cdx:")


def _dangling_refs(document: dict, refs: set) -> list[SchemaError]:
    findings: list[SchemaError] = []

    def check(value, path):
        if isinstance(value, str):
            if value and not _is_bom_link(value) and value not in refs:
                findings.append(
                    SchemaError(
                        path=path, message=f"reference {value!r} resolves to nothing"
                    )
                )
        elif isinstance(value, list):
            for index, item in enumerate(value):
                if isinstance(item, str):
                    check(item, f"{path}/{index}")

    def walk(node, path):
        if isinstance(node, dict):
            for key, value in node.items():
                child = f"{path}/{key}" if path else key
                if holds_refs(node, key) and isinstance(value, (str, list)):
                    check(value, child)
                walk(value, child)
        elif isinstance(node, list):
            for index, value in enumerate(node):
                walk(value, f"{path}/{index}")

    walk(document, "")
    return findings


def _duplicate_ref_ids(document: dict) -> list[SchemaError]:
    seen: dict[str, str] = {}
    findings: list[SchemaError] = []

    def walk(node, path: str) -> None:
        if isinstance(node, dict):
            ref_id = node.get("refId")
            if isinstance(ref_id, str):
                if ref_id in seen:
                    findings.append(
                        SchemaError(
                            path=f"{path}/refId",
                            message=f"duplicate refId {ref_id!r}, first seen at {seen[ref_id]}",
                        )
                    )
                else:
                    seen[ref_id] = path
            for key, value in node.items():
                walk(value, f"{path}/{key}" if path else key)
        elif isinstance(node, list):
            for index, value in enumerate(node):
                walk(value, f"{path}/{index}")

    walk(document, "")
    return findings
