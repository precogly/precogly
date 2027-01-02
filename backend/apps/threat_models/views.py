"""
Views for threat_models app.
"""

import json
import logging
import re

from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.functional import cached_property
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiParameter,
    extend_schema,
    extend_schema_view,
    inline_serializer,
)
from rest_framework import filters, mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.actors import actor_of
from apps.core.params import id_from
from apps.core.permissions import HasItemAccess
from apps.organizations.access import require_level
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.systems.models import PortfolioItem

from . import lifecycle, versions
from .changes import MarksEditsMixin, log_change, mark_edited
from .models import (
    AbuseCase,
    Assumption,
    Blueprint,
    OutOfScopeItem,
    ThreatModel,
    ThreatModelChange,
    ThreatModelReferenceImage,
    ThreatModelRelationship,
    ThreatModelVersion,
    UseCase,
)
from .overview import build_overview
from .relationships import (
    RELATION_TYPES,
    RelationshipError,
    add_relationship,
    relationship_payload,
    remove_relationship,
)
from .report import build_report
from .serializers import (
    AbuseCaseSerializer,
    AssumptionSerializer,
    BlueprintSerializer,
    OutOfScopeItemSerializer,
    ReviewSerializer,
    SigningSerializer,
    ThreatModelChangeSerializer,
    ThreatModelCreateSerializer,
    ThreatModelListSerializer,
    ThreatModelReferenceImageSerializer,
    ThreatModelReferenceImageUploadSerializer,
    ThreatModelSerializer,
    ThreatModelVersionSerializer,
    UseCaseSerializer,
    content_type_of,
    resolve_in_model,
)

logger = logging.getLogger(__name__)

IMPORT_MAX_BYTES = 50 * 1024 * 1024


def _download(document, name):
    """A CycloneDX document as a file."""
    safe_name = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "threat-model"
    response = JsonResponse(document, json_dumps_params={"indent": 2})
    response["Content-Disposition"] = (
        f'attachment; filename="{safe_name}-cyclonedx-tm-bom.cdx.json"'
    )
    return response


# What some actions take and answer, for the API schema.
NEW_MAIN_PARAMETER = OpenApiParameter(
    "new_main", int, description="The next main model, when this was the main one"
)
NEW_MAIN = inline_serializer(
    "NewMainModel", {"new_main": serializers.IntegerField(required=False)}
)
MAIN_STATE = inline_serializer(
    "MainModelState",
    {"id": serializers.IntegerField(), "is_main": serializers.BooleanField()},
)
RELATIONSHIP = inline_serializer(
    "ReferencedModel",
    {
        "target_model_id": serializers.IntegerField(),
        "relation_type": serializers.ChoiceField(
            choices=ThreatModelRelationship.RelationType.choices, required=False
        ),
    },
)
THREAT_TO_LINK = inline_serializer(
    "ThreatToLink", {"threat_id": serializers.IntegerField()}
)


