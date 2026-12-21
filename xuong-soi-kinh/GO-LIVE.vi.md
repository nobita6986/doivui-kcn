# Hướng dẫn lên sóng 9:16 — "Xưởng Soi Kính Online" (3D)

## 1. Chuẩn bị phần cứng & An toàn ESD
- **Bàn làm việc**: trải thảm ESD màu xanh/xám nối đất đúng chuẩn, dùng khay linh kiện dán mã nội bộ (VD: `Kít #12 — Lô Test`), **không để tên khách hàng, số đơn thật hay giấy tờ NDA** lọt vào góc quay webcam.
- **Kính lúp / kính hiển vi**: đèn LED trắng 6000K nghiêng góc 45° (hoặc dùng tấm lọc phân cực) để không phản chiếu chói lên kính. Chọn linh kiện cỡ vừa (giắc cắm, IC trung) để người xem nhìn rõ trên màn hình điện thoại.
- **Bàn đạp 3 pedal USB + Nút bấm to USB**:
  - Đặt dưới sàn / mép ngoài vùng thảm ESD, **chọn loại vỏ nhựa không kim loại trơ**.
  - Dùng phần mềm đi kèm bàn đạp map phím sang **`F13`, `F14`, `F15`, `F16`** (tuyệt đối **không dùng `F5`**).
  - Cài [AutoHotkey v2](https://www.autohotkey.com/) và mở file `pedals.ahk` trước khi live:
    - `F13` (Pedal trái): Mở ca ↔ Kết thúc ca (40 phút làm / 10 phút giải lao).
    - `F14` (Pedal giữa): Đọc TTS cảm ơn người tặng quà gần nhất (không cần nhìn màn hình).
    - `F15` (Pedal phải): Tặng ngẫu nhiên 1 công nhân trong xưởng 5 phút năng suất ×2.
    - `F16` (Nút bấm to USB): Bắt đầu / Xác nhận mini-game **"Cứu kít hàng"**.
- **Tai nghe 1 bên**: đeo để nghe tiếng beep xác nhận pedal và âm báo êm 5 giây trước khi hiệu ứng gift lớn chạy (tránh giật tay khi cầm linh kiện).

## 2. Chạy phần mềm (1 chạm)
1. Nhấn đúp **`run.bat`** → tự khởi động server tại `http://127.0.0.1:3939/`.
2. Kiểm tra vùng an toàn không bị UI TikTok che bằng cách mở thử: `http://127.0.0.1:3939/overlay?safe`.
3. Ở tab **Thử nghiệm** trên bảng điều khiển, bấm thử **Tạo đám đông 30 người**, **Quà nhỏ**, **Quà lớn** để kiểm tra 3D chạy mượt 30 FPS và cảnh báo 5 giây hoạt động đúng.

## 3. Ghép hình & âm thanh vào TikTok LIVE Studio (qua OBS)
1. Mở **OBS Studio**:
   - Tạo Canvas dọc **`1080 × 1920`** (`Settings → Video`).
   - Thêm nguồn **Browser Source**: URL `http://127.0.0.1:3939/overlay?obs=1`, rộng `1080`, cao `1920`.
   - Bấm chuột phải vào Browser Source trong Audio Mixer → **Advanced Audio Properties** → chọn **Monitor and Output** để vừa đẩy tiếng lên live vừa nghe qua tai nghe.
   - Thêm nguồn **Video Capture Device** (webcam quay cận 2 tay & trạm kính lúp), thu nhỏ chiếm ~20% ở góc trên không che đồng hồ/bảng PHÒNG SẾP.
   - Bấm **Start Virtual Camera** trong OBS.
2. Mở **TikTok LIVE Studio**:
   - Chọn nguồn camera là **OBS Virtual Camera** và bật thu âm thanh hệ thống/micro.
   - *(Cách đơn giản không qua OBS)*: chạy **`overlay.bat`** rồi chọn **Window Capture** trong TikTok LIVE Studio, đặt thêm camera webcam PIP ngay trong LIVE Studio.

## 4. Kết nối sự kiện TikTok & Dự phòng nóng 30 giây
- **Cách ưu tiên (`auto`)**: Nếu đã mở **TikFinity Desktop** và kết nối kênh trên TikFinity, bảng điều khiển sẽ tự lấy qua `ws://127.0.0.1:21213`. Nếu không mở TikFinity, hệ thống tự chuyển sang `tiktok-live-connector`.
- **Nếu chạy `connector` trực tiếp**: đăng ký Free API Key tại [eulerstream.com](https://www.eulerstream.com) (2.500 req/ngày miễn phí) và đặt biến môi trường `EULER_API_KEY` trước khi chạy `run.bat` để tránh lỗi `429`.
- **Tuyệt đối không nhập `sessionId` tài khoản TikTok chính** vào bất kỳ file cấu hình nào.
- **Nếu `connector` bị TikTok đổi giao thức giữa ca**: mở TikFinity Desktop, nối kênh của bạn, rồi bấm **Kết nối lại** ở chế độ `TikFinity` trên bảng điều khiển (mất ~30 giây, dữ liệu ca & BXH tuần giữ nguyên).
