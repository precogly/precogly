"""`seed` runs on every container start, so also on a database with real work in
it. It must leave that alone, and what people did to the samples too."""

from io import StringIO

import pytest
from django.core.management import call_command

from apps.controls.models import Control, EvidenceRecord
from apps.core.demo import WEB_APP_MODEL
from apps.organizations.models import Membership
from apps.organizations.testing import make_organization, root_item
from apps.packs.models import ItemPack
from apps.risks.models import Risk
from apps.threat_models.models import ThreatModel, ThreatModelVersion

pytestmark = pytest.mark.django_db


def run_seed() -> None:
    call_command("seed", stdout=StringIO(), stderr=StringIO())


def test_packs_are_set_on_the_demo_product_only():
    real = root_item(make_organization("A Real Customer"))
    ThreatModel.objects.create(portfolio_item=real, name="Their own device")
    run_seed()
    assert set(ItemPack.objects.values_list("portfolio_item__name", flat=True)) == {
        "Online services"
    }


def test_the_demo_shows_every_part_of_the_work():
    run_seed()
    model = ThreatModel.objects.get(name=WEB_APP_MODEL["name"])
    assert model.threats.count() == 6
    assert ThreatModelVersion.objects.filter(threat_model=model, number=1).exists()
    assert Control.objects.count() == 4
    assert set(EvidenceRecord.objects.values_list("state", flat=True)) == {
        "open",
        "awaiting-review",
        "reviewed",
    }
    assert Risk.objects.filter(status="treated").count() == 3


def test_a_second_run_changes_nothing():
    run_seed()
    model = ThreatModel.objects.get(name=WEB_APP_MODEL["name"])
    model.threats.all().delete()
    Membership.objects.filter(user__email="analyst@precogly.dev").update(
        threat_models_level=1
    )
    run_seed()
    assert ThreatModel.objects.count() == 2
    assert not model.threats.exists()
    engineer = Membership.objects.get(user__email="analyst@precogly.dev")
    assert engineer.threat_models_level == 1
