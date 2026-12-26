"""
URL routing for organizations app.
"""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .setup_views import SetupView
from .views import (
    AcceptInvitationView,
    AccessChangeViewSet,
    AccountViewSet,
    EmailSettingsView,
    InvitationViewSet,
    MembershipViewSet,
    MyAccessView,
    NodeTypesView,
    OrganizationViewSet,
    OrgUnitViewSet,
    ScopeView,
    SetupChecklistView,
    SignInOptionsView,
    TestEmailView,
)

router = DefaultRouter()
router.register(r"organizations", OrganizationViewSet, basename="organization")
router.register(r"org-units", OrgUnitViewSet, basename="org-unit")
router.register(r"people", AccountViewSet, basename="person")
router.register(r"memberships", MembershipViewSet, basename="membership")
router.register(r"invitations", InvitationViewSet, basename="invitation")
router.register(r"access-changes", AccessChangeViewSet, basename="access-change")

urlpatterns = [
    path("", include(router.urls)),
    path("setup/", SetupView.as_view(), name="setup"),
    path("setup-checklist/", SetupChecklistView.as_view(), name="setup-checklist"),
    path("sign-in-options/", SignInOptionsView.as_view(), name="sign-in-options"),
    path("my-access/", MyAccessView.as_view(), name="my-access"),
    path("my-scope/", ScopeView.as_view(), name="my-scope"),
    path("org-unit-types/", NodeTypesView.as_view(), name="org-unit-types"),
    path("email-settings/", EmailSettingsView.as_view(), name="email-settings"),
    path("email-settings/test/", TestEmailView.as_view(), name="email-settings-test"),
    path(
        "invite/<str:token>/", AcceptInvitationView.as_view(), name="invitation-accept"
    ),
]
