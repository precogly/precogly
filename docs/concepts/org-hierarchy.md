# Organization and Portfolio

One Precogly installation serves **one organization**. Inside it there are two trees.

| Tree | Answers | Example |
| --- | --- | --- |
| **OU tree** | Who are the people? | Engineering > Payments |
| **Portfolio tree** | What do we build and run? | Online shop > Checkout > Payment API |

Both are edited under **Settings** by an Admin.

## OU tree

OUs (organizational units) hold people. The root is the organization itself.

- You name the levels yourself, for example Department and Squad. Use **Edit types**. A lower level comes later in the list of types. A type can be allowed to contain itself.
- A person can be in several OUs.
- Being in an OU also covers the OUs below it.
- An OU cannot be deleted while it has children, members or owned items.

## Portfolio tree

Portfolio items are your products, systems and services. Threat models, controls, requirements, plans and risks all sit on an item.

A new installation has the types **Product line**, **Product** and **System**. Change them with **Portfolio types**.

Each item has:

- A name, type and parent.
- An **owning OU**.
- Optional details: description, criticality, lifecycle, owner, data handled and data classification.

Controls, library packs and frameworks set on an item also apply to the items below it.

## How the two trees meet

An OU gets access to an item in two ways:

- It **owns** the item.
- An Admin gives it access under **Settings > OU access**. For example, give the Security OU access to "Online shop".

Access to an item includes every item below it. What a person can then do depends on their levels. See [Roles and Permissions](roles-and-permissions.md).

## Portfolio page

**Portfolio** is the home page. It lists the items you can reach, with their figures and what is waiting for your review. Open an item to see its tabs: **Overview**, **Threat Models**, **Risk Assessments** and **Verifications**. A tab is hidden if you have no access to that area.
