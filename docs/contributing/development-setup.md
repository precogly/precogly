# Development Setup

Use this guide when you want to contribute code or documentation to Precogly. The **recommended local workflow is Docker Compose** because it starts the three core services most contributors need—the React frontend, the Django API, and PostgreSQL—plus a development-only AI model forwarder. You can still run frontend commands such as `npm run dev` directly from `frontend/`, but Docker Compose is the fastest way to get a complete working application with seeded demo data.

The development stack mounts the backend source, the frontend `src/` directory, and the shared `libraries/` directory (the three bundled demo packs) into the containers. That means most frontend and backend code edits are picked up without rebuilding the whole stack. Rebuild when you change dependencies, Dockerfiles, or other files copied into the images during build.

## Local Architecture

```text
Browser
  |
  | http://localhost:5173
  v
frontend
  React + Vite dev server
  |
  | /api and /media requests
  v
backend
  Django + Django REST Framework
  |
  | postgres://db:5432/precogly
  v
db
  PostgreSQL 16
```

The frontend talks to the backend through Vite's development proxy. The browser sends API requests to `/api`, and Vite forwards them to the backend container using the `API_URL` value from `docker-compose.yml`.

The `lmstudio-proxy` service shares the backend network and forwards `localhost:1234` to an OpenAI-compatible model server on the host. It has no host port of its own and is only part of the development stack.

## Prerequisites

Install:

