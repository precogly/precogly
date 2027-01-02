"""Threats, their scenarios and damage scenarios, vulnerabilities and attackers.

CycloneDX splits a threat in three. The export writes, for each threat:

- ``threats.threats[]``: what can go wrong, with its categories, weaknesses,
  the controls that mitigate it, and the vulnerabilities behind it;
- ``threats.threatScenarios[]``: exactly one, with where it applies, the
  attacker, the likelihood and the triage decision;
- ``risks.damageScenarios[]``: one per distinct pair of impact and data at
  stake, so threats with the same pair share it. None while impact is not set.
"""

import copy

from django.utils.text import slugify

from apps.threats.severity import (
    IMPACT_LEVELS,
    LIKELIHOOD_LEVELS,
    impact_score,
    likelihood_score,
)

from ..external_references import write_references
from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry, content_ref
from ..spec_values import (
    ATTACKER_ARCHETYPES,
    CWE_TAXONOMY,
    PERSONA_ARCHETYPES,
    TAXONOMY_SLUG_TO_SPEC,
    THREAT_CATEGORIES,
    THREAT_ORIGINS,
)
from .blueprint import library_entry


def kept_values(row) -> dict:
    return (getattr(row, "format_metadata", None) or {}).get("cyclonedx") or {}


def _normalized(value: str) -> str:
    return slugify(str(value or "").replace("_", "-"))


def spec_category(taxonomy_slug: str, external_id: str, title: str):
    """``(taxonomy, category)`` when the entry is one of the spec's, else None."""
    taxonomy = TAXONOMY_SLUG_TO_SPEC.get(str(taxonomy_slug or "").lower())
    if taxonomy is None:
        return None
    allowed = THREAT_CATEGORIES[taxonomy]
    for candidate in (_normalized(external_id), _normalized(title)):
        if candidate in allowed:
            return taxonomy, candidate
    return None


def _cwe_id(entry) -> str:
    """``CWE-319`` for a CWE entry, however the pack writes its ID."""
    digits = entry.external_id.upper().removeprefix("CWE-").lstrip("0")
    return f"CWE-{digits}" if digits.isdigit() else ""


def _taxonomies(threat) -> tuple[list[dict], list[dict], list[dict]]:
    """A threat's taxonomy entries as ``(categories, weaknesses, properties)``."""
    categories, weaknesses, properties = [], [], []
    for link in threat.taxonomy_links.all():
        entry = link.taxonomy_entry
        slug = entry.taxonomy.slug
        match = spec_category(slug, entry.external_id, entry.title)
        cwe_id = _cwe_id(entry) if slug == CWE_TAXONOMY else ""
        if match is not None:
            written, target = {"taxonomy": match[0], "category": match[1]}, categories
        elif cwe_id:
            written = {"identifiers": [{"scheme": "cwe", "value": cwe_id}]}
            target = weaknesses
        else:
            written = make_property(
                "precogly:taxonomy",
                PropertyOwner.THREAT,
                {
                    "taxonomy_slug": slug,
                    "external_id": entry.external_id,
                    "title": entry.title,
                },
            )
            target = properties
        if written not in target:
            target.append(written)
    return categories, weaknesses, properties


def _add_missing_taxonomies(threat, categories, weaknesses, properties) -> None:
    """What an import named and the library here does not have."""
    missing = kept_values(threat).get("missing_taxonomies") or {}
    named = [
        make_property("precogly:taxonomy", PropertyOwner.THREAT, item)
        for item in missing.get("taxonomies") or []
    ]
    for target, extra in (
        (categories, missing.get("categories") or []),
        (weaknesses, missing.get("weaknesses") or []),
        (properties, named),
    ):
        target.extend(copy.deepcopy(item) for item in extra if item not in target)


# ---------------------------------------------------------------------------
# Attackers
# ---------------------------------------------------------------------------


def _archetype(persona):
    kept = kept_values(persona).get("archetype")
    if kept:
        return kept
    symbolic = (persona.symbolic_name or "").lower()
    for candidate in PERSONA_ARCHETYPES:
        if candidate in symbolic:
            return candidate
    if "insider" in symbolic:
        return "insider-threat"
    return ATTACKER_ARCHETYPES[0] if persona.malicious_intent else "end-user"


