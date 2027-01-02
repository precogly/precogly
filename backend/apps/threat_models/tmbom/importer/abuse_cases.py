"""Use case links and abuse cases into rows.

Runs after threats and controls, since an abuse case links to threats, personas
and controls.

- ``useCase.businessObjectives``, each blueprint's ``useCases[]`` and each
  asset's ``useCases`` become use case links. A blueprint entry for a use case
  that is not in the document is kept on the blueprint and written back.
- ``threats.abuseCases[]`` become ``AbuseCase`` rows, linked to the threats they
  realize. When one threat of the file became several, the ones that share a
  target with the abuse case are linked, or all of them when none does.
- Refs that resolve to nothing we store are kept on the row and written back
  while they resolve. A ref that points nowhere in the document gives a warning.
"""

from apps.threat_models.flow_data import normalize_flow_data
from apps.threat_models.models import AbuseCase, Blueprint
from apps.threat_models.use_cases import set_abuse_case_links, set_use_case_links

from ..passthrough import collect_refs
from ..properties import PropertyOwner, json_items, read_properties
from ..validation import is_valid_property
from .state import dicts_in, keep, label_of, refs_in, text_of

COMPONENT_KINDS = ("asset", "datastore")


class AbuseCaseImporter:
    def __init__(self, threat_model, state):
        self.threat_model = threat_model
        self.state = state
        self.document_refs = collect_refs(state.document)
        # use case row id -> (row, components, flows)
        self.use_case_targets: dict[int, tuple] = {}

    def _warn_nowhere(self, label: str, field: str, refs) -> None:
        nowhere = [
            ref
            for ref in refs
            if ref and not ref.startswith("urn:cdx:") and ref not in self.document_refs
        ]
        if nowhere:
            self.state.warn(
                f"{label}: {field} {', '.join(nowhere)} point(s) at nothing in the "
                "document; left out of exports."
            )

    def _places(self, refs) -> tuple[list, list, list]:
        """``(components, flows, refs that are neither)``."""
        components, flows, others = [], [], []
        for ref in refs:
            component = self.state.resolve(ref, *COMPONENT_KINDS)
            flow = self.state.resolve(ref, "flow")
            if component is not None:
                components.append(component)
            elif flow is not None:
                flows.append(flow)
            else:
                others.append(ref)
        return components, flows, others

    # -- use cases -------------------------------------------------------

    def _add_use_case_targets(self, use_case, refs) -> list[str]:
        components, flows, others = self._places(refs)
        _, all_components, all_flows = self.use_case_targets.setdefault(
            use_case.pk, (use_case, [], [])
        )
        all_components.extend(components)
        all_flows.extend(flows)
        return others

    def _blueprint_use_cases(self, blueprint_data: dict) -> None:
        kept_entries = []
        for entry in dicts_in(blueprint_data.get("useCases")):
            use_case = self.state.resolve(entry.get("ref"), "usecase")
            if use_case is None:
                kept_entries.append(entry)
                continue
            kept = {}
            for key in ("assets", "flows"):
                others = self._add_use_case_targets(use_case, refs_in(entry.get(key)))
                if others:
                    kept[key] = others
                    self._warn_nowhere(
                        f"Use case '{use_case.name}'", "linked elements", others
                    )
            if entry.get("requirements"):
                kept["requirements"] = entry["requirements"]
            if kept:
                kept_entries.append({"ref": entry["ref"], **kept})
        blueprint = self.state.resolve(blueprint_data.get("refId"), "blueprint")
        if (
            kept_entries
            and blueprint is not None
            and is_valid_property("blueprint", "blueprint", "useCases", kept_entries)
        ):
            # Read again: earlier steps saved the row from other copies.
            blueprint = Blueprint.objects.get(pk=blueprint.pk)
            cyclonedx = (blueprint.format_metadata or {}).get("cyclonedx") or {}
            keep(
                blueprint,
                "passthrough",
                {**(cyclonedx.get("passthrough") or {}), "useCases": kept_entries},
            )
            blueprint.save(update_fields=["format_metadata"])

    def _asset_use_cases(self, blueprint_data: dict) -> None:
        for asset in dicts_in(blueprint_data.get("assets")):
            for ref in refs_in(asset.get("useCases")):
                use_case = self.state.resolve(ref, "usecase")
                if use_case is None:
                    self._warn_nowhere(f"Asset '{label_of(asset)}'", "use case", [ref])
                else:
                    self._add_use_case_targets(use_case, [asset.get("refId")])

    def _use_case_objectives(self) -> None:
        for data in dicts_in(self.state.definitions.get("useCases")):
            use_case = self.state.resolve(data.get("refId"), "usecase")
            if use_case is None:
                continue
            objectives, extra = [], []
            for ref in refs_in(data.get("businessObjectives")):
                objective = self.state.resolve(ref, "objective")
                if objective is None:
                    extra.append(ref)
                elif objective not in objectives:
                    objectives.append(objective)
            set_use_case_links(use_case, business_objectives=objectives)
            if extra:
                self._warn_nowhere(
                    f"Use case '{use_case.name}'", "business objectives", extra
                )
                keep(use_case, "extra_business_objectives", extra)
                use_case.save(update_fields=["format_metadata"])

    # -- abuse cases -----------------------------------------------------

    def _threats(self, data: dict, places: set) -> tuple[list, list[str]]:
        """``(threat rows, refs of threats that are not in the file)``."""
        refs = refs_in(data.get("realizes"))
        refs += [
            threat_data.get("refId")
            for threat_data in dicts_in(self.state.threats_section.get("threats"))
            if data.get("refId") in refs_in(threat_data.get("abuseCases"))
        ]
        found, others = [], []
        for ref in dict.fromkeys(refs):
            rows = self.state.threats_by_ref.get(ref, [])
            if not rows:
                others.append(ref)
            sharing = [
                row
                for row in rows
                if places & {target.target for target in row.targets.all()}
            ]
            found.extend(sharing or rows)
        return found, others

    def _import(self, data: dict, position: int) -> None:
        state = self.state
        name = label_of(data, f"Abuse case {position + 1}")
        label = f"Abuse case '{name}'"
        flow_data, problems = normalize_flow_data(
            {
                "preconditions": data.get("preconditions"),
                "main_flow": data.get("mainFlow"),
                "detection_opportunities": data.get("detectionOpportunities"),
            },
            "abuse_case",
        )
        for problem in problems:
            state.warn(f"{label}: {problem} Left out.")
        abuser_ref = text_of(data.get("abuser"))
        components, flows, extra_targets = self._places(refs_in(data.get("targets")))
        threats, extra_realizes = self._threats(data, {*components, *flows})
        mitigations = [
            control.ref_id if (control := state.resolve(ref, "control")) else ref
            for ref in refs_in(data.get("mitigations"))
        ]
        abuse_case = AbuseCase(
            threat_model=self.threat_model,
            ref_id=state.ref_for(data),
            name=name,
            description=text_of(data.get("description")),
            abuser=state.personas.get(abuser_ref),
            flow_data=flow_data,
            display_order=position,
        )
        if abuse_case.abuser is None:
            keep(abuse_case, "abuser_ref", abuser_ref)
            self._warn_nowhere(label, "abuser", [abuser_ref] if abuser_ref else [])
        for key, field, extra in (
            ("extra_targets", "targets", extra_targets),
            ("extra_realizes", "realizes", extra_realizes),
            ("mitigations", "mitigations", mitigations),
        ):
            keep(abuse_case, key, extra)
            if key != "mitigations":
                self._warn_nowhere(label, field, extra)
        abuse_case.save()
        set_abuse_case_links(
            abuse_case, components=components, flows=flows, threats=threats
        )
        state.register(data.get("refId"), "abusecase", abuse_case)
        state.count("abuse_cases")

    def _abuse_cases_of_use_cases(self) -> None:
        links: dict[int, tuple] = {}
        for data in dicts_in(self.state.definitions.get("useCases")):
            use_case = self.state.resolve(data.get("refId"), "usecase")
            if use_case is None:
                continue
            properties = read_properties(data.get("properties"), PropertyOwner.USE_CASE)
            for ref in json_items(properties, "precogly:abuse-cases"):
                abuse_case = self.state.resolve(ref, "abusecase")
                if abuse_case is None:
                    self.state.warn(
                        f"Use case '{use_case.name}': abuse case '{ref}' was not found."
                    )
                    continue
                links.setdefault(abuse_case.pk, (abuse_case, []))[1].append(use_case)
        for abuse_case, use_cases in links.values():
            set_abuse_case_links(abuse_case, use_cases=use_cases)

    def run(self) -> None:
        self._use_case_objectives()
        for blueprint_data in dicts_in(self.state.document.get("blueprints")):
            self._blueprint_use_cases(blueprint_data)
            self._asset_use_cases(blueprint_data)
        for use_case, components, flows in self.use_case_targets.values():
            set_use_case_links(use_case, components=components, flows=flows)
        for position, data in enumerate(
            dicts_in(self.state.threats_section.get("abuseCases"))
        ):
            self._import(data, position)
        self._abuse_cases_of_use_cases()


def import_abuse_cases(threat_model, state) -> None:
    AbuseCaseImporter(threat_model, state).run()
