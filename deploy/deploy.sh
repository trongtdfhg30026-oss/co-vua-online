#!/usr/bin/env bash
# Triển khai web cờ vua online lên máy ảo Oracle Always Free (Ubuntu).
# Chạy trên máy ảo, trong thư mục repo (~/co-vua-online) hoặc bất cứ đâu:
#   REPO_URL=https://github.com/<ban>/co-vua-online.git bash deploy/deploy.sh
# Chạy lại script này để cập nhật code mới (git pull + build lại + up).
set -euo pipefail

REPO_DIR="${REPO_DIR:-$HOME/co-vua-online}"
REPO_URL="${REPO_URL:-}"

echo "== 1. Lấy mã nguồn =="
if [ -d "$REPO_DIR/.git" ]; then
  cd "$REPO_DIR"
  git pull --ff-only || echo "Cảnh báo: git pull thất bại, dùng code hiện có."
elif [ -n "$REPO_URL" ]; then
  git clone "$REPO_URL" "$REPO_DIR"
  cd "$REPO_DIR"
else
  echo "Không thấy repo ở $REPO_DIR và chưa có REPO_URL."
  echo "Cách 1: git clone repo lên máy ảo trước rồi chạy lại script."
  echo "Cách 2: REPO_URL=https://github.com/<ban>/co-vua-online.git bash deploy/deploy.sh"
  exit 1
fi

echo "== 2. Cài Node 22 + Docker (nếu thiếu) =="
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
if ! command -v docker >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y docker.io docker-compose-v2 || sudo apt-get install -y docker.io
fi
if ! docker compose version >/dev/null 2>&1; then
  # Ubuntu cũ không có gói docker-compose-v2: lấy plugin v2 trực tiếp.
  ARCH="$(uname -m)"
  sudo mkdir -p /usr/local/lib/docker/cli-plugins
  sudo curl -fsSL "https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-${ARCH}" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi
if docker ps >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="sudo docker"; fi
$DOCKER compose version

echo "== 3. Tên miền công khai =="
PUBLIC_IP="$(curl -fsSL https://ifconfig.me || curl -fsSL https://api.ipify.org)"
DOMAIN="${DOMAIN:-${PUBLIC_IP}.sslip.io}"
echo "IP công khai: $PUBLIC_IP"
echo "Tên miền: https://$DOMAIN"

echo "== 4. File môi trường deploy/.env =="
ENV_FILE="$REPO_DIR/deploy/.env"
if [ ! -f "$ENV_FILE" ]; then
  POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  printf 'DOMAIN=%s\nPOSTGRES_PASSWORD=%s\n' "$DOMAIN" "$POSTGRES_PASSWORD" > "$ENV_FILE"
  echo "Đã tạo deploy/.env (mật khẩu Postgres sinh ngẫu nhiên, giữ kín file này)."
else
  # Cập nhật DOMAIN nếu IP đổi, giữ nguyên mật khẩu cũ.
  sed -i "s/^DOMAIN=.*/DOMAIN=$DOMAIN/" "$ENV_FILE"
  grep -q "^POSTGRES_PASSWORD=.\+" "$ENV_FILE" || \
    printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" >> "$ENV_FILE"
fi
# Nạp DOMAIN để dùng ở bước dưới (không in mật khẩu).
set -a; . "$ENV_FILE"; set +a

echo "== 5. Mở cổng 80/443 trên firewall máy (nếu ufw đang bật) =="
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
fi

echo "== 6. Build web tĩnh =="
# Web tự lấy origin của trang (online.ts), khỏi cần VITE_SERVER_URL
# vì Caddy phục vụ web và server cùng một origin.
cd "$REPO_DIR"
npm ci
npm run build --workspace=apps/web

echo "== 7. Build + chạy server, Postgres, Caddy =="
cd "$REPO_DIR/deploy"
$DOCKER compose -f docker-compose.prod.yml --env-file .env up -d --build

echo "== 8. Chờ HTTPS lên (Caddy cấp chứng chỉ lần đầu có thể mất 1-2 phút) =="
OK=0
for _ in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/health" >/dev/null 2>&1; then OK=1; break; fi
  sleep 5
done
if [ "$OK" = 1 ]; then
  echo "XONG. Mở trình duyệt vào: https://$DOMAIN"
  curl -fsS "https://$DOMAIN/health"; echo
else
  echo "Chưa thấy https://$DOMAIN/health trả về. Kiểm tra log:"
  echo "  $DOCKER compose -f docker-compose.prod.yml logs --tail=100"
  exit 1
fi
echo "Gợi ý cron giữ máy + sao lưu (xem README-DEPLOY.md mục 6)."
