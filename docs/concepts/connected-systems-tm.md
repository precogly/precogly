# Systems and Related Threat Models

## One model, one portfolio item

Every threat model sits on one [portfolio item](org-hierarchy.md), for example the "Checkout" system. That item answers "what am I analyzing?".

An item can have several threat models. One can be marked as the **Main** model. Use **make main** on the item's **Threat Models** tab.

## Boxes for other systems on a diagram

A **System Scope** box on a diagram stands for a system or subsystem. Components drawn inside it belong to it. A box drawn inside another box is a subsystem.

In the box's panel you can choose a **Linked portfolio item**. This says "this box is that item in our portfolio". Drawing or deleting a box never creates or deletes portfolio items.

## Related models

Use related models to point at other threat models.

1. Open the threat model and click **Model details**.
2. Under **Related models**, add a relationship.
3. Choose a type and a model.

| Type | Meaning |
| --- | --- |
| **depends on** | This system relies on the other |
| **is related to** | A cross-reference (default) |
| **is superseded by** | The other model replaces this one. Loops are not allowed |

A model cannot link to itself. Related models do not change threats or counts. They are exported as BOM-Links, and an import links them again when the other model is already here.

Parts and wholes are shown by the portfolio tree, not by related models.
