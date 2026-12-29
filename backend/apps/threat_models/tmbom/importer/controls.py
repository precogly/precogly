"""Requirements and controls into the portfolio item's own.

An import never overwrites the item. A control of the file is matched with one
the item has or inherits, by refId, then by library countermeasure; only when
there is none is a new one made. Requirements match by framework and section,
or by refId. A matched one keeps its values, and a warning lists what differs.

Proof is never in a file, so ``verified`` becomes Implemented.

Requirements belong to the Verifications area. Without Write there, the person
gets the controls, and a warning says the requirements stayed out.
"""

from django.utils.text import slugify

from apps.compliance.models import StandardFramework, StandardRequirement
from apps.controls.models import (
    STOPPED_STATUSES,
    Control,
    ControlCategory,
    ControlRequirement,
    ControlStatus,
)
from apps.controls.requirements import link_requirement, write_requirement
from apps.controls.services import (
    available_controls,
    create_control,
    find_control,
    link_control,
)
from apps.controls.status import applicable_requirement_ids
from apps.core.models import new_ref_id
from apps.organizations.access import level_on
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.threats.models import CountermeasureLibrary

from ..external_references import (
    import_references,
    read_references,
    without_own_references,
)
from ..passthrough import keep_unknown
from ..properties import PropertyOwner, json_items, read_properties
from ..spec_values import CRITERION_STATUSES, REQUIREMENT_PRIORITIES, type_name
from ..validation import is_valid_property
from .state import as_dict, choice, dicts_in, keep, label_of, refs_in, text_of
from .threats import TARGET_KINDS

COMPONENT_KINDS = ("asset", "datastore")
STATUS_WORDS = dict(ControlStatus.choices)


