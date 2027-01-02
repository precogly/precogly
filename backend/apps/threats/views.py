"""The threat library, the threats of a threat model, and their controls."""

from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.ai import AIDisabledError, AIProviderError, resolve_config
from apps.ai.resolver import organization_for_component
from apps.controls import services as control_services
from apps.controls.serializers import ControlSummarySerializer
from apps.core.actors import actor_of
from apps.core.params import id_from
from apps.core.permissions import HasItemAccess, check_write_access
from apps.organizations.access import level_on
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.packs.placement import packs_of_item
from apps.references.services import add_references
from apps.systems.models import OrgsystemComponent
from apps.threat_models.models import ThreatModel

from . import services, suggestions
from .ai.suggest import suggest_component_threats
from .models import (
    CountermeasureLibrary,
    DismissedSuggestion,
    ExternalTaxonomy,
    InstanceThreat,
    InstanceThreatTarget,
    TaxonomyEntry,
    ThreatControlLink,
    ThreatLibrary,
    ThreatLibraryTaxonomyEntry,
    ThreatPersona,
    ThreatSource,
)
from .serializers import (
    AddFromLibrarySerializer,
    CountermeasureLibrarySerializer,
    DismissedSuggestionSerializer,
    ExternalTaxonomySerializer,
    TaxonomyEntrySerializer,
    ThreatControlLinkCreateSerializer,
    ThreatControlLinkSerializer,
    ThreatLibrarySerializer,
    ThreatPersonaSerializer,
    ThreatSerializer,
    ThreatSourceSerializer,
    attach_threat_details,
    resolve_targets,
    threats_for_reading,
)

MODEL_PARAMETER = OpenApiParameter(
    "threat_model", int, description="Only what this threat model's item has set"
)


def item_of_model(request) -> int | None:
    """The item of ``?threat_model=``, or None without one."""
    asked = request.query_params.get("threat_model", "")
    if not asked:
        return None
    threat_model = get_object_or_404(
        ThreatModel.objects.visible_to(request.user),
        pk=asked if asked.isdecimal() else 0,
    )
    return threat_model.portfolio_item_id


def packs_for_model(request) -> list | None:
    """The packs of that item, or None without one."""
    item_id = item_of_model(request)
    return None if item_id is None else list(packs_of_item(item_id).values())


# ---------------------------------------------------------------------------
# Library
# ---------------------------------------------------------------------------


class _LibraryViewSet(viewsets.ReadOnlyModelViewSet):
    """Library entries. Packs bring them, or an Admin adds them by hand."""

    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    ordering_fields = ["name"]
    ordering = ["name"]

    def filter_queryset(self, queryset):
        packs = packs_for_model(self.request)
        if packs is not None and self.action == "list":
            queryset = queryset.filter(source_pack__in=packs)
        # A search over the taxonomy can match one entry several times.
        return super().filter_queryset(queryset).distinct()


@extend_schema(parameters=[MODEL_PARAMETER])
class ThreatLibraryViewSet(_LibraryViewSet):
    queryset = ThreatLibrary.objects.select_related("source_pack").prefetch_related(
        Prefetch(
            "taxonomy_entries",
            queryset=ThreatLibraryTaxonomyEntry.objects.select_related(
                "taxonomy_entry__taxonomy"
            ),
        )
    )
    serializer_class = ThreatLibrarySerializer
    search_fields = [
        "name",
        "description",
        "taxonomy_entries__taxonomy_entry__external_id",
        "taxonomy_entries__taxonomy_entry__title",
    ]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        # The schema generator has no request.
        item_id = item_of_model(self.request) if self.request else None
        if item_id is not None:
            context["taxonomies_in_use"] = services.taxonomies_in_use(item_id)
        return context