@extend_schema_view(
    list=extend_schema(parameters=[OpenApiParameter("include_retired", bool)])
)
class ThreatModelViewSet(viewsets.ModelViewSet):
    """ViewSet for ThreatModel CRUD operations."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = ThreatModel.objects.none()
    permission_classes = [IsAuthenticated, HasItemAccess]
    # A retired model is read-only, except for these.
    retired_actions = ("bring_back", "destroy")
    filter_backends = [
        DjangoFilterBackend,
        filters.SearchFilter,
        filters.OrderingFilter,
    ]
    filterset_fields = ["portfolio_item", "is_main"]
    search_fields = ["name", "description"]
    ordering_fields = ["name", "created_at", "updated_at"]
    ordering = ["-updated_at"]

    def get_queryset(self):
        """The threat models of every portfolio item the caller can read.

        Who may read what is `ThreatModelQuerySet.visible_to`, which the MCP endpoint
        calls as well — it has no request and no permission classes, so the rule has to
        live somewhere both can reach.
        """
        queryset = ThreatModel.objects.visible_to(self.request.user)
        if self.action == "list":
            queryset = queryset.for_listing()
            if self.request.query_params.get("include_retired") != "true":
                queryset = queryset.in_use()
        else:
            queryset = queryset.select_related(
                "created_by", "retired_by", "portfolio_item__organization"
            )
        return queryset

    def get_serializer_class(self):
        """Return appropriate serializer based on action."""
        if self.action == "list":
            return ThreatModelListSerializer
        elif self.action == "create":
            return ThreatModelCreateSerializer
        return ThreatModelSerializer

    @transaction.atomic
    def perform_create(self, serializer):
        threat_model = serializer.save(created_by=self.request.user)
        log_change(threat_model.pk, actor_of(self.request), "created the threat model")

    @transaction.atomic
    def perform_update(self, serializer):
        before = {
            name: getattr(serializer.instance, name)
            for name in serializer.validated_data
        }
        threat_model = serializer.save()
        if any(getattr(threat_model, name) != value for name, value in before.items()):
            mark_edited(threat_model.pk)

    @extend_schema(parameters=[NEW_MAIN_PARAMETER], responses={200: dict})
    def destroy(self, request, *args, **kwargs):
        """The portfolio item keeps every control. ``new_main`` picks the next
        main model when this was the main one of several."""
        left = lifecycle.delete_model(
            self.get_object(),
            actor_of(request),
            new_main_id=self._new_main(request),
        )
        return Response({"requirements_left_open": left})

    @staticmethod
    def _new_main(request):
        return request.data.get("new_main") or request.query_params.get("new_main")

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def delete_preview(self, request, pk=None):
        """What deleting this threat model takes with it, and whether it can go."""
        from apps.controls.models import Control
        from apps.threats.models import InstanceThreat

        threat_model = self.get_object()
        others = (
            ThreatModel.objects.in_use()
            .filter(portfolio_item_id=threat_model.portfolio_item_id)
            .exclude(pk=threat_model.pk)
        )
        return Response(
            {
                "threat_model": {"id": threat_model.pk, "name": threat_model.name},
                "can_be_deleted": lifecycle.may_delete(threat_model, actor_of(request)),
                "signed_versions": lifecycle.signed_versions(threat_model).count(),
                "diagrams": list(threat_model.dfds.values_list("name", flat=True)),
                "components": threat_model.components.count(),
                "flows": threat_model.flows.count(),
                "threats": InstanceThreat.objects.filter(
                    threat_model=threat_model
                ).count(),
                "controls_that_stay": Control.objects.filter(
                    threat_links__threat__threat_model=threat_model
                )
                .distinct()
                .count(),
                "new_main_choices": [
                    {"id": other.pk, "name": other.name} for other in others
                ]
                if threat_model.is_main
                else [],
            }
        )

    @extend_schema(
        request=NEW_MAIN,
        parameters=[NEW_MAIN_PARAMETER],
        responses=dict,
    )
    @action(detail=True, methods=["post"])
    def retire(self, request, pk=None):
        """Read-only from now on, and its threats count nowhere."""
        left = lifecycle.retire(
            self.get_object(),
            actor_of(request),
            new_main_id=self._new_main(request),
        )
        return Response({"requirements_left_open": left})

    @extend_schema(request=None, responses=MAIN_STATE)
    @action(detail=True, methods=["post"], url_path="bring-back")
    def bring_back(self, request, pk=None):
        threat_model = self.get_object()
        lifecycle.bring_back(threat_model, actor_of(request))
        return Response({"id": threat_model.pk, "is_main": threat_model.is_main})

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        """The figures and "Needs attention" of the Overview tab."""
        return Response(build_overview(self.get_object()))

    @extend_schema(responses=ThreatModelChangeSerializer(many=True), filters=False)
    @action(detail=True, methods=["get"])
    def changes(self, request, pk=None):
        """The change log, newest first, with its notes."""
        changes = ThreatModelChange.objects.filter(
            threat_model=self.get_object()
        ).select_related("actor")
        page = self.paginate_queryset(changes)
        return self.get_paginated_response(
            ThreatModelChangeSerializer(page, many=True).data
        )

    @extend_schema(
        request=inline_serializer("ChangeNote", {"note": serializers.CharField()}),
        responses={201: ThreatModelChangeSerializer},
    )
    @action(detail=True, methods=["post"])
    def notes(self, request, pk=None):
        """Name the changes since the last note, such as "PR 482: refund export"."""
        threat_model = self.get_object()
        text = request.data.get("note")
        if not isinstance(text, str) or not text.strip():
            raise ValidationError({"note": "Write a few words."})
        note = log_change(
            threat_model.pk,
            actor_of(request),
            text.strip(),
            kind=ThreatModelChange.Kind.NOTE,
        )
        return Response(
            ThreatModelChangeSerializer(note).data, status=status.HTTP_201_CREATED
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"], url_path="before-signing")
    def before_signing(self, request, pk=None):
        """What changed since the last version, what is listed, what blocks."""
        return Response(versions.before_signing(self.get_object()))

    @extend_schema(
        request=SigningSerializer, responses={201: ThreatModelVersionSerializer}
    )
    @action(detail=True, methods=["post"])
    def attest(self, request, pk=None):
        """Freeze the working copy as the next version. Only in the browser."""
        return self._sign(request, versions.attest)

    @extend_schema(
        request=SigningSerializer, responses={201: ThreatModelVersionSerializer}
    )
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        """Freeze a copy for approval, where the organization asks for it."""
        return self._sign(request, versions.submit)

    def _sign(self, request, sign):
        threat_model = self.get_object()
        given = SigningSerializer(data=request.data)
        given.is_valid(raise_exception=True)
        version = sign(
            threat_model, actor_of(request), note=given.validated_data["note"]
        )
        return Response(
            ThreatModelVersionSerializer(version).data, status=status.HTTP_201_CREATED
        )

    @staticmethod
    def _relation_type_from(request):
        """The ``relation_type`` of a relationship request (default
        ``related_to``), or ``None`` when the value is not a known type."""
        relation_type = request.data.get(
            "relation_type", ThreatModelRelationship.RelationType.RELATED_TO
        )
        if relation_type not in RELATION_TYPES:
            return None
        return relation_type

    @extend_schema(request=RELATIONSHIP, responses=dict)
    @action(detail=True, methods=["post"])
    def add_referenced_model(self, request, pk=None):
        """Add a relationship from this model to ``target_model_id`` of type
        ``relation_type`` (plan J15). The rules live in ``relationships.py``."""
        threat_model = self.get_object()
        target_model_id = id_from(request.data, "target_model_id")

        if not target_model_id:
            return Response(
                {"error": "target_model_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        relation_type = self._relation_type_from(request)
        if relation_type is None:
            return Response(
                {"error": "relation_type must be one of " + ", ".join(RELATION_TYPES)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if str(target_model_id) == str(threat_model.id):
            return Response(
                {"error": "A threat model cannot reference itself"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            target_model = ThreatModel.objects.visible_to(request.user).get(
                id=target_model_id
            )
        except ThreatModel.DoesNotExist:
            return Response(
                {"error": "Target threat model not found"},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            relationship, created = add_relationship(
                threat_model, target_model, relation_type
            )
        except RelationshipError as error:
            return Response({"error": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        if created:
            mark_edited(threat_model.pk)
        return Response(
            {
                "status": "reference added",
                "created": created,
                "relationship": relationship_payload(relationship, threat_model),
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(request=RELATIONSHIP, responses=dict)
    @action(detail=True, methods=["post"])
    def remove_referenced_model(self, request, pk=None):
        """Remove exactly the relationship ``this relation_type target``."""
        threat_model = self.get_object()
        target_model_id = id_from(request.data, "target_model_id")

        if not target_model_id:
            return Response(
                {"error": "target_model_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        relation_type = self._relation_type_from(request)
        if relation_type is None:
            return Response(
                {"error": "relation_type must be one of " + ", ".join(RELATION_TYPES)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        deleted = remove_relationship(threat_model, target_model_id, relation_type)

        if deleted:
            mark_edited(threat_model.pk)
            return Response({"status": "reference removed"}, status=status.HTTP_200_OK)
        return Response(
            {"error": "Reference not found"},
            status=status.HTTP_404_NOT_FOUND,
        )

    @extend_schema(request=None, responses=MAIN_STATE)
    @action(detail=True, methods=["post"], url_path="make-main")
    def make_main(self, request, pk=None):
        """Mark this model as Main: Portfolio shows the status of the main one."""
        threat_model = self.get_object()
        lifecycle.make_main(threat_model)
        return Response({"id": threat_model.pk, "is_main": True})

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def threats(self, request, pk=None):
        """Every threat of this model with its countermeasures.

        Built by ``analysis_service.build_threat_analysis``.
        """
        from .analysis_service import build_threat_analysis

        threat_model = self.get_object()
        return Response(
            build_threat_analysis(threat_model, self.get_serializer_context())
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def report(self, request, pk=None):
        """The report of the working copy."""
        threat_model = self.get_object()
        return Response(
            build_report(versions.working_document(threat_model), threat_model)
        )

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "portfolio_item",
                int,
                description="Where to import into, when the body is the document",
            )
        ],
        request={
            "multipart/form-data": inline_serializer(
                "ImportThreatModel",
                {
                    "file": serializers.FileField(),
                    "portfolio_item": serializers.IntegerField(),
                },
            ),
            "application/json": OpenApiTypes.OBJECT,
        },
        responses={201: dict},
    )
    @action(
        detail=False,
        methods=["post"],
        url_path="import/cyclonedx",
        parser_classes=[MultiPartParser, JSONParser],
    )
    def import_cyclonedx(self, request):
        """Import a CycloneDX 2.0 TM-BOM JSON file as a new threat model."""
        from .tmbom import TmBomImportError, import_document

        portfolio_item_id = request.data.get(
            "portfolio_item"
        ) or request.query_params.get("portfolio_item")
        portfolio_item = (
            PortfolioItem.objects.filter(pk=portfolio_item_id).first()
            if str(portfolio_item_id or "").isdecimal()
            else None
        )
        if portfolio_item is None:
            raise ValidationError(
                {"portfolio_item": "Choose the portfolio item to import into."}
            )
        require_level(
            request.user, Area.THREAT_MODELS, portfolio_item.pk, AccessLevel.WRITE
        )

        if "file" in request.FILES:
            uploaded_file = request.FILES["file"]
            if uploaded_file.size > IMPORT_MAX_BYTES:
                raise ValidationError({"file": "The file is larger than 50 MB."})
            try:
                json_data = json.loads(uploaded_file.read().decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError, RecursionError):
                return Response(
                    {
                        "detail": (
                            "Could not parse the uploaded file as JSON. "
                            "Check that it is a valid JSON file and try again."
                        ),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif request.content_type and "json" in request.content_type:
            json_data = request.data
        else:
            return Response(
                {
                    "detail": "Provide a JSON file upload (field: 'file') or a JSON body."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            threat_model, summary = import_document(
                json_data, portfolio_item, actor_of(request)
            )
        except (TmBomImportError, ValidationError) as e:
            detail = str(e)
            if hasattr(e, "detail"):
                detail = (
                    e.detail.get("detail", str(e.detail))
                    if isinstance(e.detail, dict)
                    else str(e.detail)
                )
            return Response(
                {"detail": detail},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            logger.exception("Unexpected error during CycloneDX import")
            return Response(
                {
                    "detail": (
                        "An unexpected error occurred during import. "
                        "This is likely a bug. Please try again or contact support."
                    ),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {
                "threat_model": {
                    "id": str(threat_model.id),
                    "name": threat_model.name,
                },
                "summary": summary,
            },
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"], url_path="export/cyclonedx")
    def export_cyclonedx(self, request, pk=None):
        """Export a threat model as CycloneDX 2.0 TM-BOM JSON.

        What the export had to leave out (stale refs in kept content, K2) is
        listed in the ``X-Export-Warnings`` header as a JSON array, so the
        download stays the document itself (R17).
        """
        from .tmbom import export_threat_model

        threat_model = self.get_object()
        warnings: list[str] = []
        response = _download(
            export_threat_model(threat_model, warnings), threat_model.name
        )
        response["X-Export-Warnings"] = json.dumps(warnings, ensure_ascii=True)
        return response


class ThreatModelReferenceImageViewSet(
    MarksEditsMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    """Whiteboard photos and other pictures of a threat model."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = ThreatModelReferenceImage.objects.none()
    permission_classes = [IsAuthenticated, HasItemAccess]
    serializer_class = ThreatModelReferenceImageSerializer

    def get_queryset(self):
        """The images of models the caller can read."""
        images = ThreatModelReferenceImage.objects.filter(
            threat_model__in=ThreatModel.objects.visible_to(self.request.user)
        ).select_related("threat_model", "uploaded_by")
        threat_model_id = self.kwargs.get("threat_model_pk")
        return (
            images.filter(threat_model_id=threat_model_id)
            if threat_model_id
            else images
        )

    @extend_schema(responses={(200, "image/*"): bytes})
    @action(detail=True, methods=["get"])
    def file(self, request, pk=None, threat_model_pk=None):
        """The picture itself. There is no public address for it."""
        row = self.get_object()
        try:
            opened = row.image.open("rb")
        except FileNotFoundError as error:
            raise NotFound("The picture is missing on the server.") from error
        response = FileResponse(opened, content_type=content_type_of(row.image.name))
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, max-age=3600"
        return response

    @extend_schema(
        request={"multipart/form-data": ThreatModelReferenceImageUploadSerializer},
        responses={201: ThreatModelReferenceImageSerializer},
    )
    @action(detail=False, methods=["post"], url_path="upload")
    def upload_for_threat_model(self, request, threat_model_pk=None):
        """Upload a reference image for a specific threat model."""
        threat_model = get_object_or_404(
            ThreatModel.objects.visible_to(request.user), pk=threat_model_pk or 0
        )
        self.check_object_permissions(request, threat_model)
        serializer = ThreatModelReferenceImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            image = serializer.save(threat_model=threat_model, uploaded_by=request.user)
            mark_edited(image.threat_model_id)
        return Response(self.get_serializer(image).data, status=status.HTTP_201_CREATED)