class RequirementImporter:
    def __init__(self, state):
        self.state = state
        self.item = state.portfolio_item
        self.applicable = {
            row.pk: row
            for row in StandardRequirement.objects.filter(
                pk__in=applicable_requirement_ids(self.item.pk)
            ).select_related("framework__source_pack")
        }

    # -- frameworks -----------------------------------------------------------

    def _framework(self, name: str, version: str):
        """The framework of that name that applies here, else any imported one."""
        applying = {row.framework_id for row in self.applicable.values()}
        wanted = {name.casefold(), slugify(name)}
        found = [
            row
            for row in StandardFramework.objects.select_related("source_pack")
            if row.name.casefold() in wanted or row.slug in wanted
        ]
        return max(
            found,
            key=lambda row: (
                row.pk in applying,
                row.version == version,
                row.source_pack.version_key,
            ),
            default=None,
        )

    def _standard(self, data: dict) -> None:
        name = label_of(data, "a standard")
        entries = dicts_in(data.get("requirements"))
        if not entries:
            return
        framework = self._framework(name, text_of(data.get("version")))
        if framework is None:
            self.state.warn(
                f"The requirement set '{name}' is not in the library here, so its "
                f"{len(entries)} requirement(s) were left out. Import its pack and set "
                "it on the portfolio item."
            )
            return
        by_code = {
            row.section_code: row
            for row in StandardRequirement.objects.filter(framework=framework)
        }
        unknown, not_applying = [], []
        for entry in entries:
            code = text_of(entry.get("identifier"))
            requirement = by_code.get(code)
            if requirement is None:
                unknown.append(code or label_of(entry))
            elif requirement.pk not in self.applicable:
                not_applying.append(code)
            else:
                self.state.register(entry.get("refId"), "requirement", requirement)
        if unknown:
            self.state.warn(f"{name} has no section {', '.join(unknown)}; left out.")
        if not_applying:
            self.state.warn(
                f"{name} {', '.join(not_applying)} doesn't apply to {self.item.name}, "
                "so no control was linked to it."
            )

    # -- the item's own ----------------------------------------------------------

    def _addressed(self, properties: dict) -> list:
        found = []
        for ref in json_items(properties, "precogly:addresses"):
            for threat in self.state.threats_by_ref.get(text_of(ref), []):
                if threat not in found:
                    found.append(threat)
        return found

    def _differences(self, requirement, values: dict) -> list[str]:
        return [
            field
            for field in ("name", "description", "rationale", "priority")
            if values[field] and values[field] != getattr(requirement, field)
        ]

    def _requirement(self, data: dict) -> None:
        state = self.state
        name = text_of(data.get("name") or data.get("description"), 255)
        if not name:
            state.warn("A requirement without a name was skipped.")
            return
        properties = read_properties(data.get("properties"), PropertyOwner.REQUIREMENT)
        threats = self._addressed(properties)
        values = {
            "name": name,
            "description": text_of(data.get("description")),
            "rationale": text_of(data.get("rationale")),
            "priority": choice(data.get("priority"), REQUIREMENT_PRIORITIES),
        }
        ref_id = data.get("refId")
        requirement = next(
            (
                row
                for row in self.applicable.values()
                if row.framework_id is None and row.ref_id == ref_id
            ),
            None,
        )
        if requirement is not None:
            self._use(requirement, values, threats)
        else:
            requirement = self._create(data, values, threats, properties)
        state.register(ref_id, "requirement", requirement)

    def _use(self, requirement, values: dict, threats: list) -> None:
        differing = self._differences(requirement, values)
        code = requirement.display_code
        if differing:
            self.state.warn(
                f"{code} {requirement.name} is already here and kept its own "
                f"{', '.join(differing)}."
            )
        if requirement.is_closed:
            self.state.warn(
                f"{code} {requirement.name} is closed here and stays closed."
            )
        requirement.threats.add(*threats)
        if (
            requirement.source == StandardRequirement.Source.THREAT
            and requirement.source_threat_id is None
            and len(threats) == 1
        ):
            # Its threat was deleted, and comes back with this file.
            self._attach(requirement, threats[0])
        self.state.count("requirements_matched")

    @staticmethod
    def _attach(requirement, threat) -> None:
        requirement.source_threat = threat
        requirement.source_deleted_at = None
        requirement.source_label = (
            f"{threat.display_number} · {threat.threat_model.name}"[:300]
        )
        requirement.save(
            update_fields=[
                "source_threat",
                "source_deleted_at",
                "source_label",
                "updated_at",
            ]
        )

    def _new_ref(self, data: dict, label: str) -> str:
        ref_id = self.state.ref_for(data)
        if StandardRequirement.objects.filter(
            framework__isnull=True, ref_id=ref_id
        ).exists():
            self.state.warn(
                f"Requirement '{label}': its refId belongs to one this portfolio item "
                "can't use, so it got a new one."
            )
            return new_ref_id()
        return ref_id

    def _create(self, data, values, threats, properties):
        criteria = [
            {
                "id": text_of(row.get("id")),
                "description": text_of(row.get("description")),
                "status": choice(row.get("status"), CRITERION_STATUSES),
            }
            for row in dicts_in(data.get("acceptanceCriteria"))
            if row.get("description")
        ]
        requirement = write_requirement(
            self.item,
            self.state.actor,
            threats=threats,
            ref_id=self._new_ref(data, values["name"]),
            acceptance_criteria=[
                {key: value for key, value in row.items() if value} for row in criteria
            ],
            **values,
        )
        if properties.get("precogly:source") == "threat" and len(threats) == 1:
            requirement.source = StandardRequirement.Source.THREAT
            requirement.save(update_fields=["source"])
            self._attach(requirement, threats[0])
        import_references(
            "requirement",
            requirement,
            read_references(data, PropertyOwner.REQUIREMENT),
            self.state,
            f"Requirement '{values['name']}'",
        )
        self.state.count("requirements")
        return requirement

    def run(self) -> None:
        definitions = self.state.definitions
        for data in dicts_in(definitions.get("standards")):
            self._standard(data)
        for data in dicts_in(definitions.get("requirements")):
            self._requirement(data)


