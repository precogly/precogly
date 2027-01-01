"""
Views for systems app.

Every queryset here keeps to the threat models the caller can read
(`ThreatModel.objects.visible_to`), reached through the row's blueprint. The
`?threat_model=` and `?blueprint=` filters narrow within that; they never
replace it (precogly/precogly#404).
"""

from django.db import transaction
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import filters, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.actors import actor_of
from apps.core.params import id_from
from apps.core.permissions import HasItemAccess, WritableParentsMixin
from apps.core.scope import threat_model_id_of
from apps.references.services import add_references
from apps.threat_models.changes import MarksEditsMixin
from apps.threat_models.models import ThreatModel
from apps.threats.services import before_deleting_rows
from apps.threats.suggestions import flag_threats_after_type_change
from apps.threats.views import packs_for_model

from .models import (
    Boundary,
    ComponentDataAsset,
    ComponentLibrary,
    DataAsset,
    Flow,
    FlowAsset,
    OrgsystemComponent,
    Zone,
)
from .serializers import (
    BoundarySerializer,
    ComponentDataAssetSerializer,
    ComponentLibrarySerializer,
    DataAssetSerializer,
    FlowAssetSerializer,
    FlowSerializer,
    OrgsystemComponentSerializer,
    ZoneSerializer,
)

# On the list of every viewset with BlueprintScopedMixin.
documents_scope = extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("threat_model", int, description="Only this model's"),
            OpenApiParameter("blueprint", int, description="Only this blueprint's"),
        ]
    )
)


class BlueprintScopedMixin(WritableParentsMixin):
    """Queryset scoping for rows that belong to a blueprint.

    `blueprint_path` is the lookup from the model to its blueprint key
    (`"blueprint"` for direct rows, `"component__blueprint"` for rows that hang
    off a component, and so on). `writable_parent_fields` are the keys a
    create or PATCH may send that lead to a blueprint; each is checked against
    the caller's write access to that blueprint's model.
    """

    blueprint_path = "blueprint"
    writable_parent_fields = ("blueprint",)

    def scope_queryset(self, queryset):
        path = self.blueprint_path
        queryset = queryset.filter(
            **{
                f"{path}__threat_model__in": ThreatModel.objects.visible_to(
                    self.request.user
                )
            }
        )
        threat_model_id = id_from(self.request.query_params, "threat_model")
        if threat_model_id is not None:
            queryset = queryset.filter(**{f"{path}__threat_model_id": threat_model_id})
        blueprint_id = id_from(self.request.query_params, "blueprint")
        if blueprint_id is not None:
            queryset = queryset.filter(**{f"{path}_id": blueprint_id})
        return queryset


class TellWhatGoesMixin:
    """A delete that takes threats along says so.

    ``going_ids(instance)`` returns the row ids the delete removes, as keyword
    arguments for ``before_deleting_rows``. The answer names the threats that go,
    the requirements they leave open, and the controls that lose their only
    place.
    """

    def going_ids(self, instance):
        raise NotImplementedError

    @extend_schema(responses={200: dict})
    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        told = before_deleting_rows(
            threat_model_id_of(instance), actor_of(request), **self.going_ids(instance)
        )
        self.perform_destroy(instance)
        return Response(told)


def recompute_crossings(blueprint):
    """Recompute every flow's ``crosses_boundary`` in ``blueprint`` (H19, R23).

    Run after any API write that can move a flow end across a boundary: a
    flow's ends, a component's zone, a zone's parent, a boundary's zones.
    """
    from apps.diagrams.services import update_crosses_boundary

    update_crosses_boundary(blueprint)


class RecomputeCrossingsMixin:
    """Keep ``crosses_boundary`` true to the rows after creates, updates and deletes."""

    def perform_create(self, serializer):
        with transaction.atomic():
            super().perform_create(serializer)
            recompute_crossings(serializer.instance.blueprint)

    def perform_update(self, serializer):
        with transaction.atomic():
            super().perform_update(serializer)
            recompute_crossings(serializer.instance.blueprint)

    def perform_destroy(self, instance):
        blueprint = instance.blueprint
        with transaction.atomic():
            super().perform_destroy(instance)
            recompute_crossings(blueprint)


class RenamesOnDiagramsMixin:
    """A new name shows on the diagrams too, or their next save undoes it."""

    name_field = "name"
    # Where a shape on a canvas keeps the id of its row.
    canvas_id_key: str

    def perform_update(self, serializer):
        from apps.diagrams.services import rename_on_diagrams

        before = getattr(serializer.instance, self.name_field)
        with transaction.atomic():
            super().perform_update(serializer)
            row = serializer.instance
            name = getattr(row, self.name_field)
            if name != before:
                rename_on_diagrams(row.blueprint_id, self.canvas_id_key, row.pk, name)


def zone_subtree_ids(zone):
    """The zone and every zone nested under it (children cascade with it)."""
    ids = {zone.id}
    frontier = [zone.id]
    while frontier:
        frontier = list(
            Zone.objects.filter(parent_id__in=frontier)
            .exclude(id__in=ids)
            .values_list("id", flat=True)
        )
        ids.update(frontier)
    return ids


@documents_scope
class ZoneViewSet(
    TellWhatGoesMixin,
    MarksEditsMixin,
    RenamesOnDiagramsMixin,
    RecomputeCrossingsMixin,
    BlueprintScopedMixin,
    viewsets.ModelViewSet,
):
    """ViewSet for Zone CRUD operations."""

    canvas_id_key = "trust_zone_id"

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Zone.objects.none()
    serializer_class = ZoneSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["parent", "zone_type"]
    search_fields = ["name", "description"]

    def get_queryset(self):
        return self.scope_queryset(Zone.objects.all()).select_related("blueprint")

    def going_ids(self, instance):
        return {"zone_ids": zone_subtree_ids(instance)}


