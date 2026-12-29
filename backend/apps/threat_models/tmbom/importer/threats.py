"""Threats, scenarios, attackers and vulnerabilities into rows.

- Each scenario becomes one threat. One that realizes several threats becomes
  one for each, and a threat without a scenario becomes one without likelihood
  or impact.
- A threat's refId stays on the first row made from it.
- ``affects`` gives the targets; none, or only the portfolio item, means the
  whole system. A ref that can't be a target is kept for export, with a warning.
- The severity comes from the likelihood and the worst damage scenario, else
  from ``precogly:severity``, else it is not rated.
- Attackers become personas, also the ones no scenario cites. An actor with
  ``precogly:actor-text`` is a few words on the threat instead.
- Vulnerabilities come in with the threats that point at them.

Every threat starts Open. ``triage`` sets the decisions once controls and
requirements are in, so a requirement the file holds is not made twice.
"""

from django.utils.text import slugify

from apps.threat_models.models import ThreatModel
from apps.threat_models.numbering import raise_threat_counter_to
from apps.threats.models import (
    InstanceThreat,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatModelVulnerability,
    ThreatPersona,
    ThreatSource,
    TriageStatus,
)
from apps.threats.services import create_threat
from apps.threats.severity import LIKELIHOOD_LEVELS, impact_score, likelihood_score

from ..exporter.threats import spec_category
from ..external_references import import_references, read_references
from ..passthrough import keep_unknown
from ..properties import PropertyOwner, json_items, read_properties
from ..spec_values import (
    ATTACKER_ARCHETYPES,
    CWE_TAXONOMY,
    SEVERITIES,
    TAXONOMY_SLUG_TO_SPEC,
    VULNERABILITY_SEVERITIES,
    type_name,
)
from ..validation import is_valid_property
from .state import as_dict, choice, dicts_in, keep, label_of, refs_in, text_of

TARGET_KINDS = ("asset", "datastore", "flow", "zone", "boundary")
# Far above any real model, and small enough for the column.
HIGHEST_NUMBER = 1_000_000
VULNERABILITY_FIELDS = {"refId", "id", "description", "ratings", "advisories"}


def _is_number(value) -> bool:
    return isinstance(value, int) and 1 <= value <= HIGHEST_NUMBER


def _is_attacker(actor_data: dict, party: dict) -> bool:
    if any(role.get("role") == "attacker" for role in dicts_in(party.get("roles"))):
        return True
    archetype = as_dict(party.get("persona")).get("archetype")
    return type_name(archetype) in ATTACKER_ARCHETYPES


class TaxonomyIndex:
    """Finds the taxonomy entry a file names, in the version the item uses."""

    def __init__(self, state):
        self.state = state
        self._by_id: dict[tuple, list] = {}
        self._by_category: dict[tuple, list] = {}
        for entry in TaxonomyEntry.objects.select_related("taxonomy__source_pack"):
            slug = entry.taxonomy.slug
            self._add(
                self._by_id, (slug, self._plain_id(slug, entry.external_id)), entry
            )
            category = spec_category(slug, entry.external_id, entry.title)
            if category is not None:
                self._add(self._by_category, category, entry)

    @staticmethod
    def _add(index, key, entry) -> None:
        index.setdefault(key, []).append(entry)

    @staticmethod
    def _plain_id(slug, external_id) -> str:
        plain = text_of(external_id).casefold()
        return plain.removeprefix("cwe-").lstrip("0") if slug == CWE_TAXONOMY else plain

    def _best(self, entries):
        """The entry of the pack version the item uses, else the newest."""
        used = {pack.pk for pack in self.state.packs.values()}
        return max(
            entries,
            key=lambda entry: (
                entry.taxonomy.source_pack_id in used,
                entry.taxonomy.source_pack.version_key,
            ),
            default=None,
        )

    def by_id(self, slug, external_id):
        slug = text_of(slug).lower()
        return self._best(
            self._by_id.get((slug, self._plain_id(slug, external_id)), [])
        )

    def by_category(self, taxonomy, category):
        """A category of the spec's four taxonomies, or any other by its ID."""
        taxonomy, category = text_of(taxonomy), text_of(category)
        found = self._by_category.get((taxonomy.upper(), category.lower()), [])
        if found or taxonomy.upper() in TAXONOMY_SLUG_TO_SPEC.values():
            return self._best(found)
        return self.by_id(slugify(taxonomy), category)


