# Lên Sóng Sạch Cổng KCN — lấp đầy WebView trên màn hình dài

- **Base:** `8c07975289d8d4cd867bb4bf632b85ef0d2d8d3a` (`fix: khử dải lệch màu Nền Cam KCN trên màn 20:9 (#13)`).
- **Fix:** `0eddc0bf92d611dcb4dfdf9830b7b4e1627fab46` (branch `fix/kcn-clean-stage-tall`).
- **Phạm vi:** chỉ frontend WebView (`/mobile/`, `live-sdk.js`, theme Cổng KCN). **Không sửa native `MainActivity.java`** — emulator xác nhận WebView đã fullscreen `0,0..360x800` / `0,0..412x916`, không có status/nav bar.

## Cách làm

- `/mobile/` gửi `postMessage({ type: 'kcn-stage-fit', mode: 'tall' | 'contain' })` vào iframe khi bật/tắt **Lên Sóng Sạch** (không reload iframe, giữ nguyên quiz/audio/camera).
- `Live.stage()` nhận fit `fill-tall`: giữ chiều ngang thiết kế `1080`, tăng chiều cao stage theo đúng tỉ lệ WebView (`~2400px` trên 20:9), scale theo chiều rộng và đặt stage tại `(0,0)` → nền Cổng KCN phủ kín WebView.
- Theme Cổng KCN thêm class `stage-tall`: khu vực câu hỏi/đáp án giãn theo chiều cao thật, vòng quay lớn hơn (`860px`), dải MC và phase info dời lên trên; **18% dưới của chiều cao stage thật** (đáy WebView) để trống cho bình luận TikTok. Khi thoát Lên Sóng Sạch, toàn bộ trở lại bố cục `fit=contain` 9:16 ban đầu.
- Mobile tính lại `stageViewportRect()` theo stage cao full-bleed để PiP Khung MC nằm đúng tâm ô Camera MC góc trên phải.

## Kiểm tra Chrome headless (Chrome 159, fake camera 720×1280, DPR 2)

- Unit tests: `node --test` → **46/46 pass, 0 fail**.
- Local server Cổng KCN: base `127.0.0.1:4089`, fix `127.0.0.1:4088`; dữ liệu quiz copy từ bộ dữ liệu T1C. Lỗi console/page ở parent + iframe: **`[]`** cho tất cả bước.

| Viewport | Hạng mục | Trước (base `8c07975`) | Sau (fix) |
|---|---|---|---|
| **360×800** | Stage trong iframe | `0,80 360×640` (letterbox 80px trên/dưới) | `0,0 360×800`, design `1080×2400`, scale `0.333` |
| 360×800 | Nền phủ stage/viewport | chỉ phủ khung 16:9 | `coversStage=true`, `coversViewport=true` |
| 360×800 | Vùng bình luận (18% đáy stage thật) | `y=605`, cao `115` | `y=656`, cao `144`; widget/leaf dưới vạch = **0**, ngoài màn = **0** |
| 360×800 | Khung MC | slot `245,9 100×113` (tính theo contain) | PiP `245,16 100×100`, `insideSlot=true`, chồng widget = **0**; video 720×1280 ready 4 |
| 360×800 | Nền Cam | phủ khung 16:9 | `camBgWrap=show`, video 720×1280 ready 4, nền phủ kín WebView |
| 360×800 | Thoát Lên Sóng Sạch | — | về `fit=contain` `0,80 360×640`, design `1080×1920` |
| **412×916** | Stage trong iframe | `0,92 412×732` (letterbox 92px trên/dưới) | `0,0 412×916`, design `1080×2401`, scale `0.381` |
| 412×916 | Nền phủ stage/viewport | chỉ phủ khung 16:9 | `coversStage=true`, `coversViewport=true` |
| 412×916 | Vùng bình luận | `y=692`, cao `132` | `y=751`, cao `165`; widget/leaf dưới vạch = **0**, ngoài màn = **0** |
| 412×916 | Khung MC | slot `281,11 114×130` | PiP `281,18 114×114`, `insideSlot=true`, chồng widget = **0**; video 720×1280 ready 4 |
| 412×916 | Nền Cam | phủ khung 16:9 | `camBgWrap=show`, video 720×1280 ready 4, nền phủ kín WebView |
| 412×916 | Thoát Lên Sóng Sạch | — | về `fit=contain` `0,92 412×732`, design `1080×1920` |

- Đã đi qua các phase **intermission / spinning / question / gợi ý / reveal / leaderboard** và **Khung MC → Nền Cam**, kể cả reload iframe khi bật/tắt Tiếng (PiP sau reload vẫn `insideSlot=true`, video ready 4).
- Kiểm tra chữ dài: câu hỏi 3 dòng + 4 đáp án dài 1 cột + gợi ý; `#qText` không tràn (`scrollH == clientH == 348`, `scrollW == clientW == 610`) ở cả 2 viewport. Đáp án cuối kết thúc tại `y=581` (360×800) / `y=666` (412×916), dải MC kết thúc `647` / `740`, đều trên vạch bình luận `656` / `751`.

## Kiểm tra Android emulator (APK test sẵn có `DoVuiKCN-Android-1.2.1-test-8c07975.apk`)

- Emulator Android 12/API 32, override `360×800` và `412×916`, density 160. Vì APK test trỏ server qua HTTP LAN (không phải secure context cho camera), dùng `adb reverse` + `http://localhost:4088` (fix) và `4089` (base) để WebView có secure context; production dùng HTTPS nên không cần thay đổi native.
- Ảnh before/after full-res (cùng thứ tự: **không camera · Khung MC · Nền Cam**):
  - `before-after-360x800.png`
  - `before-after-412x916.png`
- Trước: nền chỉ nằm trong khung 9:16, thấy rõ 2 dải tối trên/dưới ở cả 3 chế độ.
- Sau: nền phủ kín `0,0..360×800` và `0,0..412×916`; tiêu đề, câu hỏi, đáp án, dải MC nằm gọn phía trên vùng bình luận; PiP nằm trong ô góc trên phải, không che HUD/câu hỏi/đáp án; Nền Cam phủ toàn màn hình.
- Trên emulator, PiP 412×916 hiển thị hình camera; 360×800 hiển thị đúng vị trí/nhãn MC (preview tạm xám giống hệt base `8c07975`; video 720×1280 ready 4 đã xác nhận trên Chrome fake camera cả 2 viewport).
- Long-press mở lại menu: stage trở về khung contain có letterbox như cũ, không reload quiz/LIVE.
