"""Importing packs: from a folder of YAML files to library rows.

Every version of a pack is its own set of rows, written once and never changed.
Importing a newer version puts it beside the old one, and applies it to nothing:
someone says where (``placement.py``).

A pack can link to another pack's entries (``aws/s3-data-tampering``). The link
points to the newest version imported at that moment and counts for the same
entry in every other version.

The packs in ``depends_on`` are needed, so they are imported first. Those in
``links_to`` are a choice: only the ones someone picked come along. Every link is
kept either way. One to a requirement set or taxonomy that isn't imported waits
as a ``PendingMapping``, and is applied when it is.
"""

import logging
from collections.abc import Iterable
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path

import yaml
from django.db import transaction

from apps.compliance.models import (
    CountermeasureLibraryStandard,
    StandardFramework,
    StandardRequirement,
    StandardRequirementMapping,
)
from apps.diagrams.canvas import normalize_canvas
from apps.diagrams.models import DFDTemplatesLibrary
from apps.systems.crossing import ANY_FLOW_TYPE, ASSET_TYPES, FLOW_TYPES
from apps.systems.models import ComponentLibrary
from apps.threats.models import (
    ComponentLibraryThreat,
    ControlCategory,
    CountermeasureLibrary,
    CountermeasureLibraryThreat,
    ExternalTaxonomy,
    Severity,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatLibraryTaxonomyEntry,
)

from .catalog import CatalogPackError
from .models import LibraryPack, LibraryPackDependency, PendingMapping
from .services import (
    PackInfo,
    ValidationResult,
    _dependency_slug,
    discover_available_packs,
    open_pack,
    validate_pack,
)

logger = logging.getLogger(__name__)

MAX_ICON_BYTES = 256 * 1024


@dataclass
class ImportResult:
    """Result of a pack import operation."""

    success: bool
    pack_slug: str
    pack_name: str
    version: str
    message: str
    components_created: int = 0
    threats_created: int = 0
    countermeasures_created: int = 0
    templates_created: int = 0
    taxonomies_created: int = 0
    frameworks_created: int = 0
    pack_id: int | None = None
    # False when this version was already there.
    created: bool = False
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)

    def to_dict(self):
        return {name: getattr(self, name) for name in self.__dataclass_fields__}


class DependencyImportStatus(StrEnum):
    """How import_pack_with_dependencies ended."""

    # The requested pack was imported (result is its ImportResult).
    IMPORTED = "imported"
    # No bundled or catalog pack has the slug.
    NOT_FOUND = "not_found"
    # The dependencies form a cycle (message names the packs).
    CYCLE = "cycle"
    # A pack chosen to come along isn't one it links to (message names it).
    NOT_LINKED = "not_linked"
    # A dependency did not validate or import (result says why).
    DEPENDENCY_FAILED = "dependency_failed"
    # A pack could not be downloaded (message is safe to show).
    DOWNLOAD_FAILED = "download_failed"
    # The requested pack did not validate or import (result says why).
    REQUESTED_FAILED = "requested_failed"


@dataclass
class DependencyImportOutcome:
    """What import_pack_with_dependencies did."""

    status: DependencyImportStatus
    result: "ImportResult | ValidationResult | None" = None
    message: str = ""
    dependencies_imported: list[str] = field(default_factory=list)
    failed_dependency: str = ""
    not_imported: list[str] = field(default_factory=list)


def _missing_dependencies_in_order(
    requested: PackInfo, pack_by_slug: dict[str, PackInfo]
) -> list[PackInfo]:
    """The requested pack's dependencies that are not imported, each after its own.

    Walks depends_on through every level over the merged pack list. A dependency
    that has a version imported ends the walk on that branch. One that is in
    neither the list nor the database is left to validate_pack, which warns
    about it. Raises ValueError naming the packs when they form a cycle.
    """
    ordered: list[PackInfo] = []
    finished: set[str] = set()
    in_progress: list[str] = []

    def visit(pack_info: PackInfo) -> None:
        if pack_info.slug in finished:
            return
        if pack_info.slug in in_progress:
            cycle = [*in_progress[in_progress.index(pack_info.slug) :], pack_info.slug]
            raise ValueError(
                "Packs depend on each other in a cycle: " + " -> ".join(cycle)
            )
        in_progress.append(pack_info.slug)
        for dependency in pack_info.depends_on:
            dependency_pack = pack_by_slug.get(dependency["slug"])
            if dependency_pack is None or dependency_pack.imported_versions:
                continue
            visit(dependency_pack)
        in_progress.pop()
        finished.add(pack_info.slug)
        if pack_info is not requested:
            ordered.append(pack_info)

    visit(requested)
    return ordered


