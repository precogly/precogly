# ruff: noqa: S101, S106 - this folder holds code and tests
"""Pack versions side by side, and where they apply."""

import io
import tarfile
import tempfile
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.exceptions import ValidationError

from apps.compliance.models import ItemFramework, StandardFramework
from apps.controls.models import Control, ControlRequirement
from apps.controls.status import requirement_states
from apps.organizations.models import User
from apps.organizations.testing import make_item, make_organization, root_item
from apps.threats.models import (
    ComponentLibraryThreat,
    CountermeasureLibrary,
    ThreatLibrary,
)

from .fake_catalog import write_pack_folder
from .importing import import_pack_from_path
from .models import ItemPack, LibraryPack, PendingMapping
from .placement import (
    check_move_keeps_one_version,
    framework_size,
    newer_version,
    pack_uses,
    packs_of_item,
    set_framework,
    set_pack,
)
from .uploads import import_upload, preview_upload

pytestmark = pytest.mark.django_db


def cloud_files(threat_name="Tampering"):
    return {
        "components.yaml": {
            "components": [
                {"id": "s3", "name": "S3", "category": "datastore"},
            ]
        },
        "threats.yaml": {"threats": [{"id": "tamper", "name": threat_name}]},
        "countermeasures.yaml": {
            "countermeasures": [
                {
                    "id": "encrypt",
                    "name": "Encrypt",
                    "control_functions": ["detective", "preventive"],
                }
            ]
        },
        "joins/components-threats.yaml": {
            "mappings": [
                {
                    "component": "s3",
                    "threats": [{"threat": "tamper", "severity": "info"}],
                }
            ]
        },
        "joins/threats-countermeasures.yaml": {
            "mappings": [{"threat": "tamper", "countermeasures": ["encrypt"]}]
        },
        "joins/countermeasures-std.yaml": {
            "framework": "std",
            "mappings": [
                {
                    "countermeasure": "encrypt",
                    "requirements": ["1.1", "1.2"],
                }
            ],
        },
    }


@pytest.fixture
def folder():
    with tempfile.TemporaryDirectory() as name:
        yield Path(name)


def write_cloud(folder, version, **options):
    return write_pack_folder(
        folder / f"cloud-{version}",
        {
            "slug": "cloud",
            "name": "Cloud",
            "version": version,
            "pack_type": "components",
            "links_to": ["std-pack"],
        },
        cloud_files(**options),
    )


def write_standard(folder, version, texts):
    path = write_pack_folder(
        folder / f"std-{version}",
        {
            "slug": "std-pack",
            "name": "Std",
            "version": version,
            "pack_type": "requirements",
        },
    )
    import yaml

    document = yaml.safe_load((path / "pack.yaml").read_text())
    document["frameworks"] = [
        {
            "slug": "std",
            "name": "Std",
            "version": "4.0",
            "kind": "certification",
            "requirements": [
                {"section_code": code, "description": text}
                for code, text in texts.items()
            ],
        }
    ]
    (path / "pack.yaml").write_text(yaml.safe_dump(document))
    return path


def load(path, **options):
    # The standard often isn't there, which is a warning outside the catalog.
    result = import_pack_from_path(path, accept_warnings=True, **options)
    assert result.success, result.to_dict()
    return LibraryPack.objects.get(pk=result.pack_id)


@pytest.fixture
def tree():
    root = root_item(make_organization("Quillfin"))
    product = make_item(root, "Wallet", type_name="Product")
    return root, product, make_item(product, "Wallet API")


@pytest.fixture
def admin():
    return User.objects.create_user(email="admin@example.test", password="x")


def test_a_newer_version_changes_nothing_until_an_admin_switches(folder, tree, admin):
    root, _, system = tree
    first = load(write_cloud(folder, "2026.1.9.1"))
    set_pack(root, first, admin)
    # 2026.1.10.1 is later than 2026.1.9.1, though it sorts first as text.
    second = load(write_cloud(folder, "2026.1.10.1", threat_name="Tampering, reworded"))

    assert packs_of_item(system.pk) == {"cloud": first}
    assert newer_version(first) == second and newer_version(second) is None
    assert first.threatlibrary_entries.get().name == "Tampering"
    link = ComponentLibraryThreat.objects.get(source_pack=second)
    assert link.threat_library.source_pack == second
    assert link.default_level == "negligible"

    set_pack(root, second, admin)
    assert packs_of_item(system.pk) == {"cloud": second}
    assert ItemPack.objects.count() == 1