class _ThreatModelNestedViewSet(viewsets.ModelViewSet):
    """Rows nested under ``/api/threat-models/{id}/``, for models the person can
    read. The serializer gets the model as ``threat_model``."""

    permission_classes = [IsAuthenticated, HasItemAccess]
    pagination_class = None

    @cached_property
    def threat_model(self):
        threat_model = (
            ThreatModel.objects.visible_to(self.request.user)
            .filter(id=self.kwargs["threat_model_pk"])
            .first()
        )
        if threat_model is None:
            raise NotFound()
        return threat_model

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if "threat_model_pk" in self.kwargs:
            context["threat_model"] = self.threat_model
        return context

    def parents_of_new_row(self, serializer) -> dict:
        return {}

    def perform_create(self, serializer):
        self.check_object_permissions(self.request, self.threat_model)
        serializer.save(**self.parents_of_new_row(serializer))


class _EditedNestedViewSet(MarksEditsMixin, _ThreatModelNestedViewSet):
    """The same, and its creates, edits and deletes count as edits of the model."""


class OutOfScopeItemViewSet(_EditedNestedViewSet):
    """What the threat model leaves out, and why."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = OutOfScopeItem.objects.none()
    serializer_class = OutOfScopeItemSerializer

    def get_queryset(self):
        return OutOfScopeItem.objects.filter(
            blueprint__threat_model=self.threat_model
        ).select_related("blueprint")

    def parents_of_new_row(self, serializer):
        if serializer.validated_data.get("blueprint"):
            return {}
        return {"blueprint": self.threat_model.default_blueprint}


class AssumptionViewSet(_EditedNestedViewSet):
    """``/api/threat-models/{id}/assumptions/``; filter ``blueprint``."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Assumption.objects.none()
    serializer_class = AssumptionSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["blueprint", "validity", "topic"]

    def get_queryset(self):
        return (
            Assumption.objects.filter(blueprint__threat_model=self.threat_model)
            .select_related("owner", "blueprint")
            .prefetch_related("component_links__component")
        )


