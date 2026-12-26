"""The demo content of ``manage.py seed``.

Everything goes through the services the application uses, so the demo can't
hold a state that people can't reach. It is written once: a rerun finds the
sample threat models and leaves them, and what people did to them, alone.
"""

from dataclasses import dataclass
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.compliance.models import StandardFramework
from apps.controls import evidence, requirements
from apps.controls import services as controls
from apps.controls.models import VerificationPlan
from apps.core.actors import Actor
from apps.diagrams.canvas import normalize_canvas
from apps.diagrams.models import DFD, DFDTemplatesLibrary
from apps.diagrams.services import sync_dfd_nodes_to_components
from apps.packs.models import LibraryPack
from apps.packs.placement import set_framework, set_pack
from apps.risks import services as risks
from apps.systems.models import BusinessObjective, PortfolioItem
from apps.threat_models import versions
from apps.threat_models.models import AbuseCase, Assumption, ThreatModel, UseCase
from apps.threat_models.use_cases import set_abuse_case_links
from apps.threats.models import CountermeasureLibrary, ThreatLibrary
from apps.threats.services import create_threat, triage

THREAT_PACK = "demo-aws"
FRAMEWORK = "demo-asvs-4"

WEB_APP_MODEL = {
    "name": "Sample AWS Serverless Web App",
    "description": (
        "A sample serverless web app with CloudFront, API Gateway, Lambda, "
        "DynamoDB, and S3."
    ),
    "template": "aws-serverless-web-app",
}
TENANT_MODEL = {
    "name": "Sample AWS SaaS Tenant Isolation",
    "description": (
        "A sample multi-tenant SaaS app isolating tenants with Cognito, scoped "
        "IAM policies, KMS and partitioned data stores."
    ),
    "template": "aws-saas-multi-tenant",
}


@dataclass(frozen=True)
class DemoPeople:
    admin: Actor
    engineer: Actor
    grc: Actor


def _entry(model, slug):
    return model.objects.filter(source_pack__slug=THREAT_PACK, slug=slug).latest("pk")


def create_demo(items: dict[str, PortfolioItem], people: DemoPeople) -> list[str]:
    """Fill the demo items. Returns the names of the threat models it created."""
    created = []
    for sample, item_name, fill in (
        (WEB_APP_MODEL, "Web app", _fill_web_app),
        (TENANT_MODEL, "Tenant platform", _fill_tenant_platform),
    ):
        if ThreatModel.objects.filter(name=sample["name"]).exists():
            continue
        with transaction.atomic():
            _set_libraries(items["Online services"], people.admin)
            threat_model = _threat_model(sample, items[item_name], people.admin)
            fill(threat_model, items, people)
        created.append(threat_model.name)
    return created


def _set_libraries(product, admin) -> None:
    """The pack and the framework apply to both systems below the product."""
    if not product.item_packs.exists():
        set_pack(
            product,
            LibraryPack.objects.filter(slug=THREAT_PACK).latest("pk"),
            admin.user,
        )
        framework = StandardFramework.objects.filter(slug=FRAMEWORK).latest("pk")
        set_framework(product, framework, admin.user)


def _threat_model(sample, item, admin) -> ThreatModel:
    threat_model = ThreatModel.objects.create(
        portfolio_item=item,
        created_by=admin.user,
        name=sample["name"],
        description=sample["description"],
    )
    template = _entry(DFDTemplatesLibrary, sample["template"])
    blueprint = threat_model.default_blueprint
    dfd = DFD.objects.create(
        name="Data Flow Diagram 1",
        diagram_type=template.diagram_type,
        blueprint=blueprint,
        template_library=template,
        canvas_data=normalize_canvas(template.canvas_data),
        is_primary=True,
        updated_by=admin.user,
    )
    sync_dfd_nodes_to_components(dfd, blueprint)
    return threat_model


def _library_threat(threat_model, actor, slug, target, **values):
    entry = _entry(ThreatLibrary, slug)
    return create_threat(
        threat_model,
        actor,
        threat_library=entry,
        targets=[target],
        **{"name": entry.name, "description": entry.description, **values},
    )


def _control(item, actor, slug, status, **values):
    return controls.control_from_countermeasure(
        item, _entry(CountermeasureLibrary, slug), actor, status=status, **values
    ).control


def _prove(item, control, people, text, *, link="", works=True, comment=""):
    """The engineer adds evidence, and someone else says whether it works."""
    record = evidence.add_evidence(
        item,
        people.engineer,
        text=text,
        links=[{"url": link, "title": "Report"}] if link else [],
        controls=[control],
    )
    target = record.targets.get()
    evidence.review_evidence(
        record,
        {target.pk: {"outcome": "pass" if works else "fail", "comment": comment}},
        people.admin,
    )


