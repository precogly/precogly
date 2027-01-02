"""
Views for packs app.
"""

from typing import assert_never

from django.db import transaction
from django.db.models import ProtectedError, RestrictedError
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import (
    OpenApiParameter,
    extend_schema,
    inline_serializer,
)
from rest_framework import filters, mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.compliance.models import ItemFramework, StandardRequirement
from apps.core.params import id_from
from apps.core.permissions import IsAdmin, SignedInAndNoAppWrites
from apps.organizations.access import is_admin, levels_by_item
from apps.organizations.managing import ManagesAccess
from apps.organizations.trees import ids_above
from apps.systems.models import ComponentLibrary, PortfolioItem
from apps.threats.models import CountermeasureLibrary, ThreatLibrary

from .catalog import CatalogPackError, catalog_source
from .importing import (
    DependencyImportStatus,
    import_pack_with_dependencies,
    waiting_framework_mappings,
)
from .models import ItemPack, LibraryPack
from .placement import (
    framework_size,
    lock_and_check_may_set,
    pack_uses,
    remove_from_item,
    set_framework,
    set_pack,
    what_removing_does,
)
from .serializers import (
    ByHandComponentSerializer,
    ByHandCountermeasureSerializer,
    ByHandRequirementSerializer,
    ByHandThreatSerializer,
    ItemFrameworkSerializer,
    ItemPackSerializer,
    LibraryPackDetailSerializer,
    LibraryPackListSerializer,
    PackToApplySerializer,
    PackUploadSerializer,
)
from .services import (
    ValidationResult,
    discover_available_packs,
    get_pack_preview_from_database,
    get_pack_preview_from_source,
    open_pack,
    validate_pack,
)
from .uploads import import_upload, preview_upload


