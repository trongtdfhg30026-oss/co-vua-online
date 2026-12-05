#!/usr/bin/env bash
# Sao lưu database Postgres ra file nén, giữ 7 bản mới nhất.
# Chạy tay: bash deploy/backup.sh
# Chạy tự động mỗi đêm: thêm vào crontab (xem README-DEPLOY.md mục 6).
# Khôi phục: gunzip -c <file> | docker compose -f docker-compose.prod.yml exec -T db psql -U covua -d co_vua_online
set -euo pipefail
cd "$(dirname "$0")"
if docker ps >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="sudo docker"; fi
mkdir -p backups
OUT="backups/co-vua-$(date +%Y%m%d-%H%M).sql.gz"
$DOCKER compose -f docker-compose.prod.yml exec -T db pg_dump -U covua -d co_vua_online | gzip > "$OUT"
ls -t backups/*.sql.gz | tail -n +8 | xargs -r rm --
echo "Đã sao lưu: $OUT"
