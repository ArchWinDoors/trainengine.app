#!/usr/bin/env bash
# ============================================================
# Generate or rotate a client's 3rd Party REST API key (te_api_...)
# and print the full key once so it can be pasted into Maede.
#
# Usage:
#   ./rotate-client-api-key.sh [email] [studio_slug]
# Example:
#   ./rotate-client-api-key.sh ivymae.anderson@gmail.com knightfall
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

WITH target_client AS (
    SELECT
        u.id   AS client_id,
        u.trainer_id,
        u.email,
        u.full_name,
        tr.slug AS studio_slug
    FROM users u
    JOIN trainers tr ON tr.id = u.trainer_id
    WHERE LOWER(u.email) = LOWER(:'target_email')
      AND u.role = 'client'
      AND u.is_active = TRUE
      AND (
        LOWER(tr.slug) = LOWER(:'target_studio')
        OR LOWER(tr.business_name) LIKE '%' || LOWER(:'target_studio') || '%'
      )
    LIMIT 1
),
minted AS (
    SELECT
        tc.*,
        'te_api_' || translate(rtrim(encode(gen_random_bytes(24), 'base64'), '='), '+/', '-_') AS raw_token
    FROM target_client tc
),
upserted AS (
    INSERT INTO client_api_tokens (trainer_id, client_id, token_hash, token_prefix, updated_at)
    SELECT
        trainer_id,
        client_id,
        encode(digest(raw_token, 'sha256'), 'hex'),
        left(raw_token, 15),
        now()
    FROM minted
    ON CONFLICT (client_id) DO UPDATE
    SET token_hash   = EXCLUDED.token_hash,
        token_prefix = EXCLUDED.token_prefix,
        updated_at   = now()
    RETURNING client_id, token_prefix, updated_at
)
SELECT
    m.studio_slug,
    m.full_name,
    m.email,
    m.raw_token AS api_key,
    u.token_prefix,
    u.updated_at
FROM minted m
JOIN upserted u ON u.client_id = m.client_id;

COMMIT;
EOSQL
)

if [[ -n "${DATABASE_URL:-}" ]]; then
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v target_email="$EMAIL" -v target_studio="$STUDIO" <<< "$SQL"
else
  sudo -u postgres psql -d "$DB_NAME" -X -v ON_ERROR_STOP=1 -v target_email="$EMAIL" -v target_studio="$STUDIO" <<< "$SQL"
fi
