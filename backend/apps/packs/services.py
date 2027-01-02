"""
Pack discovery and import services.

This module provides services for:
- Discovering packs from the libraries folder
- Importing packs from YAML files into the database
- Syncing pack metadata from source files
"""

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path

import yaml
from django.conf import settings

from apps.packs.catalog import (
    PACK_TYPES,
    SLUG_RE,
    CatalogEntry,
    CatalogResult,
    downloaded_pack,
    load_catalog,
)
from apps.packs.demo_packs import is_demo_pack
from apps.systems.crossing import (
    ANY_FLOW_TYPE,
    ASSET_TYPES,
    BOUNDARY_TYPES,
    FLOW_TYPES,
    ZONE_TYPES,
    clean_type_list,
)
from apps.threats.models import (
    ExternalTaxonomy,
)

from .models import LibraryPack, version_key

logger = logging.getLogger(__name__)


def _find_pack_dir(base_path: Path, pack_path: str) -> Path | None:
    """
    Resolve a pack's directory from its relative path.

    The path is relative to the libraries/packs root. This is an O(1)
    lookup: no scanning or YAML parsing of unrelated packs is needed.

    Returns None if the directory does not exist or has no pack.yaml.
    """
    if not pack_path:
        return None
    pack_dir = base_path / pack_path
    if pack_dir.is_dir() and (pack_dir / "pack.yaml").exists():
        return pack_dir
    return None


def _dependency_slug(dependency_entry: str | dict) -> str:
    """The slug one depends_on or links_to entry names. A folder prefix is ignored.

    `taxonomies/stride-taxonomy` and `stride-taxonomy` both name the pack with
    slug `stride-taxonomy`, wherever it sits on disk: the app bundles its demo
    packs under `demo-taxonomies/`, while library-packs uses `taxonomies/`.

    A dict names the pack by `pack` (or the older `slug`); a `path` key is
    ignored. A malformed entry gives "", which every caller treats as not
    found, so one bad pack cannot break discovery of the others.
    """
    if isinstance(dependency_entry, dict):
        named_pack = dependency_entry.get("pack") or dependency_entry.get("slug")
    else:
        named_pack = dependency_entry
    if not isinstance(named_pack, str):
        return ""
    return named_pack.strip().rstrip("/").rsplit("/", 1)[-1]


def _find_pack_dir_by_slug(libraries_path: Path, pack_slug: str) -> Path | None:
    """The folder of the pack on disk with this slug, or None.

    A pack's folder is normally named after its slug, so those folders are
    checked first; every other pack.yaml is parsed only when that misses. The
    order is sorted, so the answer does not depend on the file system.
    """
    if not pack_slug or not libraries_path.is_dir():
        return None
    pack_yaml_files = sorted(libraries_path.rglob("pack.yaml"))
    pack_yaml_files.sort(key=lambda pack_yaml: pack_yaml.parent.name != pack_slug)
    for pack_yaml in pack_yaml_files:
        try:
            with open(pack_yaml) as pack_file:
                pack_meta = (yaml.safe_load(pack_file) or {}).get("pack") or {}
        except Exception:
            logger.debug("Failed to read %s", pack_yaml)
            continue
        if pack_meta.get("slug", pack_yaml.parent.name) == pack_slug:
            return pack_yaml.parent
    return None


@dataclass
class PackInfo:
    """Information about a pack discovered from the libraries folder."""

    slug: str
    name: str
    description: str
    version: str
    pack_type: str
    schema_version: int = 1
    author: str = ""
    # Absolute filesystem path to the pack directory (for callers that
    # need to load files from disk).
    path: str = ""
    # Relative path from libraries/packs root, computed from filesystem
    # location. Used for O(1) lookup and dependency disambiguation.
    relative_path: str = ""
    # Every version of this pack that is imported, newest first.
    imported_versions: list = field(default_factory=list)
    component_count: int = 0
    threat_count: int = 0
    countermeasure_count: int = 0
    taxonomy_count: int = 0
    taxonomy_entry_count: int = 0
    framework_count: int = 0
    requirement_count: int = 0
    template_count: int = 0
    # The packs it needs, and the taxonomy and requirement packs it links to.
    depends_on: list = field(default_factory=list)
    links_to: list = field(default_factory=list)
    # The catalog entry a catalog pack is downloaded from; None for a bundled
    # pack, whose files are on disk under LIBRARIES_PATH.
    catalog_entry: CatalogEntry | None = None

    @property
    def is_in_database(self) -> bool:
        """This very version is imported."""
        return self.version in self.imported_versions

    @property
    def is_newer(self) -> bool:
        """Another version is imported, and this one is newer."""
        return bool(self.imported_versions) and version_key(self.version) > version_key(
            self.imported_versions[0]
        )

    @property
    def source(self) -> str:
        """Where the pack's files come from: "bundled" or "catalog"."""
        return "catalog" if self.catalog_entry else "bundled"

    def to_dict(self):
        return {
            "slug": self.slug,
            "name": self.name,
            "description": self.description,
            "version": self.version,
            "pack_type": self.pack_type,
            "schema_version": self.schema_version,
            "author": self.author,
            "path": self.path,
            "relative_path": self.relative_path,
            "is_in_database": self.is_in_database,
            "imported_versions": self.imported_versions,
            "is_newer": self.is_newer,
            "component_count": self.component_count,
            "threat_count": self.threat_count,
            "countermeasure_count": self.countermeasure_count,
            "taxonomy_count": self.taxonomy_count,
            "taxonomy_entry_count": self.taxonomy_entry_count,
            "framework_count": self.framework_count,
            "requirement_count": self.requirement_count,
            "template_count": self.template_count,
            "depends_on": self.depends_on,
            "links_to": self.links_to,
            "source": self.source,
            # The one rule for a demo pack is its slug (demo_packs.py); the
            # page shows the Demo badge from this, not from the folder name.
            "is_demo": is_demo_pack(self.slug),
        }


def get_libraries_path() -> Path:
    """The folder with packs on this server, under settings.LIBRARIES_PATH.

    With none set it is a path that never exists, so every lookup finds nothing.
    """
    return Path(settings.LIBRARIES_PATH or "/no-libraries-path-set") / "packs"


SUPPORTED_SCHEMA_VERSIONS = {1}


def _is_valid_slug(value: str) -> bool:
    """Check if a value matches the slug format: lowercase alphanumeric with hyphens."""
    return bool(SLUG_RE.match(value))


def _count_items_in_file(file_path: Path, key: str) -> int:
    """Count items in a YAML file under a specific key."""
    if not file_path.exists():
        return 0
    try:
        with open(file_path) as f:
            data = yaml.safe_load(f) or {}
        return len(data.get(key, []))
    except Exception:
        return 0


def _read_yaml_or_empty(file_path: Path) -> dict:
    if not file_path.exists():
        return {}
    try:
        with open(file_path) as f:
            return yaml.safe_load(f) or {}
    except Exception:
        return {}


def _count_nested(document: dict, outer_key: str, inner_key: str) -> tuple[int, int]:
    """(number of outer items, total of their inner lists), e.g. frameworks and requirements."""
    outer_items = document.get(outer_key) or []
    if not isinstance(outer_items, list):
        return 0, 0
    inner_total = sum(
        len(item.get(inner_key) or []) for item in outer_items if isinstance(item, dict)
    )
    return len(outer_items), inner_total


