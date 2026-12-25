# Cổng KCN — phóng to header & tận dụng diện tích màn hình câu hỏi

- **Mốc so sánh (base/main):** `dee039e97d61ab2ac3ed16b12038d03af51016b0` (`dee039e`).
- **Nhánh:** `ui/kcn-stage-layout` (worktree `D:\HRP-app\doivui-kcn-layout`).
- **Commit code:** `9a5e29232137380068fb3bd96faee996918904d9`.
- **Phạm vi tệp:** chỉ theme Cổng KCN — `xuong-soi-kinh/themes/thanh-pho-kcn/index.html`, `xuong-soi-kinh/themes/thanh-pho-kcn/theme.js`. Không sửa `tiktok-live-kit/public/mobile/index.html`, `live-sdk.js` hay native.
- **Đối chiếu ảnh người dùng:** ảnh cận header (653×310) và ảnh full màn câu hỏi dài (498×978, vùng nội dung 444×978) khớp chế độ **Lên Sóng Sạch** dạng tall; so sánh trực tiếp ở `before-after-clean-question-*` và `before-after-clean-long-question-*`.

## Thay đổi

1. **Header rõ hơn**
   - Logo `64 → 96px`, tên game `44 → 54px`, dòng phụ `16 → 19px`, dòng `TRẬN · CHẶNG · CÂU` `18 → 24px`, nút xem/tắt tiếng lớn hơn; toàn bộ cụm vẫn dừng ở design `x=714`, chừa ô Camera MC `736..1036` (PiP bắt đầu `x≈735–736`, không đè).
   - Đồng hồ `112 → 146px` (tall `164px`), số `42 → 56px` (tall `62px`); badge chủ đề `24 → 32px` (tall `36px`).
   - `#audioUnlockBtn` dời sang dải trống bên phải dưới ô Camera MC (`top:392px; right:24px`) để không che chủ đề/đồng hồ và không bị PiP che khi autoplay bị chặn.
   - Ticker/phase-area hạ nhẹ (`ticker top 222px`, `phase-area top 272px`) để hết chồng 6 design px giữa ticker và hàng đồng hồ như baseline.
2. **Bố cục câu hỏi gọn, dùng hết chiều cao**
   - Bỏ `space-between` kiểu tall (4 khoảng hở 164 design px = ~27% chiều cao) → dùng luồng top-down với gap `14px` (tall `16px`).
   - `q-layout` mở rộng `720 → 1032px`; câu hỏi `44/36/31 → 50/42/36px` (tall `58/48/40px`); thanh 50/50 & Gợi ý `19 → 22px` (tall `24px`).
   - Lưới 4 thẻ đáp án tự giãn lấp phần còn lại tới sát dải MC: 2 cột cho đáp án ngắn, 1 cột cho đáp án dài; chữ `29 → 36px` (tall `40px`), chữ cái `60 → 68px` (tall `76px`); đáp án dài `26 → 30px` (tall `34px`).
   - Màn Đáp án giữ hàng đồng hồ ✓ + chủ đề (nhất quán với Vòng quay/Câu hỏi), thêm cỡ chữ cho đáp án dài (`compact`/`long`) để không tràn.
3. **Dải MC & nền sân khấu**
   - Dải MC neo theo `bottom: calc(var(--stage-h) * 0.18 + 8px)` ở cả 1920 và tall → đáy dải cách mép trên vùng bình luận 18% đúng **8 design px** (~2,7px @360 / ~3,1px @412), thay vì 30,4/27,8 design px.
   - Nền sân khấu phủ trọn stage tới đáy ở cả 9:16 và tall (`bgCoverStage=true`), giảm scrim đáy (`0.88 → 0.52`) và `object-position: center bottom` để ảnh nền còn rõ tới đáy thay vì tối đen.

## Số đo trước/sau (design px trên stage 1080)

Nguồn đầy đủ: `layout-metrics.json` (đo bằng local server cô lập + Chrome 159 headless, camera giả, `KIT_DATA_DIR` tạm).

