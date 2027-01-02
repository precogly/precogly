# Installation

Precogly runs in Docker, the same way on a laptop and on a server.

## Prerequisites

| Tool | Minimum version | Check with |
| --- | --- | --- |
| **Docker Engine** | 25.0 | `docker --version` |
| **Docker Compose** | 2.24 | `docker compose version` |
| **Git** | 2.0 | `git --version` |

!!! tip "Docker Desktop"
    On macOS and Windows, [Docker Desktop](https://www.docker.com/products/docker-desktop/) includes everything. On Linux, you may need to install the [Compose plugin](https://docs.docker.com/compose/install/linux/) separately.

!!! warning "Homebrew on macOS"
    `brew install docker` installs only the command-line tool, without Compose or an engine. Install Docker Desktop instead, or see [Unknown flag: --build](#unknown-flag-build).

## Start Precogly

```bash
git clone --branch v0.6.0 https://github.com/precogly/precogly.git
cd precogly
docker compose up --build
```

Coming from v0.5? Read [Upgrading to v0.6.0](upgrading.md) first.

Open [http://localhost](http://localhost). There is nothing to set first.

If another program already uses port 80, choose another port:

```bash
echo "PRECOGLY_PORT=8080" >> .env
docker compose up --build
```

Then open `http://localhost:8080`.

## Create your organization

The first screen asks for your email, your name, a password and the name of your organization. You become its first **Admin**.

!!! warning
    Whoever opens a new installation first can claim it. On a server, do this straight after the start.

Precogly is designed for one organization per installation. To serve two companies, run two installations, each with its own database.

Precogly starts empty. The **setup guide** on the Portfolio page lists what to do next. You tick the steps yourself, and can hide the list. Bring it back with **Setup guide** in the menu under your name.

Next: [Quickstart](quickstart.md).

## On a server

1. Put the address people will open in `.env`:

    ```bash
    FRONTEND_URL=https://precogly.example.com
    POSTGRES_PASSWORD=a-strong-database-password
    ```

    Write the address without a `/` at the end. Set the database password **before** the first start: the database keeps the one it was made with.

2. Put a proxy that holds the certificate in front, such as Caddy or a load balancer. It must send the `X-Forwarded-Proto` header. Most do.
3. Start it in the background: `docker compose up --build -d`.

[Self-Hosting on AWS](../guides/self-hosting-aws.md) shows every step. [Configuration](configuration.md) lists all settings.

## Stop, update, start over

| To | Run |
| --- | --- |
| Stop | `docker compose down` |
| Update | `git fetch --tags`, `git checkout <release>`, then `docker compose up --build -d` |
| Delete everything and start over | `docker compose down -v` |

!!! warning
    `down -v` deletes the database, the uploaded images and the keys. There is no way back without a backup.

## Back up

Two things matter: the database, and the keys that read the saved passwords and API keys in it.

```bash
docker compose exec -T db pg_dump -U precogly precogly > precogly.sql
docker compose cp backend:/app/keys ./precogly-keys
docker compose cp backend:/app/backend/media ./precogly-images
```

Keep the keys as safe as a password. Whoever has them can sign in as anyone.

## Locked out

If no Admin can sign in, someone with access to the server prints a password reset link:

```bash
docker compose exec backend python manage.py admin_link
```

Add `--email` to choose which Admin.

## Troubleshooting

### Unknown flag: --build

The Compose plugin is not installed, so Docker does not know the word `compose`. `docker compose version` confirms it. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/). With Homebrew on macOS, install an engine and the plugins:

```bash
brew install colima docker-compose docker-buildx
colima start
```

Then follow the steps Homebrew prints to register `docker-compose` and `docker-buildx` as Docker plugins (they go in `cliPluginsExtraDirs` in `~/.docker/config.json`).

### The page does not open

```bash
docker compose ps
docker compose logs backend
```

The page opens once the backend is ready, which takes a little longer on the first start.

### Password authentication failed

`POSTGRES_PASSWORD` was changed after the first start. Put the old one back.

### Everyone is sent to HTTPS, and it does not work

`FRONTEND_URL` starts with `https://`, so Precogly only works over HTTPS. Either no proxy holds a certificate, or the proxy does not send `X-Forwarded-Proto`.