def _fill_web_app(threat_model, items, people) -> None:
    engineer = people.engineer
    product, item = items["Online services"], items["Web app"]
    component = {row.name: row for row in threat_model.components.all()}
    login_flow = threat_model.flows.get(label="Login / sign-up")

    orders = BusinessObjective.objects.create(
        portfolio_item=product,
        name="Customers can order at any time",
        description="A day without orders costs more than a month of hosting.",
        criticality="critical",
        owner_name="Head of Sales",
    )
    BusinessObjective.objects.create(
        portfolio_item=product,
        name="Customer data stays private",
        criticality="high",
        display_order=1,
    )

    # Owned by the product, so both systems inherit it.
    tls = _control(product, people.admin, "tls-encryption", "implemented")
    public_access = _control(item, engineer, "s3-block-public-access", "implemented")
    secrets = _control(item, engineer, "lambda-secrets-manager", "in-progress")
    login = _control(item, engineer, "apigw-cognito-auth", "implemented")

    exposed_bucket = _library_threat(
        threat_model, engineer, "s3-public-exposure", component["S3 Bucket"]
    )
    leaked_secret = _library_threat(
        threat_model, engineer, "lambda-secret-exposure", component["Lambda"]
    )
    no_login = _library_threat(
        threat_model, engineer, "apigw-unauthorized-access", component["API Gateway"]
    )
    intercepted = _library_threat(threat_model, engineer, "dataflow-mitm", login_flow)
    exhausted = _library_threat(
        threat_model, engineer, "lambda-dos", component["Lambda"]
    )
    for threat, control in (
        (exposed_bucket, public_access),
        (leaked_secret, secrets),
        (no_login, login),
        (intercepted, tls),
    ):
        controls.link_control(threat, control, engineer)
        triage(threat, "mitigate", None, engineer)
    triage(
        exhausted,
        "accept",
        "The account limit caps the cost, and orders wait in a queue.",
        engineer,
    )

    _prove(
        item,
        public_access,
        people,
        "Opened three objects without signing in. Each answered 403.",
        link="https://example.com/scans/s3-public-access",
    )
    _prove(
        item,
        login,
        people,
        "Called every route without a token.",
        works=False,
        comment="GET /orders/export answers without a token.",
    )
    evidence.add_evidence(
        product, engineer, text="TLS scan of the public hosts: grade A.", controls=[tls]
    )

    pentest = VerificationPlan.objects.create(
        portfolio_item=item,
        name="Yearly pentest",
        type=VerificationPlan.Type.PENTEST,
        description="By an outside team, on the staging environment.",
        owner=people.admin.user,
        start_date=timezone.localdate(),
        due_date=timezone.localdate() + timedelta(days=30),
    )
    evidence.add_test(pentest, item, people.admin, controls=[login])
    evidence.add_test(pentest, item, people.admin, controls=[secrets])
    evidence.add_test(
        pentest, item, people.admin, name="Try to read another customer's orders"
    )
    requirements.write_requirement(
        item,
        people.admin,
        name="Support staff see only the orders they work on",
        description="Asked for by the privacy officer.",
    )

    place_order = UseCase.objects.create(
        threat_model=threat_model,
        name="Place an order",
        description="A signed-in customer orders and pays.",
    )
    bulk_orders = AbuseCase.objects.create(
        threat_model=threat_model,
        name="Order with stolen cards",
        description="A script places many small orders to find cards that work.",
    )
    set_abuse_case_links(bulk_orders, use_cases=[place_order])
    Assumption.objects.create(
        blueprint=threat_model.default_blueprint,
        description="AWS keeps the managed services patched.",
        topic="technical",
    )

    versions.attest(threat_model, engineer, note="First pass on the whole diagram")

    # After the version, so the model shows "changed since".
    export = create_threat(
        threat_model,
        engineer,
        targets=[component["DynamoDB"]],
        name="Support agent copies all customer orders",
        description=(
            "A support account can read every order, so one stolen password is "
            "enough to copy them all."
        ),
        severity="high",
        threat_actor_text="A support agent, or whoever has the password",
    )

    _add_risks(
        item, people, orders, no_login, export, exposed_bucket, login, public_access
    )


def _add_risks(
    item, people, orders, no_login, export, exposed_bucket, login, public_access
) -> None:
    grc = people.grc
    leak = risks.create_risk(
        item,
        grc,
        threats=[no_login, export],
        name="Customer orders become public",
        statement=(
            "Someone without an account reads customer orders through the API, so "
            "we break privacy law and lose customers."
        ),
        inherent_likelihood=4,
        inherent_impact=4,
        target_level="low",
        owner=people.admin.user,
    )
    risks.add_response(
        leak,
        grc,
        strategy="reduce",
        description="Fix the open route and limit what support can read.",
        controls=[login],
        priority="high",
        target_date=timezone.localdate() + timedelta(days=60),
    )
    documents = risks.create_risk(
        item,
        grc,
        threats=[exposed_bucket],
        name="Uploaded documents leak",
        statement="A public bucket shows customer documents to anyone.",
        inherent_likelihood=4,
        inherent_impact=5,
        owner=grc.user,
    )
    risks.add_response(
        documents,
        grc,
        strategy="reduce",
        controls=[public_access],
        status="implemented",
    )
    outage = risks.create_risk(
        item,
        grc,
        business_objectives=[orders],
        name="An AWS region outage stops orders",
        statement="The region fails, so nobody can order until it is back.",
        inherent_likelihood=2,
        inherent_impact=4,
        owner_name="Head of Operations",
    )
    risks.add_response(
        outage,
        grc,
        strategy="accept",
        description="A second region costs more than a day of orders.",
        status="approved",
    )
    risks.create_risk(
        item,
        grc,
        business_objectives=[orders],
        name="The payment provider raises its prices",
        methodology="manual",
        rationale="No figures yet. Sales expects it within a year.",
        manual_inherent_level="medium",
    )
    risks.start_assessment(
        item,
        assessors=[grc.user],
        name=f"Yearly review {timezone.localdate().year}",
        cadence="periodic",
        performed_at=timezone.localdate(),
        scope="The web app in production",
    )


def _fill_tenant_platform(threat_model, items, people) -> None:
    """Mostly untouched, so there are suggestions to pick from."""
    admin = people.admin
    tls = controls.find_control(
        items["Tenant platform"], _entry(CountermeasureLibrary, "tls-encryption")
    )
    flow = threat_model.flows.order_by("pk").first()
    threat = _library_threat(threat_model, admin, "dataflow-eavesdropping", flow)
    if tls is not None:
        controls.link_control(threat, tls, admin)
