# Coding Standards

Quick reference for naming conventions across the codebase.

## Naming Conventions by Layer

| Context | Convention | Example |
|---------|------------|---------|
| **Python variables/functions** | `snake_case` | `threat_model`, `get_user_by_id()` |
| **Python classes** | `PascalCase` | `ThreatLibrary`, `ComponentInstance` |
| **Django model fields** | `snake_case` | `created_at`, `source_pack` |
| **Django TextChoices values** | `kebab-case` | `'in-progress'`, `'pending-review'` |
| **TypeScript variables/functions** | `camelCase` | `threatModel`, `getUserById()` |
| **TypeScript types/interfaces** | `PascalCase` | `ThreatModel`, `DashboardStats` |
| **TypeScript interface fields** | `camelCase` | `createdAt`, `sourcePack` |
| **React components** | `PascalCase` | `NodeEditPanel`, `ThreatAnalysisView` |
| **API URL paths** | `kebab-case` | `/api/threat-models/`, `/api/data-flows/` |
| **API query parameters** | `snake_case` | `?pack_type=technology&source_pack=1` |

## Files and Directories

| Type | Convention | Example |
|------|------------|---------|
| Python modules | `snake_case` | `threat_models.py`, `seed_registries.py` |
| React components | `PascalCase` | `NodeEditPanel.tsx`, `ThreatAnalysisView.tsx` |
| Directories | `kebab-case` | `dfd-editor/`, `threat-analysis/` |
| Type definition files | `camelCase` or `kebab-case` | `diagram.ts`, `threat-analysis.ts` |

## API Transformation (Automatic)

This project uses `djangorestframework-camel-case` for automatic case conversion at the API boundary:

```
┌─────────────────┐     Middleware      ┌─────────────────┐
│  Django/Python  │ ←────────────────→  │  React/TypeScript│
│   snake_case    │   auto-converts     │    camelCase     │
└─────────────────┘                     └─────────────────┘
```

**What this means:**
- Python code uses `snake_case` for all variables, fields, and dict keys
- TypeScript code uses `camelCase` for all properties
- The middleware handles conversion automatically - **never manually convert**

### Example: API Request/Response

```python
# Backend serializer (Python - snake_case)
class ThreatModelSerializer(serializers.ModelSerializer):
    created_at = serializers.DateTimeField()
    source_pack = serializers.PrimaryKeyRelatedField()
    workspace_data = serializers.JSONField()
```

```typescript
// Frontend type (TypeScript - camelCase)
interface ThreatModel {
  id: string
  name: string
  createdAt: string       // auto-converted from created_at
  sourcePack: number      // auto-converted from source_pack
  workspaceData: object   // auto-converted from workspace_data
}
```

### What Gets Converted (and What Doesn't)

| Data Type | Converted? | Example |
|-----------|------------|---------|
| JSON response body keys | Yes | `created_at` → `createdAt` |
| JSON request body keys | Yes | `sourcePack` → `source_pack` |
| URL paths | No | `/threat-models/` stays as-is |
| Query parameters | No | `?pack_type=x` stays as-is |
| Enum/choice values | No | `'in-progress'` stored as-is |

## Database Enum Values (TextChoices)

Store enum values in `kebab-case`, the spelling CycloneDX uses. This applies to new and changed fields; some older fields still hold `camelCase` or `snake_case` values.

```python
# Backend model (Python)
class ThreatModel(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        IN_PROGRESS = "in-progress", "In Progress"  # kebab-case value
        PENDING_REVIEW = "pending-review", "Pending Review"
        APPROVED = "approved", "Approved"
```

```typescript
// Frontend type (TypeScript) - values match exactly
type ThreatModelStatus = 'draft' | 'in-progress' | 'pending-review' | 'approved'
```

**Why?** Enum values are data, not keys. The middleware only converts keys, so enum values pass through unchanged. The same value is used in the database, the API and React, and most values need no translation on CycloneDX import and export.

## Shared Types (Single Source of Truth)

Domain types shared between features should be defined in `frontend/src/types/domain.ts`:

```typescript
// frontend/src/types/domain.ts
export type STRIDECategory =
  | 'spoofing'
  | 'tampering'
  | 'repudiation'
  | 'information-disclosure'
  | 'denial-of-service'
  | 'elevation-of-privilege'

export type ThreatModelStatus = 'draft' | 'in-progress' | 'pending-review' | 'approved'
export type TrustLevel = 'internet' | 'trustedPartner' | 'privateSecured' | 'internal'
```

Import from `domain.ts` rather than redefining:

```typescript
// Good
import type { STRIDECategory } from '@/types/domain'

// Bad - creates duplicate that can drift
type STRIDECategory = 'spoofing' | 'tampering' | ...
```

## Internationalization (i18n)

Precogly is English only today, but new code must be ready for other languages.

### UI text goes through `t()`

```tsx
// Good
const { t } = useTranslation('oauth')
<Button>{t('authorizedApps.revoke')}</Button>

// Bad
<Button>Revoke access</Button>
```

