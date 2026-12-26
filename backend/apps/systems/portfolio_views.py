"""The portfolio tree, its types, and which OUs can reach which items."""

from django.db import transaction
from django.db.models import Count
from django.http import JsonResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.controls.decisions import item_of_change
from apps.controls.library_links import link_controls_to_framework
from apps.core.permissions import IsAdmin, IsAdminOrReadOnly
from apps.core.scope import refuse_people_outside
from apps.organizations.access import (
    NOT_FOUND_MESSAGE,
    is_admin,
    levels_by_item,
    people_who_reach,
    record_access_change,
)
from apps.organizations.models import AccessChange, Organization
from apps.organizations.serializers import PersonSerializer
from apps.organizations.views import NodeTypesView, TreeNodeMixin
from apps.packs.placement import check_move_keeps_one_version, frameworks_of_item

from .figures import (
    build_item_overview,
    item_figures,
    main_models,
    shown_figures,
    waiting_for,
)
from .item_report import build_item_report
from .models import OrgUnitAccess, PortfolioItem, PortfolioItemType
from .portfolio_serializers import OrgUnitAccessSerializer, PortfolioItemSerializer


class PortfolioItemTypesView(NodeTypesView):
    """The types of the portfolio tree, in order."""

    type_model = PortfolioItemType
    node_model = PortfolioItem