class LibraryPackViewSet(viewsets.ReadOnlyModelViewSet):
    """
    ViewSet for browsing and installing library packs.

    Everyone reads. Admins and OU admins import from the catalog. Uploading and
    removing need the Admin setting.
    """

    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [
        DjangoFilterBackend,
        filters.SearchFilter,
        filters.OrderingFilter,
    ]
    filterset_fields = ["pack_type"]
    search_fields = ["name", "description", "author"]
    ordering_fields = ["name", "created_at"]
    ordering = ["name"]

    queryset = LibraryPack.objects.all()

    def get_serializer_class(self):
        """Return appropriate serializer."""
        if self.action == "list":
            return LibraryPackListSerializer
        return LibraryPackDetailSerializer

    @extend_schema(responses=dict, filters=False)
    @action(detail=False, methods=["get"])
    def available_from_source(self, request):
        """
        List packs that can be imported: bundled or catalog.

        Bundled packs are the demo packs on this server's disk. Catalog packs
        come from the pack catalog (settings.PACK_CATALOG_URL); listing them
        downloads only catalog.json. Each pack has a `source` of "bundled" or
        "catalog" and says whether it is in the database and if the versions
        differ. `catalog_enabled` is false when the catalog is turned off,
        `catalog_available` false when it could not be fetched, and
        `catalog_release` names the release listed.
        """
        packs, catalog_result = discover_available_packs()
        source = catalog_source(release=catalog_result.release)
        return Response(
            {
                "catalog_enabled": catalog_result.enabled,
                "catalog_available": catalog_result.available,
                "catalog_release": catalog_result.release,
                # Where the catalog packs come from: "precogly/library-packs"
                # with links to the release and its packs folder, or the host
                # of a self-hosted catalog with no links.
                "catalog_source_name": source.name if source else "",
                "catalog_release_url": source.release_url if source else "",
                "catalog_packs_url": source.packs_url if source else "",
                "packs": [p.to_dict() for p in packs],
                "total": len(packs),
                "in_database": sum(1 for p in packs if p.is_in_database),
                "needs_update": sum(1 for p in packs if p.is_newer),
            }
        )

    @extend_schema(
        request=inline_serializer(
            "ImportPack",
            {
                "slug": serializers.CharField(),
                "also_import": serializers.ListField(
                    child=serializers.CharField(), required=False
                ),
                "skip_validation": serializers.BooleanField(
                    required=False, help_text="Import although there are warnings"
                ),
            },
        ),
        responses={201: dict, 422: dict},
    )
    @action(
        detail=False,
        methods=["post"],
        permission_classes=[IsAuthenticated, ManagesAccess],
    )
    def import_single(self, request):
        """
        Import a bundled or catalog pack by slug, the packs it needs first.

        `also_import` names the taxonomy and requirement packs to bring along,
        out of those the pack links to. The others can be imported later, and
        their links switch on then:
        {"slug": "aws", "also_import": ["stride-taxonomy", "owasp-asvs"]}

        "Import anyway" applies only to the requested pack. When another one
        fails, the response is 400 (or 502 when a download failed) with
        `failed_dependency`, `dependencies_imported` and `not_imported`, and the
        requested pack is not imported.
        """
        slug = request.data.get("slug")
        also_import = request.data.get("also_import") or []
        if not isinstance(also_import, list) or not all(
            isinstance(chosen, str) for chosen in also_import
        ):
            raise ValidationError({"also_import": "Give a list of pack slugs."})
        # "Import anyway" accepts warnings only; errors always refuse (S2).
        accept_warnings = bool(request.data.get("skip_validation", False))

        if not slug:
            return Response(
                {"error": "Pack slug is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        outcome = import_pack_with_dependencies(
            slug,
            also_import=also_import,
            accept_warnings=accept_warnings,
        )
        progress = {
            "dependencies_imported": outcome.dependencies_imported,
        }
        if outcome.status != DependencyImportStatus.IMPORTED:
            progress["not_imported"] = outcome.not_imported

        match outcome.status:
            case DependencyImportStatus.NOT_FOUND:
                return Response(
                    {"error": outcome.message}, status=status.HTTP_404_NOT_FOUND
                )
            case DependencyImportStatus.CYCLE | DependencyImportStatus.NOT_LINKED:
                return Response(
                    {"error": outcome.message}, status=status.HTTP_400_BAD_REQUEST
                )
            case DependencyImportStatus.DOWNLOAD_FAILED:
                return Response(
                    {
                        "error": outcome.message,
                        "failed_dependency": outcome.failed_dependency,
                        **progress,
                    },
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            case DependencyImportStatus.DEPENDENCY_FAILED:
                # Never 422: "Import anyway" must not be offered for a dependency.
                # `validation` only when the dependency failed validation; when
                # it validated but its import failed, the import's own message
                # goes in `error`, since the page reads `validation` as a
                # validation result.
                failed_validation = isinstance(outcome.result, ValidationResult)
                error_message = outcome.message
                if not failed_validation and outcome.result.message:
                    error_message = f"{outcome.message} {outcome.result.message}"
                return Response(
                    {
                        "error": error_message,
                        "failed_dependency": outcome.failed_dependency,
                        "validation": outcome.result.to_dict()
                        if failed_validation
                        else None,
                        **progress,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            case DependencyImportStatus.REQUESTED_FAILED:
                result = outcome.result
                if isinstance(result, ValidationResult) and result.success:
                    # Warnings only: 422 so the page can offer "Import anyway".
                    return Response({**result.to_dict(), **progress}, status=422)
                # Validation errors, or an import that failed: refused.
                return Response(
                    {**result.to_dict(), **progress},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            case DependencyImportStatus.IMPORTED:
                # They apply to nothing until someone says where.
                imported_pack = LibraryPack.objects.get(pk=outcome.result.pack_id)
                chosen_packs = [LibraryPack.objects.newest(s) for s in also_import]
                return Response(
                    {
                        **outcome.result.to_dict(),
                        **progress,
                        "waiting_frameworks": waiting_framework_mappings(imported_pack),
                        "to_apply": [
                            PackToApplySerializer(pack).data
                            for pack in [imported_pack, *filter(None, chosen_packs)]
                        ],
                    },
                    status=status.HTTP_201_CREATED,
                )
            case _:
                assert_never(outcome.status)

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def preview(self, request, pk=None):
        """Everything in an imported version of a pack."""
        return Response(get_pack_preview_from_database(self.get_object()))

    @extend_schema(
        parameters=[OpenApiParameter("path", str, required=True)],
        responses=dict,
        filters=False,
    )
    @action(detail=False, methods=["get"])
    def preview_from_source(self, request):
        """
        Get full pack contents for preview (bundled or catalog packs by path).

        Query parameters:
            path: The pack's path as the pack list gives it
                  (e.g. "demo-component-libraries/demo-aws", "component-libraries/azure")

        Returns pack metadata along with all components, threats, and
        countermeasures. A catalog pack is downloaded for the request; 502 when
        that fails.
        """
        pack_path = request.query_params.get("path")

        if not pack_path:
            return Response(
                {"error": "Pack path is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            preview_data = get_pack_preview_from_source(pack_path)
        except CatalogPackError as error:
            return _download_failed(error)

        if not preview_data:
            return Response(
                {
                    "error": f"Pack at '{pack_path}' not found among bundled or catalog packs"
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(preview_data)

    @extend_schema(
        request=inline_serializer("ValidatePack", {"slug": serializers.CharField()}),
        responses=dict,
    )
    @action(
        detail=False,
        methods=["post"],
        permission_classes=[IsAuthenticated, ManagesAccess],
    )
    def validate(self, request):
        """
        Validate a bundled or catalog pack's references without importing (dry-run).

        Provide the pack slug in the request body:
        {"slug": "aws-technologies"}

        Returns validation results including any reference errors, plus
        `pending_dependencies`: dependencies that are listed but not imported
        yet, which import brings in first. 502 when a catalog download fails.
        """
        slug = request.data.get("slug")

        if not slug:
            return Response(
                {"error": "Pack slug is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # The whole list, not one lookup: pending_dependencies below needs it.
        packs, _ = discover_available_packs()
        pack_info = next((listed for listed in packs if listed.slug == slug), None)
        if not pack_info:
            return Response(
                {"error": f"Pack '{slug}' not found among bundled or catalog packs"},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            with open_pack(pack_info) as pack_dir:
                result = validate_pack(pack_dir)
        except CatalogPackError as error:
            return _download_failed(error)

        # A catalog pack's catalog dependencies are on neither disk nor in the
        # database until imported, so validate_pack reports them as not found.
        # Import brings them in first; this list lets the page say so.
        listed_slugs = {listed.slug for listed in packs}
        response_body = result.to_dict()
        response_body["pending_dependencies"] = [
            dependency["slug"]
            for dependency in pack_info.depends_on
            if dependency["slug"] in listed_slugs and not dependency["is_imported"]
        ]
        return Response(response_body)

    @extend_schema(
        parameters=[
            OpenApiParameter("dry_run", bool, description="Only say what uses it")
        ],
        responses={200: dict, 409: dict},
    )
    @action(
        detail=True, methods=["delete"], permission_classes=[IsAuthenticated, IsAdmin]
    )
    def unimport(self, request, pk=None):
        """Remove one version of a pack. Refused while anything uses it.

        With ``?dry_run=true`` it only says what uses it.
        """
        pack = self.get_object()
        dry_run = request.query_params.get("dry_run", "false").lower() == "true"
        used_by = (
            ["the entries added by hand"]
            if pack.source == LibraryPack.Source.BY_HAND
            else pack_uses(pack)
        )
        summary = {
            "pack": {
                "id": pack.pk,
                "slug": pack.slug,
                "name": pack.name,
                "version": pack.version,
            },
            "to_delete": LibraryPackListSerializer().get_content_summary(pack),
            "used_by": used_by,
            "dry_run": dry_run,
        }
        if dry_run:
            return Response(summary)
        if used_by:
            return Response(
                {
                    **summary,
                    "error": f"{pack} can't be removed. In use by: "
                    f"{', '.join(used_by)}.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            pack.delete()
        return Response({**summary, "message": f"Removed {pack.name}", "deleted": True})

    @extend_schema(request=PackUploadSerializer, responses=dict)
    @action(
        detail=False, methods=["post"], permission_classes=[IsAuthenticated, IsAdmin]
    )
    def upload(self, request):
        """Look into a ``.tar.gz`` pack, or import it with ``confirm``."""
        sent = PackUploadSerializer(data=request.data)
        sent.is_valid(raise_exception=True)
        uploaded_file = sent.validated_data["file"]
        if not sent.validated_data["confirm"]:
            return Response(preview_upload(uploaded_file))
        result, dependencies = import_upload(
            uploaded_file,
            accept_warnings=sent.validated_data["accept_warnings"],
            also_import=sent.validated_data["also_import"],
        )
        answer = {**result.to_dict(), "dependencies_imported": dependencies}
        if isinstance(result, ValidationResult):
            return Response(answer, status=422 if result.success else 400)
        if not result.success:
            return Response(answer, status=400)
        slugs = [result.pack_slug, *sent.validated_data["also_import"]]
        packs = [LibraryPack.objects.newest(slug) for slug in dict.fromkeys(slugs)]
        answer["to_apply"] = [
            PackToApplySerializer(pack).data for pack in packs if pack is not None
        ]
        return Response(answer, status=201)


class SetOnItemViewSet(
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    """What is set on portfolio items. ``?portfolio_item=`` lists what applies to
    that item, its own and inherited. Posting another version of something the
    item already has switches it.

    Admins change any item, OU admins the items their OUs own. An inherited row
    belongs to the item above, so it is changed there."""

    permission_classes = [SignedInAndNoAppWrites]
    pagination_class = None
    model = None
    joins: tuple[str, ...] = ()

    def get_queryset(self):
        rows = self.model.objects.select_related("portfolio_item", *self.joins)
        user = self.request.user
        reachable = levels_by_item(user)
        wanted = self.request.query_params.get("portfolio_item")
        if wanted:
            if not wanted.isdecimal() or not (
                int(wanted) in reachable or is_admin(user)
            ):
                return rows.none()
            # An inherited row shows even when its item can't be opened.
            return rows.filter(
                portfolio_item_id__in=ids_above(PortfolioItem, int(wanted))
            )
        return rows if is_admin(user) else rows.filter(portfolio_item__in=reachable)

    @transaction.atomic
    def perform_destroy(self, instance):
        lock_and_check_may_set(self.request.user, instance.portfolio_item_id)
        remove_from_item(instance, self.request.user)

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"], url_path="removal-preview")
    def removal_preview(self, request, pk=None):
        """What stops applying when this is taken off its item. Changes nothing."""
        row = self.get_object()
        with transaction.atomic():
            lock_and_check_may_set(request.user, row.portfolio_item_id)
            return Response(what_removing_does(row, request.user))


ITEM_PARAMETER = OpenApiParameter("portfolio_item", int)


@extend_schema(parameters=[ITEM_PARAMETER])
class ItemPackViewSet(SetOnItemViewSet):
    queryset = ItemPack.objects.none()
    model = ItemPack
    joins = ("library_pack",)
    serializer_class = ItemPackSerializer

    @transaction.atomic
    def perform_create(self, serializer):
        item = serializer.validated_data["portfolio_item"]
        serializer.instance = set_pack(
            lock_and_check_may_set(self.request.user, item.pk),
            serializer.validated_data["library_pack"],
            self.request.user,
        )


@extend_schema(parameters=[ITEM_PARAMETER])
class ItemFrameworkViewSet(SetOnItemViewSet):
    queryset = ItemFramework.objects.none()
    model = ItemFramework
    joins = ("framework__source_pack",)
    serializer_class = ItemFrameworkSerializer

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        sent = self.get_serializer(data=request.data)
        sent.is_valid(raise_exception=True)
        chosen = sent.validated_data.get("requirements")
        row, told = set_framework(
            lock_and_check_may_set(
                request.user, sent.validated_data["portfolio_item"].pk
            ),
            sent.validated_data["framework"],
            request.user,
            None if chosen is None else [requirement.pk for requirement in chosen],
        )
        return Response({**self.get_serializer(row).data, **told}, status=201)

    @extend_schema(
        parameters=[OpenApiParameter("requirements", int), ITEM_PARAMETER],
        responses=dict,
    )
    @action(detail=False, methods=["get"])
    def size(self, request):
        """How much setting this many requirements on an item would ask for."""
        item = PortfolioItem.objects.filter(
            pk=id_from(request.query_params, "portfolio_item") or 0
        ).first()
        count = request.query_params.get("requirements", "")
        if item is None or not count.isdecimal():
            raise ValidationError("Give a portfolio item and a number of requirements.")
        return Response(framework_size(item, int(count)))


class ByHandViewSet(viewsets.ModelViewSet):
    """Entries of the organization's own library. Admins only."""

    permission_classes = [IsAuthenticated, IsAdmin]
    pagination_class = None

    def get_queryset(self):
        return self.queryset.filter(source_pack__source=LibraryPack.Source.BY_HAND)

    def perform_destroy(self, instance):
        try:
            with transaction.atomic():
                instance.delete()
        except (ProtectedError, RestrictedError):
            raise ValidationError(
                f"{instance} is in use, so it can't be deleted."
            ) from None


class ByHandComponentViewSet(ByHandViewSet):
    queryset = ComponentLibrary.objects.all()
    serializer_class = ByHandComponentSerializer


class ByHandThreatViewSet(ByHandViewSet):
    queryset = ThreatLibrary.objects.all()
    serializer_class = ByHandThreatSerializer


class ByHandCountermeasureViewSet(ByHandViewSet):
    queryset = CountermeasureLibrary.objects.all()
    serializer_class = ByHandCountermeasureSerializer


class ByHandRequirementViewSet(ByHandViewSet):
    queryset = StandardRequirement.objects.all()
    serializer_class = ByHandRequirementSerializer

    def get_queryset(self):
        return self.queryset.filter(
            framework__source_pack__source=LibraryPack.Source.BY_HAND
        )


def _download_failed(error: CatalogPackError) -> Response:
    """A catalog pack could not be downloaded or failed its checks."""
    return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
