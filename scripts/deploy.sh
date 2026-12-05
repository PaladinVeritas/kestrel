#!/usr/bin/env bash
# Live deploy, run inside WSL from the repo root (launcher.cmd option 7).
# Same steps as "Redeploying from WSL" in DEPLOY.md, plus guardrails.
# Target comes from .env.deploy.local (git-ignored: the origin IP is what Cloudflare hides).
set -euo pipefail

die() { echo "DEPLOY ABORTED: $*" >&2; exit 1; }

[ -f .env.deploy.local ] || die ".env.deploy.local not found in $(pwd)"
[ -f docker-compose.prod.yml ] || die "run from the Kestrel repo root"

# Parsed, not sourced, so the file can't run commands.
KESTREL_SSH=$(sed -n 's/\r$//; s/^KESTREL_SSH=//p' .env.deploy.local | tail -n1)
KESTREL_REMOTE=$(sed -n 's/\r$//; s/^KESTREL_REMOTE=//p' .env.deploy.local | tail -n1)

# Strict shapes: both values end up inside remote shell commands.
[[ "$KESTREL_SSH" =~ ^([a-z_][a-z0-9_-]*)@[A-Za-z0-9.-]+$ ]] || die "KESTREL_SSH must look like user@host"
[ "${BASH_REMATCH[1]}" != "root" ] || die "refusing to deploy as root; use the non-root account"
[[ "$KESTREL_REMOTE" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "KESTREL_REMOTE must be an absolute path"
[ "${KESTREL_REMOTE%/}" != "" ] || die "KESTREL_REMOTE must not be /"
KESTREL_REMOTE=${KESTREL_REMOTE%/}

command -v rsync >/dev/null || die "rsync missing in WSL: sudo apt install rsync"
command -v ssh >/dev/null || die "ssh missing in WSL: sudo apt install openssh-client"

# Key-only auth (the key passphrase still prompts; server passwords never do).
# One shared connection, so the passphrase is asked once for ssh + rsync + ssh.
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
CTL="$HOME/.ssh/cm-kestrel-%C"
SSH_OPTS=(
  -o PubkeyAuthentication=yes
  -o PasswordAuthentication=no
  -o KbdInteractiveAuthentication=no
  -o ControlMaster=auto
  -o "ControlPath=$CTL"
  -o ControlPersist=300
)
cleanup() { ssh -o "ControlPath=$CTL" -O exit "$KESTREL_SSH" 2>/dev/null || true; }
trap cleanup EXIT

echo "==> Connecting to $KESTREL_SSH (SSH key passphrase)"
# Check on the server too: an ssh config alias could still map to root, and
# rsync --delete must only ever hit the real app directory.
ssh "${SSH_OPTS[@]}" "$KESTREL_SSH" "
  [ \"\$(id -u)\" != 0 ] || { echo 'logged in as root on the server'; exit 10; }
  [ -f '$KESTREL_REMOTE/docker-compose.prod.yml' ] || { echo 'no docker-compose.prod.yml in $KESTREL_REMOTE'; exit 11; }
  [ -f '$KESTREL_REMOTE/.env.production' ] || { echo 'no .env.production in $KESTREL_REMOTE'; exit 12; }
" || die "server pre-flight failed"

echo "==> Syncing files to $KESTREL_REMOTE"
rsync -az --delete --itemize-changes --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
  -e "ssh ${SSH_OPTS[*]}" \
  --exclude={"node_modules",".next",".git",".env*","searxng/settings.prod.yml",".claude","assets","tsconfig.tsbuildinfo"} \
  ./ "$KESTREL_SSH:$KESTREL_REMOTE/"

echo "==> Rebuilding on the server (sudo password)"
ssh -t "${SSH_OPTS[@]}" "$KESTREL_SSH" "cd '$KESTREL_REMOTE' && "'
  set -e
  C="sudo docker compose --env-file .env.production -f docker-compose.prod.yml"
  $C run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  { $C exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile || $C restart caddy; }
  $C up -d --build
  sudo docker image prune -f
  sudo docker builder prune -f --filter until=168h
  $C ps'

echo "==> Deploy finished"
