"""An OT diagram from a pack template exports network zones, signal and control
flows, devices and a boundary.

Built from a test-only pack (tests/fixtures/packs/ot-fixture) the way a person
builds a model: import the pack, set it on the item, create the diagram from the
template and sync it.
"""

from pathlib import Path

import pytest

from apps.diagrams.canvas import normalize_canvas
from apps.diagrams.models import DFD, DFDTemplatesLibrary
from apps.diagrams.services import sync_dfd_nodes_to_components
from apps.organizations.models import User
from apps.organizations.testing import make_organization, root_item
from apps.packs.importing import ImportResult, import_pack_from_path
from apps.packs.models import LibraryPack
from apps.packs.placement import set_pack
from apps.threat_models.models import ThreatModel
from apps.threat_models.tmbom import export_threat_model
from apps.threat_models.tmbom.testing import assert_valid_tmbom

OT_FIXTURE_PACK = Path(__file__).resolve().parent / "fixtures" / "packs" / "ot-fixture"


@pytest.mark.django_db
def test_the_ot_model_exports_its_zones_flows_devices_and_boundary():
    result = import_pack_from_path(OT_FIXTURE_PACK)
    assert isinstance(result, ImportResult) and result.success, result
    organization = make_organization()
    user = User.objects.create_user("u@example.com", "x")
    item = root_item(organization)
    set_pack(item, LibraryPack.objects.get(slug="ot-fixture"), user)
    threat_model = ThreatModel.objects.create(portfolio_item=item, name="LNG")
    template = DFDTemplatesLibrary.objects.qualified(
        "ot-fixture/lng-process-control"
    ).get()
    blueprint = threat_model.default_blueprint
    dfd = DFD.objects.create(
        name="Data Flow Diagram 1",
        diagram_type=template.diagram_type,
        blueprint=blueprint,
        template_library=template,
        canvas_data=normalize_canvas(template.canvas_data),
        is_primary=True,
        updated_by=user,
    )
    sync_dfd_nodes_to_components(dfd, blueprint)

    document = export_threat_model(threat_model)

    assert_valid_tmbom(document)
    written = document["blueprints"][0]
    networks = [zone for zone in written["zones"] if zone["type"] == "network"]
    assert len(networks) == 5
    assert len([zone for zone in written["zones"] if zone.get("parent")]) == 2
    flow_types = [flow["type"] for flow in written["flows"]]
    assert (flow_types.count("signal"), flow_types.count("control")) == (3, 1)
    assert "device" in {asset["type"] for asset in written["assets"]}
    (boundary,) = written["boundaries"]
    assert boundary["type"] == "network"
    assert boundary["crossingRequirements"]["authentication"] == ["certificate"]
    assert blueprint.flows.filter(crosses_boundary=True).exists()