_TARGET_PREFETCH = (
    "target_links__component",
    "target_links__flow__source_component",
    "target_links__flow__dest_component",
)


class UseCaseViewSet(_EditedNestedViewSet):
    """``/api/threat-models/{id}/use-cases/``: create, read, update, delete."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = UseCase.objects.none()
    serializer_class = UseCaseSerializer

    def get_queryset(self):
        return (
            UseCase.objects.filter(threat_model=self.threat_model)
            .annotate(abuse_case_count=Count("abuse_case_links", distinct=True))
            .prefetch_related(
                *_TARGET_PREFETCH, "business_objective_links__business_objective"
            )
        )


class AbuseCaseViewSet(_EditedNestedViewSet):
    """``/api/threat-models/{id}/abuse-cases/``: create, read, update, delete."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = AbuseCase.objects.none()
    serializer_class = AbuseCaseSerializer

    def get_queryset(self):
        return (
            AbuseCase.objects.filter(threat_model=self.threat_model)
            .select_related("abuser")
            .prefetch_related(
                *_TARGET_PREFETCH,
                "use_case_links__use_case",
                "threat_links__threat",
            )
        )

    def _threat_for_link(self, abuse_case):
        from apps.threats.models import InstanceThreat

        threat_id = self.request.data.get("threat_id")
        if not isinstance(threat_id, int) or isinstance(threat_id, bool):
            raise ValidationError({"threat_id": "A threat id is required."})
        return resolve_in_model(
            abuse_case.threat_model,
            "threat_id",
            [threat_id],
            InstanceThreat.objects.filter(threat_model=abuse_case.threat_model),
        )[0]

    def _linked_reply(self, abuse_case):
        return Response(
            self.get_serializer(self.get_queryset().get(pk=abuse_case.pk)).data
        )

    @extend_schema(request=THREAT_TO_LINK, responses=AbuseCaseSerializer)
    @action(detail=True, methods=["post"], url_path="link-threat")
    def link_threat(self, request, threat_model_pk=None, pk=None):
        """Add one threat to the abuse case, keeping the others. Linking a
        threat that is already linked changes nothing."""
        from .use_cases import link_threat_to_abuse_cases

        abuse_case = self.get_object()
        link_threat_to_abuse_cases(self._threat_for_link(abuse_case), [abuse_case])
        return self._linked_reply(abuse_case)

    @extend_schema(request=THREAT_TO_LINK, responses=AbuseCaseSerializer)
    @action(detail=True, methods=["post"], url_path="unlink-threat")
    def unlink_threat(self, request, threat_model_pk=None, pk=None):
        """Remove one threat from the abuse case, keeping the others."""
        abuse_case = self.get_object()
        abuse_case.threat_links.filter(
            threat=self._threat_for_link(abuse_case)
        ).delete()
        return self._linked_reply(abuse_case)


