# Library Packs

Library packs are modular bundles of threat-modeling content that you import into your Precogly organization. They provide a structured starting point so your team doesn't have to build threat models from scratch.

## What's in a library pack?

A pack can contain any combination of:

- **Components** — technology building blocks (e.g., Amazon S3, API Gateway, PostgreSQL)
- **Threats** — what can go wrong for each component (e.g., S3 Bucket Public Exposure)
- **Countermeasures** — security controls that mitigate threats (e.g., S3 Block Public Access)
- **Taxonomy mappings** — links from threats to STRIDE, MITRE ATT&CK, CAPEC, CWE
- **Compliance mappings** — links from countermeasures to standards like NIST CSF, ASVS, SOC 2, PCI-DSS
- **Cross-framework requirement mappings** — links between requirements in different standards (e.g., IEC 81001 to FDA Premarket)
- **DFD templates** — pre-built Data Flow Diagrams with components already wired up
- **Worksheets** — canvas templates for facilitating threat modeling sessions (e.g., STRIDE per Interaction grids)

When you add a component from a library pack to your threat model, its associated threats and countermeasures come with it — along with all taxonomy and compliance links.

![Library packs catalog](../assets/images/library-packs-catalog.png)

## Where packs come from

The Libraries page lists two kinds of pack. The badge on each card tells you which.

