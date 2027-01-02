"""``controls[]`` and the requirements they satisfy.

A document embeds every control it refers to, the item's own and the inherited
ones, with ``precogly:owning-item`` naming the owner. Requirements from a
framework go under its standard in ``definitions.standards[]``; the ones of a
portfolio item go in ``definitions.requirements[]``, except when closed.

Verification stays in Precogly: ``verified`` is never written, because the file
does not carry the proof.
"""

import copy

from apps.compliance.models import StandardRequirement
from apps.controls.models import Control
from apps.controls.status import requirement_controls

from ..external_references import write_references
from ..properties import PropertyOwner, make_property
from ..refs import RefRegistry, content_ref
from .blueprint import library_entry
from .threats import kept_values
from .use_cases import unique

Source = StandardRequirement.Source


class RequirementIndex:
    """``definitions.standards`` and ``definitions.requirements``, filled with
    the requirements the document refers to."""

    def __init__(self, refs: RefRegistry, threat_refs: dict[int, str]):
        self.refs = refs
        self.threat_refs = threat_refs  # the threats in this document, by id
        self.standards: dict[int, dict] = {}
        self.requirements: dict[int, dict] = {}

    def ref_of(self, requirement) -> str:
        if requirement.source == Source.FRAMEWORK:
            self._framework_requirement(requirement)
        elif requirement.pk not in self.requirements:
            self.requirements[requirement.pk] = self._requirement(requirement)
        return self.refs.ref(requirement)

    def _framework_requirement(self, requirement) -> None:
        framework = requirement.framework
        standard = self.standards.get(framework.pk)
        if standard is None:
            standard = {
                "refId": self.refs.fixed(
                    content_ref(
                        "standard",
                        framework.slug,
                        framework.source_pack.slug,
                        framework.source_pack.version,
                    )
                ),
                "name": framework.name,
                "requirements": [],
            }
            if framework.version:
                standard["version"] = framework.version
            self.standards[framework.pk] = standard
        ref_id = self.refs.ref(requirement)
        if any(entry["refId"] == ref_id for entry in standard["requirements"]):
            return
        entry = {
            "refId": ref_id,
            "identifier": requirement.section_code,
            "title": requirement.name or requirement.section_code,
        }
        if requirement.description:
            entry["text"] = requirement.description
        standard["requirements"].append(entry)

    def _requirement(self, requirement) -> dict:
        entry = {
            "refId": self.refs.ref(requirement),
            "name": requirement.name,
            "type": ["security"],
        }
        for key, value in (
            ("description", requirement.description),
            ("rationale", requirement.rationale),
            ("priority", requirement.priority),
        ):
            if value:
                entry[key] = value
        criteria = unique(
            [
                {key: text for key in ("id", "description") if (text := row.get(key))}
                | ({"status": row["status"]} if row.get("status") else {})
                for row in requirement.acceptance_criteria or []
                if isinstance(row, dict) and row.get("description")
            ]
        )
        if criteria:
            entry["acceptanceCriteria"] = criteria
        properties = []
        addressed = [
            self.threat_refs[threat.pk]
            for threat in requirement.threats.all()
            if threat.pk in self.threat_refs
        ]
        if addressed:
            properties.append(
                make_property(
                    "precogly:addresses", PropertyOwner.REQUIREMENT, addressed
                )
            )
        if requirement.source in (Source.THREAT, Source.TEST):
            properties.append(
                make_property(
                    "precogly:source", PropertyOwner.REQUIREMENT, requirement.source
                )
            )
        if properties:
            entry["properties"] = properties
        write_references(entry, requirement, PropertyOwner.REQUIREMENT)
        return entry

    def write_to(self, definitions: dict) -> None:
        if self.standards:
            definitions["standards"] = list(self.standards.values())
        if self.requirements:
            definitions["requirements"] = list(self.requirements.values())


def embedded_controls(control_ids):
    return (
        Control.objects.filter(pk__in=control_ids)
        .select_related(
            "countermeasure_library__source_pack", "owner", "portfolio_item"
        )
        .prefetch_related("external_references")
        .order_by("number")
    )


def requirements_queryset(requirement_ids):
    return (
        StandardRequirement.objects.filter(pk__in=requirement_ids)
        .filter(closed_at__isnull=True)
        .select_related("framework__source_pack")
        .prefetch_related("threats", "external_references")
        .order_by("framework_id", "number", "id")
    )


