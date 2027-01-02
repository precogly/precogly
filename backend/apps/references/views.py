"""External references: add, change and remove them, and find the record that
another tool's id belongs to."""

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.actors import actor_of

from . import services
from .access import require_write, visible_references
from .models import RECORD_FIELDS, ExternalReference
from .serializers import RecordReferenceSerializer


@extend_schema(
    parameters=[
        OpenApiParameter("source", str, description="The other tool, as jira-acme"),
        OpenApiParameter("external_id", str, description="The record's id there"),
        OpenApiParameter("relation", str, description="same-as or related"),
        OpenApiParameter("record_type", str, description=", ".join(RECORD_FIELDS)),
        *(
            OpenApiParameter(name, int, description="Only on this one")
            for name in RECORD_FIELDS
        ),
    ]
)
class ExternalReferenceViewSet(viewsets.ModelViewSet):
    """References to records in other tools, such as Jira, a GRC tool or a CMDB.

    ``?source=cmdb&external_id=APP-1042`` finds the records here that belong with
    that one. A second ``same-as`` reference to the same outside record answers
    409 with the record that has it, except on components.
    """

    queryset = ExternalReference.objects.none()
    serializer_class = RecordReferenceSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        params = self.request.query_params
        references = visible_references(
            self.request.user, as_admin=self.request.method not in ("GET", "HEAD")
        ).select_related(*RECORD_FIELDS, "component__blueprint")
        if self.action != "list":
            return references
        if params.get("source"):
            references = references.filter(source=params["source"].lower())
        if params.get("external_id"):
            references = references.filter(external_id=params["external_id"])
        if params.get("relation"):
            references = references.filter(relation=params["relation"])
        if params.get("record_type"):
            asked = params["record_type"]
            references = (
                references.filter(**{f"{asked}__isnull": False})
                if asked in RECORD_FIELDS
                else references.none()
            )
        for name in RECORD_FIELDS:
            if params.get(name):
                record_id = params[name] if params[name].isdecimal() else 0
                references = references.filter(**{f"{name}_id": record_id})
        return references

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        records = {name: values.pop(name, None) for name in RECORD_FIELDS}
        record_field, record = next(
            (name, record) for name, record in records.items() if record is not None
        )
        require_write(request, record_field, record)
        reference = services.add_reference(
            record_field, record, values, actor_of(request)
        )
        return Response(
            self.get_serializer(reference).data, status=status.HTTP_201_CREATED
        )

    def partial_update(self, request, *args, **kwargs):
        reference = self.get_object()
        require_write(request, reference.record_field, reference.record)
        serializer = self.get_serializer(reference, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = {
            name: value
            for name, value in serializer.validated_data.items()
            if name not in RECORD_FIELDS
        }
        services.edit_reference(reference, values, actor_of(request))
        return Response(self.get_serializer(reference).data)

    def perform_destroy(self, reference):
        require_write(self.request, reference.record_field, reference.record)
        services.remove_reference(reference, actor_of(self.request))
