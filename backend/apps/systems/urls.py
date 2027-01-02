"""
URL routing for systems app.
"""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .objectives import BusinessObjectiveViewSet
from .portfolio_views import (
    OrgUnitAccessViewSet,
    PortfolioItemTypesView,
    PortfolioItemViewSet,
)
from .sharing import PersonAccessViewSet
from .views import (
    BoundaryViewSet,
    ComponentDataAssetViewSet,
    ComponentLibraryViewSet,
    DataAssetViewSet,
    FlowAssetViewSet,
    FlowViewSet,
    OrgsystemComponentViewSet,
    ZoneViewSet,
)

router = DefaultRouter()
router.register(r"portfolio-items", PortfolioItemViewSet, basename="portfolio-item")
router.register(r"org-unit-access", OrgUnitAccessViewSet, basename="org-unit-access")
router.register(r"person-access", PersonAccessViewSet, basename="person-access")
router.register(
    r"business-objectives", BusinessObjectiveViewSet, basename="business-objective"
)
router.register(r"zones", ZoneViewSet, basename="zone")
router.register(r"boundaries", BoundaryViewSet, basename="boundary")
router.register(
    r"component-library", ComponentLibraryViewSet, basename="component-library"
)
router.register(r"components", OrgsystemComponentViewSet, basename="component")
router.register(r"data-assets", DataAssetViewSet, basename="data-asset")
router.register(r"flows", FlowViewSet, basename="flow")
router.register(
    r"component-data-assets", ComponentDataAssetViewSet, basename="component-data-asset"
)
router.register(r"flow-assets", FlowAssetViewSet, basename="flow-asset")

urlpatterns = [
    path("", include(router.urls)),
    path(
        "portfolio-item-types/",
        PortfolioItemTypesView.as_view(),
        name="portfolio-item-types",
    ),
]
