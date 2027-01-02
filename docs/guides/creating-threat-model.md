# Creating a Threat Model

How to build a threat model, then record the risks. You need **Write** on Threat Models for the portfolio item. See [Roles and Permissions](../concepts/roles-and-permissions.md).

The chain you build is: **component, threat, control, evidence**. Requirements and risks connect to it.

## Before you start

- Add the product or system to the [portfolio](../concepts/org-hierarchy.md).
- To get suggestions, an Admin, or an admin of the owning OU, sets [library packs](../concepts/library-packs.md) on it. Threat categories come from the taxonomies set there. You can also work without packs and write everything yourself.

## 1. Create the model

1. Open the item in **Portfolio** and go to **Threat Models**.
2. Click **New threat model**.
3. Give it a name, such as "Payment API", and pick methodologies. STRIDE is the default.

## 2. Describe the system

Click **Model details** and fill in what helps a reviewer:

- **Basics** (name, what the system is, methodologies), **Out of scope** and **Assumptions**.
- **Data assets**, such as "Card numbers", with classification.
- **Business objectives**.
- **Reference images** and **Related models**.

## 3. Draw the diagram

On the **Overview** tab, click **New diagram**. The first diagram is the **primary** one. Threat analysis follows it.

Place processes, data stores and actors. Connect them with flows. Group them in zones and draw boundaries where trust changes. Choose a technology for each component so that suggestions fit. See [Diagram Editor](../concepts/dfd-editor.md).

You can also click **Templates** to start from a pack's diagram, or **Generate** to build one from an image with [AI](ai-features.md).

## 4. Add threats

Open **Threat Analysis**, pick a target and click **Add**. Choose from the suggestions or write your own. For each threat:

1. Set **severity**.
2. Set **triage**. Give a rationale if you set it aside.

See [Threat Analysis](../concepts/threat-analysis.md).

## 5. Add controls

For each threat, add a control the item already has, take one from the library, or write one. Set its status and owner. When it is in place, add evidence for someone else to review.

## 6. Check completeness

The **Overview** tab shows [completion status](../concepts/completion-status.md).

## 7. Sign a version

Click **Attest as v1** or **Submit for review**. See [Versions](collaborative-review-and-handoff.md#versions).

## Risks

Risks sit on the **portfolio item**, not inside a threat model. They need access to Risk Assessments, for example the GRC preset.

1. Open the item and go to **Risk Assessments > Risks**.
2. Add a risk: a name and a statement such as "Card data leaks, leading to fines".
3. Link the threats that cause it.
4. Rate it: **inherent** (before any control), and optionally a **target**. Methods are a likelihood and impact matrix, OWASP Risk Rating, or Manual with a reason.
5. Add responses: reduce, accept, share or avoid, with controls, a status and a date.

The **residual** rating is worked out. It lowers the likelihood by the weakest control that counts. A failing control, or one not yet implemented, counts for nothing. A linked threat with no counting control means no reduction. Impact stays the same.

### Assessments

An **assessment** is a review of the item's risks at one time. Set its cadence, date, scope and assessors. Leave out a risk with a reason. **Conclude** it, then **Submit for approval**. An approver chooses **Approve** or **Request changes**. An approved assessment keeps a frozen copy.

The **Risk Register** shows risks across the items you can reach, with filters and **Export CSV**.
