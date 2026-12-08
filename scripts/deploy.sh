#!/usr/bin/env bash
# Live deploy, run inside WSL from the repo root (launcher.cmd option 7).
# Same steps as "Redeploying from WSL" in DEPLOY.md, plus guardrails.
# Target comes from .env.deploy.local (git-ignored: the origin IP is what Cloudflare hides).
# Usage:
#   scripts/deploy.sh            Live deploy (sync, clean dev leftovers, rebuild, verify health, audit)
#   scripts/deploy.sh --dry-run  Preview rsync changes and run read-only server audit
#   scripts/deploy.sh --cleanup  Interactive server cleanup of leftovers and deprecated .env.production keys
set -euo pipefail

die() { echo "DEPLOY ABORTED: $*" >&2; exit 1; }

MODE="deploy"
case "${1:-}" in
  "") ;;
  --dry-run|-n) MODE="dry-run"; shift ;;
  --cleanup) MODE="cleanup"; shift ;;
  *) die "unknown argument: $1 (supported: --dry-run, --cleanup)" ;;
esac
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

# Read-only audit snippet run inside $KESTREL_REMOTE (POSIX sh; never prints secret values).
REMOTE_AUDIT_SNIPPET='
  legacy_keys=$(grep -E "^[[:space:]]*(NANOGPT_[A-Za-z0-9_]*|AI_API_BASE_URL|PRO_[A-Za-z0-9_]*|LEMONSQUEEZY_[A-Za-z0-9_]*|DEMO_[A-Za-z0-9_]*|DATA_DIR)=" .env.production 2>/dev/null | sed "s/^[[:space:]]*//; s/=.*//" | sort -u || true)
  if [ -n "$legacy_keys" ]; then
    echo "WARN: .env.production still has deprecated keys: $(printf "%s" "$legacy_keys" | tr "\n" " ")"
    echo "      Run with --cleanup (or launcher option C) to strip them with a backup."
  fi
  if ! grep -Eq "^[[:space:]]*NEXT_PUBLIC_SITE_URL=https?://" .env.production 2>/dev/null; then
    echo "WARN: .env.production has no NEXT_PUBLIC_SITE_URL (sitemap and previews will point to localhost)."
  fi
  if grep -q "replace-with-openssl-rand-hex-32-before-deploy" searxng/settings.prod.yml 2>/dev/null; then
    echo "WARN: searxng/settings.prod.yml still contains the placeholder secret_key!"
  fi
  for p in .git data; do
    if [ -e "$p" ]; then
      echo "NOTE: server still has '\''$p'\'' in $(pwd) (use --cleanup to remove if unused)."
    fi
  done
  for f in *.log *.pem *.key; do
    if [ -e "$f" ]; then
      echo "NOTE: server has '\''$f'\'' in $(pwd) (protected from rsync; review manually)."
    fi
  done
'