def _discover_pack(
    pack_dir: Path, libraries_path: Path, existing_packs: dict
) -> PackInfo | None:
    """Discover a pack from its directory.

    The relative path is computed from the pack's actual filesystem
    location, so packs never need to declare where they live.
    """
    pack_yaml = pack_dir / "pack.yaml"
    if not pack_yaml.exists():
        return None

    try:
        with open(pack_yaml) as f:
            pack_data = yaml.safe_load(f)

        pack_meta = pack_data.get("pack", {})
        slug = pack_meta.get("slug", pack_dir.name)
        pack_type = pack_meta.get("pack_type")
        if pack_type not in PACK_TYPES:
            raise ValueError(f"pack_type {pack_type!r} is not one of {PACK_TYPES}")
        relative_path = str(pack_dir.relative_to(libraries_path)).replace("\\", "/")

        # Count items from separate files
        component_count = _count_items_in_file(
            pack_dir / "components.yaml", "components"
        )
        threat_count = _count_items_in_file(pack_dir / "threats.yaml", "threats")
        countermeasure_count = _count_items_in_file(
            pack_dir / "countermeasures.yaml", "countermeasures"
        )
        taxonomy_count = _count_items_in_file(pack_dir / "taxonomy.yaml", "taxonomies")
        # The same counts library-packs' build_release.py writes to the catalog.
        framework_count, requirement_count = _count_nested(
            pack_data or {}, "frameworks", "requirements"
        )
        _, taxonomy_entry_count = _count_nested(
            _read_yaml_or_empty(pack_dir / "taxonomy.yaml"), "taxonomies", "entries"
        )
        template_count = len(list((pack_dir / "dfd-templates").glob("*.yaml")))

        return PackInfo(
            slug=slug,
            name=pack_meta.get("name", slug),
            description=pack_meta.get("description", ""),
            version=str(pack_meta.get("version", "0.0.0")),
            pack_type=pack_type,
            schema_version=pack_meta.get("schema_version", 1),
            author=pack_meta.get("author", ""),
            path=str(pack_dir),
            relative_path=relative_path,
            imported_versions=existing_packs.get(slug, []),
            component_count=component_count,
            threat_count=threat_count,
            countermeasure_count=countermeasure_count,
            taxonomy_count=taxonomy_count,
            taxonomy_entry_count=taxonomy_entry_count,
            framework_count=framework_count,
            requirement_count=requirement_count,
            template_count=template_count,
            depends_on=pack_meta.get("depends_on") or [],
            links_to=pack_meta.get("links_to") or [],
        )
    except Exception as e:
        logger.error(f"Error reading pack {pack_dir}: {e}")
        return None


def _imported_versions() -> dict[str, list[str]]:
    """The versions of each pack that are imported, newest first."""
    versions: dict[str, list[str]] = {}
    for pack in LibraryPack.objects.newest_first():
        versions.setdefault(pack.slug, []).append(pack.version)
    return versions


def discover_packs_from_source() -> list[PackInfo]:
    """
    Discover all packs from the libraries folder (the bundled packs).

    Scans the libraries/packs directory for packs and returns
    information about each pack found, including whether it exists in
    the database and if it needs updating. Never reads the pack catalog:
    seed, sync and the shipped-packs test rely on that.
    """
    existing_packs = _imported_versions()
    packs = _scan_bundled_packs(existing_packs)
    _resolve_dependencies(packs, existing_packs)
    return packs


def discover_available_packs() -> tuple[list[PackInfo], CatalogResult]:
    """Every pack a user can preview or import: bundled packs and catalog packs.

    A slug present in both is the bundled pack; its catalog entry is dropped,
    whatever the versions. Dependencies are resolved over the merged list, so a
    catalog pack that depends on `taxonomies/stride-taxonomy` finds the bundled
    STRIDE. Returns the catalog result too, for its availability flags.

    Bundled wins on purpose. The only pack in both places is STRIDE, a fixed
    model that does not get content updates; a fix to its pack ships with the
    next app release.
    """
    existing_packs = _imported_versions()
    packs = _scan_bundled_packs(existing_packs)
    catalog_result = load_catalog()
    bundled_slugs = {pack_info.slug for pack_info in packs}
    for entry in catalog_result.entries:
        if entry.slug in bundled_slugs:
            continue
        packs.append(
            PackInfo(
                slug=entry.slug,
                name=entry.name,
                description=entry.description,
                version=entry.version,
                pack_type=entry.pack_type,
                schema_version=entry.schema_version,
                author=entry.author,
                path="",
                relative_path=entry.path,
                imported_versions=existing_packs.get(entry.slug, []),
                component_count=entry.component_count,
                threat_count=entry.threat_count,
                countermeasure_count=entry.countermeasure_count,
                taxonomy_count=entry.taxonomy_count,
                taxonomy_entry_count=entry.taxonomy_entry_count,
                framework_count=entry.framework_count,
                requirement_count=entry.requirement_count,
                template_count=entry.template_count,
                depends_on=list(entry.depends_on),
                links_to=list(entry.links_to),
                catalog_entry=entry,
            )
        )
    _resolve_dependencies(packs, existing_packs)
    return packs, catalog_result


def available_pack_at(relative_path: str) -> PackInfo | None:
    """The bundled or catalog pack at relative_path, or None.

    Only a path the merged list contains is found, so a request cannot name a
    folder outside the packs root.
    """
    if not relative_path:
        return None
    packs, _ = discover_available_packs()
    return next(
        (pack_info for pack_info in packs if pack_info.relative_path == relative_path),
        None,
    )


@contextmanager
def open_pack(pack_info: PackInfo) -> Iterator[Path]:
    """Yield the folder holding one listed pack's files.

    A bundled pack yields its folder on disk. A catalog pack is downloaded into a
    temporary folder that is removed on exit, so every caller does its work
    inside the `with` block and keeps no path afterwards. CatalogPackError
    passes through.
    """
    if pack_info.catalog_entry is None:
        yield Path(pack_info.path)
        return
    with downloaded_pack(pack_info.catalog_entry) as pack_dir:
        yield pack_dir


def _scan_bundled_packs(existing_packs: dict) -> list[PackInfo]:
    """The packs on disk under the libraries folder, dependencies unresolved."""
    libraries_path = get_libraries_path()
    packs: list[PackInfo] = []

    if not libraries_path.exists():
        if settings.LIBRARIES_PATH:
            logger.warning(f"Libraries path does not exist: {libraries_path}")
        return packs

    # Scan for pack directories - support both flat and categorized structures
    def scan_directory(base_dir: Path):
        """Recursively scan for pack directories."""
        for item in base_dir.iterdir():
            if not item.is_dir():
                continue

            # Check if this directory is a pack (has pack.yaml)
            if (item / "pack.yaml").exists():
                pack_info = _discover_pack(item, libraries_path, existing_packs)
                if pack_info:
                    packs.append(pack_info)
            else:
                # This might be a category directory, scan it recursively
                scan_directory(item)

    scan_directory(libraries_path)
    return packs


def _resolve_dependencies(packs: list[PackInfo], existing_packs: dict) -> None:
    """Turn raw depends_on and links_to entries into
    {slug, path, name, pack_type, is_imported}.

    A dependency is a slug: `taxonomies/stride-taxonomy` and `stride-taxonomy`
    name the same pack, wherever it sits. `path` in the result is where the
    dependency was found in `packs`, or empty when it is not there.
    """
    pack_by_slug: dict[str, PackInfo] = {}
    for pack_info in packs:
        pack_by_slug.setdefault(pack_info.slug, pack_info)

    def resolve(entry: str | dict) -> dict:
        slug = _dependency_slug(entry)
        found = pack_by_slug.get(slug)
        return {
            "slug": slug,
            "path": found.relative_path if found else "",
            "name": found.name if found else slug,
            "pack_type": found.pack_type if found else "",
            "is_imported": slug in existing_packs,
        }

    for pack_info in packs:
        pack_info.depends_on = [resolve(entry) for entry in pack_info.depends_on]
        pack_info.links_to = [resolve(entry) for entry in pack_info.links_to]


