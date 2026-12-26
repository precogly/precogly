# Quickstart

A short tour using the demo data. Start Precogly first: see [Installation](installation.md).

!!! warning
    The demo accounts all use `admin123`. They are for local use only.

## 1. Log in

Open [http://localhost:5173](http://localhost:5173) and log in as `admin@precogly.dev` / `admin123`.

## 2. Look at the portfolio

The **Portfolio** page lists products and systems. The demo has "Online services" with two systems, "Web app" and "Tenant platform". Open **Web app**. It has tabs for **Overview**, **Threat Models**, **Risk Assessments** and **Verifications**.

## 3. Open a threat model

On **Threat Models**, open "Sample AWS Serverless Web App".

- **Overview** shows the diagram and [completion status](../concepts/completion-status.md).
- **Details** holds scope, data assets, assumptions and business objectives.
- Click the diagram to open the [DFD editor](../concepts/dfd-editor.md). Select a component or flow to see its details.

## 4. Look at threats and controls

Open **Threat Analysis**. Targets are on the left, threats in the middle, controls on the right.

- Pick a threat. Note its number, severity and status.
- Click **Add** to see suggestions from the library.
- Pick a control to see its status and verification.

## 5. Verify something

Back on the Web app item, open **Verifications**.

- **Requirements** shows what the system must do, from the demo ASVS framework and one written by hand. Turn on **Gaps only**.
- **Controls** includes one inherited from "Online services".
- One piece of evidence waits for review.
- **Plans** has a "Yearly pentest".

Log in as `analyst@precogly.dev` or `grc@precogly.dev` to see how access differs.

## 6. Get a report

Open a threat model's **Reports** tab, or click **Report** on the item.

## Django admin

The demo admin is also a Django superuser at [http://localhost:8000/admin](http://localhost:8000/admin).

## Next

- [Creating a Threat Model](../guides/creating-threat-model.md)
- [Generate a Threat Model with AI](../guides/ai-threat-model-generation.md)
- [Roles and Permissions](../concepts/roles-and-permissions.md)
- [Library Packs](../concepts/library-packs.md)
