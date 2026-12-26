"""What an authorized app may not do, whoever it acts for: use the Admin setting,
and sign or approve in a person's name."""

import pytest
from oauth2_provider.models import get_application_model

from apps.core.mcp.api import dispatch
from apps.organizations.models import OrganizationMember
from apps.risks.tests.test_risk_api import RiskSetup

pytestmark = pytest.mark.django_db


class AppSetup(RiskSetup):
    def __init__(self, name="Claude Code"):
        super().__init__()
        self.admin = self.person("admin", "security").user
        self.app = get_application_model().objects.create(
            name=name,
            client_type="public",
            authorization_grant_type="authorization-code",
            redirect_uris="http://localhost/callback",
        )

    def through_app(self, method, path, body=None):
        return dispatch(self.admin, method, f"/api/{path}", None, body, self.app)[0]


@pytest.fixture
def setup():
    return AppSetup()


def test_an_app_of_an_admin_cannot_manage_people_access_or_settings(setup):
    other = setup.engineer.user
    organization = setup.organization.pk
    for method, path, body in (
        ("GET", "people/", None),
        ("POST", f"people/{other.pk}/reset-link/", {}),
        ("PATCH", f"people/{other.pk}/", {"isAdmin": True}),
        ("POST", "memberships/", {}),
        ("GET", "invitations/", None),
        ("GET", "access-changes/", None),
        ("POST", "org-unit-access/", {}),
        ("PATCH", f"organizations/{organization}/", {"secondApprover": "off"}),
        ("POST", "portfolio-items/", {}),
    ):
        assert setup.through_app(method, path, body) == 403, path
    assert not OrganizationMember.objects.get(user=other).is_admin


def test_an_app_still_reads_and_edits_threat_models(setup):
    path = f"threat-models/{setup.model.pk}/"
    assert setup.through_app("GET", "portfolio-items/") == 200
    assert setup.through_app("PATCH", path, {"description": "New"}) == 200


@pytest.mark.parametrize("name", ["Claude Code", "web", ""])
def test_no_app_signs_a_version_whatever_it_is_called(name):
    setup = AppSetup(name)
    path = f"threat-models/{setup.model.pk}/attest/"
    assert setup.through_app("POST", path, {}) == 403
    assert not setup.model.versions.exists()


def test_a_call_that_names_no_app_is_still_an_app(setup):
    path = f"/api/threat-models/{setup.model.pk}/attest/"
    assert dispatch(setup.admin, "POST", path, None, {})[0] == 403


def test_history_names_the_app(setup):
    body = {"name": "Spoofing", "wholeSystem": True, "threatModel": setup.model.pk}
    assert setup.through_app("POST", "threats/", body) == 201
    change = setup.model.changes.first()
    assert (change.actor, change.client) == (setup.admin, "Claude Code")