def linked_packs(requested: PackInfo, pack_by_slug: dict[str, PackInfo]) -> set[str]:
    """The packs that this one, or a pack it needs, links to."""
    linked: set[str] = set()
    seen: set[str] = set()
    to_visit = [requested]
    while to_visit:
        pack_info = to_visit.pop()
        if pack_info.slug in seen:
            continue
        seen.add(pack_info.slug)
        linked |= {link["slug"] for link in pack_info.links_to}
        to_visit += [
            pack_by_slug[dependency["slug"]]
            for dependency in pack_info.depends_on
            if dependency["slug"] in pack_by_slug
        ]
    return linked - {""}


def import_pack_with_dependencies(
    slug: str,
    *,
    also_import: Iterable[str] = (),
    accept_warnings: bool = False,
) -> DependencyImportOutcome:
    """Import a bundled or catalog pack: first the packs it needs, then those in
    ``also_import``, then the pack itself.

    ``also_import`` names taxonomy and requirement packs that this pack, or one
    it needs, links to. The others come one at a time and never with
    accept_warnings: "Import anyway" applies only to the pack the user chose. The
    first one that fails stops the import; those before it stay, since each is a
    valid pack on its own.
    """
    packs, _ = discover_available_packs()
    pack_by_slug = {pack_info.slug: pack_info for pack_info in packs}
    requested = pack_by_slug.get(slug)
    if requested is None:
        return DependencyImportOutcome(
            status=DependencyImportStatus.NOT_FOUND,
            message=f"Pack '{slug}' not found among bundled or catalog packs",
        )
    if refusal := refuse_other_source(
        slug, LibraryPack.Source.CATALOG, requested.version
    ):
        return DependencyImportOutcome(
            status=DependencyImportStatus.REQUESTED_FAILED, result=refusal
        )

    linked = linked_packs(requested, pack_by_slug)
    chosen_slugs = list(dict.fromkeys(also_import))
    if unlinked := [chosen for chosen in chosen_slugs if chosen not in linked]:
        return DependencyImportOutcome(
            status=DependencyImportStatus.NOT_LINKED,
            message=f"'{requested.name}' has no links to: {', '.join(unlinked)}.",
        )
    try:
        dependencies = _missing_dependencies_in_order(requested, pack_by_slug)
        for chosen in chosen_slugs:
            chosen_pack = pack_by_slug.get(chosen)
            if chosen_pack is None or chosen_pack.imported_versions:
                continue
            waiting = [
                *_missing_dependencies_in_order(chosen_pack, pack_by_slug),
                chosen_pack,
            ]
            dependencies += [
                pack for pack in waiting if pack not in [requested, *dependencies]
            ]
    except ValueError as cycle_error:
        return DependencyImportOutcome(
            status=DependencyImportStatus.CYCLE, message=str(cycle_error)
        )

    dependencies_imported: list[str] = []
    for position, dependency in enumerate(dependencies):
        still_waiting = [waiting.slug for waiting in dependencies[position + 1 :]] + [
            slug
        ]
        try:
            with open_pack(dependency) as dependency_dir:
                dependency_result = import_pack_from_path(dependency_dir)
        except CatalogPackError as download_error:
            return DependencyImportOutcome(
                status=DependencyImportStatus.DOWNLOAD_FAILED,
                message=str(download_error),
                dependencies_imported=dependencies_imported,
                failed_dependency=dependency.slug,
                not_imported=still_waiting,
            )
        if (
            isinstance(dependency_result, ValidationResult)
            or not dependency_result.success
        ):
            return DependencyImportOutcome(
                status=DependencyImportStatus.DEPENDENCY_FAILED,
                result=dependency_result,
                message=(
                    f"'{dependency.name}' could not be imported, so "
                    f"'{requested.name}' was not imported."
                ),
                dependencies_imported=dependencies_imported,
                failed_dependency=dependency.slug,
                not_imported=still_waiting,
            )
        dependencies_imported.append(dependency.slug)

    try:
        with open_pack(requested) as requested_dir:
            requested_result = import_pack_from_path(
                requested_dir, accept_warnings=accept_warnings
            )
    except CatalogPackError as download_error:
        return DependencyImportOutcome(
            status=DependencyImportStatus.DOWNLOAD_FAILED,
            message=str(download_error),
            dependencies_imported=dependencies_imported,
            not_imported=[slug],
        )
    if isinstance(requested_result, ValidationResult) or not requested_result.success:
        return DependencyImportOutcome(
            status=DependencyImportStatus.REQUESTED_FAILED,
            result=requested_result,
            dependencies_imported=dependencies_imported,
            not_imported=[slug],
        )
    return DependencyImportOutcome(
        status=DependencyImportStatus.IMPORTED,
        result=requested_result,
        dependencies_imported=dependencies_imported,
    )


