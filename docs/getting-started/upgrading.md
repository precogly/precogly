# Upgrading to v0.6.0

v0.6.0 starts with an **empty database**. There is no data migration from v0.5. Your accounts, teams, threat models, packs, reviews and evidence do not move over.

You can carry threat models across as files. Do that **before** you upgrade.

## 1. Export from v0.5

While v0.5 is still running:

1. Open each threat model and click **Export TM-BOM**.
2. Keep the `.cdx.json` files.
3. Back up the database, so you can go back:

    ```bash
    docker compose exec -T db pg_dump -U precogly precogly > precogly-v05.sql
    ```

Also save by hand anything the export does not hold: evidence files, reference images, reports, review records, comments and pentest findings.

## 2. Remove your old settings

Move the old `.env` away. v0.6.0 runs without one, and old values such as `DEBUG`, `DJANGO_SETTINGS_MODULE` and `SECRET_KEY` get in the way.

On a server, make a new `.env`:

```bash
FRONTEND_URL=https://precogly.example.com
POSTGRES_PASSWORD=a-strong-database-password
```

What changed:

| Before | Now |
| --- | --- |
| `docker-compose.prod.yml` | Gone. `docker-compose.yml` is the one way to run Precogly |
| Port 5173 on a laptop | Port 80: open `http://localhost`. `PRECOGLY_PORT` changes it |
| `SECRET_KEY` and `AI_SECRET_KEY` in `.env` | Precogly makes them itself |
| `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, the two `MCP_` addresses | They follow `FRONTEND_URL` |
| `workshop.py`, the settings file of the AWS guide | Not needed |
| Demo accounts and sample data | Gone. Precogly starts empty |

See [Configuration](configuration.md).

## 3. Start v0.6.0 with a new database

```bash
docker compose down -v      # deletes the database volume
git fetch --tags
git checkout v0.6.0
docker compose up --build
```

!!! warning
    `down -v` deletes all data in the database. Export and back up first.

## 4. Create the first Admin

Open Precogly. The first screen creates your account and your organization. Do this straight after the start: whoever opens it first can claim it.

## 5. Set up the organization

Precogly is designed for one organization per installation. If you had several in v0.5, use a separate installation for each.

1. **OU tree** and **Portfolio tree** in Settings. See [Organization and Portfolio](../concepts/org-hierarchy.md).
2. **People and access.** Fixed roles are replaced by access levels, with presets:

    | Before | Now |
    | --- | --- |
    | Security Team | **Security** preset. Give **Admin** to the people who run settings |
    | Member | **Engineer** preset |
    | (none) | **GRC** and **Auditor** presets |

    See [Roles and Permissions](../concepts/roles-and-permissions.md).

3. **Library packs.** Import them again from **Libraries**. Packs now come from the v0.6 catalog. Then set them on your products in **Settings › Portfolio tree**. See [Library Packs](../concepts/library-packs.md).

Set packs and requirement sets **before** you import threat models, so controls and requirements can link.

## 6. Bring your threat models back

The v0.6.0 server **does not accept v0.5 files**. v0.5 wrote an earlier draft of CycloneDX 2.0. Convert each file with the guest editor:

1. Open `/guest` on your v0.6.0 installation.
2. Open the v0.5 `.cdx.json` file. A notice says it was converted.
3. **Save** it. The saved file uses the current format.
4. In **Portfolio**, open the product or system, go to **Threat Models** and click **Import TM-BOM**.
5. Read the warnings.

### What comes across

- Diagrams, components, zones, boundaries, flows and data assets.
- Threats, their targets, numbers, triage decisions and reasons.
- Controls. Statuses change: Verified becomes Implemented, Gap becomes Recommended, Waived becomes Rejected, Platform becomes Proposed.
- Use cases, abuse cases, business objectives and assumptions.
- A threat's old rating becomes its severity. Info becomes Negligible.

### What does not

- **Risks and risk assessments.** The import skips risks. Enter them again on the product or system.
- **Evidence.** Add it again as text and links. Files cannot be uploaded as evidence.
- **Verified** controls. A control is verified again by evidence that someone else reviews.
- **Approvals and reviews.** Every imported model starts unsigned.
- **Teams and owners** who are not people in the new organization.
- Comments, pentest findings and reference images.

Controls get new `C` numbers where needed, because numbers are now unique across the organization.

See [Importing and Exporting](../guides/importing-exporting.md).

## What was removed

Teams, business units, the system inventory, magic links and sharing, the old review flow, the Risk Analysis and Pentest tabs, sufficiency, waivers, compliance drift, and file uploads as evidence. The [changelog](../changelog.md) says what replaces each.
