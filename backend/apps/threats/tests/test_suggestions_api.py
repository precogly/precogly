"""Suggestions from the item's packs: nothing is added until a person picks."""

import pytest

from apps.controls import services
from apps.packs.models import LibraryPack
from apps.packs.placement import set_pack
from apps.systems.models import ComponentLibrary
from apps.threats.models import (
    ComponentLibraryThreat,
    CountermeasureLibrary,
    CountermeasureLibraryThreat,
    InstanceThreat,
    ThreatLibrary,
)

from .test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


class Packs:
    """A pack with a gateway and a queue, two threats and a countermeasure."""

    def __init__(self, version="1.0.0"):
        self.pack = LibraryPack.objects.create(
            slug="cloud",
            name="C",
            version=version,
            pack_type=LibraryPack.PackType.COMPONENTS,
        )
        entry = {"source_pack": self.pack}
        self.gateway, self.queue = (
            ComponentLibrary.objects.create(
                **entry, slug=slug, name=slug, category="process"
            )
            for slug in ("gateway", "queue")
        )
        self.threats = {}
        for slug, level in (("sniffing", "low"), ("spoofing", "critical")):
            self.threats[slug] = ThreatLibrary.objects.create(
                **entry, slug=slug, name=slug
            )
            ComponentLibraryThreat.objects.create(
                **entry,
                component_library=self.gateway,
                threat_library=self.threats[slug],
                default_level=level,
                applies_to="component",
            )
        self.tls = CountermeasureLibrary.objects.create(
            **entry, slug="tls", name="TLS", description="Encrypt it"
        )
        CountermeasureLibraryThreat.objects.create(
            **entry,
            countermeasure_library=self.tls,
            threat_library=self.threats["spoofing"],
        )


class SuggestionSetup(ThreatSetup):
    def __init__(self):
        super().__init__()
        self.packs = Packs()
        set_pack(self.wallet, self.packs.pack, self.reviewer.user)
        self.web.component_library = self.packs.gateway
        self.web.save()

    def suggested(self, actor=None):
        found = self.call(
            "get", f"threats/suggested/?threat_model={self.model.pk}", actor
        )
        return [
            row["threat"]["slug"]
            for target in found["targets"]
            for row in target["threats"]
        ]

    def pick(self, slug="spoofing", actor=None, status=201, **values):
        return self.call(
            "post",
            "threats/add_from_library/",
            actor,
            status,
            {
                "threat_model": self.model.pk,
                "picks": [
                    {
                        "threat_library": self.packs.threats[slug].pk,
                        "targets": [{"type": "component", "id": self.web.pk}],
                        **values,
                    }
                ],
            },
        )

    def not_relevant(self, actor=None, status=201, **subject):
        subject = subject or {
            "component": self.web.pk,
            "threat_library": self.packs.threats["spoofing"].pk,
        }
        return self.call("post", "dismissed-suggestions/", actor, status, subject)


@pytest.fixture
def setup():
    return SuggestionSetup()


def test_adding_a_component_suggests_and_adds_nothing(setup):
    assert setup.suggested() == ["spoofing", "sniffing"]
    assert not InstanceThreat.objects.exists()


def test_a_picked_suggestion_takes_the_packs_severity(setup):
    (threat,) = setup.pick()
    assert (threat["name"], threat["severity"]) == ("spoofing", "critical")
    assert threat["targets"][0]["id"] == setup.web.pk
    assert setup.suggested() == ["sniffing"]
    (other,) = setup.pick("sniffing", severity="high")
    assert other["severity"] == "high"


def test_a_pick_is_refused_outside_the_model_or_without_write(setup):
    setup.pick(targets=[{"type": "component", "id": setup.foreign.pk}], status=400)
    setup.pick(targets=[], status=400)
    setup.pick(actor=setup.person("reader", "auditor"), status=403)
    assert not InstanceThreat.objects.exists()


def test_not_relevant_is_remembered_across_pack_versions_and_undone(setup):
    dismissal = setup.not_relevant()
    assert dismissal["dismissed_by"]
    assert setup.suggested() == ["sniffing"]

    newer = Packs("2.0.0")
    set_pack(setup.wallet, newer.pack, setup.reviewer.user)
    setup.web.component_library = newer.gateway
    setup.web.save()
    assert setup.suggested() == ["sniffing"]

    setup.call("delete", f"dismissed-suggestions/{dismissal['id']}/", status=204)
    assert sorted(setup.suggested()) == ["sniffing", "spoofing"]


def test_who_may_say_not_relevant(setup):
    reader = setup.person("reader", "auditor")
    outsider = setup.outsider()
    setup.not_relevant(reader, 403)
    setup.not_relevant(outsider, 404)
    dismissal = setup.not_relevant()
    url = f"dismissed-suggestions/{dismissal['id']}/"
    setup.call("delete", url, reader, 403)
    setup.call("delete", url, outsider, 404)
    setup.call(
        "get", f"threats/suggested/?threat_model={setup.model.pk}", outsider, 404
    )


def test_controls_are_suggested_and_the_one_there_is_offered(setup):
    (threat,) = setup.pick()
    url = f"threats/{threat['id']}/suggested_controls/"
    (row,) = setup.call("get", url)
    assert (row["countermeasure"]["slug"], row["existing_control"]) == ("tls", None)

    control = services.create_control(
        setup.wallet, setup.reviewer, countermeasure_library=setup.packs.tls
    )
    (row,) = setup.call("get", url)
    assert row["existing_control"]["id"] == control.pk

    services.change_status(control, "rejected", setup.reviewer, reason="No")
    assert setup.call("get", url) == []


def test_a_countermeasure_can_be_not_relevant_for_a_threat(setup):
    (threat,) = setup.pick()
    setup.not_relevant(threat=threat["id"], countermeasure_library=setup.packs.tls.pk)
    assert setup.call("get", f"threats/{threat['id']}/suggested_controls/") == []


def test_a_change_of_component_type_flags_the_threats_that_no_longer_fit(setup):
    (threat,) = setup.pick()

    def change_to(library):
        setup.call(
            "patch",
            f"components/{setup.web.pk}/",
            data={"component_library": library.pk},
        )
        return setup.call("get", f"threats/{threat['id']}/")["flagged_at"]

    assert change_to(setup.packs.queue) is not None
    assert change_to(setup.packs.gateway) is None
    assert InstanceThreat.objects.count() == 1


def test_what_a_person_changes_goes_before_what_the_library_says(setup):
    (threat,) = setup.pick()
    link = setup.call(
        "post",
        "threat-control-links/",
        status=201,
        data={
            "threat": threat["id"],
            "countermeasure_library": setup.packs.tls.pk,
            "new_control": {"name": "TLS 1.3 only", "effectiveness": 0.9},
        },
    )
    control = setup.call("get", f"controls/{link['control']['id']}/")
    assert control["countermeasure_name"] == "TLS"
    assert (control["name"], control["description"], control["effectiveness"]) == (
        "TLS 1.3 only",
        "Encrypt it",
        0.9,
    )
