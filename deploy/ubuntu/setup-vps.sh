#!/usr/bin/env bash
set -euo pipefail

# Script cài đặt trọn gói Game TikTok LIVE 3D lên VPS Ubuntu 22.04 / 24.04 (chạy nền 24/7)
# Cách dùng:
#   sudo bash setup-vps.sh                  (chạy HTTP trên cổng 80 hoặc ip:3939)
#   sudo bash setup-vps.sh live.tenmien.com (tự cấu hình Nginx + HTTPS Let's Encrypt miễn phí)

DOMAIN="${1:-_}"
APP_ROOT="${APP_ROOT:-/opt/game-tiktok}"
KIT_DIR="$APP_ROOT/tiktok-live-kit"
WORK_DIR="$APP_ROOT/xuong-soi-kinh"

if [ "$(id -u)" -ne 0 ]; then
  echo "Vui lòng chạy bằng quyền root: sudo bash setup-vps.sh"
  exit 1
fi

echo "=== 1. Cài đặt Node.js 22 LTS & Nginx ==="
apt-get update -y
apt-get install -y curl ca-certificates gnupg nginx
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "=== 2. Cài thư viện cho tiktok-live-kit ==="
if [ ! -f "$KIT_DIR/src/server.js" ]; then
  echo "[LỖI] Không thấy $KIT_DIR/src/server.js — hãy copy tiktok-live-kit và xuong-soi-kinh vào $APP_ROOT trước."
  exit 1
fi
cd "$KIT_DIR"
npm install --omit=dev --no-audit --no-fund

echo "=== 3. Khởi tạo .env nếu chưa có ==="
mkdir -p "$WORK_DIR/data"
if [ ! -f "$WORK_DIR/.env" ]; then
  cp "$(dirname "$0")/.env.example" "$WORK_DIR/.env"
  echo "Đã tạo $WORK_DIR/.env (anh có thể điền EULER_API_KEY hoặc TIKTOK_PROXY_URL nếu cần)."
fi

echo "=== 4. Tạo systemd service chạy nền 24/7 ==="
cat >/etc/systemd/system/xuong-soi-kinh.service <<EOF
[Unit]
Description=Xuong Soi Kinh Online 3D - TikTok LIVE Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$KIT_DIR
EnvironmentFile=$WORK_DIR/.env
ExecStart=/usr/bin/node $KIT_DIR/src/server.js
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable xuong-soi-kinh
systemctl restart xuong-soi-kinh

echo "=== 5. Cấu hình Nginx Reverse Proxy (+ WebSocket /ws) ==="
sed "s/live.tenmien.com/$DOMAIN/g" "$(dirname "$0")/nginx.conf.example" >/etc/nginx/sites-available/xuong-soi-kinh
ln -sf /etc/nginx/sites-available/xuong-soi-kinh /etc/nginx/sites-enabled/xuong-soi-kinh
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

if [ "$DOMAIN" != "_" ]; then
  echo "=== 6. Cài chứng chỉ HTTPS miễn phí cho $DOMAIN (cần thiết cho iOS PWA) ==="
  apt-get install -y certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || true
fi

echo ""
echo "========================================================="
echo " HOÀN TẤT CÀI ĐẶT SERVER TIKTOK LIVE 24/7!"
echo " - Kiểm tra trạng thái : systemctl status xuong-soi-kinh"
echo " - Xem log realtime    : journalctl -u xuong-soi-kinh -f"
echo " - Giao diện Mobile    : http://$DOMAIN/mobile/"
echo " - Bảng điều khiển PC  : http://$DOMAIN/app/"
echo "========================================================="
