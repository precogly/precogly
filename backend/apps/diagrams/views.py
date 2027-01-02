"""
Views for diagrams app.
"""

from django.db import transaction
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import (
    OpenApiParameter,
    extend_schema,
    extend_schema_view,
    inline_serializer,
)
from rest_framework import filters, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.ai.providers.base import AIDisabledError, AIProviderError
from apps.ai.resolver import resolve_config
from apps.core.actors import actor_of
from apps.core.params import id_from
from apps.core.permissions import HasItemAccess, check_write_access
from apps.threat_models.changes import mark_edited
from apps.threat_models.models import Blueprint, ThreatModel
from apps.threats.services import before_deleting_rows

from .ai import analyze_architecture_image, generate_dfd_from_analysis
from .canvas import normalize_canvas
from .library import ComponentFinder
from .models import DFD, DFDTemplatesLibrary
from .serializers import (
    DFDCreateSerializer,
    DFDListSerializer,
    DFDSerializer,
    DFDTemplatesLibrarySerializer,
)
from .services import sync_dfd_nodes_to_components

# Image types accepted for architecture diagram analysis.
_ACCEPTED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
_MAX_IMAGE_SIZE = 10 * 1024 * 1024  # 10 MB


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("threat_model", int, description="Only this model's"),
            OpenApiParameter("blueprint", int, description="Only this blueprint's"),
        ]
    )
)
class DFDViewSet(viewsets.ModelViewSet):
    """ViewSet for DFD CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = DFD.objects.none()
    permission_classes = [IsAuthenticated, HasItemAccess]
    filter_backends = [
        DjangoFilterBackend,
        filters.SearchFilter,
        filters.OrderingFilter,
    ]
    filterset_fields = ["diagram_type"]
    search_fields = ["name"]
    ordering_fields = ["name", "created_at", "updated_at"]
    ordering = ["-updated_at"]

    def get_queryset(self):
        """Get DFDs accessible to the user."""

        queryset = DFD.objects.filter(
            blueprint__threat_model__in=ThreatModel.objects.visible_to(
                self.request.user
            )
        ).select_related("updated_by", "blueprint", "blueprint__threat_model")
        threat_model_id = id_from(self.request.query_params, "threat_model")
        if threat_model_id is not None:
            queryset = queryset.filter(blueprint__threat_model_id=threat_model_id)
        blueprint_id = id_from(self.request.query_params, "blueprint")
        if blueprint_id is not None:
            queryset = queryset.filter(blueprint_id=blueprint_id)
        return queryset

    def get_serializer_class(self):
        """Return appropriate serializer based on action."""
        if self.action == "list":
            return DFDListSerializer
        return DFDSerializer

    @extend_schema(request=DFDCreateSerializer, responses={201: DFDSerializer})
    def create(self, request, *args, **kwargs):
        """
        Create a DFD for a blueprint.

        Takes `blueprint_id`, or `threat_model_id` for that model's default
        blueprint. Both are scoped to the caller's organizations. The first DFD
        of a blueprint becomes its primary diagram, the one that syncs to rows.
        """
        blueprint_id = id_from(request.data, "blueprint_id")
        threat_model_id = id_from(request.data, "threat_model_id")
        if not blueprint_id and not threat_model_id:
            return Response(
                {
                    "error": "blueprint_id or threat_model_id is required. "
                    "Diagrams cannot be created without a blueprint."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if blueprint_id:
            blueprint = (
                Blueprint.objects.filter(
                    id=blueprint_id,
                    threat_model__in=ThreatModel.objects.visible_to(self.request.user),
                )
                .select_related("threat_model")
                .first()
            )
            if blueprint is None:
                raise NotFound()
        else:
            threat_model = (
                ThreatModel.objects.visible_to(self.request.user)
                .filter(id=threat_model_id)
                .first()
            )
            if threat_model is None:
                raise NotFound()
            blueprint = threat_model.default_blueprint
        check_write_access(self, blueprint)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        is_first_dfd = not blueprint.dfds.exists()
        serializer.save(
            updated_by=request.user,
            blueprint=blueprint,
            is_primary=is_first_dfd,
        )

        headers = self.get_success_headers(serializer.data)
        return Response(
            serializer.data, status=status.HTTP_201_CREATED, headers=headers
        )

    @transaction.atomic
    def perform_update(self, serializer):
        """Set updated_by to current user and sync nodes to components (primary only)."""
        # Capture canvas state before save so sync can detect deleted nodes/edges
        dfd_before_save = self.get_object()
        old_canvas_data = dfd_before_save.canvas_data or {}

        dfd = serializer.save(updated_by=self.request.user)

        # Only the primary DFD of a blueprint syncs nodes to rows
        self._sync_told = {}
        if dfd.is_primary:
            result = sync_dfd_nodes_to_components(
                dfd,
                dfd.blueprint,
                old_canvas_data=old_canvas_data,
                actor=actor_of(self.request),
            )
            self._sync_told = {
                "sync_warnings": result["warnings"],
                "deleted_threats": result["deleted_threats"],
                "requirements_left_open": result["requirements_left_open"],
                "threats_flagged": result["threats_flagged"],
            }
        if normalize_canvas(old_canvas_data) != normalize_canvas(dfd.canvas_data or {}):
            mark_edited(dfd.blueprint.threat_model_id)

    def update(self, request, *args, **kwargs):
        """The answer names the threats that went with a deleted component or
        flow, and the requirements they leave open."""
        response = super().update(request, *args, **kwargs)
        response.data.update({key: v for key, v in self._sync_told.items() if v})
        return response

    @extend_schema(request=DFDCreateSerializer, responses={201: DFDSerializer})
    @action(detail=False, methods=["post"])
    def create_for_threat_model(self, request):
        """Create a DFD and associate it with a threat model. Delegates to create()."""
        return self.create(request)

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def delete_preview(self, request, pk=None):
        """
        Preview what will be deleted when this DFD is deleted.

        Returns information about:
        - Threat model that owns this DFD
        - Node and component counts
        - Orphaned components that could be deleted
        """
        from apps.systems.models import OrgsystemComponent

        dfd = self.get_object()
        canvas_data = dfd.canvas_data or {}
        nodes = canvas_data.get("nodes", [])

        threat_model = dfd.blueprint.threat_model
        affected_threat_models = [
            {"id": str(threat_model.id), "name": threat_model.name}
        ]

        # Extract component IDs from nodes
        component_ids = []
        for node in nodes:
            comp_id = node.get("data", {}).get("component_id")
            if comp_id:
                component_ids.append(comp_id)

        # Find orphaned components (components only referenced by this DFD within the same blueprint)
        orphaned_components = []
        if component_ids:
            sibling_dfds = dfd.blueprint.dfds.exclude(id=dfd.id)

            sibling_component_ids = set()
            for sibling_dfd in sibling_dfds:
                sibling_canvas = sibling_dfd.canvas_data or {}
                for node in sibling_canvas.get("nodes", []):
                    comp_id = node.get("data", {}).get("component_id")
                    if comp_id:
                        sibling_component_ids.add(comp_id)

            orphaned_component_ids = set(component_ids) - sibling_component_ids

            if orphaned_component_ids:
                orphaned_comps = OrgsystemComponent.objects.filter(
                    id__in=orphaned_component_ids, blueprint=dfd.blueprint
                ).select_related("component_library")

                for comp in orphaned_comps:
                    orphaned_components.append(
                        {
                            "id": comp.id,
                            "name": comp.name,
                            "library_name": comp.component_library.name
                            if comp.component_library
                            else None,
                        }
                    )

        return Response(
            {
                "dfd": {
                    "id": str(dfd.id),
                    "name": dfd.name,
                    "node_count": len(nodes),
                    "component_count": len(component_ids),
                },
                "affected_threat_models": affected_threat_models,
                "orphaned_components": orphaned_components,
                "orphaned_component_count": len(orphaned_components),
            }
        )

    @extend_schema(
        parameters=[OpenApiParameter("threat_model_id", int, required=True)],
        responses=inline_serializer(
            "DiagramAIAvailability",
            {
                "available": serializers.BooleanField(),
                "reason": serializers.CharField(allow_null=True),
            },
        ),
        filters=False,
    )
    @action(detail=False, methods=["get"], url_path="ai-availability")
    def ai_availability(self, request):
        """Report whether AI-powered DFD generation is available for an org."""
        threat_model_id = id_from(request.query_params, "threat_model_id")
        if not threat_model_id:
            return Response(
                {"error": "threat_model_id query parameter is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        threat_model = (
            ThreatModel.objects.visible_to(self.request.user)
            .filter(id=threat_model_id)
            .first()
        )
        if threat_model is None:
            raise NotFound()

        try:
            resolve_config(threat_model.organization)
        except AIDisabledError as err:
            return Response({"available": False, "reason": str(err)})
        return Response({"available": True, "reason": None})

    @extend_schema(
        request={
            "multipart/form-data": inline_serializer(
                "AnalyzeImage",
                {
                    "image": serializers.FileField(
                        help_text="JPEG, PNG or WebP, up to 10 MB"
                    ),
                    "app_name": serializers.CharField(),
                    "app_description": serializers.CharField(required=False),
                    "threat_model_id": serializers.IntegerField(),
                },
            )
        },
        responses=inline_serializer(
            "ImageAnalysis",
            {
                "components": serializers.ListField(child=serializers.DictField()),
                "flows": serializers.ListField(child=serializers.DictField()),
                "zones": serializers.ListField(child=serializers.DictField()),
                "boundaries": serializers.ListField(
                    child=serializers.DictField(), required=False
                ),
                "system_scope": serializers.DictField(),
                "questions": serializers.ListField(child=serializers.CharField()),
            },
        ),
    )
    @action(detail=False, methods=["post"], url_path="analyze-image")
    def analyze_image(self, request):
        """Analyze an architecture diagram image and extract components."""
        image = request.FILES.get("image")
        app_name = request.data.get("app_name", "").strip()
        app_description = request.data.get("app_description", "").strip()
        threat_model_id = id_from(request.data, "threat_model_id")

        if not image:
            return Response(
                {"error": "An image file is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not app_name:
            return Response(
                {"error": "app_name is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not threat_model_id:
            return Response(
                {"error": "threat_model_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate image type and size.
        if image.content_type not in _ACCEPTED_IMAGE_TYPES:
            return Response(
                {
                    "error": f"Unsupported image type: {image.content_type}. Accepted: JPEG, PNG, WebP."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if image.size > _MAX_IMAGE_SIZE:
            return Response(
                {"error": "Image must be 10 MB or smaller."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        threat_model = (
            ThreatModel.objects.visible_to(self.request.user)
            .filter(id=threat_model_id)
            .select_related("portfolio_item__organization")
            .first()
        )
        if threat_model is None:
            raise NotFound()
        # Running a model costs money, so it needs Write like drawing does.
        check_write_access(self, threat_model)

        try:
            result = analyze_architecture_image(
                image_bytes=image.read(),
                image_content_type=image.content_type,
                app_name=app_name,
                app_description=app_description,
                organization=threat_model.organization,
                user=request.user,
            )
        except AIDisabledError as err:
            return Response({"error": str(err)}, status=status.HTTP_400_BAD_REQUEST)
        except AIProviderError as err:
            return Response(
                {"error": str(err)}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )

        return Response(result)

    @extend_schema(
        request=inline_serializer(
            "GenerateDiagram",
            {
                "threat_model_id": serializers.IntegerField(),
                "analysis": serializers.DictField(
                    help_text="What analyze-image answered"
                ),
                "answers": inline_serializer(
                    "GenerateDiagramAnswer",
                    {
                        "question": serializers.CharField(),
                        "answer": serializers.CharField(),
                    },
                    many=True,
                    required=False,
                ),
            },
        ),
        responses=inline_serializer(
            "GeneratedDiagram",
            {
                "nodes": serializers.ListField(child=serializers.DictField()),
                "edges": serializers.ListField(child=serializers.DictField()),
            },
        ),
    )
    @action(detail=False, methods=["post"], url_path="generate-dfd")
    def generate_dfd(self, request):
        """Generate DFD canvas data from an analysis and user answers."""
        threat_model_id = id_from(request.data, "threat_model_id")
        analysis = request.data.get("analysis")
        answers = request.data.get("answers", [])

        if not threat_model_id:
            return Response(
                {"error": "threat_model_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not analysis or not isinstance(analysis, dict):
            return Response(
                {"error": "analysis object is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        threat_model = (
            ThreatModel.objects.visible_to(self.request.user)
            .filter(id=threat_model_id)
            .select_related("portfolio_item__organization")
            .first()
        )
        if threat_model is None:
            raise NotFound()
        check_write_access(self, threat_model)

        try:
            canvas_data = generate_dfd_from_analysis(
                analysis=analysis,
                answers=answers if isinstance(answers, list) else [],
                threat_model=threat_model,
                organization=threat_model.organization,
                user=request.user,
            )
        except AIDisabledError as err:
            return Response({"error": str(err)}, status=status.HTTP_400_BAD_REQUEST)
        except AIProviderError as err:
            return Response(
                {"error": str(err)}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )

        return Response(canvas_data)

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "delete_orphaned_components",
                bool,
                description="Also delete the components only this diagram shows",
            )
        ],
        responses={200: dict},
    )
    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        """
        Delete a DFD with optional orphaned component cleanup.

        Query params:
        - delete_orphaned_components: If "true", also delete components
          that are only referenced by this DFD.
        """
        from apps.systems.models import OrgsystemComponent

        dfd = self.get_object()
        delete_orphaned = (
            request.query_params.get("delete_orphaned_components", "").lower() == "true"
        )

        # Capture primary state before deletion for auto-promotion
        was_primary = dfd.is_primary
        blueprint = dfd.blueprint

        orphaned_deleted_count = 0
        told = {}

        if delete_orphaned:
            canvas_data = dfd.canvas_data or {}
            nodes = canvas_data.get("nodes", [])

            component_ids = []
            for node in nodes:
                comp_id = node.get("data", {}).get("component_id")
                if comp_id:
                    component_ids.append(comp_id)

            if component_ids:
                sibling_dfds = blueprint.dfds.exclude(id=dfd.id)
                sibling_component_ids = set()
                for sibling_dfd in sibling_dfds:
                    sibling_canvas = sibling_dfd.canvas_data or {}
                    for node in sibling_canvas.get("nodes", []):
                        comp_id = node.get("data", {}).get("component_id")
                        if comp_id:
                            sibling_component_ids.add(comp_id)

                orphaned_component_ids = set(component_ids) - sibling_component_ids
                if orphaned_component_ids:
                    orphaned_component_ids = set(
                        blueprint.components.filter(
                            id__in=orphaned_component_ids
                        ).values_list("id", flat=True)
                    )
                    told = before_deleting_rows(
                        blueprint.threat_model_id,
                        actor_of(request),
                        component_ids=orphaned_component_ids,
                    )
                    orphaned_deleted_count, _ = OrgsystemComponent.objects.filter(
                        id__in=orphaned_component_ids, blueprint=blueprint
                    ).delete()

        # Delete the DFD (cascades via FK)
        dfd.delete()
        mark_edited(blueprint.threat_model_id)

        # Auto-promote the next DFD of the blueprint if the deleted one was primary
        if was_primary:
            next_dfd = blueprint.dfds.order_by("created_at").first()
            if next_dfd:
                next_dfd.is_primary = True
                next_dfd.save(update_fields=["is_primary"])

        return Response(
            {
                "status": "deleted",
                "orphaned_components_deleted": orphaned_deleted_count,
                **told,
            },
            status=status.HTTP_200_OK,
        )


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter(
                "threat_model",
                int,
                description="Only what this threat model's item has set",
            )
        ]
    )
)
class DFDTemplatesLibraryViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for browsing DFD templates (read-only)."""

    serializer_class = DFDTemplatesLibrarySerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["category", "diagram_type"]
    search_fields = ["name", "description"]

    def get_queryset(self):
        """Get available DFD templates, optionally only those of the item's packs."""
        qs = DFDTemplatesLibrary.objects.all().select_related("source_pack")
        threat_model_id = self.request.query_params.get("threat_model")
        if threat_model_id:
            from apps.packs.placement import packs_of_item

            threat_model = (
                ThreatModel.objects.visible_to(self.request.user)
                .filter(pk=threat_model_id if str(threat_model_id).isdecimal() else 0)
                .first()
            )
            if threat_model is None:
                raise NotFound()
            packs = packs_of_item(threat_model.portfolio_item_id).values()

            # A template is offered only where its pack is set, so that its
            # components bring suggestions from that pack.
            qs = qs.filter(source_pack__in=packs)
        return qs

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def resolved(self, request, pk=None):
        """
        Get template with resolved component_refs.

        Returns the template's canvas_data with component_ref values resolved
        to actual component_library_id values for nodes that reference components.
        """
        template = self.get_object()
        finder = ComponentFinder(template_pack=template.source_pack)
        canvas_data = normalize_canvas(template.canvas_data)

        source_pack = template.source_pack

        resolved_data = {
            "nodes": [],
            "edges": canvas_data.get("edges", []),
        }

        resolution_results = []

        for node in canvas_data.get("nodes", []):
            resolved_node = {**node}
            node_data = node.get("data", {})
            component_ref = node_data.get("component_ref")

            if component_ref:
                component_library = finder.by_ref(component_ref)
                if component_library:
                    resolved_node["data"] = {
                        **node_data,
                        "component_library_id": component_library.id,
                        "component_library_name": component_library.name,
                    }
                    resolution_results.append(
                        {
                            "node_id": node.get("id"),
                            "component_ref": component_ref,
                            "resolved": True,
                            "component_library_id": component_library.id,
                            "component_library_name": component_library.name,
                        }
                    )
                else:
                    resolution_results.append(
                        {
                            "node_id": node.get("id"),
                            "component_ref": component_ref,
                            "resolved": False,
                            "error": f"Component not found: {component_ref}",
                        }
                    )

            resolved_data["nodes"].append(resolved_node)

        return Response(
            {
                "id": template.id,
                "name": template.name,
                "description": template.description,
                "category": template.category,
                "diagramType": template.diagram_type,
                "canvasData": resolved_data,
                "sourcePackId": source_pack.id if source_pack else None,
                "sourcePackName": source_pack.name if source_pack else None,
                "resolutionResults": resolution_results,
                "allResolved": all(
                    r.get("resolved", False) for r in resolution_results if r
                ),
            }
        )
