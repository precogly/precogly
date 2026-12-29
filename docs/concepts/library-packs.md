# Library Packs

Library packs are ready-made threat modeling content: components, threats, controls, requirements and threat categories. You import them, then set them on portfolio items.

## What is in a pack

There are three types of pack.

| Type | Contains | Example |
| --- | --- | --- |
| `components` | Any mix of components, threats, countermeasures (the library's controls) and diagram templates, each optional | `aws`, `ot-ics` |
| `requirements` | One or more **requirement sets**, such as the levels of OWASP ASVS | `nist-csf`, `pci-dss` |
| `taxonomy` | Threat categories | `stride-taxonomy`, `capec` |

A components pack links to requirement sets and taxonomies. It never contains them.

The YAML key `frameworks` and the API keep the word "framework". On screen it is "requirement set".

Threats from a pack are **suggestions**. Adding a component does not add threats by itself. You pick them in [threat analysis](threat-analysis.md).

The **Libraries** page lists packs under **Components**, **Requirements** and **Taxonomies**. Each card says what is inside, such as "Components only" or "3 requirement sets, 278 requirements".

## Where packs come from

The **Libraries** page has two tabs: **Catalog** and **Imported**.

| Badge or source | Meaning |
| --- | --- |
| **Library repo** | From the [library-packs](https://github.com/precogly/library-packs) catalog |
| Uploaded | A pack file an Admin uploaded |
| Added by hand | Entries typed in on the Libraries page |

Listing the catalog downloads only `catalog.json`. When you preview or import a pack, Precogly downloads it, checks its SHA-256 and size (at most 20 MB), and removes the temporary files afterwards. The address is the `PACK_CATALOG_URL` setting. See [Configuration](../getting-started/configuration.md#library-packs).

If the catalog cannot be reached, imported packs still work, and an Admin can upload a pack as a file.

## YAML structure

Every pack is a directory, in a folder for its type (`component-libraries/`, `requirements/`, `taxonomies/`). Only `pack.yaml` is required. Other files depend on the pack type.

The full set lives in the [library-packs](https://github.com/precogly/library-packs) repository under `packs/`. This repository keeps only three small packs under `libraries/packs/`, for tests and development: two demo packs and the STRIDE taxonomy they link to.

```
libraries/packs/
├── taxonomies/stride-taxonomy
├── demo-requirements/demo-asvs
└── demo-component-libraries/demo-aws
```

The example below shows the layout of the full `aws` pack.

```
component-libraries/aws/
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
│   └── requirements-fda-premarket.yaml # Mapping between requirement sets
└── dfd-templates/
    └── s3-lambda.yaml           # Pre-built diagram template
```

### pack.yaml

```yaml
pack:
  schema_version: 1
  slug: aws
  name: AWS
  version: 1.1.0
  pack_type: components
  description: |
    AWS pack covering core infrastructure and AI/ML services
    with associated threats and countermeasures.
  author: Precogly
  depends_on:
    - component-libraries/ai
  links_to:
    - taxonomies/stride-taxonomy
    - taxonomies/capec
    - taxonomies/cwe
    - requirements/owasp-asvs
```

| Key | Means |
| --- | --- |
| `depends_on` | Packs this one really needs, such as one whose threats it uses. Always imported with it |
| `links_to` | Taxonomy and requirement packs its `joins/` point to. Importing them is a choice |

Name a pack by its slug. A folder in front is ignored. The slug of a pack can differ from the slug of what it holds: the pack `stride-taxonomy` holds the taxonomy `stride`.

Unknown fields are errors in `pack.yaml` and in component, threat and countermeasure entries.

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

**countermeasures-{framework}.yaml**: maps countermeasures to requirements of a set:

```yaml
framework: nist-csf-2

mappings:
  - countermeasure: s3-bucket-policy
    requirements:
      - "PR.AC-4"
```

**requirements-{framework}.yaml**: maps requirements between two requirement sets:

```yaml
framework: fda-premarket-2023
source_framework: iec-81001-2021

mappings:
  - requirement: "5.3"
    entries:
      - "FDA-PM-1"
```

These mappings appear in the item report. See [Requirements and Compliance](../guides/compliance-mapping.md#mappings-between-requirement-sets).

### diagram templates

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

## Who can do what

| Action | Admin | OU admin |
| --- | --- | --- |
| Import or check a catalog pack | Yes | Yes |
| Set, switch or remove packs and requirement sets on an item | Any item | Items owned by their OU or the OUs below |
| Upload a pack file, add entries by hand | Yes | No |
| Remove a version | Yes | No |

This is done in the browser. Connected apps cannot.

## Upload a pack or add entries

Admins can also:

- **Upload pack**: a `.tar.gz` or `.tgz` file, at most 20 MB. It needs a slug (lowercase letters, digits, hyphens) and a version later than any you have. The name must not be used by a catalog pack or another pack. You tick the linked taxonomies and requirement sets to bring along, as with a catalog pack.
- **+ Add**: one component, threat, countermeasure or requirement by hand.

## Import a pack

Admins and OU admins can import from the catalog.

1. Open **Libraries**.
2. Search or filter, and preview a pack.
3. Click **Import**. The window shows:
    - **Needed:** packs from `depends_on`. They are always imported.
    - **Taxonomies:** tick the ones to bring along. Only STRIDE is ticked at the start.
    - **Requirement sets:** tick the ones to bring along. None is ticked at the start.
4. In **Where should this apply?**, pick **The whole organization**, **Some items** or **Decide later**. You see only the items you may set packs on.

Importing changes nothing until a pack is set on an item.

You can import what you left out later. Its links switch on by themselves.

If a needed or ticked pack fails, the import stops and says what was imported.

## Set packs and requirement sets on items

Open the packs of an item in **Settings > Portfolio tree**, or open the item, click **Details**, then **Edit**. There are three lists:

- **Components:** choose a pack and a version.
- **Requirements:** set a whole requirement set, or pick some of its requirements.
- **Taxonomies:** choose a taxonomy pack and a version.

Each applies to the item and everything below it, including items other OUs own.

For example, set "OWASP ASVS" on "Online shop" so that every system under it has those requirements.

A threat model offers only the taxonomies set on its item or above. If none is set, there are no categories to pick. A new threat from the library gets only the categories of those taxonomies.

An item branch uses one version of a pack. Different branches can use different versions. So a new version does not change work that uses an old one.

When a newer version exists you see it on the item. Switching a requirement set's version can leave some links behind. They are listed under **To decide again**.

## Remove a pack from an item

Taking a pack off an item deletes no work. It changes only what applies from now on.

| Removed | What stops | What stays |
| --- | --- | --- |
| Components pack | Its components, templates, threats and controls are no longer offered | Those already in use |
| Taxonomy | Its categories are no longer offered | Categories already on threats |
| Requirement set | Its requirements no longer apply to the item and the items below | Evidence, opt-outs and links to controls. They are hidden, and count again when the set is put back |

- If an item above sets the same thing, it still applies. Something inherited can only be removed where it is set.
- An OU admin cannot drop a requirement that is Failing, or has evidence or an opt-out. This covers removing the set, choosing fewer requirements and switching version. An Admin can.
- [Change history](roles-and-permissions.md#change-history) records what was set, switched or removed.

## Remove a version

An Admin can remove a version on the **Imported** tab. It is refused while something still uses it, such as an item or another pack that links to it.

## How to author a library pack

Creating your own pack involves writing YAML files following the structure above. New packs go to the [library-packs](https://github.com/precogly/library-packs) repository. For the complete authoring guide with field references, validation checklists, diagram template syntax, and cross-pack references, see:

[Authoring guide](https://github.com/precogly/library-packs/blob/main/docs/authoring-guide.md)

To try a pack locally before you open a pull request, see [Creating library packs](../contributing/creating-library-packs.md).

## Troubleshooting

**Threats have no STRIDE categories.** Import the STRIDE pack, and set it on the model's item or an item above. Library threats you add after that get the categories.

**No suggestions in a threat model.** Set a components pack on the model's portfolio item, or on an item above it.

**A requirement does not show.** Set the requirement set on the item. Importing it is not enough.
