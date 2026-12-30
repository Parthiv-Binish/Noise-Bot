# Oracle Cloud Always Free deployment

This is the free-host alternative for the Noise Bot when Render is unavailable. It runs the existing Docker image on an Ubuntu VM and uses the same Neon/Postgres leader lease as Render.

## 1. Create an Oracle VM

In the Oracle Cloud Console, create an **Always Free eligible** Ubuntu 22.04/24.04 VM in your tenancy's home region. Prefer Ampere A1 (ARM64), 1 OCPU and 6 GB RAM. Do not select paid shapes or paid boot-volume/network options. If the free shape is unavailable, retry later; do not switch to a paid shape.

Assign a public IPv4 address and add an ingress rule for TCP 22 from your own IP. The bot only needs outbound internet access; do not expose its application port publicly.

## 2. Install Docker

SSH into the VM, then run:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker
sudo apt-get install -y docker-compose-plugin
```

## 3. Deploy the bot

```bash
git clone --branch feature/production-foundation https://github.com/Parthiv-Binish/Noise-Bot.git
cd Noise-Bot
cp .env.example .env
nano .env
```

Set the real `DISCORD_TOKEN` and the same production `DATABASE_URL` used by the existing bot. Also copy every other required production environment variable from your current bot configuration. Never commit or share the `.env` file.

Start it using the Oracle-specific Compose file:

```bash
docker compose -f docker-compose.oracle.yml up -d --build
docker compose -f docker-compose.oracle.yml logs -f
```

The container listens for health checks on port 3000 internally. Check it locally with:

```bash
curl http://127.0.0.1:3000/healthz
```

The JSON role should become `active` if this instance owns the database lease. If Render is suspended, the Oracle instance should acquire the lease and connect to Discord. If another instance already owns it, Oracle stays on standby.

## 4. Reboot and maintenance

Docker Compose uses `restart: unless-stopped`, so the container starts again after a VM reboot. Update with:

```bash
git pull
docker compose -f docker-compose.oracle.yml up -d --build
```

Keep the VM within Oracle's Always Free limits. Oracle may reclaim idle Always Free compute, and free capacity is not guaranteed. Monitor the VM and keep a separate copy of the environment configuration securely.

## Important

- Do not run a second bot with a different database URL; both instances must share the same database lease table.
- Keep the existing Render environment intact until Oracle has been verified.
- The supervisor prevents two instances from intentionally owning the Discord gateway lease simultaneously; this is failover, not a guarantee against every network partition.
- Oracle account creation, identity verification, and VM provisioning must be completed by the account owner. No Oracle account or credentials are available to this repository automation.