class ThreatImporter:
    def __init__(self, threat_model: ThreatModel, state):
        self.threat_model = threat_model
        self.state = state
        self.taxonomies = TaxonomyIndex(state)
        self.sources = {source.slug: source for source in ThreatSource.objects.all()}
        section = state.threats_section
        self.threats = [
            row
            for row in dicts_in(section.get("threats"))
            if isinstance(row.get("refId"), str)
        ]
        self.by_ref = {row["refId"]: row for row in self.threats}
        self.scenarios = dicts_in(section.get("threatScenarios"))
        self.damages = {
            row.get("refId"): row
            for row in dicts_in(
                as_dict(state.document.get("risks")).get("damageScenarios")
            )
        }
        self.vulnerabilities = {
            row.get("refId"): row
            for row in dicts_in(state.document.get("vulnerabilities"))
        }
        self.numbers: set[int] = set()
        self.decisions: list[tuple] = []  # (threat, triage status, rationale)

    # -- attackers ---------------------------------------------------------

    def _party_of_actor(self, actor_data: dict) -> dict:
        return self.state.party_of(actor_data.get("party"))

    @staticmethod
    def _actor_text(actor_data: dict) -> str:
        properties = read_properties(actor_data.get("properties"), PropertyOwner.ACTOR)
        return text_of(properties.get("precogly:actor-text"), 100)

    def _free_symbolic_name(self, wanted: str) -> str:
        taken = set(
            self.threat_model.threat_personas.values_list("symbolic_name", flat=True)
        )
        base = slugify(wanted)[:90] or "persona"
        name, suffix = base, 2
        while name in taken:
            name, suffix = f"{base}-{suffix}", suffix + 1
        return name

    def _persona(self, actor_ref: str, actor_data: dict) -> ThreatPersona:
        state = self.state
        if actor_ref in state.personas:
            return state.personas[actor_ref]
        party = self._party_of_actor(actor_data)
        body = as_dict(party.get("persona"))
        properties = read_properties(
            party.get("properties"), PropertyOwner.PERSONA_PARTY
        )
        description = text_of(body.get("description"))
        name = (
            state.party_name(party)
            or description[:255]
            or text_of(actor_data.get("description"), 255)
            or "Attacker"
        )
        persona = ThreatPersona(
            threat_model=self.threat_model,
            # An actor that became a component leaves its refId there.
            ref_id=state.ref_for(actor_data, shared=True),
            symbolic_name=self._free_symbolic_name(
                text_of(properties.get("precogly:persona-symbolic-name")) or name
            ),
            name=name,
            description=description,
            is_person=properties.get("precogly:persona-is-person", True),
            malicious_intent=properties.get("precogly:persona-malicious-intent", True),
            skill_level=text_of(properties.get("precogly:persona-skill-level"), 100),
            motivation=text_of(properties.get("precogly:persona-motivation")),
            resources=text_of(properties.get("precogly:persona-resources")),
            objectives=text_of(properties.get("precogly:persona-objectives")),
        )
        archetype = body.get("archetype")
        if archetype and is_valid_property("party", "persona", "archetype", archetype):
            keep(persona, "archetype", archetype)
        persona.save()
        state.personas[actor_ref] = persona
        if isinstance(party.get("refId"), str):
            state.personas.setdefault(party["refId"], persona)
        state.count("threat_personas")
        return persona

    def _actor(self, scenario: dict, label: str) -> dict:
        """The attacker fields of the threat; at most one is set."""
        actor_ref = scenario.get("actor")
        if not isinstance(actor_ref, str) or not actor_ref:
            return {}
        entry = self.state.actors.get(actor_ref)
        if entry is None:
            persona = self.state.personas.get(actor_ref)
            if persona is not None:
                return {"actor_persona": persona}
            self.state.warn(
                f"Scenario '{label}': actor '{actor_ref}' is in no blueprint's "
                "actors[], so the threat has no attacker."
            )
            return {}
        text = self._actor_text(entry["data"])
        if text:
            return {"threat_actor_text": text}
        return {"actor_persona": self._persona(actor_ref, entry["data"])}

    def _uncited_attackers(self) -> None:
        for actor_ref, entry in self.state.actors.items():
            data = entry["data"]
            if self._actor_text(data):
                continue
            if _is_attacker(data, self._party_of_actor(data)):
                self._persona(actor_ref, data)

    # -- where it applies ----------------------------------------------------

    def _targets(self, data: dict, label: str) -> tuple[list, list[str]]:
        """``(targets, refs that can't be one)``."""
        targets, extras = [], []
        for ref in refs_in(data.get("affects")):
            row = self.state.resolve(ref, *TARGET_KINDS)
            if row is not None:
                if row not in targets:
                    targets.append(row)
            elif ref not in self.state.declared_components:
                extras.append(ref)
        if extras:
            self.state.warn(
                f"Threat '{label}': {', '.join(extras)} can't be a target in "
                "Precogly and is kept for export."
            )
            if not targets:
                self.state.warn(
                    f"Threat '{label}' names no element Precogly can show; it applies "
                    "to the whole system."
                )
        return targets, extras

    # -- severity ---------------------------------------------------------------

    def _rating(self, threat_data: dict, scenario: dict, label: str) -> tuple:
        likelihood = likelihood_score(
            type_name(as_dict(scenario.get("likelihood")).get("level"))
        )
        impact, data_assets, kept_damage = self._damage(scenario, label)
        properties = read_properties(
            threat_data.get("properties"), PropertyOwner.THREAT
        )
        return {
            "likelihood": likelihood,
            "impact": impact,
            "severity": choice(properties.get("precogly:severity"), SEVERITIES),
            "data_at_stake": data_assets,
        }, kept_damage

    def _damage(self, scenario: dict, label: str):
        """The worst impact, the data at stake, and the damage scenario to write
        back while neither changes."""
        found = [
            self.damages[ref]
            for ref in refs_in(scenario.get("damageScenarios"))
            if ref in self.damages
        ]
        scored, data_assets, not_data = [], [], []
        for damage in found:
            levels = [row.get("level") for row in dicts_in(damage.get("impacts"))]
            for level in levels:
                score = impact_score(type_name(level))
                if score is not None:
                    scored.append((score, level, damage))
            for ref in refs_in(damage.get("affects")):
                data_asset = self.state.resolve(ref, "dataset")
                if data_asset is None:
                    not_data.append(ref)
                elif data_asset not in data_assets:
                    data_assets.append(data_asset)
        if not_data:
            self.state.warn(
                f"Threat '{label}': its damage affects {', '.join(not_data)}, which is "
                "no data set of the file; left out of the data at stake."
            )
        if not scored:
            return None, data_assets, None
        score, level, worst = max(scored, key=lambda row: row[0])
        if len(scored) > 1:
            self.state.warn(
                f"Threat '{label}' has {len(scored)} impacts; the worst one, {level}, "
                "is used."
            )
        kept = {
            "ref": text_of(worst.get("refId"), 255),
            "name": text_of(worst.get("name"), 255),
            "description": text_of(worst.get("description")),
            "level": level,
            "affects": [data_asset.ref_id for data_asset in data_assets],
        }
        return score, data_assets, kept

    # -- what it links to ----------------------------------------------------------

    def _taxonomy_entries(self, data: dict, label: str) -> tuple[list, dict]:
        """``(entries, what the library here does not have)``."""
        entries, missing, names = [], {}, []

        def add(entry, key, original, name):
            if entry is None:
                missing.setdefault(key, []).append(original)
                names.append(name)
            elif entry not in entries:
                entries.append(entry)

        for category in dicts_in(data.get("categories")):
            taxonomy, value = category.get("taxonomy"), category.get("category")
            add(
                self.taxonomies.by_category(type_name(taxonomy), type_name(value)),
                "categories",
                category,
                f"{type_name(taxonomy)} {type_name(value)}",
            )
        for weakness in dicts_in(data.get("weaknesses")):
            identifiers = dicts_in(weakness.get("identifiers"))
            cwe = next(
                (
                    row.get("value")
                    for row in identifiers
                    if text_of(row.get("scheme")).lower() == "cwe"
                ),
                None,
            )
            add(
                self.taxonomies.by_id(CWE_TAXONOMY, cwe) if cwe else None,
                "weaknesses",
                weakness,
                text_of(cwe) or label_of(weakness, "a weakness"),
            )
        properties = read_properties(data.get("properties"), PropertyOwner.THREAT)
        for item in json_items(properties, "precogly:taxonomy"):
            item = as_dict(item)
            slug, external_id = item.get("taxonomy_slug"), item.get("external_id")
            if slug and external_id:
                add(
                    self.taxonomies.by_id(slug, external_id),
                    "taxonomies",
                    {
                        "taxonomy_slug": text_of(slug),
                        "external_id": text_of(external_id),
                        "title": text_of(item.get("title")),
                    },
                    f"{text_of(slug)} {text_of(external_id)}",
                )
        if names:
            self.state.warn(
                f"Threat '{label}': {', '.join(names)} is not in the library here; "
                "kept for export only."
            )
        for key in ("categories", "weaknesses"):
            if key in missing and not is_valid_property(
                "threat", "threat", key, missing[key]
            ):
                del missing[key]
        return entries, missing

    def _threat_sources(self, data: dict, label: str) -> list:
        properties = read_properties(data.get("properties"), PropertyOwner.THREAT)
        slugs = json_items(properties, "precogly:threat-sources") or [
            type_name(data.get("origin"))
        ]
        found = []
        for slug in filter(None, map(text_of, slugs)):
            if slug in self.sources:
                found.append(self.sources[slug])
            else:
                self.state.warn(
                    f"Threat '{label}': threat source '{slug}' is unknown; left out."
                )
        return found

    def _objectives(self, data: dict, label: str) -> list:
        found = []
        for ref in refs_in(data.get("relatedBusinessObjectives")):
            objective = self.state.resolve(ref, "objective")
            if objective is None:
                self.state.warn(
                    f"Threat '{label}': business objective '{ref}' was not found."
                )
            elif objective not in found:
                found.append(objective)
        return found

    def _vulnerability(self, ref: str, label: str):
        found = self.state.resolve(ref, "vulnerability")
        if found is not None:
            return found
        data = self.vulnerabilities.get(ref)
        if data is None:
            self.state.warn(f"Threat '{label}': vulnerability '{ref}' was not found.")
            return None
        vulnerability_id = text_of(data.get("id"), 100)
        name = vulnerability_id or ref
        row = None
        if vulnerability_id:
            row = self.threat_model.vulnerabilities.filter(
                vulnerability_id=vulnerability_id
            ).first()
        if row is None:
            severities = [
                rating.get("severity") for rating in dicts_in(data.get("ratings"))
            ]
            links = [entry.get("url") for entry in dicts_in(data.get("advisories"))]
            row = ThreatModelVulnerability.objects.create(
                threat_model=self.threat_model,
                ref_id=self.state.ref_for(data),
                vulnerability_id=vulnerability_id,
                description=text_of(data.get("description")),
                severity=next(
                    (
                        value
                        for value in severities
                        if value in VULNERABILITY_SEVERITIES
                    ),
                    "",
                ),
                url=self.state.web_link(
                    links[0] if links else "", f"Vulnerability '{name}'"
                ),
            )
            self.state.count("vulnerabilities")
        unread = sorted(set(data) - VULNERABILITY_FIELDS)
        if unread:
            self.state.warn(
                f"Vulnerability '{name}': Precogly does not keep {', '.join(unread)}."
            )
        self.state.register(ref, "vulnerability", row)
        return row

    def _link_vulnerabilities(self, threat, data, scenario, label) -> None:
        refs = refs_in(data.get("relatedVulnerabilities")) + refs_in(
            scenario.get("relatedVulnerabilities")
        )
        rows = [self._vulnerability(ref, label) for ref in dict.fromkeys(refs)]
        threat.vulnerabilities.set([row for row in rows if row is not None])

    def _warn_about_other_vulnerabilities(self) -> None:
        left = [
            ref
            for ref in self.vulnerabilities
            if self.state.resolve(ref, "vulnerability") is None
        ]
        if left:
            self.state.warn(
                f"{len(left)} vulnerabilities that no threat points to were not "
                "imported."
            )

    # -- one threat --------------------------------------------------------------

    def _number(self, properties: dict, is_first: bool, label: str) -> int | None:
        number = properties.get("precogly:number")
        if number is None or not is_first:
            return None
        if not _is_number(number) or number in self.numbers:
            self.state.warn(
                f"Threat '{label}': its number is taken or invalid; it got a new one."
            )
            return None
        self.numbers.add(number)
        return number

    def _import(self, data: dict, scenario: dict, *, first_of_scenario, name) -> None:
        state = self.state
        label = name
        ref_id = data.get("refId")
        first_of_threat = ref_id not in state.threats_by_ref
        properties = read_properties(data.get("properties"), PropertyOwner.THREAT)
        decided = read_properties(scenario.get("properties"), PropertyOwner.SCENARIO)
        named = json_items(properties, "precogly:library-threat")
        targets, extras = self._targets(
            scenario if scenario.get("affects") else data, label
        )
        rating, kept_damage = self._rating(data, scenario, label)
        entries, missing = self._taxonomy_entries(data, label)
        texts = [text_of(data.get("description")), text_of(scenario.get("description"))]
        threat = create_threat(
            self.threat_model,
            state.actor,
            targets=targets,
            whole_system=not targets,
            threat_library=state.library_entry(
                ThreatLibrary, named[0] if named else None, label
            ),
            number=self._number(decided, first_of_scenario, label),
            log=False,
            ref_id=state.ref_for(data, shared=not first_of_threat),
            name=name,
            description="\n\n".join(dict.fromkeys(filter(None, texts))),
            impact_description=text_of(decided.get("precogly:impact-description")),
            intent=self._choice("intent", scenario.get("intent")),
            access_level=self._choice("access_level", scenario.get("accessLevel")),
            taxonomy_entries=entries,
            threat_sources=self._threat_sources(data, label),
            business_objectives=self._objectives(data, label),
            **rating,
            **self._actor(scenario, label),
        )
        self._link_vulnerabilities(threat, data, scenario, label)
        if first_of_threat:
            import_references(
                "threat",
                threat,
                read_references(data, PropertyOwner.THREAT),
                state,
                f"Threat '{label}'",
            )
        self._keep_the_rest(
            threat,
            data if first_of_threat else {},
            scenario if first_of_scenario else {},
            extras=extras,
            missing=missing,
            damage=kept_damage,
        )
        triage_status = choice(
            decided.get("precogly:triage-status"),
            TriageStatus.values,
            TriageStatus.OPEN,
        )
        rationale = text_of(decided.get("precogly:decision-rationale"))
        self.decisions.append((threat, triage_status, rationale))
        if isinstance(ref_id, str):
            state.threats_by_ref.setdefault(ref_id, []).append(threat)
            state.register(ref_id, "threat", threat)
        state.count("threats")

    @staticmethod
    def _choice(field_name: str, value) -> str:
        field = InstanceThreat._meta.get_field(field_name)
        return choice(value, {option for option, _ in field.choices})

    def _keep_the_rest(self, threat, data, scenario, *, extras, missing, damage):
        """What an export writes back, because no field holds it."""
        keep_unknown(threat, scenario, "scenario", self.state.warnings)
        cyclonedx = (threat.format_metadata or {}).get("cyclonedx") or {}
        unknown = cyclonedx.pop("passthrough", None)
        foreign = cyclonedx.pop("foreign_properties", None)
        keep_unknown(threat, data, "threat", self.state.warnings)
        keep(threat, "scenario_passthrough", unknown)
        keep(threat, "scenario_foreign_properties", foreign)
        keep(threat, "scenario_ref", text_of(scenario.get("refId"), 255))
        likelihood = scenario.get("likelihood")
        if (
            threat.likelihood is not None
            and likelihood != {"level": LIKELIHOOD_LEVELS[threat.likelihood - 1]}
            and is_valid_property("threat", "threatScenario", "likelihood", likelihood)
        ):
            keep(threat, "likelihood", likelihood)
        keep(threat, "damage_scenario", damage)
        keep(threat, "extra_affects", extras)
        keep(threat, "missing_taxonomies", missing)
        if threat.format_metadata:
            threat.save(update_fields=["format_metadata"])

    # -- the whole section ---------------------------------------------------------

    def _reserve_numbers(self) -> None:
        """No new number may be one the file still brings."""
        document = read_properties(
            self.state.document.get("properties"), PropertyOwner.DOCUMENT
        )
        numbers = [document.get("precogly:next-threat-number")]
        for scenario in self.scenarios:
            properties = read_properties(
                scenario.get("properties"), PropertyOwner.SCENARIO
            )
            number = properties.get("precogly:number")
            numbers.append(number + 1 if _is_number(number) else None)
        raise_threat_counter_to(
            self.threat_model.pk, max(filter(_is_number, numbers), default=1)
        )

    def _import_scenario(self, scenario: dict, position: int) -> None:
        label = label_of(scenario, f"scenario {position}")
        refs = refs_in(scenario.get("threats"))
        for ref in [ref for ref in refs if ref not in self.by_ref]:
            self.state.warn(
                f"Scenario '{label}': threat '{ref}' is not in threats.threats[]."
            )
        found = [self.by_ref[ref] for ref in refs if ref in self.by_ref]
        if len(found) > 1:
            self.state.warn(
                f"Scenario '{label}' realizes {len(found)} threats and became one "
                "threat for each."
            )
        for index, data in enumerate(found or [{}]):
            own_name = data.get("name") if len(found) > 1 else scenario.get("name")
            name = text_of(own_name or data.get("name"), 255) or label
            self._import(data, scenario, first_of_scenario=index == 0, name=name)

    def run(self) -> None:
        self._reserve_numbers()
        for position, scenario in enumerate(self.scenarios, start=1):
            self._import_scenario(scenario, position)
        for data in self.threats:
            if data["refId"] not in self.state.threats_by_ref:
                self._import(data, {}, first_of_scenario=True, name=label_of(data))
        self._uncited_attackers()
        self._warn_about_other_vulnerabilities()


def import_threats(threat_model, state) -> list[tuple]:
    """Create the threats, all Open, and return their triage decisions."""
    importer = ThreatImporter(threat_model, state)
    importer.run()
    return importer.decisions


def triage_threats(decisions: list[tuple], state) -> None:
    """Set the decisions of the file. A threat to mitigate gets its requirement,
    unless one from the file already addresses it."""
    from apps.controls.requirements import save_for_threat

    for threat, triage_status, rationale in decisions:
        threat.triage_status = triage_status
        threat.decision_rationale = rationale
        threat.save(update_fields=["triage_status", "decision_rationale", "updated_at"])
        if triage_status != TriageStatus.MITIGATE:
            continue
        has_one = threat.addressed_by_requirements.filter(source="threat")
        if (
            not has_one.filter(source_threat__isnull=False)
            .exclude(source_threat=threat)
            .exists()
        ):
            save_for_threat(threat, state.actor)
