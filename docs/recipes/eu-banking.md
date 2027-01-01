# EU Banking: Unified Regulatory Compliance

A bank often answers to DORA, PSD2, GDPR and PCI DSS at once. The goal here is one set of controls and evidence per system, read against every regulation that applies.

## Which packs

Import from **Libraries** the requirement packs you need, for example `dora`, `gdpr`, `pci-dss` and `nist-csf`. The `banking` pack adds components, threats and diagram templates. Add STRIDE for threat categories.

The catalog may not hold every requirement set. You can upload your own [pack](../contributing/creating-library-packs.md) or type requirements in by hand.

## Where to set requirement sets

Set a requirement set on the highest portfolio item it applies to. Items below inherit it.

| Requirement set | Set on |
| --- | --- |
| DORA, NIST CSF | The root or the whole banking product line |
| GDPR | Systems that hold personal data |
| PCI DSS | Card and payment systems |
| PSD2 | Payment and open banking systems |

For proportionality, set only the requirements that apply. When you set a requirement set you can pick some of its requirements.

## Workflow

1. **Portfolio.** Add each system with its criticality and owning OU. Payment processing and core banking are usually Critical.
2. **Threat model.** Draw internet, DMZ, application, data and third-party zones. Mark where strong customer authentication is required.
3. **Threats.** Add them from the library and your own.
4. **Controls and evidence.** One control, such as "MFA for operators", can satisfy requirements in several sets. Evidence is text and links, reviewed by someone else.
5. **Requirements.** On **Verifications**, turn on **Gaps only**.
6. **Risks.** Record them on the item and assess them. An approved assessment keeps a frozen copy.

## Third parties

Model an outside provider as an external component with its own zone and boundary. Record written requirements for it, such as "Provider reports incidents within 24 hours", and add evidence from contract reviews.

## For an audit

- The [item report](../guides/report-generation.md#item-report) shows requirements, controls, evidence, plans and approved risk assessments.
- Signed [threat model versions](../guides/collaborative-review-and-handoff.md#versions) show who signed what and when.
- Give auditors accounts with the [Auditor preset](../concepts/roles-and-permissions.md#presets).
