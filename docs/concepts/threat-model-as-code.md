# Threat Model as Code

Export a threat model as JSON, keep it in git, and review changes like code. The format is the **CycloneDX 2.0 Threat Modeling BOM** (TM-BOM). See [Importing and Exporting](../guides/importing-exporting.md) for what the file holds.

## Export and import

- **Export** on a threat model downloads the working copy or a signed version.
- **Import TM-BOM** on a portfolio item's **Threat Models** tab makes a new threat model.

## Serial number

Each model has a serial number that never changes. It is shown under **Model details**. The file's `version` goes up only when the content changes. Together they form a BOM-Link, `urn:cdx:<serial>/<version>`.

An imported model gets a new serial number. BOM-Links to the old one still find it.

## Ways to use it

- **Git history**: commit the file next to your code.
- **Pull requests**: diff the file to see what changed. Threat numbers stay the same across exports.
- **Releases**: keep the export of the signed version with the release.
- **Templates**: import a good model into another system as a start.

## What does not round-trip

A file is not a full backup. Risks, evidence, verification plans, notes, reference images and signatures are not in it. An imported model starts unsigned. Back up the database for those.

Fields Precogly does not use are kept and written back.
