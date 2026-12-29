# Development Setup

Use this guide to work on Precogly's own code or documentation. To use Precogly, follow [Installation](../getting-started/installation.md) instead.

The development stack is `docker-compose.dev.yml`. It runs the web page, the API and the database, and shows edits to `backend/`, `frontend/src/`, `mcp/` and `libraries/` at once. Rebuild after you change dependencies, a Dockerfile or other files.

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

The frontend talks to the backend through Vite's development proxy. The browser sends API requests to `/api`, and Vite forwards them to the backend container using the `API_URL` value from `docker-compose.dev.yml`.

The `lmstudio-proxy` service shares the backend network and forwards `localhost:1234` to an OpenAI-compatible model server on the host. It has no host port of its own.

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
docker compose -f docker-compose.dev.yml up --build
```

To leave out `-f docker-compose.dev.yml` in the commands below, run this once in your terminal:

```bash
export COMPOSE_FILE=docker-compose.dev.yml
```

| What | Where |
| --- | --- |
| Precogly | [http://localhost:5173](http://localhost:5173) |
| The API | [http://localhost:8000/api/docs/](http://localhost:8000/api/docs/) |
| The database | `localhost:5432` |

Precogly starts empty, as for everyone. Create your account and organization on the first screen. **Libraries** offers three small packs from `libraries/packs/` next to the catalog, so you can work without internet access.

The development stack and `docker-compose.yml` keep their data in the same volume. Run one of the two at a time.

## Daily Development Commands

```bash
docker compose ps
docker compose logs backend
docker compose down
```

## Start Over

The database survives rebuilds. When it no longer matches the migrations of your branch, or you want to see the first screen again:

```bash
docker compose down -v
docker compose up --build
```

`-v` deletes the data.

## Pack Catalog Settings

On the development stack, the Libraries page lists the three packs in `libraries/packs/` plus every pack in the [library-packs](https://github.com/precogly/library-packs) catalog. These backend environment variables control the catalog (see `backend/config/settings/base.py`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PACK_CATALOG_URL` | `https://github.com/precogly/library-packs/releases/download/catalog-v0.6/catalog.json` | Where the catalog is read from. See [Configuration](../getting-started/configuration.md#library-packs). |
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

## Frontend Workflow

The frontend container runs Vite on port `5173`. API calls use `/api` in the browser and are proxied by Vite to the backend container through the `API_URL` value in `docker-compose.dev.yml`.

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

Browser tests run with Playwright against the development stack. They need an **empty** installation, because the first one tests the first screen: it creates the organization, adds a product and invites a colleague. The other specs share that organization, and can run again on it. Their accounts are in `frontend/e2e/helpers.ts`.

```bash
docker compose down -v && docker compose up -d --build   # deletes your local data
cd frontend
npx playwright install chromium   # first run only
npx playwright test               # everything
npx playwright test --project=signed-in
```

The guest editor specs are in the `chromium` project. Specs live beside their feature under `__tests__/e2e/`; one that signs in is named `*.signed-in.spec.ts`. To keep your own data, run the tests against a second stack on other ports, with `E2E_BASE_URL` and `E2E_API_URL`. CI runs the same command in the `e2e` job.

Frontend changes should include screenshots or a short screen recording in the pull request description.

## Backend Workflow

The backend container runs migrations and starts Django on port `8000`. To run backend commands inside the same environment as the app:

```bash
docker compose exec backend python manage.py migrate
docker compose exec backend python -m pytest
```

For direct local backend work, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run commands from `backend/`:

```bash
cd backend
uv sync                                # creates .venv from uv.lock
uv run python manage.py migrate
uv run python -m pytest
```

`uv sync` installs the base and `dev` dependency groups; add `--group prod` for the deployment runtime (gunicorn). Tests always use `config.settings.test`; `manage.py` defaults to the development module.

To add or remove a dependency, use `uv add` / `uv remove` rather than editing `pyproject.toml` by hand.

`backend/openapi.yml` is the generated API schema, committed so API changes show in review. Don't edit it by hand. The pre-commit hook regenerates it and fails the commit if it changed; stage it and commit again. To regenerate it yourself, run `uv run python manage.py spectacular --file openapi.yml` from `backend/`. release-please updates its version at each release, using the two `x-release-please` lines around it.

### When you release a version

A test opens a file that each earlier release wrote, so that a change to the format never locks people out. Before a release, write the file of that version and commit it with the release:

```bash
docker compose exec -e WRITE_RELEASE_FILE=1 backend python -m pytest apps/threat_models/tests/test_release_files.py
```

It lands in `backend/apps/threat_models/tests/fixtures/releases/`.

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

If ports `5173`, `8000`, or `5432` are already in use, stop the conflicting process or change the port mapping in `docker-compose.dev.yml`. Keep any changed local port mappings out of the pull request unless the project intentionally needs them.

For a local PostgreSQL conflict, change only the host side of the database port mapping in `docker-compose.dev.yml`, for example from `"127.0.0.1:5432:5432"` to `"127.0.0.1:5433:5432"`, then keep that local change out of your pull request:

```bash
docker compose up --build
```