class ControlImporter:
    def __init__(self, state):
        self.state = state
        self.item = state.portfolio_item
        self.taken: set[int] = set()

    def _status(self, data: dict, label: str) -> str:
        status = type_name(data.get("status"))
        if status == "verified":
            self.state.warn(
                f"Control '{label}' is verified in the file. It is Implemented here, "
                "and its proof has to be collected again."
            )
            return ControlStatus.IMPLEMENTED
        if status in ControlStatus.values:
            return status
        if status:
            self.state.warn(
                f"Control '{label}': status '{status}' is not one of CycloneDX's; it "
                "starts as Proposed."
            )
        return ControlStatus.PROPOSED

    def _effectiveness(self, data: dict) -> float | None:
        percentage = as_dict(data.get("effectiveness")).get("percentage")
        if isinstance(percentage, bool) or not isinstance(percentage, (int, float)):
            return None
        return float(percentage) if 0 <= percentage <= 1 else None

    def _values(self, data: dict, name: str) -> dict:
        return {
            "name": name,
            "description": text_of(data.get("description")),
            "category": choice(data.get("category"), ControlCategory.values),
            "status": self._status(data, name),
            "effectiveness": self._effectiveness(data),
        }

    @staticmethod
    def _references(data: dict) -> list[dict]:
        """Precogly's own, and the ticket links of other tools."""
        tickets = [
            {"relation": "related", "url": row.get("url")}
            for row in dicts_in(without_own_references(data).get("externalReferences"))
            if row.get("type") == "issue-tracker"
        ]
        return read_references(data, PropertyOwner.CONTROL) + tickets

    def _match(self, data: dict, countermeasure) -> Control | None:
        """The same control, else one from the same library countermeasure. One
        control here stands for one of the file."""
        available = available_controls(self.item.pk)
        control = available.filter(ref_id=text_of(data.get("refId"))).first()
        if control is None and countermeasure is not None:
            control = find_control(self.item, countermeasure)
        return None if control is None or control.pk in self.taken else control

    def _report_differences(self, control, values: dict) -> None:
        differing = [
            f"status ({STATUS_WORDS[control.status]}, not {STATUS_WORDS[value]})"
            if field == "status"
            else field.replace("_", " ")
            for field, value in values.items()
            if value not in ("", None) and value != getattr(control, field)
        ]
        name = f"{control.display_number} {control.name}"
        if differing:
            self.state.warn(
                f"{name} is already here and kept its own {', '.join(differing)}."
            )
        if control.status in STOPPED_STATUSES:
            self.state.warn(
                f"{name} is {STATUS_WORDS[control.status].lower()} here, so it does not "
                "protect against the threats it is linked to."
            )

    def _create(self, data: dict, values: dict, countermeasure) -> Control:
        ref_id = self.state.ref_for(data)
        if Control.objects.filter(ref_id=ref_id).exists():
            self.state.warn(
                f"Control '{values['name']}': its refId belongs to one this portfolio "
                "item can't use, so it got a new one."
            )
            ref_id = new_ref_id()
        parties = [
            self.state.party_name(self.state.parties[ref])
            for ref in refs_in(data.get("implementedBy"))
            if ref in self.state.parties
        ]
        control = create_control(
            self.item,
            self.state.actor,
            countermeasure_library=countermeasure,
            ref_id=ref_id,
            implemented_by_parties=list(dict.fromkeys(filter(None, parties))),
            **values,
            **self.state.owner_fields(data.get("owner"), f"Control '{values['name']}'"),
        )
        import_references(
            "control",
            control,
            self._references(data),
            self.state,
            f"Control '{values['name']}'",
        )
        keep_unknown(control, data, "control", self.state.warnings)
        effectiveness = data.get("effectiveness")
        if effectiveness and is_valid_property(
            "control", "control", "effectiveness", effectiveness
        ):
            keep(control, "effectiveness", effectiveness)
        if control.format_metadata:
            control.save(update_fields=["format_metadata"])
        return control

    def _control(self, data: dict) -> Control:
        name = label_of(data, "Control")
        properties = read_properties(data.get("properties"), PropertyOwner.CONTROL)
        named = json_items(properties, "precogly:library-countermeasure")
        countermeasure = self.state.library_entry(
            CountermeasureLibrary, named[0] if named else None, name
        )
        values = self._values(data, name)
        control = self._match(data, countermeasure)
        if control is None:
            control = self._create(data, values, countermeasure)
            self.state.count("controls")
        else:
            self._report_differences(control, values)
            self.state.count("controls_matched")
        self.taken.add(control.pk)
        self.state.register(data.get("refId"), "control", control)
        return control

    # -- links ----------------------------------------------------------------------

    def _link_threats(self, control, data: dict, threats: list) -> None:
        places = [
            row
            for ref in refs_in(data.get("appliesTo"))
            if (row := self.state.resolve(ref, *TARGET_KINDS)) is not None
        ]
        components = [
            row
            for ref in refs_in(data.get("implementedBy"))
            if (row := self.state.resolve(ref, *COMPONENT_KINDS)) is not None
        ]
        for threat in threats:
            own = [row.target for row in threat.targets.all()]
            link_control(
                threat,
                control,
                self.state.actor,
                targets=[row for row in places if row in own],
                implemented_by=components,
                log=False,
            )
            self.state.count("threat_control_links")

    def run(self) -> list[tuple]:
        mitigated: dict[str, list] = {}
        for data in dicts_in(self.state.threats_section.get("threats")):
            threats = self.state.threats_by_ref.get(data.get("refId"), [])
            for ref in refs_in(data.get("mitigations")):
                mitigated.setdefault(ref, []).extend(threats)
        made, seen = [], set()
        for data in dicts_in(self.state.document.get("controls")):
            ref_id = data.get("refId")
            if ref_id in seen:
                self.state.warn(f"Control '{label_of(data)}' is in the file twice.")
                continue
            seen.add(ref_id)
            control = self._control(data)
            threats = list(dict.fromkeys(mitigated.pop(ref_id, [])))
            if not threats:
                self.state.warn(
                    f"No threat of the file names the control '{label_of(data)}' as "
                    "its mitigation, so it is on the portfolio item without a threat."
                )
            self._link_threats(control, data, threats)
            made.append((control, data))
        if mitigated:
            self.state.warn(
                f"Mitigations {', '.join(mitigated)} are no controls of the file and "
                "were left out."
            )
        return made


