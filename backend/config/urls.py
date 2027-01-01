"""
URL configuration for Precogly backend.
"""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.generic import RedirectView
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from oauth2_provider.urls import metadata_urlpatterns

from apps.oauth.views import AuthorizeView

# django-oauth-toolkit publishes two kinds of metadata: RFC 8414 for the authorization
# server, and RFC 9728 for a protected resource. Only the first describes this server.
# The second describes /mcp, and the MCP endpoint publishes its own at
# /.well-known/oauth-protected-resource/mcp, out of the same AuthSettings that its token
# verifier enforces — so the scopes it advertises are the scopes it requires. Routing
# both put two documents on that one path: Django builds its from
# OAUTH2_PROVIDER["SCOPES"], so it named /o as the authorization server and advertised
# `write` for an endpoint with no write tool, and the dispatch order in config/wsgi.py
# decided which one a client saw.
#
# Selected by name, since the resource patterns are the ones to leave out and the URL
# shapes belong to django-oauth-toolkit. A protected resource served by Django itself —
# /api/, say — would want them back, with /mcp excluded.
_authorization_server_metadata = [
    pattern
    for pattern in metadata_urlpatterns
    if pattern.name.startswith("oauth-server-metadata")
]

urlpatterns = [
    # Core API (health check)
    path("api/", include("apps.core.urls")),
    # Authentication
    path("api/auth/", include("dj_rest_auth.urls")),
    path("api/auth/registration/", include("dj_rest_auth.registration.urls")),
    # OAuth 2.1 authorization server, for MCP clients. Precogly's own authorize view
    # comes first so it handles /o/authorize/ instead of django-oauth-toolkit's view.
    # The toolkit's route stays registered as `oauth2_provider:authorize`, which its
    # metadata endpoint reverses.
    path("o/authorize/", AuthorizeView.as_view()),
    # The toolkit's own pages for listing and revoking tokens need a Django session.
    # Authorized applications are managed in the SPA's settings instead.
    re_path(
        r"^o/authorized_tokens/",
        RedirectView.as_view(url=f"{settings.FRONTEND_URL}/settings/authorized-apps"),
    ),
    path("o/", include("oauth2_provider.urls", namespace="oauth2_provider")),
    path("api/oauth/", include("apps.oauth.urls")),
    # RFC 8414 puts this document at the origin root rather than under the prefix
    # above, and strict clients look nowhere else.
    #
    # Both mounts describe the same "/o/" endpoints, because the views reverse their
    # endpoint URLs. They do not agree on `issuer`, which RFC 8414 makes the server's
    # identity: `oauth2_metadata_issuer` derives it from `request.path`, so each mount
    # names itself — "http://host" at the root and "http://host/o" under the prefix.
    #
    # Nothing routes a client to the prefixed copy today, so the two never meet:
    # discovery runs protected-resource document -> `authorization_servers` -> the root
    # document, which is self-consistent. It stops being latent the moment
    # COMPLIANT_BCP_RFC9700_AUTHZ_RESPONSE_ISS is set, because the `iss` parameter comes
    # from `oauth2_authorization_server_issuer`, which reverses
    # `oauth2_provider:oauth-server-metadata` and therefore resolves to the prefixed
    # mount. A client that read the root document then rejects its own authorization
    # response — RFC 9207 compares the two, and RFC 8414 comparison is exact string
    # comparison. Set OIDC_ISS_ENDPOINT alongside that flag and all three agree.
    path("", include((_authorization_server_metadata, "oauth2_provider_metadata"))),
    # App APIs
    path("api/", include("apps.threat_models.urls")),  # threat-models, reference-images
    path("api/", include("apps.diagrams.urls")),  # diagrams, dfd-templates
    path("api/", include("apps.systems.urls")),  # portfolio, components, flows
    path("api/", include("apps.compliance.urls")),  # frameworks and what they list
    path("api/", include("apps.controls.urls")),  # controls, requirements, evidence
    path("api/", include("apps.risks.urls")),  # risks, responses, assessments
    path("api/", include("apps.references.urls")),  # ids in other tools
    path(
        "api/", include("apps.threats.urls")
    ),  # threat/countermeasure libraries, instances
    path("api/", include("apps.organizations.urls")),  # organization, OUs, people
    path("api/", include("apps.packs.urls")),  # library packs, installations
    path("api/", include("apps.ai.urls")),  # per-tenant AI provider configs
    # API documentation
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]

if settings.DJANGO_ADMIN_ENABLED:
    urlpatterns = [path("admin/", admin.site.urls), *urlpatterns]

# Debug toolbar (development only). Checked as well as imported: the package
# stays importable with the app out of INSTALLED_APPS, so an import guard on its
# own would mount `__debug__/` with no middleware behind it.
if settings.DEBUG and getattr(settings, "DEBUG_TOOLBAR", False):
    try:
        import debug_toolbar

        urlpatterns = [
            path("__debug__/", include(debug_toolbar.urls)),
            *urlpatterns,
        ]
    except ImportError:
        pass
