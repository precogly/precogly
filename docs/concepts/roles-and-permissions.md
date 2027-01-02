# Roles and Permissions

What you can do depends on two things:

1. Which portfolio items you can reach: through your OUs, or because an item was shared with you.
2. Your **level** in each of three areas.

## Areas and levels

The areas are **Threat Models**, **Risk Assessments** and **Verifications** (requirements, controls, evidence and plans).

| Level | You can |
| --- | --- |
| **Invisible** | Not see the area |
| **Read** | View |
| **Write** | Create and edit |
| **Approve** | Also approve what others submit |

Levels are set per person on an OU. They cover that OU and the OUs below it. If you reach an item in several ways, the highest level wins.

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

**Admin** is a separate switch, not a level. An Admin manages the OU tree, the portfolio tree, people, item access, organization settings, AI providers, library packs and requirement sets. Admin alone does not let you open items. There is always at least one active Admin.

The first Admin is whoever creates the organization on the first screen of a new installation. They get the Security preset.

## OU admin

Someone can be the **admin of an OU**: turn on **Admin of this OU** for that person's place in the OU. For their OU and the OUs below it, an OU admin can:

- add and invite people, change their levels and remove them, and make other OU admins,
- share the items those OUs own,
- import catalog [library packs](library-packs.md), and set, switch or remove packs and requirement sets on the items those OUs own.

An OU admin can only give levels **up to their own**. Sam, OU admin of Payments with the Engineer preset, can add engineers, but nobody with Approve. When a new OU would give its members more on an item than Sam has, Sam cannot add it.

Uploading a pack, adding entries by hand and removing a pack version stay with Admins. An OU admin cannot drop a requirement that is Failing, or has evidence or an opt-out. See [Remove a pack from an item](library-packs.md#remove-a-pack-from-an-item).

An OU admin sees only **People and access** and **Item access** in Settings. The trees, the settings and deactivating accounts stay with Admins.

## Share one item

**Share** on an item gives access to that item and everything below it. Admins see the button, and OU admins on the items of their OUs.

- **A person:** type an email address and choose the levels. The person sees nothing else. Someone without an account gets an invitation link.
- **An OU:** its members get the levels they already have in that OU.

The same dialog shows who has access and why, and takes shared access away again. **Settings > Item access** shows it for all items.

## Approvals

Some actions need Approve, for example reviewing evidence, approving a risk assessment, or rejecting a control that was already in use.

**Settings > Organization** decides:

| Setting | Choices |
| --- | --- |
| **Threat model sign-off** | **Team attests** (default): one click by someone with Write. **Security approves**: submit, then an approver decides |
| **Second approver** | **Off**: you may approve your own. **On, Admin may override** (default): you may not; an Admin can, with a reason. **Strict**: nobody may |

Risk assessments can be switched off for the whole organization. Screens then stop asking for a level on them.

## People

Under **Settings > People and access**, an Admin:

- **Adds a member** by email, with an OU and levels. Someone without an account gets an invitation link that works for 14 days. Copy it, or send it by email.
- Changes levels, removes someone from an OU, or deactivates an account.
- Gets a password reset link for someone.
- Makes someone an OU admin.

Nobody can sign up without an invitation.

A new password signs the person out everywhere and disconnects their apps. So does deactivating an account.

## Change history

**Settings > Change history** shows Admins who changed access and organization settings, who created, renamed or deleted portfolio items, who set, switched or removed packs and requirement sets on an item, and who deleted threat models, controls and risks. The rows stay after the thing itself is deleted.

It is not a full audit log. Sign-ins, for example, are not in it.

## Links

Every item, threat model, threat, control, requirement, plan and risk has its own link. Use **Copy link**. Only people with access can open it. Others see "This page doesn't exist, or you don't have access to it."

There are no public or anonymous links. To let an outside reviewer in, **share** the item with them, for example as Auditor.