def import_controls(state) -> list[tuple]:
    """The item's controls for the file's ones, linked to the threats. Returns
    ``(control, its data)`` for ``import_requirements``."""
    return ControlImporter(state).run()


def import_requirements(state) -> None:
    """The requirements the controls satisfy, and the ones that address threats."""
    declared = [
        entry.get("refId")
        for standard in dicts_in(state.definitions.get("standards"))
        for entry in dicts_in(standard.get("requirements"))
    ]
    own = dicts_in(state.definitions.get("requirements"))
    state.left_out = {*declared, *(entry.get("refId") for entry in own)}
    if not state.left_out:
        return
    level = level_on(state.user, Area.VERIFICATIONS, state.portfolio_item.pk)
    if level < AccessLevel.WRITE:
        state.warn(
            f"The file has {len(state.left_out)} requirement(s). They were left out, "
            "because you don't have Write on Verifications here."
        )
        return
    RequirementImporter(state).run()


def link_requirements(made: list[tuple], state) -> None:
    item = state.portfolio_item
    for control, data in made:
        unknown = []
        for ref in refs_in(data.get("satisfies")):
            requirement = state.resolve(ref, "requirement")
            if requirement is None:
                if ref not in state.left_out:
                    unknown.append(ref)
            elif not ControlRequirement.objects.filter(
                control=control, requirement=requirement, portfolio_item=item
            ).exists():
                # One that followed its threat keeps saying so.
                link_requirement(requirement, control, item, state.actor)
        if unknown:
            state.warn(
                f"Control '{label_of(data)}' satisfies {', '.join(unknown)}, which is "
                "no requirement of the file."
            )
