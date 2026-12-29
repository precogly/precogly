/**
 * GENERATED FILE. Do not edit by hand: run `node scripts/generate-cyclonedx-spec.mjs`
 * from `frontend/`.
 *
 * Mirrors the backend's one source for CycloneDX TM-BOM spec values and
 * `precogly:` property names (plan section 9.6):
 *   backend/apps/threat_models/tmbom/properties.py
 *   backend/apps/threat_models/tmbom/spec_values.py
 *   backend/apps/systems/crossing.py
 *
 * `__tests__/cyclonedx-spec.test.ts` regenerates this file in memory and
 * fails when the committed copy differs.
 */

export interface PrecoglyPropertyEntry {
  name: string
  owner: string
  valueType: string
  description: string
}

export const PROPERTY_PREFIX = "precogly:"

export const PROPERTY_OWNER = {
  "DOCUMENT": "document",
  "THREAT": "threat",
  "SCENARIO": "scenario",
  "CONTROL": "control",
  "ZONE": "zone",
  "FLOW": "flow",
  "ASSET": "asset",
  "DATA_STORE": "data-store",
  "SCOPE": "scope",
  "VISUALIZATION": "visualization",
  "ITEM": "item",
  "PERSONA_PARTY": "persona-party",
  "ACTOR": "actor",
  "REQUIREMENT": "requirement",
  "ASSESSMENT": "assessment",
  "DATA_SET": "data-set",
  "USE_CASE": "use-case",
  "RISK": "risk",
  "EXTERNAL_REFERENCE": "external-reference",
} as const

export const PROPERTY_VALUE_TYPE = {
  "STRING": "string",
  "INTEGER": "integer",
  "BOOLEAN": "boolean",
  "DATE": "date",
  "JSON": "json",
} as const