def refuse_other_source(slug, source, version="") -> ImportResult | None:
    """All versions of a pack slug have the same source."""
    other = LibraryPack.objects.filter(slug=slug).exclude(source=source).first()
    if other is None:
        return None
    message = (
        f"The slug '{slug}' already belongs to another pack: {other.name} "
        f"({other.get_source_display().lower()})."
    )
    return ImportResult(
        success=False,
        pack_slug=slug,
        pack_name="",
        version=version,
        message=message,
        errors=[message],
    )


def import_pack_from_path(
    pack_path: Path,
    skip_validation: bool = False,
    accept_warnings: bool = False,
    source: str = LibraryPack.Source.CATALOG,
) -> ImportResult | ValidationResult:
    """Import the pack in a folder, as a new version beside any other.

    Args:
        pack_path: Path to the pack directory containing pack.yaml
        skip_validation: Only for callers that already ran ``validate_pack``;
            never from a request.
        accept_warnings: Import a pack whose validation found warnings but no
            errors (the "Import anyway" choice). Errors always refuse.
        source: Where the pack came from: the catalog (bundled packs too) or an
            upload.

    Returns:
        ImportResult, or the ValidationResult that refused the import.
    """
    if not skip_validation:
        validation = validate_pack(pack_path)
        if not validation.success or (validation.warnings and not accept_warnings):
            return validation

    pack_data = _read(pack_path / "pack.yaml")
    pack_meta = pack_data.get("pack") or {}
    slug = str(pack_meta.get("slug", ""))
    result = ImportResult(
        success=False,
        pack_slug=slug,
        pack_name=pack_meta.get("name", slug),
        version=str(pack_meta.get("version", "0.0.0")),
        message="",
    )
    missing = [
        name for name in ("slug", "name", "pack_type") if not pack_meta.get(name)
    ]
    if missing:
        result.message = f"Missing required fields: {missing}"
        result.errors = [f"Missing required field: {name}" for name in missing]
        return result
    if refusal := refuse_other_source(slug, source, result.version):
        return refusal

    existing = LibraryPack.objects.filter(slug=slug, version=result.version).first()
    if existing is not None:
        result.success = True
        result.pack_id = existing.pk
        result.message = f"{existing} is already imported."
        return result

    try:
        with transaction.atomic():
            _PackImport(pack_path, pack_data, source, result).run()
    except Exception as error:
        logger.exception("Failed to import pack %s", slug)
        result.success = False
        result.message = f"Import failed: {error}"
        result.errors = [str(error)]
        return result
    result.success = result.created = True
    result.message = f"Imported {result.pack_name} {result.version}"
    return result


def _read(file_path: Path) -> dict:
    if not file_path.exists():
        return {}
    with open(file_path) as opened:
        return yaml.safe_load(opened) or {}


def _entry_slug(entry: dict) -> str:
    return str(entry.get("id") or "")


def newest_entry(model, qualified_slug: str):
    """``aws/s3`` in the newest imported version of the pack that has it."""
    return (
        model.objects.qualified(qualified_slug)
        .order_by("-source_pack__version_key", "-source_pack_id")
        .first()
    )


def newest_framework(slug: str) -> StandardFramework | None:
    return (
        StandardFramework.objects.filter(slug=slug)
        .order_by("-source_pack__version_key", "-source_pack_id")
        .first()
    )


def newest_taxonomy(slug: str) -> ExternalTaxonomy | None:
    return (
        ExternalTaxonomy.objects.filter(slug=slug)
        .order_by("-source_pack__version_key", "-source_pack_id")
        .first()
    )