def test_importing_the_same_version_again_changes_nothing(folder, tree):
    first = load(write_cloud(folder, "2026.1.9.1"))
    again = import_pack_from_path(folder / "cloud-2026.1.9.1", accept_warnings=True)
    assert again.success and not again.created and again.pack_id == first.pk
    assert LibraryPack.objects.count() == 1


def test_a_branch_has_one_version_of_a_pack(folder, tree, admin):
    root, product, system = tree
    other_product = make_item(root, "Cards", type_name="Product")
    first = load(write_cloud(folder, "2026.1.9.1"))
    second = load(write_cloud(folder, "2026.1.10.1"))
    set_pack(product, first, admin)
    for item in (root, system):
        with pytest.raises(ValidationError, match="one version"):
            set_pack(item, second, admin)
    set_pack(other_product, second, admin)
    with pytest.raises(ValidationError, match="Settle this first"):
        check_move_keeps_one_version(other_product, product)


def test_a_countermeasure_takes_its_first_function_and_links_plainly(folder, tree):
    load(write_standard(folder, "2026.1.1.1", {"1.1": "One", "1.2": "Two"}))
    load(write_cloud(folder, "2026.1.9.1"))
    countermeasure = CountermeasureLibrary.objects.get()
    assert countermeasure.category == "detective"
    assert countermeasure.standard_mappings.count() == 2


def test_mappings_wait_for_a_framework_that_comes_later(folder, tree):
    load(write_cloud(folder, "2026.1.9.1"))
    assert PendingMapping.objects.get().target_slugs == ["std"]
    load(write_standard(folder, "2026.1.1.1", {"1.1": "One", "1.2": "Two"}))
    assert not PendingMapping.objects.exists()
    assert CountermeasureLibrary.objects.get().standard_mappings.count() == 2


def test_setting_a_framework_links_the_controls_that_are_already_there(
    folder, tree, admin
):
    root, product, _system = tree
    standard = load(write_standard(folder, "2026.1.1.1", {"1.1": "One", "1.2": "Two"}))
    load(write_cloud(folder, "2026.1.9.1"))
    control = Control.objects.create(
        portfolio_item=root,
        organization=root.organization,
        name="Encrypt",
        countermeasure_library=CountermeasureLibrary.objects.get(),
    )
    framework = standard.frameworks.get()
    chosen = framework.requirements.get(section_code="1.1")
    row, told = set_framework(product, framework, admin, [chosen.pk])
    assert (row.includes_all, told["links_added"]) == (False, 1)
    assert framework_size(product, 1) == {"requirements": 1, "items": 1, "to_meet": 1}
    link = ControlRequirement.objects.get()
    # The link is where both apply: the product, not the root item.
    assert (link.control, link.requirement, link.portfolio_item) == (
        control,
        chosen,
        product,
    )


def test_switching_a_framework_keeps_what_has_the_same_text(folder, tree, admin):
    root, _, system = tree
    old = load(
        write_standard(folder, "2026.1.1.1", {"1.1": "12 characters", "1.2": "B"})
    )
    new = load(
        write_standard(folder, "2026.2.1.1", {"1.1": "15 characters", "1.2": "B"})
    )
    old_framework, new_framework = old.frameworks.get(), new.frameworks.get()
    set_framework(root, old_framework, admin)
    controls = [
        Control.objects.create(
            portfolio_item=root, organization=root.organization, name=name
        )
        for name in ("Passwords", "Backups")
    ]
    for control, code in zip(controls, ("1.1", "1.2"), strict=True):
        ControlRequirement.objects.create(
            control=control,
            requirement=old_framework.requirements.get(section_code=code),
            portfolio_item=root,
        )
    row, told = set_framework(root, new_framework, admin)
    assert ItemFramework.objects.get() == row and row.framework == new_framework
    assert told["to_decide_again"] == [
        {"section_code": "1.1", "in_new_version": True, "controls": ["C1"]}
    ]
    statuses = {
        new_framework.requirements.get(
            pk=state.requirement_id
        ).section_code: state.status
        for state in requirement_states([system.pk])
    }
    assert statuses == {"1.1": "no-control", "1.2": "not-checked"}


def test_switching_keeps_the_chosen_sections(folder, tree, admin):
    root, _, _ = tree
    old = load(write_standard(folder, "2026.1.1.1", {"1.1": "A", "1.2": "B"}))
    new = load(write_standard(folder, "2026.2.1.1", {"1.1": "A2", "1.2": "B"}))
    first = old.frameworks.get().requirements.get(section_code="1.1")
    set_framework(root, old.frameworks.get(), admin, [first.pk])
    row, _ = set_framework(root, new.frameworks.get(), admin)
    assert [chosen.description for chosen in row.requirements.all()] == ["A2"]


