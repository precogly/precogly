# Organization and Portfolio

A Precogly installation is designed for **one organization**. Inside it there are two trees.

| Tree | Answers | Example |
| --- | --- | --- |
| **OU tree** | Who are the people? | Engineering > Payments |
| **Portfolio tree** | What do we build and run? | Online shop > Checkout > Payment API |

Both are edited under **Settings** by an Admin. The **+** on a row adds something under it. To add many at once, [import a CSV file](../guides/importing-exporting.md#ou-tree-and-portfolio-tree-as-csv).

!!! note
    OUs control who can see and change what inside one organization. They are not meant to separate companies or customers. Several organizations in one installation is not supported, and they would not be kept apart: use one installation for each.

## OU tree

OUs (organizational units) hold people. The root is the organization itself.

- You name the types first, for example Department and Squad. Change them later with **Edit types**. An OU can also have no type. A lower level comes later in the list of types. A type can be allowed to contain itself.
- A person can be in several OUs.
- Being in an OU also covers the OUs below it.
- Deleting an OU deletes the OUs below it and takes their members out. Their accounts stay, and the items it owns move to the OU above. The dialog says what goes. The root cannot be deleted.

## Portfolio tree

Portfolio items are your products, systems and services. Threat models, controls, requirements, plans and risks all sit on an item.

You name the types first, for example Plant, Line and Device. Precogly suggests Product line, Product and System. Change them later with **Edit types**.

Each item has:

- A name, type and parent.
- An **owning OU**.
- Optional details: description, criticality, lifecycle, owner, data handled and data classification, **version**, date of placing on the market and end of support.

Controls, library packs and requirement sets set on an item also apply to the items below it. Admins set packs on any item, and [OU admins](roles-and-permissions.md#ou-admin) on the items their OUs own.

An Admin can delete an item. Everything below it and on it goes too, signed threat models included. The dialog lists it, and asks for the item's name.

## How the two trees meet

An OU gets access to an item in two ways:

- It **owns** the item.
- Someone **shares** the item with it. For example, share "Online shop" with the Security OU.

An item can also be shared with one person. See [Share one item](roles-and-permissions.md#share-one-item).

Access to an item includes every item below it. What a person can then do depends on their levels. See [Roles and Permissions](roles-and-permissions.md).

## Portfolio page

**Portfolio** is the home page. It lists the items you can reach, with their figures and what is waiting for your review. Open an item to see its tabs: **Overview**, **Threat Models**, **Risk Assessments** and **Verifications**. A tab is hidden if you have no access to that area.
