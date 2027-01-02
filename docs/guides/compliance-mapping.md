# Requirements and Compliance

A **requirement** says what a portfolio item must do. A **control** is how it is done. **Evidence** shows that it works. You see all three on an item's **Verifications** tab.

## Where requirements come from

| Source | Example |
| --- | --- |
| **Requirement set** | OWASP ASVS V2.1, from a library pack |
| **Threat** | Added because of a threat in a threat model |
| **Test** | Found by an exploratory test in a plan |
| **Written** | "Support staff see only the orders they work on" |

A requirement set applies to an item when it is set on the item or above it. See [Library Packs](../concepts/library-packs.md#set-packs-and-requirement-sets-on-items). You can set only some of its requirements.

Requirement numbers (`R1`, `R2`, ...) are unique across the organization. So are control numbers (`C1`, ...).

## Status

| Status | Meaning |
| --- | --- |
| **Met** | Its controls are verified |
| **Failing** | A control failed its latest check |
| **Not checked** | It has controls, not yet verified |
| **No control** | Nothing satisfies it |
| **Not applicable** | The item opted out, with an approved reason |

Status is worked out from the controls. Nobody types it in.

The list has filters: **Include child items**, **Gaps only** and **Show closed**. Open a requirement to see the controls that satisfy it, suggestions from the library, and the same requirement across other items.

To say that a control satisfies a requirement, open either one: **Add controls** on the requirement, or **Add requirements** on the control. A control made from the library is added to the requirements its pack names, by itself.

## Controls

A control belongs to one item. Items below **inherit** it. For example, "TLS on all traffic" set on "Online shop" counts for every system under it. An item can opt out of an inherited control or requirement with a reason. Someone else approves that.

Add one with **From library** or **Custom**.

| Field | Values |
| --- | --- |
| Implementation status | Proposed (someone suggests it), Approved (agreed: the right control), In progress, Implemented |
| Verification | Verified, Failing, Not checked, Not applicable |

To delete a control, open it and click **Delete**, or tick several in the list. What happens depends on its evidence:

- **No reviewed evidence**: it is deleted for good.
- **Reviewed evidence**: you give a reason, someone else may have to approve, and it goes out of use. Its record is kept as Decommissioned if it was Implemented, else as Rejected. It never counts. Tick **show deleted** to see it, or to click **Bring back**.

An imported file can also bring in **Recommended** (advice nobody has taken up, so it does not count) and **Planned** (agreed, not started). They are kept and exported as they are, but you cannot pick them. See [all CycloneDX statuses and what Precogly does with them](importing-exporting.md#control-status).

Some changes wait for a second person, such as rejecting a control that was already in use, or closing a failing requirement.

## Evidence

Evidence is **text and links**. You cannot upload files. For example: "Scan of 3 Dec, no open buckets" with a link to the scan.

Someone else reviews it:

- **Accept**: the control is verified.
- **Record failure**: say what does not work. The control is Failing.
- **Comment without deciding**.

You cannot review your own evidence unless the organization's second-approver setting allows it. Reviewed evidence is never deleted.

## Mappings between requirement sets

A pack can say that a requirement in one set relates to one in another, for example IEC 81001 to FDA premarket. The YAML is in `joins/requirements-{framework}.yaml`. See [Library Packs](../concepts/library-packs.md#join-files).

Countermeasure mappings are in `joins/countermeasures-{framework}.yaml`. They say which requirements of a set a library control satisfies. The set can come from another pack, named in `links_to`. Until that pack is imported, the links wait.

## Reports

The [item report](report-generation.md#item-report) has a **Compliance** part: each requirement set's requirements with status, controls and opt-outs, the requirements you wrote, and the mappings between sets.