def satisfied_by(control_ids, item) -> dict[int, list[int]]:
    """The requirements each control satisfies on this item, by control id."""
    control_ids = set(control_ids)
    found: dict[int, list[int]] = {}
    for link in requirement_controls([item.pk]):
        if link.control_id in control_ids:
            found.setdefault(link.control_id, []).append(link.requirement_id)
    return found


def _effectiveness(control) -> dict | None:
    """The imported object, with its rating, until someone changes the figure."""
    kept = kept_values(control).get("effectiveness")
    if isinstance(kept, dict) and kept.get("percentage") == control.effectiveness:
        return copy.deepcopy(kept)
    if control.effectiveness is None:
        return None
    return {"percentage": control.effectiveness}


def control_entry(
    control, refs: RefRegistry, parties, *, applies_to, components, satisfies
) -> dict:
    entry = {"refId": refs.ref(control), "name": control.name}
    if control.description:
        entry["description"] = control.description
    if control.category:
        entry["category"] = control.category
    entry["status"] = control.status
    implemented_by = [
        *components,
        *(
            parties.name_ref(name, "provider")
            for name in control.implemented_by_parties
        ),
    ]
    for key, linked in (
        ("appliesTo", applies_to),
        ("implementedBy", implemented_by),
        ("satisfies", satisfies),
    ):
        if linked:
            entry[key] = unique(linked)
    effectiveness = _effectiveness(control)
    if effectiveness is not None:
        entry["effectiveness"] = effectiveness
    owner = parties.owner_of(control)
    if owner is not None:
        entry["owner"] = owner
    entry["properties"] = [
        make_property(
            "precogly:owning-item", PropertyOwner.CONTROL, control.portfolio_item.ref_id
        )
    ]
    if control.countermeasure_library_id:
        entry["properties"].append(
            make_property(
                "precogly:library-countermeasure",
                PropertyOwner.CONTROL,
                library_entry(control.countermeasure_library),
            )
        )
    write_references(entry, control, PropertyOwner.CONTROL)
    return entry


def write_controls(document: dict, threat_model, refs, parties, *, item_ref) -> None:
    """The controls the model's threats link to, and the requirements that they
    satisfy or that address a threat of the model."""
    threat_refs, applies_to, components = {}, {}, {}
    threats = threat_model.threats.prefetch_related(
        "targets__component",
        "targets__flow",
        "targets__zone",
        "targets__boundary",
        "control_links__targets__component",
        "control_links__targets__flow",
        "control_links__targets__zone",
        "control_links__targets__boundary",
        "control_links__implemented_by",
    ).order_by("number")
    for threat in threats:
        threat_refs[threat.pk] = refs.ref(threat)
        for link in threat.control_links.all():
            places = applies_to.setdefault(link.control_id, [])
            rows = link.targets.all() or threat.targets.all()
            places.extend(refs.ref(row.target) for row in rows if row.target)
            if threat.whole_system:
                places.append(item_ref)
            components.setdefault(link.control_id, []).extend(
                refs.ref(component) for component in link.implemented_by.all()
            )

    item = threat_model.portfolio_item
    satisfied = satisfied_by(applies_to, item)
    requirement_ids = {pk for ids in satisfied.values() for pk in ids} | set(
        StandardRequirement.objects.filter(threats__in=threat_refs).values_list(
            "pk", flat=True
        )
    )
    index = RequirementIndex(refs, threat_refs)
    requirement_refs = {
        requirement.pk: index.ref_of(requirement)
        for requirement in requirements_queryset(requirement_ids)
    }
    controls = [
        control_entry(
            control,
            refs,
            parties,
            applies_to=applies_to[control.pk],
            components=components[control.pk],
            satisfies=[
                requirement_refs[pk]
                for pk in satisfied.get(control.pk, [])
                if pk in requirement_refs
            ],
        )
        for control in embedded_controls(applies_to)
    ]
    if controls:
        document["controls"] = controls
    index.write_to(document["definitions"])
    if index.requirements:
        listed = [entry["refId"] for entry in index.requirements.values()]
        for blueprint in document["blueprints"]:
            blueprint["requirements"] = list(listed)
