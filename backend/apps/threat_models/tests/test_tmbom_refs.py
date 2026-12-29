"""``RefRegistry`` keeps imported and kept bom-refs intact when de-clashing."""

from types import SimpleNamespace
from unittest import TestCase

from apps.threat_models.tmbom.refs import RefRegistry


def _row(pk: int, bom_ref: str | None = None) -> SimpleNamespace:
    metadata = {"cyclonedx": {"bom_ref": bom_ref}} if bom_ref is not None else {}
    return SimpleNamespace(pk=pk, format_metadata=metadata)


class RefRegistryTests(TestCase):
    def test_fallback_suffix_does_not_steal_another_rows_stored_ref(self):
        local = _row(1)
        takes_derived = _row(2, "zone-1")
        takes_local = _row(3, "zone-1-local")
        refs = RefRegistry()
        refs.reserve_stored([local, takes_derived, takes_local])

        local_ref = refs.ref("zone", local)

        self.assertEqual(local_ref, "zone-1-local-local")
        self.assertEqual(refs.ref("zone", takes_derived), "zone-1")
        self.assertEqual(refs.ref("zone", takes_local), "zone-1-local")

    def test_fallback_suffix_skips_kept_passthrough_refs(self):
        local = _row(1)
        refs = RefRegistry()
        refs.reserve_kept({"zone-1", "zone-1-local"})

        self.assertEqual(refs.ref("zone", local), "zone-1-local-local")

    def test_duplicate_stored_refs_de_clash_without_taking_reserved_suffix(self):
        first = _row(1, "dup")
        second = _row(2, "dup")
        holds_suffix = _row(3, "zone-2-local")
        refs = RefRegistry()
        refs.reserve_stored([first, second, holds_suffix])

        self.assertEqual(refs.ref("zone", first), "dup")
        self.assertEqual(refs.ref("zone", second), "zone-2-local-local")
        self.assertEqual(refs.ref("zone", holds_suffix), "zone-2-local")

    def test_repeated_calls_return_the_same_issued_ref(self):
        local = _row(1)
        takes_derived = _row(2, "zone-1")
        refs = RefRegistry()
        refs.reserve_stored([local, takes_derived])

        first = refs.ref("zone", local)
        second = refs.ref("zone", local)

        self.assertEqual(first, "zone-1-local")
        self.assertEqual(second, first)
