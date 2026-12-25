# Cổng KCN — Bố cục khung T0 887×1774, Câu hỏi + Camera MC + Chốt trao quà Top 5 theo phiên LIVE

- **Nhánh:** `feat/kcn-final-award` (worktree `D:\HRP-app\doivui-kcn-award`).
- **PR giao diện:** #21 (base `main`, xếp sau #19 bộ cửa vào và #20 backend T1B; thứ tự merge `#19 → #20 → #21`).
- **Nền:** `main` `dee039e` + bộ cửa PR #19 `989f829e9f8855093d8f0f8b4b86842cbe8d575a` + backend trao quà T1B PR #20 `7af61904309287b61b56b484f625b04764eaaee0` (merge `5ab63b6`).
- **Commit chức năng T1B/TOP5:** `f5394793c9e0984d2fa2fa907221681ecf69ae9d`.
- **Vòng bố cục T0 (tài liệu + code này):** commit trên cùng nhánh `feat/kcn-final-award` (xem `git log -1 -- docs/evidence/kcn-final-award/README.md`).
- **Phạm vi code thay đổi ở vòng T0:**
  - `xuong-soi-kinh/themes/thanh-pho-kcn/index.html`, `xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` (overlay game).
  - `tiktok-live-kit/public/mobile/index.html` (sửa tối thiểu, đã báo T1B trước khi sửa): PiP camera theo `cam-slot` + style `body.cam-slot-mode` + padding dòng xem lại.