def test_a_version_in_use_says_what_uses_it(folder, tree, admin):
    root, _, _ = tree
    pack = load(write_cloud(folder, "2026.1.9.1"))
    assert pack_uses(pack) == []
    set_pack(root, pack, admin)
    Control.objects.create(
        portfolio_item=root,
        organization=root.organization,
        name="Encrypt",
        countermeasure_library=CountermeasureLibrary.objects.get(),
    )
    assert pack_uses(pack) == ["1 portfolio item", "1 control"]


def archive(pack_dir: Path) -> SimpleUploadedFile:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as opened:
        opened.add(pack_dir, arcname=pack_dir.name)
    return SimpleUploadedFile("pack.tar.gz", buffer.getvalue())


def write_own_pack(folder, slug="quillfin", version="2026.3.1.1", **meta):
    return write_pack_folder(
        folder / slug,
        {
            "slug": slug,
            "name": slug,
            "version": version,
            "pack_type": "components",
            **meta,
        },
        {
            "components.yaml": {
                "components": [
                    {"id": "ledger", "name": "Ledger service", "category": "process"}
                ]
            },
            "threats.yaml": {"threats": [{"id": "refund", "name": "Double refund"}]},
            "joins/components-threats.yaml": {
                "mappings": [
                    {
                        "component": "ledger",
                        "threats": [
                            {"threat": "refund", "severity": "high"},
                            {"threat": "cloud/tamper"},
                        ],
                    }
                ]
            },
        },
    )


def test_an_uploaded_pack_can_link_to_another_pack(folder, tree):
    load(write_cloud(folder, "2026.1.9.1"))
    pack_dir = write_own_pack(folder, depends_on=["cloud"])
    assert (
        preview_upload(archive(pack_dir))["preview"]["threats"][0]["slug"] == "refund"
    )
    assert not LibraryPack.objects.filter(slug="quillfin").exists()
    result, _ = import_upload(archive(pack_dir))
    pack = LibraryPack.objects.get(pk=result.pack_id)
    assert pack.source == LibraryPack.Source.UPLOADED
    linked = ThreatLibrary.objects.filter(component_associations__source_pack=pack)
    assert set(linked.values_list("source_pack__slug", flat=True)) == {
        "quillfin",
        "cloud",
    }


def test_an_upload_with_a_taken_name_is_refused(folder, tree):
    load(write_cloud(folder, "2026.1.9.1"))
    load(write_standard(folder, "2026.1.1.1", {"1.1": "One"}))
    with pytest.raises(ValidationError, match="'cloud' belongs to another pack"):
        preview_upload(archive(write_own_pack(folder / "own", slug="cloud")))
    pack_dir = write_standard(folder / "own", "2026.9.1.1", {"1.1": "One"})
    text = (pack_dir / "pack.yaml").read_text().replace("std-pack", "our-pack")
    (pack_dir / "pack.yaml").write_text(text)
    with pytest.raises(ValidationError, match="requirement set 'std' belongs to"):
        preview_upload(archive(pack_dir))


def test_an_upload_needs_a_later_version_and_known_dependencies(folder, tree):
    import_upload(archive(write_own_pack(folder / "one")))
    with pytest.raises(ValidationError, match="not later than"):
        preview_upload(archive(write_own_pack(folder / "two", version="2026.2.1.1")))
    with pytest.raises(ValidationError, match="needs the pack 'nowhere'"):
        preview_upload(
            archive(write_own_pack(folder / "three", "other", depends_on=["nowhere"]))
        )


def test_an_upload_with_a_file_outside_its_folder_is_refused(folder, tree):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as opened:
        opened.add(write_own_pack(folder) / "pack.yaml", arcname="../pack.yaml")
    with pytest.raises(ValidationError, match="not allowed"):
        preview_upload(SimpleUploadedFile("pack.tar.gz", buffer.getvalue()))


def test_a_catalog_pack_with_the_name_of_an_uploaded_one_is_refused(folder, tree):
    import_upload(archive(write_own_pack(folder)))
    result = import_pack_from_path(write_own_pack(folder / "two", version="2027.1.1.1"))
    assert not result.success and "already belongs to another pack" in result.message
    assert StandardFramework.objects.count() == 0
