"""A threat model with one of everything a CycloneDX document can carry."""

from datetime import UTC, datetime

from apps.compliance.models import (
    ItemFramework,
    StandardFramework,
    StandardRequirement,
)
from apps.controls import services
from apps.controls.requirements import link_requirement, write_requirement
from apps.core.actors import Actor
from apps.diagrams.models import DFD
from apps.organizations.models import User
from apps.organizations.testing import (
    add_member,
    make_item,
    make_organization,
    root_item,
)
from apps.packs.models import LibraryPack
from apps.references.models import ExternalReference
from apps.systems.models import (
    Boundary,
    BusinessObjective,
    ComponentDataAsset,
    ComponentLibrary,
    DataAsset,
    Flow,
    FlowAsset,
    OrgsystemComponent,
    Zone,
)
from apps.threat_models.models import (
    AbuseCase,
    Assumption,
    AssumptionComponent,
    Blueprint,
    OutOfScopeItem,
    ThreatModel,
    ThreatModelRelationship,
    UseCase,
)
from apps.threat_models.use_cases import set_abuse_case_links, set_use_case_links
from apps.threats.models import (
    CountermeasureLibrary,
    ExternalTaxonomy,
    TaxonomyEntry,
    ThreatLibrary,
    ThreatPersona,
    ThreatSource,
)
from apps.threats.services import create_threat


class Library:
    """One pack version with a component, a threat, a countermeasure, two
    taxonomies and a framework."""

    def __init__(self, organization, version="2026.11.27.1"):
        self.pack = LibraryPack.objects.create(
            slug="core", name="Core", version=version
        )
        entry = {"source_pack": self.pack}
        self.component = ComponentLibrary.objects.create(
            **entry,
            slug="aurora",
            name="Aurora",
            category="datastore",
            component_type="database",
            provider="aws",
        )
        self.threat = ThreatLibrary.objects.create(
            **entry, slug="sqli", name="SQL injection", description="From the library"
        )
        self.countermeasure = CountermeasureLibrary.objects.create(
            **entry, slug="tls", name="TLS everywhere", category="preventive"
        )
        self.entries = {}
        for slug, external_id, title in (
            ("stride", "tampering", "Tampering"),
            ("cwe", "CWE-89", "SQL Injection"),
            ("capec", "CAPEC-66", "SQL Injection attack"),
        ):
            taxonomy = ExternalTaxonomy.objects.create(**entry, slug=slug, name=slug)
            self.entries[slug] = TaxonomyEntry.objects.create(
                taxonomy=taxonomy, external_id=external_id, title=title
            )
        self.framework = StandardFramework.objects.create(
            **entry, slug="asvs", name="ASVS", version="5"
        )
        self.requirement = StandardRequirement.objects.create(
            organization=organization,
            source="framework",
            framework=self.framework,
            section_code="4.1",
            name="Encrypt in transit",
        )


