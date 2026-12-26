# Configuration

Precogly is configured through environment variables defined in a `.env` file at the project root. A commented example is provided at `.env.example`:

```bash
cp .env.example .env
```

For local development, Precogly works out of the box without a `.env` file. Sensible defaults are built into the Docker Compose configuration. The `.env` file is only needed when you want to override defaults or deploy to production.

## Environment Variables

The values below reflect what `.env.example` provides for local development.

### Database

| Variable            | Dev Value                | Description          |
| ------------------- | ------------------------ | -------------------- |
| `POSTGRES_DB`       | `precogly`               | Database name        |
| `POSTGRES_USER`     | `precogly`               | Database user        |
| `POSTGRES_PASSWORD` | `precogly_dev_password`  | Database password    |
| `DATABASE_URL`      | `postgres://precogly:precogly_dev_password@db:5432/precogly` | Full connection string (uses `db` hostname inside Docker) |

### Django

| Variable                  | Dev Value                           | Description                |
| ------------------------- | ----------------------------------- | -------------------------- |
| `SECRET_KEY`              | `django-insecure-dev-key-change-in-production` | Django secret key |
| `DEBUG`                   | `True`                              | Enable debug mode          |
| `ALLOWED_HOSTS`           | `localhost,127.0.0.1`               | Accepted hostnames         |
| `DJANGO_SETTINGS_MODULE`  | `config.settings.development`       | Settings module to use     |

### CORS & Frontend

| Variable               | Dev Value                                       | Description                       |
| ---------------------- | ----------------------------------------------- | --------------------------------- |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost`          | Origins allowed for API requests |
| `FRONTEND_URL`         | `http://localhost:5173`                          | Used in setup, invitation and password reset links |

### First run

Until the organization exists, the production backend prints a setup link in its log at
every start. The link works for 24 hours. Open it to name the organization and create the
first admin account.

| Variable | Default | Description |
| --- | --- | --- |
| `SETUP_ORGANIZATION_NAME` | _(empty)_ | Fills in the organization name on the setup page |
| `SETUP_ADMIN_EMAIL` | _(empty)_ | Fills in the first admin's email on the setup page |

Run `python manage.py admin_link` in the backend container to get a new link. After setup,
the same command prints a password reset link for an admin who is locked out. Add
`--email` to choose which admin.

### AI model endpoints

An Admin sets the model endpoint in Settings and Precogly
fetches that URL from the server, so `AI_PROVIDER_URL_POLICY` bounds where those
requests can go.

| Value            | Permits                                          | Default in    |
| ---------------- | ------------------------------------------------ | ------------- |
| `allow-loopback` | `127.0.0.0/8` and `::1`, plus public addresses    | development   |
| `deny-private`   | Public addresses only                            | production    |

You do not normally set this. A local install runs a model on the same host, so
development settings permit loopback. Production settings do not, so that a saved
endpoint cannot make the server send requests inside your network.

Set it explicitly to override, most often `allow-loopback` in production when the
model really does run beside Precogly.

Neither value permits private or link-local ranges: `169.254.169.254` and
`10.0.0.0/8` are refused under both. `allow-loopback` reaches a model on the same
host; it does not reach the cloud metadata service.

### MCP endpoint

Precogly serves an [MCP server](../guides/mcp.md) at `/mcp`. These two variables
tell it the public address it is reached at.

| Variable           | Default                     | Description |
| ------------------ | --------------------------- | ----------- |
| `MCP_RESOURCE_URL` | `http://localhost:8000/mcp` | Full public URL of the MCP endpoint, for example `https://yourdomain.com/mcp`. |
| `MCP_ISSUER_URL`   | `http://localhost:8000`     | Public root URL of Precogly, for example `https://yourdomain.com`. MCP clients sign in through it. |

The defaults work for a local install. On any other address, set both.
`MCP_RESOURCE_URL` must be the exact URL clients connect to: tokens are issued for
that address and checked against it, so a mismatch rejects every token.

