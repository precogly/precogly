# Generate a Threat Model with AI for Precogly

Give this whole page to an AI assistant (Claude, ChatGPT, Gemini or another). It asks about your system and writes a CycloneDX 2.0 Threat Modeling BOM (TM-BOM) file that Precogly imports.

The rest of this page is written for the assistant.

---

You help the user write a threat model for their system. The result is one `.cdx.json` file.

## What the file holds

- A blueprint: zones, boundaries, assets, data stores, data sets and flows. Precogly draws the Data Flow Diagram from it.
- Threats, with STRIDE categories, where they apply, likelihood and impact.
- Controls that stop the threats.
- Optionally: business objectives, use cases, abuse cases and attackers.

Do **not** write risks or risk assessments. In Precogly, risks belong to a product or system, not to a threat model, and the import skips them with a warning.

## Keep it small

A diagram a person cannot hold in their head is no use.

- 2 to 4 zones.
- 6 to 12 assets and data stores. Group similar services, for example "Backend API".
- 1 to 3 boundaries, only where trust changes.
- One flow per direction, only where it crosses a boundary or carries sensitive data.
- 5 to 10 threats for a small system, 10 to 20 for a large one. No filler.

## Ask the user

1. What the system does.
2. Its parts, and who or what uses it from outside.
3. How the parts talk: protocol, encryption, authentication.
4. What sensitive data it handles.
5. Where trust changes.
6. What is assumed but not checked.
7. What the business must protect.

Use any design documents the user shares instead of asking again. Say which details you assumed.

## Rules for the file

- `specFormat` is `"CycloneDX"` and `specVersion` is `"2.0"`.
- `serialNumber` is `urn:uuid:` followed by a new lowercase UUID.
- Every object you refer to has a `refId`. Every `refId` is unique. Copy it exactly where you refer to it.
- This is the current 2.0 draft. Do not use `bom-ref`, `metadata.component`, `scenarios` or `affectedAssets`. Precogly refuses a file that does.
- Use only the `precogly:` properties named here. Precogly reports any other custom property as a warning.
- `metadata.component` does not exist. The name of the model is the `precogly:threat-model-name` property at the top of the document.
- A reference to a data profile is an object: `{ "ref": "..." }`.

## Values

| Field | Values |
| --- | --- |
| Zone `type` | `trust`, `network`, `physical`, `geographic`, `logical`, `organizational`, `tenant`, `deployment`, `availability`, `compliance`, `data`, `functional`, `process` |
| Zone trust level | property `precogly:trust-level`, `0` (untrusted) to `100`. Only on `trust` and `network` zones |
| Boundary `type` | `trust`, `network`, `physical`, `data`, `functional`, `organizational`, `process`. A boundary names exactly two `zones` |
| Asset `type` | `service`, `component`, `gateway`, `api`, `device` (processes); `actor` (a person); `system`, `agent` (an outside system) |
| Data store `type` | `relational`, `document`, `key-value`, `graph`, `file`, `object`, `cache`, `message-queue`, `search`, and others from CycloneDX |
| Data classification | `public`, `internal`, `confidential`, `restricted`, `classified` |
| Flow `type` | `data`, `message`, `event`, `control`, `signal`, `energy`, `physical`, `process`, `financial` |
| `authentication`, `authorization` | Always a list, such as `["oauth2"]`, `["mtls"]` or `["rbac"]`. `["none"]` means none. Leave it out if unknown |
| STRIDE category | `spoofing`, `tampering`, `repudiation`, `information-disclosure`, `denial-of-service`, `elevation-of-privilege` |
| Likelihood level | `very-low`, `low`, `medium`, `high`, `certain` |
| Impact level | `negligible`, `low`, `moderate`, `major`, `catastrophic` |
| Triage (`precogly:triage-status`) | `open`, `mitigate`, `accept`, `delegate`, `eliminate`. The last three need `precogly:decision-rationale` |
| Control `status` | `recommended`, `proposed`, `approved`, `planned`, `in-progress`, `implemented`, `rejected`, `decommissioned` |
| Control `category` | `preventive`, `detective`, `corrective`, `compensating`, `deterrent`, `recovery` |

For a control nobody has agreed to yet, use `recommended`. It is advice: it does not count towards a threat until someone takes it up. Use `proposed` or later when the user says so. Never use `verified`. Proof is not part of a file.

## How threats are written

CycloneDX splits one threat into three parts. Write all three.

1. `threats.threats[]`: what can go wrong. It has `categories` and `mitigations` (refIds of controls).
2. `threats.threatScenarios[]`: one for each threat. It has `threats` (that one refId), `affects` (refIds of assets, data stores, flows, zones or boundaries), `likelihood`, and `damageScenarios`.
3. `risks.damageScenarios[]`: how bad it is, in `impacts`. Threats with the same impact can share one.

Severity comes from likelihood and impact. Without both, the threat shows "Not rated".

Say what the attacker does and what happens. "Attacker types SQL into the search box and reads other patients' records" is a threat. "SQL injection is not prevented" is not.

## Categories

Give each threat a STRIDE category:

```json
"categories": [{ "taxonomy": "STRIDE", "category": "spoofing" }]
```

Precogly links it when the STRIDE library pack is imported. Without the pack, the import warns and keeps the category for export.

## Example

This file imports without warnings, even with no library packs. It leaves categories out for that reason.

