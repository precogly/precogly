# Precogly's threat model

`precogly.tmbom.json` is a threat model of Precogly, built in Precogly and exported as a CycloneDX TM-BOM. It covers self-hosted installations of version 0.5. The diagram shows the setup from the [AWS guide](../docs/guides/self-hosting-aws.md). Some threats apply only to the repository's own compose files and say so. The hosted version at `app.precogly.org` is not covered.

A threat is `exposed` when at least one of its countermeasures is a `gap`, or when it has none recorded. Report a vulnerability that is not listed here as described in [SECURITY.md](../SECURITY.md).

## View it

Import the file into Precogly, or open it in the [guest editor](https://app.precogly.org/guest). See [Importing & Exporting](../docs/guides/importing-exporting.md).

## Update it

Update the model in the same pull request as a change that adds a component, a data flow or a threat, or that closes a gap.

1. Import `precogly.tmbom.json`, unless your installation already has the model.
2. Make the change in Precogly.
3. Export the model and replace `precogly.tmbom.json` with the exported file.

The first export after an import also reorders the compliance requirements.
