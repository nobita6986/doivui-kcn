# Hướng dẫn Live trực tiếp trên Android & iPhone (qua VPS Ubuntu 24/7)

## 1. Cài đặt Server lên VPS Ubuntu 22.04 / 24.04 (chạy 24/7)
1. Upload 2 thư mục `tiktok-live-kit`, `xuong-soi-kinh` và `deploy` lên `/opt/game-tiktok/` trên VPS.
2. Chạy đúng 1 lệnh:
   ```bash
   sudo bash /opt/game-tiktok/deploy/ubuntu/setup-vps.sh live.tenmien.com
   ```
   *(Nếu chưa mua tên miền, chạy `sudo bash /opt/game-tiktok/deploy/ubuntu/setup-vps.sh` để dùng qua `http://<IP_VPS>` — Android APK chạy thẳng qua IP HTTP bình thường; riêng **iPhone/iOS nên trỏ 1 tên miền HTTPS** để lưu thành App toàn màn hình và giữ kết nối ổn định).*
3. **(Khuyên dùng — Miễn phí)** Đăng ký 1 API Key tại `eulerstream.com`, điền vào `EULER_API_KEY=...` trong `/opt/game-tiktok/xuong-soi-kinh/.env` rồi khởi động lại:
   ```bash
   sudo systemctl restart xuong-soi-kinh
   ```
   *(Nếu IP VPS bị TikTok hỏi CAPTCHA/403, thuê thêm 1 Proxy dân cư VN điền vào `TIKTOK_PROXY_URL=http://user:pass@ip:port` rồi restart là hết ngay — không ảnh hưởng tài khoản TikTok).*

---

## 2. Cài App lên điện thoại Android (`.apk`)
1. Copy file `dist/XuongSoiKinh-Mobile-Android.apk` sang điện thoại Android và bấm cài đặt.
2. Mở app **Xưởng Soi Kính LIVE**, ở lần đầu nhập địa chỉ VPS (ví dụ `https://live.tenmien.com` hoặc `http://IP_VPS` hoặc `http://192.168.1.x:3939` nếu test chung Wi-Fi PC) → bấm **Lưu & Vào Sân Khấu**.

## 3. Dùng trên iPhone / iPad (iOS PWA — Không cần App Store)
1. Mở **Safari** trên iPhone → truy cập `https://live.tenmien.com/mobile/`.
2. Bấm biểu tượng **Chia sẻ (Share ⬆️)** ở thanh dưới → chọn **Thêm vào Màn hình chính (Add to Home Screen)**.
3. Mở icon **Xưởng LIVE** vừa tạo ngoài màn hình chính → chạy full màn hình dọc không thanh trình duyệt Safari!

---

## 4. Quy trình phát LIVE 5 bước trên 1 điện thoại
1. Mở ứng dụng **TikTok** → chuyển sang mục **LIVE** → chọn **📱 Trò chơi di động (Mobile Gaming)** → chọn chế độ **Màn hình dọc**.
2. Bấm **Phát LIVE** (cho phép ghi/phát màn hình điện thoại).
3. Mở app **Xưởng Soi Kính LIVE** (Android) hoặc icon **Xưởng LIVE** (iOS):
   - Chọn game muốn live ở mục **1. Chọn Game cho phiên LIVE** (hỗ trợ nhiều game cho cùng 1 kênh!).
   - Nhập `@tên_kênh_tiktok` → bấm **🚀 Kết nối LIVE**.
   - Bấm nút xanh **🎬 Lên Sóng Sạch (Ẩn Menu)** để ẩn toàn bộ bảng điều khiển, bung tràn 9:16.
4. Nếu giữa phiên muốn đổi chế độ (Lắp ráp / Bàn soi / Phòng sạch), phát lương, thưởng KPI hoặc đổi game: **nhấn giữ 3 giây vào góc trên cùng bên trái màn hình** để bảng điều khiển hiện lại.
5. Khi kết thúc, mở lại app **TikTok** và bấm **Kết thúc phiên LIVE**.

---

## 5. Cách thêm nhiều Game cho cùng 1 kênh TikTok
- Mỗi game trong hệ thống là một thư mục nằm trong `/opt/game-tiktok/xuong-soi-kinh/themes/<ten-game>/` (có `theme.json` + `index.html`).
- Chỉ cần bỏ thêm thư mục game mới vào `themes/`, app Mobile sẽ tự hiển thị thêm lựa chọn ở mục **1. Chọn Game cho phiên LIVE** mà vẫn giữ chung tài khoản kênh & server VPS!
