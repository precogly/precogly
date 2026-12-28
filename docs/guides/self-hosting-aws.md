# Self-Hosting Precogly on AWS with Docker Compose, Caddy, and Remote MCP

Deploy Precogly on a single EC2 instance with TLS and a publicly reachable MCP endpoint. It suits workshops and small teams.

## What you get

| Component | Role |
| --- | --- |
| EC2 (t3.medium) | Hosts everything |
| Docker Compose | Runs Precogly: the database, the backend and the web page |
| Caddy | Reverse proxy with automatic Let's Encrypt TLS |
| MCP endpoint | OAuth-protected, reachable by Claude.ai, Claude Code, and other MCP clients |

## Prerequisites

- An AWS account
- A domain you control (this guide uses `precogly.example.com` as an example)
- An SSH key pair

## 1. Launch an EC2 instance

1. Open the EC2 console and select a region close to your audience (e.g. `eu-central-1` for Europe).
2. Click **Launch instances** with these settings:

| Setting | Value |
| --- | --- |
| Name | `precogly` (or any name) |
| AMI | Ubuntu Server 26.04 LTS |
| Instance type | `t3.medium` (2 vCPU, 4 GiB RAM) |
| Key pair | Select or create one (.pem format for macOS/Linux) |
| Security group | Allow SSH (22), HTTP (80), HTTPS (443) from anywhere |
| Storage | 20 GiB gp3 |

3. Launch the instance.

If you downloaded a new key pair, restrict its permissions:

```bash
chmod 400 ~/Downloads/your-key.pem
```

## 2. Allocate an Elastic IP

An Elastic IP gives your instance a fixed public address that survives reboots.

1. Go to **EC2 > Network & Security > Elastic IPs**.
2. Click **Allocate Elastic IP address**, then **Allocate**.
3. Select it, then **Actions > Associate Elastic IP address**.
4. Pick your instance and click **Associate**.

Note the IP address. You will need it for DNS and SSH.

## 3. Point your domain at the instance

In your DNS provider, add an A record:

| Type | Host | Value |
| --- | --- | --- |
| A | `precogly` (or your chosen subdomain) | Your Elastic IP |

DNS propagation can take a few minutes to a couple of hours.

## 4. SSH in and install Docker

```bash
ssh -i ~/Downloads/your-key.pem ubuntu@<your-elastic-ip>
sudo apt update && sudo apt install -y docker.io docker-compose-v2
sudo usermod -aG docker ubuntu
exit
```

Log back in for the group change to take effect:

```bash
ssh -i ~/Downloads/your-key.pem ubuntu@<your-elastic-ip>
```

## 5. Clone the repo

```bash
git clone --branch v0.6.0 https://github.com/precogly/precogly.git
cd precogly
```

## 6. Set the address and the database password

Make a random password:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

Create `.env` with your own domain and that password:

```bash
cat > .env << 'EOF'
FRONTEND_URL=https://precogly.example.com
POSTGRES_PASSWORD=<the password>
PRECOGLY_PORT=127.0.0.1:8080
EOF
```

`PRECOGLY_PORT` opens Precogly only to this machine, so that everyone else comes in through Caddy. The other settings follow the address. See [Configuration](../getting-started/configuration.md).

## 7. Install Caddy

Caddy holds the certificate, and gets and renews it by itself.

```bash
sudo apt install -y caddy
sudo tee /etc/caddy/Caddyfile << 'EOF'
precogly.example.com {
    reverse_proxy 127.0.0.1:8080
}
EOF
sudo systemctl reload caddy
```

Replace `precogly.example.com` with your domain.

## 8. Start Precogly

```bash
docker compose up --build -d
```

The database is set up by itself. `docker compose ps` shows when the backend is healthy.

## 9. Create the organization

Open `https://precogly.example.com` straight away and create your account and organization. **Whoever opens it first can claim it.** After that, the first screen is closed for good and people need an invitation.

The full packs come from the **Libraries** page. Import them, then set them on your portfolio items. See [Library Packs](../concepts/library-packs.md), and [Configuration](../getting-started/configuration.md#library-packs) for a server without internet access.

## 10. Connect an MCP client

### Claude.ai

1. Go to **Settings > Connectors > Add custom connector**.
2. Name: `Precogly`, URL: `https://precogly.example.com/mcp`.
3. Keep the detected defaults (Sign in now, Register automatically).
4. Sign in with your Precogly account and approve access.

### Claude Code

Add the server from the command line:

```bash
claude mcp add --transport http precogly https://precogly.example.com/mcp
```

Or add it to the `.mcp.json` file in your project:

```json
{
  "mcpServers": {
    "precogly": {
      "type": "http",
      "url": "https://precogly.example.com/mcp"
    }
  }
}
```

Then run `/mcp` inside Claude Code and choose **Authenticate** to sign in through your browser.

### Other MCP clients

Any client that supports the MCP remote transport can connect to `https://precogly.example.com/mcp`. The endpoint uses OAuth 2.0 with dynamic client registration (RFC 7591).

## Updating

SSH in, move to the new release and rebuild:

```bash
cd ~/precogly
git fetch --tags
git checkout <release-tag>
docker compose up --build -d
```

Upgrading from v0.5 needs an empty database. Read [Upgrading to v0.6.0](../getting-started/upgrading.md) first.

## Stopping and cost management

Stop the instance when not in use to avoid compute charges:

```bash
# From the AWS console: select instance > Instance state > Stop instance
```

You only pay for EBS storage (~$1.60/mo for 20 GiB) while stopped. The Elastic IP is free while attached to a running instance but costs ~$3.60/mo while the instance is stopped. Release the Elastic IP if you stop for an extended period (you will get a new IP on next allocation).

## Troubleshooting

**The page does not open:** `docker compose ps` and `docker compose logs backend`. A common cause is a `POSTGRES_PASSWORD` changed after the first start: put the old one back.

**HTTPS does not work:** `sudo journalctl -u caddy`. Caddy needs ports 80 and 443 open in the security group, and the DNS record must point to your Elastic IP.

**An MCP client cannot sign in:** check that `FRONTEND_URL` is the exact address you open, without a `/` at the end, and run `docker compose up -d` again.

**Locked out:** `docker compose exec backend python manage.py admin_link` prints a password reset link for an Admin. Add `--email` to choose which one.
