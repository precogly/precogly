"""URL routing for controls and what proves them."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ActivityViewSet,
    ChangeRequestViewSet,
    ControlViewSet,
    EvidenceViewSet,
    OptOutViewSet,
    PlanViewSet,
    RequirementViewSet,
)

router = DefaultRouter()
router.register(r"controls", ControlViewSet, basename="control")
router.register(r"requirements", RequirementViewSet, basename="requirement")
router.register(r"evidence", EvidenceViewSet, basename="evidence")
router.register(r"verification-plans", PlanViewSet, basename="verification-plan")
router.register(r"change-requests", ChangeRequestViewSet, basename="change-request")
router.register(r"opt-outs", OptOutViewSet, basename="opt-out")
router.register(r"activity", ActivityViewSet, basename="activity")

urlpatterns = [path("", include(router.urls))]
