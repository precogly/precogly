# API Overview

Precogly has a REST API built with Django REST Framework. The OpenAPI schema is the full reference for fields, filters and responses.

| URL | What |
| --- | --- |
| `/api/docs/` | Swagger UI |
| `/api/redoc/` | ReDoc |
| `/api/schema/` | OpenAPI 3.0 schema (YAML) |

All paths start with `/api/`, for example `https://precogly.example.com/api/`.

## Format

JSON with camelCase keys. A few auth keys are passed through as they are: `password1`, `password2`, `new_password1`, `new_password2`, `email`.

## Authentication

JWT bearer tokens. Log in with `POST /api/auth/login/` and `{"email": "...", "password": "..."}`. Send the access token as `Authorization: Bearer <token>`.

The access token lasts 60 minutes and the refresh token 7 days. Refresh tokens rotate on each use: `POST /api/auth/token/refresh/` with `{"refresh": "..."}`.

MCP clients use OAuth instead. See [MCP Server](../guides/mcp.md).

## Permissions

Every call runs as you and is checked against your levels. See [Roles and Permissions](../concepts/roles-and-permissions.md). Something you cannot read answers `404`, the same as something that does not exist. Admin-only calls change people, trees, settings and AI providers, upload or remove packs, and add entries by hand. OU admins can also change the people of their OUs, share their items, import catalog packs and set packs on those items.

Only `setup/`, `sign-in-options/`, `invite/{token}/`, `health/` and the sign-in calls work without a token.

Attesting a version and submitting a risk assessment work only in the browser. MCP clients cannot make Admin-only calls either, whoever they act for.

## Lists

Most lists are paged, 20 per page, with `count`, `next`, `previous` and `results`. Use `?page=2`. Some lists return everything. Many take `?search=`, `?ordering=` and field filters. The schema lists them.

## Endpoints

`{id}` is a record's id. "CRUD" means `GET` and `POST` on the list, and `GET`, `PUT`/`PATCH` and `DELETE` on `{id}/`.

### Sign in and accounts

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `auth/login/`, `auth/logout/` | Log in and out |
| POST | `auth/registration/` | Make an account. Needs the `invitation` token of an invitation link |
| POST | `auth/registration/verify-email/`, `auth/registration/resend-email/` | Email verification (not required by Precogly) |
| GET, PUT, PATCH | `auth/user/` | Your profile, with your `language`. Only `en` for now |
| POST | `auth/password/change/`, `auth/password/reset/`, `auth/password/reset/confirm/` | Passwords |
| POST | `auth/token/refresh/`, `auth/token/verify/` | Tokens |
| GET, POST | `setup/` | Create the organization and first Admin. Closed (`410`) once it exists |
| GET, POST | `invite/{token}/` | Read and accept an invitation |
| GET | `sign-in-options/` | What the sign-in page offers |
| GET | `oauth/authorization-request/` | A pending consent request |
| POST | `oauth/decision/` | Allow or refuse it |
| GET | `oauth/authorized-apps/` | Your connected apps |
| DELETE | `oauth/authorized-apps/{application_id}/` | Revoke one |
| GET | `health/` | Health check |

### Organization and people

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `organizations/`, `organizations/{id}/` | The organization |
| PUT, PATCH | `organizations/{id}/` | Change its settings |
| CRUD | `org-units/` | OU tree |
| GET, PUT | `org-unit-types/` | OU types |
| GET, POST | `org-unit-access/` | OUs given access to items |
| DELETE | `org-unit-access/{id}/` | Remove access |
| GET, POST | `person-access/` | People given access to one item. POST shares by email |
| PATCH, DELETE | `person-access/{id}/` | Change levels or remove |
| GET, PATCH | `people/`, `people/{id}/` | Accounts (GET list, GET and PATCH one) |
| POST | `people/{id}/reset-link/`, `people/{id}/send-reset/` | Password reset |
| GET, POST | `memberships/` | Who is in which OU. POST adds or invites by email |
| PUT, PATCH, DELETE | `memberships/{id}/` | Change levels or remove |
| GET | `invitations/` | Open invitations |
| PUT, PATCH, DELETE | `invitations/{id}/` | Change or delete |
| POST | `invitations/{id}/renew/` | Renew |
| GET | `access-changes/` | Record of access changes |
| GET | `my-access/` | Your Admin setting and levels |
| GET, PUT | `my-scope/` | Your chosen scope |
| GET, POST | `setup-checklist/` | The setup guide: tick a step, or hide the list |
| GET, PUT, DELETE | `email-settings/` | Mail server |
| POST | `email-settings/test/` | Send a test email |

### Portfolio

| Method | Endpoint | Description |
| --- | --- | --- |
| CRUD | `portfolio-items/` | Products and systems |
| GET, PUT | `portfolio-item-types/` | Item types |
| GET | `portfolio-items/figures/` | Figures for the list |
| GET | `portfolio-items/{id}/overview/` | Item overview |
| GET | `portfolio-items/{id}/people/` | Who can reach it |
| GET | `portfolio-items/{id}/sharing/` | Who has access, for people who may share it |
| GET | `portfolio-items/{id}/report/` | Item report |
| GET | `portfolio-items/{id}/delete-preview/` | What a delete would remove |
| GET | `portfolio-items/export/cyclonedx/` | Whole portfolio (Admin) |
| GET, POST | `business-objectives/` | Business objectives |
| GET, PATCH, DELETE | `business-objectives/{id}/` | One objective |