class Example:
    """Quillfin > Wallet > API and App. The model is on the API."""

    def __init__(self):
        self.organization = make_organization("Quillfin")
        root = root_item(self.organization)
        self.wallet = make_item(root, "Wallet", type_name="Product")
        self.api = make_item(self.wallet, "Wallet API")
        self.app = make_item(self.wallet, "Mobile app")
        self.reviewer = self.person("reviewer", "security")
        self.engineer = self.person("engineer", "engineer")
        self.library = Library(self.organization)
        ItemFramework.objects.create(
            portfolio_item=self.wallet, framework=self.library.framework
        )

    def person(self, name, preset) -> Actor:
        user = User.objects.create_user(
            email=f"{name}@example.com", password="x", name=name.capitalize()
        )
        add_member(self.organization, user, preset)
        return Actor(user)

    def empty_model(self, name="Wallet API model", item=None) -> ThreatModel:
        return ThreatModel.objects.create(
            portfolio_item=item or self.api, name=name, created_by=self.engineer.user
        )

    def full_model(self) -> ThreatModel:
        self.model = self.empty_model()
        self.model.description = "How the API is attacked"
        self.model.methodologies = ["STRIDE", "Our own checklist"]
        self.model.lifecycle_phase = "design"
        self.model.save()
        self._structure()
        self._context()
        self._threats()
        self._controls()
        self._references()
        return self.model

    def _structure(self) -> None:
        self.blueprint = blueprint = self.model.default_blueprint
        blueprint.scope_description = "The API and its database"
        blueprint.save()
        self.internet = Zone.objects.create(
            blueprint=blueprint, name="Internet", zone_type="network", trust_level=10
        )
        self.internal = Zone.objects.create(
            blueprint=blueprint, name="Internal", zone_type="network", trust_level=70
        )
        self.boundary = Boundary.objects.create(
            blueprint=blueprint,
            zone_a=self.internet,
            zone_b=self.internal,
            label="Edge",
            boundary_type="trust",
            authentication=["mfa"],
            logging=True,
            rate_limit="100/s",
        )
        self.customer = OrgsystemComponent.objects.create(
            blueprint=blueprint,
            name="Customer",
            category="external_human_actor",
            zone=self.internet,
        )
        self.service = OrgsystemComponent.objects.create(
            blueprint=blueprint,
            name="API server",
            category="process",
            zone=self.internal,
            description="Go",
        )
        self.database = OrgsystemComponent.objects.create(
            blueprint=blueprint,
            name="Accounts",
            category="datastore",
            zone=self.internal,
            data_store_type="relational",
            component_library=self.library.component,
            component_type="database",
            provider="aws",
        )
        self.balances = DataAsset.objects.create(
            blueprint=blueprint,
            name="Balances",
            classification="confidential",
            confidentiality="high",
            integrity="high",
            availability="low",
            compliance_tags=["GDPR"],
            data_sensitivity=["pii"],
        )
        ComponentDataAsset.objects.create(
            component=self.database,
            data_asset=self.balances,
            data_state="at_rest",
            volume="10 GB",
            encrypted=True,
        )
        self.request = Flow.objects.create(
            blueprint=blueprint,
            source_component=self.customer,
            dest_component=self.service,
            label="Read balance",
            protocol="HTTPS",
            port=443,
            encrypted=True,
            has_sensitive_data=True,
        )
        self.query = Flow.objects.create(
            blueprint=blueprint,
            source_component=self.service,
            dest_component=self.database,
            label="Query",
        )
        FlowAsset.objects.create(
            flow=self.query,
            data_asset=self.balances,
            protection_method="encrypted",
            encryption_type="TLS",
        )
        OutOfScopeItem.objects.create(
            blueprint=blueprint, name="Card network", reason="Someone else's"
        )
        DFD.objects.create(
            blueprint=blueprint,
            name="Main",
            is_primary=True,
            canvas_data={
                "nodes": [
                    {
                        "id": "n1",
                        "type": "process",
                        "position": {"x": 10, "y": 20},
                        "data": {
                            "label": "API server",
                            "component_id": self.service.pk,
                        },
                    },
                    {
                        "id": "note",
                        "type": "textbox",
                        "position": {"x": 0, "y": 0},
                        "data": {"text": "Phase one"},
                    },
                ],
                "edges": [],
            },
        )
        self.second_view = Blueprint.objects.create(
            threat_model=self.model,
            name="Deployment",
            model_types=["deployment"],
            display_order=1,
        )
        OrgsystemComponent.objects.create(
            blueprint=self.second_view, name="Cluster", category="process"
        )
        DFD.objects.create(
            blueprint=self.second_view,
            name="Cluster",
            is_primary=True,
            canvas_data={"nodes": [], "edges": []},
        )

    def _context(self) -> None:
        assumption = Assumption.objects.create(
            blueprint=self.blueprint,
            description="TLS keys are rotated",
            topic="security",
            validity="verified",
            impact="Traffic can be read",
            owner=self.engineer.user,
        )
        AssumptionComponent.objects.create(
            assumption=assumption, component=self.service
        )
        Assumption.objects.create(
            blueprint=self.blueprint, description="No VPN", owner_name="Network team"
        )
        self.objective = BusinessObjective.objects.create(
            portfolio_item=self.wallet, name="Keep money safe", criticality="critical"
        )
        self.use_case = UseCase.objects.create(
            threat_model=self.model,
            name="See balance",
            flow_data={
                "preconditions": ["Signed in"],
                "main_flow": [{"number": 1, "description": "Opens the app"}],
            },
        )
        set_use_case_links(
            self.use_case,
            components=[self.service],
            flows=[self.request],
            business_objectives=[self.objective],
        )
        self.other_model = self.empty_model("App model", self.app)
        ThreatModelRelationship.objects.create(
            source_threat_model=self.model,
            target_threat_model=self.other_model,
            relation_type="depends-on",
        )

    def _threats(self) -> None:
        self.insider = ThreatPersona.objects.create(
            threat_model=self.model,
            symbolic_name="malicious-insider",
            name="Malicious insider",
            skill_level="high",
            motivation="Money",
        )
        source, _ = ThreatSource.objects.get_or_create(
            slug="adversarial", defaults={"name": "Adversarial"}
        )
        self.injection = create_threat(
            self.model,
            self.engineer,
            threat_library=self.library.threat,
            targets=[self.database, self.query],
            likelihood=4,
            impact=5,
            actor_persona=self.insider,
            intent="targeted",
            access_level="internal",
            impact_description="Reads every balance",
            data_at_stake=[self.balances],
            taxonomy_entries=list(self.library.entries.values()),
            threat_sources=[source],
            business_objectives=[self.objective],
            vulnerabilities=[
                {
                    "vulnerability_id": "CVE-2026-1234",
                    "severity": "high",
                    "url": "https://nvd.nist.gov/vuln/detail/CVE-2026-1234",
                }
            ],
            triage_status="mitigate",
        )
        self.accepted = create_threat(
            self.model,
            self.engineer,
            name="Data centre fire",
            whole_system=True,
            severity="low",
            triage_status="accept",
            decision_rationale="The provider replicates",
            threat_actor_text="Nobody",
        )
        self.edge_threat = create_threat(
            self.model, self.engineer, name="Spoofed client", targets=[self.boundary]
        )
        self.abuse_case = AbuseCase.objects.create(
            threat_model=self.model,
            name="Dump the accounts",
            abuser=self.insider,
            flow_data={"main_flow": [{"number": 1, "description": "Connects"}]},
        )
        set_abuse_case_links(
            self.abuse_case,
            use_cases=[self.use_case],
            components=[self.database],
            threats=[self.injection],
        )

    def _controls(self) -> None:
        self.tls = services.create_control(
            self.wallet,
            self.reviewer,
            countermeasure_library=self.library.countermeasure,
            status="implemented",
            owner_name="Platform team",
        )
        self.parameters = services.create_control(
            self.api,
            self.engineer,
            name="Parameterized queries",
            category="preventive",
            status="planned",
            effectiveness=0.8,
            owner=self.engineer.user,
            implemented_by_parties=["Wallet squad"],
        )
        services.link_control(self.injection, self.tls, self.engineer)
        services.link_control(
            self.injection,
            self.parameters,
            self.engineer,
            targets=[self.query],
            implemented_by=[self.service],
        )
        services.link_control(self.edge_threat, self.tls, self.engineer)
        self.written = write_requirement(
            self.api,
            self.reviewer,
            threats=[self.accepted],
            name="Encrypt backups",
            rationale="Policy",
            priority="high",
            acceptance_criteria=[{"id": "a", "description": "A backup is unreadable"}],
        )
        link_requirement(self.written, self.parameters, self.api, self.reviewer)
        link_requirement(
            self.library.requirement, self.parameters, self.api, self.reviewer
        )

    def _references(self) -> None:
        def refer(**values):
            ExternalReference.objects.create(**values)

        refer(
            control=self.parameters,
            relation="related",
            url="https://tickets.example.com/7",
        )
        refer(
            control=self.parameters,
            relation="same-as",
            source="grc",
            external_id="CTL-7",
            url="https://grc.example.com/7",
            external_version="3",
            last_synced_at=datetime(2026, 12, 1, 8, 30, tzinfo=UTC),
        )
        refer(
            requirement=self.written,
            relation="same-as",
            source="grc",
            external_id="REQ-1",
        )
        refer(
            threat=self.injection,
            relation="related",
            source="jira-acme",
            external_id="SEC-12",
            url="https://jira.example.com/browse/SEC-12",
        )
        refer(
            component=self.service,
            relation="same-as",
            source="aws",
            external_id="arn:aws:ecs:eu-west-1:1:service/api",
        )
        # A data store has no externalReferences in CycloneDX.
        refer(
            component=self.database,
            relation="same-as",
            source="cmdb",
            external_id="DB-9",
            url="https://cmdb.example.com/DB-9",
        )
