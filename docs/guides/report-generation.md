# Report Generation

Precogly makes two kinds of report: one for a **threat model** and one for a **portfolio item**.

## Threat model report

1. Open a threat model and go to **Reports**.
2. Pick a **Version**: the working copy or a signed version. The latest signed version is chosen first.
3. Pick a **Report type**.

| Type | Contains |
| --- | --- |
| **Executive** | Summary, business objectives, scope, exposed threats, assumptions |
| **Technical** | Scope, diagrams, architecture, threats, set-aside threats, controls, requirements, use and abuse cases, assumptions |
| **Full** | Summary and business objectives, then everything in Technical |
| **Pentest scope** | Scope, entry points, exposed components and flows, boundaries, open threats, assumptions |

## Item report

Open a portfolio item and click **Report**. It covers the item: its details, a summary of figures, what needs attention, threat models and versions, risks and approved risk assessments, controls and their evidence, verification plans, and compliance.

You only see the parts your levels allow.

## Export

Both reports have:

- **Export CSV**
- **Export Word**

The Risk Register has its own **Export CSV**. See [Importing and Exporting](importing-exporting.md) for CycloneDX files.

## Which to send

| Reader | Report |
| --- | --- |
| Leadership | Executive |
| Engineers | Technical |
| Auditors | Item report |
| Testers | Pentest scope |