| Tool | Used for |
| --- | --- |
| Docker and Docker Compose | Running the application stack |
| Git | Cloning the repository and preparing pull requests |
| Node.js 22+ | Optional direct frontend workflow |
| [uv](https://docs.astral.sh/uv/getting-started/installation/) | Optional direct backend workflow, and the docs build. Installs its own Python, so a system 3.12 is not needed |

## Start the Stack

From the **repository root**:

```bash
docker compose up --build
```

The first run builds the images, creates the PostgreSQL volume, runs migrations, and seeds demo data. After the services start, open [http://localhost:5173](http://localhost:5173) and log in with:

| Field | Value |
| --- | --- |
| Email | `admin@precogly.dev` |
| Password | `admin123` |

The backend API is available at [http://localhost:8000](http://localhost:8000), and the Django admin is available at [http://localhost:8000/admin](http://localhost:8000/admin) with the same demo credentials.

### The other two demo accounts

The seed creates three accounts across two organizations, all sharing the password
`admin123`. `docker compose up` prints them as a table when seeding finishes.

| Email | Organization | Role |
| --- | --- | --- |
| `admin@precogly.dev` | Demo Organization | Security Team (superuser) |
| `analyst@precogly.dev` | Demo Organization | Member |
| `contoso@precogly.dev` | Contoso Financial | Security Team |

`admin@precogly.dev` is the account to use for working through the product. The other two
exist so that permission and multi-tenancy behaviour is reproducible on a fresh clone.

With one organization whose one user is on the security team, every queryset is scoped to
the organization that user belongs to, so a missing scope and a correct scope return
identical rows — and a role check is indistinguishable from no role check at all. Neither
class of bug can be reproduced, or regression-tested, on a database shaped like that.

`analyst@precogly.dev` is a member of the demo organization and not on its security team,
which is what makes read-versus-write permission differences observable.
`contoso@precogly.dev` belongs to Contoso Financial and to no other organization, so a
listing that leaks across organizations shows up as extra rows rather than as nothing at
all.

## Verify the Stack

Use `docker compose ps` to confirm that all four services are running:

```bash
docker compose ps
```

You should see:

| Service | Expected status |
| --- | --- |
| `frontend` | Running on port `5173` |
| `backend` | Running on port `8000` |
| `db` | Healthy on port `5432` |
| `lmstudio-proxy` | Running (no host port) |

## Daily Development Commands

Run these from the **repository root** unless noted otherwise:

```bash
docker compose ps
docker compose logs backend
docker compose logs frontend
docker compose down
```

Use `docker compose down -v` only when you want to delete the local database volume and reseed from scratch on the next startup.

## Reset Seeded Data

Docker keeps PostgreSQL data in a named volume. That volume survives container rebuilds, so an older local database can drift from the current migrations or seed data after switching branches, pulling new changes, or testing schema-related fixes. When that happens, the app may fail during startup, seed commands may report unexpected constraint errors, or the UI may show stale demo data that does not match the current code.

To reset the local database and reseed from the current branch:

```bash
docker compose down -v
docker compose up --build
```

The `-v` flag deletes the PostgreSQL volume. Use it only for local development data you are comfortable losing.

### Reset after pulling the library-packs change

Reset your dev database after pulling the change that moved the full packs to the library-packs repository. Otherwise the old sample models and the old full packs stay in your database.

What seed does now:

- It imports only the three demo packs and creates two sample models: "Sample AWS Serverless Web App" and "Sample AWS SaaS Tenant Isolation". The RAG / Generative AI sample and the LNG (OT) sample are gone.
- It never touches the network.
- It stops with an error if a demo pack folder is missing.
- On an existing database it adds the demo packs and the SaaS sample next to the data that is already there.
- New threat models are connected to every imported pack, demo packs included.

For installs with real data: packs imported earlier keep working. With the catalog reachable, they show as normal "Library repo" rows. With the catalog off or unreachable, they show "Source not available".

## Pack Catalog Settings

The Libraries page lists the three bundled demo packs plus every pack in the [library-packs](https://github.com/precogly/library-packs) catalog. These backend environment variables control the catalog (see `backend/config/settings/base.py` and `backend/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PACK_CATALOG_URL` | `https://github.com/precogly/library-packs/releases/latest/download/catalog.json` | Where the catalog is read from. The default follows the latest library-packs release, so a pack merged there reaches installs within about 10 minutes with no app release. library-packs publishes a release on every merge that changes a pack, named by date, for example `v2026.11.26.1`. To freeze the packs, set it to one release: `https://github.com/precogly/library-packs/releases/download/<tag>/catalog.json`. Empty turns the catalog off, with no notice shown. Only `http://` and `https://` are accepted: with any other address, such as `file://`, the backend does not start, and the error `precogly.E002` names the address. |
| `PACK_DOWNLOAD_MAX_BYTES` | 20 MB | Largest pack download accepted. |
| `PACK_CATALOG_TTL_SECONDS` | 600 | How long the catalog is kept before it is read again. |

### Testing against a local catalog

To try a pack from a library-packs clone, build a local release and serve it:

```bash
uv run tools/build_release.py --tag v0.0.0-local --packs-dir packs --output-dir dist
python3 -m http.server 8080 --directory dist
```

Start the app with the catalog pointed at it. With the backend in Docker:

```bash
PACK_CATALOG_URL=http://host.docker.internal:8080/catalog.json docker compose up
```

Then open the Libraries page. Your packs show as "Library repo".

### Offline sites

For a site with no internet access, use one route. On another machine, download a release's `catalog.json` and every `.tar.gz` archive from [github.com/precogly/library-packs/releases](https://github.com/precogly/library-packs/releases). Put them in one folder on an internal web server, then set `PACK_CATALOG_URL` to that `catalog.json`.

## Frontend Workflow

The frontend container runs Vite on port `5173`. API calls use `/api` in the browser and are proxied by Vite to the backend container through the `API_URL` value in `docker-compose.yml`.

For direct local frontend work, install dependencies and start Vite from `frontend/`:

```bash
npm install
npm run dev
```

Before opening a frontend pull request, run:

```bash
npm run build
npm run lint
```

Browser tests run with Playwright against the compose stack. The `chromium` project drives the guest editor and needs only the frontend; the `signed-in` project logs in with the seeded demo account (`frontend/e2e/global-setup.ts` fetches a token pair from the API and stores it as Playwright storage state), so the backend must be up and seeded. Specs live beside their feature under `__tests__/e2e/`; a signed-in spec is named `*.signed-in.spec.ts`.

```bash
docker compose up -d
cd frontend
npx playwright install chromium   # first run only
npx playwright test               # both projects
npx playwright test --project=signed-in
```

Set `E2E_API_URL`, `E2E_EMAIL` and `E2E_PASSWORD` to point the signed-in project at another backend or account. CI runs the same command in the `e2e` job.

Frontend changes should include screenshots or a short screen recording in the pull request description.

## Backend Workflow

The backend container runs migrations, seeds demo data, and starts Django on port `8000`. To run backend commands inside the same environment as the app:

```bash
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py seed
docker compose exec backend python -m pytest
```

For direct local backend work, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and a C compiler. The pinned Pillow security fix builds from source and needs the [JPEG, zlib and WebP development libraries](https://pillow.readthedocs.io/en/stable/installation/building-from-source.html) for reference images. Run commands from `backend/`:

```bash
cd backend
uv sync                                # creates .venv from uv.lock
uv run python manage.py migrate
uv run python -m pytest
```

`uv sync` installs the base and `dev` dependency groups; add `--group prod` for the deployment runtime (gunicorn, celery, sentry). `uv run` picks up `DJANGO_SETTINGS_MODULE` from `pyproject.toml`'s pytest settings for tests, and `manage.py` defaults to the development module otherwise.

To add or remove a dependency, use `uv add` / `uv remove` rather than editing `pyproject.toml` by hand.

`backend/openapi.yml` is the generated API schema, committed so API changes show in review. Don't edit it by hand. The pre-commit hook regenerates it and fails the commit if it changed; stage it and commit again. To regenerate it yourself, run `uv run python manage.py spectacular --file openapi.yml` from `backend/`.

## Documentation Workflow

Preview documentation changes locally:

```bash
uvx --from 'mkdocs-material>=9.5,<10.0' mkdocs serve
```

Before opening a documentation pull request, run the strict build to catch broken links, invalid navigation, and Markdown configuration errors:

```bash
uvx --from 'mkdocs-material>=9.5,<10.0' mkdocs build --strict
```

## Troubleshooting

If the frontend loads but API requests fail, check that the backend is healthy with `docker compose ps` and inspect logs with `docker compose logs backend`. If the database is in a bad local state, stop the stack with `docker compose down -v` and start again with `docker compose up --build`.

If ports `5173`, `8000`, or `5432` are already in use, stop the conflicting process or change the port mapping in `docker-compose.yml`. Keep any changed local port mappings out of the pull request unless the project intentionally needs them.

For a local PostgreSQL conflict, change only the host side of the database port mapping in `docker-compose.yml`, for example from `"5432:5432"` to `"5433:5432"`, then keep that local change out of your pull request:

```bash
docker compose up --build
```
