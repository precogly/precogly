# Roles and Permissions

What you can do depends on two things:

1. Which portfolio items your OUs can reach.
2. Your **level** in each of three areas.

## Areas and levels

The areas are **Threat Models**, **Risk Assessments** and **Verifications** (requirements, controls, evidence and plans).

| Level | You can |
| --- | --- |
| **Invisible** | Not see the area |
| **Read** | View |
| **Write** | Create and edit |
| **Approve** | Also approve what others submit |

Levels are set per person on an OU. They cover that OU and the OUs below it. If you are in several OUs, the highest level wins.

## Presets

A preset fills in the three levels at once.

| Preset | Threat Models | Risk Assessments | Verifications |
| --- | --- | --- | --- |
| **Engineer** | Write | Invisible | Write |
| **Security** | Approve | Read | Approve |
| **GRC** | Read | Approve | Read |
| **Auditor** | Read | Read | Read |

Any other mix shows as **Custom**.

For example, Sam has the Engineer preset on the Payments OU. Payments owns "Payment API". Sam can edit its threat models and add evidence, and does not see its risks.

## Admin

**Admin** is a separate switch, not a level. An Admin manages the OU tree, the portfolio tree, people, OU access, organization settings, AI providers, library packs and frameworks. Admin alone does not let you open items. There is always at least one active Admin.

## Approvals

Some actions need Approve, for example reviewing evidence, approving a risk assessment, or rejecting a control that was already in use.

**Settings > Organization** decides:

| Setting | Choices |
| --- | --- |
| **Threat model sign-off** | **Team attests** (default): one click by someone with Write. **Security approves**: submit, then an approver decides |
| **Second approver** | **Off**: you may approve your own. **On, Admin may override** (default): you may not; an Admin can, with a reason. **Strict**: nobody may |

Risk assessments can be switched off for the whole organization.

## People

Under **Settings > People and access**, an Admin:

- **Adds a member** by email, with an OU and levels. Someone without an account gets an invitation link that works for 14 days. Copy it, or send it by email.
- Changes levels, removes someone from an OU, or deactivates an account.
- Gets a password reset link for someone.

Nobody can sign up without an invitation.

A new password signs the person out everywhere and disconnects their apps. So does deactivating an account.

## Change history

**Settings > Change history** shows Admins who changed access and organization settings, who created, renamed or deleted portfolio items, and who deleted threat models, controls and risks. The rows stay after the thing itself is deleted.

It is not a full audit log. Sign-ins, for example, are not in it.

## Links

Every item, threat model, threat, control, requirement, plan and risk has its own link. Use **Copy link**. Only people with access can open it. Others see "This page doesn't exist, or you don't have access to it."

There are no public or anonymous links. To let an outside reviewer in, add them to an OU with Read levels.
