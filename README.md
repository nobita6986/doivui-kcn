# Đố vui KCN — HR Partner TikTok LIVE

Game show trắc nghiệm tương tác **9:16** cho TikTok LIVE, thiết kế riêng cho chủ đề Khu công nghiệp Miền Bắc và thương hiệu tuyển dụng **HR Partner**.

## Tính năng chính
- **Vòng chơi 6 pha chuyên nghiệp** (không chớp nháy / ESD-safe, chừa thoáng 18% đáy cho chat TikTok):
  1. Màn chờ & hướng dẫn người chơi mới
  2. Vòng quay chủ đề SVG (easing mượt + hiệu ứng âm thanh)
  3. Câu hỏi + đồng hồ đếm ngược + thanh tiến độ **50/50 (50 tim)** & **Gợi ý (3 chia sẻ / quà 1 xu)** + avatar người chơi nhảy lên đáp án A/B/C/D
  4. Công bố đáp án + mẹo / thông tin HR Partner + Top 3 trả lời nhanh nhất
  5. Bảng xếp hạng Chặng & BXH Tuần (tự động lưu theo tuần ISO)
  6. Bục vinh danh Top 3 (Podium) + pháo giấy nhẹ
- **Ngân hàng câu hỏi động (cập nhật nóng không cần khởi động lại)**:
  - Seed sẵn 10 câu hỏi mẫu (6 chủ đề KCN Miền Bắc) trong `xuong-soi-kinh/themes/thanh-pho-kcn/questions.json`.
  - Trang quản trị `/quiz-admin/` hỗ trợ thêm/sửa/xóa, **Import/Export CSV (Excel UTF-8 BOM) & JSON**, và **đồng bộ từ URL HTTPS / Google Sheets CSV** (đã chống SSRF).
- **Chế độ Mobile LIVE (`/mobile/`) & Android APK**:
  - Hỗ trợ **Camera MC (Cách 1)**: Khung MC nổi kéo thả (Tròn/Bo góc, S/M/L, lật gương, trước/sau) hoặc Nền Camera toàn màn hình; chỉ lấy hình (`audio: false`) để giữ mic cho TikTok LIVE.
  - Tự dò `Room ID` trực tiếp bằng mạng 4G/WiFi điện thoại trong APK (`fetchTikTokRoomIdAsync`) để tránh TikTok chặn IP datacenter trên VPS.
- **Giọng đọc tiếng Việt dự phòng kép**: Edge Neural TTS tự chuyển sang Google Translate TTS tiếng Việt khi Edge ngắt luồng.
- **Bảo mật quản trị**: Hỗ trợ biến môi trường `ADMIN_KEY` (cookie `HttpOnly` ký HMAC-SHA256 + `timingSafeEqual`) khóa toàn bộ trang quản trị & API, vẫn mở công khai `/overlay` cho OBS / TikTok LIVE Studio.

## Cấu trúc thư mục
- `tiktok-live-kit/` — Backend Node.js (Express-free HTTP + WebSocket), Quiz Engine, Question Bank, TTS, `/mobile/`, `/app/`, `/quiz-admin/`
- `xuong-soi-kinh/themes/thanh-pho-kcn/` — Theme **Đố vui KCN** (9:16 overlay, vòng quay, câu hỏi seed, assets)
- `mobile-android/` — Dự án Android WebView native (trỏ mặc định về `https://live.hrpartner.vn`, cấp quyền Camera & cookie bền vững)
- `desktop-windows/` — App Windows x64 mở sân khấu Đố vui KCN bằng WebView2
- `deploy/ubuntu/` — Mẫu triển khai Ubuntu VPS 24/7 + Nginx + `.env.example`

## Chạy cục bộ (Development)
```bash
cd tiktok-live-kit
npm install
npm test
KIT_THEMES_DIR=../xuong-soi-kinh/themes KIT_CONFIG=../xuong-soi-kinh/config.json KIT_DATA_DIR=../xuong-soi-kinh/data node src/server.js
```

## Đóng gói Android APK
Sao chép `mobile-android/keystore.properties.example` thành `mobile-android/keystore.properties` (không commit lên Git), điền thông tin keystore ký release (hoặc dùng biến môi trường `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASS`), rồi chạy:
```powershell
.\mobile-android\build-apk.ps1 -ServerUrl "https://live.hrpartner.vn"
```
File xuất ra: `dist/DoVuiKCN-Mobile-Android.apk`.

## Đóng gói Windows EXE
Chạy `.\desktop-windows\build-exe.ps1` với .NET 10 SDK. File xuất ra: `dist/DoVuiKCN-LIVEStudio-Windows-x64-unsigned.exe`. Xem [hướng dẫn TikTok LIVE Studio](desktop-windows/README.vi.md).

## Biến môi trường triển khai VPS
Xem `deploy/ubuntu/.env.example`. Các biến chính:
- `PORT=3939`, `HOST=127.0.0.1`, `THEME=thanh-pho-kcn`
- `ALLOWED_HOSTS=live.hrpartner.vn,localhost,127.0.0.1`
- `ADMIN_KEY=<mã quản trị ngẫu nhiên mạnh>`
- `TIKTOK_PROXY_URL` / `EULER_API_KEY` *(tùy chọn)*