def get_pack_preview_from_source(pack_relative_path: str) -> dict | None:
    """
    Get full pack content for preview, for a bundled or a catalog pack.

    Reads pack metadata from pack.yaml and components/threats/countermeasures
    from their respective YAML files. A catalog pack is downloaded for the
    length of the call.

    Args:
        pack_relative_path: The pack's path as the pack list gives it (e.g.
            "demo-component-libraries/demo-aws", "component-libraries/azure")

    Returns:
        Dictionary with pack metadata, components, threats, and countermeasures
        or None if pack not found
    """
    pack_info = available_pack_at(pack_relative_path)
    if pack_info is None:
        return None
    with open_pack(pack_info) as pack_dir:
        return _read_pack_preview(pack_dir)


def _read_pack_preview(pack_dir: Path) -> dict | None:
    try:
        with open(pack_dir / "pack.yaml") as f:
            pack_data = yaml.safe_load(f)
        return _extract_pack_preview(pack_dir, pack_data)
    except Exception as e:
        logger.error(f"Error reading pack {pack_dir.name}: {e}")
        return None


def get_pack_preview_from_database(pack: "LibraryPack") -> dict:
    """The same shape as a preview from files, for a version that is imported.

    Read from its rows: the catalog may have moved on to a newer version, and an
    uploaded pack's files are not kept.
    """
    from apps.compliance.models import StandardRequirement

    def entries(rows, *names):
        return [{name: getattr(row, name) for name in names} for row in rows]

    threats = []
    for threat in pack.threatlibrary_entries.prefetch_related(
        "taxonomy_entries__taxonomy_entry__taxonomy"
    ):
        [row] = entries([threat], "slug", "name", "description")
        row["taxonomy_entries"] = [
            {
                "taxonomy_slug": link.taxonomy_entry.taxonomy.slug,
                "external_id": link.taxonomy_entry.external_id,
                "title": link.taxonomy_entry.title,
            }
            for link in threat.taxonomy_entries.all()
        ]
        threats.append(row)
    taxonomies = []
    for taxonomy in pack.taxonomies.prefetch_related("entries"):
        listed = entries(taxonomy.entries.all(), "external_id", "title", "description")
        taxonomies.append(
            {
                "slug": taxonomy.slug,
                "name": taxonomy.name,
                "version": taxonomy.version,
                "description": taxonomy.description,
                "entry_count": len(listed),
                "entries": listed,
            }
        )
    return {
        "pack": {
            "slug": pack.slug,
            "name": pack.name,
            "description": pack.description,
            "version": pack.version,
            "pack_type": pack.pack_type,
            "author": pack.author,
        },
        "components": entries(
            pack.componentlibrary_entries.all(),
            "slug",
            "name",
            "category",
            "component_type",
            "description",
        ),
        "threats": threats,
        "countermeasures": entries(
            pack.countermeasurelibrary_entries.all(),
            "slug",
            "name",
            "category",
            "description",
        ),
        "requirements": [
            {
                "section_code": requirement.section_code,
                "name": requirement.name,
                "description": requirement.description,
                "framework_name": requirement.framework.name,
            }
            for requirement in StandardRequirement.objects.filter(
                framework__source_pack=pack
            ).select_related("framework")
        ],
        "taxonomies": taxonomies,
    }


def _extract_pack_preview(pack_dir: Path, pack_data: dict) -> dict:
    """
    Extract preview data from separate YAML files.

    Reads components/threats/countermeasures from their respective files
    in the pack directory.

    Args:
        pack_dir: Path to the pack directory
        pack_data: The pack.yaml content as a dictionary

    Returns:
        Structured preview dictionary with snake_case keys (auto-converted by middleware)
    """
    pack_meta = pack_data.get("pack", {})

    # Load components from components.yaml
    components = []
    components_file = pack_dir / "components.yaml"
    if components_file.exists():
        try:
            with open(components_file) as f:
                comp_data = yaml.safe_load(f) or {}
            for comp in comp_data.get("components", []):
                components.append(
                    {
                        "slug": comp.get("id", ""),
                        "name": comp.get("name", ""),
                        "category": comp.get("category", ""),
                        "component_type": comp.get("type", ""),
                        "description": comp.get("description", ""),
                    }
                )
        except Exception as e:
            logger.error(f"Error reading components.yaml in {pack_dir}: {e}")

    # Load threats from threats.yaml
    threats = []
    threats_file = pack_dir / "threats.yaml"
    if threats_file.exists():
        try:
            with open(threats_file) as f:
                threat_data = yaml.safe_load(f) or {}
            for threat in threat_data.get("threats", []):
                threats.append(
                    {
                        "slug": threat.get("id", ""),
                        "name": threat.get("name", ""),
                        "taxonomy_entries": [],
                        "description": threat.get("description", ""),
                    }
                )
        except Exception as e:
            logger.error(f"Error reading threats.yaml in {pack_dir}: {e}")

    # Build taxonomy entries from join files
    joins_dir = pack_dir / "joins"
    if joins_dir.exists():
        threat_slug_to_idx = {t["slug"]: i for i, t in enumerate(threats)}
        for join_file in joins_dir.glob("threats-*.yaml"):
            if join_file.name == "threats-countermeasures.yaml":
                continue
            try:
                with open(join_file) as f:
                    join_data = yaml.safe_load(f) or {}
                taxonomy_slug = join_data.get("taxonomy", "")
                for mapping in join_data.get("mappings", []):
                    threat_ref = mapping.get("threat", "")
                    idx = threat_slug_to_idx.get(threat_ref)
                    if idx is None:
                        continue
                    for entry_id in mapping.get("entries", []):
                        title = str(entry_id).replace("-", " ").title()
                        threats[idx]["taxonomy_entries"].append(
                            {
                                "taxonomy_slug": taxonomy_slug,
                                "external_id": str(entry_id),
                                "title": title,
                            }
                        )
            except Exception as e:
                logger.error(f"Error reading join file {join_file}: {e}")

    # Load countermeasures from countermeasures.yaml
    countermeasures = []
    cm_file = pack_dir / "countermeasures.yaml"
    if cm_file.exists():
        try:
            with open(cm_file) as f:
                cm_data = yaml.safe_load(f) or {}
            for cm in cm_data.get("countermeasures", []):
                countermeasures.append(
                    {
                        "slug": cm.get("id", ""),
                        "name": cm.get("name", ""),
                        "category": (cm.get("control_functions") or [""])[0],
                        "description": cm.get("description", ""),
                    }
                )
        except Exception as e:
            logger.error(f"Error reading countermeasures.yaml in {pack_dir}: {e}")

    # Extract requirements from the frameworks section
    requirements = []
    for framework in pack_data.get("frameworks", []):
        for req in framework.get("requirements", []):
            requirements.append(
                {
                    "section_code": req.get("section_code", ""),
                    "name": req.get("name", ""),
                    "description": req.get("description", ""),
                    "framework_name": framework.get("name", ""),
                }
            )

    # Load taxonomies from taxonomy.yaml
    taxonomies = []
    taxonomy_file = pack_dir / "taxonomy.yaml"
    if taxonomy_file.exists():
        try:
            with open(taxonomy_file) as f:
                tax_data = yaml.safe_load(f) or {}
            for taxonomy in tax_data.get("taxonomies", []):
                raw_entries = taxonomy.get("entries", [])
                entries = [
                    {
                        "external_id": entry.get("external_id", ""),
                        "title": entry.get("title", ""),
                        "description": entry.get("description", ""),
                    }
                    for entry in raw_entries
                ]
                taxonomies.append(
                    {
                        "slug": taxonomy.get("slug", ""),
                        "name": taxonomy.get("name", ""),
                        "version": str(taxonomy.get("version") or ""),
                        "description": taxonomy.get("description", ""),
                        "entry_count": len(raw_entries),
                        "entries": entries,
                    }
                )
        except Exception as e:
            logger.error(f"Error reading taxonomy.yaml in {pack_dir}: {e}")

    return {
        "pack": {
            "slug": pack_meta.get("slug", ""),
            "name": pack_meta.get("name", ""),
            "description": pack_meta.get("description", ""),
            "version": pack_meta.get("version", ""),
            "pack_type": pack_meta.get("pack_type", ""),
            "author": pack_meta.get("author", ""),
        },
        "components": components,
        "threats": threats,
        "countermeasures": countermeasures,
        "requirements": requirements,
        "taxonomies": taxonomies,
    }


