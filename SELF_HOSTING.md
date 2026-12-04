# Self-hosting Kestrel

Kestrel runs with no accounts, no database and no API keys. You can run it on your own computer in a few minutes, or put it on a public server with your own domain.

- [Option A: run it on your own computer](#option-a-run-it-on-your-own-computer)
- [Option B: run it on a public server](#option-b-run-it-on-a-public-server)
- [Updating](#updating)
- [Troubleshooting](#troubleshooting)

---

## Option A: run it on your own computer

**You need:** [Node.js 20 or newer](https://nodejs.org) and [Git](https://git-scm.com).

```bash
git clone https://github.com/PaladinVeritas/kestrel.git
cd kestrel
npm ci
npm run dev
```

Open http://localhost:3000/app. Every source works without keys except **Live Web**, which needs a search backend. Pick one:

- **Easiest:** paste a Tavily, Brave or Serper key in the app's Settings. It stays in your browser.
- **Free and private:** run your own SearXNG with [Docker](https://docs.docker.com/get-docker/):
  ```bash
  docker compose -f docker-compose.searxng.yml up -d
  cp .env.example .env.local
  ```
  In `.env.local`, set `SEARXNG_URL=http://127.0.0.1:8080`, then stop and restart `npm run dev`. SearXNG listens on `127.0.0.1` only, so nothing outside your computer can reach it.

All other settings in `.env.example` are optional and explained in the file.

---

## Option B: run it on a public server

Everything runs in Docker Compose on one server: the Kestrel app, a private SearXNG instance for Live Web, and Caddy, which gets HTTPS certificates automatically.

**You need:**
- A VPS running Ubuntu 24.04 (x86_64 or ARM64). 4 GB of RAM recommended, since the app is built on the server. Around €4–€10 a month at Hetzner, Netcup and similar hosts.
- A domain name.
- Optional but recommended: a free [Cloudflare](https://www.cloudflare.com) account in front of the server.

### 1. Point your domain at the server

Add a DNS `A` record for your domain (or a subdomain like `kestrel.example.com`) with your server's IP address.

If you use Cloudflare:
- Turn the record's proxy on (orange cloud).
- Set **SSL/TLS → Overview** to **Full (strict)**. Any other mode causes a redirect loop.
- Optional: enable **Security → Bots → Bot Fight Mode**.

### 2. Open the firewall

SSH into the server and allow SSH and web traffic:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

> Docker opens its published ports itself and bypasses `ufw`. If you want to accept web traffic only from Cloudflare, set that up in your host's own firewall panel (with [Cloudflare's IP ranges](https://www.cloudflare.com/ips)) rather than in `ufw`. Never publish your server's IP address in a public repo or post: Cloudflare only protects you while the IP stays hidden.

### 3. Install Docker and Git

```bash
curl -fsSL https://get.docker.com | sh
sudo apt-get install -y git
```

### 4. Download Kestrel

```bash
git clone https://github.com/PaladinVeritas/kestrel.git
cd kestrel
```

### 5. Configure it

```bash
cp .env.production.example .env.production
nano .env.production
```

Set at least these two to your domain:

```bash
SITE_DOMAIN=kestrel.example.com
NEXT_PUBLIC_SITE_URL=https://kestrel.example.com
```

Everything else is optional:
- **Rate limits** (`*_RATE_LIMIT_PER_10M`): searches per visitor IP per 10 minutes. `0` means unlimited.
- **`SUPPORT_URL` / `SUPPORT_LABEL`:** the support link shown in the app. Left blank, it points to the original Kestrel project's Ko-fi.
- **Paid web search keys** (`TAVILY_API_KEY`, etc.): only if you want a paid backend instead of the built-in SearXNG.
- **`COURTLISTENER_API_TOKEN`:** a [free token](https://www.courtlistener.com/help/api/rest/) for US court records.

Then give SearXNG its own random secret:

```bash
sed -i "s/replace-with-openssl-rand-hex-32-before-deploy/$(openssl rand -hex 32)/" searxng/settings.prod.yml
```

### 6. Start it

```bash
sudo docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

The first build takes a few minutes. Keep `--env-file .env.production` in every command: it passes your domain into the build, and without it the sitemap and share previews point at `localhost`.

### 7. Check it works

```bash
curl -fsS https://kestrel.example.com/api/health?probe=1
```

You should see `"status": "healthy"` and `"searxngReachable": true`. Then open `https://kestrel.example.com/app`.

### Without Cloudflare

Skip the Cloudflare settings in step 1 and point the DNS record straight at your server. Caddy still gets a Let's Encrypt certificate, and rate limits use each visitor's real IP. No config changes needed.

---

## Updating

From the `kestrel` folder on the server:

```bash
git pull --autostash
C="sudo docker compose --env-file .env.production -f docker-compose.prod.yml"
$C up -d --build
$C restart caddy
```

- `--autostash` keeps your SearXNG secret from step 5 while pulling.
- Restarting Caddy makes it pick up any change to `Caddyfile`; it reads the file only at start.
- If the build fails, the old version keeps running.

To free disk space from old builds now and then:

```bash
sudo docker image prune -f && sudo docker builder prune -f --filter until=168h
```

### Everyday commands

With `C` set as above:

| What | Command |
|---|---|
| Watch app logs | `$C logs -f dark-search` |
| Watch Caddy or SearXNG logs | `$C logs -f caddy` / `$C logs -f searxng` |
| Restart after editing `.env.production` | `$C up -d --build` |
| Restart after editing `searxng/settings.prod.yml` | `$C restart searxng` |
| Stop everything | `$C down` |

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Too many redirects" in the browser | Cloudflare **SSL/TLS** must be **Full (strict)**. |
| Caddy logs certificate errors | Check that the DNS record points at this server and ports 80 and 443 are open. |
| `searxngReachable: false` | Check `$C logs searxng`, and that you replaced the secret in step 5. |
| Sitemap or share previews show `localhost` | You built without `--env-file .env.production`. Run step 6 again. |
| Live Web finds nothing | SearXNG's upstream engines may be rate-limiting your server's IP. Try again later, or set a paid backend key in `.env.production`. |

---

## Good to know

- **No user data on your server.** Case files, notes, board layouts and visitors' own API keys stay in each visitor's browser. Your server only fetches public sources and caches results in memory.
- **Run one app container.** Caches and rate limits live in memory and reset when the container restarts.
- **The local relay** (`public/relay/kestrel-relay.mjs`) works with your instance too. Visitors start it with `node kestrel-relay.mjs --origin https://kestrel.example.com`.
- **Cloudflare's IP ranges** are listed in `Caddyfile` so the rate limiter can trust Cloudflare's visitor-IP header and nobody else's. If Cloudflare [publishes new ranges](https://www.cloudflare.com/ips), update the `trusted_proxies` line and restart Caddy.

More detail on how the production stack fits together is in [DEPLOY.md](DEPLOY.md).
