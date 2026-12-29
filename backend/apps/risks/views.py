"""Risks, their responses, and risk assessments.

Everything needs a level on Risk Assessments for the portfolio item: Read to
see, Write to work on, Approve to accept the residual risk. The Risk Register is
the list of risks without an item: every risk on every item the person can read.
"""

import csv

from django.db import transaction
from django.db.models import Prefetch, Q
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.controls.serializers import ControlSummarySerializer, attach_states
from apps.controls.status import threat_statuses
from apps.controls.views import (
    CHILDREN_PARAMETER,
    ITEM_PARAMETER,
    ItemRowsMixin,
    is_true,
    owner_condition,
)
from apps.core.csv_files import safe_cell
from apps.organizations.models import AccessLevel, OrgUnit
from apps.organizations.presets import Area
from apps.organizations.trees import ids_below
from apps.references.services import add_references
from apps.systems.models import PortfolioItem
from apps.threat_models.models import ThreatModel
from apps.threat_models.tmbom.exporter.risks import export_risk_document

from . import owasp, services
from .models import Risk, RiskAssessment, RiskAssessmentRisk, RiskResponse
from .serializers import (
    ApprovalSerializer,
    CommentSerializer,
    LeaveOutSerializer,
    RiskAssessmentSerializer,
    RiskDetailSerializer,
    RiskResponseSerializer,
    RiskSerializer,
    attach_figures,
)

RISKS = (Area.RISK_ASSESSMENTS,)
READ, WRITE, APPROVE = AccessLevel.READ, AccessLevel.WRITE, AccessLevel.APPROVE


def _names_in(document: dict) -> dict[str, str]:
    """What the refs of a frozen copy are called: threats, controls and owners."""
    names = {
        entry["refId"]: entry["name"]
        for entry in [
            *document.get("threats", {}).get("threats", []),
            *document.get("controls", []),
        ]
    }
    for party in document.get("definitions", {}).get("parties", []):
        who = party.get("person") or party.get("organization") or {}
        names[party["refId"]] = who.get("name", "")
    return names


def _without_threat_model(assessment, readable_ids) -> list[str]:
    """The lowest items under the assessed one with no threat model in use, so
    the approver knows that no threats from them were considered."""
    ids = ids_below(PortfolioItem, assessment.portfolio_item_id) & readable_ids
    return list(
        PortfolioItem.objects.filter(pk__in=ids, children=None)
        .exclude(threat_models__in=ThreatModel.objects.filter(retired_at=None))
        .order_by("name")
        .values_list("name", flat=True)
    )


class RiskRowsMixin(ItemRowsMixin):
    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request is not None:
            context["writable_risk_items"] = self.items_with(RISKS, WRITE)
            context["approvable_risk_items"] = self.items_with(RISKS, APPROVE)
        return context


def risk_rows(risks):
    return risks.select_related("portfolio_item", "owner").prefetch_related(
        "threat_links__threat__threat_model",
        "business_objectives",
        "external_references",
        "responses__owner",
        "responses__control_links__control__portfolio_item",
        Prefetch(
            "assessment_rows",
            RiskAssessmentRisk.objects.select_related("assessment"),
        ),
    )


REGISTER_COLUMNS = (
    ("Risk", lambda row: row["name"]),
    ("Portfolio item", lambda row: row["item_name"]),
    ("Statement", lambda row: row["statement"]),
    (
        "Threatens",
        lambda row: ", ".join(each["name"] for each in row["business_objectives"]),
    ),
    ("Method", lambda row: Risk.Methodology(row["methodology"]).label),
    ("Inherent", lambda row: row["inherent"]["level"]),
    ("Residual", lambda row: row["residual"]["level"]),
    ("Target", lambda row: row["target_level"]),
    ("Status", lambda row: row["status"]),
    (
        "Response",
        lambda row: "; ".join(
            " ".join(
                [
                    each["strategy"],
                    *(control["display_number"] for control in each["controls"]),
                ]
            )
            for each in row["responses"]
        ),
    ),
    (
        "Owner",
        lambda row: (row["owner_person"] or {}).get("name") or row["owner_name"],
    ),
    (
        "Last assessed",
        lambda row: (
            row["last_assessed"]["approved_at"].date() if row["last_assessed"] else ""
        ),
    ),
    ("Next review", lambda row: (row["last_assessed"] or {}).get("next_review") or ""),
)


