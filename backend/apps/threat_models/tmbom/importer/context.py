"""Assumptions, business objectives, methodologies and the lifecycle on import."""

from datetime import datetime

from apps.organizations.trees import ids_above
from apps.systems.models import BusinessObjective, PortfolioItem
from apps.threat_models.models import (
    METHODOLOGIES,
    Assumption,
    AssumptionComponent,
)

from ..import_hints import DATE_TIME_HINT
from ..passthrough import keep_unknown
from ..spec_values import type_name
from .state import as_dict, choice, dicts_in, keep, refs_in, text_of

ASSUMPTION_TOPICS = (
    "availability",
    "business",
    "compliance",
    "operational",
    "performance",
    "security",
    "technical",
)
VALIDITIES = ("invalid", "unknown", "unverified", "verified")


def _datetime(raw, context, label: str):
    if not isinstance(raw, str) or not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        context.warn(f"{label}: date '{raw}' ignored. {DATE_TIME_HINT}")
        return None


def import_assumptions(data: dict, blueprint, context) -> None:
    for index, assumption_data in enumerate(dicts_in(data.get("assumptions"))):
        description = text_of(assumption_data.get("description"))
        if not description:
            context.warn(
                f"Assumption {index + 1} of '{blueprint.name}' has no description; "
                "skipped."
            )
            continue
        label = f"Assumption '{description[:60]}'"
        topic = text_of(type_name(assumption_data.get("topic")))
        assumption = Assumption(
            blueprint=blueprint,
            ref_id=context.ref_for(assumption_data),
            description=description,
            topic=topic if topic in ASSUMPTION_TOPICS else "",
            validity=choice(assumption_data.get("validity"), VALIDITIES, "unknown"),
            impact=text_of(assumption_data.get("impact")),
            validation_method=text_of(assumption_data.get("validationMethod")),
            validation_date=_datetime(
                assumption_data.get("validationDate"), context, label
            ),
            display_order=index,
            **context.owner_fields(assumption_data.get("owner"), label),
        )
        if topic and not assumption.topic:
            context.warn(f"{label}: topic '{topic}' is kept for export only.")
            keep(assumption, "custom_type", {"name": topic})
        keep_unknown(assumption, assumption_data, "assumption", context.warnings)
        assumption.save()
        for position, ref in enumerate(refs_in(assumption_data.get("relatedAssets"))):
            component = context.resolve(ref, "asset", "datastore")
            if component is None or component.blueprint_id != blueprint.id:
                context.warn(
                    f"{label}: related asset '{ref}' is not a component of this "
                    "blueprint; skipped."
                )
                continue
            AssumptionComponent.objects.get_or_create(
                assumption=assumption,
                component=component,
                defaults={"display_order": position},
            )
        context.register(assumption_data.get("refId"), "assumption", assumption)
        context.count("assumptions")


def import_business_objectives(context) -> None:
    """Objectives belong to the portfolio item. One that the item has already,
    or inherits, is used as it is."""
    item = context.portfolio_item
    available = list(
        BusinessObjective.objects.filter(
            portfolio_item_id__in=ids_above(PortfolioItem, item.pk)
        )
    )
    by_ref = {row.ref_id: row for row in available}
    by_name = {row.name.casefold(): row for row in available}
    for data in dicts_in(context.definitions.get("businessObjectives")):
        name = text_of(data.get("name"), 255)
        if not name:
            context.warn("A business objective without a name was skipped.")
            continue
        objective = by_ref.get(data.get("refId")) or by_name.get(name.casefold())
        if objective is None:
            objective = BusinessObjective(
                portfolio_item=item,
                ref_id=context.ref_for(data),
                name=name,
                description=text_of(data.get("description")),
                criticality=choice(
                    data.get("criticality"), BusinessObjective.Criticality.values
                ),
                display_order=len(by_name),
                **context.owner_fields(
                    data.get("owner"), f"Business objective '{name}'"
                ),
            )
            keep_unknown(objective, data, "objective", context.warnings)
            objective.save()
            by_name[name.casefold()] = objective
            context.count("business_objectives")
        context.register(data.get("refId"), "objective", objective)


def import_methodologies(threat_model, context) -> None:
    raw = context.threats_section.get("methodologies")
    names = [
        text_of(type_name(value), 100)
        for value in (raw if isinstance(raw, list) else [])
    ]
    names = list(dict.fromkeys(name for name in names if name))
    for name in names:
        if name not in METHODOLOGIES:
            context.warn(f"Methodology '{name}' is kept as a custom name.")
    if names:
        threat_model.methodologies = names


LIFECYCLE_PHASES = (
    "design",
    "pre-build",
    "build",
    "post-build",
    "operations",
    "discovery",
    "decommission",
)


def import_lifecycle(threat_model, context) -> None:
    """The lifecycle phase. A signature in the file does not count here: the new
    model starts as a draft."""
    blocks = [
        as_dict(blueprint.get("metadata"))
        for blueprint in dicts_in(context.document.get("blueprints"))
    ]
    for lifecycles in [
        *(block.get("lifecycles") for block in blocks),
        as_dict(context.document.get("metadata")).get("lifecycles"),
    ]:
        phases = [row.get("phase") for row in dicts_in(lifecycles)]
        found = next((phase for phase in phases if phase in LIFECYCLE_PHASES), None)
        if found:
            threat_model.lifecycle_phase = found
            break
    for block in blocks:
        if block.get("approver") or block.get("approvalDate"):
            name = context.party_name(context.party_of(block.get("approver")))
            date = text_of(block.get("approvalDate"), 10)
            who = " ".join(
                part
                for part in (f"by {name}" if name else "", f"on {date}" if date else "")
                if part
            )
            context.warn(
                f"The file was signed{' ' + who if who else ''}. The imported threat "
                "model starts as a draft."
            )
            break