@dataclass
class ValidationError:
    """A reference validation error."""

    file: str
    line: int | None
    ref_type: str  # 'component', 'threat', 'countermeasure', 'template_component'
    reference: str
    message: str


@dataclass
class ValidationWarning:
    """A structural validation warning that allows import with user confirmation."""

    file: str
    field: str
    message: str
    suggestion: str


@dataclass
class ValidationResult:
    """Result of pack validation."""

    success: bool
    pack_slug: str
    pack_name: str
    version: str
    errors: list[ValidationError] = field(default_factory=list)
    warnings: list[ValidationWarning] = field(default_factory=list)

    def to_dict(self):
        return {
            "success": self.success,
            "pack_slug": self.pack_slug,
            "pack_name": self.pack_name,
            "version": self.version,
            "errors": [
                {
                    "file": e.file,
                    "line": e.line,
                    "ref_type": e.ref_type,
                    "reference": e.reference,
                    "message": e.message,
                }
                for e in self.errors
            ],
            "warnings": [
                {
                    "file": w.file,
                    "field": w.field,
                    "message": w.message,
                    "suggestion": w.suggestion,
                }
                for w in self.warnings
            ],
            "error_count": len(self.errors),
            "warning_count": len(self.warnings),
        }


# Every key a pack may use. Anything else is refused, so a field that nothing
# reads can't creep in.
ALLOWED_PACK_KEYS = {
    "schema_version",
    "slug",
    "name",
    "version",
    "pack_type",
    "description",
    "author",
    "depends_on",
    "links_to",
}
ALLOWED_ENTRY_KEYS = {
    "components": {
        "id",
        "name",
        "description",
        "category",
        "type",
        "kind",
        "provider",
        "icon",
        "parent",
    },
    "threats": {"id", "name", "description"},
    "countermeasures": {"id", "name", "description", "control_functions"},
}

APPLIES_TO_VALUES = ("component", "flow", "both")
LEVEL_VALUES = ("info", "low", "medium", "high", "critical")
RETIRED_TEMPLATE_KEYS = {"authenticated": "authentication (a list of methods)"}
LEGACY_ZONE_TYPES = {
    "zoneInternet",
    "zoneInternal",
    "zoneRestricted",
    "zoneDmz",
    "zoneExternal",
}


def _refuse_unknown_keys(file_name, ref_type, entry, allowed, reference) -> list:
    return [
        ValidationError(
            file=file_name,
            line=None,
            ref_type=ref_type,
            reference=str(reference),
            message=f"'{reference}' has an unknown field: '{key}'. Remove it, or use "
            f"one of: {', '.join(sorted(allowed))}",
        )
        for key in entry
        if key not in allowed
    ]


def _validate_entry_keys(pack_path: Path) -> list:
    """Errors for fields nothing reads in components, threats and countermeasures."""
    found = []
    for key, allowed in ALLOWED_ENTRY_KEYS.items():
        file_name = f"{key}.yaml"
        for position, entry in enumerate(
            _read_yaml_or_empty(pack_path / file_name).get(key) or []
        ):
            if isinstance(entry, dict):
                found += _refuse_unknown_keys(
                    file_name,
                    key.removesuffix("s"),
                    entry,
                    allowed,
                    entry.get("id") or f"{key}[{position}]",
                )
    return found


def _slugs_in(document: dict, key: str) -> set[str]:
    """The slugs of a list in a YAML file. Anything malformed is left out."""
    entries = document.get(key)
    return {
        entry["slug"]
        for entry in (entries if isinstance(entries, list) else [])
        if isinstance(entry, dict) and isinstance(entry.get("slug"), str)
    }


@dataclass
class _KnownPack:
    """What can be said about a pack another one names, without a download."""

    pack_type: str = ""
    # The slugs of its taxonomies and requirement sets. None when they can't be
    # known, because the pack is only listed in the catalog.
    taxonomies: set | None = None
    frameworks: set | None = None


def _known_pack(pack_slug: str) -> _KnownPack | None:
    """The pack on disk, in the database or in the catalog. None for no pack."""
    if not pack_slug:
        return None
    pack_dir = _find_pack_dir_by_slug(get_libraries_path(), pack_slug)
    if pack_dir is not None:
        document = _read_yaml_or_empty(pack_dir / "pack.yaml")
        taxonomies = _read_yaml_or_empty(pack_dir / "taxonomy.yaml")
        return _KnownPack(
            pack_type=(document.get("pack") or {}).get("pack_type") or "",
            taxonomies=_slugs_in(taxonomies, "taxonomies"),
            frameworks=_slugs_in(document, "frameworks"),
        )
    imported = LibraryPack.objects.newest(pack_slug)
    if imported is not None:
        return _KnownPack(
            pack_type=imported.pack_type,
            taxonomies=set(imported.taxonomies.values_list("slug", flat=True)),
            frameworks=set(imported.frameworks.values_list("slug", flat=True)),
        )
    for entry in load_catalog().entries:
        if entry.slug == pack_slug:
            return _KnownPack(pack_type=entry.pack_type)
    return None


class _LinkTargets:
    """The taxonomies and requirement sets a pack's ``joins/`` may name: its own,
    those of the packs it names, and those already imported."""

    def __init__(self, pack_path: Path, pack_data: dict, named_packs: list):
        from apps.compliance.models import StandardFramework

        own_taxonomies = _read_yaml_or_empty(pack_path / "taxonomy.yaml")
        self.known = {
            "taxonomy": _slugs_in(own_taxonomies, "taxonomies")
            | set(ExternalTaxonomy.objects.values_list("slug", flat=True)),
            "framework": _slugs_in(pack_data, "frameworks")
            | set(StandardFramework.objects.values_list("slug", flat=True)),
        }
        # A linked pack that is only in the catalog can hold the missing one.
        self.can_tell = {"taxonomy": True, "framework": True}
        for named in named_packs:
            if named is None:
                self.can_tell = {"taxonomy": False, "framework": False}
                continue
            for kind, slugs, pack_type in (
                ("taxonomy", named.taxonomies, LibraryPack.PackType.TAXONOMY),
                ("framework", named.frameworks, LibraryPack.PackType.REQUIREMENTS),
            ):
                if slugs is not None:
                    self.known[kind] |= slugs
                elif named.pack_type == pack_type:
                    self.can_tell[kind] = False

    def error(self, kind: str, slug, file_name: str) -> "ValidationError | None":
        slug = str(slug or "")
        if not slug or slug in self.known[kind] or not self.can_tell[kind]:
            return None
        noun = "Taxonomy" if kind == "taxonomy" else "Requirement set"
        return ValidationError(
            file=f"joins/{file_name}",
            line=None,
            ref_type=kind,
            reference=slug,
            message=f"{noun} '{slug}' not found. Add the pack that has it to "
            "links_to in pack.yaml, or correct the name. It can differ from the "
            "name of its pack.",
        )


