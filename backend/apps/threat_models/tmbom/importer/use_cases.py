"""Use cases: ``definitions.useCases[]`` into ``UseCase`` rows."""

from apps.threat_models.flow_data import normalize_flow_data
from apps.threat_models.models import UseCase

from ..passthrough import keep_unknown
from .state import dicts_in, label_of, text_of

KEYS = (
    ("preconditions", "preconditions"),
    ("postconditions", "postconditions"),
    ("successCriteria", "success_criteria"),
    ("mainFlow", "main_flow"),
    ("alternativeFlows", "alternative_flows"),
    ("exceptions", "exceptions"),
    ("notes", "notes"),
)


def import_use_cases(threat_model, context) -> None:
    for position, data in enumerate(dicts_in(context.definitions.get("useCases"))):
        name = label_of(data, "Use case")
        # Invalid entries are dropped with a warning, so the stored row is
        # always valid and the use case can be edited and saved.
        flow_data, problems = normalize_flow_data(
            {ours: data[theirs] for theirs, ours in KEYS if data.get(theirs)},
            "use_case",
        )
        for problem in problems:
            context.warn(f"Use case '{name}': {problem} Left out.")
        use_case = UseCase(
            threat_model=threat_model,
            ref_id=context.ref_for(data),
            name=name,
            description=text_of(data.get("description")),
            flow_data=flow_data,
            display_order=position,
        )
        keep_unknown(use_case, data, "usecase", context.warnings)
        use_case.save()
        context.register(data.get("refId"), "usecase", use_case)
        context.count("use_cases")