/** The `precogly:` property registry, in the order the backend declares it. */
export const PRECOGLY_PROPERTIES: readonly PrecoglyPropertyEntry[] = [
  {
    "name": "precogly:threat-model-name",
    "owner": "document",
    "valueType": "string",
    "description": "The threat model's own name. CycloneDX names the system, not the model.",
  },
  {
    "name": "precogly:threat-model-description",
    "owner": "document",
    "valueType": "string",
    "description": "The threat model's own description.",
  },
  {
    "name": "precogly:item",
    "owner": "document",
    "valueType": "string",
    "description": "The portfolio item the model belongs to: a BOM-Link into the portfolio document.",
  },
  {
    "name": "precogly:next-threat-number",
    "owner": "document",
    "valueType": "integer",
    "description": "The model's next threat number, so a reopened file never reuses one.",
  },
  {
    "name": "precogly:out-of-scope",
    "owner": "scope",
    "valueType": "json",
    "description": "An out-of-scope item whose name matches no component: {name, reason}.",
  },
  {
    "name": "precogly:diagram-type",
    "owner": "visualization",
    "valueType": "string",
    "description": "The DFD level (context, level1, level2) of a Precogly canvas visualization.",
  },
  {
    "name": "precogly:primary",
    "owner": "visualization",
    "valueType": "boolean",
    "description": "True on the blueprint's primary DFD, the one that syncs to rows.",
  },
  {
    "name": "precogly:category",
    "owner": "asset",
    "valueType": "string",
    "description": "Precogly's DFD role of a component: process, datastore, external_human_actor or external_system_actor.",
  },
  {
    "name": "precogly:actor-type",
    "owner": "asset",
    "valueType": "string",
    "description": "The actor or system type chosen on an external actor component.",
  },
  {
    "name": "precogly:data-sensitivity",
    "owner": "asset",
    "valueType": "string",
    "description": "The data sensitivity level chosen on a process or data store.",
  },
  {
    "name": "precogly:library-component",
    "owner": "asset",
    "valueType": "json",
    "description": "The library component it was made from: {pack, version, id}. Also read on data stores.",
  },
  {
    "name": "precogly:component-type",
    "owner": "asset",
    "valueType": "string",
    "description": "The component type copied from the library. Also read on data stores.",
  },
  {
    "name": "precogly:provider",
    "owner": "asset",
    "valueType": "string",
    "description": "The provider copied from the library; a data store writes it as vendor instead.",
  },
  {
    "name": "precogly:parent",
    "owner": "asset",
    "valueType": "string",
    "description": "refId of the component this one sits inside. Also read on data stores.",
  },
  {
    "name": "precogly:relationship",
    "owner": "asset",
    "valueType": "string",
    "description": "On a system asset that stands for another threat model: depends-on, related-to or superseded-by.",
  },
  {
    "name": "precogly:data-store-type",
    "owner": "data-store",
    "valueType": "string",
    "description": "Precogly's own data store type value when it is not a spec value.",
  },
  {
    "name": "precogly:library-threat",
    "owner": "threat",
    "valueType": "json",
    "description": "The library threat it came from: {pack, version, id}.",
  },
  {
    "name": "precogly:severity",
    "owner": "threat",
    "valueType": "string",
    "description": "The severity a person picked, while likelihood or impact is not set.",
  },
  {
    "name": "precogly:taxonomy",
    "owner": "threat",
    "valueType": "json",
    "description": "A taxonomy entry that is no spec category and no weakness: {taxonomy_slug, external_id, title}.",
  },
  {
    "name": "precogly:threat-sources",
    "owner": "threat",
    "valueType": "json",
    "description": "Slugs of the NIST SP 800-30 threat sources, when they are not one origin.",
  },
  {
    "name": "precogly:number",
    "owner": "scenario",
    "valueType": "integer",
    "description": "The threat's number (T7 is 7).",
  },
  {
    "name": "precogly:triage-status",
    "owner": "scenario",
    "valueType": "string",
    "description": "Triage decision: open, accept, mitigate, delegate or eliminate.",
  },
  {
    "name": "precogly:decision-rationale",
    "owner": "scenario",
    "valueType": "string",
    "description": "Why the threat was triaged this way.",
  },
  {
    "name": "precogly:impact-description",
    "owner": "scenario",
    "valueType": "string",
    "description": "What the attacker achieves.",
  },
  {
    "name": "precogly:actor-text",
    "owner": "actor",
    "valueType": "string",
    "description": "The free-text attacker of a threat, declared once as an actor.",
  },
  {
    "name": "precogly:persona-symbolic-name",
    "owner": "persona-party",
    "valueType": "string",
    "description": "The persona's symbolic name.",
  },
  {
    "name": "precogly:persona-is-person",
    "owner": "persona-party",
    "valueType": "boolean",
    "description": "Whether the persona is a person rather than a system or group.",
  },
  {
    "name": "precogly:persona-malicious-intent",
    "owner": "persona-party",
    "valueType": "boolean",
    "description": "Whether the persona acts with malicious intent.",
  },
  {
    "name": "precogly:persona-skill-level",
    "owner": "persona-party",
    "valueType": "string",
    "description": "The persona's skill level.",
  },
  {
    "name": "precogly:persona-motivation",
    "owner": "persona-party",
    "valueType": "string",
    "description": "The persona's motivation, as text.",
  },
  {
    "name": "precogly:persona-resources",
    "owner": "persona-party",
    "valueType": "string",
    "description": "The persona's resources, as text.",
  },
  {
    "name": "precogly:persona-objectives",
    "owner": "persona-party",
    "valueType": "string",
    "description": "The persona's objectives, as text.",
  },
  {
    "name": "precogly:owning-item",
    "owner": "control",
    "valueType": "string",
    "description": "refId of the portfolio item the control belongs to.",
  },
  {
    "name": "precogly:library-countermeasure",
    "owner": "control",
    "valueType": "json",
    "description": "The library countermeasure it came from: {pack, version, id}. Not on a custom control.",
  },
  {
    "name": "precogly:addresses",
    "owner": "requirement",
    "valueType": "json",
    "description": "refIds of the threats the requirement addresses.",
  },
  {
    "name": "precogly:source",
    "owner": "requirement",
    "valueType": "string",
    "description": "threat or test, for a requirement that came from one.",
  },
  {
    "name": "precogly:trust-level",
    "owner": "zone",
    "valueType": "integer",
    "description": "The zone's trust level, 0 to 100; absent when not set.",
  },
  {
    "name": "precogly:port",
    "owner": "flow",
    "valueType": "integer",
    "description": "The flow's port.",
  },
  {
    "name": "precogly:has-sensitive-data",
    "owner": "flow",
    "valueType": "boolean",
    "description": "True when the flow carries sensitive data.",
  },
  {
    "name": "precogly:data-classification",
    "owner": "flow",
    "valueType": "json",
    "description": "The flow's data classification tags.",
  },
  {
    "name": "precogly:flow-data",
    "owner": "flow",
    "valueType": "json",
    "description": "Per data set the flow carries, how it is protected: [{dataSet, protectionMethod, encryptionType, format, sensitivityOverride}].",
  },
  {
    "name": "precogly:confidentiality",
    "owner": "data-set",
    "valueType": "string",
    "description": "The data set's confidentiality need: low, medium or high.",
  },
  {
    "name": "precogly:integrity",
    "owner": "data-set",
    "valueType": "string",
    "description": "The data set's integrity need: low, medium or high.",
  },
  {
    "name": "precogly:availability",
    "owner": "data-set",
    "valueType": "string",
    "description": "The data set's availability need: low, medium or high.",
  },
  {
    "name": "precogly:data-sensitivity-tags",
    "owner": "data-set",
    "valueType": "json",
    "description": "The data set's sensitivity tags (pii, phi, pci and so on).",
  },
  {
    "name": "precogly:placements",
    "owner": "data-set",
    "valueType": "json",
    "description": "Per placement, what the spec placement cannot hold: [{dataStore, dataState, volume}].",
  },
  {
    "name": "precogly:abuse-cases",
    "owner": "use-case",
    "valueType": "json",
    "description": "refIds of the abuse cases that misuse this use case.",
  },
  {
    "name": "precogly:triggered-by-version",
    "owner": "assessment",
    "valueType": "string",
    "description": "BOM-Link of the threat model version that triggered the assessment.",
  },
  {
    "name": "precogly:ownership",
    "owner": "item",
    "valueType": "json",
    "description": "The owning OU and the OUs with access: {owner, access}, as party refIds.",
  },
  {
    "name": "precogly:item-type",
    "owner": "item",
    "valueType": "string",
    "description": "The item's type, such as Product.",
  },
  {
    "name": "precogly:criticality",
    "owner": "item",
    "valueType": "string",
    "description": "critical, high, moderate or low.",
  },
  {
    "name": "precogly:lifecycle-state",
    "owner": "item",
    "valueType": "string",
    "description": "development, production or decommissioned.",
  },
  {
    "name": "precogly:placed-on-market-on",
    "owner": "item",
    "valueType": "string",
    "description": "The date the item was placed on the market, as YYYY-MM-DD.",
  },
  {
    "name": "precogly:support-ends-on",
    "owner": "item",
    "valueType": "string",
    "description": "The date its support ends, as YYYY-MM-DD.",
  },
  {
    "name": "precogly:data-handled",
    "owner": "item",
    "valueType": "json",
    "description": "The kinds of data the item handles.",
  },
  {
    "name": "precogly:data-classification",
    "owner": "item",
    "valueType": "string",
    "description": "The item's data classification.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "external-reference",
    "valueType": "json",
    "description": "The record in another tool that the link goes to: {relation, source, externalId, externalVersion, lastSyncedAt}.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "asset",
    "valueType": "json",
    "description": "A record in another tool, without a link: {relation, source, externalId, externalVersion, lastSyncedAt}.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "data-store",
    "valueType": "json",
    "description": "A record in another tool: {relation, source, externalId, url, externalVersion, lastSyncedAt}. A data store has no externalReferences.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "threat",
    "valueType": "json",
    "description": "A record in another tool, without a link. As on an asset.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "control",
    "valueType": "json",
    "description": "A record in another tool, without a link. As on an asset.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "requirement",
    "valueType": "json",
    "description": "A record in another tool, without a link. As on an asset.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "risk",
    "valueType": "json",
    "description": "A record in another tool, without a link. As on an asset.",
  },
  {
    "name": "precogly:external-reference",
    "owner": "item",
    "valueType": "json",
    "description": "A record in another tool, without a link. As on an asset.",
  },
]