class ActorIndex:
    """The ``actors[]`` entries of the first blueprint, one per attacker."""

    def __init__(self, refs: RefRegistry):
        self.refs = refs
        self.entries: dict[str, dict] = {}

    def persona_ref(self, persona) -> str:
        ref_id = self.refs.ref(persona)
        if ref_id not in self.entries:
            body = {"label": persona.name, "archetype": _archetype(persona)}
            if persona.description:
                body["description"] = persona.description
            self.entries[ref_id] = {
                "refId": ref_id,
                "party": {
                    "refId": self.refs.part(persona, "party"),
                    "roles": [{"role": "attacker"}],
                    "persona": body,
                    "properties": self._persona_properties(persona),
                },
            }
        return ref_id

    @staticmethod
    def _persona_properties(persona) -> list[dict]:
        owner = PropertyOwner.PERSONA_PARTY
        properties = [
            make_property(
                "precogly:persona-symbolic-name", owner, persona.symbolic_name
            ),
            make_property("precogly:persona-is-person", owner, persona.is_person),
            make_property(
                "precogly:persona-malicious-intent", owner, persona.malicious_intent
            ),
        ]
        for field in ("skill_level", "motivation", "resources", "objectives"):
            value = getattr(persona, field)
            if value:
                name = f"precogly:persona-{field.replace('_', '-')}"
                properties.append(make_property(name, owner, value))
        return properties

    def text_ref(self, text: str) -> str:
        ref_id = content_ref("actor", text)
        if ref_id not in self.entries:
            ref_id = self.refs.fixed(ref_id)
            self.entries[ref_id] = {
                "refId": ref_id,
                "party": {
                    "roles": [{"role": "attacker"}],
                    "persona": {"label": text, "archetype": "attacker"},
                },
                "properties": [
                    make_property("precogly:actor-text", PropertyOwner.ACTOR, text)
                ],
            }
        return ref_id


# ---------------------------------------------------------------------------
# Damage scenarios
# ---------------------------------------------------------------------------


class DamageIndex:
    def __init__(self, refs: RefRegistry):
        self.refs = refs
        self.entries: dict[tuple, dict] = {}

    def ref_of(self, threat) -> str | None:
        if threat.impact is None:
            return None
        level = IMPACT_LEVELS[threat.impact - 1]
        data_assets = sorted(threat.data_at_stake.all(), key=lambda row: row.pk)
        affects = [self.refs.ref(data_asset) for data_asset in data_assets]
        key = (level, *affects)
        entry = self.entries.get(key)
        if entry is None:
            entry = self._build(level, data_assets, affects, threat)
            self.entries[key] = entry
        return entry["refId"]

    def _build(self, level, data_assets, affects, threat) -> dict:
        kept = kept_values(threat).get("damage_scenario") or {}
        same = impact_score(kept.get("level")) == threat.impact and set(
            kept.get("affects") or []
        ) == {data_asset.ref_id for data_asset in data_assets}
        names = ", ".join(data_asset.name for data_asset in data_assets)
        name = f"{level.capitalize()} impact" + (f" on {names}" if names else "")
        ref_id = content_ref("damage", level, *affects)
        if same and not self.refs.will_resolve(kept.get("ref")):
            ref_id = kept.get("ref") or ref_id
            name = kept.get("name") or name
        entry = {
            "refId": self.refs.fixed(ref_id),
            "name": name[:255],
            "impacts": [{"level": level}],
        }
        if same and kept.get("description"):
            entry["description"] = kept["description"]
        if affects:
            entry["affects"] = affects
        return entry


# ---------------------------------------------------------------------------
# Threats
# ---------------------------------------------------------------------------


def _target_refs(threat, refs: RefRegistry) -> list[str]:
    return [refs.ref(row.target) for row in threat.targets.all() if row.target]


def _threat_properties(threat) -> list[dict]:
    owner = PropertyOwner.THREAT
    properties = []
    if threat.threat_library_id:
        properties.append(
            make_property(
                "precogly:library-threat", owner, library_entry(threat.threat_library)
            )
        )
    if threat.severity and (threat.likelihood is None or threat.impact is None):
        properties.append(make_property("precogly:severity", owner, threat.severity))
    return properties


def threat_entry(
    threat, refs: RefRegistry, objectives, *, with_abuse_cases=True
) -> dict:
    entry = {"refId": refs.ref(threat), "name": threat.name}
    if threat.description:
        entry["description"] = threat.description
    sources = [link.source.slug for link in threat.source_links.all()]
    properties = _threat_properties(threat)
    if len(sources) == 1 and sources[0] in THREAT_ORIGINS:
        entry["origin"] = sources[0]
    elif sources:
        properties.append(
            make_property("precogly:threat-sources", PropertyOwner.THREAT, sources)
        )
    categories, weaknesses, others = _taxonomies(threat)
    _add_missing_taxonomies(threat, categories, weaknesses, others)
    if categories:
        entry["categories"] = categories
    if weaknesses:
        entry["weaknesses"] = weaknesses
    for key, linked in (
        (
            "mitigations",
            [refs.ref(link.control) for link in threat.control_links.all()],
        ),
        (
            "relatedBusinessObjectives",
            objectives.refs_of(threat.business_objectives.all()),
        ),
        (
            "relatedVulnerabilities",
            [refs.ref(row) for row in threat.vulnerabilities.all()],
        ),
        (
            "abuseCases",
            [refs.ref(link.abuse_case) for link in threat.abuse_case_links.all()],
        ),
    ):
        if key == "abuseCases" and not with_abuse_cases:
            continue
        if linked:
            entry[key] = linked
    properties.extend(others)
    if properties:
        entry["properties"] = properties
    write_references(entry, threat, PropertyOwner.THREAT)
    return entry