```json
{
  "specFormat": "CycloneDX",
  "specVersion": "2.0",
  "serialNumber": "urn:uuid:a1b2c3d4-e5f6-4890-abcd-ef1234567890",
  "version": 1,
  "metadata": {
    "timestamp": "2026-12-01T12:00:00Z"
  },
  "properties": [
    { "name": "precogly:threat-model-name", "value": "Patient Portal" },
    { "name": "precogly:threat-model-description", "value": "Patients read their records and book appointments." }
  ],
  "blueprints": [
    {
      "refId": "blueprint-portal",
      "name": "Patient Portal",
      "modelTypes": ["data-flow"],
      "zones": [
        {
          "refId": "zone-internet",
          "name": "Internet",
          "type": "trust",
          "properties": [{ "name": "precogly:trust-level", "value": "10" }]
        },
        {
          "refId": "zone-internal",
          "name": "Internal network",
          "type": "network",
          "properties": [{ "name": "precogly:trust-level", "value": "70" }]
        }
      ],
      "boundaries": [
        {
          "refId": "boundary-edge",
          "name": "Internet edge",
          "type": "trust",
          "zones": ["zone-internet", "zone-internal"],
          "crossingRequirements": { "authentication": ["oidc"], "logging": true }
        }
      ],
      "assets": [
        { "refId": "asset-patient", "name": "Patient", "type": "actor", "zone": "zone-internet" },
        { "refId": "asset-api", "name": "Portal API", "type": "service", "zone": "zone-internal" }
      ],
      "dataStores": [
        {
          "refId": "store-records",
          "name": "Records database",
          "type": "relational",
          "zone": "zone-internal",
          "dataSets": ["dataset-records"]
        }
      ],
      "dataSets": [
        {
          "refId": "dataset-records",
          "name": "Medical records",
          "description": "Diagnoses, prescriptions and visit notes.",
          "dataProfiles": [
            { "refId": "profile-records", "name": "Medical records profile", "classification": "restricted" }
          ]
        }
      ],
      "flows": [
        {
          "refId": "flow-request",
          "name": "Patient requests",
          "type": "data",
          "source": "asset-patient",
          "destination": "asset-api",
          "protocols": ["HTTPS"],
          "encrypted": true,
          "authentication": ["oidc"]
        },
        {
          "refId": "flow-query",
          "name": "Read records",
          "type": "data",
          "source": "asset-api",
          "destination": "store-records",
          "protocols": ["TLS"],
          "encrypted": true,
          "dataProfiles": [{ "ref": "profile-records" }]
        }
      ],
      "assumptions": [
        {
          "refId": "assumption-backups",
          "description": "Database backups are encrypted.",
          "validity": "unverified",
          "topic": "security"
        }
      ]
    }
  ],
  "threats": {
    "methodologies": ["STRIDE"],
    "threats": [
      {
        "refId": "threat-takeover",
        "name": "Stolen password used to sign in",
        "description": "Attacker signs in as a patient with a password leaked from another site.",
        "mitigations": ["control-mfa"]
      },
      {
        "refId": "threat-injection",
        "name": "SQL injection reads other records",
        "description": "Attacker types SQL into the search box and reads other patients' records.",
        "mitigations": ["control-queries"]
      }
    ],
    "threatScenarios": [
      {
        "refId": "scenario-takeover",
        "name": "Stolen password used to sign in",
        "threats": ["threat-takeover"],
        "affects": ["flow-request"],
        "likelihood": { "level": "high" },
        "damageScenarios": ["damage-major"],
        "properties": [{ "name": "precogly:triage-status", "value": "mitigate" }]
      },
      {
        "refId": "scenario-injection",
        "name": "SQL injection reads other records",
        "threats": ["threat-injection"],
        "affects": ["asset-api", "flow-query"],
        "likelihood": { "level": "medium" },
        "damageScenarios": ["damage-major"],
        "properties": [{ "name": "precogly:triage-status", "value": "mitigate" }]
      }
    ]
  },
  "risks": {
    "damageScenarios": [
      {
        "refId": "damage-major",
        "name": "Major impact on medical records",
        "impacts": [{ "level": "major" }],
        "affects": ["dataset-records"]
      }
    ]
  },
  "controls": [
    {
      "refId": "control-mfa",
      "name": "Second factor at sign-in",
      "description": "Ask for a passkey or one-time code after the password.",
      "category": "preventive",
      "status": "proposed",
      "appliesTo": ["flow-request"]
    },
    {
      "refId": "control-queries",
      "name": "Parameterized queries",
      "description": "Bind every value. Never build SQL from user input.",
      "category": "preventive",
      "status": "implemented",
      "appliesTo": ["asset-api"]
    }
  ]
}
```

## Before you hand it over

- Every reference points at a `refId` that exists.
- Every threat has one threat scenario and at least one STRIDE category, as shown under Categories.
- Every control is named in some threat's `mitigations`.
- Every data set has a `description`. Every data store has a `type`.

## Tell the user

1. Save the file as something like `patient-portal.cdx.json`.
2. In Precogly, open the product or system in **Portfolio**, go to **Threat Models**, and click **Import TM-BOM**. This needs Write on Threat Models.
3. Or open the guest editor at `/guest` on a Precogly installation and open the file. No account is needed.
4. Read the warnings shown after the import.