@extend_schema(
    parameters=[
        MODEL_PARAMETER,
        OpenApiParameter(
            "requirement", int, description="Only those the library links to it"
        ),
    ]
)
class CountermeasureLibraryViewSet(_LibraryViewSet):
    queryset = CountermeasureLibrary.objects.select_related(
        "source_pack"
    ).prefetch_related("standard_mappings__requirement__framework")
    serializer_class = CountermeasureLibrarySerializer
    search_fields = ["name", "description"]

    def get_queryset(self):
        from apps.controls.status import same_requirement_ids

        countermeasures = super().get_queryset()
        asked = self.request.query_params.get("requirement", "")
        if asked.isdecimal():
            same = same_requirement_ids([int(asked)]).get(int(asked), set())
            countermeasures = countermeasures.filter(
                standard_mappings__requirement_id__in=same
            )
        return countermeasures


class ExternalTaxonomyViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ExternalTaxonomy.objects.annotate(entry_count=Count("entries"))
    serializer_class = ExternalTaxonomySerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [filters.SearchFilter]
    search_fields = ["name", "slug"]


@extend_schema(parameters=[MODEL_PARAMETER])
class TaxonomyEntryViewSet(viewsets.ReadOnlyModelViewSet):
    """The categories to pick from.

    With ``threat_model``, only those of the taxonomies set on its item or above.
    """

    queryset = TaxonomyEntry.objects.select_related("taxonomy__source_pack")
    serializer_class = TaxonomyEntrySerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["taxonomy", "taxonomy__slug"]
    search_fields = ["external_id", "title", "description"]

    def get_queryset(self):
        entries = super().get_queryset()
        packs = packs_for_model(self.request)
        if packs is None:
            return entries
        return entries.filter(taxonomy__source_pack__in=packs)


# ---------------------------------------------------------------------------
# Threats
# ---------------------------------------------------------------------------