- English text lives in `frontend/src/features/<feature>/locales/en.json`. A new file is registered in `frontend/src/i18n/index.ts`.
- Words used across features (Save, Cancel, Delete) live in `frontend/src/i18n/locales/en/common.json`. To use both: `useTranslation(['oauth', 'common'])` and `t('common:cancel')`.
- The sign-in pages use `auth`: `frontend/src/i18n/locales/en/auth.json`.
- Keys are `camelCase` and describe the meaning, not the wording: `deleteConfirmTitle`, not `areYouSure`. A mistyped key is a type error.
- Hardcoded text in a component is an ESLint error, and GitHub checks it.
- Names that are part of a saved file stay in code, in English: the guest editor compares with them when it opens the file.
- A complete example: `frontend/src/features/oauth/pages/AuthorizedApplicationsSettings.tsx`.

### Text outside a component is read when it's needed

A constant is filled once, before the language is known. Use a getter for a list of labels, or a function.

```ts
// Good
export const SEVERITY_LABELS: Record<Severity, string> = {
  get high() {
    return i18n.t('common:severityLabels.high')
  },
}

// Bad
export const SEVERITY_LABELS = { high: i18n.t('common:severityLabels.high') }
```

The same goes for copying one list into another with `...` or `.map()` at the top of a file: it reads the labels too early.

### Links and bold text inside a sentence use `Trans`

```tsx
// en.json: "loadingFrom": "Loading library packs from <source>{{name}}</source>"
<Trans t={t} i18nKey="loadingFrom" values={{ name }} components={{ source: <a href={url} /> }} />
```

### Never build sentences by joining strings

Word order changes between languages. Use placeholders and plurals.

```tsx
// Good
t('deletedCount', { count })   // en.json: "deletedCount_one": "Deleted {{count}} item", "deletedCount_other": "Deleted {{count}} items"

// Bad
'Deleted ' + count + ' items'
```

### Dates and numbers go through `@/lib/format`

```tsx
// Good
import { formatDate } from '@/lib/format'
formatDate(threatModel.createdAt)   // "Nov 15, 2026"

// Bad
new Date(threatModel.createdAt).toLocaleDateString('en-US')
```

### Logic uses codes, never display text

```tsx
// Good
if (risk.severity === 'high')

// Bad
if (severityLabel === 'High')
```

### The API sends codes, the frontend shows words

Status, severity and other enum fields go over the API as their code (`'in-progress'`). The frontend turns the code into words with `t()`. Don't add `*_label` or `*_display` fields to serializers for UI text.

### Backend messages are wrapped in `gettext`

Any text a user can see (validation errors, email text, template text) is wrapped in new code, even though it's only English today:

```python
from django.utils.translation import gettext as _

raise serializers.ValidationError(_("A threat model with this name already exists."))
```

Use `gettext_lazy` for text defined at import time, such as model `verbose_name` and `TextChoices` labels.

New custom errors also include a stable `code`, so the frontend can show its own text without matching English:

```python
raise serializers.ValidationError(
    _("A threat model with this name already exists."),
    code="duplicate-name",
)
```

### Library pack items are found by `slug`

Pack items (components, threats, countermeasures, requirements) are looked up by `slug`, never by `name`. Names will be translated later; slugs never change.

### Leave room for longer text

Translated text is often 30% longer than English. Don't give buttons, tabs, badges or table headers a fixed width that only fits the English word. Let them grow or truncate with a tooltip.

## Quick Rules

1. **Python code**: Always `snake_case` for variables, functions, and dict keys
2. **TypeScript code**: Always `camelCase` for variables, functions, and interface fields
3. **Database enums**: Store `kebab-case` values (e.g., `'in-progress'` not `'in_progress'` or `'inProgress'`)
4. **API URLs**: Always `kebab-case` for paths
5. **Query params**: Keep `snake_case` (backend convention, not auto-converted)
6. **Never manually convert**: The middleware handles all JSON key conversion
7. **Shared types**: Define once in `domain.ts`, import everywhere
8. **UI text**: Use `t()` from `react-i18next`, never hardcoded English in JSX
9. **Dates and numbers**: Use `@/lib/format`, never `toLocaleDateString` or `Intl.*` directly
10. **Backend user-facing text**: Wrap in `gettext` / `gettext_lazy`
11. **Logic**: Compare codes and slugs, never display text
12. **Ids from a query string or body**: Read them with `id_from` from `apps.core.params`, so a wrong value is a 400 and not a server error

## Common Mistakes to Avoid

```typescript
// WRONG: Using snake_case in TypeScript
interface ThreatModel {
  created_at: string      // Should be: createdAt
  source_pack: number     // Should be: sourcePack
}

// WRONG: Manually converting in API calls
const response = await api.get('/threat-models/')
const data = convertKeysToCamelCase(response)  // Unnecessary! Middleware does this

// WRONG: Snake_case enum values in frontend
type Status = 'in_progress' | 'pending_review'  // Should be: 'in-progress' | 'pending-review'

// WRONG: camelCase in Python dict keys
validated_data["workspaceData"] = {}  # Should be: validated_data["workspace_data"] = {}

// WRONG: Hardcoded UI text
<Button>Cancel</Button>                                 // Should be: <Button>{t('common:cancel')}</Button>

// WRONG: Building a sentence by joining strings
`Deleted ${count} items`                                // Should be: t('deletedCount', { count })

// WRONG: Formatting a date by hand
new Date(createdAt).toLocaleDateString('en-US')         // Should be: formatDate(createdAt)

// WRONG: Checking display text in logic
if (statusLabel === 'In Progress')                      // Should be: if (status === 'in-progress')
```

```python
# WRONG: Bare English in a user-facing backend message
raise ValidationError("Name is required")

# RIGHT
raise ValidationError(_("Name is required"), code="name-required")
```
