"""URL routing for risks and risk assessments."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import RiskAssessmentViewSet, RiskResponseViewSet, RiskViewSet

router = DefaultRouter()
router.register(r"risks", RiskViewSet, basename="risk")
router.register(r"risk-responses", RiskResponseViewSet, basename="risk-response")
router.register(r"risk-assessments", RiskAssessmentViewSet, basename="risk-assessment")

urlpatterns = [path("", include(router.urls))]
