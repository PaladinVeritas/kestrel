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

## Redeploying from WSL

The repo is the source of truth for everything except `.env.production` and `searxng/settings.prod.yml`, which stay server-only. Add this function to `~/.bashrc` in WSL, filling in your own SSH target and paths. Keep the real host out of the repo: the origin IP is what Cloudflare hides.

```bash
KESTREL_SSH=deploy@your-server-ip      # the account and IP you deploy to
KESTREL_REMOTE=/var/www/app
KESTREL_LOCAL="/mnt/c/path/to/kestrel/"

kestrel-sync() {
  ssh "$KESTREL_SSH" "if [ -f '$KESTREL_REMOTE/Caddyfile' ]; then cp -p '$KESTREL_REMOTE/Caddyfile' '$KESTREL_REMOTE/Caddyfile.deploy-bak'; fi" &&
  rsync -avz --delete --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
    --exclude='node_modules' --exclude='/.next' --exclude='/out' --exclude='/tsconfig.tsbuildinfo' \
    --exclude='/.git' --exclude='/.claude' --exclude='/.cursor' --exclude='/.gemini' --exclude='/.vscode' --exclude='/.idea' \
    --exclude='.env*' --exclude='*.pem' --exclude='*.key' --exclude='/searxng/settings.prod.yml' --exclude='/data' \
    --exclude='/assets' --exclude='*.log' --exclude='npm-debug.log*' --exclude='.DS_Store' --exclude='Thumbs.db' \
    --exclude='/Caddyfile.deploy-bak' \
    "$KESTREL_LOCAL" "$KESTREL_SSH:$KESTREL_REMOTE/" &&
  ssh -t "$KESTREL_SSH" "set -eu; cd '$KESTREL_REMOTE'; "'
    C="sudo docker compose --env-file .env.production -f docker-compose.prod.yml"
    if ! $C run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
      [ -f Caddyfile.deploy-bak ] && mv -f Caddyfile.deploy-bak Caddyfile
      exit 1
    fi
    rm -f Caddyfile.deploy-bak
    $C build
    { $C exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile || $C restart caddy; }
    $C up -d --no-build --wait --wait-timeout 90
    $C exec -T dark-search wget -qO- "http://127.0.0.1:3000/api/health?probe=1"
    echo
    sudo docker image prune -f
    sudo docker builder prune -f --filter until=168h'
}
```

On Windows, `launcher.cmd` option 7 runs the same steps (`scripts/deploy.sh`) inside WSL. It reads the target from a git-ignored `.env.deploy.local` (`KESTREL_SSH=user@host`, `KESTREL_REMOTE=/var/www/app`). Before it syncs anything, it runs `typecheck` and a full production `build`, prints both the SSH target and remote path, asks for confirmation, and refuses to go on unless: the login uses an SSH key (no passwords), the account isn't root, and the remote folder already holds `docker-compose.prod.yml`, `.env.production` and `searxng/settings.prod.yml`. Pass `--dry-run` to `scripts/deploy.sh` in WSL to preview `rsync` changes without modifying the server.

What each step guards against:
- **`caddy validate` with rollback, run first:** a broken Caddyfile restores the previous `Caddyfile` on disk and stops the deploy while the old Caddy keeps serving (so a later reboot or restart can't load a bad config).
- **`build` before restarting anything:** if the Docker build fails, neither Caddy nor the app container is touched.
- **Restart Caddy only if its file changed:** `Caddyfile` is a single-file bind mount, and rsync replaces files rather than editing them in place. A running container keeps reading the old copy until it restarts. Caddy is restarted *before* swapping the app because the new app's rate limiter relies on the `X-Real-IP` header that the new Caddyfile sets, while the old app still works behind the new Caddy.
- **`up -d --no-build --wait` + `/api/health?probe=1`:** swaps in the newly built image, waits for the container `HEALTHCHECK` to pass, and probes SearXNG reachability before declaring the deploy healthy.
- **Prune *after* health verification:** `image prune` and `builder prune` run only once the new container is verified healthy, preserving the previous image if rollback is needed.

Server-side follow-ups:
- After editing `searxng/settings.prod.yml` on the server, run `sudo docker compose --env-file .env.production -f docker-compose.prod.yml restart searxng`.
- `.env.production` on the server needs `NEXT_PUBLIC_SITE_URL`. Delete leftovers the app no longer reads (`NANOGPT_*`, `AI_API_BASE_URL`, `PRO_*`, `LEMONSQUEEZY_*`, `DEMO_*`, `DATA_DIR`), especially any AI key.

## Notes

- Case Files, notes, board layout and BYOK keys live in each visitor's browser `localStorage`. The server stores nothing per user.
- Rate limiting keys on the client IP that Caddy resolves. Caddy trusts `CF-Connecting-IP` only from Cloudflare's published ranges (listed in `Caddyfile`), so a request that reaches the origin directly is limited by its real address. If Cloudflare publishes new ranges (https://www.cloudflare.com/ips), update the `trusted_proxies` line.
- Run one app container: caches and rate limits are in memory, and they reset on restart.