@documents_scope
class BoundaryViewSet(
    TellWhatGoesMixin,
    MarksEditsMixin,
    RecomputeCrossingsMixin,
    BlueprintScopedMixin,
    viewsets.ModelViewSet,
):
    """ViewSet for Boundary CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Boundary.objects.none()
    serializer_class = BoundarySerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["zone_a", "zone_b", "boundary_type"]
    search_fields = ["label"]

    def get_queryset(self):
        return self.scope_queryset(Boundary.objects.all()).select_related(
            "zone_a", "zone_b"
        )

    def going_ids(self, instance):
        return {"boundary_ids": [instance.id]}


@extend_schema(
    parameters=[
        OpenApiParameter(
            "threat_model", int, description="Only what its portfolio item uses"
        )
    ]
)
class ComponentLibraryViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for ComponentLibrary (shared component templates)."""

    serializer_class = ComponentLibrarySerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["category", "kind", "component_type", "provider"]
    search_fields = ["name", "component_type", "slug"]

    def get_queryset(self):
        """Every imported component, or with ``threat_model`` only those of the
        packs its portfolio item uses."""
        components = ComponentLibrary.objects.select_related("source_pack").order_by(
            "name", "id"
        )
        packs = packs_for_model(self.request)
        return components if packs is None else components.filter(source_pack__in=packs)


@documents_scope
class OrgsystemComponentViewSet(
    TellWhatGoesMixin,
    MarksEditsMixin,
    RenamesOnDiagramsMixin,
    RecomputeCrossingsMixin,
    BlueprintScopedMixin,
    viewsets.ModelViewSet,
):
    """ViewSet for OrgsystemComponent CRUD operations."""

    canvas_id_key = "component_id"

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = OrgsystemComponent.objects.none()
    serializer_class = OrgsystemComponentSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["portfolio_item", "zone", "kind"]
    search_fields = ["name"]

    def get_queryset(self):
        return (
            self.scope_queryset(OrgsystemComponent.objects.all())
            .select_related("component_library", "zone", "blueprint")
            .prefetch_related("external_references")
        )

    def going_ids(self, instance):
        # Flows to and from the component cascade; the helper covers them.
        return {"component_ids": [instance.id]}

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        add_references(
            "component",
            serializer.instance,
            serializer.given_references,
            actor_of(self.request),
        )

    def perform_update(self, serializer):
        """Another type keeps the threats, and flags those that no longer fit."""
        before = serializer.instance.component_library_id
        with transaction.atomic():
            super().perform_update(serializer)
            if serializer.instance.component_library_id != before:
                flag_threats_after_type_change(serializer.instance, "component")


@documents_scope
class DataAssetViewSet(MarksEditsMixin, BlueprintScopedMixin, viewsets.ModelViewSet):
    """ViewSet for DataAsset CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = DataAsset.objects.none()
    serializer_class = DataAssetSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    pagination_class = None
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["classification", "confidentiality"]
    search_fields = ["name"]

    def get_queryset(self):
        return self.scope_queryset(DataAsset.objects.all())


@documents_scope
class FlowViewSet(
    TellWhatGoesMixin,
    MarksEditsMixin,
    RenamesOnDiagramsMixin,
    RecomputeCrossingsMixin,
    BlueprintScopedMixin,
    viewsets.ModelViewSet,
):
    """ViewSet for Flow CRUD operations."""

    name_field = "label"
    canvas_id_key = "dataflow_id"

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Flow.objects.none()
    serializer_class = FlowSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["crosses_boundary", "protocol", "flow_type"]

    def get_queryset(self):
        return self.scope_queryset(Flow.objects.all()).select_related(
            "source_component", "dest_component"
        )

    def going_ids(self, instance):
        return {"flow_ids": [instance.id]}

    def perform_update(self, serializer):
        """Other ends or another type flag the threats that no longer fit."""
        flow = serializer.instance
        before = (flow.flow_type, flow.source_component_id, flow.dest_component_id)
        with transaction.atomic():
            super().perform_update(serializer)
            flow.refresh_from_db()
            after = (flow.flow_type, flow.source_component_id, flow.dest_component_id)
            if after != before:
                flag_threats_after_type_change(flow, "flow")


@documents_scope
class ComponentDataAssetViewSet(
    MarksEditsMixin, BlueprintScopedMixin, viewsets.ModelViewSet
):
    """ViewSet for ComponentDataAsset CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = ComponentDataAsset.objects.none()
    serializer_class = ComponentDataAssetSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["component", "data_asset"]
    ordering = ["id"]
    blueprint_path = "component__blueprint"
    writable_parent_fields = ("component", "data_asset")

    def get_queryset(self):
        return self.scope_queryset(ComponentDataAsset.objects.all()).select_related(
            "component", "data_asset"
        )


@documents_scope
class FlowAssetViewSet(MarksEditsMixin, BlueprintScopedMixin, viewsets.ModelViewSet):
    """ViewSet for FlowAsset CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = FlowAsset.objects.none()
    serializer_class = FlowAssetSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["flow", "data_asset"]
    blueprint_path = "flow__blueprint"
    writable_parent_fields = ("flow", "data_asset")

    def get_queryset(self):
        return (
            self.scope_queryset(FlowAsset.objects.all())
            .select_related(
                "flow__source_component", "flow__dest_component", "data_asset"
            )
            .order_by("id")
        )
