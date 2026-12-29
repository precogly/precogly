"""Controls, requirements, evidence, plans and approvals.

Reading a control needs Read on Threat Models or on Verifications, because a
threat model shows the controls of its threats. Its proof (evidence and
Activity) needs Read on Verifications for the item that owns it. Every rule
about what may change is in the services.
"""

from django.db import transaction
from django.db.models import Prefetch, Q
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.compliance.models import ItemFramework, StandardRequirement
from apps.core.actors import actor_of
from apps.core.permissions import require_any_level
from apps.core.scope import portfolio_item_id_of
from apps.organizations.access import level_on, levels_by_item, require_level
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.serializers import PersonSerializer
from apps.organizations.trees import ids_below, path_to
from apps.references.services import add_references
from apps.systems.models import PortfolioItem
from apps.threats.models import InstanceThreat, ThreatControlLink, TriageStatus

from . import decisions, evidence, requirements, services
from .activity import Kind, add_activity
from .models import (
    ActivityEntry,
    ChangeRequest,
    Control,
    ControlRequirement,
    DecisionState,
    EvidenceRecord,
    InheritanceOptOut,
    RequirementControlRemoval,
    VerificationPlan,
)
from .serializers import (
    ActivitySerializer,
    ChangeDecisionSerializer,
    ChangeRequestSerializer,
    ControlCreateSerializer,
    ControlSerializer,
    EvidenceSerializer,
    OptOutSerializer,
    PlanSerializer,
    PlanTestSerializer,
    ReasonSerializer,
    RequirementCreateSerializer,
    RequirementLinkSerializer,
    RequirementSerializer,
    ReviewSerializer,
    StatusChangeSerializer,
    attach_states,
)
from .status import (
    ancestor_ids_of,
    controls_available_to,
    items_that_count,
    requirement_controls,
    requirement_states,
)

READ, WRITE, APPROVE = AccessLevel.READ, AccessLevel.WRITE, AccessLevel.APPROVE
VERIFICATIONS = (Area.VERIFICATIONS,)
# "What are we going to do about it?" must not block a threat modeling session.
CONTROL_AREAS = (Area.THREAT_MODELS, Area.VERIFICATIONS)

ITEM_PARAMETER = OpenApiParameter("portfolio_item", int, description="Only this item")
CHILDREN_PARAMETER = OpenApiParameter(
    "include_children", bool, description="Also the items below it"
)


def is_true(value) -> bool:
    return str(value).lower() in ("true", "1")


class ItemRowsMixin:
    """What every view here needs to know about the person and the item."""

    permission_classes = [IsAuthenticated]

    @property
    def actor(self):
        return actor_of(self.request)

    @property
    def levels(self):
        if not hasattr(self, "_levels"):
            self._levels = levels_by_item(self.request.user)
        return self._levels

    def items_with(self, areas, minimum=READ) -> set[int]:
        return {
            item_id
            for item_id, levels in self.levels.items()
            if any(levels.on(area) >= minimum for area in areas)
        }

    def need(self, item_id, areas=VERIFICATIONS, minimum=WRITE) -> None:
        require_any_level(self.request.user, areas, item_id, minimum)

    def asked_item(self, areas=VERIFICATIONS) -> PortfolioItem | None:
        """The item in ``?portfolio_item=``, checked for Read."""
        asked = self.request.query_params.get("portfolio_item")
        if not asked:
            return None
        item = PortfolioItem.objects.filter(
            pk=asked if asked.isdecimal() else 0
        ).first()
        self.need(item.pk if item else None, areas, READ)
        return item

    def item_ids(self, item, areas=VERIFICATIONS) -> set[int]:
        """The item, or also those below it that the person can read."""
        if not is_true(self.request.query_params.get("include_children")):
            return {item.pk}
        return ids_below(PortfolioItem, item.pk) & self.items_with(areas)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request is not None:
            context["readable_items"] = self.items_with((Area.THREAT_MODELS,))
            context["writable_items"] = self.items_with(CONTROL_AREAS, WRITE)
            context["proof_items"] = self.items_with(VERIFICATIONS)
        return context


