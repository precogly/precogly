"""Every enum the adapter writes, and the maps between our values and the spec's.

One source for both directions (G9). A backend test compares each list with
the pinned schema, so a re-pin shows exactly what changed. The guest editor's
copy is generated from this module.
"""

from apps.systems.crossing import (
    ASSET_TYPES,
    BOUNDARY_TYPES,
    FLOW_TYPES,
    ZONE_TYPES,
)

__all__ = ["ASSET_TYPES", "BOUNDARY_TYPES", "FLOW_TYPES", "ZONE_TYPES"]

DATA_STORE_TYPES = (
    "block",
    "blockchain",
    "cache",
    "column-family",
    "data-lake",
    "data-warehouse",
    "document",
    "event-log",
    "file",
    "graph",
    "hierarchical",
    "in-memory",
    "key-value",
    "ledger",
    "message-queue",
    "multi-model",
    "object",
    "registry",
    "relational",
    "search",
    "spatial",
    "time-series",
    "vector",
)

MODEL_TYPES = (
    "architecture",
    "behavioral",
    "conceptual",
    "data-flow",
    "deployment",
    "logical",
    "network",
    "operational",
    "physical",
    "process",
)

VISUALIZATION_TYPES = (
    "activity",
    "architecture",
    "attack-tree",
    "block",
    "class",
    "code",
    "communication",
    "component",
    "container",
    "context",
    "data-flow",
    "deployment",
    "entity",
    "flowchart",
    "matrix",
    "mind-map",
    "network",
    "process",
    "sequence",
    "state",
    "timing",
    "use-case",
)

DATA_CLASSIFICATIONS = (
    "confidential",
    "internal",
    "public",
    "restricted",
    "classified",
)

METADATA_COMPONENT_TYPES = (
    "application",
    "framework",
    "library",
    "container",
    "platform",
    "operating-system",
    "device",
    "device-driver",
    "firmware",
    "file",
    "machine-learning-model",
    "data",
    "cryptographic-asset",
    "material",
    "service",
)

# The severity CycloneDX gives a risk score, and the ones a vulnerability report has.
SEVERITIES = ("negligible", "low", "medium", "high", "critical")
VULNERABILITY_SEVERITIES = ("critical", "high", "medium", "low", "info")

RISK_DOMAINS = (
    "security",
    "privacy",
    "operational",
    "financial",
    "regulatory",
    "strategic",
    "reputation",
    "safety",
    "environmental",
    "supply-chain",
    "technical",
    "project",
    "ethical",
    "societal",
    "human-rights",
    "fairness",
    "health",
    "legal",
)
ASSESSMENT_TYPES = (
    "security",
    "privacy",
    "operational",
    "safety",
    "financial",
    "environmental",
    "supply-chain",
    "compliance",
    "data-protection-impact",
    "fundamental-rights-impact",
    "ai-impact",
    "business-impact",
    "third-party",
    "threat",
    "vulnerability",
    "model-risk",
    "fraud",
)

REQUIREMENT_PRIORITIES = ("critical", "high", "medium", "low")
CRITERION_STATUSES = ("pending", "passed", "failed")

THREAT_TAXONOMIES = ("STRIDE", "LINDDUN", "MAESTRO", "MITRE-ATTACK")

THREAT_CATEGORIES = {
    "STRIDE": (
        "spoofing",
        "tampering",
        "repudiation",
        "information-disclosure",
        "denial-of-service",
        "elevation-of-privilege",
    ),
    "LINDDUN": (
        "linkability",
        "identifiability",
        "non-repudiation",
        "detectability",
        "disclosure-of-information",
        "unawareness",
        "non-compliance",
    ),
    "MAESTRO": (
        "foundation-models",
        "data-operations",
        "agent-frameworks",
        "deployment-and-infrastructure",
        "evaluation-and-observability",
        "security-and-compliance",
        "agent-ecosystem",
    ),
    "MITRE-ATTACK": (
        "reconnaissance",
        "resource-development",
        "initial-access",
        "execution",
        "persistence",
        "privilege-escalation",
        "defense-evasion",
        "credential-access",
        "discovery",
        "lateral-movement",
        "collection",
        "command-and-control",
        "exfiltration",
        "impact",
    ),
}

THREAT_ORIGINS = ("adversarial", "accidental", "structural", "environmental")

SCENARIO_INTENTS = ("accidental", "opportunistic", "targeted", "persistent")

SCENARIO_ACCESS_LEVELS = ("none", "external", "internal", "privileged", "physical")

PERSONA_ARCHETYPES = (
    "end-user",
    "power-user",
    "administrator",
    "developer",
    "operator",
    "internal",
    "external",
    "anonymous",
    "guest",
    "customer",
    "partner",
    "supplier",
    "vendor",
    "contractor",
    "third-party",
    "auditor",
    "researcher",
    "regulator",
    "law-enforcement",
    "attacker",
    "insider-threat",
    "hacktivist",
    "nation-state",
    "organized-crime",
    "competitor",
    "public",
)

# Archetypes that mark a party as a threat actor on import (M10).
ATTACKER_ARCHETYPES = (
    "attacker",
    "insider-threat",
    "hacktivist",
    "nation-state",
    "organized-crime",
    "competitor",
)

# Our taxonomy slugs -> the spec's taxonomy names. Anything else is carried
# as `precogly:taxonomy`.
TAXONOMY_SLUG_TO_SPEC = {
    "stride": "STRIDE",
    "linddun": "LINDDUN",
    "maestro": "MAESTRO",
    "mitre-attack": "MITRE-ATTACK",
    "mitre_attack": "MITRE-ATTACK",
    "mitre-att&ck": "MITRE-ATTACK",
    "attack": "MITRE-ATTACK",
}