export const ZONE_TYPES = [
  "availability",
  "compliance",
  "data",
  "deployment",
  "functional",
  "geographic",
  "logical",
  "network",
  "organizational",
  "physical",
  "process",
  "tenant",
  "trust",
] as const

export const BOUNDARY_TYPES = [
  "data",
  "functional",
  "network",
  "organizational",
  "physical",
  "process",
  "trust",
] as const

export const FLOW_TYPES = [
  "control",
  "data",
  "energy",
  "event",
  "financial",
  "message",
  "physical",
  "process",
  "signal",
] as const

export const DATA_LIKE_FLOW_TYPES = [
  "data",
  "message",
  "event",
] as const

export const ANY_FLOW_TYPE = "any"

export const ASSET_TYPES = [
  "actor",
  "agent",
  "api",
  "broker",
  "cache",
  "component",
  "container",
  "data",
  "data-store",
  "device",
  "endpoint",
  "function",
  "gateway",
  "infrastructure",
  "interface",
  "model",
  "module",
  "network",
  "process",
  "queue",
  "resource",
  "service",
  "stream",
  "subsystem",
  "system",
  "tool",
] as const

export const CATEGORY_TO_KIND: Record<string, string> = {
  "process": "process",
  "datastore": "data-store",
  "external_human_actor": "actor",
  "external_system_actor": "actor",
}

