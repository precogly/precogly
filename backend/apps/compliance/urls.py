"""
URL routing for compliance app.
"""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CountermeasureLibraryStandardViewSet,
    FrameworkRequirementViewSet,
    StandardFrameworkViewSet,
)

router = DefaultRouter()
router.register(r"frameworks", StandardFrameworkViewSet, basename="framework")
router.register(
    r"framework-requirements",
    FrameworkRequirementViewSet,
    basename="framework-requirement",
)
router.register(
    r"countermeasure-standards",
    CountermeasureLibraryStandardViewSet,
    basename="countermeasure-standard",
)

urlpatterns = [
    path("", include(router.urls)),
]
