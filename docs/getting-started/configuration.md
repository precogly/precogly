# Configuration

Precogly runs without any settings. To change one, copy the example file and edit it:

```bash
cp .env.example .env
docker compose up -d
```

Never commit `.env`.

## The settings that matter

| Variable | Default | Description |
| --- | --- | --- |
| `FRONTEND_URL` | _(empty)_ | The address people open, such as `https://precogly.example.com`, without a `/` at the end. Emails and connected apps use it. **Set it on a server.** |
| `PRECOGLY_PORT` | `80` | The port on this machine. `127.0.0.1:8080` opens it only to a proxy on the same machine |
| `POSTGRES_PASSWORD` | a published default | The database password. Set it before the first start: the database keeps the one it was made with. No port of the database is open |

## HTTPS

An address in `FRONTEND_URL` that starts with `https://` turns on the redirect to HTTPS, HSTS for one year (including subdomains) and secure cookies.

Precogly holds no certificate itself. Put a proxy in front that does, and that sends `X-Forwarded-Proto`.

## Keys

Precogly makes two keys on the first start and keeps them in the `keys_data` volume:

| Variable | Used for |
| --- | --- |
| `SECRET_KEY` | Signs sign-ins, reset links and invitation links |
| `AI_SECRET_KEY` | Encrypts the saved API keys and the mail password |

Set them only to keep them somewhere else, such as a secrets manager. `SECRET_KEY` needs at least 32 random characters:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(50))"
```

`AI_SECRET_KEY` has its own format:

```bash
docker compose exec backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

A new `SECRET_KEY` signs everyone out. After a new `AI_SECRET_KEY`, enter the saved API keys and the mail password again.

## Email

Email is optional. It sends invitations and password reset links. Set it up in the app under **Settings > Organization**: mail server, port, security (STARTTLS, TLS or none), username, password and from address. Use the test button to check it. Without email, an Admin copies links and sends them.

## AI

See [AI Features](../guides/ai-features.md) for setting up a provider in the app. These variables set a fallback provider for the whole installation:

| Variable | Default | Description |
| --- | --- | --- |
| `AI_SUGGESTIONS_ENABLED` | `False` | Turn the fallback provider on |
| `AI_BASE_URL` | `http://localhost:1234/v1` | OpenAI-compatible base URL |
| `AI_MODEL` | `local-model` | Model name sent to the endpoint |
| `AI_API_KEY` | _(empty)_ | Key for the endpoint, if it needs one |
| `AI_REQUEST_TIMEOUT` | `60` | Seconds before a request times out |

### A model on the same machine

Precogly runs in a container, so `localhost` is not your machine. This setting forwards port 1234, where LM Studio listens:

```bash
COMPOSE_PROFILES=local-ai
AI_PROVIDER_URL_POLICY=allow-loopback
```

The address of the model is then `http://localhost:1234/v1`.

### Which model addresses are allowed

An Admin sets the model endpoint in Settings and Precogly
fetches that URL from the server, so `AI_PROVIDER_URL_POLICY` bounds where those
requests can go.

| Value            | Permits                                          | Default in    |
| ---------------- | ------------------------------------------------ | ------------- |
| `allow-loopback` | `127.0.0.0/8` and `::1`, plus public addresses    | the development stack |
| `deny-private`   | Public addresses only                            | Precogly |

A saved address must not make the server send requests inside your network, so only
public addresses work by default. The development stack permits loopback, because
developers run a model on the same machine.

Set `allow-loopback` when the model really does run beside Precogly.

Neither value permits private or link-local ranges: `169.254.169.254` and
`10.0.0.0/8` are refused under both. `allow-loopback` reaches a model on the same
host; it does not reach the cloud metadata service.

## Library packs

`PACK_CATALOG_URL` says where the catalog of the **Libraries** page is.

- **Network.** The server needs outbound HTTPS to github.com and GitHub's release download hosts. Without it the page says that the pack library could not be reached. Imported packs still work, and you can upload a pack as a file.
- **Default.** `https://github.com/precogly/library-packs/releases/download/catalog-v0.6/catalog.json`, the catalog for v0.6. A pack published there reaches you within about 10 minutes.
- **Freeze to one release.** Set `https://github.com/precogly/library-packs/releases/download/<tag>/catalog.json`, with a release tag.
- **Turn it off.** Set it to an empty value. Only imported packs are listed.
- **Offline sites.** On another machine, download a release's `catalog.json` and every `.tar.gz` file from [the library-packs releases](https://github.com/precogly/library-packs/releases). Put them in one folder on an internal web server and set `PACK_CATALOG_URL` to that `catalog.json`.

Only `http://` and `https://` addresses are accepted. With any other, the backend does not start, and the error `precogly.E002` names the address.

## MCP

Precogly serves an [MCP server](../guides/mcp.md) at `/mcp`. Its address follows `FRONTEND_URL`. When you use another port without `FRONTEND_URL`, set `FRONTEND_URL=http://localhost:8080` for MCP clients.

`MCP_RESOURCE_URL` and `MCP_ISSUER_URL` override the two addresses, for a setup where MCP clients use another one. Tokens are checked against `MCP_RESOURCE_URL`, so it must be the exact URL that clients connect to.

## The Django admin

Precogly has a second, technical panel at `/admin/` that shows the database records. It is **off by default**: `/admin/` answers "not found". You don't need it to run Precogly, and Precogly's own Admins have no access to it.

Whoever signs in there can read and change nearly everything, past the access levels and approvals. There is no limit on password guesses and no second sign-in step. So turn it on only while you need it:

1. Set `DJANGO_ADMIN_ENABLED=True` in `.env` and run `docker compose up -d`.
2. Make an account for it, with a long, unique password: `docker compose exec backend python manage.py createsuperuser`.
3. On a server, let only your own network or VPN reach `/admin/`. Set that in the proxy in front of Precogly.
4. When you are done, remove the setting and run `docker compose up -d` again.

The development stack has it on.

Locked out of Precogly? You don't need the panel: `docker compose exec backend python manage.py admin_link` prints a password reset link for an Admin.

## Less common

| Variable | Default | Description |
| --- | --- | --- |
| `ALLOWED_HOSTS` | the host in `FRONTEND_URL`, `localhost` and `127.0.0.1` | Host names the backend answers to. Without `FRONTEND_URL`, any |
| `POSTGRES_DB`, `POSTGRES_USER` | `precogly` | Database name and user |

## Showing Precogly inside another tool

Precogly refuses to load in a frame on another site. `frontend/nginx.conf` and `frontend/vercel.json` send `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`. To embed Precogly in another tool, change `frame-ancestors 'none'` to list the tool's address, for example `frame-ancestors https://risk-tool.example`, and remove the `X-Frame-Options` header, which has no supported way to allow one site.