@extend_schema(
    parameters=[
        OpenApiParameter(
            "manage",
            bool,
            description="For Admins: every item, also those they can't open",
        )
    ]
)
class PortfolioItemViewSet(TreeNodeMixin, viewsets.ModelViewSet):
    """Portfolio items: everyone reads those they can reach, Admins edit them.

    The Admin setting opens Settings, not the items themselves. So an Admin
    who can't reach an item sees it only with ``?manage=true``.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = PortfolioItem.objects.none()
    serializer_class = PortfolioItemSerializer
    permission_classes = [IsAuthenticated, IsAdminOrReadOnly]
    pagination_class = None
    node_model = PortfolioItem

    def _manages(self) -> bool:
        asked = self.request.query_params.get("manage") in ("true", "1")
        return (
            asked or self.request.method not in ("GET", "HEAD", "OPTIONS")
        ) and is_admin(self.request.user)

    def get_queryset(self):
        items = PortfolioItem.objects.select_related(
            "type", "owning_org_unit", "owner"
        ).annotate(threat_model_count=Count("threat_models", distinct=True))
        if self._manages():
            return items
        return items.filter(pk__in=list(levels_by_item(self.request.user)))

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["levels"] = levels_by_item(self.request.user)
        context["nodes"] = {
            pk: (name, parent_id)
            for pk, name, parent_id in PortfolioItem.objects.values_list(
                "pk", "name", "parent_id"
            )
        }
        return context

    def perform_create(self, serializer):
        parent = serializer.validated_data.get("parent")
        if parent is not None:
            if serializer.validated_data.get("type") is None:
                raise ValidationError({"type": "Choose a type."})
            # Nothing is ever left without an owner.
            serializer.validated_data.setdefault(
                "owning_org_unit", parent.owning_org_unit
            )
        with transaction.atomic():
            super().perform_create(serializer)
            self._after_save(serializer)
            self._record(item=serializer.instance, after=serializer.instance.name)

    def perform_update(self, serializer):
        item = serializer.instance
        name_before = item.name
        owning_unit_before = item.owning_org_unit
        parent_before = item.parent_id
        new_parent = serializer.validated_data.get("parent")
        if item.parent_id and serializer.validated_data.get("type", item.type) is None:
            raise ValidationError({"type": "Choose a type."})
        with transaction.atomic():
            if new_parent is not None and new_parent.pk != parent_before:
                check_move_keeps_one_version(item, new_parent)
            super().perform_update(serializer)
            self._after_save(serializer)
            if item.parent_id != parent_before:
                for item_framework in frameworks_of_item(item.pk):
                    link_controls_to_framework(item_framework)
            if item.name != name_before:
                self._record(item=item, before=name_before, after=item.name)
            if item.owning_org_unit_id != owning_unit_before.pk:
                record_access_change(
                    AccessChange.Kind.ORG_UNIT_ACCESS,
                    changed_by=self.request.user,
                    org_unit=item.owning_org_unit,
                    item=item,
                    before={"owning_org_unit": owning_unit_before.name},
                    after={"owning_org_unit": item.owning_org_unit.name},
                )

    @transaction.atomic
    def perform_destroy(self, instance):
        name = instance.name
        # They go with the item, so this row is all that is left of them.
        threat_models = list(instance.threat_models.values_list("name", flat=True))
        super().perform_destroy(instance)
        self._record(before=name, threat_models=threat_models)

    def _record(self, *, item=None, before=None, after=None, threat_models=()):
        """Who created, renamed or deleted an item. ``before`` and ``after`` are
        its name."""
        kept = {"name": before} if before is not None else None
        if threat_models:
            kept["threat_models"] = list(threat_models)
        record_access_change(
            AccessChange.Kind.PORTFOLIO_ITEM,
            changed_by=self.request.user,
            item=item,
            before=kept,
            after={"name": after} if after is not None else None,
        )

    def _after_save(self, serializer):
        item = serializer.instance
        # Checked now, because the owning OU and the parent decide who can be owner.
        if "owner" in serializer.validated_data:
            refuse_people_outside({"owner": item.owner}, item.pk, "owner")
        # The row changed the tree, so the names and levels are looked up again.
        serializer.context.update(self.get_serializer_context())

    @extend_schema(responses=dict)
    @action(detail=False, methods=["get"])
    def figures(self, request):
        """The figures of every item the person can reach, and how much waits for
        their review. ``own`` can be added up over a scope; ``total`` includes the
        items below."""
        levels = levels_by_item(request.user)
        found = item_figures(levels)
        models = main_models(levels)
        waiting = waiting_for(request.user)
        return Response(
            {
                "items": {
                    str(item_id): shown_figures(
                        found[item_id], item_levels, models.get(item_id)
                    )
                    for item_id, item_levels in levels.items()
                },
                "waiting_for_me": {
                    "threat_models": [
                        version.threat_model.portfolio_item_id
                        for version in waiting.versions
                    ],
                    "evidence": [row.portfolio_item_id for row in waiting.evidence],
                    "changes": [item_of_change(row) for row in waiting.changes]
                    + [row.portfolio_item_id for row in waiting.opt_outs],
                    "risk_assessments": [
                        row.portfolio_item_id for row in waiting.assessments
                    ],
                },
            }
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        """The item's Overview: figures, what needs attention, and its children."""
        item = self._item_to_open(request, pk)
        return Response(build_item_overview(item, request.user))

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"])
    def report(self, request, pk=None):
        """The item report, with what the person may see."""
        item = self._item_to_open(request, pk)
        return Response(build_item_report(item, request.user))

    @staticmethod
    def _item_to_open(request, pk):
        """Being Admin opens Settings, not the item, so ``manage`` doesn't count."""
        levels = levels_by_item(request.user)
        item = (
            PortfolioItem.objects.filter(pk=pk).first() if str(pk).isdecimal() else None
        )
        if item is None or item.pk not in levels:
            raise NotFound(NOT_FOUND_MESSAGE)
        return item

    @extend_schema(responses=dict)
    @action(
        detail=False,
        methods=["get"],
        url_path="export/cyclonedx",
        permission_classes=[IsAdmin],
    )
    def export_cyclonedx(self, request):
        """The CycloneDX portfolio document: every OU and item, so Admins only."""
        from apps.threat_models.tmbom.exporter.portfolio import export_portfolio

        document = export_portfolio(Organization.objects.get())
        response = JsonResponse(document, json_dumps_params={"indent": 2})
        response["Content-Disposition"] = 'attachment; filename="portfolio.cdx.json"'
        return response

    @extend_schema(responses=PersonSerializer(many=True))
    @action(detail=True, methods=["get"])
    def people(self, request, pk=None):
        """Who can reach this item, for owner pickers."""
        return Response(
            PersonSerializer(people_who_reach(self.get_object()), many=True).data
        )

    @extend_schema(responses=dict)
    @action(detail=True, methods=["get"], url_path="delete-preview")
    def delete_preview(self, request, pk=None):
        item = self.get_object()
        return Response(
            {
                "children": list(item.children.values_list("name", flat=True)),
                "threat_models": list(
                    item.threat_models.values_list("name", flat=True)
                ),
            }
        )


class OrgUnitAccessViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """The OUs that reach an item they don't own. Admins only."""

    queryset = OrgUnitAccess.objects.select_related(
        "org_unit", "portfolio_item", "granted_by"
    )
    serializer_class = OrgUnitAccessSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    pagination_class = None
    filterset_fields = ["portfolio_item", "org_unit"]

    @transaction.atomic
    def perform_create(self, serializer):
        item = serializer.validated_data["portfolio_item"]
        org_unit = serializer.validated_data["org_unit"]
        if item.owning_org_unit_id == org_unit.pk:
            raise ValidationError(
                {"org_unit": f"{org_unit.name} owns {item.name}, so it has access."}
            )
        access = serializer.save(granted_by=self.request.user)
        self._record(access, after={"access": True})

    @transaction.atomic
    def perform_destroy(self, instance):
        self._record(instance, before={"access": True})
        instance.delete()

    def _record(self, access, before=None, after=None):
        record_access_change(
            AccessChange.Kind.ORG_UNIT_ACCESS,
            changed_by=self.request.user,
            org_unit=access.org_unit,
            item=access.portfolio_item,
            before=before,
            after=after,
        )
