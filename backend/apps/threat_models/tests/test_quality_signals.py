"""The Overview compares a model with the packs of its item."""

import pytest

from apps.threats.tests.test_suggestions_api import SuggestionSetup
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


def signals(setup):
    overview = setup.call("get", f"threat-models/{setup.model.pk}/overview/")
    return {
        signal["id"]: [row["name"] for row in signal["flagged_items"]]
        for signal in overview["completion_status"]["quality_signals"]
    }


def test_without_packs_there_is_nothing_to_say():
    assert signals(ThreatSetup()) == {}


def test_only_the_component_no_pack_backs_is_named():
    setup = SuggestionSetup()
    assert signals(setup)["components_not_in_pack"] == ["Database"]
