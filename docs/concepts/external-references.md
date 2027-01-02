# External References

Many companies keep the same record in more than one tool. A control is also in a GRC tool, a product is also in a CMDB, a requirement has a ticket in Jira, a department is also in an HR system. An external reference links the record in Precogly to the one in the other tool.

You can add them to portfolio items, OUs, requirements, controls, risks, components and threats.

## Add one

Open the record and find **External references**. For an item, click **Details**, or click its pencil in **Settings > Portfolio tree**. For an OU, click its pencil in **Settings > OU tree**. For a component, select it on the diagram, or select it in Threat Analysis and click **Details**. For a threat, open its card and click **Details**.

| Field | Meaning |
| --- | --- |
| Relation | **Same record**: kept in both tools. **Related**: connected to it, such as a ticket or a page |
| Source | A short name for the other tool, such as `jira-acme`. Use the same name every time |
| ID | The record's ID there |
| Link | Its address. Must start with `http://` or `https://` |

**Same record** needs a source and an ID. **Related** can be only a link.

A tool that syncs the two can also write the version there and the time of the last sync. Both show under the reference.

Who can change a record can change its references. For portfolio items and OUs that is an Admin.

A reference on an OU only says which record it is elsewhere. It adds nobody to the OU and gives nobody access.

## One record is the same as one other

If control C7 is the same record as `CTL-7` in your GRC tool, no other control can be. This stops a sync from making a second copy. The rule is per kind of record: a risk can still use the same ID.

Components are the exception. The same database can be drawn in many threat models, so several components can be the same record in your CMDB or cloud account.

**Related** has no such limit. Many controls can point to one ticket.

## For tools that sync

Find the record that belongs to an ID:

```http
GET /api/external-references/?source=grc&external_id=CTL-7&relation=same-as
```

Create a record together with its reference, in one call:

```http
POST /api/controls/
{
  "portfolioItem": 3,
  "name": "Encrypt backups",
  "externalReferences": [
    {"relation": "same-as", "source": "grc", "externalId": "CTL-7"}
  ]
}
```

If a control for `CTL-7` exists, nothing is made. The answer is a 409, and `existing` names the record: its `id` and its `refId`. So it is safe to send the same call twice.

Later, add, change and remove references at `/api/external-references/`. Writing only `lastSyncedAt` does not count as an edit of a control.

A reference is not part of the design or the risk. Adding one does not make a signed version or an approved assessment look changed.

## In files

[CycloneDX files](../guides/importing-exporting.md) carry the references of everything in them. On import, a reference that already belongs to another record is left out, with a warning. References on OUs are not in these files, and not in the CSV file of the OU tree.