### External references

| Method | Endpoint | Description |
| --- | --- | --- |
| GET, POST | `external-references/` | Find a record by `source` and `external_id`, or link one to another tool |
| GET, PATCH, DELETE | `external-references/{id}/` | One reference |

### Threat models

| Method | Endpoint | Description |
| --- | --- | --- |
| CRUD | `threat-models/` | Threat models |
| GET | `threat-models/{id}/overview/` | Completion status |
| GET | `threat-models/{id}/threats/` | Threat analysis data |
| GET | `threat-models/{id}/report/` | Report data for the working copy |
| GET | `threat-models/{id}/changes/` | History and notes |
| POST | `threat-models/{id}/notes/` | Add a note |
| GET | `threat-models/{id}/before-signing/` | What is still open |
| POST | `threat-models/{id}/attest/`, `threat-models/{id}/submit/` | Sign or submit (browser only) |
| POST | `threat-models/{id}/make-main/` | Make it the item's Main model |
| POST | `threat-models/{id}/retire/`, `threat-models/{id}/bring-back/` | Retire and undo |
| GET | `threat-models/{id}/delete_preview/` | What a delete would remove |
| POST | `threat-models/{id}/add_referenced_model/`, `threat-models/{id}/remove_referenced_model/` | Related models |
| POST | `threat-models/import/cyclonedx/` | Import a TM-BOM. Send `portfolio_item` and the file |
| GET | `threat-models/{id}/export/cyclonedx/` | Export the working copy |

**Versions**, under `threat-models/{threat_model_pk}/`:

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `versions/`, `versions/{number}/` | List and read |
| GET | `versions/{number}/report/`, `versions/{number}/compare/` | Report and differences |
| GET | `versions/{number}/export/cyclonedx/` | Export |
| POST | `versions/{number}/approve/`, `versions/{number}/request-changes/` | Decide on a submitted copy |
| POST | `versions/{number}/reviews/` | Mark reviewed |

**Parts of a model**, under `threat-models/{threat_model_pk}/`:

| Method | Endpoint | Description |
| --- | --- | --- |
| CRUD | `blueprints/` | Structural views |
| GET | `blueprints/{id}/delete_preview/` | What a delete would remove |
| CRUD | `assumptions/` | Assumptions |
| CRUD | `out-of-scope-items/` | Exclusions |
| CRUD | `use-cases/` | Use cases |
| CRUD | `abuse-cases/` | Abuse cases |
| POST | `abuse-cases/{id}/link-threat/`, `abuse-cases/{id}/unlink-threat/` | Body `{threat_id}` |
| CRUD | `threat-personas/` | Threat actors |
| GET | `reference-images/` | List images |
| POST | `reference-images/upload/` | Upload (multipart) |
| GET, PUT, PATCH, DELETE | `reference-images/{id}/` | One image |
| GET | `reference-images/{id}/file/` | The image file |

The same image calls also exist at `reference-images/`, `reference-images/upload/`, `reference-images/{id}/` and `reference-images/{id}/file/`.

### Diagrams and structure

| Method | Endpoint | Description |
| --- | --- | --- |
| CRUD | `diagrams/` | Diagrams |
| POST | `diagrams/create_for_threat_model/` | New diagram from a template |
| GET | `diagrams/{id}/delete_preview/` | What a delete would remove |
| GET | `diagrams/ai-availability/` | Is AI set up |
| POST | `diagrams/analyze-image/`, `diagrams/generate-dfd/` | Diagram from an image |
| GET | `dfd-templates/`, `dfd-templates/{id}/`, `dfd-templates/{id}/resolved/` | Templates |
| CRUD | `components/`, `zones/`, `boundaries/`, `flows/`, `data-assets/` | Model structure |
| CRUD | `component-data-assets/`, `flow-assets/` | Data on components and flows |
| GET | `component-library/`, `component-library/{id}/` | Library components |

### Threats

| Method | Endpoint | Description |
| --- | --- | --- |
| GET, POST | `threats/` | Threats |
| GET, PATCH, DELETE | `threats/{id}/` | One threat |
| GET | `threats/suggested/` | Suggested library threats |
| POST | `threats/add_from_library/` | Add from the library |
| GET | `threats/ai_availability/` | Is AI set up |
| POST | `threats/suggest/` | AI ranking |
| GET | `threats/{id}/suggested_controls/` | Library controls for a threat |
| POST | `threats/reorder/` | Change order |
| GET, POST | `dismissed-suggestions/` | "Not relevant" |
| DELETE | `dismissed-suggestions/{id}/` | Undo |
| GET, POST | `threat-control-links/` | The controls on threats |
| GET, PATCH, DELETE | `threat-control-links/{id}/` | One control on one threat. DELETE with `?delete_control=true` also deletes the control when nothing else needs it |
| GET | `threat-control-links/{id}/removal/` | Why the control would stay (`stays_because`); empty when it can be deleted |
| GET | `threat-library/`, `countermeasure-library/`, `taxonomies/`, `taxonomy-entries/`, `threat-sources/` (and `{id}/`) | Library reading. `threat-library/`, `countermeasure-library/` and `taxonomy-entries/` take `?threat_model=` to give only what is set on its item or above |