def change_response(change_request, row) -> Response:
    """200 when it happened; 202 with the request when it waits for approval."""
    if change_request is None:
        return Response(row)
    return Response(
        {"waiting_for_approval": ChangeRequestSerializer(change_request).data, **row},
        status=status.HTTP_202_ACCEPTED,
    )


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter(
            "verification",
            str,
            description="verified, failing, not-checked, not-applicable or awaiting-review",
        ),
        OpenApiParameter("owner", str, description="me, a person's id, or a name"),
        OpenApiParameter("number", int, description="9 for C9"),
        OpenApiParameter("search", str),
    ]
)
class ControlViewSet(ItemRowsMixin, viewsets.ModelViewSet):
    """Controls. With ``portfolio_item``: the item's own and inherited ones."""

    queryset = Control.objects.none()
    serializer_class = ControlSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_class(self):
        return ControlCreateSerializer if self.action == "create" else ControlSerializer

    def get_queryset(self):
        seen = ancestor_ids_of(self.items_with(CONTROL_AREAS))
        controls = (
            Control.objects.filter(portfolio_item_id__in=seen)
            .select_related(
                "portfolio_item", "owner", "countermeasure_library__source_pack"
            )
            .prefetch_related(
                "requirement_links__requirement__framework",
                "evidence_targets__record",
                "change_requests",
                "external_references",
                Prefetch(
                    "threat_links",
                    ThreatControlLink.objects.select_related("threat__threat_model"),
                ),
            )
            .order_by("number")
        )
        if self.action != "list":
            return controls
        params = self.request.query_params
        item = self.asked_item(CONTROL_AREAS)
        if item is not None:
            inherited = ancestor_ids_of([item.pk])
            controls = controls.filter(
                portfolio_item_id__in=inherited | self.item_ids(item, CONTROL_AREAS)
            )
            if is_true(params.get("available")):
                controls = controls.filter(pk__in=controls_available_to(item.pk))
        if params.get("search"):
            text = params["search"]
            found = Q(name__icontains=text) | Q(description__icontains=text)
            if text[:1].upper() == "C" and text[1:].isdecimal():
                found |= Q(number=int(text[1:]))
            controls = controls.filter(found)
        if params.get("number", "").isdecimal():
            controls = controls.filter(number=params["number"])
        if params.get("owner"):
            controls = controls.filter(owner_condition(params["owner"], self.request))
        return controls

    def list(self, request, *args, **kwargs):
        controls = list(self.get_queryset())
        asked = request.query_params.get("portfolio_item")
        attach_states(controls, int(asked) if asked else None)
        wanted = request.query_params.get("verification")
        if wanted == "awaiting-review":
            controls = [
                control
                for control in controls
                if any(
                    target.record.state == EvidenceRecord.State.AWAITING_REVIEW
                    for target in control.evidence_targets.all()
                )
            ]
        elif wanted:
            controls = [
                control for control in controls if control.shown_verification == wanted
            ]
        page = self.paginate_queryset(controls)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        item = values.pop("portfolio_item")
        self.need(item.pk, CONTROL_AREAS)
        library = values.pop("countermeasure_library", None)
        satisfies = values.pop("requirements", [])
        if satisfies:
            self.need(item.pk)
        separate, reopen = values.pop("separate"), values.pop("reopen")
        if library is None:
            choice = services.ControlChoice(
                services.create_control(item, self.actor, **values), True
            )
        else:
            choice = services.control_from_countermeasure(
                item, library, self.actor, separate=separate, reopen=reopen, **values
            )
        for requirement in satisfies:
            requirements.link_requirement(requirement, choice.control, item, self.actor)
        add_references(
            "control", choice.control, serializer.given_references, self.actor
        )
        return Response(
            {"created": choice.created, **self._shown(choice.control)},
            status=status.HTTP_201_CREATED if choice.created else status.HTTP_200_OK,
        )

    def retrieve(self, request, *args, **kwargs):
        """With ``portfolio_item``, the control as that item sees it."""
        control = self.get_object()
        item = self.asked_item(CONTROL_AREAS)
        attach_states([control], item.pk if item else None)
        return Response(self.get_serializer(control).data)

    def _shown(self, control) -> dict:
        return ControlSerializer(
            self.get_queryset().get(pk=control.pk),
            context=self.get_serializer_context(),
        ).data

    def partial_update(self, request, *args, **kwargs):
        control = self.get_object()
        self.need(control.portfolio_item_id, CONTROL_AREAS)
        serializer = self.get_serializer(control, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        services.update_control(control, serializer.validated_data, self.actor)
        return Response(self._shown(control))

    def perform_destroy(self, control):
        self.need(control.portfolio_item_id)
        services.delete_control(control, self.actor)

    @extend_schema(request=StatusChangeSerializer, responses=ControlSerializer)
    @action(detail=True, methods=["post"])
    def change_status(self, request, pk=None):
        """Set the implementation status. 202 when it waits for approval."""
        control = self.get_object()
        self.need(control.portfolio_item_id, CONTROL_AREAS)
        serializer = StatusChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        waiting = services.change_status(
            control,
            serializer.validated_data["status"],
            self.actor,
            reason=serializer.validated_data["reason"],
        )
        return change_response(waiting, self._shown(control))


def owner_condition(owner, request) -> Q:
    if owner == "me":
        return Q(owner=request.user)
    if owner.isdecimal():
        return Q(owner_id=owner)
    return Q(owner_name__iexact=owner)


# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------


def requirement_rows(item, item_ids, context) -> list[dict]:
    """The requirements of an item with their status there. With several items,
    each row also has its status on every one of them."""
    found = requirement_states(item_ids)
    by_requirement: dict[int, dict[int, object]] = {}
    for state in found:
        by_requirement.setdefault(state.requirement_id, {})[state.item_id] = state
    links: dict[int, list] = {}
    for link in requirement_controls(item_ids):
        links.setdefault(link.requirement_id, []).append(link)
    controls = {
        control.pk: control
        for control in attach_states(
            Control.objects.filter(
                pk__in={link.control_id for group in links.values() for link in group}
            ).select_related("portfolio_item")
        )
    }
    opt_outs = _opt_outs_around(item_ids)
    names = dict(PortfolioItem.objects.values_list("pk", "name"))
    framework_items = _items_of_frameworks(item)
    rows = []
    for requirement in (
        StandardRequirement.objects.filter(pk__in=by_requirement)
        .select_related("framework", "owner")
        .prefetch_related(
            "threats__threat_model",
            "external_references",
            Prefetch(
                "removed_controls",
                RequirementControlRemoval.objects.select_related(
                    "control", "removed_by"
                ),
            ),
        )
        .order_by("number", "framework__name", "id")
    ):
        states = by_requirement[requirement.pk]
        row = dict(RequirementSerializer(requirement, context=context).data)
        row["statuses"] = [
            {
                "portfolio_item": item_id,
                "item_name": names[item_id],
                "status": state.status,
                "opted_out": state.opted_out,
            }
            for item_id, state in sorted(states.items())
        ]
        row["status"] = states[item.pk].status if item.pk in states else None
        row["controls"] = [
            {
                "link": link.link_id,
                "portfolio_item": link.item_id,
                "id": link.control_id,
                "display_number": controls[link.control_id].display_number,
                "name": controls[link.control_id].name,
                "verification": controls[link.control_id].shown_verification,
                "owned_by_item": controls[link.control_id].portfolio_item_id,
                "linked_on_item": link.linked_on_id,
                "from_threat": link.from_threat,
                "counts": link.counts,
            }
            for link in links.get(requirement.pk, [])
        ]
        row["framework_from_item"] = framework_items.get(requirement.framework_id)
        row["removed_controls"] = [
            {
                "id": removal.control_id,
                "display_number": removal.control.display_number,
                "name": removal.control.name,
                "removed_by": PersonSerializer(removal.removed_by).data
                if removal.removed_by
                else None,
            }
            for removal in requirement.removed_controls.all()
        ]
        row["opt_outs"] = opt_outs.get(requirement.pk, [])
        rows.append(row)
    return rows


def _items_of_frameworks(item) -> dict[int, dict]:
    """The nearest item, from this one up, that each framework is set on."""
    path = [node.pk for node in path_to(item)]
    found = ItemFramework.objects.filter(portfolio_item_id__in=path).select_related(
        "portfolio_item"
    )
    return {
        row.framework_id: {"id": row.portfolio_item_id, "name": row.portfolio_item.name}
        for row in sorted(found, key=lambda row: path.index(row.portfolio_item_id))
    }


def _opt_outs_around(item_ids) -> dict[int, list[dict]]:
    """Opt-outs in effect or waiting, on the items or above them."""
    found: dict[int, list[dict]] = {}
    for opt_out in InheritanceOptOut.objects.filter(
        portfolio_item_id__in=ancestor_ids_of(item_ids),
        requirement__isnull=False,
        ended_at__isnull=True,
        state__in=[DecisionState.PROPOSED, DecisionState.APPROVED],
    ).select_related("portfolio_item", "submitted_by", "decided_by", "requirement"):
        found.setdefault(opt_out.requirement_id, []).append(
            OptOutSerializer(opt_out).data
        )
    return found


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter(
            "source", str, description="framework, written, threat or test"
        ),
        OpenApiParameter("framework", int),
        OpenApiParameter("gaps_only", bool, description="Without the Met ones"),
        OpenApiParameter("show_closed", bool),
    ]
)
class RequirementViewSet(ItemRowsMixin, viewsets.ModelViewSet):
    """Requirements of a portfolio item, with their status on it.

    ``portfolio_item`` is needed to list: a framework's requirement has a
    status per item.
    """

    queryset = StandardRequirement.objects.none()
    serializer_class = RequirementSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_class(self):
        if self.action == "create":
            return RequirementCreateSerializer
        return RequirementSerializer

    def get_queryset(self):
        """Item requirements the person can read, and every framework's."""
        return StandardRequirement.objects.filter(
            Q(portfolio_item__isnull=True)
            | Q(portfolio_item_id__in=self._readable_owner_ids())
        ).select_related("framework", "owner", "portfolio_item")

    def _readable_owner_ids(self) -> set[int]:
        # A written requirement of an item above applies here, so it is readable.
        return ancestor_ids_of(self.items_with(VERIFICATIONS))

    def list(self, request, *args, **kwargs):
        item = self.asked_item()
        if item is None:
            raise ValidationError({"portfolio_item": "Say which portfolio item."})
        params = request.query_params
        if is_true(params.get("include_children")):
            item_ids = set(items_that_count(item.pk)) & self.items_with(VERIFICATIONS)
        else:
            item_ids = {item.pk}
        rows = requirement_rows(item, item_ids, self.get_serializer_context())
        if params.get("source"):
            rows = [row for row in rows if row["source"] == params["source"]]
        if params.get("framework", "").isdecimal():
            rows = [row for row in rows if row["framework"] == int(params["framework"])]
        if not is_true(params.get("show_closed")):
            rows = [row for row in rows if not row["closed_at"]]
        if is_true(params.get("gaps_only")):
            rows = [
                row
                for row in rows
                if any(
                    entry["status"] not in ("met", "not-applicable")
                    for entry in row["statuses"]
                )
            ]
        return Response(rows)

    def retrieve(self, request, *args, **kwargs):
        requirement = self.get_object()
        item = self.asked_item() or requirement.portfolio_item
        if item is None:
            raise ValidationError({"portfolio_item": "Say which portfolio item."})
        self.need(item.pk, minimum=READ)
        return Response(self._shown(requirement, item))

    def _shown(self, requirement, item) -> dict:
        rows = requirement_rows(item, [item.pk], self.get_serializer_context())
        for row in rows:
            if row["id"] == requirement.pk:
                return row
        self.need(None)  # It doesn't apply to that item: the same as missing.
        return {}

    def _own(self, requirement):
        """The item of a requirement that is not a framework's, checked for Write."""
        if requirement.portfolio_item_id is None:
            raise ValidationError("A framework's requirement can't be changed.")
        self.need(requirement.portfolio_item_id)
        return requirement.portfolio_item

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        item = values.pop("portfolio_item")
        self.need(item.pk)
        test = values.pop("from_test", None)
        if test is not None:
            requirement = requirements.create_from_test(test, self.actor, **values)
        else:
            requirement = requirements.write_requirement(item, self.actor, **values)
        add_references(
            "requirement", requirement, serializer.given_references, self.actor
        )
        return Response(self._shown(requirement, item), status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        requirement = self.get_object()
        item = self._own(requirement)
        serializer = self.get_serializer(requirement, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        requirements.edit_requirement(
            requirement, dict(serializer.validated_data), self.actor
        )
        return Response(self._shown(requirement, item))

    def perform_destroy(self, requirement):
        self._own(requirement)
        requirements.delete_requirement(requirement, self.actor)

    @extend_schema(request=ReasonSerializer, responses=RequirementSerializer)
    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        """Close it. 202 when it is Failing and waits for approval."""
        requirement = self.get_object()
        item = self._own(requirement)
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        waiting = requirements.close_requirement(
            requirement, serializer.validated_data["reason"], self.actor
        )
        return change_response(waiting, self._shown(requirement, item))

    @extend_schema(request=None, responses=RequirementSerializer)
    @action(detail=True, methods=["post"])
    def reopen(self, request, pk=None):
        requirement = self.get_object()
        item = self._own(requirement)
        requirements.reopen_requirement(requirement, self.actor)
        return Response(self._shown(requirement, item))

    @extend_schema(request=RequirementLinkSerializer, responses=RequirementSerializer)
    @action(detail=True, methods=["post"])
    def link_control(self, request, pk=None):
        """Say that a control satisfies this requirement, from an item down."""
        requirement, control, item, _ = self._link_input(request)
        requirements.link_requirement(requirement, control, item, self.actor)
        return Response(self._shown(requirement, item))

    @extend_schema(request=RequirementLinkSerializer, responses=RequirementSerializer)
    @action(detail=True, methods=["post"])
    def unlink_control(self, request, pk=None):
        """Undo a link. 202 when the control is Failing and it waits for approval."""
        requirement, control, item, reason = self._link_input(request)
        same = [
            link.link_id
            for link in requirement_controls([item.pk])
            if link.requirement_id == requirement.pk
            and link.control_id == control.pk
            and link.linked_on_id == item.pk
        ]
        link = ControlRequirement.objects.filter(pk__in=same).first()
        if link is None:
            raise ValidationError(
                f"{control.display_number} was not linked to this on {item}."
            )
        waiting = requirements.unlink_requirement(link, self.actor, reason=reason)
        return change_response(waiting, self._shown(requirement, item))

    def _link_input(self, request):
        requirement = self.get_object()
        serializer = RequirementLinkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        self.need(values["portfolio_item"].pk)
        return (
            requirement,
            values["control"],
            values["portfolio_item"],
            values["reason"],
        )

    @extend_schema(parameters=[ITEM_PARAMETER], responses=dict)
    @action(detail=False, methods=["get"])
    def threats_without(self, request):
        """The item's threats that have no requirement, and why."""
        item = self.asked_item()
        if item is None:
            raise ValidationError({"portfolio_item": "Say which portfolio item."})
        self.need(item.pk, (Area.THREAT_MODELS,), READ)
        threats = InstanceThreat.objects.filter(
            threat_model__portfolio_item=item,
            threat_model__retired_at__isnull=True,
        ).select_related("threat_model")
        set_aside = threats.filter(
            triage_status__in=["accept", "delegate", "eliminate"]
        )
        return Response(
            {
                "set_aside": [
                    {
                        "id": threat.pk,
                        "display_number": threat.display_number,
                        "name": threat.name,
                        "triage_status": threat.triage_status,
                        "threat_model": threat.threat_model_id,
                    }
                    for threat in set_aside
                ],
                "not_triaged": threats.filter(triage_status=TriageStatus.OPEN).count(),
            }
        )


# ---------------------------------------------------------------------------
# Evidence and plans
# ---------------------------------------------------------------------------


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter("control", int),
        OpenApiParameter("requirement", int),
        OpenApiParameter("plan", int),
        OpenApiParameter("state", str, description="open, awaiting-review or reviewed"),
    ]
)
class EvidenceViewSet(ItemRowsMixin, viewsets.ModelViewSet):
    """Evidence, and the tests of plans. Reading it needs Read on Verifications
    for the item it belongs to."""

    queryset = EvidenceRecord.objects.none()
    serializer_class = EvidenceSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        records = (
            EvidenceRecord.objects.filter(
                portfolio_item_id__in=self.items_with(VERIFICATIONS)
            )
            .select_related("portfolio_item", "plan", "added_by", "reviewer")
            .prefetch_related(
                "targets__control",
                "targets__requirement__framework",
                "created_requirements",
            )
        )
        if self.action != "list":
            return records
        params = self.request.query_params
        item = self.asked_item()
        if item is not None:
            records = records.filter(portfolio_item_id__in=self.item_ids(item))
        for name, lookup in (
            ("control", "targets__control_id"),
            ("requirement", "targets__requirement_id"),
            ("plan", "plan_id"),
        ):
            if params.get(name, "").isdecimal():
                records = records.filter(**{lookup: params[name]})
        if params.get("state"):
            records = records.filter(state=params["state"])
        return records

    def perform_create(self, serializer):
        values = serializer.validated_data
        item = values["portfolio_item"]
        self.need(item.pk)
        serializer.instance = evidence.add_evidence(
            item,
            self.actor,
            text=values["text"],
            links=values["links"],
            controls=values.get("controls", []),
            requirements=values.get("requirements", []),
            name=values.get("name", ""),
        )

    def partial_update(self, request, *args, **kwargs):
        """Record a test's result, or correct what still waits for review."""
        record = self.get_object()
        self.need(record.portfolio_item_id)
        serializer = self.get_serializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        record = evidence.edit_evidence(
            record,
            self.actor,
            text=values.get("text", record.text),
            links=values.get("links", record.links),
        )
        return Response(self.get_serializer(self.get_queryset().get(pk=record.pk)).data)

    def perform_destroy(self, record):
        self.need(record.portfolio_item_id)
        if record.plan_id:
            require_plan_manager(self.request.user, record.plan)
            evidence.remove_test(record, self.actor)
        else:
            evidence.delete_evidence(record, self.actor)

    @extend_schema(request=ReviewSerializer, responses=EvidenceSerializer)
    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        """Record passed or failed for everything it covers. Needs Approve."""
        record = self.get_object()
        serializer = ReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        evidence.review_evidence(
            record,
            {
                result["target"]: result
                for result in serializer.validated_data["results"]
            },
            self.actor,
            override_reason=serializer.validated_data["override_reason"],
        )
        return Response(self.get_serializer(self.get_queryset().get(pk=record.pk)).data)