- **Backend:** dùng nguyên logic T1B trong `tiktok-live-kit/src/core/quiz.js` (PR #20 + commit core giữ `uniqueId` trong session của T1B). T1A không sửa logic tính kết quả, không thêm field mới.

## Bố cục khung T0 (887×1774 = px ảnh mẫu)

- Nguồn chuẩn: ảnh T0 gốc `887×1774`. Mọi CSS px trong `.t0-frame` = 1 px ảnh T0; toàn bộ khung co giãn đồng đều theo **một tỷ lệ duy nhất** `scale = min(stageW/887, stageH/1774)`, `translate(ox, 0) scale(scale)` (neo mép trên; `ox` căn giữa ngang khi tỷ lệ màn rộng hơn khung).
- Galaxy A56 5G `360×780` (stage `1080×2340`, `scale = 1.217587`): khung render `1080×2160` (360×720 CSS), phần dư 60 CSS px phía dưới là nền sân khấu (`.bg-photo` phủ toàn stage); đáy Top 5 `1573/1774×720 = 638.3 CSS` nằm ngay trên vùng bình luận 18% (`commentTop = 639.6 CSS`).
- `412×893` (stage `1080×2341`): cùng `scale = 1.217587`, khung `412×824 CSS`, đáy Top 5 `≈731.1 CSS` < vùng bình luận 18% (`732.3 CSS`).
- Base 9:16 `360×640` (stage `1080×1920`): `scale = 1.0823`, khung `960×1920` (320×640 CSS) căn giữa ngang (`translate(60px, 0)`).
- Bỏ bố cục dàn theo chiều cao cũ (`stage-tall`); không còn toggle `body.stage-tall` trong `syncStageMode`.

### Thành phần theo ảnh T0

- **Header `17,22–596,263`:** logo `35,55 131×113`, divider vàng `x≈167`, tiêu đề 1 dòng `ĐỐ VUI KCN`, match pill `#matchPill` (`181,115 408×53`, co chữ theo nội dung `TRẬN #… · CHẶNG … · CÂU …`), viewer pill SVG mắt + `#viewerCount` (`74,184 211×59`, số thật từ `state.viewers`), nút `#muteBtn` SVG loa + `#muteLabel` (`322,184 226×59`, mặc định `Tắt âm` icon loa tắt, khi muted đổi `Bật âm` + `.muted`).
- **Camera MC `612,25–868,298` (256×273):** PiP camera dùng meta `cam-slot` `745,30,312,332` (toạ độ stage 1080) → box đúng ô mẫu; `applyPipPosition()` trong `mobile/index.html` đặt `--cam-slot-w/h = activeCamSlot.width/height × stage.scale`; CSS `body.cam-slot-mode` cho viền vàng, thẻ bo góc 22px, badge `MC` xanh góc trên phải. Không đổi hình dạng mặc định của các theme khác (pref vẫn `circle`; chỉ trong `cam-slot-mode` hiển thị thẻ bo góc theo mẫu).
- **Timer ring `66,276 152×152`** (tâm ~142,352) + topic badge `244,313 423×68` (`⚖️ Luật Lao Động`).
- **Ô câu hỏi `33,440 823×241`:** chữ trắng đậm canh giữa; `fitQuestionCopy()` co chữ tự động trong ô cố định (qText 43→min 22px, nhãn đáp án 37→min 16px) nên câu hỏi/đáp án dài không xô lệch bố cục.
- **Hai thanh mục tiêu `44/455,697 388/389×69`** (icon + nhãn; tiến độ là `.goal-fill` mờ phía sau, ẩn `.goal-track/.goal-progress`).
- **4 đáp án 2×2:** `36..438 / 451..853`, hàng `789..887` (98px) và `901..997` (96px); thẻ chữ A/B/C/D vàng, nền xanh đậm, viền vàng.
- **Dải MC `q-foot` `44,1017 800×69`:** badge `MC …` + `Bình luận A · B · C · D để trả lời!`; ẩn `.ticker-bar` và `.mc-strip` khi `body.view-question` (đúng ảnh mẫu không có ticker/thanh MC nổi dưới đáy ở màn Câu hỏi).
- **Top 5 panel `29,1146 829×428`:** tiêu đề `TOP 5 TRẢ LỜI ĐÚNG` (`y≈1159–1196`), 5 dòng từ `rewardTop5` (hạng / tên / số câu), dòng 1 highlight `1219–1276`, các dòng sau bước `52px`; dòng kẻ vàng `y≈1499`; dòng quà nguyên văn `🎁 Trả lời nhanh và đúng nhiều nhất nhận quà từ HRPARTNER` (bắt đầu `x≈123`, tự co 1 dòng nếu cần); nội dung kết thúc `y≈1574`.
- **Các màn khác** (Lên Sóng Sạch, Chốt trao quà, Xếp hạng, Podium) giữ nguyên chức năng, nội dung trong vùng an toàn của khung T0 (`padding: 280px 24px 204px`), dải MC ở `y=1514–1574`; pill trạng thái màn quay đặt trên dải MC (`bottom` cách đáy khung 280px).

## Kết quả kiểm tra (Chrome headless, DPR 2, local server thật, `KIT_DATA_DIR` tạm)

Nguồn số liệu đầy đủ: `metrics.json`. State câu hỏi sinh từ backend T1B thật (`createQuiz` + `createQuizBank`, 12 câu đã trả lời, `rewardTop5` hạng 1–5, viewers 128).

### 1. Đối chiếu toạ độ DOM (quy đổi về khung 887×1774) với ảnh mẫu T0 — màn Câu hỏi 360×780, có Camera MC

| Ô | Mẫu T0 (x,y w×h) | Đo được (x,y w×h) |
|---|---|---|
| topbar | 17,22 579×241 | 17,22 579×241 |
| logo | 35,55 131×113 | 34.5,54.5 131×113 |
| match pill | 181,115 408×53 | 180.5,114.5 408×53 |
| viewer pill | 74,184 211×59 | 73.5,183.5 211×59 |
| mute pill | 322,184 226×59 | 321.5,183.5 226×59 |
| Camera MC (PiP) | 612,25 256×273 | 611,24.6 256.2×272.6 |
| timer ring | 66,276 152×152 | 66,276 152×152 |
| topic badge | 244,313 423×68 | 244,313 407×68 (rộng theo nội dung, cùng x/y) |
| q-card | 33,440 823×241 | 33,440 823×241 |
| bar 50/50 · Gợi ý | 44,697 388×69 · 455,697 389×69 | 44,697 388×69 · 455,697 389×69 |
| đáp án A / B | 36,789 402×98 · 451,789 402×98 | 36,789 402×98 · 451,789 402×98 |
| đáp án C / D | 36,901 402×96 · 451,901 402×96 | 36,901 402×96 · 451,901 402×96 |
| dải MC (`q-foot`) | 44,1017 800×69 | 44,1017 800×69 |
| Top 5 panel | 29,1146 829×428 | 29,1146 829×428 |
| dòng 1 highlight | 49,1219 789×57 | 49,1219 789×57 |

- Sai lệch lớn nhất `|dx| ≤ 1px`, `|dy| ≤ 0.5px` (làm tròn border/subpixel); các ô chính khớp tuyệt đối.
- Bổ sung: title Top 5 `y=1161..1205` (chữ trong khoảng 1159–1196), dòng 2–5 bước `52px` (`1277, 1329, 1381, 1433`), divider `x=166.5`, dòng quà `y=1498..1543` (text bắt đầu `x=122.9`, kết thúc `y≈1542.5`), đáy panel `1574`.
- PiP camera: `class=shape-circle size-md show`, viền `rgb(245,192,74)`, bo góc `22px` — khớp ô Camera MC của ảnh mẫu.

### 2. Tỷ lệ khung, vùng bình luận 18%, câu hỏi/đáp án dài

| Hạng mục | 360×780 (A56) | 412×893 | 360×640 (9:16) |
|---|---|---|---|
| Stage | 1080×2340 | 1080×2341 | 1080×1920 |
| Transform khung | `translate(0,0) scale(1.21759)` | `translate(0,0) scale(1.21759)` | `translate(60px,0) scale(1.0823)` |
| Khung CSS / trong stage | 360×720 / có | 412×824 / có | 320×640 / có |
| Đáy Top 5 (stage px) | 1916.5 < commentTop 1918.8 | 1916.5 < 1919.6 | 1703.5 (khung 9:16 đầy đủ) |
| Body / ticker / mc-strip ở Câu hỏi | `view-question` / ẩn / ẩn | giống | giống |
| Cỡ chữ (match/q/đáp án/CTA/topic/Top5/dòng quà/timer) | 23.5 / 34 / 37 / 35 / 38 / 38·34·32 / 27 / 78 px | giống | giống |
| Tràn chữ câu hỏi thường | không (`sh 112 / ch 110`, làm tròn 2px) | không | không |
| Câu hỏi dài + đáp án dài | q co còn 32px (5 dòng), đáp án 17/22/21/30px, không cắt chữ; q-card vẫn 33,440 823×241 | giống | giống |

- Mute toggle: bấm lần 1 → nhãn `Bật âm`, class `pill mute-btn muted`, `aria-pressed=true`; bấm lần 2 → `Tắt âm`, bỏ `muted`, `aria-pressed=false` (cả 3 kích thước).
- Nội dung màn Câu hỏi: title `ĐỐ VUI KCN`; match `TRẬN #1 · CHẶNG 3/3 · CÂU 3/5`; viewers `128`; `⚖️ Luật Lao Động`; CTA `Bình luận A · B · C · D để trả lời!`; Top 5: `1 Minh Anh 12 câu`, `2 Lan Phương 10 câu`, `3 Hải Nam 9 câu`, `4 Thu Hà 8 câu`, `5 Bảo Ngọc 7 câu`; dòng quà đúng nguyên văn `Trả lời nhanh và đúng nhiều nhất nhận quà từ HRPARTNER`.

### 3. Lên Sóng Sạch (vòng quay), Chốt trao quà, Xếp hạng

| Hạng mục | 360×780 | 412×893 |
|---|---|---|
| Spinning: wheel `93.5,380 700×700`, pill `y=1413..1488` nằm trên MC strip `y=1514..1574`; body `gate-on` | đạt | đạt |
| Intermission: pill `y=1374..1437` trên MC strip | đạt | đạt |
| Chốt trao quà: 5 dòng đầy đủ, meta `PHIÊN #1 · TRẬN #1 · CHẶNG 1/2 · 8 NGƯỜI`, footer `🎁 5 suất trao quà · Đã chốt lúc 21:14` | đạt | đạt |
| Chốt trao quà: khối nội dung `y=507..1343` < MC strip `y=1514` (giao `h=0`), trên vùng bình luận 18%, list `510/510`, dòng cuối nằm trong list | đạt | đạt |
| Xếp hạng: `TRẢ LỜI ĐÚNG NHIỀU NHẤT`, badge `8 người`, 5 dòng, list `460/460`, giao MC `0`, giao `.lb-grid` `0`, trên vùng bình luận | đạt | đạt |
| Sau `newRewardSession`: về màn hiện tại (`view-leaderboard`), `finalActive=false` | đạt | đạt |

### 4. Menu `/mobile/` + xem lại kết quả (T1B)

- Menu: `✅ Đã chốt trao quà` (khóa), `🔄 Phiên trao quà mới`, `📋 Xem lại kết quả` hiển thị, hint offline, `Phiên #1 · Đã chốt · 8 người`, 8 dòng active + 8 dòng final, select lịch sử hiển thị.
- Hộp thoại xem lại: 8 dòng (5 nhận quà, 1 đồng hạng vị trí 5, `Thêm 1 người đồng hạng ngoài Top 5`), card trong viewport, **toàn bộ 8 dòng vừa khung, không cắt dòng cuối** ở cả 360×780 (`487/487`) và 412×893 (`622/622`), không tràn ngang.
- Trạng thái LIVE: đã ngắt → `⚪ LIVE đã ngắt — xem lại danh sách đầy đủ để trao quà…`; còn chạy → `🟢 LIVE vẫn đang chạy — bảng kết quả đã chốt đang hiện trên game.`
- Sau khi mở phiên mới: menu về `🏆 Chốt trao quà` (mở), hint `💾 Có 1 bản chốt trước…`, active 0 dòng, final 8 dòng; xem lại bản chốt cũ vẫn đủ 8 dòng (phiên #1).

### 5. API & bấm nút thật (local server)

- `POST /api/quiz/action { action: "finalizeReward" }` → HTTP 200, `ok:true`, snapshot `rf-…`, `rewardSession.finalized=true`; gọi lại → `ok:true`, `alreadyFinalized:true`; `GET /api/quiz` giữ `rewardFinal.id`.
- `newRewardSession` → `ok:true`, phiên #2 `finalized:false`, bảng đang chạy rỗng, vẫn giữ `rewardFinal` + `rewardHistory.length=1`.
- Bấm `#btnFinalizeReward` trên `/mobile/` → server chốt phiên, nút đổi `✅ Đã chốt trao quà`, hiện `#btnReviewResults` + hint, mở hộp thoại xem lại được; `serverFinalized=true`.
- **Console/page errors:** `pageErrors=[]`, `consoleErrors=[]` (bộ lọc bỏ lỗi tài nguyên Google Fonts ngoài mạng khi headless offline; không có lỗi JS).

### 6. Kiểm tra tự động

- `node --check xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` — đạt.
- `node --check tiktok-live-kit/src/core/quiz.js` — đạt.
- `node --test` trong `tiktok-live-kit` (TEMP/TMP sạch): **63/63 pass, 0 fail** (gồm `reward.test.js`, `mobile-quiz-menu.test.js`, `quiz.test.js`, `engine.test.js`, `core.test.js`, `navigation.test.js`, `tts.test.js`, `workshop.test.js`).

## Ảnh evidence

| Ca | Tệp |
|---|---|
| Ảnh T0 gốc đặt cạnh ảnh render cùng tỷ lệ (trái: mẫu, phải: render crop 887:1774 + camera MC) | `compare-t0-360x780.jpg` |
| Màn Câu hỏi + Camera MC (360×780) | `question-t0-360x780.jpg` |
| Màn Câu hỏi + Camera MC (412×893) | `question-t0-412x893.jpg` |
| Base 9:16 contain (360×640) | `question-base-9x16-360x640.jpg` |
| Câu hỏi dài + đáp án dài (360×780) | `long-question-360x780.jpg` |
| Lên Sóng Sạch — vòng quay (360×780) | `spinning-360x780.jpg` |
| Chốt trao quà Top 5 (360×780 / 412×893) | `final-award-360x780.jpg`, `final-award-412x893.jpg` |
| Xếp hạng (360×780) | `leaderboard-360x780.jpg` |
| Menu trao quà (360×780) | `menu-award-360x780.jpg` |
| Xem lại kết quả đầy đủ (360×780 / 412×893) | `review-full-360x780.jpg`, `review-full-412x893.jpg` |

## Giới hạn kiểm tra

- Camera MC kiểm bằng fake camera của Chromium (`--use-fake-device-for-media-stream`), chưa kiểm camera thật trên điện thoại.
- Chưa kiểm APK Android thật và phòng LIVE TikTok thật (T1B kiểm APK 1.2.2 trên MuMu); các ca trên dùng Chrome headless + local server thật + state backend T1B.