export const UNSPECIFIED = "unspecified"

export const AUTHENTICATION_TYPES = [
  "api-key",
  "basic",
  "bearer",
  "biometric",
  "certificate",
  "digest",
  "eap",
  "fido2",
  "form",
  "hmac",
  "jwt",
  "kerberos",
  "ldap",
  "magic-link",
  "mtls",
  "none",
  "ntlm",
  "oauth1",
  "oauth2",
  "oidc",
  "pin",
  "psk",
  "push",
  "radius",
  "saml",
  "scram",
  "session-cookie",
  "ssh",
  "totp",
] as const

export const AUTHORIZATION_TYPES = [
  "abac",
  "acl",
  "capability",
  "dac",
  "mac",
  "none",
  "pbac",
  "radac",
  "rbac",
  "rebac",
] as const

export const NONE = "none"

export const SESSION_MANAGEMENT_KEYS: Record<string, string> = {
  "accessTokenExpires": "bool",
  "accessTokenTtl": "int",
  "refreshToken": "bool",
  "refreshTokenExpires": "bool",
  "refreshTokenTtl": "int",
  "idleTimeout": "int",
  "absoluteTimeout": "int",
  "userLogout": "bool",
  "systemLogout": "bool",
}

export const SESSION_EDITOR_KEYS = [
  "accessTokenExpires",
  "accessTokenTtl",
  "refreshToken",
  "refreshTokenExpires",
  "refreshTokenTtl",
  "userLogout",
  "systemLogout",
] as const

export const CANVAS_SESSION_KEYS: Record<string, string> = {
  "access_token_expires": "accessTokenExpires",
  "access_token_ttl": "accessTokenTtl",
  "has_refresh_token": "refreshToken",
  "refresh_token_expires": "refreshTokenExpires",
  "refresh_token_ttl": "refreshTokenTtl",
  "can_user_logout": "userLogout",
  "can_system_logout": "systemLogout",
}

export const DATA_STORE_TYPES = [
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
] as const

export const MODEL_TYPES = [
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
] as const

export const VISUALIZATION_TYPES = [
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
] as const