class _PackImport:
    """Writes one pack version. Runs in one transaction."""

    def __init__(self, folder, pack_data, source, result):
        self.folder = folder
        self.pack_data = pack_data
        self.source = source
        self.result = result
        self.own_entries: dict[tuple, object] = {}

    def warn(self, message: str) -> None:
        logger.warning("Pack %s: %s", self.pack.slug, message)
        self.result.warnings.append(message)

    def run(self) -> None:
        self._create_pack()
        self._load_taxonomies()
        self._load_components()
        self._load_threats()
        self._load_countermeasures()
        self._load_frameworks()
        self._load_joins()
        self._load_templates()
        activate_pending_mappings(self.pack)

    def _create_pack(self) -> None:
        meta = self.pack_data["pack"]
        self.pack = LibraryPack.objects.create(
            slug=self.result.pack_slug,
            version=self.result.version,
            source=self.source,
            name=self.result.pack_name,
            description=meta.get("description") or "",
            pack_type=meta["pack_type"],
            author=meta.get("author") or "",
        )
        self.result.pack_id = self.pack.pk
        LibraryPackDependency.objects.bulk_create(
            [
                LibraryPackDependency(pack=self.pack, depends_on_slug=dependency_slug)
                for dependency_slug in sorted(
                    {_dependency_slug(entry) for entry in meta.get("depends_on") or []}
                    - {""}
                )
            ]
        )

    def _load_taxonomies(self) -> None:
        for taxonomy in _read(self.folder / "taxonomy.yaml").get("taxonomies") or []:
            if not taxonomy.get("slug"):
                self.warn("Skipping taxonomy without slug")
                continue
            row = ExternalTaxonomy.objects.create(
                source_pack=self.pack,
                slug=taxonomy["slug"],
                name=taxonomy.get("name", taxonomy["slug"]),
                description=taxonomy.get("description") or "",
                source_url=taxonomy.get("source_url") or "",
                version=str(taxonomy.get("version") or ""),
            )
            TaxonomyEntry.objects.bulk_create(
                [
                    TaxonomyEntry(
                        taxonomy=row,
                        external_id=str(entry["external_id"]),
                        title=entry.get("title") or entry["external_id"],
                        description=entry.get("description") or "",
                        reference_url=entry.get("reference_url") or "",
                    )
                    for entry in taxonomy.get("entries") or []
                    if entry.get("external_id")
                ]
            )
            self.result.taxonomies_created += 1

    def _entries(self, file_name: str, key: str):
        for entry in _read(self.folder / file_name).get(key) or []:
            entry_slug = _entry_slug(entry)
            if entry_slug:
                yield entry_slug, entry
            else:
                self.warn(f"Skipping an entry without id in {file_name}: {entry}")

    def _create_entry(self, model, entry_slug: str, entry: dict, **values):
        row = model.objects.create(
            source_pack=self.pack,
            slug=entry_slug,
            name=entry.get("name") or entry_slug,
            description=(entry.get("description") or "").strip(),
            **values,
        )
        self.own_entries[(model, entry_slug)] = row
        return row

    def _load_components(self) -> None:
        parent_slugs = {}
        for entry_slug, entry in self._entries("components.yaml", "components"):
            kind = entry.get("kind") or ""
            self._create_entry(
                ComponentLibrary,
                entry_slug,
                entry,
                category=entry.get("category") or "process",
                kind=kind if kind in ASSET_TYPES else "",
                component_type=entry.get("type") or "",
                provider=entry.get("provider") or "",
                icon_svg=read_pack_icon(
                    self.folder, entry.get("icon") or "", entry_slug, self.warn
                ),
            )
            if entry.get("parent"):
                parent_slugs[entry_slug] = entry["parent"]
            self.result.components_created += 1
        for entry_slug, parent_slug in parent_slugs.items():
            self._set_parent(entry_slug, parent_slug)

    def _set_parent(self, entry_slug: str, parent_slug: str) -> None:
        child = self.own_entries[(ComponentLibrary, entry_slug)]
        parent = self.own_entries.get((ComponentLibrary, parent_slug))
        process = ComponentLibrary.Category.PROCESS
        if parent is None:
            self.warn(f"Component '{entry_slug}': no parent '{parent_slug}' here.")
            return
        if child.category != process or parent.category != process:
            self.warn(
                f"Component '{entry_slug}': only process components can have a "
                "parent or be one."
            )
            return
        child.parent = parent
        try:
            child.full_clean()
        except Exception as error:
            self.warn(f"Component '{entry_slug}' can't sit in '{parent_slug}': {error}")
            child.parent = None
            return
        child.save(update_fields=["parent"])

    def _load_threats(self) -> None:
        for entry_slug, entry in self._entries("threats.yaml", "threats"):
            self._create_entry(ThreatLibrary, entry_slug, entry)
            self.result.threats_created += 1

    def _load_countermeasures(self) -> None:
        for entry_slug, entry in self._entries(
            "countermeasures.yaml", "countermeasures"
        ):
            # A control has one category, so a list gives its first.
            category = (entry.get("control_functions") or [""])[0]
            self._create_entry(
                CountermeasureLibrary,
                entry_slug,
                entry,
                category=category if category in ControlCategory.values else "",
            )
            self.result.countermeasures_created += 1

    def _load_frameworks(self) -> None:
        for framework in self.pack_data.get("frameworks") or []:
            if not framework.get("slug"):
                self.warn(
                    f"Skipping requirement set without slug: {framework.get('name')}"
                )
                continue
            kind = framework.get("kind") or StandardFramework.Kind.UNSPECIFIED
            if kind not in StandardFramework.Kind.values:
                self.warn(
                    f"Requirement set '{framework['slug']}' has unknown kind '{kind}'"
                )
                kind = StandardFramework.Kind.UNSPECIFIED
            row = StandardFramework.objects.create(
                source_pack=self.pack,
                slug=framework["slug"],
                name=framework.get("name") or framework["slug"],
                version=str(framework.get("version") or ""),
                kind=kind,
                issuer=framework.get("issuer") or "",
                description=framework.get("description") or "",
            )
            create_framework_requirements(row, framework.get("requirements") or [])
            self.result.frameworks_created += 1

    def _resolve(self, model, reference: str):
        """An entry of this pack, or ``other-pack/entry``."""
        reference = str(reference or "")
        pack_slug, separator, entry_slug = reference.partition("/")
        if not separator or pack_slug == self.pack.slug:
            found = self.own_entries.get((model, entry_slug or pack_slug))
        else:
            found = newest_entry(model, reference)
        if found is None:
            self.warn(f"{model._meta.verbose_name.capitalize()} not found: {reference}")
        return found

    def _load_joins(self) -> None:
        joins = self.folder / "joins"
        self._load_component_threats(joins / "components-threats.yaml")
        self._load_threat_countermeasures(joins / "threats-countermeasures.yaml")
        for join_file in sorted(joins.glob("threats-*.yaml")):
            if join_file.name == "threats-countermeasures.yaml":
                continue
            data = _read(join_file)
            self._map_or_wait(
                PendingMapping.Kind.TAXONOMY, [data.get("taxonomy")], join_file, data
            )
        for join_file in sorted(joins.glob("countermeasures-*.yaml")):
            if "threats" in join_file.name:
                continue
            data = _read(join_file)
            self._map_or_wait(
                PendingMapping.Kind.COUNTERMEASURE,
                [data.get("framework")],
                join_file,
                data,
            )
        for join_file in sorted(joins.glob("requirements-*.yaml")):
            data = _read(join_file)
            self._map_or_wait(
                PendingMapping.Kind.REQUIREMENT,
                [data.get("source_framework"), data.get("framework")],
                join_file,
                data,
            )

    def _map_or_wait(self, kind, target_slugs, join_file, data) -> None:
        if not all(target_slugs):
            self.warn(f"{join_file.name} doesn't say which list it links to")
            return
        waiting, _ = PendingMapping.objects.update_or_create(
            pack=self.pack,
            kind=kind,
            target_slugs=target_slugs,
            defaults={
                "file_name": join_file.name,
                "data": data.get("mappings") or [],
            },
        )
        apply_mapping(waiting, self.warn)

    def _load_component_threats(self, file_path: Path) -> None:
        for mapping in _read(file_path).get("mappings") or []:
            component = self._resolve(ComponentLibrary, mapping.get("component"))
            if component is None:
                continue
            for entry in mapping.get("threats") or []:
                if not isinstance(entry, dict):
                    self.warn(f"Invalid threat entry (expected fields): {entry}")
                    continue
                threat = self._resolve(ThreatLibrary, entry.get("threat"))
                if threat is None:
                    continue
                ComponentLibraryThreat.objects.update_or_create(
                    source_pack=self.pack,
                    component_library=component,
                    threat_library=threat,
                    defaults={
                        "default_level": _level(
                            entry.get("severity") or mapping.get("severity")
                        ),
                        "applies_to": entry.get("applies_to") or "component",
                        "flow_types": _flow_types(entry.get("flow_types")),
                    },
                )

    def _load_threat_countermeasures(self, file_path: Path) -> None:
        for mapping in _read(file_path).get("mappings") or []:
            threat = self._resolve(ThreatLibrary, mapping.get("threat"))
            if threat is None:
                continue
            for reference in mapping.get("countermeasures") or []:
                countermeasure = self._resolve(CountermeasureLibrary, reference)
                if countermeasure is not None:
                    CountermeasureLibraryThreat.objects.get_or_create(
                        source_pack=self.pack,
                        threat_library=threat,
                        countermeasure_library=countermeasure,
                    )

    def _load_templates(self) -> None:
        folder = self.folder / "dfd-templates"
        for file_path in sorted([*folder.glob("*.yaml"), *folder.glob("*.yml")]):
            data = _read(file_path)
            template = data.get("template") or {}
            # Template YAML is camelCase; a canvas is read as snake_case.
            canvas = normalize_canvas(data.get("canvas_data") or {})
            for node in canvas.get("nodes") or []:
                reference = (node.get("data") or {}).get("component_ref")
                if reference:
                    self._resolve(ComponentLibrary, reference)
            self._create_entry(
                DFDTemplatesLibrary,
                _entry_slug(template) or file_path.stem,
                template,
                category=template.get("category") or "webapp",
                diagram_type=template.get("diagram_type") or "level1",
                canvas_data=canvas,
            )
            self.result.templates_created += 1


