# Collaborative Review and Handoff

How a team writes a threat model, gets it signed, and hands it on.

## Give people access

Access comes from OUs and levels. See [Roles and Permissions](../concepts/roles-and-permissions.md).

| Who | Preset |
| --- | --- |
| Developers who write the model | Engineer |
| Security reviewers | Security |
| Risk and compliance staff | GRC |
| Outside reviewers | Auditor |

Then send them a link with **Copy link**. Only people with access can open it.

## Review in three passes

1. **Architecture.** Are the components, flows, zones and boundaries right? Is sensitive data placed?
2. **Threats.** Do they apply? Is severity fair? Does every set-aside threat have a reason? Are the controls right and owned?
3. **Risks.** On the portfolio item, do the risks and their responses reflect the important threats? See [Creating a Threat Model](creating-threat-model.md).

## Versions

The **working copy** is always editable. A **version** is a fixed copy that someone signed.

Which way you sign is an organization setting:

| Setting | Steps |
| --- | --- |
| **Team attests** | Someone with Write clicks **Attest as v1** |
| **Security approves** | **Submit for review**, then an approver clicks **Approve and freeze** or **Request changes** |

Versions can only be signed in the browser. The API and MCP cannot.

Before signing, Precogly lists what is still open: threats with no severity or not triaged, exposed threats, failing controls, old or unverified assumptions, suggested threats nobody looked at, and more. Only one thing blocks: a set-aside threat without a rationale.

Later you can:

- **Compare** the working copy with a version.
- **Mark reviewed** a signed version: no concerns, or changes suggested.
- **Add a note** about a change.

A threat model with a signed version can only be deleted by an Admin, and its signed versions go with it. Everyone else can **Retire** it instead.

## Reassessment

When the system changes, update the working copy and sign the next version. History on the item's **Threat Models** tab shows versions and notes. **Show change log** lists who did what, and when:

- threats added or deleted, and changes of severity
- decisions on threats, with the reason
- controls added, removed, deleted, or changed in status
- the threat model created, imported, retired or brought back
- notes

Other edits, such as moving a component or rewording a threat, are not listed. The threat model still shows as "changed since" its last version. Compare it with that version to see what changed.

## Hand off to testers

Make a **Pentest scope** report, then run the work as a [verification plan](pentests.md). The report does not replace a signed authorization or rules of engagement.

## Early workshops

The [guest editor](guest-editor.md) needs no account. Save the file and import it into a portfolio item when the work becomes official.

## Related guides

- [Report Generation](report-generation.md)
- [Importing and Exporting](importing-exporting.md)