def _likelihood(threat) -> dict:
    """The imported object, with its own level and frequency, until edited."""
    kept = kept_values(threat).get("likelihood")
    if (
        isinstance(kept, dict)
        and likelihood_score(kept.get("level")) == threat.likelihood
    ):
        return dict(kept)
    return {"level": LIKELIHOOD_LEVELS[threat.likelihood - 1]}


def _scenario(threat, refs, actors, damages, item_ref: str) -> dict:
    kept_ref = kept_values(threat).get("scenario_ref")
    is_kept = isinstance(kept_ref, str) and kept_ref
    ref_id = refs.fixed(kept_ref) if is_kept else refs.part(threat, "scenario")
    entry = {"refId": ref_id, "name": threat.name, "threats": [refs.ref(threat)]}
    if threat.actor_persona_id:
        entry["actor"] = actors.persona_ref(threat.actor_persona)
    elif threat.threat_actor_text:
        entry["actor"] = actors.text_ref(threat.threat_actor_text)
    if threat.intent:
        entry["intent"] = threat.intent
    if threat.access_level:
        entry["accessLevel"] = threat.access_level
    if threat.likelihood is not None:
        entry["likelihood"] = _likelihood(threat)
    affects = [item_ref] if threat.whole_system else _target_refs(threat, refs)
    for extra in kept_values(threat).get("extra_affects") or []:
        if refs.will_resolve(extra) and extra not in affects:
            affects.append(extra)
    if affects:
        entry["affects"] = affects
    damage_ref = damages.ref_of(threat)
    if damage_ref is not None:
        entry["damageScenarios"] = [damage_ref]
    owner = PropertyOwner.SCENARIO
    entry["properties"] = [
        make_property("precogly:number", owner, threat.number),
        make_property("precogly:triage-status", owner, threat.triage_status),
    ]
    for name, value in (
        ("precogly:decision-rationale", threat.decision_rationale),
        ("precogly:impact-description", threat.impact_description),
    ):
        if value:
            entry["properties"].append(make_property(name, owner, value))
    return entry


def threats_queryset(threats):
    return threats.select_related(
        "threat_library__source_pack", "actor_persona"
    ).prefetch_related(
        "taxonomy_links__taxonomy_entry__taxonomy",
        "source_links__source",
        "targets__component",
        "targets__flow",
        "targets__zone",
        "targets__boundary",
        "control_links__control",
        "data_at_stake",
        "business_objectives__owner",
        "vulnerabilities",
        "external_references",
        "abuse_case_links__abuse_case",
    )


def export_vulnerabilities(vulnerabilities, refs: RefRegistry) -> list[dict]:
    entries = []
    for row in vulnerabilities:
        entry = {"refId": refs.ref(row)}
        if row.vulnerability_id:
            entry["id"] = row.vulnerability_id
        if row.description:
            entry["description"] = row.description
        if row.severity:
            entry["ratings"] = [{"severity": row.severity}]
        if row.url:
            entry["advisories"] = [{"url": row.url}]
        entries.append(entry)
    return entries


def claim_threat_refs(threat_model, refs: RefRegistry) -> None:
    for rows in (
        threat_model.threats,
        threat_model.vulnerabilities,
        threat_model.threat_personas,
        threat_model.abuse_cases,
        threat_model.use_cases,
    ):
        refs.claim(rows.all())


def write_threats(
    document: dict, threat_model, refs, objectives, *, item_ref: str
) -> ActorIndex:
    """Write the threats, scenarios, damage scenarios and vulnerabilities."""
    actors = ActorIndex(refs)
    damages = DamageIndex(refs)
    threats = list(threats_queryset(threat_model.threats).order_by("number"))
    section = {}
    if threats:
        section["threats"] = [threat_entry(row, refs, objectives) for row in threats]
        section["threatScenarios"] = [
            _scenario(row, refs, actors, damages, item_ref) for row in threats
        ]
    # A persona nobody cites is part of the model too.
    for persona in threat_model.threat_personas.order_by("id"):
        actors.persona_ref(persona)
    if section:
        document["threats"] = section
    if damages.entries:
        document["risks"] = {"damageScenarios": list(damages.entries.values())}
    vulnerabilities = export_vulnerabilities(
        threat_model.vulnerabilities.filter(threats__isnull=False).distinct(), refs
    )
    if vulnerabilities:
        document["vulnerabilities"] = vulnerabilities
    return actors