def create_framework_requirements(framework, entries) -> None:
    from apps.organizations.models import Organization

    organization = Organization.objects.first()
    if organization is None:
        raise ValueError("Create the organization before importing requirements.")
    for entry in entries:
        if entry.get("section_code"):
            StandardRequirement.objects.create(
                organization=organization,
                framework=framework,
                source=StandardRequirement.Source.FRAMEWORK,
                section_code=str(entry["section_code"]),
                name=entry.get("name") or entry.get("title") or "",
                description=(entry.get("description") or "").strip(),
            )


def _level(value) -> str:
    if value == "info":
        return Severity.NEGLIGIBLE
    return value if value in Severity.values else Severity.MEDIUM


def _flow_types(value) -> list:
    """``flow_types`` of a join entry: a list, or ``any``."""
    if value == ANY_FLOW_TYPE:
        return [ANY_FLOW_TYPE]
    if isinstance(value, list):
        return [item for item in value if item in FLOW_TYPES or item == ANY_FLOW_TYPE]
    return []


# ---------------------------------------------------------------------------
# Links to frameworks and taxonomies, now or later
# ---------------------------------------------------------------------------


def apply_mapping(waiting: PendingMapping, warn=logger.warning) -> bool:
    """Write a mapping's links and delete it, once what it links to is imported."""
    if waiting.kind == PendingMapping.Kind.TAXONOMY:
        own, newest = waiting.pack.taxonomies, newest_taxonomy
    else:
        own, newest = waiting.pack.frameworks, newest_framework
    targets = [
        own.filter(slug=slug).first() or newest(slug) for slug in waiting.target_slugs
    ]
    if not all(targets):
        return False
    write = {
        PendingMapping.Kind.TAXONOMY: _link_taxonomy,
        PendingMapping.Kind.COUNTERMEASURE: _link_requirements,
        PendingMapping.Kind.REQUIREMENT: _link_frameworks,
    }[waiting.kind]
    write(waiting.pack, targets, waiting.data, warn)
    waiting.delete()
    return True


