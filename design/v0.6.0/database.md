# Precogly v0.6.0: database design

Draft for discussion. PostgreSQL.

This is a fresh design. It comes from the product rules, the screens and the CycloneDX mapping in the [full PRD](prd-precogly.html), not from today's tables. It was then compared with today's schema, and changed only where today's tables handle a real need this design had missed.

| Step | What | State |
| --- | --- | --- |
| 1 | Design every table from the product rules | Done |
| 2 | Run the walkthroughs and the CycloneDX mapping through the tables | Done on paper |
| 3 | Compare with PRD section 9 and today's schema, and record each decision | Done, and the PRD is updated to match |
| 4 | Write the Django models and fresh migrations, and try the key queries on Postgres | To do |

**Contents:** [Shared rules](#shared-rules) · [1. Organization and people](#1-organization-people-and-access) · [2. Portfolio](#2-portfolio) · [3. Libraries](#3-libraries-and-frameworks) · [4. Controls and requirements](#4-controls-and-requirements) · [5. Threat models](#5-threat-models) · [6. Evidence and plans](#6-evidence-and-plans) · [7. Versions](#7-versions-and-the-change-log) · [8. Risks](#8-risks-and-assessments) · [Computed values](#computed-values) · [Today's tables](#where-todays-tables-go)

## Shared rules

These apply to every table, so the table definitions below do not repeat them.

| Topic | Rule |
| --- | --- |
| Primary key | `id`, bigint, never reused. URLs use it, except threats (T7) and controls (C9), which use their number. |
| Timestamps | Every table has `created_at`. Tables whose rows can change also have `updated_at`. |
| `ref_id` | Text, on everything exported to CycloneDX: its `refId`. Precogly fills it with a new UUID. An imported one is kept as it came, because CycloneDX allows any text, such as `threat-1`. |
| `format_metadata` | jsonb, on every table that an import can fill. Keeps the parts of a CycloneDX file that Precogly has no column for, so an export can write them back. Not repeated below. `vulnerability` has none: its other fields are dropped with an import warning (PRD section 10). |
| Order | Lists that keep an order have `display_order`. Not repeated below. |
| Fixed choices | Text with a CHECK constraint. Access levels are the exception: small integers, so the highest is simply the maximum. |
| Organization | One per installation. `organization_id` is kept on the top-level tables so multi-tenancy can return, but nothing is built to isolate tenants. |
| People | A person who leaves is deactivated, not deleted, so approvals and history keep their name. |
| Owners | An owner can be a user ("L. Park") or just a name ("Platform team", "COO"). Tables marked **owner** have `owner_id` and `owner_name`, both optional, never both set. "Owner: me" uses the first. |
| Deleting | A link row goes when either side is deleted. A library entry, person or reviewed evidence that something points to cannot be deleted. |
| Links | A list of `{label, url}` in a jsonb column. Links are never searched on their own. Every link, including `ticket_url`, must start with `http://` or `https://`, whether typed, sent through the API or imported. An import leaves out any other and lists it as a warning (code). |
| Computed values | Verification state, threat status, requirement status, a severity that comes from likelihood and impact, residual risk and all totals are worked out when read. They are never stored. Frozen documents are the exception. |

**Numbers that are never reused.** The next number is stored in a small state table and taken while that row is locked. It is kept off the main row because saving an old copy of that row could move the counter back. The highest existing number is not enough, because it goes down when the last row is deleted.

| Number | Counter |
| --- | --- |
| C1, C2… | `organization_state.next_control_number` |
| R1, R2… | `organization_state.next_requirement_number` |
| T1, T2… | `threat_model_state.next_threat_number` |

This also answers a link to a deleted threat: if T7 is missing but the counter is past 7, the page says "T7 is no longer in this threat model".

**Document versions.** The three live documents (portfolio, an item's risks, a threat model) each have a serial number, and a `document_version` and `document_digest` in their state table. On export, a new digest raises the version by one.

**Parties without a row.** A name such as "Platform team" is exported as a party whose `refId` is derived from the name, so it is the same in every file.

**The approval columns.** Tables marked **approval** share these:

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `submitted_by_id`, `submitted_at` | → `user`, time | no | |
| `decided_by_id`, `decided_at` | → `user`, time | until decided | |
| `approval_method` | text | until decided | `second_person` · `self` · `admin_override` |
| `override_reason` | text | yes | required for `admin_override` |
| `decision_comment` | text | yes | why it was rejected or sent back |

**Who enforces a rule.** "DB" means a constraint or index. "Code" means one function that every page, API call and import goes through.

## 1. Organization, people and access

```mermaid
erDiagram
    organization ||--|| organization_state : counts
    organization ||--o| email_settings : "sends through"
    organization ||--o{ organization_member : has
    user ||--o{ organization_member : is
    organization ||--o{ org_unit_type : names
    organization ||--o{ org_unit : contains
    org_unit_type |o--o{ org_unit : types
    org_unit |o--o{ org_unit : "parent of"
    user ||--o{ membership : holds
    org_unit ||--o{ membership : has
    org_unit ||--o{ invitation : "invites to"
    organization ||--o{ access_change : logs
```

### `organization`

The company, and its settings (Settings › Organization).

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `name` | text | no | |
| `threat_model_signoff` | text | no | `team_attests` (default) · `security_approves` |
| `second_approver` | text | no | `off` · `admin_override` (default) · `strict` |
| `risk_assessments_enabled` | boolean | no | default true |
| `portfolio_serial_number` | uuid | no | identity of the portfolio document |
| `reviewed_setup_steps` | text[] | no | `org_unit_access` · `email` · `settings`: checklist steps ticked once an Admin has looked at them; the others are ticked when their page has content |
| `setup_checklist_hidden_at` | time | yes | set when an Admin clicks Hide |

### `email_settings`

At most one row per organization (DB), and none when email is not set up: `host`, `port`, `security` (`starttls` · `tls` · `none`), `username`, `encrypted_password`, `from_address`. The password is encrypted like AI provider keys, with the same key. Used for invitations and password resets only.

### `organization_state`

One row per organization: `next_control_number`, `next_requirement_number` (both start at 1), `document_version` and `document_digest` of the portfolio document.

### `user`

A sign-in account: `email` (unique, ignoring case), `name`, `is_active`, `ref_id` (people are exported as parties), and the password fields the framework needs. This is a user model of our own instead of Django's built-in one, which has no unique email and no place for `ref_id`. Switching later is hard, and with fresh migrations it is easy. The setup link and password reset links are signed tokens, so they need no table.

### `organization_member`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `user_id` | → `user` | no | |
| `is_admin` | boolean | no | default false |
| `scope_org_unit_id` | → `org_unit` | yes | the remembered scope; empty means everything they can reach |
| `scope_includes_children` | boolean | no | default true |

- Unique on organization and user (DB).
- At least one active Admin always remains (code).
- `is_admin` is never set by an invitation, and only for someone who has signed in (code).
- Being a member shows a person nothing. They also need a `membership` in an OU.

### `org_unit_type`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `name` | text | no | "Squad"; unique in the organization |
| `position` | integer | no | order from the top; unique in the organization |
| `can_nest` | boolean | no | can contain the same type |

### `org_unit`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `parent_id` | → `org_unit` | root only | |
| `type_id` | → `org_unit_type` | yes | the root has none; others may have none, such as "External audit" |
| `name` | text | no | unique among siblings |
| `code` | text | yes | "PLAT"; unique in the organization when set |
| `ref_id` | text | no | exported as a party |

- One root per organization: unique index where `parent_id` is empty (DB).
- No loops, and a child's type comes later than its parent's, or is the same type if it can nest (code).
- Cannot be deleted while it has child OUs or owns a portfolio item (DB).

### `membership`

A person in an OU, with a level per area. It also applies to the OUs below.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `user_id` | → `user` | no | |
| `org_unit_id` | → `org_unit` | no | |
| `threat_models_level` | smallint | no | 0 invisible · 1 read · 2 write · 3 approve |
| `risk_assessments_level` | smallint | no | same |
| `verifications_level` | smallint | no | same |
| `added_by_id` | → `user` | yes | empty when the setup page added it |
| `source` | text | no | `install` · `manual` · `invitation` |

- Unique on user and OU (DB).
- The preset is not stored. It is worked out from the three levels: Write, Invisible, Write reads "Engineer", and no match reads "custom".

### `invitation`

For someone with no account yet: `org_unit_id`, `email`, the three levels, `expires_at`, `invited_by_id`, `accepted_at` (empty until used). The link is signed from the row's `id`, not stored, so "Copy link" works at any time. Deleting the row cancels it. One open invitation per email and OU (DB).

### `access_change`

The record of who changed access: memberships, OU access, the Admin setting, organization settings, and password reset links made by an Admin.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `changed_by_id` | → `user` | yes | empty for the setup page |
| `kind` | text | no | `membership` · `org_unit_access` · `admin` · `organization_setting` (email included, never the password) · `password_reset_link` (an Admin made one for `person_id`) |
| `person_id` | → `user` | yes | whose access changed |
| `org_unit_id`, `portfolio_item_id` | → | yes | cleared if the OU or item is deleted |
| `before`, `after` | jsonb | yes | the values, including names, so the row still reads well after a delete |

Rows are only ever added.

## 2. Portfolio

```mermaid
erDiagram
    portfolio_item_type |o--o{ portfolio_item : types
    portfolio_item |o--o{ portfolio_item : "parent of"
    org_unit ||--o{ portfolio_item : owns
    org_unit ||--o{ org_unit_access : "is given"
    portfolio_item ||--o{ org_unit_access : "is opened by"
    portfolio_item ||--|| portfolio_item_state : counts
    portfolio_item ||--o{ business_objective : has
```

### `portfolio_item_type`

Same columns and rules as `org_unit_type`. Starts with Product line, Product and System.

### `portfolio_item`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `parent_id` | → `portfolio_item` | root only | |
| `type_id` | → `portfolio_item_type` | root only | |
| `owning_org_unit_id` | → `org_unit` | no | |
| `name` | text | no | unique among siblings |
| `description` | text | yes | what the system is |
| `criticality` | text | yes | `critical` · `high` · `moderate` · `low`, the CycloneDX words; shown as "Medium" for `moderate` |
| `lifecycle_state` | text | yes | such as `production` |
| `data_handled` | text[] | no | "Card data", "PII" |
| `data_classification` | text | yes | "restricted" |
| `certifications` | jsonb | no | list, each with the name of its standard |
| `links` | jsonb | no | |
| **owner** | | | the person shown in the header |
| `ref_id` | text | no | |
| `risk_serial_number` | uuid | no | identity of the item's risk document |

- One root per organization, no loops, and the type order, as for OUs.
- A move changes only `parent_id`. Everything inherited is worked out on read, so it follows at once.
- Cannot be deleted while it has child items, controls or requirements with reviewed evidence, a threat model with a signed version, or an approved or superseded risk assessment (code).

### `portfolio_item_state`

One row per item: `document_version` and `document_digest` of its risk document.

### `org_unit_access`

Other OUs that can reach an item: `org_unit_id`, `portfolio_item_id`, `granted_by_id`. Unique on OU and item (DB). The owning OU needs no row.

### `business_objective`

`portfolio_item_id`, `name`, `description`, `criticality` (`minimal` · `low` · `moderate` · `high` · `critical`), **owner**, `ref_id`. Applies to the item and every item below it.

## 3. Libraries and frameworks

```mermaid
erDiagram
    library_pack ||--o{ library_component : holds
    library_pack ||--o{ library_threat : holds
    library_pack ||--o{ library_countermeasure : holds
    library_pack ||--o{ framework : holds
    library_pack ||--o{ taxonomy : holds
    taxonomy ||--o{ taxonomy_entry : lists
    library_pack ||--o{ pending_mapping : waits
    portfolio_item ||--o{ item_pack : sets
    library_pack ||--o{ item_pack : "is set by"
    library_component ||--o{ library_component_threat : "is exposed to"
    library_threat ||--o{ library_component_threat : "applies to"
    library_threat ||--o{ library_threat_countermeasure : "is stopped by"
    library_countermeasure ||--o{ library_threat_countermeasure : stops
    library_countermeasure ||--o{ library_countermeasure_requirement : satisfies
    requirement ||--o{ library_countermeasure_requirement : "satisfied by"
    framework ||--o{ requirement : lists
    portfolio_item ||--o{ item_framework : sets
    framework ||--o{ item_framework : "is set by"
    item_framework ||--o{ item_framework_requirement : "chosen subset"
```

The pack format gains only a framework's `kind`, so these tables follow today's, with one big difference: **every version of a pack is its own pack**. A newer version is imported beside the old one and changes nothing under existing work.

| Table | Columns | Notes |
| --- | --- | --- |
| `library_pack` | `slug`, `version`, `name`, `description`, `pack_type`, `source`, `author`, `tags` | Unique on slug and version (DB). The version is a release date, such as `2026.11.27.1`. `pack_type` as today. `source`: `catalog` · `uploaded` · `by_hand`. Exactly one pack is `by_hand`: it holds the entries an Admin adds with "+ Add" |
| `library_pack_dependency` | `library_pack_id`, `depends_on_slug` | On a pack, not on one version of it. Unique on the pair (DB) |
| `library_component` | `category`, `kind`, `component_type`, `provider`, `icon_svg`, `parent_id` | "Amazon DynamoDB". Components can be nested, up to three levels. Icons are always drawn as images, as today, never placed in the page as markup, so a script inside one cannot run. |
| `library_threat` | common columns only | |
| `library_countermeasure` | `category`, `cost` | A template. Adding it to an item creates a `control`. |
| `library_component_threat` | `library_component_id`, `library_threat_id`, `default_level`, `applies_to` (`component` · `flow` · `both`), `flow_types` | The level becomes the severity a new threat starts with. It sits here because the same threat can be worse on one component than on another. |
| `library_threat_countermeasure` | `library_threat_id`, `library_countermeasure_id` | |
| `library_countermeasure_requirement` | `library_countermeasure_id`, `requirement_id` | Plain "satisfies", with no full or partial |
| `taxonomy` | `library_pack_id`, `slug`, `name`, `version`, `source_url` | STRIDE, CWE. `version` is the source's own edition, such as "ATT&CK v19", not the pack's. |
| `taxonomy_entry` | `taxonomy_id`, `external_id`, `title`, `description`, `reference_url` | "Spoofing", "CWE-319" |
| `library_threat_taxonomy_entry` | `library_threat_id`, `taxonomy_entry_id` | |
| `framework` | `library_pack_id`, `slug`, `name`, `version`, `kind`, `issuer`, `description` | "PCI DSS v4.0". `kind`: `regulation` · `certification` · `guidance` · `verification` · `awareness` · `unspecified` |
| `requirement_mapping` | `requirement_id`, `mapped_requirement_id`, `library_pack_id` | One framework to another, for the item report |
| `pending_mapping` | `library_pack_id`, `kind` (`countermeasure` · `requirement` · `taxonomy`), `target_slugs`, `data` | Mappings to a framework or taxonomy that is not imported yet. Applied when it is. |
| `dfd_template` | `category`, `diagram_type`, `canvas_data` | Diagram templates |

- **Common columns** on components, threats, countermeasures and templates: `library_pack_id`, `slug` (unique in the pack), `name`, `description`.
- A version never changes once imported, and cannot be removed while an item, control, threat, component, requirement link or another pack points to it (DB). So the copies of requirement text kept today are not needed.
- The `by_hand` pack is the exception: it can be edited, has no versions, and is set on the root item.
- **Uploaded packs** use the same tables and rules as catalog packs. An upload is refused when its pack slug, or the slug of a framework or taxonomy in it, belongs to a catalog pack, the `by_hand` pack or another uploaded pack (code). All versions of a slug therefore have the same `source`.
- **Links between packs.** A pack can link to another pack's entries, such as `aws/s3-data-tampering`. The link points to the newest version imported at that moment, and counts for the same entry in every other version. A threat model uses the version set on its item, or the linked version when the item sets none. If the item's version no longer has the entry, nothing is suggested from it (code). Links to requirements are stricter: they follow "The same requirement in two versions" below.
- **The same entry in two versions.** Entries count as the same when pack slug and entry slug match, whatever the version. For taxonomy entries, it is taxonomy slug and `external_id`. Finding an existing control, dismissed suggestions, links between packs and imports all use this rule (code).
- Every link table is unique on its pair (DB).

### `item_pack`

A pack version set on an item by an Admin: `portfolio_item_id`, `library_pack_id`, `set_by_id`. Unique on item and pack (DB). It applies to every item below, and is where a threat model's suggestions come from.

- One version of a pack per branch: an item cannot set a different version of a pack it inherits, and a move that would cause this has to be settled first (code). Frameworks follow the same rule.
- Switching version changes this row only. Threats, controls and components keep pointing to the version they came from.
- Importing a pack adds no row. The Admin says where it applies.

### `item_framework`

A framework set on an item by an Admin. It applies to every item below.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | |
| `framework_id` | → `framework` | no | unique together with the item |
| `includes_all` | boolean | no | true: the whole framework |

`item_framework_requirement` (`item_framework_id`, `requirement_id`) lists the chosen ones when `includes_all` is false, such as Quillfin's 64 PCI DSS requirements. If a parent and a child both set the same framework, the child has both sets.

A standard with levels is one framework per level, each listing only what it adds: ASVS Level 1 on the root item, Levels 2 and 3 on Wallet API. So there is no level column.

Switching to a newer version of a framework starts from the same subset, matched by `code`, and adds the library links again.

**The same requirement in two versions.** Framework requirements count as the same when framework slug, `code` and `text_digest` all match. Control links, opt-outs and test results on one then count for the other, so a requirement whose text did not change keeps them. This is worked out on read: nothing is copied or edited, and switching back works too. Links to a requirement whose text changed stay on the old version and are listed for a person to look at.

## 4. Controls and requirements

```mermaid
erDiagram
    portfolio_item ||--o{ control : owns
    library_countermeasure |o--o{ control : "is template for"
    framework |o--o{ requirement : lists
    portfolio_item |o--o{ requirement : "has its own"
    control ||--o{ control_requirement : satisfies
    requirement ||--o{ control_requirement : "satisfied by"
    portfolio_item ||--o{ control_requirement : "linked at"
    requirement ||--o{ requirement_control_removal : "leaves out"
    control ||--o{ requirement_control_removal : "left out of"
    requirement ||--o{ requirement_threat : addresses
    threat ||--o{ requirement_threat : "addressed by"
    portfolio_item ||--o{ opt_out : "opts out"
    control |o--o{ opt_out : of
    requirement |o--o{ opt_out : of
    control |o--o{ change_request : "asked to change"
    requirement |o--o{ change_request : "asked to unlink or close"
    control |o--o{ activity_entry : logs
    requirement |o--o{ activity_entry : logs
```

### `control`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `portfolio_item_id` | → `portfolio_item` | no | the owning item |
| `number` | integer | no | shown as C9; unique in the organization |
| `library_countermeasure_id` | → `library_countermeasure` | yes | empty for a custom control; exported as `precogly:library-countermeasure`, so an import can match it. It may point to an older version than the item now uses. |
| `name`, `description` | text | name: no | |
| `category` | text | yes | `preventive` · `detective` · `corrective` · `compensating` · `deterrent` · `recovery` |
| `status` | text | no | `recommended` · `proposed` · `approved` · `planned` · `in_progress` · `implemented` · `rejected` · `decommissioned` |
| `left_implemented_at` | time | yes | set each time the status leaves `implemented`; earlier passes then stop counting |
| `effectiveness` | decimal | yes | 0 to 1, set by a person; counts toward residual risk only while the control is `implemented` |
| `implementing_parties` | text[] | no | teams or vendors |
| `ticket_url` | text | yes | |
| **owner** | | | |
| `ref_id` | text | no | unique; an import whose `refId` is already used by a control this item can't use gets a new one, with a warning |

- "Verified" is not a status. It comes only from evidence.
- A control is created only when a person picks or writes it, or by an import. It stays when its last threat link goes.
- Cannot be deleted once it has reviewed evidence (code, backed by the foreign key from `evidence_target`).
- A second control from the same library countermeasure is allowed when a person asks for one, so this is a check in code and not a unique constraint.

### `requirement`

One table for all four sources, so controls, evidence and opt-outs each point to one place.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `organization_id` | → `organization` | no | |
| `source` | text | no | `framework` · `threat` · `test` · `written` |
| `framework_id` | → `framework` | yes | only for `framework` |
| `portfolio_item_id` | → `portfolio_item` | yes | for the other three; whether it applies to the items below is said under the table |
| `code` | text | yes | "4.2.1"; only for `framework`, unique in it |
| `number` | integer | yes | shown as R4; only for the other three, unique in the organization |
| `name`, `description` | text | name: no | |
| `text_digest` | text | framework only | digest of the name and description; finds the same requirement in another version of its framework |
| `rationale` | text | yes | |
| `acceptance_criteria` | jsonb | no | a list, as in CycloneDX |
| `priority` | text | yes | |
| **owner** | | | |
| `source_threat_id` | → `threat` | yes | cleared if the threat is deleted |
| `source_test_id` | → `evidence_record` | yes | only for `test` |
| `source_label` | text | yes | "T6 · Wallet API", so the origin still shows after T6 is deleted |
| `source_deleted_at` | time | yes | "T6 was deleted on 10 Feb" |
| `closed_at`, `closed_by_id`, `closed_reason` | time, → `user`, text | while open | all set or all empty |
| `ref_id` | text | no | unique; imports as for controls |

- Either `framework_id` and `code` are set, or `portfolio_item_id` and `number` (DB).
- `source_threat_id` is unique, so a threat saves a requirement only once (DB).
- Framework requirements are never closed. An item opts out instead.
- Closing one that is Failing on any item it applies to needs a `change_request`. It cannot be deleted while it is Failing (code).
- A `threat` requirement applies only to its own item. `written` and `test` ones apply to the items below too.

### `control_requirement`

"This control satisfies this requirement, from this item down."

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `control_id` | → `control` | no | |
| `requirement_id` | → `requirement` | no | |
| `portfolio_item_id` | → `portfolio_item` | no | where the link was made |
| `from_threat` | boolean | no | true when Precogly added it because the source threat has the control |

- Unique on all three (DB).
- The link counts on that item and the items below it. The control must be available there and the requirement must apply there (code).
- Library links are added by Precogly in two cases: when a control is created from a countermeasure, and when a framework is set on an item, for the controls already available to it or owned below it. They match on pack slug and countermeasure slug, in the pack version set on the item, never on wording, so custom controls get none (code).

**Why the item is on the link.** Say Payments owns C4 and four systems inherit it. If Card authorization links C4 to one of its requirements, that says nothing about the other three. Without the item, the link would count for all of them. A link made on Payments itself still passes down to all four.

**A threat requirement follows its threat's controls** (code). While `source_threat_id` points to a threat triaged `mitigate`:

- A new `threat_control` adds a link here with `from_threat`, unless `requirement_control_removal` has the pair. If a person had already linked it, that link stays as it is.
- Deleting a `threat_control` deletes the link if `from_threat` is true, except when the control is Failing. Then the link stays, and removing it needs a `change_request`.
- When the threat is deleted or triaged differently, the links stay. When it is triaged `mitigate` again, missing ones are added.

**Closing it with its threat** (code). Nothing closes a requirement by itself. When an action deletes or re-triages threats, including a component delete that takes threats with it, Precogly finds the open requirements whose `source_threat_id` is one of them, before deleting anything. The browser asks about each one, and the ones the person ticks get `closed_at`, `closed_by_id` and `closed_reason` in the same transaction, or a `change_request` if they are Failing. The API closes none and returns the list. Reopening one clears the three columns.

### `requirement_control_removal`

A control a person took off a threat requirement while the threat keeps it: `requirement_id`, `control_id`, `removed_by_id`, `removed_at`. Unique on requirement and control (DB). "Add back" deletes the row. An import adds one when the file's threat has a control that its requirement leaves out.

### `requirement_threat`

Which threats a requirement addresses: `requirement_id`, `threat_id`, unique together. Editable. Where a requirement came from is separate (`source_threat_id`).

### `opt_out`

An item marks one inherited control or requirement as not applicable. It covers the items below too.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | |
| `control_id`, `requirement_id` | → | yes | exactly one is set (DB) |
| `reason` | text | no | |
| `state` | text | no | `proposed` · `approved` · `rejected` |
| **approval** | | | |
| `ended_at`, `ended_by_id` | time, → `user` | yes | set when the item opts back in |

- One live opt-out per item and target: unique where it is proposed or approved and not ended (DB).
- Ending one needs Write on Verifications at the item and no approval, because it only makes the item stricter (code).

### `change_request`

A change that could hide a failure, waiting for approval.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `change` | text | no | `reject` · `decommission` · `unlink_requirement` · `close_requirement` |
| `control_id` | → `control` | yes | empty only for `close_requirement` (DB) |
| `requirement_id` | → `requirement` | yes | set only for `unlink_requirement` and `close_requirement` (DB) |
| `portfolio_item_id` | → `portfolio_item` | yes | which link; set only for `unlink_requirement` (DB) |
| `reason` | text | no | |
| `state` | text | no | `proposed` · `approved` · `rejected` |
| **approval** | | | |

Nothing changes on the control or requirement until it is approved. Approving `close_requirement` fills the requirement's three `closed_` columns, with the reason given here.

**Why this is not merged with `opt_out`.** They share the approval columns, but an approved opt-out is live state that every status query reads. An approved change request has done its job and is only history.

### `activity_entry`

The Activity list, and comments.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `control_id`, `requirement_id`, `evidence_record_id`, `risk_id` | → | yes | exactly one is set (DB) |
| `actor_id` | → `user` | yes | empty when Precogly did it |
| `client` | text | no | `web`, or the app's name, such as "Claude Code" |
| `kind` | text | no | `created` · `edited` · `status_changed` · `comment` and so on |
| `text` | text | yes | the comment or reason |
| `details` | jsonb | yes | old and new values |

A control's Activity shows its own entries plus those of the evidence that covers it.

## 5. Threat models

```mermaid
erDiagram
    portfolio_item ||--o{ threat_model : has
    threat_model ||--|| threat_model_state : counts
    threat_model ||--o{ blueprint : "is drawn in"
    blueprint ||--o{ dfd : shows
    blueprint ||--o{ component : has
    blueprint ||--o{ flow : has
    blueprint ||--o{ zone : has
    blueprint ||--o{ boundary : has
    blueprint ||--o{ data_asset : has
    library_component |o--o{ component : "is type of"
    zone |o--o{ component : contains
    component ||--o{ flow : "starts and ends"
    zone ||--o{ boundary : "is split by"
```

```mermaid
erDiagram
    threat_model ||--o{ threat : has
    library_threat |o--o{ threat : "is template for"
    threat ||--o{ threat_target : targets
    threat ||--o{ threat_control : "mitigated by"
    control ||--o{ threat_control : mitigates
    threat_control ||--o{ threat_control_target : "applies to"
    threat_control ||--o{ threat_control_provider : "implemented by"
    component ||--o{ threat_control_provider : implements
    threat_model ||--o{ vulnerability : lists
    vulnerability ||--o{ threat_vulnerability : behind
    threat ||--o{ threat_vulnerability : has
    threat_model ||--o{ persona : has
    persona |o--o{ threat : "is actor in"
```

### `threat_model`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | never changes |
| `name`, `description` | text | name: no | the description says what this model covers; what the system is goes on the item |
| `is_main` | boolean | no | |
| `methodologies` | text[] | no | "STRIDE" by default |
| `lifecycle_phase` | text | yes | |
| `created_by_id` | → `user` | yes | |
| `serial_number` | uuid | no | unique |
| `retired_at`, `retired_by_id` | time, → `user` | while in use | both set or both empty (DB) |

- Cannot be deleted once it has an `attested` or `approved` version. It is retired instead: read-only, never Main, and its threats are left out of every computed value, as if deleted. Bringing it back clears the two columns (code).
- At most one Main per item: unique index where `is_main` (DB). The first model becomes Main, and whoever deletes or retires the Main model picks the new one if others remain (code).
- These rows are the working copy. Versions are frozen documents (area 7).

`threat_model_state` holds `next_threat_number`, `document_version` and `document_digest`, one row per model.

### `blueprint` and what is drawn in it

A blueprint is one structural view of the system. Every threat model has at least one, created with it. The diagram editor stays as it is, so these tables follow today's.

| Table | Columns | Notes |
| --- | --- | --- |
| `blueprint` | `threat_model_id`, `name`, `description`, `model_types`, `scope_description` | |
| `out_of_scope_item` | `blueprint_id`, `name`, `reason` | |
| `dfd` | `blueprint_id`, `name`, `diagram_type`, `is_primary`, `dfd_template_id`, `canvas_data`, `updated_by_id` | One primary per blueprint (DB). Saving the primary updates the four tables below. The others are only pictures. |
| `component` | `blueprint_id`, `zone_id`, `parent_component_id`, `library_component_id`, `portfolio_item_id`, `name`, `description`, `category`, `kind`, `component_type`, `provider`, `actor_type`, `data_store_type`, `data_sensitivity_level` | Changing the type changes `library_component_id` and keeps the row and its threats. `portfolio_item_id` is optional: this component stands for another system in the portfolio. |
| `flow` | `blueprint_id`, `source_component_id`, `destination_component_id`, `name`, `description`, `flow_type`, `protocol`, `port`, `encrypted`, `authentication`, `authorization`, `crosses_boundary`, `has_sensitive_data`, `data_classification` | `encrypted` can be empty: not recorded is not the same as no |
| `zone` | `blueprint_id`, `parent_id`, `name`, `description`, `zone_type`, `trust_level` | 0 to 100, or empty |
| `boundary` | `blueprint_id`, `zone_a_id`, `zone_b_id`, `name`, `description`, `boundary_type`, and its crossing rules (authentication, authorization, logging and so on) | |
| `data_asset` | `blueprint_id`, `name`, `description`, `classification`, `confidentiality`, `integrity`, `availability`, `compliance_tags`, `data_sensitivity` | |
| `component_data_asset` | `component_id`, `data_asset_id`, `data_state`, `volume`, `encrypted` | |
| `flow_data_asset` | `flow_id`, `data_asset_id`, `protection_method`, `encryption_type`, `format`, `sensitivity_override` | |

All but the link tables and `dfd` have a `ref_id`, unique in the threat model.

**Target columns.** Threats, controls, use cases and abuse cases point to parts of a diagram. Tables marked **target** have `component_id`, `flow_id`, `zone_id` and `boundary_id`, and exactly one is set (DB).

### `threat`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `threat_model_id` | → `threat_model` | no | |
| `number` | integer | no | shown as T7; unique in the threat model |
| `library_threat_id` | → `library_threat` | yes | the same one may appear twice |
| `name`, `description` | text | name: no | |
| `triage` | text | no | `open` · `mitigate` · `accept` · `delegate` · `eliminate` |
| `triage_reason` | text | yes | if missing on accept, delegate or eliminate, it blocks a version, not the save |
| `likelihood`, `impact` | smallint | yes | 1 to 5; a file's `very-high` is read as 4, and kept in `format_metadata` until someone edits it |
| `severity` | text | yes | `critical` · `high` · `medium` · `low` · `negligible`; starts with the library's level, and a person can change it |
| `targets_whole_system` | boolean | no | then it has no `threat_target` rows |
| `persona_id`, `actor_text` | → `persona`, text | yes | the attacker: a persona or a few words, never both (DB) |
| `intent`, `access_level`, `impact_description` | text | yes | "More details" |
| `flagged_at` | time | yes | set when its component changes type and it no longer matches; cleared when a person decides |
| `ref_id` | text | no | unique in the threat model |

- The severity shown is likelihood × impact when both are set, otherwise the `severity` column, otherwise "Not rated". Setting likelihood and impact leaves the column as it is.
- A threat goes with its last target (code).
- The export splits a threat into three CycloneDX objects. The `refId`s of the other two are derived from this row's values, so they need no columns and stay the same between exports.

### `threat_control`

What stops a threat: `threat_id`, `control_id`, unique together. The control must be available to the model's item when the link is made (code). If the item later moves, the link stays and is flagged on read, but the control no longer counts.

`threat_control_target` (`threat_control_id`, **target**) says where the control applies. `threat_control_provider` (`threat_control_id`, `component_id`) says which components implement it. Both sit on the link because a control is shared, while components belong to one threat model.

### `vulnerability`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `threat_model_id` | → `threat_model` | no | |
| `public_id` | text | yes | "CVE-2026-1234"; unique in the threat model when set; empty only from an import |
| `description`, `url` | text | yes | |
| `severity` | text | yes | as reported |
| `ref_id` | text | no | unique in the threat model |

`threat_vulnerability` links it to one or more threats. It goes with its last threat (code).

### Other parts of a threat model

The PRD keeps these as they are, so they follow today's tables.

| Table | Columns | Notes |
| --- | --- | --- |
| `threat_target` | `threat_id`, **target** | Where the threat applies |
| `threat_taxonomy_entry` | `threat_id`, `taxonomy_entry_id` | Categories and CWEs, copied from the library threat, then editable |
| `threat_data_asset` | `threat_id`, `data_asset_id` | Data at stake |
| `threat_business_objective` | `threat_id`, `business_objective_id` | |
| `threat_source`, `threat_source_link` | `slug`, `name`, `description`; `threat_source_id`, `threat_id` | A fixed list, such as NIST SP 800-30's |
| `persona` | `threat_model_id`, `symbolic_name`, `name`, `description`, `is_person`, `malicious_intent`, `skill_level`, `motivation`, `resources`, `objectives` | |
| `use_case` | `threat_model_id`, `name`, `description`, `flow_data` | |
| `use_case_target`, `use_case_business_objective` | `use_case_id` and a **target** (component or flow) or an objective | |
| `abuse_case` | `threat_model_id`, `persona_id`, `name`, `description`, `flow_data` | |
| `abuse_case_target`, `abuse_case_threat`, `abuse_case_use_case` | `abuse_case_id` and a **target** (component or flow), a threat or a use case | |
| `assumption` | `blueprint_id`, `description`, `topic`, `validity`, `impact`, `validation_method`, `validation_date`, **owner** | "Not validated in 220 days" |
| `assumption_component` | `assumption_id`, `component_id` | |
| `reference_image` | `threat_model_id`, `image`, `filename`, `description`, `uploaded_by_id` | The file is deleted with the row, and served only after an access check |
| `dismissed_suggestion` | `threat_model_id`, exactly one of `component_id`, `flow_id`, `threat_id`, `pack_slug`, `entry_slug`, `dismissed_by_id` | "Not relevant": a library threat for a component or flow, or a countermeasure for a threat. Slugs, not a link, so it holds in every version. Deleting the row brings the suggestion back. |
| `threat_model_relation` | `source_threat_model_id`, `target_threat_model_id`, `kind` (`depends_on` · `related_to` · `superseded_by`) | |

## 6. Evidence and plans

```mermaid
erDiagram
    portfolio_item ||--o{ verification_plan : has
    verification_plan |o--o{ evidence_record : groups
    portfolio_item ||--o{ evidence_record : "is about"
    evidence_record ||--o{ evidence_target : covers
    control |o--o{ evidence_target : "tested by"
    requirement |o--o{ evidence_target : "tested by"
```

### `verification_plan`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | covers the items below too |
| `name`, `description` | text | name: no | |
| `type` | text | no | `pentest` · `security_assessment` · `control_check` · `compliance_assessment` · `threat_model_driven` · `other` |
| `owner_id` | → `user` | no | always a user, because owning a plan gives rights |
| `start_date`, `due_date` | date | yes | |
| `closed_at`, `closed_by_id` | time, → `user` | while open | |

- Closes only when every test is reviewed or removed, and is never deleted once it has a reviewed test (code).

### `evidence_record`

One piece of evidence, or one test in a plan. They are the same thing: someone says what they saw, and someone else reviews it.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | the plan's item or one below it |
| `plan_id` | → `verification_plan` | yes | |
| `name` | text | yes | |
| `text` | text | yes | |
| `links` | jsonb | no | |
| `state` | text | no | `open` · `awaiting_review` · `reviewed` |
| `added_by_id`, `added_at` | → `user`, time | while `open` | `added_at` is the date on the Verified badge. Set when the content is first submitted; later edits do not move it. |
| `reviewer_id`, `reviewed_at` | → `user`, time | until reviewed | |
| `approval_method`, `override_reason` | text | until reviewed | as in the approval columns |

- `open` is only for a plan test with no result yet. In the other two states there must be text or a link (DB).
- Locked once reviewed (code).

### `evidence_target`

What the record covers, and the reviewer's result for each.

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `evidence_record_id` | → `evidence_record` | no | |
| `control_id`, `requirement_id` | → | yes | exactly one is set (DB) |
| `outcome` | text | until reviewed | `pass` · `fail` |
| `comment` | text | yes | "Rotation disabled on 1 key" |

- No targets means an exploratory test.
- A control must be owned by the record's item. A requirement must apply to that item (code).
- A requirement's result counts only on the record's item.
- A pass clears a failure only if its evidence was added after the failure was recorded. Otherwise, accepting older proof would hide a failure nobody fixed.

## 7. Versions and the change log

```mermaid
erDiagram
    threat_model ||--o{ threat_model_version : "is frozen as"
    threat_model ||--o{ threat_model_change : logs
    threat_model_change |o--o{ threat_model_version : "last included in"
    threat_model_version ||--o{ version_review : has
```

### `threat_model_version`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `threat_model_id` | → `threat_model` | no | |
| `number` | integer | until signed | shown as v4; unique in the threat model |
| `state` | text | no | `attested` · `in_review` · `approved` · `changes_requested` · `replaced` |
| `document` | jsonb | no | the frozen CycloneDX document |
| `content_digest` | text | no | compared with the working copy for "changed since"; leaves out control implementation status, so progress on a control does not mark models as changed |
| `last_change_id` | → `threat_model_change` | yes | the last change it includes, so "17 changes" is an exact count |
| `note` | text | yes | |
| `submitted_by_id`, `submitted_at` | → `user`, time | yes | only with "Security approves" |
| `signed_by_id`, `signed_at` | → `user`, time | until signed | who attested or approved |
| `sign_method` | text | until signed | `attested` · `second_person` · `self` · `admin_override` |
| `override_reason` | text | yes | |

- `number` is set exactly when the state is `attested` or `approved` (DB).
- At most one version in review per model (DB). Submitting again marks the earlier one `replaced`.
- A signed version never changes and is never deleted: a trigger refuses both once the state is `attested` or `approved` (DB).

### `version_review`

`threat_model_version_id`, `reviewer_id`, `kind` (`no_concerns` · `changes_suggested` · `changes_requested` · `comment`), `comment` (required for `changes_suggested`, DB). "Mark reviewed" gives one of the first two; `changes_requested` belongs to "Security approves". A version can have several, and none of them changes it.

### `threat_model_change`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `threat_model_id` | → `threat_model` | no | |
| `actor_id` | → `user` | no | |
| `client` | text | no | `web`, or the app's name |
| `kind` | text | no | `change` · `note` |
| `summary` | text | no | "added T14", or the note itself |
| `object_type`, `object_label` | text | yes | `threat`, "T14" |

Rows are only ever added. Saving a change and signing a version both lock the model's `threat_model_state` row, so no change is missed. A change to a shared control or requirement that alters the export is logged in every threat model that uses it, so "changed since" always has a change to show. A note covers the changes since the previous note or version, which is worked out from the order.

## 8. Risks and assessments

```mermaid
erDiagram
    portfolio_item ||--o{ risk : has
    risk ||--o{ risk_threat : "informed by"
    threat ||--o{ risk_threat : informs
    risk ||--o{ risk_business_objective : threatens
    business_objective ||--o{ risk_business_objective : "threatened by"
    risk ||--o{ risk_response : "answered by"
    risk_response ||--o{ risk_response_control : uses
    control ||--o{ risk_response_control : "used in"
    portfolio_item ||--o{ risk_assessment : has
    risk_assessment ||--o{ risk_assessment_risk : reviews
    risk ||--o{ risk_assessment_risk : "reviewed in"
    risk_assessment ||--o{ risk_assessment_assessor : "done by"
    risk_assessment ||--o{ risk_assessment_trigger : "triggered by"
```

### `risk`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | |
| `name`, `statement` | text | no | |
| `domains` | text[] | no | `security`, `regulatory`, `operational`… |
| `status` | text | no | `identified` · `assessed` · `treated` · `monitored` · `retired` |
| `method` | text | no | `matrix` (default) · `owasp` · `manual` |
| `method_rationale` | text | yes | required for `manual` (DB) |
| `inherent_likelihood`, `inherent_impact` | smallint | yes | 1 to 5; for `matrix` |
| `inherent_owasp_vector` | text | yes | for `owasp` |
| `manual_inherent_level`, `manual_residual_level` | text | yes | for `manual` |
| `target_level` | text | yes | |
| **owner** | | | |
| `ref_id` | text | no | unique |

Residual is computed for `matrix` and `owasp`. It is stored only for `manual`, where a person enters it.

A risk can be deleted only if no submitted assessment includes it. Otherwise it is retired (code).

### Links and responses

| Table | Columns | Notes |
| --- | --- | --- |
| `risk_threat` | `risk_id`, `threat_id` | Threats from the item's models or those below it |
| `risk_business_objective` | `risk_id`, `business_objective_id` | |
| `risk_response` | `risk_id`, `strategy` (`reduce` · `accept` · `share` · `avoid`), `description`, `status`, `target_date`, `effectiveness`, `cost`, `priority`, **owner**, `ref_id` | `effectiveness` is only a note about the response. Residual risk never reads it; it reads `control.effectiveness`. |
| `risk_response_control` | `risk_response_id`, `control_id` | |

### `risk_assessment`

| Column | Type | Empty? | Notes |
| --- | --- | --- | --- |
| `portfolio_item_id` | → `portfolio_item` | no | |
| `name` | text | no | |
| `types` | text[] | no | at least one (DB) |
| `cadence` | text | no | `initial` · `periodic` · `continuous` · `triggered` · `ad_hoc` |
| `status` | text | no | `draft` · `in_progress` · `completed` · `approved` · `superseded` |
| `performed_at` | date | no | |
| `scope`, `summary` | text | yes | |
| `conclusion` | text | yes | `acceptable` · `unacceptable` · `inconclusive`; required to submit |
| `assumptions`, `recommendations` | text[] | no | plain lists |
| `next_review` | date | yes | |
| `overall_level` | text | until submitted | the highest residual, frozen with the document |
| `document` | jsonb | until submitted | the frozen CycloneDX document |
| **approval** | | | `submitted_by_id` is empty until it is submitted |
| `ref_id` | text | no | unique |

- At most one approved assessment per item (DB). Approving one supersedes the earlier one.
- Once `approved` or `superseded`, it cannot be deleted, and nothing in it or its `risk_assessment_risk` rows can change except `approved` to `superseded`: a trigger refuses the rest (DB).
- If the approver requests changes, it goes back to `in_progress`, and the document and `overall_level` are cleared.

| Table | Columns | Notes |
| --- | --- | --- |
| `risk_assessment_risk` | `risk_assessment_id`, `risk_id`, `left_out_reason`, `content_digest`, `residual_level` | Every open risk gets a row. The last two are frozen on submit, and give "1 risk changed since" and "Low, was Critical". |
| `risk_assessment_assessor` | `risk_assessment_id`, `user_id` | |
| `risk_assessment_trigger` | `risk_assessment_id`, and exactly one of `control_id`, `threat_id`, `threat_model_version_id` | "Triggered by C9 failing". A version is exported as `precogly:triggered-by-version`, because `triggeredBy` accepts no BOM-Link. |

## Computed values

How the main answers are worked out, in plain words. "Ancestors" and "descendants" include the item itself.

| Question | Answer |
| --- | --- |
| Which items can this person reach? | Take their OUs and every OU below. Find the items those OUs own or were given. Add all descendants. |
| What is their level on this item, for one area? | Take the item's ancestors and the OUs with access to any of them. Take the person's memberships in those OUs or any OU above. The highest level wins. |
| Which controls are available to an item? | Controls owned by its ancestors, minus those with a live, approved opt-out on any of its ancestors. |
| Which requirements apply to an item? | Requirements from frameworks set on its ancestors, plus the item's own open requirements and its ancestors' open `written` and `test` ones. Opted-out ones show as Not applicable. |
| Is a control Verified? | Rejected or decommissioned: Not applicable. A fail with no pass added after it was recorded: Failing. Not Implemented: Not checked. No pass, or none added after `left_implemented_at`: Not checked. Otherwise Verified. |
| What is a requirement's status on an item? | Opted out or closed: Not applicable. A failed test of it on this item, with no pass added after it was recorded: Failing. No available control linked on an ancestor, leaving out recommended, rejected and decommissioned ones: No control. Otherwise the worst of those controls. For a framework requirement, links, opt-outs and tests on the same requirement in another version count too. |
| Which threats are suggested for a component? | Take the packs set on the item's ancestors. Find the component's entry in them by slug, and the threats linked to it. Leave out those already on the component in this model, and those dismissed for it. A flow's come from the components at its ends and its flow type. Countermeasures for a threat work the same way, also leaving out ones the item rejected or opted out of. |
| What is a threat's status? | Set aside: none. Leave out controls that are recommended, rejected, decommissioned, opted out of or no longer available to the item. No linked control past Proposed, or any Failing: Exposed. All that count are Verified: Mitigated. Otherwise Being addressed. |
| How many threats are set aside? | Those triaged accept, delegate or eliminate, with the number that are Critical or High. Shown next to "Threats mitigated", never inside it. |
| What is a risk's residual level? | Take the controls on its linked threats that are untriaged or triaged Mitigate, plus those in its Reduce responses. Leave out controls that are recommended, rejected, decommissioned, opted out of or no longer available to the item, as for a threat's status. The weakest one lowers the likelihood by its share (PRD 9.6): 0% if it is Failing or not `implemented`, otherwise its `effectiveness` if set, otherwise 100% if Verified and 70% if not. Impact stays. A linked threat with no control that counts makes it 0%. No controls left: same as inherent. |
| What does a parent add up to? | Its descendants' own rows, each counted once at the item that owns it. For requirements, a parent with no threat models or controls of its own is left out, but an item with no children always counts. |

Trees use `parent_id` and recursive queries. An organization has hundreds of units and items, not millions, so no extra tree structure is stored. Step 4 tests this on Postgres.

**Indexes beyond the unique ones:** every foreign key, plus `evidence_record (state)` where it is `awaiting_review`, for "Waiting for my review".

## Where today's tables go

The names in this document are plain ones. In the code, a table that already exists keeps its class name (in brackets), unless the PRD renames it.

| Today | Here |
| --- | --- |
| `Organization`, `OrganizationMember` | Kept, with new columns. `domain`, `plan`, `business_unit_label` and `is_primary` go. |
| `BusinessUnit`, `Team`, `TeamMembership`, `TeamInvitation` | `org_unit`, `membership`, `invitation` |
| `Orgsystem` | `portfolio_item` |
| `ComponentLibrary`, `ThreatLibrary`, `CountermeasureLibrary`, `DFDTemplatesLibrary` | `library_component`, `library_threat`, `library_countermeasure`, `dfd_template`. `aliases` and the two customization columns go: nothing reads them. |
| `LibraryPack`, `LibraryPackDependency`, `ExternalTaxonomy`, `TaxonomyEntry`, and the library link tables | Kept, without `sufficiency`. Each version of a pack is its own row, with a new `source`, and a pack depends on another pack, not on one version of it. |
| `PendingFrameworkOverlay`, `PendingRequirementOverlay`, `PendingTaxonomyOverlay` | One table, `pending_mapping` |
| `StandardFramework`, `StandardRequirement` | `framework`, `requirement`. `parent` goes: the importer never sets it. |
| `ThreatModelFramework` | `item_framework` |
| `ThreatModelLibraryPack` | `item_pack`: packs are set on items, not on threat models |
| `Blueprint`, `DFD`, `OrgsystemComponent`, `Flow`, `Zone`, `Boundary`, `DataAsset` and their links | Kept |
| `ThreatModel`, `ThreatModelState` | Kept. The model loses `criticality`, `risk_scoring_method`, `owning_team`, `workspace_data` and the validity dates. |
| `ThreatModelReview` | `threat_model_version`, `version_review` |
| `InstanceThreat`, `InstanceThreatTarget` | `threat`, `threat_target`. Its stored status goes, and links replace the taxonomy copy. |
| `Rating` | Columns on `threat` and `risk`. A shared table needs its own delete rules, and its rows are replaced on every change. |
| `InstanceCountermeasure` | `control`, with the fields the PRD removes gone. `source` goes too, because CycloneDX has no field for it. |
| `CountermeasureThreatLink`, `InstanceCountermeasureTarget`, `InstanceCountermeasureProvider` | `threat_control`, `threat_control_target`, `threat_control_provider` |
| `InstanceCountermeasureStandard` | `control_requirement` |
| `VerificationTest`, `InstanceCountermeasureTest` | `evidence_record`, `evidence_target` |
| `CountermeasureComment` | `activity_entry` |
| `Risk`, `RiskThreat`, `RiskResponse`, `RiskResponseCountermeasure`, `RiskBusinessObjective` | Kept, on the item. `assigned_to` goes: a risk has one owner. |
| `BusinessObjective` | Kept, on the item |
| `UseCase`, `AbuseCase`, `ThreatPersona`, `ThreatSource`, `Assumption`, `OutOfScopeItem`, `ThreatModelReferenceImage`, `ThreatModelRelationship` and their links | Kept |
| `AIProviderConfig`, `AIUsageRecord`, and the sign-in and OAuth tables | Kept as they are |
| `MagicLink`, `SharedWithMe`, `PentestFinding`, `IntegrationSource` | Removed, as the PRD says |
