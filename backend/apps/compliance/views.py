"""Frameworks and their requirements, as the library lists them.

They are read-only here: a pack brings them, or an Admin writes them on the
Libraries page (``by-hand/requirements/``). What applies to a portfolio item,
with its status there, is ``/api/requirements/``.
"""

from django.db.models import Count
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.permissions import IsAuthenticated

from .models import (
    CountermeasureLibraryStandard,
    StandardFramework,
    StandardRequirement,
)
from .serializers import (
    CountermeasureLibraryStandardSerializer,
    FrameworkRequirementSerializer,
    StandardFrameworkSerializer,
)


class StandardFrameworkViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = StandardFramework.objects.select_related("source_pack").annotate(
        requirement_count=Count("requirements")
    )
    serializer_class = StandardFrameworkSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "issuer", "description"]
    ordering_fields = ["name", "version"]
    ordering = ["name", "version"]


class FrameworkRequirementViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = StandardRequirement.objects.filter(
        framework__isnull=False
    ).select_related("framework")
    serializer_class = FrameworkRequirementSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["framework"]
    search_fields = ["section_code", "name", "description"]


class CountermeasureLibraryStandardViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = CountermeasureLibraryStandard.objects.select_related(
        "countermeasure_library__source_pack", "requirement__framework"
    ).order_by("id")
    serializer_class = CountermeasureLibraryStandardSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["countermeasure_library", "requirement"]