def _validate_join_entry(threat_ref: str, threat_entry: dict) -> list:
    """Errors for a component-threat join entry's `applies_to`, `flow_types`
    and `severity` (section 6.2)."""
    found = []

    def error(message):
        found.append(
            ValidationError(
                file="joins/components-threats.yaml",
                line=None,
                ref_type="threat",
                reference=threat_ref,
                message=message,
            )
        )

    applies_to = threat_entry.get("applies_to", "component")
    if applies_to not in APPLIES_TO_VALUES:
        error(
            f"Join '{threat_ref}': applies_to '{applies_to}' is not one of "
            f"{', '.join(APPLIES_TO_VALUES)}"
        )
    flow_types = threat_entry.get("flow_types")
    if flow_types is not None:
        values = flow_types if isinstance(flow_types, list) else [flow_types]
        bad = [v for v in values if v not in FLOW_TYPES and v != ANY_FLOW_TYPE]
        if bad or not isinstance(flow_types, (list, str)):
            error(
                f"Join '{threat_ref}': flow_types {bad or flow_types} are not flow "
                f"types (use {', '.join(FLOW_TYPES)} or 'any')"
            )
        if applies_to == "component":
            error(
                f"Join '{threat_ref}': flow_types is set on an entry with "
                "applies_to: component"
            )
    severity = threat_entry.get("severity")
    if severity is not None and severity not in LEVEL_VALUES:
        error(
            f"Join '{threat_ref}': severity '{severity}' is not one of "
            f"{', '.join(LEVEL_VALUES)}"
        )
    return found


def _validate_template_canvas(template_name: str, canvas_data: dict) -> list:
    """Errors for the type and authentication keys of a template canvas (M19, S2).

    These are what refuse an old template: a legacy `zoneType`, a `flowType`
    or `kind` outside the spec lists, a `trustLevel` outside 0 to 100, an
    `authentication` that is not a list, and the retired `authenticated`.
    """
    found = []

    def error(reference, message):
        found.append(
            ValidationError(
                file=f"dfd-templates/{template_name}",
                line=None,
                ref_type="template",
                reference=reference,
                message=message,
            )
        )

    for node in canvas_data.get("nodes", []) or []:
        if not isinstance(node, dict):
            continue
        data = node.get("data") or {}
        node_id = str(node.get("id", "?"))
        zone_type = data.get("zoneType", data.get("zone_type"))
        if (
            node.get("type") == "trustZone"
            and zone_type is not None
            and zone_type not in ZONE_TYPES
        ):
            hint = (
                " (legacy value; use 'trust' or 'network')"
                if zone_type in LEGACY_ZONE_TYPES
                else ""
            )
            error(
                node_id,
                f"Node '{node_id}': zoneType '{zone_type}' is not a zone type{hint}",
            )
        trust_level = data.get("trustLevel", data.get("trust_level"))
        if trust_level is not None and (
            isinstance(trust_level, bool)
            or not isinstance(trust_level, int)
            or not 0 <= trust_level <= 100
        ):
            error(
                node_id,
                f"Node '{node_id}': trustLevel '{trust_level}' must be 0 to 100",
            )
        kind = data.get("kind")
        if kind is not None and kind not in ASSET_TYPES:
            error(
                node_id,
                f"Node '{node_id}': kind '{kind}' is not a CycloneDX asset type",
            )
    for edge in canvas_data.get("edges", []) or []:
        if not isinstance(edge, dict):
            continue
        data = edge.get("data") or {}
        edge_id = str(edge.get("id", "?"))
        flow_type = data.get("flowType", data.get("flow_type"))
        if flow_type is not None and flow_type not in FLOW_TYPES:
            error(
                edge_id, f"Edge '{edge_id}': flowType '{flow_type}' is not a flow type"
            )
        boundary_type = data.get("boundaryType", data.get("boundary_type"))
        if boundary_type is not None and boundary_type not in BOUNDARY_TYPES:
            error(
                edge_id,
                f"Edge '{edge_id}': boundaryType '{boundary_type}' is not a boundary type",
            )
        for key, replacement in RETIRED_TEMPLATE_KEYS.items():
            if key in data:
                error(
                    edge_id, f"Edge '{edge_id}': '{key}' is retired; use {replacement}"
                )
        authentication = data.get("authentication")
        if authentication is not None and not isinstance(authentication, list):
            error(
                edge_id, f"Edge '{edge_id}': authentication must be a list of methods"
            )
        elif authentication is not None:
            # Same rule as the API and sync: 'none' cannot sit beside a method.
            try:
                clean_type_list(authentication, field="authentication")
            except ValueError as problem:
                error(edge_id, f"Edge '{edge_id}': {problem}")
    return found


