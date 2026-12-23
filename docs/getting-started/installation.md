# Installation

Precogly runs in Docker with a React frontend, a Django backend, and a PostgreSQL database.

## Install a release

With Docker and the Compose plugin installed, open a new directory and download
both files from the same release:

```bash
curl -fLO https://github.com/precogly/precogly/releases/download/v0.6.0/docker-compose.yml
curl -fLO https://github.com/precogly/precogly/releases/download/v0.6.0/.env.example
cp .env.example .env
# Edit .env: set SECRET_KEY, POSTGRES_PASSWORD, PRECOGLY_ORG_NAME and
# PRECOGLY_FIRST_ADMIN_EMAIL before starting.
docker compose up -d
```

Use the tag of a [release with install files](https://github.com/precogly/precogly/releases).
See [release configuration](configuration.md#release-install) for the required values.

The first start creates your organization and its first Admin from those two
settings, then prints a one-time link where the Admin sets a password:

```bash
docker compose logs backend | grep "one-time link"
```

Open the link, set the password, and sign in at [http://localhost](http://localhost).
The link works once and expires after 3 days. If it expires, print a new one:

```bash
docker compose exec backend python manage.py issue_setup_link admin@example.com
```

Setup runs only while the database has no organization, so nobody can claim the
server again after the first start.

### Upgrade a release install

From the same install directory, download the new release's `docker-compose.yml`
over the existing file. Keep your `.env` and use the same Compose project so it
continues using the same Postgres volume. Then run:

```bash
docker compose pull
docker compose up -d
```

The backend applies migrations on startup.

!!! note "Upgrading from 0.5"
    v0.6.0 does not migrate data from v0.5. Install it with a fresh database.

## Run from source

### Prerequisites

You need the following installed on your machine:

| Tool              | Minimum Version | Check with            |
| ----------------- | --------------- | --------------------- |
| **Docker**        | 20.10+          | `docker --version`    |
| **Docker Compose** | 2.0+           | `docker compose version` |
| **Git**           | 2.0+            | `git --version`       |

!!! tip "Docker Desktop"
    On macOS and Windows, [Docker Desktop](https://www.docker.com/products/docker-desktop/) includes Docker, Docker Compose and the engine that runs containers. On Linux, you may need to install the [Compose plugin](https://docs.docker.com/compose/install/linux/) separately.

!!! warning "Homebrew on macOS"
    `brew install docker` installs only the command-line tool. It does not include Compose or a container engine, so `docker compose` will not work. Install Docker Desktop instead, or see [Unknown flag: --build](#unknown-flag-build) below for a Homebrew-only setup.

### 1. Clone the repository

```bash
git clone https://github.com/precogly/precogly.git
cd precogly
```

### 2. Start the application

```bash
docker compose up --build
```

This builds and starts four containers:

| Service          | Host port | Description                                      |
| ---------------- | --------- | ------------------------------------------------ |
| `frontend`       | 5173      | React development server                         |
| `backend`        | 8000      | Django API server                                |
| `db`             | 5432      | PostgreSQL 16 database                           |
| `lmstudio-proxy` | None      | Development-only forwarder to a host AI provider |

On first launch, the backend automatically:

1. Runs database migrations
2. Seeds demo data: a superuser, two organizations, three demo library packs, and sample threat models

### 3. Log in

Open [http://localhost:5173](http://localhost:5173) and log in with the demo credentials:

| Field        | Value                |
| ------------ | -------------------- |
| **Email**    | `admin@precogly.dev` |
| **Password** | `admin123`           |

Two further accounts are seeded alongside it, sharing the same password. Both exist so
that role and multi-tenancy behaviour can be exercised locally, and neither is needed to
work through the product:

| Email                  | Organization      | Role          |
| ---------------------- | ----------------- | ------------- |
| `analyst@precogly.dev` | Demo Organization | Member        |
| `contoso@precogly.dev` | Contoso Financial | Security Team |

The seed prints all three as a table when it finishes, so the credentials are also in the
`docker compose up` output.

## Environment Variables

Precogly works out of the box with sensible defaults. To customize settings, copy the example environment file and edit it:

```bash
cp .env.example .env
```

### Available Variables

| Variable                 | Default                        | Description                          |
| ------------------------ | ------------------------------ | ------------------------------------ |
| `POSTGRES_DB`            | `precogly`                     | Database name                        |
| `POSTGRES_USER`          | `precogly`                     | Database user                        |
| `POSTGRES_PASSWORD`      | `precogly_dev_password`        | Database password                    |
| `SECRET_KEY`             | insecure dev key               | Django secret key                    |
| `DEBUG`                  | `True`                         | Django debug mode                    |
| `ALLOWED_HOSTS`          | `localhost,127.0.0.1`          | Hosts the backend will accept        |
| `CORS_ALLOWED_ORIGINS`   | `http://localhost:5173`        | Origins allowed for CORS requests    |
| `FRONTEND_URL`           | `http://localhost:5173`        | Frontend URL used by the backend     |

!!! warning "Production"
    Never use the default `SECRET_KEY` or `POSTGRES_PASSWORD` in production. See [Configuration](configuration.md) for production setup.

## Stopping and Resetting

### Stop the application

```bash
docker compose down
```

### Reset the database

To start fresh and wipe all data:

```bash
docker compose down -v
docker compose up --build
```

The `-v` flag removes the PostgreSQL data volume. On the next start, the database is recreated and re-seeded.

Use this reset after pulling changes that alter migrations or seed data, or when local demo data no longer matches the current branch. A normal `docker compose down` stops containers but keeps the database volume, so old schema/data can survive rebuilds.

## Troubleshooting

### Unknown flag: --build

If `docker compose up --build` fails with `unknown flag: --build`, the Compose plugin is not installed. Docker does not recognise `compose` as a command, so it rejects the flag that follows. A related sign is the warning `DEPRECATED: The legacy builder is deprecated`, which means the buildx plugin is missing too.

Run `docker compose version` to confirm. To fix it, install [Docker Desktop](https://www.docker.com/products/docker-desktop/), which includes everything. If you prefer Homebrew on macOS, install a container engine and the plugins:

```bash
brew install colima docker-compose docker-buildx
colima start
```

Then follow the steps Homebrew prints to register `docker-compose` and `docker-buildx` as Docker plugins (they go in `cliPluginsExtraDirs` in `~/.docker/config.json`).

### Port conflicts

If port 5173, 8000, or 5432 is already in use, stop the conflicting service or change the port mapping in `docker-compose.yml`.

### Container won't start

Check the logs for a specific container:

```bash
docker compose logs backend
docker compose logs frontend
docker compose logs db
```

### Database connection errors

The backend waits for PostgreSQL to be healthy before starting. If you see connection errors, ensure the `db` container is running:

```bash
docker compose ps
```

If the database container is unhealthy, try resetting it with `docker compose down -v` and restarting.