# A CWE entry is a weakness of a threat, not a category.
CWE_TAXONOMY = "cwe"

CONTROL_CATEGORIES = (
    "preventive",
    "detective",
    "corrective",
    "compensating",
    "deterrent",
    "recovery",
)

IMPLEMENTATION_STATUSES = (
    "recommended",
    "proposed",
    "approved",
    "rejected",
    "planned",
    "in-progress",
    "implemented",
    "verified",
    "decommissioned",
)

TRUST_LEVELS = ("untrusted", "semi-trusted", "trusted", "highly-trusted")


def trust_level_name(level: int) -> str:
    """The spec's trust level for a 0 to 100 value, by fixed ranges (section 9.4)."""
    if level <= 25:
        return "untrusted"
    if level <= 50:
        return "semi-trusted"
    if level <= 75:
        return "trusted"
    return "highly-trusted"


# The media type that marks a visualization attachment as a Precogly canvas
# (G5, D14). Import recognises our canvases by it.
PRECOGLY_DFD_MEDIA_TYPE = "application/vnd.precogly.dfd+json"

# Spec asset type -> Precogly component category, for documents from other
# tools. Our own documents carry `precogly:category`, which wins.
ASSET_TYPE_TO_CATEGORY = {
    "actor": "external_human_actor",
    "agent": "external_system_actor",
    "system": "external_system_actor",
    "subsystem": "external_system_actor",
    "data-store": "datastore",
    "cache": "datastore",
    "queue": "datastore",
    "stream": "datastore",
}
DEFAULT_CATEGORY = "process"

# Precogly data store type (free text today) -> spec data store type.
DATA_STORE_TYPE_TO_SPEC = {
    "relational": "relational",
    "sql": "relational",
    "document": "document",
    "nosql": "document",
    "key_value": "key-value",
    "key-value": "key-value",
    "graph": "graph",
    "file": "file",
    "object": "object",
    "blob": "object",
    "cache": "cache",
    "queue": "message-queue",
    "message_queue": "message-queue",
    "search": "search",
    "time_series": "time-series",
    "vector": "vector",
    "data_lake": "data-lake",
    "data_warehouse": "data-warehouse",
}
SPEC_TO_DATA_STORE_TYPE = {
    spec: ours for ours, spec in reversed(list(DATA_STORE_TYPE_TO_SPEC.items()))
}

# DFD diagram type -> spec visualization type.
DIAGRAM_TYPE_TO_VISUALIZATION_TYPE = {
    "context": "context",
    "level1": "data-flow",
    "level2": "data-flow",
}


def custom_type(name: str, description: str = "") -> dict:
    """The spec's custom-type object, for a value outside an enum."""
    value = {"name": name}
    if description:
        value["description"] = description
    return value


def type_name(value) -> str:
    """The name of a spec type value: the string itself or the custom object's name."""
    if isinstance(value, dict):
        return str(value.get("name", ""))
    return str(value or "")


# Keys whose values are refs to elements of the same document: every property
# the pinned schema types as a ref or a list of refs, except the ones that hold
# plain strings elsewhere (``validation.ref_keys_in_schema``). ``source`` is
# checked only where it sits next to ``destination``, as on a flow.
# A test derives the set from the schema and fails when this list differs, so a
# re-pin shows what to add. The guest editor gets it through
# ``frontend/scripts/generate-cyclonedx-spec.mjs``.
REF_KEYS = (
    "abuseCases",
    "abuser",
    "access",
    "actor",
    "actors",
    "addresses",
    "affects",
    "affiliation",
    "aggregates",
    "algorithmRef",
    "appliesTo",
    "asserter",
    "assessor",
    "assets",
    "associates",
    "attackPattern",
    "attackPatterns",
    "attackTrees",
    "attributedTo",
    "behaviors",
    "boundary",
    "boundaryCrossed",
    "businessObjectives",
    "children",
    "claims",
    "collection",
    "componentRef",
    "composes",
    "configurationRef",
    "contains",
    "controls",
    "controlsAtBoundary",
    "counterClaims",
    "counterEvidence",
    "damageScenarios",
    "dataSets",
    "dataStore",
    "datasets",
    "delegatedBy",
    "dependsOn",
    "destination",
    "disposal",
    "doActivity",
    "effect",
    "elements",
    "evaluationDatasets",
    "evidence",
    "excludedComponents",
    "exploits",
    "flows",
    "formula",
    "generalizes",
    "graph",
    "implementedBy",
    "includedComponents",
    "issuer",
    "members",
    "mitigatingControls",
    "mitigationStrategies",
    "mitigations",
    "onEntry",
    "onExit",
    "parent",
    "party",
    "partyRef",
    "patentRefs",
    "performedBy",
    "process",
    "processing",
    "provides",
    "realizes",
    "ref",
    "relatedAssets",
    "relatedBehaviors",
    "relatedBusinessObjectives",
    "relatedClaims",
    "relatedDamageScenarios",
    "relatedRequirements",
    "relatedStandards",
    "relatedThreats",
    "relatedVulnerabilities",
    "relatedWeaknesses",
    "requirement",
    "requirementRefs",
    "requirements",
    "riskAppetites",
    "risks",
    "root",
    "ruleset",
    "satisfies",
    "serves",
    "sharing",
    "source",
    "sourceAttributes",
    "subject",
    "subjects",
    "target",
    "targetAttributes",
    "threatProfile",
    "threats",
    "threatsAtBoundary",
    "tools",
    "triggeredBy",
    "useCaseRefs",
    "useCases",
    "weakness",
    "zone",
    "zones",
)