def may_manage_plan(user, plan) -> bool:
    """The owner while they have Write, or anyone with Approve."""
    level = level_on(user, Area.VERIFICATIONS, plan.portfolio_item_id)
    return level >= APPROVE or (level >= WRITE and plan.owner_id == user.pk)


def require_plan_manager(user, plan) -> None:
    if not may_manage_plan(user, plan):
        require_level(user, Area.VERIFICATIONS, plan.portfolio_item_id, APPROVE)


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter("show_closed", bool),
    ]
)
class PlanViewSet(ItemRowsMixin, viewsets.ModelViewSet):
    """Verification plans: a pentest, or a yearly assessment."""

    queryset = VerificationPlan.objects.none()
    serializer_class = PlanSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        plans = (
            VerificationPlan.objects.filter(
                portfolio_item_id__in=self.items_with(VERIFICATIONS)
            )
            .select_related("portfolio_item", "owner")
            .prefetch_related("tests__targets")
        )
        if self.action != "list":
            return plans
        item = self.asked_item()
        if item is not None:
            plans = plans.filter(portfolio_item_id__in=self.item_ids(item))
        if not is_true(self.request.query_params.get("show_closed")):
            plans = plans.filter(closed_at__isnull=True)
        return plans

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request is not None:
            context["may_manage_plan"] = lambda plan: may_manage_plan(
                self.request.user, plan
            )
        return context

    def perform_create(self, serializer):
        self.need(serializer.validated_data["portfolio_item"].pk)
        tests = serializer.validated_data.pop("new_tests", [])
        serializer.validated_data.setdefault("owner", self.request.user)
        with transaction.atomic():
            plan = serializer.save()
            for test in tests:
                self._add_test(plan, test)

    def _add_test(self, plan, values) -> EvidenceRecord:
        item = values["portfolio_item"]
        self.need(item.pk)
        return evidence.add_test(
            plan,
            item,
            self.actor,
            name=values["name"],
            controls=values["controls"],
            requirements=values["requirements"],
        )

    def perform_update(self, serializer):
        require_plan_manager(self.request.user, serializer.instance)
        if serializer.instance.closed_at:
            raise ValidationError("The plan is closed.")
        serializer.validated_data.pop("new_tests", None)
        serializer.save()

    def perform_destroy(self, plan):
        require_plan_manager(self.request.user, plan)
        evidence.delete_plan(plan)

    @extend_schema(request=PlanTestSerializer, responses=EvidenceSerializer)
    @action(detail=True, methods=["post"])
    def add_test(self, request, pk=None):
        plan = self.get_object()
        self.need(plan.portfolio_item_id)
        serializer = PlanTestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        test = self._add_test(plan, serializer.validated_data)
        return Response(
            EvidenceSerializer(test, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(request=None, responses=PlanSerializer)
    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        plan = self.get_object()
        require_plan_manager(request.user, plan)
        evidence.close_plan(plan, self.actor)
        return Response(self.get_serializer(self.get_queryset().get(pk=plan.pk)).data)


# ---------------------------------------------------------------------------
# Approvals and activity
# ---------------------------------------------------------------------------


class _DecisionViewSet(
    ItemRowsMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Decisions that wait for someone with Approve on Verifications."""

    pagination_class = None

    def get_queryset(self):
        rows = self.queryset.all().select_related(
            "control",
            "requirement__framework",
            "portfolio_item",
            "submitted_by",
            "decided_by",
        )
        if self.request is None:
            return rows
        rows = rows.filter(self.readable(self.items_with(VERIFICATIONS)))
        if self.action == "list":
            item = self.asked_item()
            if item is not None:
                rows = rows.filter(self.readable(self.item_ids(item)))
            if self.request.query_params.get("state"):
                rows = rows.filter(state=self.request.query_params["state"])
        return rows

    def readable(self, item_ids) -> Q:
        raise NotImplementedError

    def perform_destroy(self, row):
        decisions.withdraw(row, self.actor)

    def _decide(self, request, decide):
        serializer = ChangeDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        row = decide(
            self.get_object(),
            values["approve"],
            self.actor,
            override_reason=values["override_reason"],
            comment=values["comment"],
        )
        return Response(self.get_serializer(row).data)


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter("state", str, description="proposed, approved or rejected"),
    ]
)
class ChangeRequestViewSet(_DecisionViewSet):
    """Changes that could hide a failure, waiting for approval. Deleting one
    takes it back."""

    queryset = ChangeRequest.objects.all()
    serializer_class = ChangeRequestSerializer

    def readable(self, item_ids) -> Q:
        own = Q(portfolio_item__isnull=True)
        return (
            Q(portfolio_item_id__in=item_ids)
            | own & Q(control__portfolio_item_id__in=item_ids)
            | own & Q(requirement__portfolio_item_id__in=item_ids)
        )

    @extend_schema(request=ChangeDecisionSerializer, responses=ChangeRequestSerializer)
    @action(detail=True, methods=["post"])
    def decide(self, request, pk=None):
        return self._decide(request, decisions.decide_change)


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter("state", str, description="proposed, approved or rejected"),
    ]
)
class OptOutViewSet(_DecisionViewSet, mixins.CreateModelMixin):
    """An item marks one inherited control or requirement as not applicable."""

    queryset = InheritanceOptOut.objects.all()
    serializer_class = OptOutSerializer

    def readable(self, item_ids) -> Q:
        return Q(portfolio_item_id__in=item_ids)

    def perform_create(self, serializer):
        values = serializer.validated_data
        self.need(values["portfolio_item"].pk)
        serializer.instance = decisions.request_opt_out(
            values["portfolio_item"],
            self.actor,
            reason=values["reason"],
            control=values.get("control"),
            requirement=values.get("requirement"),
        )

    @extend_schema(request=ChangeDecisionSerializer, responses=OptOutSerializer)
    @action(detail=True, methods=["post"])
    def decide(self, request, pk=None):
        return self._decide(request, decisions.decide_opt_out)

    @extend_schema(request=None, responses=OptOutSerializer)
    @action(detail=True, methods=["post"])
    def end(self, request, pk=None):
        """Opt back in."""
        opt_out = self.get_object()
        self.need(opt_out.portfolio_item_id)
        return Response(
            self.get_serializer(decisions.end_opt_out(opt_out, self.actor)).data
        )


@extend_schema(
    parameters=[
        OpenApiParameter(subject, int, description=f"The Activity of this {subject}")
        for subject in ActivityEntry.SUBJECTS
    ]
)
class ActivityViewSet(
    ItemRowsMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    """The Activity list of a control, requirement, evidence or risk. Creating a
    row adds a comment."""

    queryset = ActivityEntry.objects.none()
    serializer_class = ActivitySerializer

    def get_queryset(self):
        proof_items = self.items_with(VERIFICATIONS)
        risk_items = self.items_with((Area.RISK_ASSESSMENTS,))
        rows = ActivityEntry.objects.filter(
            Q(control__portfolio_item_id__in=proof_items)
            | Q(requirement__portfolio_item_id__in=proof_items)
            | Q(evidence__portfolio_item_id__in=proof_items)
            | Q(risk__portfolio_item_id__in=risk_items)
        ).select_related("actor")
        subjects = {
            subject: self.request.query_params[subject]
            for subject in ActivityEntry.SUBJECTS
            if self.request.query_params.get(subject, "").isdecimal()
        }
        if len(subjects) != 1:
            raise ValidationError(
                "Say whose Activity: one control, requirement, evidence or risk."
            )
        subject, row_id = subjects.popitem()
        return rows.filter(**{f"{subject}_id": row_id})

    def perform_create(self, serializer):
        values = serializer.validated_data
        name = next(name for name in ActivityEntry.SUBJECTS if values.get(name))
        areas = (Area.RISK_ASSESSMENTS,) if name == "risk" else VERIFICATIONS
        subject = values[name]
        self.need(portfolio_item_id_of(subject), areas)
        serializer.instance = add_activity(
            subject, self.actor, Kind.COMMENT, text=values["text"]
        )