@extend_schema(
    parameters=[
        ITEM_PARAMETER,
        CHILDREN_PARAMETER,
        OpenApiParameter("scope", int, description="Items this OU owns, and below"),
        OpenApiParameter(
            "sub_ous", bool, description="false: without the OUs below that one"
        ),
        OpenApiParameter("owner", str, description="me, a person's id, or a name"),
        OpenApiParameter("search", str),
        OpenApiParameter("residual", str, description="Only this residual level"),
        OpenApiParameter("above_target", bool),
        OpenApiParameter("show_retired", bool),
    ]
)
class RiskViewSet(RiskRowsMixin, viewsets.ModelViewSet):
    """Risks of an item, or without ``portfolio_item`` the Risk Register.
    Highest residual first."""

    queryset = Risk.objects.none()
    serializer_class = RiskSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_class(self):
        return RiskDetailSerializer if self.action == "retrieve" else RiskSerializer

    def get_queryset(self):
        risks = risk_rows(
            Risk.objects.filter(portfolio_item_id__in=self.items_with(RISKS))
        )
        if self.action not in ("list", "export"):
            return risks
        item = self.asked_item(RISKS)
        if item is not None:
            risks = risks.filter(portfolio_item_id__in=self.item_ids(item, RISKS))
        params = self.request.query_params
        if not is_true(params.get("show_retired")):
            risks = risks.exclude(status=Risk.Status.RETIRED)
        if params.get("scope", "").isdecimal():
            risks = risks.filter(portfolio_item_id__in=self._scope_item_ids(params))
        if params.get("owner"):
            risks = risks.filter(owner_condition(params["owner"], self.request))
        if params.get("search"):
            text = params["search"]
            risks = risks.filter(Q(name__icontains=text) | Q(statement__icontains=text))
        return risks

    @staticmethod
    def _scope_item_ids(params) -> set[int]:
        """The items an OU owns, and everything below those."""
        org_unit = OrgUnit.objects.filter(pk=params["scope"]).first()
        if org_unit is None:
            return set()
        owners = (
            {org_unit.pk}
            if params.get("sub_ous") == "false"
            else ids_below(OrgUnit, org_unit.pk)
        )
        owned = PortfolioItem.objects.filter(owning_org_unit_id__in=owners)
        return {
            item_id
            for owned_id in owned.values_list("pk", flat=True)
            for item_id in ids_below(PortfolioItem, owned_id)
        }

    def _shown(self) -> list[Risk]:
        risks = attach_figures(self.get_queryset())
        params = self.request.query_params
        if params.get("residual"):
            risks = [
                risk
                for risk in risks
                if risk.ratings.residual.level == params["residual"]
            ]
        if is_true(params.get("above_target")):
            risks = [risk for risk in risks if risk.ratings.is_above(risk.target_level)]
        return sorted(risks, key=lambda risk: (-risk.ratings.residual.rank, risk.name))

    def _answer(self, risk, code=status.HTTP_200_OK):
        risk = attach_figures(risk_rows(Risk.objects.filter(pk=risk.pk)))[0]
        return Response(
            RiskDetailSerializer(risk, context=self.get_serializer_context()).data, code
        )

    def list(self, request, *args, **kwargs):
        return Response(self.get_serializer(self._shown(), many=True).data)

    def retrieve(self, request, *args, **kwargs):
        return self._answer(self.get_object())

    @staticmethod
    def _values(serializer) -> dict:
        values = dict(serializer.validated_data)
        for sent, name in (
            ("threat_ids", "threats"),
            ("business_objective_ids", "business_objectives"),
        ):
            if sent in values:
                values[name] = values.pop(sent)
        return values

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = self._values(serializer)
        item = values.pop("portfolio_item")
        self.need(item.pk, RISKS)
        risk = services.create_risk(item, self.actor, **values)
        add_references("risk", risk, serializer.given_references, self.actor)
        return self._answer(risk, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        risk = self.get_object()
        self.need(risk.portfolio_item_id, RISKS)
        serializer = self.get_serializer(risk, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = self._values(serializer)
        values.pop("portfolio_item", None)
        services.edit_risk(risk, values, self.actor)
        return self._answer(risk)

    def perform_destroy(self, risk):
        self.need(risk.portfolio_item_id, RISKS)
        services.delete_risk(risk, self.actor)

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["get"], url_path="owasp-factors")
    def owasp_factors(self, request):
        """The sixteen OWASP factors with their words, for the rating form."""
        return Response(owasp.form_fields())

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["get"], url_path="linkable")
    def linkable(self, request):
        """The threats and controls a risk of ``portfolio_item`` may link to."""
        item = self.asked_item(RISKS)
        if item is None:
            return Response({"threats": [], "controls": []})
        self.need(item.pk, RISKS)
        threats = [
            threat
            for threat in services.threats_for(item)
            .select_related("threat_model__portfolio_item")
            .order_by("threat_model__name", "number")
            if threat.threat_model.portfolio_item_id
            in self.items_with((Area.THREAT_MODELS,))
        ]
        statuses = threat_statuses([threat.pk for threat in threats])
        controls = attach_states(
            services.controls_for(item)
            .select_related("portfolio_item")
            .distinct()
            .order_by("number")
        )
        return Response(
            {
                "threats": [
                    {
                        "id": threat.pk,
                        "display_number": threat.display_number,
                        "name": threat.name,
                        "severity": threat.shown_severity,
                        "likelihood": threat.likelihood,
                        "impact": threat.impact,
                        "status": statuses.get(threat.pk),
                        "threat_model": threat.threat_model_id,
                        "threat_model_name": threat.threat_model.name,
                        "item_name": threat.threat_model.portfolio_item.name,
                    }
                    for threat in threats
                ],
                "controls": ControlSummarySerializer(controls, many=True).data,
            }
        )

    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR})
    @action(detail=False, methods=["get"])
    def export(self, request):
        """The same list as a CSV file."""
        rows = self.get_serializer(self._shown(), many=True).data
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = (
            f'attachment; filename="risks-{timezone.localdate()}.csv"'
        )
        writer = csv.writer(response)
        writer.writerow([title for title, _ in REGISTER_COLUMNS])
        writer.writerows(
            [safe_cell(read(row)) for _, read in REGISTER_COLUMNS] for row in rows
        )
        return response

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=["get"], url_path="export/cyclonedx")
    def export_cyclonedx(self, request):
        """The CycloneDX risk document of ``portfolio_item``. It embeds the linked
        threats, so it needs Read on Threat Models as well."""
        item = self.asked_item(RISKS)
        if item is None:
            return Response(
                {"portfolio_item": "Say which portfolio item."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self.need(item.pk, (Area.THREAT_MODELS,), READ)
        return _download(export_risk_document(item), item.name)


def _download(document, name) -> JsonResponse:
    response = JsonResponse(document, json_dumps_params={"indent": 2})
    file_name = f"{slugify(name) or 'risks'}-risks.cdx.json"
    response["Content-Disposition"] = f'attachment; filename="{file_name}"'
    return response


@extend_schema(
    parameters=[OpenApiParameter("risk", int, description="Only this risk's")]
)
class RiskResponseViewSet(RiskRowsMixin, viewsets.ModelViewSet):
    """Responses to a risk: reduce, accept, share or avoid."""

    queryset = RiskResponse.objects.none()
    serializer_class = RiskResponseSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        responses = (
            RiskResponse.objects.filter(
                risk__portfolio_item_id__in=self.items_with(RISKS)
            )
            .select_related("risk__portfolio_item", "owner")
            .prefetch_related("control_links__control__portfolio_item")
        )
        asked = self.request.query_params.get("risk", "")
        return responses.filter(risk_id=asked) if asked.isdecimal() else responses

    def _answer(self, response, code=status.HTTP_200_OK):
        response = self.get_queryset().get(pk=response.pk)
        attach_states([link.control for link in response.control_links.all()])
        return Response(self.get_serializer(response).data, code)

    def list(self, request, *args, **kwargs):
        responses = list(self.get_queryset())
        attach_states(
            [row.control for each in responses for row in each.control_links.all()]
        )
        return Response(self.get_serializer(responses, many=True).data)

    def retrieve(self, request, *args, **kwargs):
        return self._answer(self.get_object())

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        risk = values.pop("risk")
        self.need(risk.portfolio_item_id, RISKS)
        response = services.add_response(
            risk, self.actor, controls=values.pop("linked_controls", ()), **values
        )
        return self._answer(response, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        response = self.get_object()
        self.need(response.risk.portfolio_item_id, RISKS)
        serializer = self.get_serializer(response, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        values.pop("risk", None)
        if "linked_controls" in values:
            values["controls"] = values.pop("linked_controls")
        services.edit_response(response, values, self.actor)
        return self._answer(response)

    def perform_destroy(self, response):
        self.need(response.risk.portfolio_item_id, RISKS)
        services.delete_response(response, self.actor)


@extend_schema(parameters=[ITEM_PARAMETER, CHILDREN_PARAMETER])
class RiskAssessmentViewSet(RiskRowsMixin, viewsets.ModelViewSet):
    """Dated reviews of an item's risks."""

    queryset = RiskAssessment.objects.none()
    serializer_class = RiskAssessmentSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        assessments = (
            RiskAssessment.objects.filter(portfolio_item_id__in=self.items_with(RISKS))
            .select_related("portfolio_item", "submitted_by", "decided_by")
            .prefetch_related(
                "assessors",
                "risk_rows",
                "triggers__control",
                "triggers__threat__threat_model",
                "triggers__threat_model_version__threat_model",
            )
        )
        if self.action != "list":
            return assessments
        item = self.asked_item(RISKS)
        if item is not None:
            assessments = assessments.filter(
                portfolio_item_id__in=self.item_ids(item, RISKS)
            )
        return assessments

    def _answer(self, assessment, code=status.HTTP_200_OK):
        row = self.get_queryset().get(pk=assessment.pk)
        return Response(self.get_serializer(row).data, code)

    @staticmethod
    def _values(serializer) -> dict:
        values = dict(serializer.validated_data)
        if "assessor_ids" in values:
            values["assessors"] = values.pop("assessor_ids")
        return values

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = self._values(serializer)
        item = values.pop("portfolio_item")
        self.need(item.pk, RISKS)
        values.setdefault("performed_at", timezone.localdate())
        assessment = services.start_assessment(item, **values)
        return self._answer(assessment, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        assessment = self.get_object()
        self.need(assessment.portfolio_item_id, RISKS)
        serializer = self.get_serializer(assessment, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = self._values(serializer)
        values.pop("portfolio_item", None)
        return self._answer(services.edit_assessment(assessment, values))

    def perform_destroy(self, assessment):
        self.need(assessment.portfolio_item_id, RISKS)
        services.delete_assessment(assessment)

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=True, methods=["get"])
    def risks(self, request, pk=None):
        """The risks it covers: live while it is open, as frozen once submitted."""
        assessment = self.get_object()
        reasons = services.left_out_of(assessment)
        without_threat_model = _without_threat_model(
            assessment, self.items_with((Area.THREAT_MODELS,))
        )
        if assessment.is_frozen:
            section = assessment.document.get("risks", {})
            return Response(
                {
                    "frozen": True,
                    "risks": section.get("risks", []),
                    "names": _names_in(assessment.document),
                    "without_threat_model": without_threat_model,
                    "left_out": [
                        {
                            "id": row.risk_id,
                            "name": row.risk.name,
                            "reason": reasons[row.risk_id],
                        }
                        for row in assessment.risk_rows.select_related("risk")
                        if row.risk_id in reasons
                    ],
                }
            )
        risks = attach_figures(
            risk_rows(services.open_risks(assessment.portfolio_item))
        )
        context = self.get_serializer_context()
        return Response(
            {
                "frozen": False,
                "without_threat_model": without_threat_model,
                "overall_level": services.highest_level(
                    [risk.ratings for risk in risks if risk.pk not in reasons]
                ),
                "risks": RiskSerializer(
                    [risk for risk in risks if risk.pk not in reasons],
                    many=True,
                    context=context,
                ).data,
                "left_out": [
                    {"id": risk.pk, "name": risk.name, "reason": reasons[risk.pk]}
                    for risk in risks
                    if risk.pk in reasons
                ],
            }
        )

    @extend_schema(request=LeaveOutSerializer, responses=RiskAssessmentSerializer)
    @action(detail=True, methods=["post"], url_path="leave-out")
    def leave_out(self, request, pk=None):
        assessment = self.get_object()
        self.need(assessment.portfolio_item_id, RISKS)
        serializer = LeaveOutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.leave_out(assessment, **serializer.validated_data)
        return self._answer(assessment)

    @extend_schema(request=None, responses=RiskAssessmentSerializer)
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        """Freeze a copy and ask for approval."""
        assessment = self.get_object()
        self.need(assessment.portfolio_item_id, RISKS)
        return self._answer(services.submit(assessment, self.actor))

    @extend_schema(request=ApprovalSerializer, responses=RiskAssessmentSerializer)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        """Accept the residual risk."""
        assessment = self.get_object()
        serializer = ApprovalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._answer(
            services.approve(assessment, self.actor, **serializer.validated_data)
        )

    @extend_schema(request=CommentSerializer, responses=RiskAssessmentSerializer)
    @action(detail=True, methods=["post"], url_path="request-changes")
    def request_changes(self, request, pk=None):
        assessment = self.get_object()
        self.need(assessment.portfolio_item_id, RISKS, APPROVE)
        serializer = CommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._answer(
            services.request_changes(
                assessment, self.actor, serializer.validated_data["comment"]
            )
        )

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=True, methods=["get"], url_path="changed-since")
    def changed_since(self, request, pk=None):
        """The risks that moved since it was submitted."""
        assessment = self.get_object()
        if not assessment.is_frozen:
            return Response([])
        return Response(services.changed_since(assessment))

    @extend_schema(
        responses=OpenApiTypes.OBJECT,
        parameters=[OpenApiParameter("portfolio_item", exclude=True)],
    )
    @action(detail=True, methods=["get"], url_path="export/cyclonedx")
    def export_cyclonedx(self, request, pk=None):
        """The frozen CycloneDX document of a submitted assessment."""
        assessment = self.get_object()
        if not assessment.is_frozen:
            return Response(
                {"detail": "Submit the assessment first; its copy is frozen then."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self.need(assessment.portfolio_item_id, (Area.THREAT_MODELS,), READ)
        return _download(assessment.document, assessment.name)
