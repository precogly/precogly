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

## 2. Change your settings

| Setting | Change |
| --- | --- |
| `SETUP_ORGANIZATION_NAME` | New, optional. Fills in the setup page |
| `SETUP_ADMIN_EMAIL` | New, optional. Fills in the setup page |
| `PACK_CATALOG_URL` | The default now points at the v0.6 catalog. If your `.env` sets the old one, remove it |

No setting was removed. Production now refuses to start with a missing, short or published `SECRET_KEY`, and `docker-compose.prod.yml` opens port 80 only. Email is now set up in the app, under **Settings › Organization**. Invitations and password resets use that server. See [Configuration](configuration.md).

## 3. Start v0.6.0 with a new database

```bash
git fetch --tags
git checkout v0.6.0
docker compose down -v      # deletes the database volume
docker compose up --build
```

For production, add `-f docker-compose.yml -f docker-compose.prod.yml` to the `docker compose` commands.

!!! warning
    `down -v` deletes all data in the database. Export and back up first.

## 4. Create the first Admin

**Production:** the backend prints a setup link in its log. It works for 24 hours. Open it, name the organization and create your account.

```bash
docker compose logs backend
# or print a new link
docker compose exec backend python manage.py admin_link
```

**Development:** `docker compose up` seeds a demo organization instead. See [Installation](installation.md).

## 5. Set up the organization

1. **OU tree** and **Portfolio tree** in Settings. See [Organization and Portfolio](../concepts/org-hierarchy.md).
2. **People and access.** Fixed roles are replaced by access levels, with presets:

    | Before | Now |
    | --- | --- |
    | Security Team | **Security** preset. Give **Admin** to the people who run settings |
    | Member | **Engineer** preset |
    | (none) | **GRC** and **Auditor** presets |

    See [Roles and Permissions](../concepts/roles-and-permissions.md).

3. **Library packs.** Import them again from **Libraries**. Packs now come from the v0.6 catalog. Then set them on your products in **Settings › Portfolio tree**. See [Library Packs](../concepts/library-packs.md).

Set packs and frameworks **before** you import threat models, so controls and requirements can link.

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
