#!/usr/bin/env bash
# ============================================================
# Daily compressed PostgreSQL backup for Train Engine
# Add to root or postgres crontab:
#   0 3 * * * /var/www/trainengine.app/infra/scripts/backup-postgres.sh >> /var/log/trainengine-backup.log 2>&1
# ============================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/trainengine}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
DB_NAME="${DB_NAME:-trainengine}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

OUT_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.dump"
sudo -u postgres pg_dump -Fc --no-owner --no-acl "$DB_NAME" > "$OUT_FILE"
chmod 600 "$OUT_FILE"

# Prune old backups
find "$BACKUP_DIR" -type f -name "${DB_NAME}_*.dump" -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -u +%FT%TZ)] Backup written: ${OUT_FILE} ($(du -h "$OUT_FILE" | cut -f1))"
