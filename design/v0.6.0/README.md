# Precogly v0.6.0 design (draft for review)

These documents describe what Precogly v0.6.0 will do: organizational units and a portfolio of products and systems, controls proven by reviewed evidence, versioned threat models signed off by the team, and product risk assessments. Every screen is a mockup built from today's Precogly screens.

## Reading order

| Order | Document | What it covers |
| --- | --- | --- |
| 1 | [Human-PRD.html](Human-PRD.html) | The short version. Start here. |
| 2 | [initial-setup.html](initial-setup.html) | An Admin sets up Precogly for a small company. |
| 3 | [first-threat-model.html](first-threat-model.html) | A team builds its first threat model and attests it as v1. |
| 4 | [update-threat-model.html](update-threat-model.html) | The model keeps up with the system, including updates from the IDE. |
| 5 | [controls.html](controls.html) | Controls are proven by evidence that someone else reviews. |
| 6 | [requirements.html](requirements.html) | Finding and closing framework gaps, written requirements, opt-outs, and the auditor's view. |
| 7 | [plans.html](plans.html) | A pentest run as a verification plan: an outside tester, review, a new requirement, retest and closing. |
| 8 | [risk-assessment.html](risk-assessment.html) | A product risk assessment, and how it differs from a threat model. |
| 9 | [prd-precogly.html](prd-precogly.html) | The full PRD: exact rules, data model and CycloneDX mapping. If documents differ, this one wins. |
| 10 | [database.md](database.md) | The database: every table, its rules, how statuses and figures are worked out, and where today's tables go. Not tried on Postgres yet. |

Documents 2 to 8 follow one fictitious company, Quillfin. Both PRDs use a fictitious bank, Harbour Bank.

## How to read them

GitHub shows `.html` files as source code. To see the pages as intended, open them in a browser: download the file (Raw, then save), or open it from a local clone.

## Before you review

- **Have the codebase at hand.** The documents often say "as today" or "changes from today". The code in this repository is what "today" means.
- **Use the right CycloneDX schema.** The design follows the 2.0 draft at commit `480d561` of the [CycloneDX specification](https://github.com/CycloneDX/specification/tree/480d561) (`schema/2.0/cyclonedx-2.0-bundled.schema.json`). The copy in this repository's backend is older and gets replaced in v0.6.0, so don't check the design against it.
- **See what is left out on purpose.** Section 13 of the full PRD lists what is not in v0.6.0.

These ideas were considered and turned down. Reopen one if you have a new reason.

| Idea | Why not |
| --- | --- |
| A switch to turn Verifications off | Threat and requirement statuses depend on it. Risk Assessments can be turned off. |
| A level field on requirements, for standards such as ASVS | It makes the pack format bigger. Each level is its own framework in the same pack instead. |
| Flagging proof that is older than a design change, or showing its age | Shared controls would be flagged all the time. The badge shows the date of the proof, and Verified means proven on that date. |
| A "Waiting for me" tile or task inbox | It mixes reviews others wait for with a person's own work. "Owner: me" on the Controls view covers failing controls. |
| Closing a threat's requirement automatically when the threat goes | A failing requirement could disappear without anyone deciding that. Precogly asks instead. |
| Credit for planned or unfinished controls in residual risk | The business owner accepts the risk as it is today. |

## How to give feedback

Comment on the pull request. For a comment about a screen, name the document and the screen number, for example "risk-assessment, screen 4". Line comments on the HTML work too.