- **Bundled.** Three small demo packs ship inside Precogly: the STRIDE taxonomy, "Demo: OWASP ASVS subset" and "Demo: AWS". They are also marked **Demo**. A fresh install has them already imported, so you can try Precogly right away.
- **Library repo.** Every pack in the [library-packs](https://github.com/precogly/library-packs) repository. The full AWS pack, CWE, CAPEC, MITRE ATT&CK, OWASP ASVS, NIST and the rest live there. Precogly reads the repository's `catalog.json` to list them.

Listing the packs downloads only `catalog.json`. When you preview, validate or import a pack, Precogly downloads that one pack, checks it against the catalog's SHA-256 and size (at most 20 MB), unpacks it in a temporary folder and removes the folder after the request. Nothing is cached on disk.

If a pack is both bundled and in the catalog (STRIDE is), the bundled one is shown.

If the catalog cannot be reached, the page shows "The pack library could not be reached. Bundled and imported packs are shown." Bundled and imported packs keep working.

!!! info "Where the catalog is set"
    The catalog address is the `PACK_CATALOG_URL` setting. By default it follows the latest library-packs release, so a pack merged there reaches installs within about 10 minutes, with no Precogly release. See [Development setup](../contributing/development-setup.md#pack-catalog-settings) and [Self-hosting on AWS](../guides/self-hosting-aws.md).

## Pack types

| Type         | Contains                                                   | Example                         |
| ------------ | ---------------------------------------------------------- | ------------------------------- |
| `technology` | Components only                                            | `aws`, `azure`, `gcp`           |
| `full`       | Components + threats + countermeasures + joins + templates | `aws`                           |
| `compliance` | Framework definitions with requirements                    | `nist-csf`, `pci-dss`           |
| `taxonomy`   | External threat classification taxonomies                  | `stride-taxonomy`, `capec` |
| `template`   | DFD templates or worksheets only                           | `stride-worksheets`             |

## YAML structure

Every pack is a directory, organized by category (`taxonomies/`, `standards/`, `threat-libraries/`, `worksheets/`). Only `pack.yaml` is required. Other files depend on the pack type.

The full set lives in the [library-packs](https://github.com/precogly/library-packs) repository under `packs/`. This repository keeps only three bundled packs under `libraries/packs/`: two small demo packs and the full STRIDE taxonomy they depend on.

```
libraries/packs/
├── taxonomies/stride-taxonomy
├── demo-standards/demo-asvs
└── demo-threat-libraries/demo-aws
```

The example below shows the layout of the full `aws` pack.

```
threat-libraries/aws/
├── pack.yaml                    # Pack metadata (required)
├── components.yaml              # Component definitions
├── threats.yaml                 # Threat definitions
├── countermeasures.yaml         # Countermeasure definitions
├── joins/
│   ├── components-threats.yaml         # Which threats apply to which components
│   ├── threats-countermeasures.yaml    # Which countermeasures mitigate which threats
│   ├── threats-stride.yaml            # Threat → STRIDE mappings
│   ├── threats-cwe.yaml               # Threat → CWE mappings
│   ├── threats-capec.yaml             # Threat → CAPEC mappings
│   ├── countermeasures-nist-csf.yaml  # Countermeasure → NIST CSF mappings
│   ├── countermeasures-soc2.yaml      # Countermeasure → SOC 2 mappings
│   └── requirements-fda-premarket.yaml # Cross-framework requirement mapping
└── dfd-templates/
    └── s3-lambda.yaml           # Pre-built DFD template
```

### pack.yaml

```yaml
pack:
  schema_version: 1
  slug: aws
  name: AWS
  version: 1.1.0
  pack_type: full
  description: |
    AWS pack covering core infrastructure and AI/ML services
    with associated threats and countermeasures.
  author: Precogly
  depends_on:
    - taxonomies/stride-taxonomy
    - taxonomies/capec
    - taxonomies/cwe
    - taxonomies/mitre-attack
  tags:
    - aws
    - cloud
    - technology
    - saas
```

`schema_version` declares which version of the pack format this pack uses. The app checks this at import time and rejects packs with an unsupported version. This is separate from `version`, which tracks changes to the pack's content.

Here's how the YAML maps to what you see in the UI when previewing a pack:

![Pack preview — Components](../assets/images/library-packs-preview-components.png)

![Pack preview — Threats with taxonomy tags](../assets/images/library-packs-preview-threats.png)

![Pack preview — Countermeasures with control functions, control nature, and cost](../assets/images/library-packs-preview-countermeasures.png)

![Pack preview — Compliance framework requirements](../assets/images/library-packs-preview-compliance-mappings.png)

![Pack preview — Taxonomy entries](../assets/images/library-packs-preview-taxonomies.png)

### components.yaml

```yaml
components:
  - id: s3
    name: Amazon S3
    category: datastore # process | datastore | external_human_actor | external_system_actor
    kind: data-store    # optional: the CycloneDX asset type, such as device, service, api or gateway
    type: Object Storage
    provider: aws
    description: |
      Amazon Simple Storage Service for scalable object storage.
```

### threats.yaml

```yaml
threats:
  - id: s3-public-exposure
    name: S3 Bucket Public Exposure
    description: |
      S3 bucket is publicly accessible, exposing sensitive data.
```

### countermeasures.yaml

```yaml
countermeasures:
  - id: s3-block-public-access
    name: S3 Block Public Access
    description: |
      Enable S3 Block Public Access at account and bucket level.
    control_functions:        # list: preventive | detective | corrective | deterrent | recovery | compensating
      - preventive
    control_nature: technical # technical | administrative | physical
    cost: low                 # low | medium | high
```

### Join files

`kind` is optional. When you leave it out, it comes from the category: `process` gives `process`, `datastore` gives `data-store`, and the two actor categories give `actor`. Set it when the default is too vague, for example `device` for a field sensor or `gateway` for an API gateway. A value outside the CycloneDX asset type list is a validation error.

Join files in the `joins/` directory define relationships between items.

**components-threats.yaml** — which threats apply to which components:

```yaml
mappings:
  - component: s3
    threats:
      - threat: s3-public-exposure
        applies_to: component # component | flow | both
      - threat: s3-traffic-interception
        applies_to: flow
        flow_types: [data, message] # optional: list of flow types, or any
        severity: high              # optional: info | low | medium | high | critical
```

For `flow` and `both` links, `flow_types` says which kinds of flow the threat reaches. A link that says nothing applies to data-like flows only (`data`, `message` and `event`), never to `signal`, `energy`, `physical`, `control`, `process` or `financial` flows. Use `any` to reach every flow type. `flow_types` is not allowed on a link with `applies_to: component`. `severity` is the level a generated threat starts with and defaults to `medium`.

**threats-countermeasures.yaml** — which countermeasures mitigate which threats:

```yaml
mappings:
  - threat: s3-public-exposure
    countermeasures:
      - s3-block-public-access
      - s3-bucket-policy
```

**threats-{taxonomy}.yaml** — maps threats to taxonomy entries:

```yaml
taxonomy: stride

mappings:
  - threat: s3-public-exposure
    entries: [information-disclosure]
```

**countermeasures-{framework}.yaml** — maps countermeasures to compliance requirements:

```yaml
framework: nist-csf-2

mappings:
  - countermeasure: s3-bucket-policy
    requirements:
      - "PR.AC-4"
    sufficiency: full # full | partial
```

**requirements-{framework}.yaml** — maps requirements between two compliance frameworks:

```yaml
framework: fda-premarket-2023
source_framework: iec-81001-2021

mappings:
  - requirement: "5.3"
    entries:
      - "FDA-PM-1"
    sufficiency: full # full | partial
```

These cross-framework mappings appear in the **Cross-Framework Mappings** section of the Compliance report. See the [Compliance Mapping guide](../guides/compliance-mapping.md#cross-framework-requirement-mappings) for details.

### DFD templates

Templates in `dfd-templates/` describe a diagram as nodes and edges. These keys carry the type information:

```yaml
nodes:
  - id: tb-site
    type: trustZone
    data:
      label: Plant Network
      zoneType: network # a CycloneDX zone type, default trust
      trustLevel: 40    # optional, integer from 0 to 100
  - id: process-plc
    type: process
    data:
      label: PLC
      kind: device      # optional, a CycloneDX asset type
edges:
  - id: edge-1
    source: process-plc
    target: process-valve
    type: dataFlow
    data:
      label: Valve command
      flowType: control            # default data
      authentication: [certificate] # a list of methods
```

- `zoneType` is a CycloneDX zone type such as `trust`, `network`, `physical` or `logical`. Use `network` for segments such as a DMZ, a VPC or a Purdue level.
- `flowType` is one of `control`, `data`, `energy`, `event`, `financial`, `message`, `physical`, `process` or `signal`.
- `authentication` is always a list. An empty list or no key means not recorded.

Two older keys are retired and now fail validation: the boolean `authenticated` on edges (use `authentication`), and the old zone values `zoneInternet`, `zoneDmz`, `zoneInternal`, `zoneRestricted` and `zoneExternal` (use `trust` or `network`, and set `trustLevel`). The pack format version stays `1`. See the [authoring guide](https://github.com/precogly/library-packs/blob/main/docs/authoring-guide.md) for the full field reference.

## How to import a library pack

!!! note "Import requires Security Team role"
The **Import** button is only visible to users with the **Security Team** organization role. If you don't see the Import button, ask your organization admin to update your role from **Member** to **Security Team** in the organization settings.

1. Navigate to the **Library Packs** section from the sidebar
2. Browse available packs. You can filter by category, tag or status, or search by name
3. Click on a pack to preview its components, threats, and countermeasures
4. Click **Import** to add it to your organization

Imported packs are connected to every threat model.

### Dependencies are imported for you

When you import a pack, Precogly imports its missing dependencies first, in the same request. For example, importing the full `aws` pack also imports `capec`, `cwe`, `mitre-attack`, `mitre-atlas`, `owasp-llm-top-10`, `owasp-agentic-top-10`, `owasp-mcp-top-10`, `owasp-aisvs`, `owasp-asvs`, `owasp-top-10` and `ai`. On a dev machine that chain took about 5 seconds.

The import dialog lists the whole chain, and the button says how many packs it will import, for example "Import 12 packs".

If a dependency fails, the import stops. The dialog says what was imported, what failed and what was not imported. **Import anyway** applies only to the pack you clicked, never to a dependency.

![Import dialog with dependency checks and compliance overlay selection](../assets/images/library-packs-import-dialog.png)

!!! info "Compliance overlay selection"
    When importing a pack, you can choose which compliance framework mappings to include. For example, import only NIST CSF mappings without SOC 2 if that's all you need.

### Mappings that wait for a framework

Mappings to a compliance framework that is not imported yet are ticked by default in the import dialog. They are saved and turn on when you import that framework. You do not need to re-import the pack.

### Update available

An imported pack whose catalog version differs from the installed one shows **Update available**, with both versions, for example "Installed 2.0.0, library has 2.1.0". The security team sees a button **Install 2.1.0** (the catalog's version). Click it to install that version.

It means the versions differ. It does not mean the library's version is newer. If your operator pins an older library-packs release, you see it too.

### Status filter

The Libraries page has a status filter: **All statuses**, **Imported**, **Not imported** and **Update available**. Imported packs sort first.

### Source not available

A pack you imported earlier can show **Source not available**. That means its files are no longer offered, for example because the catalog is turned off or cannot be reached. The pack keeps working. These rows are hidden when you pick a category filter. Find them with the status filter **Imported**.

### From demo to the full packs

While every imported pack is a bundled one, the security team sees "You are using demo content. Import the full packs for real work." The Demo: AWS card links to "Full version: AWS", and the Demo: OWASP ASVS subset card links to "OWASP ASVS 4.0.3", when the catalog lists them. Clicking a link fills the search box with the full pack's name.

The demo ASVS has its own slugs, so importing the full ASVS adds a second standard. It does not replace the demo one.

## How to unimport a library pack

1. Navigate to the **Library Packs** section
2. Switch to the **Imported** tab
3. Find the pack and click **Unimport**

![Imported packs with Unimport buttons](../assets/images/library-packs-imported.png)

Unimporting removes the library definitions (components, threats, countermeasures) but **does not delete** any threat model data you've already created using that pack. Your existing threat models keep their data — they just lose the link back to the library definition.

!!! warning
You cannot unimport a pack if other imported packs depend on it. Unimport the dependent packs first.

**Taxonomy packs vs. compliance packs:** Taxonomy packs (STRIDE, CAPEC, CWE, etc.) cannot be unimported while content packs that reference them are still imported — taxonomies directly enrich threat data. Compliance packs (NIST CSF, ASVS, etc.) can be unimported independently since compliance mappings are optional and degrade gracefully.

## How to author a library pack

Creating your own pack involves writing YAML files following the structure above. New packs go to the [library-packs](https://github.com/precogly/library-packs) repository. For the complete authoring guide with field references, validation checklists, DFD template syntax, and cross-pack references, see:

[Authoring guide](https://github.com/precogly/library-packs/blob/main/docs/authoring-guide.md)

To try a pack locally before you open a pull request, see [Creating library packs](../contributing/creating-library-packs.md).

## Troubleshooting

**Imported a pack but taxonomy tags are missing on threats**
: Taxonomy packs (STRIDE, CWE, CAPEC, etc.) must be imported **before** the content pack that references them. If you imported without taxonomy dependencies, the components, threats, and countermeasures are fine — but taxonomy links (e.g., STRIDE categories on threats) won't be present. To fix this, unimport the pack, import the taxonomy packs, then re-import.

**Taxonomy mappings not showing up**
: Same as above: the taxonomy packs must be imported first. When you import a pack from the Libraries page, its dependencies are imported for you, so this mostly affects packs imported by other means.

**Compliance mappings not appearing**
: If the compliance framework pack (e.g., `nist-csf`) wasn't imported when the content pack was imported, the mappings are stored as pending. Import the framework pack and the mappings will activate automatically.

**Cross-framework mappings not showing in the report**
: Both the source and target framework packs must be imported, and both frameworks must appear in the threat model's compliance data (through countermeasure mappings). See the [Compliance Mapping guide](../guides/compliance-mapping.md#troubleshooting) for details.

**Unimport blocked**
: Another pack depends on the one you're trying to remove. Check which packs list it in their `depends_on` and unimport those first. Note that taxonomy packs are protected this way because they enrich threat data, while compliance packs can be unimported freely since their mappings are optional.
