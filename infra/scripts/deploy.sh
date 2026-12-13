#!/usr/bin/env bash
# ============================================================
# Train Engine (trainengine.app) — Zero-Fuss Server Deploy Script
#
# Pulls latest code, installs deps, builds shared/api/web, applies
# Postgres migrations, updates Nginx & systemd configs safely,
# restarts the API, and verifies /api/health.
#
# Usage:
#   sudo /var/www/trainengine.app/infra/scripts/deploy.sh
#   sudo /var/www/trainengine.app/infra/scripts/deploy.sh --no-pull
#   sudo /var/www/trainengine.app/infra/scripts/deploy.sh --with-maintenance
# ============================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/trainengine.app}"
APP_USER="${APP_USER:-trainengine}"
BRANCH="${BRANCH:-main}"
MAINT_FLAG="/var/data/trainengine/MAINTENANCE_ON"

DO_PULL=true
WITH_MAINTENANCE=false

for arg in "$@"; do
  case "$arg" in
    --no-pull) DO_PULL=false ;;
    --with-maintenance) WITH_MAINTENANCE=true ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: sudo $0 [--no-pull] [--with-maintenance]" >&2
      exit 1
      ;;
  esac
done

if [[ "$EUID" -ne 0 ]]; then
  echo "Please run with sudo: sudo $0 $*" >&2
  exit 1
fi

run_as_app() {
  sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && $*"
}

cleanup() {
  if [[ "$WITH_MAINTENANCE" == true && -f "$MAINT_FLAG" ]]; then
    rm -f "$MAINT_FLAG"
    echo "[deploy] Emergency maintenance flag removed."
  fi
}
trap cleanup EXIT

if [[ "$WITH_MAINTENANCE" == true ]]; then
  mkdir -p "$(dirname "$MAINT_FLAG")"
  touch "$MAINT_FLAG"
  echo "[deploy] Emergency Nginx maintenance mode enabled."
fi

# Determine which user owns the SSH deploy key for git pull (the user who invoked sudo)
GIT_USER="${GIT_USER:-${SUDO_USER:-root}}"

if [[ "$DO_PULL" == true ]]; then
  echo "[1/7] Pulling latest '${BRANCH}' from origin as '${GIT_USER}'..."
  # Allow GIT_USER to update working tree & .git cleanly while keeping .env locked to APP_USER
  chown -R "${GIT_USER}:${GIT_USER}" "$APP_DIR"
  if [[ -f "${APP_DIR}/.env" ]]; then
    chown "${APP_USER}:${APP_USER}" "${APP_DIR}/.env"
    chmod 600 "${APP_DIR}/.env"
  fi
  sudo -u "$GIT_USER" -H --preserve-env=SSH_AUTH_SOCK bash -lc \
    "cd '$APP_DIR' && git -c safe.directory='$APP_DIR' fetch origin '${BRANCH}' && git -c safe.directory='$APP_DIR' pull --ff-only origin '${BRANCH}'"
else
  echo "[1/7] Skipping git pull (--no-pull)."
fi

# Ensure repo files stay owned by the app user before building & running migrations
chown -R "${APP_USER}:${APP_USER}" "$APP_DIR"
if [[ -f "${APP_DIR}/.env" ]]; then
  chmod 600 "${APP_DIR}/.env"
fi

echo "[2/7] Installing dependencies..."
if [[ -f "${APP_DIR}/package-lock.json" ]]; then
  run_as_app "npm ci --no-audit --no-fund"
else
  run_as_app "npm install --no-audit --no-fund"
fi

echo "[3/7] Building @trainengine/shared, @trainengine/api, and @trainengine/web..."
run_as_app "npm run build"

echo "[4/7] Running idempotent PostgreSQL migrations..."
run_as_app "npm run db:migrate"

echo "[5/7] Syncing Nginx configuration & reloading..."
mkdir -p /etc/nginx/snippets /etc/nginx/conf.d/trainengine-custom-domains /var/www/certbot
cp "${APP_DIR}/infra/nginx/snippets/trainengine-common.conf" /etc/nginx/snippets/trainengine-common.conf
cp "${APP_DIR}/infra/nginx/trainengine.conf" /etc/nginx/sites-available/trainengine.conf
ln -sf /etc/nginx/sites-available/trainengine.conf /etc/nginx/sites-enabled/trainengine.conf
nginx -t
systemctl reload nginx

echo "[6/7] Syncing systemd unit & restarting trainengine-api..."
UNIT_SRC="${APP_DIR}/infra/systemd/trainengine-api.service"
UNIT_DST="/etc/systemd/system/trainengine-api.service"
if ! cmp -s "$UNIT_SRC" "$UNIT_DST" 2>/dev/null; then
  cp "$UNIT_SRC" "$UNIT_DST"
  systemctl daemon-reload
fi
systemctl restart trainengine-api

echo "[7/7] Verifying API health on 127.0.0.1:4000..."
HEALTHY=false
for i in $(seq 1 15); do
  if RESP="$(curl -fsS http://127.0.0.1:4000/api/health 2>/dev/null)"; then
    echo "✔ Healthy: ${RESP}"
    HEALTHY=true
    break
  fi
  sleep 1
done

if [[ "$HEALTHY" != true ]]; then
  echo "✖ API did not become healthy within 15s. Recent logs:" >&2
  journalctl -u trainengine-api -n 30 --no-pager >&2
  exit 1
fi

echo "✔ Deploy complete!"
