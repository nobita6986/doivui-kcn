# Cổng KCN — Chốt trao quà Top 5 theo phiên LIVE & xem lại danh sách đầy đủ

- **Nhánh:** `feat/kcn-final-award` (worktree `D:\HRP-app\doivui-kcn-award`).
- **PR giao diện:** #21 (base `main`, xếp sau #19 bố cục và #20 backend T1B; thứ tự merge #19 → #20 → #21).
- **Nền:** `main` `dee039e` + bố cục PR #19 `989f829e9f8855093d8f0f8b4b86842cbe8d575a` + backend trao quà T1B PR #20 `7af61904309287b61b56b484f625b04764eaaee0` (merge `5ab63b6`).
- **Commit code:** `f5394793c9e0984d2fa2fa907221681ecf69ae9d`.
- **Phạm vi code mới của T1A:**
  - `xuong-soi-kinh/themes/thanh-pho-kcn/index.html`, `xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` (overlay game).
  - `tiktok-live-kit/public/mobile/index.html` (menu + màn xem lại).
  - `tiktok-live-kit/test/mobile-quiz-menu.test.js`.
- **Backend:** dùng nguyên logic T1B trong `tiktok-live-kit/src/core/quiz.js` (PR #20). T1A không sửa logic tính kết quả; không thêm field mới.

## Bàn giao đã dùng (T1B PR #20)

- State `quiz`: `rewardSession { id, number, startedAt, finalized, finalizedAt }`, `rewardTop5` (tối đa 5 entry cho overlay), `rewardLeaderboard` (đầy đủ đang chạy), `rewardFinal`, `rewardHistory`.
- Entry: `{ rank, id, name, username, handle, avatar, correctCount }`; hạng đồng hạng thi đấu (1,2,2,4...).
- Snapshot: `{ id, sessionId, sessionNumber, finalizedAt, matchNumber, blockNumber, questionInBlock, entryCount, entries, top5 }`; `entries` là danh sách đầy đủ (gồm người đồng hạng vị trí thứ 5), `top5` là 5 dòng đầu.
- Lệnh: `finalizeReward` (Chốt trao quà, chỉ khi `phase !== "question"`, idempotent), `newRewardSession` (mở phiên mới, giữ bản chốt cũ trong `rewardFinal`/`rewardHistory`).
- Event: `quiz.rewardFinalized`, `quiz.rewardSession`. Overlay dùng state `rewardTop5`/`rewardFinal`/`rewardSession` do server đẩy qua WS.

## Thay đổi giao diện

1. **Màn Xếp hạng — bảng `TRẢ LỜI ĐÚNG NHIỀU NHẤT`**
   - Lấy `q.rewardTop5` (tối đa 5 người), hiển thị hạng / tên người xem / số câu đúng; badge tổng số người theo `q.rewardLeaderboard.length`.
   - `TRẬN NÀY` và `TOP TUẦN` rút còn Top 3 để bảng chính đủ chỗ, vẫn giữ nguyên dữ liệu `leaderboard`/`weeklyTop`.
   - Ẩn banner VIP/X2 trên màn Xếp hạng và màn kết quả cuối buổi để không che tiêu đề.

2. **Màn kết quả cuối buổi trên game (sau khi bấm `Chốt trao quà`)**
   - Hiện khi `q.rewardSession.finalized === true`, ưu tiên hơn `q.phase` bình thường; giữ nguyên trên game cho tới khi mở `Phiên trao quà mới` (`newRewardSession` làm `finalized=false`, overlay tự quay về màn hiện tại).
   - Dùng `q.rewardFinal.top5` của đúng phiên hiện tại (fallback `q.rewardTop5`/`q.rewardLeaderboard` nếu state chưa có snapshot): tối đa 5 dòng, đúng hạng đồng hạng, tên, số câu đúng.
   - Meta hiển thị `PHIÊN # · TRẬN # · CHẶNG x/y · N NGƯỜI`; footer `N suất trao quà · Đã chốt lúc HH:mm`.
   - Hiệu ứng podium + confetti chạy một lần theo key `snapshot.id | sessionId | finalizedAt`, không lặp theo state tick; mở phiên mới rồi chốt lại sẽ chạy lại.
   - Nền phủ tới đáy stage; dải MC giữ nguyên vị trí trên vùng bình luận 18%; không đè vùng bình luận ở 360×800 và 412×916.

3. **Menu `/mobile/`**
   - Nút T1B `🏆 Chốt trao quà` (`data-qact="finalizeReward"`, khóa khi đang ở phase `question` kèm tooltip hướng dẫn) và `🔄 Phiên trao quà mới` (`newRewardSession`).
   - Thêm nút `📋 Xem lại kết quả` + dòng nhắc trạng thái ngay dưới cụm nút chốt.
   - Hộp thoại `#resultsReview`: tiêu đề `TRẢ LỜI ĐÚNG NHIỀU NHẤT`, trạng thái LIVE theo thời gian thực (`🟢 LIVE vẫn đang chạy` / `🟡 đang kết nối lại` / `⚪ LIVE đã ngắt`), meta phiên/trận, tóm tắt quà + đồng hạng vị trí 5, bảng đầy đủ `snapshot.entries` gồm cả `@username`/handle.
   - Dòng Top 5 (theo `snapshot.top5`) được tô `Nhận quà`; người ngoài Top 5 nhưng cùng hạng với vị trí thứ 5 được tô riêng `🤝 Đồng hạng vị trí 5` (ngoài ra vẫn thấy toàn bộ người có câu đúng trong phiên).
   - Đóng bằng nút `✕ Đóng`, bấm nền hoặc `Escape`; danh sách cuộn khi nhiều dòng (8 người trong mock vừa đủ 360×800, không tràn ngang).
   - Sau khi ngắt LIVE, nút `Xem lại kết quả` vẫn mở được (dữ liệu đã chốt nằm trong state/server, không phụ thuộc kết nối TikTok). Khi mở phiên mới, vẫn xem lại được bản chốt cũ (theo `rewardHistorySelect`/`rewardHistory`).

## Số đo kiểm tra (mock state sinh từ backend T1B + local server thật)

Nguồn đầy đủ: `metrics.json` (Chrome headless, DPR 2, `KIT_DATA_DIR` tạm; state mock 8 người có câu đúng, hạng `1,2,2,4,5,5,7,8`, Top 5 gồm hạng `1,2,2,4,5`, người hạng 5 thứ hai nằm ngoài Top 5).

| Hạng mục | 360×800 | 412×916 |
|---|---|---|
| Màn trao quà: số dòng (tối đa 5) | 5 | 5 |
| Meta / footer | `PHIÊN #1 · TRẬN #1 · CHẶNG 1/2 · 8 NGƯỜI` / `🎁 5 suất trao quà · Đã chốt lúc 21:14` | giống |
| Nằm trong vùng phase | có | có |
| Đè vùng bình luận 18% | không | không |
| Giao với dải MC (chiều cao giao) | `h=0` | `h=0` |
| Danh sách cuộn (scroll/client) | `588 / 588` (vừa đủ) | `588 / 588` |
| Nền phủ tới đáy stage | có | có |
| Xếp hạng: `TRẢ LỜI ĐÚNG NHIỀU NHẤT` | 5 dòng, badge `8 người` | 5 dòng, badge `8 người` |
| Xếp hạng: đè dải MC / grid | `h=0` / `h=0` | `h=0` / `h=0` |
| Mở phiên mới trên overlay | về `view-leaderboard`, `finalActive=false` | giống |
| Xem lại: số dòng / nhận quà / đồng hạng vị trí 5 | `8 / 5 / 1` | `8 / 5 / 1` |
| Xem lại: card trong viewport, dòng cuối thấy được | có / có | có / có |
| Xem lại: trạng thái LIVE đã ngắt | `⚪ LIVE đã ngắt — ...` | giống |
| Xem lại khi LIVE còn chạy | `🟢 LIVE vẫn đang chạy ...` | giống |
| Cuộn ngang | không | không |

- **API thật (local server):** `POST /api/quiz/action { action: "finalizeReward" }` → HTTP 200, `ok:true`, snapshot `rf-...`; gọi lại → `ok:true`, `alreadyFinalized:true`; `GET /api/quiz` giữ `rewardSession.finalized=true`; `newRewardSession` → `ok:true`, phiên #2 `finalized:false`, bảng đang chạy rỗng, vẫn giữ `rewardFinal` + `rewardHistory.length=1`.
- **Bấm nút thật trên UI `/mobile/` (server thật):** bấm `#btnFinalizeReward` → server chốt phiên, nút đổi `✅ Đã chốt trao quà`, hiện `#btnReviewResults` + hint, mở hộp thoại xem lại được (phiên rỗng hiển thị thông báo trống đúng).
- **Console/page errors:** `pageErrors=[]`; chỉ có 1 lỗi tài nguyên Google Fonts ngoài mạng (`ERR_NAME_NOT_RESOLVED`) khi headless offline, không phải lỗi JS.

## Kiểm tra tự động

- `node --check xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` — đạt.
- `node --check tiktok-live-kit/src/core/quiz.js` — đạt.
- `node --test` trong `tiktok-live-kit` (TEMP cô lập): **63/63 pass, 0 fail** (gồm `reward.test.js` của T1B, `mobile-quiz-menu.test.js`, `quiz.test.js`, `engine.test.js`, `core.test.js`, `navigation.test.js`, `tts.test.js`, `workshop.test.js`).
- Lưu ý môi trường Windows: `%TEMP%` của máy có sẵn 2.480 file `tlk-wk-*.json` cũ trùng PID nên nhóm test workshop đọc state cũ; chạy lại với `TEMP/TMP` sạch cho 63/63 pass. CI sạch sẽ không gặp hiện tượng này.

## Ảnh (full-screen `/mobile/`, DPR 2)

| Ca | 360×800 | 412×916 |
|---|---|---|
| Màn trao quà trên game (`Chốt trao quà`) | `final-award-360x800.jpg` | `final-award-412x916.jpg` |
| Màn xem lại danh sách đầy đủ (LIVE đã ngắt) | `review-full-360x800.jpg` | `review-full-412x916.jpg` |
| Màn Xếp hạng — bảng `TRẢ LỜI ĐÚNG NHIỀU NHẤT` | `leaderboard-360x800.jpg` | `leaderboard-412x916.jpg` |
| Menu — nút Chốt trao quà + Xem lại kết quả | `menu-award-360x800.jpg` | `menu-award-412x916.jpg` |

## Giới hạn

- Chưa kiểm trên điện thoại Android thật / phiên TikTok LIVE thật / camera thật; ảnh và số đo dùng local server + state mock sinh từ chính backend T1B.
- Ảnh panel là phần WebView Cổng KCN; vùng bình luận 18% cuối màn hình được kiểm bằng hình học stage (`commentTop = stageH * 0.82`).
