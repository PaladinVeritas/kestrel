#!/usr/bin/env bash
# Live deploy, run inside WSL from the repo root (launcher.cmd option 7).
# Same steps as "Redeploying from WSL" in DEPLOY.md, plus guardrails.
# Target comes from .env.deploy.local (git-ignored: the origin IP is what Cloudflare hides).
# Pass --dry-run to preview rsync changes without touching the server.
set -euo pipefail

die() { echo "DEPLOY ABORTED: $*" >&2; exit 1; }

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ] || [ "${1:-}" = "-n" ]; then
  DRY_RUN=1
  shift
fi
[ "$#" -eq 0 ] || die "unexpected arguments: $*"

[ -f .env.deploy.local ] || die ".env.deploy.local not found in $(pwd)"
[ -f docker-compose.prod.yml ] || die "run from the Kestrel repo root"

# Parsed, not sourced, so the file can't run commands.
KESTREL_SSH=$(sed -n 's/\r$//; s/^KESTREL_SSH=//p' .env.deploy.local | tail -n1)
KESTREL_REMOTE=$(sed -n 's/\r$//; s/^KESTREL_REMOTE=//p' .env.deploy.local | tail -n1)

# Strict shapes: both values end up inside remote shell commands.
[[ "$KESTREL_SSH" =~ ^([a-z_][a-z0-9_-]*)@[A-Za-z0-9.-]+$ ]] || die "KESTREL_SSH must look like user@host"
[ "${BASH_REMATCH[1]}" != "root" ] || die "refusing to deploy as root; use the non-root account"
[[ "$KESTREL_REMOTE" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "KESTREL_REMOTE must be an absolute path"
[[ ! "$KESTREL_REMOTE" =~ (^|/)\.\.(/|$) ]] || die "KESTREL_REMOTE must not contain '..'"
[[ ! "$KESTREL_REMOTE" =~ // ]] || die "KESTREL_REMOTE must not contain '//'"
KESTREL_REMOTE=${KESTREL_REMOTE%/}
[ -n "$KESTREL_REMOTE" ] || die "KESTREL_REMOTE must not be /"

command -v rsync >/dev/null || die "rsync missing in WSL: sudo apt install rsync"
command -v ssh >/dev/null || die "ssh missing in WSL: sudo apt install openssh-client"

# Key-only auth (the key passphrase still prompts; server passwords never do).
# One shared connection, so the passphrase is asked once for ssh + rsync + ssh.
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
CTL="$HOME/.ssh/cm-kestrel-%C"
[[ "$CTL" != *"'"* ]] || die "HOME path must not contain single quotes"
SSH_OPTS=(
  -o PubkeyAuthentication=yes
  -o PasswordAuthentication=no
  -o KbdInteractiveAuthentication=no
  -o ControlMaster=auto
  -o "ControlPath=$CTL"
  -o ControlPersist=300
)
RSYNC_SSH="ssh -o PubkeyAuthentication=yes -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no -o ControlMaster=auto -o 'ControlPath=$CTL' -o ControlPersist=300"
cleanup() { ssh -o "ControlPath=$CTL" -O exit "$KESTREL_SSH" 2>/dev/null || true; }
trap cleanup EXIT

echo "==> Connecting to $KESTREL_SSH (SSH key passphrase)"
# Check on the server too: an ssh config alias could still map to root, and
# rsync --delete must only ever hit the real app directory.
# Also snapshot Caddyfile before rsync so a broken Caddyfile can be restored on disk.
ssh "${SSH_OPTS[@]}" "$KESTREL_SSH" "
  [ \"\$(id -u)\" != 0 ] || { echo 'logged in as root on the server'; exit 10; }
  [ -f '$KESTREL_REMOTE/docker-compose.prod.yml' ] || { echo 'no docker-compose.prod.yml in $KESTREL_REMOTE'; exit 11; }
  [ -f '$KESTREL_REMOTE/.env.production' ] || { echo 'no .env.production in $KESTREL_REMOTE'; exit 12; }
  [ -f '$KESTREL_REMOTE/searxng/settings.prod.yml' ] || { echo 'no searxng/settings.prod.yml in $KESTREL_REMOTE'; exit 13; }
  if [ '$DRY_RUN' = '0' ] && [ -f '$KESTREL_REMOTE/Caddyfile' ]; then
    cp -p '$KESTREL_REMOTE/Caddyfile' '$KESTREL_REMOTE/Caddyfile.deploy-bak'
  fi
" || die "server pre-flight failed"

RSYNC_EXCLUDES=(
  # Dependencies & build caches
  --exclude='node_modules'
  --exclude='/.next'
  --exclude='/out'
  --exclude='/tsconfig.tsbuildinfo'
  # VCS & local editor/agent config
  --exclude='/.git'
  --exclude='/.claude'
  --exclude='/.cursor'
  --exclude='/.gemini'
  --exclude='/.vscode'
  --exclude='/.idea'
  # Secrets, env files, keys & server-only configs/data
  --exclude='.env*'
  --exclude='*.pem'
  --exclude='*.key'
  --exclude='/searxng/settings.prod.yml'
  --exclude='/data'
  # Local media, logs & OS metadata
  --exclude='/assets'
  --exclude='*.log'
  --exclude='npm-debug.log*'
  --exclude='.DS_Store'
  --exclude='Thumbs.db'
  # Temporary Caddyfile rollback snapshot managed by this script
  --exclude='/Caddyfile.deploy-bak'
)

if [ "$DRY_RUN" = "1" ]; then
  echo "==> Dry-run: previewing sync to $KESTREL_REMOTE"
  rsync -az --dry-run --delete --itemize-changes --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
    -e "$RSYNC_SSH" \
    "${RSYNC_EXCLUDES[@]}" \
    ./ "$KESTREL_SSH:$KESTREL_REMOTE/"
  echo "==> Dry-run finished (nothing changed on the server)"
  exit 0
fi

echo "==> Syncing files to $KESTREL_REMOTE"
rsync -az --delete --itemize-changes --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
  -e "$RSYNC_SSH" \
  "${RSYNC_EXCLUDES[@]}" \
  ./ "$KESTREL_SSH:$KESTREL_REMOTE/"

echo "==> Rebuilding on the server (sudo password)"
ssh -t "${SSH_OPTS[@]}" "$KESTREL_SSH" "set -eu; cd '$KESTREL_REMOTE'; "'
  C="sudo docker compose --env-file .env.production -f docker-compose.prod.yml"

  # 1. Validate Caddyfile first; restore backup on disk if invalid so a reboot never breaks routing.
  if ! $C run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    if [ -f Caddyfile.deploy-bak ]; then
      mv -f Caddyfile.deploy-bak Caddyfile
      echo "Restored previous Caddyfile after validation failure." >&2
    fi
    exit 1
  fi
  rm -f Caddyfile.deploy-bak

  # 2. Build the new app image BEFORE touching any running container.
  $C build

  # 3. Restart Caddy only if its mounted Caddyfile changed (new inode from rsync).
  #    Done before swapping dark-search so the new app sees updated headers (e.g. X-Real-IP).
  if ! $C exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile; then
    $C restart caddy
  fi

  # 4. Swap containers and wait until HEALTHCHECK passes.
  $C up -d --no-build --wait --wait-timeout 90

  # 5. Verify live health + SearXNG reachability from inside the container.
  $C exec -T dark-search wget -qO- "http://127.0.0.1:3000/api/health?probe=1"
  echo

  # 6. Prune only AFTER the new release is verified healthy (keeps previous image until then).
  sudo docker image prune -f
  sudo docker builder prune -f --filter until=168h
  $C ps'

echo "==> Deploy finished"