### Controls, requirements and verification

| Method | Endpoint | Description |
| --- | --- | --- |
| GET, POST | `controls/` | Controls |
| GET, PATCH, DELETE | `controls/{id}/` | One control |
| POST | `controls/{id}/change_status/` | Change status |
| GET, POST | `requirements/` | Requirements |
| GET, PATCH, DELETE | `requirements/{id}/` | One requirement |
| POST | `requirements/{id}/link_control/`, `requirements/{id}/unlink_control/` | Controls that satisfy it |
| POST | `requirements/{id}/close/`, `requirements/{id}/reopen/` | Close and reopen |
| GET | `requirements/threats_without/` | Threats with no requirement |
| GET, POST | `evidence/` | Evidence and tests |
| GET, PATCH, DELETE | `evidence/{id}/` | One record |
| POST | `evidence/{id}/review/` | Accept, fail or comment |
| GET, POST | `verification-plans/` | Plans |
| GET, PATCH, DELETE | `verification-plans/{id}/` | One plan |
| POST | `verification-plans/{id}/add_test/`, `verification-plans/{id}/close/` | Tests and closing |
| GET | `change-requests/`, `change-requests/{id}/` | Changes waiting for approval |
| DELETE | `change-requests/{id}/` | Withdraw |
| POST | `change-requests/{id}/decide/` | Approve or reject |
| GET, POST | `opt-outs/` | Opt-outs of inherited controls and requirements |
| GET, DELETE | `opt-outs/{id}/` | One opt-out |
| POST | `opt-outs/{id}/decide/`, `opt-outs/{id}/end/` | Decide and end |
| GET, POST | `activity/` | History and comments |
| GET | `frameworks/`, `framework-requirements/`, `countermeasure-standards/` (and `{id}/`) | Requirement sets ("frameworks" in the API) and mappings |

### Risks

| Method | Endpoint | Description |
| --- | --- | --- |
| GET, POST | `risks/` | Risks |
| GET, PATCH, DELETE | `risks/{id}/` | One risk |
| GET | `risks/linkable/` | Threats and controls that can be linked |
| GET | `risks/owasp-factors/` | OWASP factors |
| GET | `risks/export/`, `risks/export/cyclonedx/` | CSV and CycloneDX |
| GET, POST | `risk-responses/` | Responses |
| GET, PATCH, DELETE | `risk-responses/{id}/` | One response |
| GET, POST | `risk-assessments/` | Assessments |
| GET, PATCH, DELETE | `risk-assessments/{id}/` | One assessment |
| GET | `risk-assessments/{id}/risks/`, `risk-assessments/{id}/changed-since/` | Covered risks and later changes |
| POST | `risk-assessments/{id}/leave-out/` | Leave a risk out, with a reason |
| POST | `risk-assessments/{id}/submit/` | Submit (browser only) |
| POST | `risk-assessments/{id}/approve/`, `risk-assessments/{id}/request-changes/` | Decide |
| GET | `risk-assessments/{id}/export/cyclonedx/` | Export |

### Library packs and AI

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `packs/`, `packs/{id}/`, `packs/{id}/preview/` | Imported packs |
| GET | `packs/available_from_source/`, `packs/preview_from_source/` | Packs in the catalog |
| POST | `packs/import_single/`, `packs/validate/` | Import and check (Admins and OU admins, browser only). `also_import` lists linked packs to bring along |
| POST | `packs/upload/` | Upload a pack file (Admins) |
| DELETE | `packs/{id}/unimport/` | Remove a version. `409` if in use |
| GET, POST | `item-packs/`, `item-frameworks/` | Packs and requirement sets set on items. Admins, and OU admins on their items |
| DELETE | `item-packs/{id}/`, `item-frameworks/{id}/` | Remove |
| GET | `item-packs/{id}/removal-preview/`, `item-frameworks/{id}/removal-preview/` | What would stop applying |
| GET | `item-frameworks/size/` | How many requirements a choice adds |
| CRUD | `by-hand/components/`, `by-hand/threats/`, `by-hand/countermeasures/`, `by-hand/requirements/` | Entries added by hand (Admins) |
| CRUD | `ai-providers/` | AI providers |
| POST | `ai-providers/{id}/test-connection/` | Test one |
| GET | `ai-usage/summary/` | Usage |

## Errors

| Status | Meaning |
| --- | --- |
| `400` | Invalid input |
| `401` | No token, or it expired |
| `403` | Your level does not allow this |
| `404` | Not there, or you cannot see it |
| `405` | Method not allowed |
| `409` | Conflict, for example removing a pack that is in use |

```json
{ "name": ["This field is required."] }
```