@extend_schema(
    parameters=[
        *(OpenApiParameter(kind, int) for kind in InstanceThreatTarget.TARGET_KINDS),
        OpenApiParameter("blueprint", int),
        OpenApiParameter(
            "status", str, description="exposed, being-addressed or mitigated"
        ),
        OpenApiParameter(
            "severity",
            str,
            description="critical, high, medium, low, negligible or not-rated",
        ),
        OpenApiParameter("search", str, description="A name, or T7"),
    ]
)
class ThreatViewSet(viewsets.ModelViewSet):
    """The threats of threat models the person can read."""

    queryset = InstanceThreat.objects.none()
    serializer_class = ThreatSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = [
        "threat_model",
        "threat_library",
        "triage_status",
        "number",
        "whole_system",
    ]
    ordering_fields = ["number", "severity_rank", "created_at", "display_order"]
    ordering = ["display_order", "number"]

    def get_queryset(self):
        threats = threats_for_reading(
            InstanceThreat.objects.filter(
                threat_model__in=ThreatModel.objects.visible_to(self.request.user)
            )
        )
        params = self.request.query_params
        here = Q()
        for kind in InstanceThreatTarget.TARGET_KINDS:
            if params.get(kind, "").isdecimal():
                here &= Q(**{f"{kind}_id": params[kind]})
        if params.get("blueprint", "").isdecimal():
            in_blueprint = Q()
            for kind in InstanceThreatTarget.TARGET_KINDS:
                in_blueprint |= Q(**{f"{kind}__blueprint_id": params["blueprint"]})
            here &= in_blueprint
        if here:
            threats = threats.filter(
                pk__in=InstanceThreatTarget.objects.filter(here).values("threat_id")
            )
        if params.get("status"):
            threats = threats.filter(current_status=params["status"])
        if params.get("severity"):
            wanted = params["severity"]
            threats = threats.filter(
                severity_shown="" if wanted == "not-rated" else wanted
            )
        search = (params.get("search") or "").strip()
        if search:
            condition = Q(name__icontains=search)
            number_text = search[1:] if search[:1].lower() == "t" else search
            if number_text.isdecimal():
                condition |= Q(number=int(number_text))
            threats = threats.filter(condition)
        return threats

    def paginate_queryset(self, queryset):
        page = super().paginate_queryset(queryset)
        return attach_threat_details(page) if page is not None else None

    def _shown(self, threat) -> dict:
        found = attach_threat_details(self.get_queryset().filter(pk=threat.pk))
        return self.get_serializer(found[0]).data

    def retrieve(self, request, *args, **kwargs):
        return Response(self._shown(self.get_object()))

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        threat_model = values.pop("threat_model")
        check_write_access(self, threat_model)
        actor = actor_of(request)
        threat = services.create_threat(threat_model, actor, **values)
        add_references("threat", threat, serializer.given_references, actor)
        return Response(self._shown(threat), status=status.HTTP_201_CREATED)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        """Edit or triage. The answer also names the requirement that was saved,
        and any that stays open or closed although the triage changed."""
        threat = self.get_object()
        serializer = self.get_serializer(threat, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        # The checks above read prefetched rows; edit a fresh copy.
        fresh = InstanceThreat.objects.select_for_update().get(pk=threat.pk)
        told = services.edit_threat(
            fresh, dict(serializer.validated_data), actor_of(request)
        )
        return Response({**self._shown(fresh), **told})

    def destroy(self, request, *args, **kwargs):
        """Delete a threat. The answer names the requirement it leaves open."""
        return Response(services.delete_threat(self.get_object(), actor_of(request)))

    @extend_schema(
        request=AddFromLibrarySerializer, responses=ThreatSerializer(many=True)
    )
    @action(detail=False, methods=["post"])
    @transaction.atomic
    def add_from_library(self, request):
        """Add several library threats at once, each with its own place."""
        serializer = AddFromLibrarySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        threat_model = serializer.validated_data["threat_model"]
        check_write_access(self, threat_model)
        added = [
            services.create_threat(threat_model, actor_of(request), **pick)
            for pick in serializer.validated_data["picks"]
        ]
        return Response(
            [self._shown(threat) for threat in added], status=status.HTTP_201_CREATED
        )

    @extend_schema(parameters=[MODEL_PARAMETER], responses=dict)
    @action(detail=False, methods=["get"])
    def suggested(self, request):
        """What the item's packs suggest for each component and flow, most
        severe first. Nothing is added until someone picks it."""
        threat_model = get_object_or_404(
            ThreatModel.objects.visible_to(request.user),
            pk=id_from(request.query_params, "threat_model") or 0,
        )
        found = suggestions.ThreatSuggestions(threat_model).for_all_targets()
        library_ids = {
            row.threat_library.pk
            for targets in found.values()
            for rows in targets.values()
            for row in rows
        }
        entries = {
            entry["id"]: entry
            for entry in ThreatLibrarySerializer(
                ThreatLibraryViewSet.queryset.filter(pk__in=library_ids),
                many=True,
                context={
                    "taxonomies_in_use": services.taxonomies_in_use(
                        threat_model.portfolio_item_id
                    )
                },
            ).data
        }
        return Response(
            {
                "total": sum(
                    len(rows) for targets in found.values() for rows in targets.values()
                ),
                "targets": [
                    {
                        "type": kind,
                        "id": target_id,
                        "threats": [
                            {
                                "severity": row.severity,
                                "threat": entries[row.threat_library.pk],
                            }
                            for row in rows
                        ],
                    }
                    for kind, targets in found.items()
                    for target_id, rows in targets.items()
                ],
            }
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def suggested_controls(self, request, pk=None):
        """The library's countermeasures for this threat, each with the control
        to link instead when the item already has one."""
        rows = suggestions.suggested_controls(self.get_object())
        return Response(
            [
                {
                    "countermeasure": CountermeasureLibrarySerializer(
                        row["countermeasure"]
                    ).data,
                    "existing_control": ControlSummarySerializer(
                        row["existing_control"]
                    ).data
                    if row["existing_control"]
                    else None,
                }
                for row in rows
            ]
        )

    @extend_schema(request=dict, responses=dict)
    @action(detail=False, methods=["post"])
    def reorder(self, request):
        """Set the display order: of the model, or under one target with
        ``target_type`` and ``target_id``."""
        ordered_ids = request.data.get("ordered_ids")
        if (
            not isinstance(ordered_ids, list)
            or not ordered_ids
            or not all(isinstance(threat_id, int) for threat_id in ordered_ids)
        ):
            raise ValidationError({"ordered_ids": "Give the ids in order."})
        threats = InstanceThreat.objects.filter(
            pk__in=ordered_ids,
            threat_model__in=ThreatModel.objects.visible_to(request.user),
        )
        if threats.count() != len(set(ordered_ids)):
            raise ValidationError({"ordered_ids": "Some of these were not found."})
        for threat_model in ThreatModel.objects.filter(threats__in=threats).distinct():
            check_write_access(self, threat_model)
        positions = {threat_id: place for place, threat_id in enumerate(ordered_ids)}
        kind = request.data.get("target_type")
        if kind in InstanceThreatTarget.TARGET_KINDS and request.data.get("target_id"):
            rows = list(
                InstanceThreatTarget.objects.filter(
                    threat__in=threats, **{f"{kind}_id": request.data["target_id"]}
                )
            )
            for row in rows:
                row.display_order = positions[row.threat_id]
            InstanceThreatTarget.objects.bulk_update(rows, ["display_order"])
            return Response({"updated": len(rows)})
        InstanceThreat.objects.bulk_update(
            [
                InstanceThreat(pk=pk, display_order=place)
                for pk, place in positions.items()
            ],
            ["display_order"],
        )
        return Response({"updated": len(positions)})

    # --- AI ---------------------------------------------------------------

    def _component(self, component_id):
        return get_object_or_404(
            OrgsystemComponent.objects.filter(
                blueprint__threat_model__in=ThreatModel.objects.visible_to(
                    self.request.user
                )
            ).select_related(
                "component_library__source_pack",
                "blueprint__threat_model__portfolio_item",
            ),
            pk=component_id if str(component_id).isdecimal() else 0,
        )

    @extend_schema(request=dict, responses=dict)
    @action(detail=False, methods=["post"])
    def suggest(self, request):
        """Ask the AI which of a component's suggested threats matter most, and
        why. It can only choose from the library, and nothing is saved."""
        component = self._component(request.data.get("target_id"))
        # Running a model costs money, so it needs Write like adding a threat.
        check_write_access(self, component)
        try:
            found = suggest_component_threats(component, user=request.user)
        except AIDisabledError as error:
            return Response({"error": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        except AIProviderError as error:
            # The model is on but unreachable: something the user can act on.
            return Response(
                {"error": str(error)}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        return Response({"target_id": component.pk, "suggestions": found})

    @extend_schema(
        parameters=[OpenApiParameter("target_id", int, required=True)], responses=dict
    )
    @action(detail=False, methods=["get"])
    def ai_availability(self, request):
        """Whether AI suggestions are set up. It doesn't contact the model."""
        component = self._component(request.query_params.get("target_id"))
        try:
            resolve_config(organization_for_component(component))
        except AIDisabledError as error:
            return Response({"available": False, "reason": str(error)})
        return Response({"available": True, "reason": None})


class ThreatControlLinkViewSet(viewsets.ModelViewSet):
    """The controls of threats. This is what "+ Control" on a threat calls."""

    queryset = ThreatControlLink.objects.none()
    serializer_class = ThreatControlLinkSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["threat", "control", "threat__threat_model"]

    def get_queryset(self):
        return (
            ThreatControlLink.objects.filter(
                threat__threat_model__in=ThreatModel.objects.visible_to(
                    self.request.user
                )
            )
            .select_related("threat__threat_model", "control__portfolio_item")
            .prefetch_related("targets", "implemented_by")
        )

    @extend_schema(
        request=ThreatControlLinkCreateSerializer, responses=ThreatControlLinkSerializer
    )
    @transaction.atomic
    def create(self, request, *args, **kwargs):
        """Link a control. One made from a countermeasure the item already has a
        control for links to that one, unless ``separate`` is true."""
        serializer = ThreatControlLinkCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        threat, actor = values["threat"], actor_of(request)
        check_write_access(self, threat)
        item = threat.threat_model.portfolio_item
        if values.get("control"):
            control, created = values["control"], False
        elif not values.get("countermeasure_library"):
            control, created = (
                control_services.create_control(
                    item, actor, status=values["status"], **values["new_control"]
                ),
                True,
            )
        else:
            choice = control_services.control_from_countermeasure(
                item,
                values["countermeasure_library"],
                actor,
                separate=values["separate"],
                reopen=values["reopen"],
                status=values["status"],
                **(values.get("new_control") or {}),
            )
            control, created = choice.control, choice.created
        link, _ = control_services.link_control(
            threat,
            control,
            actor,
            targets=values["targets"],
            implemented_by=values.get("implemented_by", []),
        )
        return Response(
            {
                **self.get_serializer(self.get_queryset().get(pk=link.pk)).data,
                "control_created": created,
            },
            status=status.HTTP_201_CREATED,
        )

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        """Change where the control applies, or what implements it."""
        from apps.threat_models.changes import mark_edited

        link = self.get_object()
        serializer = self.get_serializer(link, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        fresh = ThreatControlLink.objects.get(pk=link.pk)
        if "targets" in values:
            control_services.set_link_targets(
                fresh, resolve_targets(values["targets"], fresh.threat.threat_model)
            )
        if "implemented_by" in values:
            control_services.set_link_components(fresh, values["implemented_by"])
        mark_edited(fresh.threat.threat_model_id)
        return Response(self.get_serializer(self.get_queryset().get(pk=link.pk)).data)

    def _may_delete_control(self, link) -> bool:
        level = level_on(
            self.request.user, Area.VERIFICATIONS, link.control.portfolio_item_id
        )
        return level >= AccessLevel.WRITE

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["get"])
    def removal(self, request, pk=None):
        """What removing it would do. ``stays_because`` is empty when nothing else
        needs the control, so it can be deleted along with it."""
        link = self.get_object()
        return Response(
            {
                "stays_because": control_services.why_control_stays(
                    link, may_delete=self._may_delete_control(link)
                )
            }
        )

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "delete_control",
                bool,
                description="Also delete the control, when nothing else needs it",
            )
        ],
        responses={200: dict},
    )
    def destroy(self, request, *args, **kwargs):
        """Take the control off the threat. Answers whether the control itself
        was deleted, and why not."""
        link = self.get_object()
        return Response(
            control_services.remove_from_threat(
                link,
                actor_of(request),
                and_delete=request.query_params.get("delete_control") == "true",
                may_delete=self._may_delete_control(link),
            )
        )


class DismissedSuggestionViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """ "Not relevant". Deleting a row brings the suggestion back."""

    queryset = DismissedSuggestion.objects.none()
    serializer_class = DismissedSuggestionSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    pagination_class = None
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["threat_model", "component", "flow", "threat"]

    def get_queryset(self):
        return DismissedSuggestion.objects.filter(
            threat_model__in=ThreatModel.objects.visible_to(self.request.user)
        ).select_related("dismissed_by")

    def perform_create(self, serializer):
        ((kind, row),) = serializer.validated_data["subject"].items()
        check_write_access(self, row)
        threat_model = (
            row.threat_model if kind == "threat" else row.blueprint.threat_model
        )
        serializer.instance = suggestions.dismiss(
            threat_model,
            serializer.validated_data["entry"],
            actor_of(self.request),
            **{kind: row},
        )


# ---------------------------------------------------------------------------
# Personas and sources
# ---------------------------------------------------------------------------


class ThreatPersonaViewSet(viewsets.ModelViewSet):
    """The attacker personas of a threat model."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = ThreatPersona.objects.none()
    serializer_class = ThreatPersonaSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    pagination_class = None
    filter_backends = [filters.SearchFilter]
    search_fields = ["name", "symbolic_name"]

    def _threat_model(self):
        return get_object_or_404(
            ThreatModel.objects.visible_to(self.request.user),
            pk=self.kwargs["threat_model_pk"],
        )

    def get_queryset(self):
        return ThreatPersona.objects.filter(threat_model=self._threat_model()).annotate(
            threat_count=Count("threats", distinct=True)
        )

    def perform_create(self, serializer):
        threat_model = self._threat_model()
        self.check_object_permissions(self.request, threat_model)
        serializer.save(threat_model=threat_model)


class ThreatSourceViewSet(viewsets.ReadOnlyModelViewSet):
    """The threat sources of NIST SP 800-30."""

    queryset = ThreatSource.objects.all()
    serializer_class = ThreatSourceSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