def activate_pending_mappings(pack: LibraryPack) -> None:
    """Apply what other packs left waiting for this pack's frameworks or taxonomies."""
    new_slugs = [
        *pack.frameworks.values_list("slug", flat=True),
        *pack.taxonomies.values_list("slug", flat=True),
    ]
    for waiting in PendingMapping.objects.filter(
        target_slugs__overlap=new_slugs
    ).select_related("pack"):
        apply_mapping(waiting)


def _entry_in(pack: LibraryPack, model, reference, warn):
    reference = str(reference or "")
    pack_slug, separator, entry_slug = reference.partition("/")
    if separator and pack_slug != pack.slug:
        found = newest_entry(model, reference)
    else:
        found = model.objects.filter(
            source_pack=pack, slug=entry_slug or pack_slug
        ).first()
    if found is None:
        warn(f"{model._meta.verbose_name.capitalize()} not found: {reference}")
    return found


def _by_code(framework) -> dict:
    return {row.section_code: row for row in framework.requirements.all()}


def _link_taxonomy(pack, targets, mappings, warn) -> None:
    taxonomy = targets[0]
    entries = {entry.external_id: entry for entry in taxonomy.entries.all()}
    for mapping in mappings:
        threat = _entry_in(pack, ThreatLibrary, mapping.get("threat"), warn)
        if threat is None:
            continue
        for external_id in mapping.get("entries") or []:
            entry = entries.get(str(external_id))
            if entry is None:
                warn(f"Taxonomy entry {taxonomy.slug}:{external_id} not found.")
                continue
            ThreatLibraryTaxonomyEntry.objects.get_or_create(
                source_pack=pack, threat_library=threat, taxonomy_entry=entry
            )


