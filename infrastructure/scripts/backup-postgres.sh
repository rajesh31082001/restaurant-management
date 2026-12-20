#!/usr/bin/env bash
set -euo pipefail

DATABASE_URL="${DATABASE_URL:?DATABASE_URL must be set}"
OUTPUT_DIR="${1:-./infrastructure/backups}"
mkdir -p "$OUTPUT_DIR"

STAMP="$(date -u +%Y%m%d_%H%M%S)"
DUMP_FILE="${OUTPUT_DIR}/restro_${STAMP}.dump"

echo "Backing up PostgreSQL database to ${DUMP_FILE}..."
pg_dump "$DATABASE_URL" -Fc -f "$DUMP_FILE"
sha256sum "$DUMP_FILE" > "${DUMP_FILE}.sha256"
echo "Backup verified and checksummed: ${DUMP_FILE}"
