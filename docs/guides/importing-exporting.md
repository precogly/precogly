# Importing & Exporting

Precogly reads and writes [CycloneDX 2.0 Threat Modeling BOM (TM-BOM)](https://cyclonedx.org/) JSON. It is the only file format for threat models. See [Threat Model as Code](../concepts/threat-model-as-code.md) for keeping these files in git.

CycloneDX 2.0 is still a draft. Precogly checks files against a copy of the schema kept in `backend/apps/threat_models/tmbom/schema/`.

## Export a threat model

1. Open the threat model.
2. Pick a version, or leave **Working copy**.
3. Click **Export**.

The file is named like `payment-api-cyclonedx-tm-bom.cdx.json`. A signed version has its own **Export v3** button, also under **History** on the item's **Threat Models** tab. Every export is checked against the schema. An export that would be invalid is refused.

The file's `serialNumber` belongs to the model and never changes. Its `version` goes up when the content changes. Together they make a BOM-Link, `urn:cdx:<serial>/<version>`, that other files use to point at the model.

### What is in the file

| In Precogly | In the file |
| --- | --- |
| Model name and description | `precogly:threat-model-name` and `-description` |
| Product or system the model is on | `definitions.components`, plus `precogly:item` |
| Diagram, components, zones, boundaries, flows, data assets, assumptions | `blueprints[]` |
| Threats | `threats.threats[]` and `threats.threatScenarios[]` (one scenario per threat), with `risks.damageScenarios[]` for impact |
| Related CVEs | `vulnerabilities[]` |
| Controls | `controls[]`. Inherited ones carry `precogly:owning-item` |
| Framework requirements | `definitions.standards[]` |
| External references | `externalReferences[]` of the record, with a `precogly:external-reference` property. Without a link: only the property |
| Written, threat and test requirements | `definitions.requirements[]` |
| Business objectives, use cases, abuse cases, attackers | `definitions`, `threats.abuseCases[]`, blueprint `actors` |
| A signed version's number, approver and date | blueprint `metadata` |

### What is not in the file

- Risks and risk assessments. They belong to the product or system. A risk assessment has its own **CycloneDX** button.
- Evidence, verification plans and test results.
- People's access, notes, history and reference images.
- Library packs. Components and controls keep their library id, so they link again when the pack is imported.

Closed requirements are left out.

### Control status

A control's `status` is always one of CycloneDX's own values. Precogly offers four of the nine to pick from. The others come about in another way:

| CycloneDX `status` | In Precogly | In an exported file |
| --- | --- | --- |
| `proposed`, `approved`, `in-progress`, `implemented` | You pick these | The same |
| `recommended`, `planned` | Only from an imported file | The same |
| `rejected`, `decommissioned` | Set when you delete a control that has reviewed evidence, so its record stays. `decommissioned` if it was Implemented, else `rejected` | The same |
| `verified` | You can't pick it. A control is **Verified** when its evidence passed review, and that shows next to its status | `implemented`, because the evidence is not in the file |
| A custom status | Not used | Never |

On import, a new control that is `verified` becomes Implemented, and one with a custom status becomes Proposed. Both give a warning.

## Import a threat model

Import always makes a **new** threat model. It never changes an existing one.

1. Open the product or system in **Portfolio**.
2. Go to the **Threat Models** tab.
3. Click **Import TM-BOM** and choose a `.json` or `.cdx.json` file.

You need Write on Threat Models for that item. The result shows what was created and a list of warnings. Read them.

A file is refused only when:

- it is not a CycloneDX 2.x JSON object,
- it uses the older 2.0 draft (see [Older files](#older-files)), or
- it has no blueprint and no threats.

Anything else is imported. What does not match the schema, or has no place in Precogly, gives a warning.

### How things come across

- **Threats** start as open, then take the triage decision in the file. Severity comes from likelihood and impact. Numbers come from `precogly:number`; a number already used gets a new one.
- **Controls** are matched first by `refId`, then by library control. A control that already exists keeps its own values and you get a warning. See [Control status](#control-status) for what happens to a new control's status.
- **Controls with no threat** are still added to the item, with a warning.
- **Evidence** is never imported.
- **Requirements** are imported only if you have Write on Verifications. A requirement of a requirement set links only if that set is set on the item.
- **Risks and assessments** are skipped with a warning.
- **A review or approval** in the file does not approve anything. The new model starts unsigned.
- **Diagrams** saved by Precogly are restored. For other files a layout is generated.
- **Threat library entries, taxonomies and components** link when the matching pack is imported. Otherwise you get a warning and the text is kept.

Precogly keeps fields it does not use and writes them back on the next export.

## Open a file from another version

Every file names the Precogly that made it, under `metadata.tools`: the version, and the commit it was built from. The user menu shows the same two for your own installation.

When a file from another version cannot be read, or reads with warnings, the message names that version. To open the file as it was, start that version beside yours. It gets its own database, so it does not touch your data:

```bash
git clone https://github.com/precogly/precogly.git precogly-old
cd precogly-old
git checkout <version or commit from the message>
PRECOGLY_PORT=8081 docker compose -p precogly-old up --build
```

Write a version as its tag, such as `v0.6.0`. Then open `http://localhost:8081`, create an organization and import the file there. Remove it afterwards with `docker compose -p precogly-old down -v`.

For 0.5 and earlier, use the guest editor instead: see below.

## Older files

Precogly 0.5 and earlier wrote an earlier draft of CycloneDX 2.0 (`bom-ref`, `metadata.component`, `threats.scenarios`). The server **refuses** these files, including exports from a 0.5 installation.

The [guest editor](guest-editor.md) does open them. It converts the file and says so. **Save** it, and the saved file can be imported. See [Upgrading to v0.6.0](../getting-started/upgrading.md) for what comes across.

The old TM-Library format cannot be opened.

## Other exports

| What | Where | Format |
| --- | --- | --- |
| Risk assessment | **CycloneDX** button on the assessment | CycloneDX 2.0 |
| Risk Register | **Export CSV** | CSV |
| Reports | [Report Generation](report-generation.md) | CSV, Word |
| Whole portfolio (Admin only) | `GET /api/portfolio-items/export/cyclonedx/` | CycloneDX 2.0 |

There is no import for these files.

## OU tree and portfolio tree as CSV

Admins can add many OUs or portfolio items at once, for example when you start with Precogly.

1. Open **Settings > OU tree** or **Settings > Portfolio tree** and click **Import**.
2. The window shows what a file looks like, with a level for each of your types. **Copy** pastes it into a spreadsheet. Put in your own rows and save it as CSV.
3. Choose your file. You see what is new, what changes and what is wrong, with row numbers.
4. Click **Import**. If a row is wrong, nothing is saved.

Import the OU tree first: portfolio items name the OU that owns them.

| Column | Tree | Meaning |
| --- | --- | --- |
| `path` | both | Where it sits, without the organization: `Engineering/Payments`. Every parent has its own row, or exists already. Write `\/` for a slash inside a name |
| `type` | both | A type that doesn't exist yet is added. Optional for an OU |
| `code` | OU tree | Optional |
| `owning_ou` | Portfolio tree | The path of an OU, or `/` for the organization. Empty for a new item: the OU of the item above |
| `criticality` | Portfolio tree | Critical, High, Medium or Low. Optional |
| `description` | Portfolio tree | Optional |

Good to know:

- Importing never deletes, moves or renames. A row with a new name or path is a new OU or item.
- When the path exists already, the filled-in cells change it. Empty cells change nothing.
- Changing `owning_ou` changes who has access to the item.
- A file has at most 500 rows. It is separated by commas, semicolons or tabs, in UTF-8. In Excel: **CSV UTF-8**.
- **Export** makes the same kind of file from the whole tree. It has no people, access, packs, or other details of an item.

## Other tools

A Precogly export is a plain TM-BOM. Another tool can read the standard fields and ignore everything starting with `precogly:`. [Generate a threat model with AI](ai-threat-model-generation.md) has a small example that imports cleanly.

## Precogly properties

Data with no field in the schema is written as a `precogly:` property. This table matches `backend/apps/threat_models/tmbom/properties.py`. The guest editor uses the same list. Other properties are kept as they are.

| Property | On | Type | Meaning |
| --- | --- | --- | --- |
| `precogly:threat-model-name` | document | string | The threat model's own name. CycloneDX names the system, not the model. |
| `precogly:threat-model-description` | document | string | The threat model's own description. |
| `precogly:item` | document | string | The portfolio item the model belongs to: a BOM-Link into the portfolio document. |
| `precogly:next-threat-number` | document | integer | The model's next threat number, so a reopened file never reuses one. |
| `precogly:out-of-scope` | scope | json | An out-of-scope item whose name matches no component: {name, reason}. |
| `precogly:diagram-type` | visualization | string | The DFD level (context, level1, level2) of a Precogly canvas visualization. |
| `precogly:primary` | visualization | boolean | True on the blueprint's primary DFD, the one that syncs to rows. |
| `precogly:category` | asset | string | Precogly's DFD role of a component: process, datastore, external_human_actor or external_system_actor. |
| `precogly:actor-type` | asset | string | The actor or system type chosen on an external actor component. |
| `precogly:data-sensitivity` | asset | string | The data sensitivity level chosen on a process or data store. |
| `precogly:library-component` | asset | json | The library component it was made from: {pack, version, id}. Also read on data stores. |
| `precogly:component-type` | asset | string | The component type copied from the library. Also read on data stores. |
| `precogly:provider` | asset | string | The provider copied from the library; a data store writes it as vendor instead. |
| `precogly:parent` | asset | string | refId of the component this one sits inside. Also read on data stores. |
| `precogly:relationship` | asset | string | On a system asset that stands for another threat model: depends-on, related-to or superseded-by. |
| `precogly:data-store-type` | data-store | string | Precogly's own data store type value when it is not a spec value. |
| `precogly:library-threat` | threat | json | The library threat it came from: {pack, version, id}. |
| `precogly:severity` | threat | string | The severity a person picked, while likelihood or impact is not set. |
| `precogly:taxonomy` | threat | json | A taxonomy entry that is no spec category and no weakness: {taxonomy_slug, external_id, title}. |
| `precogly:threat-sources` | threat | json | Slugs of the NIST SP 800-30 threat sources, when they are not one origin. |
| `precogly:number` | scenario | integer | The threat's number (T7 is 7). |
| `precogly:triage-status` | scenario | string | Triage decision: open, accept, mitigate, delegate or eliminate. |
| `precogly:decision-rationale` | scenario | string | Why the threat was triaged this way. |
| `precogly:impact-description` | scenario | string | What the attacker achieves. |
| `precogly:actor-text` | actor | string | The free-text attacker of a threat, declared once as an actor. |
| `precogly:persona-symbolic-name` | persona-party | string | The persona's symbolic name. |
| `precogly:persona-is-person` | persona-party | boolean | Whether the persona is a person rather than a system or group. |
| `precogly:persona-malicious-intent` | persona-party | boolean | Whether the persona acts with malicious intent. |
| `precogly:persona-skill-level` | persona-party | string | The persona's skill level. |
| `precogly:persona-motivation` | persona-party | string | The persona's motivation, as text. |
| `precogly:persona-resources` | persona-party | string | The persona's resources, as text. |
| `precogly:persona-objectives` | persona-party | string | The persona's objectives, as text. |
| `precogly:owning-item` | control | string | refId of the portfolio item the control belongs to. |
| `precogly:library-countermeasure` | control | json | The library countermeasure it came from: {pack, version, id}. Not on a custom control. |
| `precogly:addresses` | requirement | json | refIds of the threats the requirement addresses. |
| `precogly:source` | requirement | string | threat or test, for a requirement that came from one. |
| `precogly:trust-level` | zone | integer | The zone's trust level, 0 to 100; absent when not set. |
| `precogly:port` | flow | integer | The flow's port. |
| `precogly:has-sensitive-data` | flow | boolean | True when the flow carries sensitive data. |
| `precogly:data-classification` | flow | json | The flow's data classification tags. |
| `precogly:flow-data` | flow | json | Per data set the flow carries, how it is protected: [{dataSet, protectionMethod, encryptionType, format, sensitivityOverride}]. |
| `precogly:confidentiality` | data-set | string | The data set's confidentiality need: low, medium or high. |
| `precogly:integrity` | data-set | string | The data set's integrity need: low, medium or high. |
| `precogly:availability` | data-set | string | The data set's availability need: low, medium or high. |
| `precogly:data-sensitivity-tags` | data-set | json | The data set's sensitivity tags (pii, phi, pci and so on). |
| `precogly:placements` | data-set | json | Per placement, what the spec placement cannot hold: [{dataStore, dataState, volume}]. |
| `precogly:abuse-cases` | use-case | json | refIds of the abuse cases that misuse this use case. |
| `precogly:triggered-by-version` | assessment | string | BOM-Link of the threat model version that triggered the assessment. |
| `precogly:ownership` | item | json | The owning OU and the OUs with access: {owner, access}, as party refIds. |
| `precogly:item-type` | item | string | The item's type, such as Product. |
| `precogly:criticality` | item | string | critical, high, moderate or low. |
| `precogly:lifecycle-state` | item | string | development, production or decommissioned. |
| `precogly:placed-on-market-on` | item | string | The date the item was placed on the market, as YYYY-MM-DD. |
| `precogly:support-ends-on` | item | string | The date its support ends, as YYYY-MM-DD. |
| `precogly:data-handled` | item | json | The kinds of data the item handles. |
| `precogly:data-classification` | item | string | The item's data classification. |
| `precogly:external-reference` | external-reference | json | The record in another tool that the link goes to: {relation, source, externalId, externalVersion, lastSyncedAt}. |
| `precogly:external-reference` | asset | json | A record in another tool, without a link: {relation, source, externalId, externalVersion, lastSyncedAt}. |
| `precogly:external-reference` | data-store | json | A record in another tool: {relation, source, externalId, url, externalVersion, lastSyncedAt}. A data store has no externalReferences. |
| `precogly:external-reference` | threat | json | A record in another tool, without a link. As on an asset. |
| `precogly:external-reference` | control | json | A record in another tool, without a link. As on an asset. |
| `precogly:external-reference` | requirement | json | A record in another tool, without a link. As on an asset. |
| `precogly:external-reference` | risk | json | A record in another tool, without a link. As on an asset. |
| `precogly:external-reference` | item | json | A record in another tool, without a link. As on an asset. |