export const DATA_CLASSIFICATIONS = [
  "confidential",
  "internal",
  "public",
  "restricted",
  "classified",
] as const

export const METADATA_COMPONENT_TYPES = [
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
] as const

export const SEVERITIES = [
  "negligible",
  "low",
  "medium",
  "high",
  "critical",
] as const

export const VULNERABILITY_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const

export const RISK_DOMAINS = [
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
] as const

export const ASSESSMENT_TYPES = [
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
] as const

export const REQUIREMENT_PRIORITIES = [
  "critical",
  "high",
  "medium",
  "low",
] as const

export const CRITERION_STATUSES = [
  "pending",
  "passed",
  "failed",
] as const

export const THREAT_TAXONOMIES = [
  "STRIDE",
  "LINDDUN",
  "MAESTRO",
  "MITRE-ATTACK",
] as const

export const THREAT_CATEGORIES: Record<string, readonly string[]> = {
  "STRIDE": [
    "spoofing",
    "tampering",
    "repudiation",
    "information-disclosure",
    "denial-of-service",
    "elevation-of-privilege",
  ],
  "LINDDUN": [
    "linkability",
    "identifiability",
    "non-repudiation",
    "detectability",
    "disclosure-of-information",
    "unawareness",
    "non-compliance",
  ],
  "MAESTRO": [
    "foundation-models",
    "data-operations",
    "agent-frameworks",
    "deployment-and-infrastructure",
    "evaluation-and-observability",
    "security-and-compliance",
    "agent-ecosystem",
  ],
  "MITRE-ATTACK": [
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
  ],
}

export const THREAT_ORIGINS = [
  "adversarial",
  "accidental",
  "structural",
  "environmental",
] as const

export const SCENARIO_INTENTS = [
  "accidental",
  "opportunistic",
  "targeted",
  "persistent",
] as const

export const SCENARIO_ACCESS_LEVELS = [
  "none",
  "external",
  "internal",
  "privileged",
  "physical",
] as const

export const PERSONA_ARCHETYPES = [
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
] as const

export const ATTACKER_ARCHETYPES = [
  "attacker",
  "insider-threat",
  "hacktivist",
  "nation-state",
  "organized-crime",
  "competitor",
] as const

export const TAXONOMY_SLUG_TO_SPEC: Record<string, string> = {
  "stride": "STRIDE",
  "linddun": "LINDDUN",
  "maestro": "MAESTRO",
  "mitre-attack": "MITRE-ATTACK",
  "mitre_attack": "MITRE-ATTACK",
  "mitre-att&ck": "MITRE-ATTACK",
  "attack": "MITRE-ATTACK",
}

export const CWE_TAXONOMY = "cwe"

export const CONTROL_CATEGORIES = [
  "preventive",
  "detective",
  "corrective",
  "compensating",
  "deterrent",
  "recovery",
] as const

export const IMPLEMENTATION_STATUSES = [
  "recommended",
  "proposed",
  "approved",
  "rejected",
  "planned",
  "in-progress",
  "implemented",
  "verified",
  "decommissioned",
] as const

export const TRUST_LEVELS = [
  "untrusted",
  "semi-trusted",
  "trusted",
  "highly-trusted",
] as const

export const PRECOGLY_DFD_MEDIA_TYPE = "application/vnd.precogly.dfd+json"

export const ASSET_TYPE_TO_CATEGORY: Record<string, string> = {
  "actor": "external_human_actor",
  "agent": "external_system_actor",
  "system": "external_system_actor",
  "subsystem": "external_system_actor",
  "data-store": "datastore",
  "cache": "datastore",
  "queue": "datastore",
  "stream": "datastore",
}

export const DEFAULT_CATEGORY = "process"

export const DATA_STORE_TYPE_TO_SPEC: Record<string, string> = {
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

export const DIAGRAM_TYPE_TO_VISUALIZATION_TYPE: Record<string, string> = {
  "context": "context",
  "level1": "data-flow",
  "level2": "data-flow",
}

export const REF_KEYS = [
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
] as const
