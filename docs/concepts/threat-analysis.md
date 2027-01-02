# Threat Analysis

The **Threat Analysis** tab of a threat model is where you record what can go wrong and what stops it.

## Views

| View | Shows |
| --- | --- |
| **Component View** | A tree of targets: the whole system, zones, components, flows and boundaries. Threats in the middle, controls on the right |
| **Table View** | All threats in one sortable list |
| **By Use Case** | Use cases, abuse cases, threats and controls, in four columns. See [Use Cases and Abuse Cases](use-cases-and-abuse-cases.md) |

A threat is the same record in every view.

## Components, zones and flows

Select one in the tree and click **Details** to rename it. The new name shows on the diagram too. A flow without a name goes by its two ends, such as "API to Database".

A component's details also have its [external references](external-references.md) and **Copy link**.

If someone has the diagram open while you rename, their next save can bring the old name back.

## Numbers

A threat has a number such as `T7`, unique in its model and never reused. A control has a number such as `C12`, unique in the organization. Search for `T7` to find a threat. Use **Copy link** to share one.

## Add a threat

Click **Add** in the threat list:

- **From library**: threats suggested by the [library packs](library-packs.md) set on the portfolio item, for the targets you picked. **Rank** orders them with AI, if a provider is set up. **Not relevant** hides a suggestion.
- **Custom**: write your own.

Precogly never adds a threat by itself.

Click a threat to open its card and see its controls. Change its triage and severity on the card. **Details** has the rest: edit it there, add [external references](external-references.md), or copy its link.

A threat can have several targets, for example an API and the flow into it. It shows under each, and counts once.

## Severity

Severity is one box: **Critical**, **High**, **Medium**, **Low**, **Negligible** or **Not rated**. Pick it directly, or give a likelihood and an impact under **More details**.

| Likelihood | Very low, Low, Medium, High, Certain |
| --- | --- |
| **Impact** | Negligible, Low, Moderate, Major, Catastrophic |

When both are set, they give the severity. They score 1 to 25: 1-2 Negligible, 3-6 Low, 7-12 Medium, 13-19 High, 20-25 Critical.

**More details** also holds what the impact is, the attacker, intent, access needed, data at stake, threat sources, business objectives and related CVEs.

## Triage

| Triage | Meaning |
| --- | --- |
| **Open** | Not decided |
| **Mitigate** | Controls will deal with it |
| **Accept** | Tolerate it |
| **Delegate** | Someone else owns it |
| **Eliminate** | Designed out |

Accept, Delegate and Eliminate **set the threat aside**. Give a rationale: a version cannot be signed while a set-aside threat has none.

## Status

A threat that is not set aside has a status, worked out from its controls. Open an Exposed threat to see why:

| Status | Meaning |
| --- | --- |
| **Exposed** | No control counts yet, or one is failing |
| **Being addressed** | Controls exist, not all verified |
| **Mitigated** | Every control that counts is verified |

Proposed, Recommended, Rejected and Decommissioned controls do not count. The status is not written to exported files.

## Controls

Add a control from a threat:

- **Already on** the item: a control of the item, or one inherited from above.
- **From library**
- **Custom**

Change its implementation status on the card. Click **Details**, or its name, for the rest: edit it there, link requirements, add evidence, and see comments and history. Once a control is Implemented, the card also shows its **Verification**: click **Add evidence**, or **Review evidence** when some is waiting and you can approve it. An inherited control is changed on the item it belongs to.

To take a control off a threat, click **Remove**. The control stays on its item. To delete it, open its **Details**.

A control belongs to the portfolio item, so one control can cover threats in several models. To verify it, add evidence. See [Requirements and Compliance](../guides/compliance-mapping.md#controls).