echo "==> Connecting to $KESTREL_SSH (SSH key passphrase)"
# Check on the server too: an ssh config alias could still map to root, and
# rsync --delete must only ever hit the real app directory.
# Also snapshot Caddyfile before rsync so a broken Caddyfile can be restored on disk.
ssh "${SSH_OPTS[@]}" "$KESTREL_SSH" "
  [ \"\$(id -u)\" != 0 ] || { echo 'logged in as root on the server'; exit 10; }
  [ -f '$KESTREL_REMOTE/docker-compose.prod.yml' ] || { echo 'no docker-compose.prod.yml in $KESTREL_REMOTE'; exit 11; }
  [ -f '$KESTREL_REMOTE/.env.production' ] || { echo 'no .env.production in $KESTREL_REMOTE'; exit 12; }
  [ -f '$KESTREL_REMOTE/searxng/settings.prod.yml' ] || { echo 'no searxng/settings.prod.yml in $KESTREL_REMOTE'; exit 13; }
  if [ '$MODE' = 'deploy' ] && [ -f '$KESTREL_REMOTE/Caddyfile' ]; then
    cp -p '$KESTREL_REMOTE/Caddyfile' '$KESTREL_REMOTE/Caddyfile.deploy-bak'
  fi
" || die "server pre-flight failed"

if [ "$MODE" = "cleanup" ]; then
  echo "==> Interactive server cleanup in $KESTREL_REMOTE"
  ssh -t "${SSH_OPTS[@]}" "$KESTREL_SSH" "set -eu; cd '$KESTREL_REMOTE'; "'
    echo "--- 1. Removing dev-only leftovers (safe: production runs in Docker) ---"
    removed_any=0
    for p in .claude .cursor .gemini .vscode .idea assets out .next node_modules tsconfig.tsbuildinfo .DS_Store Thumbs.db Caddyfile.deploy-bak; do
      if [ -e "$p" ]; then
        echo "  removing $p"
        rm -rf -- "$p"
        removed_any=1
      fi
    done
    if [ "$removed_any" = "0" ]; then
      echo "  none found."
    fi

    echo "--- 2. Optional server-side leftovers (.git, data, *.log) ---"
    set --
    for p in .git data *.log; do
      if [ -e "$p" ]; then
        set -- "$@" "$p"
      fi
    done
    if [ "$#" -gt 0 ]; then
      echo "  Found: $*"
      printf "  Remove these items from %s? [y/N] " "$(pwd)"
      read -r ans
      case "$ans" in
        y|Y)
          for p in "$@"; do
            echo "  removing $p"
            rm -rf -- "$p"
          done
          ;;
        *) echo "  kept." ;;
      esac
    else
      echo "  none found."
    fi

    echo "--- 3. Deprecated keys in .env.production ---"
    legacy_re="^[[:space:]]*(NANOGPT_[A-Za-z0-9_]*|AI_API_BASE_URL|PRO_[A-Za-z0-9_]*|LEMONSQUEEZY_[A-Za-z0-9_]*|DEMO_[A-Za-z0-9_]*|DATA_DIR)="
    legacy_keys=$(grep -E "$legacy_re" .env.production 2>/dev/null | sed "s/^[[:space:]]*//; s/=.*//" | sort -u || true)
    if [ -n "$legacy_keys" ]; then
      echo "  Found deprecated keys (values hidden):"
      printf "%s\n" "$legacy_keys" | sed "s/^/    - /"
      printf "  Strip them from .env.production (backup -> .env.production.cleanup-bak, chmod 600)? [y/N] "
      read -r ans
      case "$ans" in
        y|Y)
          umask 077
          cp -p .env.production .env.production.cleanup-bak
          chmod 600 .env.production.cleanup-bak
          grep -Ev "$legacy_re" .env.production > .env.production.tmp || true
          if [ ! -s .env.production.tmp ]; then
            rm -f .env.production.tmp
            echo "  aborted: filtered .env.production would be empty; left untouched." >&2
            exit 1
          fi
          chmod 600 .env.production.tmp
          mv -f .env.production.tmp .env.production
          echo "  stripped. Backup saved to .env.production.cleanup-bak (delete it once verified)."
          ;;
        *) echo "  kept." ;;
      esac
    else
      echo "  none found."
    fi

    echo "--- 4. Remaining audit checks (never auto-deleted) ---"
    if ! grep -Eq "^[[:space:]]*NEXT_PUBLIC_SITE_URL=https?://" .env.production 2>/dev/null; then
      echo "  WARN: .env.production has no NEXT_PUBLIC_SITE_URL."
    fi
    if grep -q "replace-with-openssl-rand-hex-32-before-deploy" searxng/settings.prod.yml 2>/dev/null; then
      echo "  WARN: searxng/settings.prod.yml still contains the placeholder secret_key!"
    fi
    for f in *.pem *.key .env.production.cleanup-bak; do
      if [ -e "$f" ]; then
        echo "  NOTE: keeping $f (review/delete manually when no longer needed)."
      fi
    done

    echo "--- 5. Docker image & build cache cleanup ---"
    printf "  Prune dangling Docker images and >7d build cache (asks for sudo)? [y/N] "
    read -r ans
    case "$ans" in
      y|Y)
        sudo docker image prune -f
        sudo docker builder prune -f --filter until=168h
        ;;
      *) echo "  skipped." ;;
    esac
  '
  echo "==> Cleanup finished"
  exit 0
fi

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

if [ "$MODE" = "dry-run" ]; then
  echo "==> Dry-run: previewing sync to $KESTREL_REMOTE"
  rsync -az --dry-run --delete --itemize-changes --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
    -e "$RSYNC_SSH" \
    "${RSYNC_EXCLUDES[@]}" \
    ./ "$KESTREL_SSH:$KESTREL_REMOTE/"
  echo "==> Server audit (read-only)"
  ssh "${SSH_OPTS[@]}" "$KESTREL_SSH" "set -eu; cd '$KESTREL_REMOTE'; $REMOTE_AUDIT_SNIPPET"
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

  # 1. Remove unambiguously dev-only leftovers (production builds & runs inside Docker).
  for p in .claude .cursor .gemini .vscode .idea assets out .next node_modules tsconfig.tsbuildinfo .DS_Store Thumbs.db; do
    if [ -e "$p" ]; then
      echo "Removing dev leftover: $p"
      rm -rf -- "$p"
    fi
  done

  # 2. Validate Caddyfile first; restore backup on disk if invalid so a reboot never breaks routing.
  if ! $C run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    if [ -f Caddyfile.deploy-bak ]; then
      mv -f Caddyfile.deploy-bak Caddyfile
      echo "Restored previous Caddyfile after validation failure." >&2
    fi
    exit 1
  fi
  rm -f Caddyfile.deploy-bak

  # 3. Build the new app image BEFORE touching any running container.
  $C build

  # 4. Restart Caddy only if its mounted Caddyfile changed (new inode from rsync).
  #    Done before swapping dark-search so the new app sees updated headers (e.g. X-Real-IP).
  if $C ps --status running --services 2>/dev/null | grep -qx caddy; then
    if ! $C exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile; then
      $C restart caddy
    fi
  fi

  # 5. Swap containers, remove orphans, and wait until HEALTHCHECK passes.
  $C up -d --no-build --remove-orphans --wait --wait-timeout 90

  # 6. Verify live health + SearXNG reachability from inside the container.
  health_json=$($C exec -T dark-search wget -qO- "http://127.0.0.1:3000/api/health?probe=1")
  echo "$health_json"
  if printf "%s" "$health_json" | grep -q "\"searxngReachable\":false"; then
    echo "WARN: SearXNG probe returned searxngReachable=false (check: $C logs searxng)"
  fi

  # 7. Prune only AFTER the new release is verified healthy (keeps previous image until then).
  sudo docker image prune -f
  sudo docker builder prune -f --filter until=168h
  $C ps
'"$REMOTE_AUDIT_SNIPPET"

echo "==> Deploy finished"
