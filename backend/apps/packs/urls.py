"""
URL configuration for packs app.
"""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ByHandComponentViewSet,
    ByHandCountermeasureViewSet,
    ByHandRequirementViewSet,
    ByHandThreatViewSet,
    ItemFrameworkViewSet,
    ItemPackViewSet,
    LibraryPackViewSet,
)

router = DefaultRouter()
router.register(r"packs", LibraryPackViewSet, basename="pack")
router.register(r"item-packs", ItemPackViewSet, basename="item-pack")
router.register(r"item-frameworks", ItemFrameworkViewSet, basename="item-framework")
router.register(
    r"by-hand/components", ByHandComponentViewSet, basename="by-hand-component"
)
router.register(r"by-hand/threats", ByHandThreatViewSet, basename="by-hand-threat")
router.register(
    r"by-hand/countermeasures",
    ByHandCountermeasureViewSet,
    basename="by-hand-countermeasure",
)
router.register(
    r"by-hand/requirements", ByHandRequirementViewSet, basename="by-hand-requirement"
)

urlpatterns = [
    path("", include(router.urls)),
]
