"""`seed` builds sample models that export as valid TM-BOMs, a second run
changes nothing, and it leaves other people's portfolio items alone.

`seed` runs on every container start, so it also runs on a database that
already holds real threat models.
"""

from io import StringIO

import pytest
from django.core.management import call_command

from apps.diagrams.models import DFD
from apps.organizations.testing import make_organization, root_item
from apps.systems.models import Boundary, Flow, Zone
from apps.threat_models.models import ThreatModel
from apps.threat_models.tmbom import export_threat_model
from apps.threat_models.tmbom.testing import assert_valid_tmbom

pytestmark = pytest.mark.django_db


def run_seed() -> None:
    call_command("seed", stdout=StringIO(), stderr=StringIO())


def rows():
    return [model.objects.count() for model in (ThreatModel, DFD, Zone, Flow, Boundary)]


def test_seed_on_a_database_with_real_models():
    organization = make_organization("A Real Customer")
    item = root_item(organization)
    real = ThreatModel.objects.create(portfolio_item=item, name="Their own device")

    run_seed()

    assert not item.item_packs.exists()
    assert not real.components.exists() and not real.threats.exists()
    samples = ThreatModel.objects.exclude(pk=real.pk)
    assert samples.count() == 2
    for sample in samples:
        assert_valid_tmbom(export_threat_model(sample), context=sample.name)
    before = rows()
    run_seed()
    assert rows() == before
