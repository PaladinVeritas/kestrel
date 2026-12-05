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
   Set `SITE_DOMAIN` and `NEXT_PUBLIC_SITE_URL` (e.g. `https://sudokestrel.com`). The site URL is also passed into the image build, because `robots.txt`, `sitemap.xml` and the share-preview metadata are generated at build time. Everything else is optional; see the comments in the file.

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

## Redeploying from WSL

The repo is the source of truth for everything except `.env.production` and `searxng/settings.prod.yml`, which stay server-only. Add this function to `~/.bashrc` in WSL, filling in your own SSH target and paths. Keep the real host out of the repo: the origin IP is what Cloudflare hides.

```bash
KESTREL_SSH=deploy@your-server-ip      # the account and IP you deploy to
KESTREL_REMOTE=/var/www/app
KESTREL_LOCAL="/mnt/c/path/to/kestrel/"

kestrel-sync() {
  rsync -avz --delete --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
    --exclude={"node_modules",".next",".git",".env*","searxng/settings.prod.yml",".claude","assets","tsconfig.tsbuildinfo"} \
    "$KESTREL_LOCAL" "$KESTREL_SSH:$KESTREL_REMOTE/" &&
  ssh -t "$KESTREL_SSH" "cd $KESTREL_REMOTE && "'
    C="sudo docker compose --env-file .env.production -f docker-compose.prod.yml" &&
    $C run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
    { $C exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile || $C restart caddy; } &&
    $C up -d --build &&
    sudo docker image prune -f && sudo docker builder prune -f --filter until=168h'
}
```

On Windows, `launcher.cmd` option 7 runs the same steps (`scripts/deploy.sh`) inside WSL. It reads the target from a git-ignored `.env.deploy.local` (`KESTREL_SSH=user@host`, `KESTREL_REMOTE=/var/www/app`). Before it syncs anything, it typechecks, asks for confirmation, and refuses to go on unless: the login uses an SSH key (no passwords), the account isn't root, and the remote folder already holds `docker-compose.prod.yml` and `.env.production`.

What each step guards against:
- **`caddy validate`, run first:** a broken Caddyfile stops the deploy while the old Caddy keeps serving. A restart with a bad config would take the whole site down.
- **Restart Caddy only if its file changed:** `Caddyfile` is a single-file bind mount, and rsync replaces files rather than editing them in place. A running container keeps reading the old copy until it restarts. Caddy is restarted *before* the app because the new app's rate limiter relies on the `X-Real-IP` header that the new Caddyfile sets, while the old app still works behind the new Caddy.
- **`up -d --build` for the whole stack:** rebuilds the app, and also applies compose changes to `caddy` / `searxng`. Containers whose config didn't change are left alone. If the build fails, the old app container keeps running.
- **`builder prune`:** `image prune` doesn't clear Docker's build cache, which otherwise grows with every deploy.

Server-side follow-ups:
- After editing `searxng/settings.prod.yml` on the server, run `sudo docker compose --env-file .env.production -f docker-compose.prod.yml restart searxng`.
- `.env.production` on the server needs `NEXT_PUBLIC_SITE_URL`. Delete leftovers the app no longer reads (`NANOGPT_*`, `AI_API_BASE_URL`, `PRO_*`, `LEMONSQUEEZY_*`, `DEMO_*`, `DATA_DIR`), especially any AI key.

## Notes

- Case Files, notes, board layout and BYOK keys live in each visitor's browser `localStorage`. The server stores nothing per user.
- Rate limiting keys on the client IP that Caddy resolves. Caddy trusts `CF-Connecting-IP` only from Cloudflare's published ranges (listed in `Caddyfile`), so a request that reaches the origin directly is limited by its real address. If Cloudflare publishes new ranges (https://www.cloudflare.com/ips), update the `trusted_proxies` line.
- Run one app container: caches and rate limits are in memory, and they reset on restart.
