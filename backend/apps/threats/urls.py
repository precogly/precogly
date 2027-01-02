"""URL routing for the threat library and threats."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CountermeasureLibraryViewSet,
    DismissedSuggestionViewSet,
    ExternalTaxonomyViewSet,
    TaxonomyEntryViewSet,
    ThreatControlLinkViewSet,
    ThreatLibraryViewSet,
    ThreatPersonaViewSet,
    ThreatSourceViewSet,
    ThreatViewSet,
)

router = DefaultRouter()
router.register(r"threat-library", ThreatLibraryViewSet, basename="threat-library")
router.register(
    r"countermeasure-library",
    CountermeasureLibraryViewSet,
    basename="countermeasure-library",
)
router.register(r"taxonomies", ExternalTaxonomyViewSet, basename="taxonomy")
router.register(r"taxonomy-entries", TaxonomyEntryViewSet, basename="taxonomy-entry")
router.register(r"threats", ThreatViewSet, basename="threat")
router.register(
    r"threat-control-links", ThreatControlLinkViewSet, basename="threat-control-link"
)
router.register(
    r"dismissed-suggestions",
    DismissedSuggestionViewSet,
    basename="dismissed-suggestion",
)
router.register(
    r"threat-models/(?P<threat_model_pk>\d+)/threat-personas",
    ThreatPersonaViewSet,
    basename="threat-model-persona",
)
router.register(r"threat-sources", ThreatSourceViewSet, basename="threat-source")

urlpatterns = [path("", include(router.urls))]
