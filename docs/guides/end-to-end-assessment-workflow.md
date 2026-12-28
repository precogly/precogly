# End-to-End Assessment Workflow

From an empty portfolio item to evidence an auditor can read. Example: a "Payment API" owned by the Payments OU.

| Step | Who | Where |
| --- | --- | --- |
| 1. Set up | Admin | Settings |
| 2. Model threats | Engineer | Threat Models |
| 3. Review and sign | Security | Threat Models |
| 4. Verify controls | Engineer, Security | Verifications |
| 5. Test | Security or testers | Verifications > Plans |
| 6. Assess risk | GRC | Risk Assessments |
| 7. Report | Anyone with Read | Reports |

## 1. Set up

Add "Payment API" to the portfolio with its owning OU and criticality. Set library packs and requirement sets on it, or on an item above. See [Organization and Portfolio](../concepts/org-hierarchy.md).

## 2. Model threats

Create a threat model, describe the scope, draw the diagram, add threats and controls. See [Creating a Threat Model](creating-threat-model.md).

## 3. Review and sign

Send a link to the reviewer. When it is ready, attest it or submit it for approval. See [Collaborative Review and Handoff](collaborative-review-and-handoff.md).

## 4. Verify controls

Add evidence to controls: text and links. Someone else accepts it or records a failure. Threats become **Mitigated** when their controls are verified, and requirements become **Met**. See [Requirements and Compliance](compliance-mapping.md).

## 5. Test

Create a [verification plan](pentests.md), for example "Yearly pentest". Give the testers a **Pentest scope** report. Record results and review them. A finding can become a new requirement.

## 6. Assess risk

Record risks on the item, then conclude an assessment and submit it for approval. See [Risks](creating-threat-model.md#risks).

## 7. Report

Use a threat model report or the item report. See [Report Generation](report-generation.md). Keep a [TM-BOM export](importing-exporting.md) of the signed version with the release.

## When to do it again

A new release, a change to the architecture, a new finding or the date of the next review. Update the working copy, sign a new version, add new evidence, and run the next assessment.
