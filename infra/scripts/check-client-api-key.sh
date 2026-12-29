#!/usr/bin/env bash
# ============================================================
# Read-only lookup of a client's 3rd Party REST API key metadata
# Usage:
#   ./check-client-api-key.sh [email] [studio_slug]
# Example:
#   ./check-client-api-key.sh ivymae.anderson@gmail.com knightfall
# ============================================================
set -euo pipefail

EMAIL="${1:-ivymae.anderson@gmail.com}"
STUDIO="${2:-knightfall}"
DB_NAME="${DB_NAME:-trainengine}"

# Auto-load DATABASE_URL from server .env if not already set
if [[ -z "${DATABASE_URL:-}" && -f "/var/www/trainengine.app/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' /var/www/trainengine.app/.env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'")"
fi

SQL=$(cat <<'EOSQL'
BEGIN;
SET LOCAL app.role = 'platform_admin';

SELECT
    tr.slug          AS studio_slug,
    u.full_name,
    u.email,
    u.is_active,
    t.token_prefix,
    t.label,
    t.last_used_at,
    t.created_at,
    t.updated_at
FROM users u
JOIN trainers tr ON tr.id = u.trainer_id
LEFT JOIN client_api_tokens t ON t.client_id = u.id
WHERE LOWER(u.email) = LOWER(:'target_email')
  AND (
    LOWER(tr.slug) = LOWER(:'target_studio')
    OR LOWER(tr.business_name) LIKE '%' || LOWER(:'target_studio') || '%'
  );

COMMIT;
EOSQL
)

if [[ -n "${DATABASE_URL:-}" ]]; then
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v target_email="$EMAIL" -v target_studio="$STUDIO" <<< "$SQL"
else
  sudo -u postgres psql -d "$DB_NAME" -X -v ON_ERROR_STOP=1 -v target_email="$EMAIL" -v target_studio="$STUDIO" <<< "$SQL"
fi
