"""Business objectives: what the business needs from an item and those below it."""

from collections import Counter

from django.db.models import Prefetch
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, viewsets

from apps.controls.views import ItemRowsMixin
from apps.organizations.models import AccessLevel
from apps.organizations.presets import Area
from apps.organizations.serializers import OwnedSerializerMixin
from apps.organizations.trees import ids_above
from apps.risks.models import Risk
from apps.threats.models import InstanceThreat

from .models import BusinessObjective, PortfolioItem

# Threat models and risks both point to them, so Write on either is enough.
OBJECTIVE_AREAS = (Area.THREAT_MODELS, Area.RISK_ASSESSMENTS)


class BusinessObjectiveSerializer(OwnedSerializerMixin, serializers.ModelSerializer):
    item_name = serializers.CharField(source="portfolio_item.name", read_only=True)
    can_edit = serializers.SerializerMethodField()
    traced_from = serializers.SerializerMethodField()

    class Meta:
        model = BusinessObjective
        fields = [
            "id",
            "ref_id",
            "portfolio_item",
            "item_name",
            "name",
            "description",
            "criticality",
            "display_order",
            "owner",
            "owner_name",
            "owner_person",
            "can_edit",
            "traced_from",
        ]
        read_only_fields = ["id", "ref_id"]

    def validate_portfolio_item(self, item):
        if self.instance is not None and item != self.instance.portfolio_item:
            raise serializers.ValidationError(
                "A business objective stays with its portfolio item."
            )
        return item

    def get_can_edit(self, objective) -> bool:
        return objective.portfolio_item_id in self.context["objective_items"]

    def get_traced_from(self, objective) -> dict:
        """How many risks and threats point at it, of those the person can read:
        ``{"risks": 2, "threats": [{"item_name": "Wallet API", "count": 4}]}``."""
        risk_items = self.context["readable_risk_items"]
        threat_items = self.context["readable_threat_items"]
        items = [
            threat.threat_model.portfolio_item for threat in objective.threats.all()
        ]
        counts = Counter(
            (item.name, item.pk) for item in items if item.pk in threat_items
        )
        return {
            "risks": sum(
                risk.portfolio_item_id in risk_items for risk in objective.risks.all()
            ),
            "threats": [
                {"item_name": name, "count": count}
                for (name, _item_id), count in sorted(counts.items())
            ],
        }


@extend_schema(
    parameters=[OpenApiParameter("portfolio_item", int, description="Its item")]
)
class BusinessObjectiveViewSet(ItemRowsMixin, viewsets.ModelViewSet):
    """With ``portfolio_item``: the item's own objectives and those of the items
    above it, which apply to it too."""

    queryset = BusinessObjective.objects.none()
    serializer_class = BusinessObjectiveSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request is not None:
            context["objective_items"] = self.items_with(
                OBJECTIVE_AREAS, AccessLevel.WRITE
            )
            context["readable_threat_items"] = self.items_with((Area.THREAT_MODELS,))
            context["readable_risk_items"] = self.items_with((Area.RISK_ASSESSMENTS,))
        return context

    def get_queryset(self):
        # Someone who can reach an item also sees what it inherits.
        readable = self.items_with(OBJECTIVE_AREAS)
        objectives = BusinessObjective.objects.select_related(
            "portfolio_item", "owner"
        ).prefetch_related(
            Prefetch("risks", Risk.objects.exclude(status=Risk.Status.RETIRED)),
            Prefetch(
                "threats",
                InstanceThreat.objects.filter(
                    threat_model__retired_at=None
                ).select_related("threat_model__portfolio_item"),
            ),
        )
        item = self.asked_item(OBJECTIVE_AREAS) if self.action == "list" else None
        if item is not None:
            return objectives.filter(
                portfolio_item_id__in=ids_above(PortfolioItem, item.pk)
            )
        return objectives.filter(portfolio_item_id__in=readable)

    def perform_create(self, serializer):
        item = serializer.validated_data["portfolio_item"]
        self.need(item.pk, OBJECTIVE_AREAS)
        serializer.save()

    def perform_update(self, serializer):
        self.need(serializer.instance.portfolio_item_id, OBJECTIVE_AREAS)
        serializer.save()

    def perform_destroy(self, objective):
        self.need(objective.portfolio_item_id, OBJECTIVE_AREAS)
        objective.delete()