class BlueprintViewSet(_EditedNestedViewSet):
    """Blueprint CRUD, nested under a threat model.

    A model always keeps at least one blueprint. `delete_preview` says what a
    delete would take with it, since every structural row of the blueprint
    cascades and the threats on those rows go too.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Blueprint.objects.none()
    serializer_class = BlueprintSerializer

    def get_queryset(self):
        return Blueprint.objects.filter(
            threat_model_id=self.kwargs["threat_model_pk"],
            threat_model__in=ThreatModel.objects.visible_to(self.request.user),
        ).select_related("threat_model")

    def parents_of_new_row(self, serializer):
        return {"threat_model": self.threat_model}

    @extend_schema(responses={200: dict})
    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        """Names the threats that go with it, and what they leave behind."""
        from apps.threats.services import before_deleting_rows

        blueprint = self.get_object()
        if not self.threat_model.blueprints.exclude(pk=blueprint.pk).exists():
            raise ValidationError("A threat model keeps at least one blueprint.")
        told = before_deleting_rows(
            self.threat_model.pk,
            actor_of(request),
            component_ids=blueprint.components.values_list("id", flat=True),
            flow_ids=blueprint.flows.values_list("id", flat=True),
            zone_ids=blueprint.zones.values_list("id", flat=True),
            boundary_ids=blueprint.boundaries.values_list("id", flat=True),
        )
        self.perform_destroy(blueprint)
        return Response(told)

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def delete_preview(self, request, threat_model_pk=None, pk=None):
        """Counts of what deleting this blueprint removes ."""
        from apps.threats.models import InstanceThreatTarget

        blueprint = self.get_object()
        # Rows refuse cross-blueprint references, so a target is in this
        # blueprint exactly when its row is.
        in_blueprint = (
            Q(component__blueprint=blueprint)
            | Q(flow__blueprint=blueprint)
            | Q(zone__blueprint=blueprint)
            | Q(boundary__blueprint=blueprint)
        )
        touched = set(
            InstanceThreatTarget.objects.filter(
                in_blueprint, threat__threat_model_id=blueprint.threat_model_id
            ).values_list("threat_id", flat=True)
        )
        # A scenario with a target outside the blueprint survives and only
        # loses the targets inside it; the rest go with the blueprint.
        staying = set(
            InstanceThreatTarget.objects.filter(threat_id__in=touched)
            .exclude(in_blueprint)
            .values_list("threat_id", flat=True)
        )
        return Response(
            {
                "blueprint": {"id": blueprint.id, "name": blueprint.name},
                "is_last": not Blueprint.objects.filter(
                    threat_model_id=blueprint.threat_model_id
                )
                .exclude(id=blueprint.id)
                .exists(),
                "components": blueprint.components.count(),
                "flows": blueprint.flows.count(),
                "zones": blueprint.zones.count(),
                "boundaries": blueprint.boundaries.count(),
                "diagrams": blueprint.dfds.count(),
                "data_assets": blueprint.data_assets.count(),
                "out_of_scope_items": blueprint.out_of_scope_items.count(),
                "assumptions": blueprint.assumptions.count(),
                "threats_deleted": len(touched - staying),
                "threats_losing_targets": len(touched & staying),
            }
        )


class ThreatModelVersionViewSet(viewsets.ReadOnlyModelViewSet):
    """``/api/threat-models/{id}/versions/``: read, approve, review, compare.

    Signed versions are addressed by their number, as in
    ``/threat-models/42/versions/3``; a copy that waits for approval by ``review``.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = ThreatModelVersion.objects.none()
    serializer_class = ThreatModelVersionSerializer
    permission_classes = [IsAuthenticated, HasItemAccess]
    pagination_class = None
    lookup_field = "number"
    lookup_value_regex = r"\d+|review"
    approve_actions = ("approve", "request_changes", "reviews")
    # Its versions and reviews can still be opened, and reviewed.
    retired_actions = ("reviews",)

    def get_queryset(self):
        rows = (
            ThreatModelVersion.objects.filter(
                threat_model_id=self.kwargs["threat_model_pk"],
                threat_model__in=ThreatModel.objects.visible_to(self.request.user),
            )
            .select_related("threat_model", "signed_by", "submitted_by")
            .prefetch_related("reviews__reviewer")
        )
        return rows.defer("document") if self.action == "list" else rows

    def get_object(self):
        if self.kwargs["number"] != "review":
            return super().get_object()
        version = self.get_queryset().filter(state="in-review").first()
        if version is None:
            raise NotFound("Nothing is in review.")
        self.check_object_permissions(self.request, version)
        return version

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"], url_path="export/cyclonedx")
    def export_cyclonedx(self, request, threat_model_pk=None, number=None):
        """The frozen document, exactly as it was signed."""
        version = self.get_object()
        return _download(
            version.document,
            f"{version.threat_model.name}-v{version.number or 'review'}",
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def report(self, request, threat_model_pk=None, number=None):
        """The report of this version: only what is frozen in it, with the status
        of its controls today."""
        version = self.get_object()
        return Response(build_report(version.document, version.threat_model, version))

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "with", int, description="Up to this version, not the working copy"
            )
        ],
        responses=dict,
    )
    @action(detail=True, methods=["get"])
    def compare(self, request, threat_model_pk=None, number=None):
        """What changed since this version: up to ``?with=3``, or to the working
        copy."""
        version = self.get_object()
        wanted = request.query_params.get("with", "")
        other = None
        if wanted:
            other = get_object_or_404(
                self.get_queryset(), number=wanted if wanted.isdecimal() else 0
            )
        return Response(versions.compare_with(version, other))

    @extend_schema(request=ReviewSerializer, responses=ThreatModelVersionSerializer)
    @action(detail=True, methods=["post"])
    def approve(self, request, threat_model_pk=None, number=None):
        given = ReviewSerializer(data=request.data)
        given.is_valid(raise_exception=True)
        version = versions.approve(
            self.get_object(),
            actor_of(request),
            override_reason=given.validated_data["override_reason"],
            comment=given.validated_data["comment"],
        )
        return Response(self.get_serializer(version).data)

    @extend_schema(request=ReviewSerializer, responses=ThreatModelVersionSerializer)
    @action(detail=True, methods=["post"], url_path="request-changes")
    def request_changes(self, request, threat_model_pk=None, number=None):
        given = ReviewSerializer(data=request.data)
        given.is_valid(raise_exception=True)
        version = versions.request_changes(
            self.get_object(), actor_of(request), given.validated_data["comment"]
        )
        return Response(self.get_serializer(version).data)

    @extend_schema(
        request=ReviewSerializer, responses={201: ThreatModelVersionSerializer}
    )
    @action(detail=True, methods=["post"])
    def reviews(self, request, threat_model_pk=None, number=None):
        """ "Mark reviewed": no concerns, or changes suggested with a comment."""
        given = ReviewSerializer(data=request.data)
        given.is_valid(raise_exception=True)
        version = self.get_object()
        versions.mark_reviewed(
            version,
            actor_of(request),
            given.validated_data["kind"],
            given.validated_data["comment"],
        )
        return Response(
            self.get_serializer(self.get_object()).data,
            status=status.HTTP_201_CREATED,
        )