def validate_pack(pack_path: Path) -> ValidationResult:
    """
    Validate a pack's structure and references without importing.

    Performs two categories of checks:
    1. Structural checks: metadata, enum values, slug vs id key usage
    2. Reference checks: cross-file references in joins and templates

    Errors block import entirely. Warnings allow "Import Anyway".

    Args:
        pack_path: Path to the pack directory

    Returns:
        ValidationResult with any errors or warnings found
    """
    pack_yaml = pack_path / "pack.yaml"

    if not pack_yaml.exists():
        return ValidationResult(
            success=False,
            pack_slug="",
            pack_name="",
            version="",
            errors=[
                ValidationError(
                    file="pack.yaml",
                    line=None,
                    ref_type="pack",
                    reference="",
                    message="pack.yaml not found",
                )
            ],
        )

    try:
        with open(pack_yaml) as f:
            pack_data = yaml.safe_load(f)
    except Exception as e:
        return ValidationResult(
            success=False,
            pack_slug="",
            pack_name="",
            version="",
            errors=[
                ValidationError(
                    file="pack.yaml",
                    line=None,
                    ref_type="pack",
                    reference="",
                    message=f"Failed to parse pack.yaml: {e}",
                )
            ],
        )

    pack_meta = pack_data.get("pack", {})
    slug = pack_meta.get("slug", "")
    name = pack_meta.get("name", slug)
    version = str(pack_meta.get("version", "0.0.0"))

    errors = []
    warnings = []

    # Structural checks

    # Required metadata fields
    required_metadata = ["slug", "name", "version", "pack_type"]
    for required_field in required_metadata:
        if required_field not in pack_meta:
            errors.append(
                ValidationError(
                    file="pack.yaml",
                    line=None,
                    ref_type="pack",
                    reference=required_field,
                    message=f"Missing required field: {required_field}",
                )
            )

    # Schema version check
    schema_version = pack_meta.get("schema_version")
    if schema_version is None:
        warnings.append(
            ValidationWarning(
                file="pack.yaml",
                field="schema_version",
                message="Missing schema_version field",
                suggestion="Add 'schema_version: 1' to the pack section. This will be required in a future release.",
            )
        )
    elif schema_version not in SUPPORTED_SCHEMA_VERSIONS:
        errors.append(
            ValidationError(
                file="pack.yaml",
                line=None,
                ref_type="pack",
                reference="schema_version",
                message=(
                    f"Unsupported schema_version: {schema_version}."
                    f" Supported versions: {sorted(SUPPORTED_SCHEMA_VERSIONS)}"
                ),
            )
        )

    # Pack slug format
    if slug and not _is_valid_slug(slug):
        warnings.append(
            ValidationWarning(
                file="pack.yaml",
                field="slug",
                message=f"Pack slug '{slug}' does not match expected format",
                suggestion="Slugs should be lowercase alphanumeric with hyphens (e.g. 'my-pack-name').",
            )
        )

    errors.extend(
        _refuse_unknown_keys(
            "pack.yaml", "pack", pack_meta, ALLOWED_PACK_KEYS, slug or "pack"
        )
    )
    errors.extend(_validate_entry_keys(pack_path))

    # The type decides which list a pack is in, so an unknown one is refused.
    pack_type_value = pack_meta.get("pack_type")
    if pack_type_value and pack_type_value not in LibraryPack.PackType.values:
        errors.append(
            ValidationError(
                file="pack.yaml",
                line=None,
                ref_type="pack",
                reference="pack_type",
                message=f"Unknown pack_type: '{pack_type_value}'. Use one of: "
                f"{', '.join(LibraryPack.PackType.values)}",
            )
        )
    if pack_type_value == LibraryPack.PackType.COMPONENTS and (
        pack_data.get("frameworks") or (pack_path / "taxonomy.yaml").exists()
    ):
        errors.append(
            ValidationError(
                file="pack.yaml",
                line=None,
                ref_type="pack",
                reference="pack_type",
                message="A components pack can't contain requirement sets or "
                "taxonomies. Put them in packs of their own and name those in "
                "links_to.",
            )
        )

    # Packs it links to. Each is optional, so none has to be imported.
    linked_packs = []
    for link_entry in pack_meta.get("links_to") or []:
        linked_slug = _dependency_slug(link_entry)
        linked_pack = _known_pack(linked_slug)
        linked_packs.append(linked_pack)
        if linked_pack is None:
            catalog = load_catalog()
            if catalog.available or not catalog.enabled:
                warnings.append(
                    ValidationWarning(
                        file="pack.yaml",
                        field="links_to",
                        message=f"No pack '{linked_slug}' is imported or in the catalog",
                        suggestion="Check the name. Its links are kept, and switch "
                        "on when a pack with this name is imported.",
                    )
                )
        elif linked_pack.pack_type == LibraryPack.PackType.COMPONENTS:
            warnings.append(
                ValidationWarning(
                    file="pack.yaml",
                    field="links_to",
                    message=f"'{linked_slug}' is a components pack",
                    suggestion="links_to is for taxonomy and requirement packs. Use "
                    "depends_on for a pack whose threats or controls this one uses.",
                )
            )

    # Packs it needs: on disk or in the database
    needed_packs = []
    depends_on_entries = pack_meta.get("depends_on") or []
    if depends_on_entries:
        libraries_path = get_libraries_path()
        for dep_entry in depends_on_entries:
            dep_slug = _dependency_slug(dep_entry)
            # Check on disk
            dep_dir = _find_pack_dir_by_slug(libraries_path, dep_slug)
            # Check in DB
            dep_in_db = LibraryPack.objects.filter(slug=dep_slug).exists()

            if not dep_dir and not dep_in_db:
                warnings.append(
                    ValidationWarning(
                        file="pack.yaml",
                        field="depends_on",
                        message=f"Dependency '{dep_slug}' not found on disk or in database",
                        suggestion="Import the dependency pack first or verify the slug/path is correct.",
                    )
                )
            needed_pack = _known_pack(dep_slug)
            needed_packs.append(needed_pack)
            if needed_pack and needed_pack.pack_type in (
                LibraryPack.PackType.TAXONOMY,
                LibraryPack.PackType.REQUIREMENTS,
            ):
                warnings.append(
                    ValidationWarning(
                        file="pack.yaml",
                        field="depends_on",
                        message=f"'{dep_slug}' is a "
                        f"{LibraryPack.PackType(needed_pack.pack_type).label.lower()} "
                        "pack, which nobody should be made to import",
                        suggestion="Move it from depends_on to links_to.",
                    )
                )

    # Framework entries use 'slug' not 'id'; check for duplicate section_codes
    for framework_data in pack_data.get("frameworks", []):
        if "id" in framework_data and "slug" not in framework_data:
            warnings.append(
                ValidationWarning(
                    file="pack.yaml",
                    field="frameworks[].id",
                    message=f"Requirement set uses 'id' instead of 'slug' (id: '{framework_data['id']}')",
                    suggestion="Rename 'id' to 'slug'. They use 'slug' because they are shared across packs.",
                )
            )
        fw_slug = framework_data.get("slug", framework_data.get("id", ""))
        if fw_slug and not _is_valid_slug(fw_slug):
            warnings.append(
                ValidationWarning(
                    file="pack.yaml",
                    field="frameworks[].slug",
                    message=f"Requirement set slug '{fw_slug}' does not match slug format",
                    suggestion="Slugs should be lowercase alphanumeric with hyphens (e.g. 'my-framework').",
                )
            )
        seen_section_codes: set[str] = set()
        for req in framework_data.get("requirements", []):
            section_code = req.get("section_code", "")
            if section_code:
                if section_code in seen_section_codes:
                    errors.append(
                        ValidationError(
                            file="pack.yaml",
                            line=None,
                            ref_type="framework",
                            reference=section_code,
                            message=f"Duplicate section_code '{section_code}' in requirement set '{fw_slug}'",
                        )
                    )
                else:
                    seen_section_codes.add(section_code)

    # Taxonomy entries use 'slug' not 'id'; check for duplicate external_ids
    taxonomy_file = pack_path / "taxonomy.yaml"
    if taxonomy_file.exists():
        try:
            with open(taxonomy_file) as f:
                tax_data = yaml.safe_load(f) or {}
            for taxonomy_data in tax_data.get("taxonomies", []):
                if "id" in taxonomy_data and "slug" not in taxonomy_data:
                    warnings.append(
                        ValidationWarning(
                            file="taxonomy.yaml",
                            field="taxonomies[].id",
                            message=f"Taxonomy uses 'id' instead of 'slug' (id: '{taxonomy_data['id']}')",
                            suggestion=(
                                "Rename 'id' to 'slug'. Taxonomies use 'slug'"
                                " because they are shared across packs."
                            ),
                        )
                    )
                tax_slug = taxonomy_data.get("slug", taxonomy_data.get("id", ""))
                if tax_slug and not _is_valid_slug(tax_slug):
                    warnings.append(
                        ValidationWarning(
                            file="taxonomy.yaml",
                            field="taxonomies[].slug",
                            message=f"Taxonomy slug '{tax_slug}' does not match slug format",
                            suggestion="Slugs should be lowercase alphanumeric with hyphens (e.g. 'my-taxonomy').",
                        )
                    )
                seen_external_ids: set[str] = set()
                for entry in taxonomy_data.get("entries", []):
                    external_id = str(entry.get("external_id", ""))
                    if external_id:
                        if external_id in seen_external_ids:
                            errors.append(
                                ValidationError(
                                    file="taxonomy.yaml",
                                    line=None,
                                    ref_type="taxonomy",
                                    reference=external_id,
                                    message=f"Duplicate external_id '{external_id}' in taxonomy '{tax_slug}'",
                                )
                            )
                        else:
                            seen_external_ids.add(external_id)
        except Exception:
            logger.debug(
                "Parse error in taxonomy file, caught in reference checks below"
            )

    # Components must have 'id', check for duplicates
    components_file = pack_path / "components.yaml"
    if components_file.exists():
        try:
            with open(components_file) as f:
                comp_data = yaml.safe_load(f) or {}
            valid_categories = {
                "process",
                "datastore",
                "external_human_actor",
                "external_system_actor",
            }
            seen_component_ids: set[str] = set()
            for i, comp in enumerate(comp_data.get("components", [])):
                if "id" not in comp:
                    errors.append(
                        ValidationError(
                            file="components.yaml",
                            line=None,
                            ref_type="component",
                            reference=f"components[{i}]",
                            message=f"Component at index {i} has no 'id' field",
                        )
                    )
                else:
                    comp_id = comp.get("id", "")
                    if comp_id in seen_component_ids:
                        errors.append(
                            ValidationError(
                                file="components.yaml",
                                line=None,
                                ref_type="component",
                                reference=comp_id,
                                message=f"Duplicate component id '{comp_id}' at index {i}",
                            )
                        )
                    else:
                        seen_component_ids.add(comp_id)
                    if comp_id and not _is_valid_slug(comp_id):
                        warnings.append(
                            ValidationWarning(
                                file="components.yaml",
                                field="id",
                                message=f"Component id '{comp_id}' does not match slug format",
                                suggestion="Slugs should be lowercase alphanumeric with hyphens (e.g. 'my-component').",
                            )
                        )
                category_value = comp.get("category", "")
                if category_value and category_value not in valid_categories:
                    errors.append(
                        ValidationError(
                            file="components.yaml",
                            line=None,
                            ref_type="component",
                            reference=comp.get("id", f"[{i}]"),
                            message=(
                                f"Component '{comp.get('id', f'[{i}]')}'"
                                f" has unknown category: '{category_value}'. Use one of: "
                                f"{', '.join(sorted(valid_categories))}"
                            ),
                        )
                    )
                kind_value = comp.get("kind", "")
                if kind_value and kind_value not in ASSET_TYPES:
                    errors.append(
                        ValidationError(
                            file="components.yaml",
                            line=None,
                            ref_type="component",
                            reference=comp.get("id", f"[{i}]"),
                            message=(
                                f"Component '{comp.get('id', f'[{i}]')}'"
                                f" has unknown kind: '{kind_value}'. Use a CycloneDX asset type."
                            ),
                        )
                    )
        except Exception:
            logger.debug("Failed to parse components.yaml for validation")

    # Threats must have 'id', check for duplicates
    threats_file = pack_path / "threats.yaml"
    if threats_file.exists():
        try:
            with open(threats_file) as f:
                threat_data = yaml.safe_load(f) or {}
            seen_threat_ids: set[str] = set()
            for i, threat in enumerate(threat_data.get("threats", [])):
                if "id" not in threat:
                    errors.append(
                        ValidationError(
                            file="threats.yaml",
                            line=None,
                            ref_type="threat",
                            reference=f"threats[{i}]",
                            message=f"Threat at index {i} has no 'id' field",
                        )
                    )
                else:
                    threat_id = threat.get("id", "")
                    if threat_id in seen_threat_ids:
                        errors.append(
                            ValidationError(
                                file="threats.yaml",
                                line=None,
                                ref_type="threat",
                                reference=threat_id,
                                message=f"Duplicate threat id '{threat_id}' at index {i}",
                            )
                        )
                    else:
                        seen_threat_ids.add(threat_id)
                    if threat_id and not _is_valid_slug(threat_id):
                        warnings.append(
                            ValidationWarning(
                                file="threats.yaml",
                                field="id",
                                message=f"Threat id '{threat_id}' does not match slug format",
                                suggestion="Slugs should be lowercase alphanumeric with hyphens (e.g. 'my-threat').",
                            )
                        )
        except Exception:
            logger.debug("Failed to parse threats.yaml for validation")

    # Countermeasures must have 'id', check for duplicates and control functions
    valid_control_functions = {
        "preventive",
        "detective",
        "corrective",
        "deterrent",
        "recovery",
        "compensating",
    }
    cm_file = pack_path / "countermeasures.yaml"
    if cm_file.exists():
        try:
            with open(cm_file) as f:
                cm_data_raw = yaml.safe_load(f) or {}
            seen_cm_ids: set[str] = set()
            for i, cm in enumerate(cm_data_raw.get("countermeasures", [])):
                cm_id = cm.get("id", "")
                if "id" not in cm:
                    errors.append(
                        ValidationError(
                            file="countermeasures.yaml",
                            line=None,
                            ref_type="countermeasure",
                            reference=f"countermeasures[{i}]",
                            message=f"Countermeasure at index {i} has no 'id' field",
                        )
                    )
                elif cm_id:
                    if cm_id in seen_cm_ids:
                        errors.append(
                            ValidationError(
                                file="countermeasures.yaml",
                                line=None,
                                ref_type="countermeasure",
                                reference=cm_id,
                                message=f"Duplicate countermeasure id '{cm_id}' at index {i}",
                            )
                        )
                    else:
                        seen_cm_ids.add(cm_id)
                    if not _is_valid_slug(cm_id):
                        warnings.append(
                            ValidationWarning(
                                file="countermeasures.yaml",
                                field="id",
                                message=f"Countermeasure id '{cm_id}' does not match slug format",
                                suggestion=(
                                    "Slugs should be lowercase alphanumeric"
                                    " with hyphens (e.g. 'my-countermeasure')."
                                ),
                            )
                        )
                control_functions_value = cm.get("control_functions", [])
                if isinstance(control_functions_value, list):
                    for fn in control_functions_value:
                        if fn not in valid_control_functions:
                            warnings.append(
                                ValidationWarning(
                                    file="countermeasures.yaml",
                                    field="control_functions",
                                    message=(
                                        f"Countermeasure '{cm_id or f'[{i}]'}'"
                                        f" has unknown control function: '{fn}'"
                                    ),
                                    suggestion=f"Use one of: {', '.join(sorted(valid_control_functions))}",
                                )
                            )
        except Exception:
            logger.debug("Failed to parse countermeasures.yaml for validation")

    # =========================================================================
    # Reference checks (existing logic)
    # =========================================================================

    # Collect all defined items in this pack
    pack_components = set()
    pack_threats = set()
    pack_countermeasures = set()

    # Load components from components.yaml
    components_file = pack_path / "components.yaml"
    if components_file.exists():
        try:
            with open(components_file) as f:
                comp_data = yaml.safe_load(f) or {}
            for comp in comp_data.get("components", []):
                comp_id = comp.get("id", "")
                if comp_id:
                    pack_components.add(comp_id)
        except Exception as e:
            errors.append(
                ValidationError(
                    file="components.yaml",
                    line=None,
                    ref_type="component",
                    reference="",
                    message=f"Failed to parse: {e}",
                )
            )

    # Load threats from threats.yaml
    threats_file = pack_path / "threats.yaml"
    if threats_file.exists():
        try:
            with open(threats_file) as f:
                threat_data = yaml.safe_load(f) or {}
            for threat in threat_data.get("threats", []):
                threat_id = threat.get("id", "")
                if threat_id:
                    pack_threats.add(threat_id)
        except Exception as e:
            errors.append(
                ValidationError(
                    file="threats.yaml",
                    line=None,
                    ref_type="threat",
                    reference="",
                    message=f"Failed to parse: {e}",
                )
            )

    # Load countermeasures from countermeasures.yaml
    cm_file = pack_path / "countermeasures.yaml"
    if cm_file.exists():
        try:
            with open(cm_file) as f:
                cm_data = yaml.safe_load(f) or {}
            for cm in cm_data.get("countermeasures", []):
                cm_id = cm.get("id", "")
                if cm_id:
                    pack_countermeasures.add(cm_id)
        except Exception as e:
            errors.append(
                ValidationError(
                    file="countermeasures.yaml",
                    line=None,
                    ref_type="countermeasure",
                    reference="",
                    message=f"Failed to parse: {e}",
                )
            )

    # Validate joins
    joins_dir = pack_path / "joins"
    link_targets = _LinkTargets(pack_path, pack_data, [*linked_packs, *needed_packs])
    if joins_dir.exists():
        # Validate component-threat joins
        ct_file = joins_dir / "components-threats.yaml"
        if ct_file.exists():
            try:
                with open(ct_file) as f:
                    ct_data = yaml.safe_load(f) or {}
                for mapping in ct_data.get("mappings", []):
                    comp_ref = mapping.get("component", "")
                    if (
                        comp_ref
                        and "/" not in comp_ref
                        and comp_ref not in pack_components
                    ):
                        errors.append(
                            ValidationError(
                                file="joins/components-threats.yaml",
                                line=None,
                                ref_type="component",
                                reference=comp_ref,
                                message=f"Component '{comp_ref}' not found in pack",
                            )
                        )

                    for threat_entry in mapping.get("threats", []):
                        if not isinstance(threat_entry, dict):
                            errors.append(
                                ValidationError(
                                    file="joins/components-threats.yaml",
                                    line=None,
                                    ref_type="threat",
                                    reference=str(threat_entry),
                                    message=(
                                        f"Invalid threat entry format: expected a dict "
                                        f"with 'threat' and 'applies_to' keys, got "
                                        f"{type(threat_entry).__name__} '{threat_entry}'"
                                    ),
                                )
                            )
                            continue
                        threat_ref = threat_entry.get("threat", "")
                        errors.extend(_validate_join_entry(threat_ref, threat_entry))
                        if (
                            threat_ref
                            and "/" not in threat_ref
                            and threat_ref not in pack_threats
                        ):
                            errors.append(
                                ValidationError(
                                    file="joins/components-threats.yaml",
                                    line=None,
                                    ref_type="threat",
                                    reference=threat_ref,
                                    message=f"Threat '{threat_ref}' not found in this pack",
                                )
                            )
            except Exception as e:
                errors.append(
                    ValidationError(
                        file="joins/components-threats.yaml",
                        line=None,
                        ref_type="join",
                        reference="",
                        message=f"Failed to parse: {e}",
                    )
                )

        # Validate threat-countermeasure joins
        tc_file = joins_dir / "threats-countermeasures.yaml"
        if tc_file.exists():
            try:
                with open(tc_file) as f:
                    tc_data = yaml.safe_load(f) or {}
                for mapping in tc_data.get("mappings", []):
                    threat_ref = mapping.get("threat", "")
                    if (
                        threat_ref
                        and "/" not in threat_ref
                        and threat_ref not in pack_threats
                    ):
                        errors.append(
                            ValidationError(
                                file="joins/threats-countermeasures.yaml",
                                line=None,
                                ref_type="threat",
                                reference=threat_ref,
                                message=f"Threat '{threat_ref}' not found in this pack",
                            )
                        )

                    for cm_ref in mapping.get("countermeasures", []):
                        if "/" not in cm_ref and cm_ref not in pack_countermeasures:
                            errors.append(
                                ValidationError(
                                    file="joins/threats-countermeasures.yaml",
                                    line=None,
                                    ref_type="countermeasure",
                                    reference=cm_ref,
                                    message=f"Countermeasure '{cm_ref}' not found in this pack",
                                )
                            )
            except Exception as e:
                errors.append(
                    ValidationError(
                        file="joins/threats-countermeasures.yaml",
                        line=None,
                        ref_type="join",
                        reference="",
                        message=f"Failed to parse: {e}",
                    )
                )

        # Validate threat-taxonomy joins
        for join_file in joins_dir.glob("threats-*.yaml"):
            if join_file.name == "threats-countermeasures.yaml":
                continue
            try:
                with open(join_file) as f:
                    join_data = yaml.safe_load(f) or {}
                if unknown := link_targets.error(
                    "taxonomy", join_data.get("taxonomy"), join_file.name
                ):
                    errors.append(unknown)

                # Also validate threat references in mappings
                for mapping in join_data.get("mappings", []):
                    threat_ref = mapping.get("threat", "")
                    if (
                        threat_ref
                        and "/" not in threat_ref
                        and threat_ref not in pack_threats
                    ):
                        errors.append(
                            ValidationError(
                                file=f"joins/{join_file.name}",
                                line=None,
                                ref_type="threat",
                                reference=threat_ref,
                                message=f"Threat '{threat_ref}' not found in this pack",
                            )
                        )
            except Exception as e:
                errors.append(
                    ValidationError(
                        file=f"joins/{join_file.name}",
                        line=None,
                        ref_type="join",
                        reference="",
                        message=f"Failed to parse: {e}",
                    )
                )

    # Validate links to requirements against the requirement sets in the DB
    if joins_dir.exists():
        from apps.compliance.models import StandardFramework, StandardRequirement

        for overlay_file in joins_dir.glob("countermeasures-*.yaml"):
            if "threats" in overlay_file.name:
                continue
            try:
                with open(overlay_file) as f:
                    overlay_data = yaml.safe_load(f) or {}
                framework_slug = overlay_data.get("framework", "")
                if not framework_slug:
                    continue

                framework = (
                    StandardFramework.objects.filter(slug=framework_slug)
                    .order_by("-source_pack__version_key", "-source_pack_id")
                    .first()
                )
                if not framework:
                    # Its links wait until it is imported.
                    if unknown := link_targets.error(
                        "framework", framework_slug, overlay_file.name
                    ):
                        errors.append(unknown)
                    continue

                # Framework exists — validate each section_code
                framework_section_codes = set(
                    StandardRequirement.objects.filter(framework=framework).values_list(
                        "section_code", flat=True
                    )
                )
                for mapping in overlay_data.get("mappings", []):
                    for req_code in mapping.get("requirements", []):
                        if str(req_code) not in framework_section_codes:
                            warnings.append(
                                ValidationWarning(
                                    file=f"joins/{overlay_file.name}",
                                    field="requirements",
                                    message=(
                                        f"section_code '{req_code}' not found in"
                                        f" requirement set '{framework_slug}'"
                                    ),
                                    suggestion="That link will be left out.",
                                )
                            )
            except Exception as e:
                errors.append(
                    ValidationError(
                        file=f"joins/{overlay_file.name}",
                        line=None,
                        ref_type="overlay",
                        reference="",
                        message=f"Failed to parse: {e}",
                    )
                )

        # Links from one requirement set to another
        for mapping_file in sorted(joins_dir.glob("requirements-*.yaml")):
            mapping_data = _read_yaml_or_empty(mapping_file)
            for key in ("source_framework", "framework"):
                if unknown := link_targets.error(
                    "framework", mapping_data.get(key), mapping_file.name
                ):
                    errors.append(unknown)

    # Validate DFD templates
    templates_dir = pack_path / "dfd-templates"

    if templates_dir.exists():
        for template_file in list(templates_dir.glob("*.yaml")) + list(
            templates_dir.glob("*.yml")
        ):
            try:
                with open(template_file) as f:
                    template_data = yaml.safe_load(f)

                canvas_data = template_data.get("canvas_data", {})
                errors.extend(
                    _validate_template_canvas(template_file.name, canvas_data or {})
                )
                for node in canvas_data.get("nodes", []):
                    comp_ref = node.get("data", {}).get("component_ref")
                    if (
                        comp_ref
                        and "/" not in comp_ref
                        and comp_ref not in pack_components
                    ):
                        errors.append(
                            ValidationError(
                                file=f"dfd-templates/{template_file.name}",
                                line=None,
                                ref_type="template_component",
                                reference=comp_ref,
                                message=f"Component '{comp_ref}' not found in this pack",
                            )
                        )
            except Exception as e:
                errors.append(
                    ValidationError(
                        file=f"dfd-templates/{template_file.name}",
                        line=None,
                        ref_type="template",
                        reference="",
                        message=f"Failed to parse: {e}",
                    )
                )

    return ValidationResult(
        success=len(errors) == 0,
        pack_slug=slug,
        pack_name=name,
        version=version,
        errors=errors,
        warnings=warnings,
    )
