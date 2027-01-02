"""URL routing for external references."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import ExternalReferenceViewSet

router = DefaultRouter()
router.register(
    r"external-references", ExternalReferenceViewSet, basename="external-reference"
)

urlpatterns = [path("", include(router.urls))]
