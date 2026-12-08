# Deploying Kestrel (single VPS, Docker Compose)

Everything runs in Docker Compose on one Ubuntu 24.04 VPS (x86_64 or ARM64): the Next.js app, a private SearXNG instance for the Live Web connector, and Caddy for HTTPS.

## Cost model

| Component | Service | Monthly cost |
|---|---|---|
| Compute & bandwidth | Ubuntu 24.04 VPS, 4 GB RAM (any provider) | ~€4–€10 |
| Web search | Private SearXNG container (internal Docker network only) | $0 |
| TLS & proxy | Caddy + Cloudflare Free | $0 |
| AI briefs | None server-side: users paste their own key (BYOK) in-app | $0 |

There are no accounts, paywalls or server AI keys. Abuse protection is the per-IP rate limits in `.env.production`, plus Cloudflare.

## Deploy

1. **Provision Ubuntu 24.04** and add a DNS `A` record in Cloudflare (proxied).
   - SSL/TLS → Overview: **Full (strict)** (avoids redirect loops with Caddy).
   - Security → Bots: enable **Bot Fight Mode**.
2. **Install Docker:**
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. **Configure the environment:**
   ```bash
   cd kestrel
   cp .env.production.example .env.production
   ```
   Set `SITE_DOMAIN` and `NEXT_PUBLIC_SITE_URL` (e.g. `https://kestrel.example.com`). The site URL is also passed into the image build, because `robots.txt`, `sitemap.xml` and the share-preview metadata are generated at build time. Everything else is optional; see the comments in the file.

   Give SearXNG a real secret:
   ```bash
   sed -i "s/replace-with-openssl-rand-hex-32-before-deploy/$(openssl rand -hex 32)/" searxng/settings.prod.yml
   ```
4. **Start the stack:**
   ```bash
   docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
   ```
   `--env-file` is what feeds `NEXT_PUBLIC_SITE_URL` into the build. Without it, the sitemap points at `localhost`.
5. **Check health and SearXNG connectivity:**
   ```bash
   curl -fsS https://kestrel.yourdomain.com/api/health?probe=1
   ```
   Expect `"status": "healthy"` and `"searxngReachable": true`.

## Redeploying from WSL or Windows

The repo is the source of truth for everything except `.env.production` and `searxng/settings.prod.yml`, which stay server-only. Create a git-ignored `.env.deploy.local` in the repo root (keep the real host out of git — the origin IP is what Cloudflare hides):

```ini
KESTREL_SSH=deploy@your-server-ip
KESTREL_REMOTE=/var/www/app
```

From WSL in the repo root, [`scripts/deploy.sh`](scripts/deploy.sh) handles the entire deploy:

```bash
./scripts/deploy.sh --dry-run   # preview rsync changes + read-only server audit
./scripts/deploy.sh             # sync, clean dev leftovers, validate Caddy, BuildKit build, swap & verify
./scripts/deploy.sh --cleanup   # interactive cleanup of leftovers and deprecated .env.production keys
```

On Windows, `launcher.cmd` runs the same script inside WSL:
- **Option `7`** runs a fast local `npm run typecheck`, prints both the SSH target and remote path, asks for confirmation, and runs `scripts/deploy.sh` (BuildKit-cached Docker build happens on the VPS before touching live containers, so a failed build causes zero downtime and doesn't interrupt a running local dev server).
- **Option `D`** runs `scripts/deploy.sh --dry-run` (sync preview + read-only server audit).
- **Option `C`** runs `scripts/deploy.sh --cleanup` (interactive cleanup of `.git`, `data`, logs, and deprecated `.env.production` keys).

`scripts/deploy.sh` refuses to proceed unless the login uses an SSH key (no passwords), the account isn't `root`, and the remote folder already holds `docker-compose.prod.yml`, `.env.production`, and `searxng/settings.prod.yml`.

What each step guards against:
- **Dev-leftover cleanup on deploy:** removes unambiguously dev-only directories (`.claude`, `.vscode`, `assets`, `out`, `.next`, `node_modules`, etc.) that an earlier clone/deploy may have left in `$KESTREL_REMOTE`, while protecting `.env*`, `searxng/settings.prod.yml`, `*.pem`, `*.key`, `data`, and `.git`.
- **`caddy validate` with rollback, run first:** a broken Caddyfile restores the previous `Caddyfile` on disk and stops the deploy while the old Caddy keeps serving (so a later reboot or restart can't load a bad config).
- **`build` before restarting anything:** if the Docker build fails, neither Caddy nor the app container is touched.
- **Restart Caddy only if its file changed:** `Caddyfile` is a single-file bind mount, and rsync replaces files rather than editing them in place. A running container keeps reading the old copy until it restarts. Caddy is restarted *before* swapping the app because the new app's rate limiter relies on the `X-Real-IP` header that the new Caddyfile sets, while the old app still works behind the new Caddy.
- **`up -d --no-build --remove-orphans --wait` + `/api/health?probe=1`:** swaps in the newly built image, removes orphaned Compose containers, waits for the container `HEALTHCHECK` to pass, and probes SearXNG reachability before declaring the deploy healthy.
- **Prune *after* health verification + drift audit:** `image prune` and `builder prune` run only once the new container is verified healthy, followed by a read-only audit warning about deprecated `.env.production` keys, missing `NEXT_PUBLIC_SITE_URL`, placeholder SearXNG secrets, or protected server-side files.

Server-side follow-ups:
- After editing `searxng/settings.prod.yml` on the server, run `sudo docker compose --env-file .env.production -f docker-compose.prod.yml restart searxng`.
- `.env.production` on the server needs `NEXT_PUBLIC_SITE_URL`. Delete leftovers the app no longer reads (`NANOGPT_*`, `AI_API_BASE_URL`, `PRO_*`, `LEMONSQUEEZY_*`, `DEMO_*`, `DATA_DIR`), especially any AI key.

## Notes

- Case Files, notes, board layout and BYOK keys live in each visitor's browser `localStorage`. The server stores nothing per user.
- Rate limiting keys on the client IP that Caddy resolves. Caddy trusts `CF-Connecting-IP` only from Cloudflare's published ranges (listed in `Caddyfile`), so a request that reaches the origin directly is limited by its real address. If Cloudflare publishes new ranges (https://www.cloudflare.com/ips), update the `trusted_proxies` line.
- Run one app container: caches and rate limits are in memory, and they reset on restart.