| Hạng mục | Base `dee039e` | Sau `9a5e292` |
|---|---|---|
| Logo / tên game / dòng phụ / dòng trận | `64 / 44 / 16 / 18` | `96 / 54 / 19 / 24` |
| Đồng hồ / số / chủ đề | `112 / 42 / 24` | `146 / 56 / 32` (tall `164 / 62 / 36`) |
| Câu hỏi (thường / compact / dài) | `44 / 36 / 31` | `50 / 42 / 36` (tall `58 / 48 / 40`) |
| Chữ đáp án / chữ cái | `29 / 60` | `36 / 68` (tall `40 / 76`) |
| Đáp án dài (1 cột) | `26 / 46` | `30 / 54` (tall `34 / 60`) |
| Bề ngang khu câu hỏi | `720` | `1032` |
| Khoảng hở các khối (Lên Sóng Sạch) | `164` × 4 (space-between) | `16` × 4 (cố định) |
| Thẻ đáp án 2×2 (rộng × cao, clean standard) | `350×190` | `506×459` @360 / `506×460` @412 |
| Thẻ đáp án dài 1 cột (clean long-answers) | `720×148` | `1032×221` |
| Dải MC → mép vùng bình luận 18% | `30,4` @360 / `27,8` @412 | `8,4` @360 / `7,8` @412 |
| Nền phủ stage tới đáy | có (tối gần đen ở đáy) | có, ảnh nền rõ tới đáy hơn |

- **Không đè vùng bình luận:** `belowComment=[]` ở cả 360×800 và 412×916 cho mọi ca (thường, dài, có gợi ý + 50/50, reveal, tall).
- **Không tràn chữ:** kiểm 32 ca (2 viewport × normal/clean × standard, hint+50/50, longQ, longAnswers, header dài `TRẬN #125 · CHẶNG 2/3 · CÂU 3/5` + `👁️ 12.345`, reveal standard/long/huge 180 ký tự) → tất cả `qText`/`opt-label`/`reveal-answer` không tràn, header không tràn (`topOverflow=false`), không có phần tử nào dưới vùng bình luận.
- **Khung MC:** PiP nằm trong slot `736..1036, 28..368`; topbar kết thúc `714`, không đè PiP ở 360×800 và 412×916.

## Kiểm tra

- `node --test` trong `tiktok-live-kit`: **58/58 pass, 0 fail**.
- Ảnh chụp local `/mobile/` full-screen, DPR 2, không sửa VPS/production; console/page errors ở mỗi viewport: **`[]`**.

## Ảnh trước / sau (mỗi panel là full-screen /mobile/ tại 360×800 hoặc 412×916, DPR 2)

| Ca | 360×800 | 412×916 |
|---|---|---|
| Câu hỏi thường (có Menu) | `before-after-question-360x800.jpg` | `before-after-question-412x916.jpg` |
| Lên Sóng Sạch — câu hỏi thường (tall) | `before-after-clean-question-360x800.jpg` | `before-after-clean-question-412x916.jpg` |
| Khung MC (PiP camera) | `before-after-camera-pip-360x800.jpg` | `before-after-camera-pip-412x916.jpg` |
| Câu hỏi dài (2×2) | `before-after-long-question-360x800.jpg` | `before-after-long-question-412x916.jpg` |
| Lên Sóng Sạch — câu hỏi dài | `before-after-clean-long-question-360x800.jpg` | `before-after-clean-long-question-412x916.jpg` |
| Lên Sóng Sạch — đáp án dài (1 cột) | `before-after-clean-long-answers-360x800.jpg` | `before-after-clean-long-answers-412x916.jpg` |
| Lên Sóng Sạch — Đáp án dài (reveal) | `before-after-clean-reveal-long-answer-360x800.jpg` | `before-after-clean-reveal-long-answer-412x916.jpg` |
| Lên Sóng Sạch — Vòng quay (header đồng bộ) | `before-after-clean-spinning-360x800.jpg` | `before-after-clean-spinning-412x916.jpg` |