## Settings Modules

Precogly uses split settings for different environments:

| Module                        | When used   | Key differences                                |
| ----------------------------- | ----------- | ---------------------------------------------- |
| `config.settings.development` | Local dev   | `DEBUG=True`, permissive CORS, debug toolbar   |
| `config.settings.production`  | Deployment  | `DEBUG=False`, HTTPS enforced, strict CORS     |

Set the active module via `DJANGO_SETTINGS_MODULE`.

!!! note "Development overrides"
    The development settings module explicitly enables `DEBUG`, allows all CORS origins, and fixes the accepted host list for the local containers. Changing `DEBUG`, `CORS_ALLOWED_ORIGINS`, or `ALLOWED_HOSTS` in `.env` does not override those development-only values. Use `config.settings.production` and the production Compose configuration when validating deployment settings.

## Production Deployment

Use the production Docker Compose file:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build
```

It needs Docker Compose 2.24.4 or newer. Only port 80 is open. The database and the backend are reachable from the other containers only. Uploaded reference images are kept in the `media_data` volume.

### Required Production Variables

These **must** be set in your `.env` for production:

```bash
SECRET_KEY=your-random-secret-key-here
POSTGRES_PASSWORD=a-strong-database-password
ALLOWED_HOSTS=yourdomain.com
CORS_ALLOWED_ORIGINS=https://yourdomain.com
FRONTEND_URL=https://yourdomain.com
DJANGO_SETTINGS_MODULE=config.settings.production
MCP_RESOURCE_URL=https://yourdomain.com/mcp
MCP_ISSUER_URL=https://yourdomain.com
```

Without the two `MCP_` variables, the [MCP endpoint](../guides/mcp.md) keeps its `localhost` defaults and every client fails to sign in.

!!! warning
    Production does not start with a missing, short or published `SECRET_KEY`. Never use the default `POSTGRES_PASSWORD` either. Generate a random secret key with:

    ```bash
    python3 -c "import secrets; print(secrets.token_urlsafe(50))"
    ```

### What Production Settings Enable

The production settings module automatically configures HTTPS redirect, HSTS, secure cookies, `X-Frame-Options: DENY`, and content type sniffing protection. The frontend is served by nginx as a static bundle.

The frontend also refuses to load in a frame on another site: `frontend/nginx.conf` and `frontend/vercel.json` send `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`. To embed Precogly in another tool, change `frame-ancestors 'none'` to list the tool's address, for example `frame-ancestors https://risk-tool.example`, and remove the `X-Frame-Options` header, which has no supported way to allow one site.

## Email

Email is optional. It sends invitations and password reset links. Set it up in the app under **Settings > Organization**: mail server, port, security (STARTTLS, TLS or none), username, password and from address. Use the test button to check it. Without email, an Admin copies links and sends them.

The mail password is encrypted with `AI_SECRET_KEY`, so set that key before you save one.

## AI

See [AI Features](../guides/ai-features.md) for setting up a provider in the app. These variables set a fallback provider for the whole installation:

| Variable | Default | Description |
| --- | --- | --- |
| `AI_SUGGESTIONS_ENABLED` | `False` | Turn the fallback provider on |
| `AI_BASE_URL` | `http://localhost:1234/v1` | OpenAI-compatible base URL |
| `AI_MODEL` | `local-model` | Model name sent to the endpoint |
| `AI_API_KEY` | _(empty)_ | Key for the endpoint, if it needs one |
| `AI_REQUEST_TIMEOUT` | `60` | Seconds before a request times out |
| `AI_SECRET_KEY` | _(empty)_ | Encrypts saved API keys and the mail password. Generate with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |

For example, for Ollama:

```bash
AI_SUGGESTIONS_ENABLED=True
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=llama3
```

If you change `AI_SECRET_KEY`, enter the saved keys and passwords again.
