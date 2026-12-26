# Library Packs

Library packs are ready-made threat modeling content: components, threats, controls and framework mappings. An Admin imports them, then sets them on portfolio items.

## What is in a pack

A pack can hold any of:

- **Components**, such as Amazon S3 or PostgreSQL.
- **Threats** for those components.
- **Countermeasures**: the library's controls that stop the threats.
- **Taxonomy mappings** to STRIDE, MITRE ATT&CK, CAPEC and CWE.
- **Framework requirements**, such as OWASP ASVS, and mappings from countermeasures to them.
- **Mappings between frameworks**.
- **DFD templates** and **worksheets**.

Threats from a pack are **suggestions**. Adding a component does not add threats by itself. You pick them in [threat analysis](threat-analysis.md).

## Where packs come from

The **Libraries** page has two tabs: **Catalog** and **Imported**.

| Badge or source | Meaning |
| --- | --- |
| **Library repo** | From the [library-packs](https://github.com/precogly/library-packs) catalog |
| **Bundled**, **Demo** | Three small packs shipped with Precogly |
| Uploaded | A pack file an Admin uploaded |
| Added by hand | Entries typed in on the Libraries page |

Listing the catalog downloads only `catalog.json`. When you preview or import a pack, Precogly downloads it, checks its SHA-256 and size (at most 20 MB), and removes the temporary files afterwards. The address is the `PACK_CATALOG_URL` setting. See [Development Setup](../contributing/development-setup.md#pack-catalog-settings).

If the catalog cannot be reached, bundled and imported packs still work.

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

**components-threats.yaml**: which threats apply to which components:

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

For `flow` and `both` links, `flow_types` says which kinds of flow the threat reaches. A link that says nothing applies to data-like flows only (`data`, `message` and `event`), never to `signal`, `energy`, `physical`, `control`, `process` or `financial` flows. Use `any` to reach every flow type. `flow_types` is not allowed on a link with `applies_to: component`. `severity` is the severity a threat starts with when added from this link. The default is `medium`.

**threats-countermeasures.yaml**: which countermeasures mitigate which threats:

```yaml
mappings:
  - threat: s3-public-exposure
    countermeasures:
      - s3-block-public-access
      - s3-bucket-policy
```

**threats-{taxonomy}.yaml**: maps threats to taxonomy entries:

```yaml
taxonomy: stride

mappings:
  - threat: s3-public-exposure
    entries: [information-disclosure]
```

**countermeasures-{framework}.yaml**: maps countermeasures to compliance requirements:

```yaml
framework: nist-csf-2

mappings:
  - countermeasure: s3-bucket-policy
    requirements:
      - "PR.AC-4"
```

**requirements-{framework}.yaml**: maps requirements between two compliance frameworks:

```yaml
framework: fda-premarket-2023
source_framework: iec-81001-2021

mappings:
  - requirement: "5.3"
    entries:
      - "FDA-PM-1"
```

These mappings appear in the item report. See [Requirements and Compliance](../guides/compliance-mapping.md#mappings-between-frameworks). Older packs may set a `sufficiency` key. Precogly ignores it.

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

## Upload a pack or add entries

Admins can also:

- **Upload pack**: a `.tar.gz` or `.tgz` file, at most 20 MB. It needs a slug (lowercase letters, digits, hyphens) and a version later than any you have. The name must not be used by a catalog pack or another pack.
- **+ Add**: one component, threat, countermeasure or requirement by hand.

## Import a pack

Only an Admin can import.

1. Open **Libraries**.
2. Filter or search, and preview a pack.
3. Click **Import**. You can choose which framework mappings to include.
4. In **Where should this apply?**, pick **The whole organization**, **Some items** or **Decide later**.

A pack suggests nothing until it is set on an item.

**Dependencies are imported for you.** Importing the full `aws` pack also imports the taxonomy packs it needs. The dialog lists them. If one fails, the import stops and says what was imported.

Mappings to a framework you have not imported are kept. They switch on when you import that framework.

## Set packs and frameworks on items

In **Settings > Portfolio tree**, open an item's packs and frameworks:

- **Add pack**: choose a pack and a version. It applies to the item and everything below it.
- **Frameworks**: set a whole framework, or pick some of its requirements.

For example, set "OWASP ASVS" on "Online shop" so that every system under it has those requirements.

An item branch uses one version of a pack. Different branches can use different versions. So a new version does not change work that uses an old one.

When a newer version exists you see it on the item. Switching a framework version can leave some links behind. They are listed under **To decide again**.

## Remove a version

On the **Imported** tab, click **Remove** on a version. It is refused while something still uses it, such as another pack that depends on it.

## How to author a library pack

Creating your own pack involves writing YAML files following the structure above. New packs go to the [library-packs](https://github.com/precogly/library-packs) repository. For the complete authoring guide with field references, validation checklists, DFD template syntax, and cross-pack references, see:

[Authoring guide](https://github.com/precogly/library-packs/blob/main/docs/authoring-guide.md)

To try a pack locally before you open a pull request, see [Creating library packs](../contributing/creating-library-packs.md).

## Troubleshooting

**Threats have no STRIDE categories.** The taxonomy pack was missing. Import it, then import the content pack again.

**No suggestions in a threat model.** Set the pack on the model's portfolio item, or on an item above it.

**A requirement does not show.** Set the framework on the item. Importing it is not enough.