def _link_requirements(pack, targets, mappings, warn) -> None:
    framework = targets[0]
    requirements = _by_code(framework)
    for mapping in mappings:
        countermeasure = _entry_in(
            pack, CountermeasureLibrary, mapping.get("countermeasure"), warn
        )
        if countermeasure is None:
            continue
        for code in mapping.get("requirements") or []:
            requirement = requirements.get(str(code))
            if requirement is None:
                warn(
                    f"Requirement '{code}' not found in requirement set '{framework.slug}'"
                )
                continue
            CountermeasureLibraryStandard.objects.get_or_create(
                source_pack=pack,
                countermeasure_library=countermeasure,
                requirement=requirement,
            )


def _link_frameworks(pack, targets, mappings, warn) -> None:
    from_requirements, to_requirements = (_by_code(target) for target in targets)
    for mapping in mappings:
        from_requirement = from_requirements.get(str(mapping.get("requirement")))
        if from_requirement is None:
            warn(f"Source requirement '{mapping.get('requirement')}' not found")
            continue
        for code in mapping.get("entries") or []:
            to_requirement = to_requirements.get(str(code))
            if to_requirement is None:
                warn(f"Target requirement '{code}' not found")
                continue
            StandardRequirementMapping.objects.get_or_create(
                from_requirement=from_requirement,
                to_requirement=to_requirement,
                defaults={"source_pack": pack},
            )


def waiting_framework_mappings(pack: LibraryPack) -> list[dict]:
    """The requirement sets this pack has links to that are not imported yet."""
    return [
        {
            "framework_slug": waiting.target_slugs[0],
            "mapping_count": len(waiting.data),
        }
        for waiting in pack.pending_mappings.filter(
            kind=PendingMapping.Kind.COUNTERMEASURE
        ).order_by("target_slugs")
    ]


# ---------------------------------------------------------------------------
# Icons
# ---------------------------------------------------------------------------


def read_pack_icon(pack_dir: Path, icon_path: str, component_slug: str, warn) -> str:
    """Read a component's SVG icon, or return "" with a warning.

    The icon path comes from the pack's YAML, so it is untrusted: it must
    stay inside the pack folder, name an .svg file and be at most
    MAX_ICON_BYTES. Otherwise a pack could make the import read any file
    on the server (../../.env, /proc/self/environ) into icon_svg, which
    every user can read through the API.
    """
    if not icon_path:
        return ""

    def refuse(reason: str) -> str:
        warn(f"Skipped icon '{icon_path}' for '{component_slug}': {reason}")
        return ""

    if not isinstance(icon_path, str):
        return refuse("the icon path is not a string")

    try:
        resolved_pack_dir = pack_dir.resolve()
        icon_file = (pack_dir / icon_path).resolve()
    except (OSError, ValueError) as error:
        return refuse(f"the path could not be resolved ({error})")

    if not icon_file.is_relative_to(resolved_pack_dir):
        return refuse("the path points outside the pack folder")
    if icon_file.suffix.lower() != ".svg":
        return refuse("only .svg files are allowed")
    if not icon_file.is_file():
        return ""

    try:
        if icon_file.stat().st_size > MAX_ICON_BYTES:
            return refuse(f"the file is larger than {MAX_ICON_BYTES} bytes")
        return icon_file.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as error:
        return refuse(f"the file could not be read ({error})")
