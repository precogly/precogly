# MCP Server

Precogly includes an MCP server. It lets AI assistants such as Claude.ai, Claude Code, and other MCP clients work with your Precogly instance through its REST API, as you.

## Available tools

| Tool | What it does |
| --- | --- |
| `whoami` | Shows who the connection acts as: your user, whether you are an Admin, your OUs with a level per area, and the connection's scopes. |
| `search` | Finds API endpoints. The assistant writes Python that searches the API's OpenAPI schema for the endpoints, parameters, and request bodies it needs. |
| `execute` | Calls the API. The assistant writes Python that makes the calls and works out the answer, for example counting threats across every page of a listing. |

The assistant's code runs in a sandbox with no network or file access. Its only way to reach Precogly is the API, as you, so it sees only what you can and can do only what you can. Each `execute` run may make 100 API calls, use 100 MB of memory and take 30 seconds.

### Reading and changing data

A new connection can only read. Changing data, such as creating or editing a threat model, needs write access, which you grant the first time the assistant tries a change ([step-up authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization#step-up-authorization-flow)):

1. Precogly refuses the call and tells the client it needs write access.
2. The client opens Precogly's consent page in your browser, now listing both read and write access.
3. You confirm your password and choose **Allow**.
4. The client retries the call, and the change goes through.

![The consent page asking for read and write access](../assets/images/mcp-consent-write-access.png)

The refused call changed nothing, so the retry does not repeat any change. Claude Code supports step-up authorization. A client that does not, such as opencode, reports an authorization error instead. opencode needs `oauth.scope` set to `read write`, as shown under [Other clients](#other-clients).

Your MCP client may ask before running `execute`, because the tool can change data.

### What an assistant cannot do

An assistant cannot attest or approve a threat model version, or submit a risk assessment. It also cannot do what only an Admin can: manage people and access, or change settings, AI providers, the trees and library packs. That holds when the person who connected it is an Admin. Do those in the browser. When an assistant deletes a threat or changes its triage so that requirements stay open, the answer names them.

## Connect an MCP client

The endpoint is `<your Precogly URL>/mcp`. On a local install it is `http://localhost/mcp`.

You do not paste a token anywhere. The first time a client connects, it opens Precogly in your browser. Sign in if you are not already signed in, then confirm your password and choose **Allow**. The client then gets a token that acts as you.

!!! note
    The token has the same levels you have, without the Admin setting. A new password, or deactivating the account, ends it.

The access token lasts 10 hours. The client refreshes it without asking you again, for up to 7 days. After that, you sign in again.

### See and revoke connected clients

**Settings > Authorized apps** lists every client that can act as you, with the access it has and the date it was added. **Revoke access** ends that client's access at once, including any session it has open. To use it again, you approve it again.

![Settings > Authorized apps, with one client that can read and write and one that can only read](../assets/images/mcp-authorized-applications.png)

### Claude.ai

1. Go to **Settings > Connectors > Add custom connector**.
2. Enter the name `Precogly` and the URL `https://precogly.example.com/mcp`. Use your own domain.
3. Keep the detected defaults (Sign in now, Register automatically).
4. Sign in to Precogly when the browser opens, and approve access.

Claude.ai connects from the internet, so your Precogly must be reachable on a public HTTPS address. See [Self-hosting notes](#self-hosting-notes).

### Claude Code

Add the server from the command line:

```bash
claude mcp add --transport http precogly http://localhost/mcp
```

Or add it to the `.mcp.json` file in your project:

```json
{
  "mcpServers": {
    "precogly": {
      "type": "http",
      "url": "http://localhost/mcp"
    }
  }
}
```

Use your own URL for a deployed instance. Then run `/mcp` inside Claude Code and choose **Authenticate** to sign in through your browser.

### Other clients

Any client that supports the MCP remote transport can connect to the endpoint. The endpoint uses OAuth 2.0 with dynamic client registration, so the client registers itself.

For example, [opencode](https://opencode.ai) reads this from `opencode.json`:

```json
{
  "mcp": {
    "precogly": {
      "type": "remote",
      "url": "http://localhost/mcp",
      "enabled": true
    }
  }
}
```

Then run:

```bash
opencode mcp auth precogly     # discovery, registration, browser consent
opencode mcp list              # shows "connected"
```

opencode does not support step-up authorization, so a change fails with "requires user authorization". To give it write access, add an `oauth` entry asking for both scopes, then run `opencode mcp auth precogly` again:

```json
{
  "mcp": {
    "precogly": {
      "type": "remote",
      "url": "http://localhost/mcp",
      "enabled": true,
      "oauth": { "scope": "read write" }
    }
  }
}
```

With this entry, every new opencode connection can write as soon as you approve it.

## Self-hosting notes

The MCP endpoint runs inside the Precogly backend. You do not deploy a separate service.

Its address follows `FRONTEND_URL`. Set these only when MCP clients use another address than people do:

| Variable | Meaning | Default |
| --- | --- | --- |
| `MCP_RESOURCE_URL` | The full public URL of the endpoint, for example `https://precogly.example.com/mcp`. | `http://localhost/mcp` |
| `MCP_ISSUER_URL` | The public root URL of Precogly, for example `https://precogly.example.com`. | `http://localhost` |

`MCP_RESOURCE_URL` must be the exact URL clients use to reach Precogly. Tokens are issued for that address and checked against it. If it is wrong, every token is rejected.

Precogly's web server already sends these paths to the backend. If you route paths yourself, include them:

- `/mcp`
- `/o/*` (authorization, token and client registration endpoints)
- `/.well-known/*` (discovery documents)

Do not run gunicorn with `--preload`. The MCP endpoint starts its own background thread in each worker.

For a complete setup with Caddy and automatic TLS, see [Self-Hosting on AWS](self-hosting-aws.md).

## Troubleshooting

**The client says it cannot discover or register.** The proxy may not be routing `/.well-known/*` and `/o/*` to the backend. The client finds the sign-in address from the 401 response of `/mcp`, so all three paths must work.

**Sign-in works but tool calls fail with an invalid token.** `MCP_RESOURCE_URL` does not match the URL the client connects to. Set it to the exact public URL, including `/mcp`, and restart the backend.

**502 from `/mcp`.** The backend container is not running. Check the container status and the backend logs.

**421 "Invalid Host header".** The MCP server only accepts requests addressed to `localhost`, `127.0.0.1` or `::1`. Behind a reverse proxy that forwards your public host name, it rejects every request. This is a known issue and is not yet fixed.

**Redirect loop on login.** The proxy headers are not trusted by Django. See the matching entry in the [AWS guide](self-hosting-aws.md).
