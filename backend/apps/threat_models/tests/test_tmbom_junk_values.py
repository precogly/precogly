"""A file from anywhere: whatever a value is, the import warns or refuses the
file, and what it stored can be exported again."""

import copy
import os
import random

import pytest
from django.db import transaction

from apps.threat_models.tmbom import (
    TmBomImportError,
    export_threat_model,
    import_document,
)

from .tmbom_example import Example

JUNK = (
    None,
    True,
    -1,
    10**12,
    "",
    "x" * 400,
    "a\x00b",
    [],
    [None],
    [{}],
    {},
    {"ref": 7},
)
SAMPLE_SIZE = int(os.environ.get("JUNK_SAMPLE", 60))


def places_in(node, place=()):
    pairs = (
        node.items()
        if isinstance(node, dict)
        else enumerate(node)
        if isinstance(node, list)
        else ()
    )
    for key, value in pairs:
        yield (*place, key)
        yield from places_in(value, (*place, key))


def with_junk(document, place, junk):
    changed = copy.deepcopy(document)
    node = changed
    for key in place[:-1]:
        node = node[key]
    node[place[-1]] = copy.deepcopy(junk)
    return changed


def try_import(document, example):
    """Import and export inside a transaction that is rolled back."""
    with transaction.atomic():
        try:
            threat_model, _ = import_document(document, example.app, example.reviewer)
        except TmBomImportError:
            return
        export_threat_model(threat_model)
        transaction.set_rollback(True)


@pytest.mark.django_db
def test_junk_values_never_break_the_import():
    example = Example()
    document = export_threat_model(example.full_model())
    cases = [(place, junk) for place in places_in(document) for junk in JUNK]
    # A different part of the file in every run would make failures hard to repeat.
    chosen = random.Random(6).sample(cases, SAMPLE_SIZE)  # noqa: S311
    failures = []
    for place, junk in chosen:
        try:
            try_import(with_junk(document, place, junk), example)
        except Exception as error:
            failures.append(f"{place} = {junk!r:.30}: {type(error).__name__} {error}")
    assert not failures, "\n".join(failures)
