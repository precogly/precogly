# Precogly v0.6.0 design (draft for review)

These documents describe what Precogly v0.6.0 will do: organizational units and a portfolio of products and systems, controls proven by reviewed evidence, versioned threat models signed off by the team, and product risk assessments. Every screen is a mockup built from today's Precogly screens.

## Reading order

| Order | Document | What it covers |
| --- | --- | --- |
| 1 | [Human-PRD.html](Human-PRD.html) | The short version. Start here. |
| 2 | [initial-setup.html](initial-setup.html) | An Admin sets up Precogly for a small company. |
| 3 | [first-threat-model.html](first-threat-model.html) | A team builds its first threat model and attests it as v1. |
| 4 | [update-threat-model.html](update-threat-model.html) | The model keeps up with the system, including updates from the IDE. |
| 5 | [verification.html](verification.html) | Controls are proven by evidence that someone else reviews. |
| 6 | [requirements.html](requirements.html) | Finding and closing framework gaps, written requirements, opt-outs, and the auditor's view. |
| 7 | [plans.html](plans.html) | A pentest run as a verification plan: an outside tester, review, retest and closing. |
| 8 | [findings.html](findings.html) | What testers and scanners find, and how it leads to threats, failures on controls, or nothing. |
| 9 | [risk-assessment.html](risk-assessment.html) | A product risk assessment, and how it differs from a threat model. |
| 10 | [prd-precogly.html](prd-precogly.html) | The full PRD: exact rules, data model and CycloneDX mapping. If documents differ, this one wins. |

Documents 2 to 9 follow one fictitious company, Quillfin. Both PRDs use a fictitious bank, Harbour Bank.

## How to read them

GitHub shows `.html` files as source code. To see the pages as intended, open them in a browser: download the file (Raw, then save), or open it from a local clone.

## How to give feedback

Comment on the pull request. For a comment about a screen, name the document and the screen number, for example "risk-assessment, screen 4". Line comments on the HTML work too.
