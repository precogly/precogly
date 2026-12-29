# Quickstart

From an empty installation to a first threat model. Start Precogly and create your organization first: see [Installation](installation.md).

The **setup guide** on the Portfolio page lists the same steps.

## 1. Import a library pack

Open **Libraries** and import a components pack, such as AWS. It brings components, threats and controls. In the import window, keep STRIDE ticked, and tick any requirement sets you need. You can import the others later. See [Library Packs](../concepts/library-packs.md).

## 2. Add a product or system

1. Open **Settings > Portfolio tree** and click **Define your types**. Keep the suggestion or use your own words, such as Plant, Line and Device.
2. Click **Add item**. Give it a name and a type.
3. The next dialog sets **packs and requirement sets**. Add the pack you imported and STRIDE. The items below it get them too.

## 3. Draw a diagram

1. In **Portfolio**, open the item and its **Threat Models** tab.
2. Click **New threat model** and give it a name.
3. Click the diagram to open the [diagram editor](../concepts/dfd-editor.md). Add components and connect them.

## 4. Find threats and add controls

Open **Threat Analysis**. Components are on the left, threats in the middle, controls on the right.

- Click **Threat**. Pick from the suggestions of the library, or write your own under **Custom**.
- Open a threat and click **Control** to add what stops it.
- Decide what to do with the threat: mitigate, accept, delegate or eliminate.

## 5. Prove that a control works

Back on the item, open **Verifications**. Add evidence to a control: text and links. Someone else reviews it, and then the control is verified.

## 6. Bring in colleagues

- **One item:** open it and click **Share**. Type an email address and choose what they may do.
- **A team:** add an OU under **Settings > OU tree**, and its people under **Settings > People and access**.

Someone without an account gets an invitation link. Copy it, or let Precogly send it: set up email under **Settings > Organization**. See [Roles and Permissions](../concepts/roles-and-permissions.md).

## 7. Get a report

Open a threat model's **Reports** tab, or click **Report** on the item.

## Next

- [Creating a Threat Model](../guides/creating-threat-model.md)
- [Generate a Threat Model with AI](../guides/ai-threat-model-generation.md)
- [Organization and Portfolio](../concepts/org-hierarchy.md)
