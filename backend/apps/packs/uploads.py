"""Uploading a pack the organization wrote itself.

The file goes through the same limits and checks as a catalog archive. Nothing
is kept: the page sends the file once to see what is in it, and again to import
it. Nothing is published or sent anywhere.
"""

import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import yaml
from django.conf import settings
from rest_framework.exceptions import ValidationError

from apps.compliance.models import StandardFramework
from apps.threats.models import ExternalTaxonomy

from .catalog import SLUG_RE, CatalogPackError, load_catalog, unpack_archive
from .importing import (
    DependencyImportStatus,
    ImportResult,
    import_pack_from_path,
    import_pack_with_dependencies,
)
from .models import LibraryPack, version_key
from .services import (
    ValidationResult,
    _dependency_slug,
    _read_pack_preview,
    _read_yaml_or_empty,
    discover_available_packs,
    validate_pack,
)


@contextmanager
def uploaded_pack(uploaded_file) -> Iterator[Path]:
    """Unpack an uploaded ``.tar.gz`` into a temporary folder and yield it."""
    if not uploaded_file.name.endswith((".tar.gz", ".tgz")):
        raise ValidationError({"file": "Choose a .tar.gz file."})
    if uploaded_file.size > settings.PACK_DOWNLOAD_MAX_BYTES:
        raise ValidationError({"file": "The file is larger than the limit for packs."})
    with tempfile.TemporaryDirectory(prefix="precogly-upload-") as temporary_root:
        archive_path = Path(temporary_root) / "pack.tar.gz"
        with archive_path.open("wb") as archive_file:
            for chunk in uploaded_file.chunks():
                archive_file.write(chunk)
        unpack_dir = Path(temporary_root) / "unpacked"
        unpack_dir.mkdir()
        try:
            yield unpack_archive(archive_path, unpack_dir, uploaded_file.name)
        except CatalogPackError as error:
            raise ValidationError({"file": str(error)}) from None


def _read_meta(pack_dir: Path) -> tuple[dict, dict]:
    try:
        document = yaml.safe_load((pack_dir / "pack.yaml").read_text()) or {}
        meta = document["pack"]
        slug = meta["slug"]
    except (OSError, yaml.YAMLError, UnicodeDecodeError, KeyError, TypeError):
        raise ValidationError(
            {"file": "The file has no pack.yaml with a pack in it."}
        ) from None
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        raise ValidationError(
            {"file": f"The pack's slug '{slug}' may only have a-z, 0-9 and hyphens."}
        )
    if not str(meta.get("version") or ""):
        raise ValidationError({"file": "The pack has no version."})
    return document, meta


def _refuse_taken_names(pack_dir: Path, document: dict, meta: dict) -> None:
    slug = meta["slug"]
    known_packs, _ = discover_available_packs()
    if any(known.slug == slug for known in known_packs):
        raise ValidationError(
            {"file": f"The name '{slug}' belongs to a pack in the catalog."}
        )
    others = LibraryPack.objects.filter(slug=slug)
    if others.exclude(source=LibraryPack.Source.UPLOADED).exists():
        raise ValidationError({"file": f"The name '{slug}' belongs to another pack."})
    newest = LibraryPack.objects.newest(slug)
    version = str(meta["version"])
    if newest and version_key(version) <= newest.version_key:
        raise ValidationError(
            {
                "file": f"Version {version} is not later than {newest.version}, which "
                "is already imported."
            }
        )
    taxonomies = _read_yaml_or_empty(pack_dir / "taxonomy.yaml").get("taxonomies")
    for model, label, entries in (
        (StandardFramework, "requirement set", document.get("frameworks")),
        (ExternalTaxonomy, "taxonomy", taxonomies),
    ):
        names = {
            entry.get("slug") for entry in entries or [] if isinstance(entry, dict)
        }
        taken = (
            model.objects.filter(slug__in=names)
            .exclude(source_pack__slug=slug)
            .select_related("source_pack")
            .first()
        )
        if taken:
            raise ValidationError(
                {
                    "file": f"The {label} '{taken.slug}' belongs to the pack "
                    f"{taken.source_pack.name}."
                }
            )


def _missing_dependencies(meta: dict) -> list[str]:
    """The packs it needs that are not imported. Refuses one nobody has."""
    known_packs, _ = discover_available_packs()
    available = {known.slug for known in known_packs}
    missing = []
    for dependency in meta.get("depends_on") or []:
        slug = _dependency_slug(dependency)
        if not slug or LibraryPack.objects.filter(slug=slug).exists():
            continue
        if slug not in available:
            reason = "" if load_catalog().available else " (the catalog can't be read)"
            raise ValidationError(
                {
                    "file": f"It needs the pack '{slug}', which is neither imported "
                    f"nor in the catalog{reason}."
                }
            )
        missing.append(slug)
    return missing


def _linked_packs(meta: dict) -> list[dict]:
    """The packs it links to that can come along, and whether each is imported."""
    known_packs, _ = discover_available_packs()
    by_slug = {known.slug: known for known in known_packs}
    slugs = dict.fromkeys(
        _dependency_slug(entry) for entry in meta.get("links_to") or []
    )
    return [
        {
            "slug": slug,
            "name": by_slug[slug].name,
            "pack_type": by_slug[slug].pack_type,
            "is_imported": bool(by_slug[slug].imported_versions),
        }
        for slug in slugs
        if slug in by_slug
    ]


def preview_upload(uploaded_file) -> dict:
    """What is in the file, and what would be refused. Saves nothing."""
    with uploaded_pack(uploaded_file) as pack_dir:
        document, meta = _read_meta(pack_dir)
        _refuse_taken_names(pack_dir, document, meta)
        missing = _missing_dependencies(meta)
        return {
            "validation": validate_pack(pack_dir).to_dict(),
            "preview": _read_pack_preview(pack_dir),
            "dependencies_to_import": missing,
            "links_to": _linked_packs(meta),
        }


def import_upload(
    uploaded_file, *, accept_warnings=False, also_import=()
) -> tuple[ImportResult | ValidationResult, list[str]]:
    """Import the file, after the catalog packs it needs and those chosen in
    ``also_import``, out of the ones it links to."""
    with uploaded_pack(uploaded_file) as pack_dir:
        document, meta = _read_meta(pack_dir)
        _refuse_taken_names(pack_dir, document, meta)
        linked = {link["slug"]: link for link in _linked_packs(meta)}
        if unlinked := [slug for slug in also_import if slug not in linked]:
            raise ValidationError(
                {"also_import": f"The pack has no links to: {', '.join(unlinked)}."}
            )
        chosen = [slug for slug in also_import if not linked[slug]["is_imported"]]
        imported: list[str] = []
        for slug in dict.fromkeys([*_missing_dependencies(meta), *chosen]):
            outcome = import_pack_with_dependencies(slug)
            imported += outcome.dependencies_imported
            if outcome.status != DependencyImportStatus.IMPORTED:
                raise ValidationError(
                    {
                        "file": f"The pack '{slug}' could not be imported, so this one "
                        f"was not either. "
                        f"{outcome.message}".strip()
                    }
                )
            imported.append(slug)
        result = import_pack_from_path(
            pack_dir,
            accept_warnings=accept_warnings,
            source=LibraryPack.Source.UPLOADED,
        )
        return result, imported
