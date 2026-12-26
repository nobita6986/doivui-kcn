# KCN Mobile — Mục Bình luận trong menu + khung bình luận trên màn game

- **Nhánh:** `feat/kcn-mobile-comments` (base `integration/kcn-award-audio-google` @ `9975ed2`, đã gồm PR #23 + audio-gate T1B).
- **Phạm vi T1A:** chỉ `tiktok-live-kit/public/mobile/index.html` + `tiktok-live-kit/test/mobile-quiz-menu.test.js` + evidence. Không sửa `theme.js`, `theme.json`, `index.html` của theme, `live-sdk.js`, `audio.js`, `server.js`, `tts.js`, `quiz.js`; giữ nguyên thay đổi `/mobile/` của PR #23 (Start → màn thường có `☰ Menu`, chỉ `Lên Sóng Sạch` mới ẩn Menu, nhấn giữ 2 giây mở lại Menu, khóa tiếng trước Start, tắt tiếng khi Chốt trao quà).
- **Phối hợp T1B:** control WS đã đăng nhập đẩy feed bình luận; mobile xử lý đúng hợp đồng `init.chatFeed` + `type:'chat-feed'` + `type:'chat'`, dedupe theo `id`, sắp xếp cũ → mới (mới nhất ở cuối), giữ list ngắn trong RAM phía client.

## 1. Hợp đồng control WS (T1B backend)

```jsonc
// init (reconnect replay)
{ "type": "init", "chatFeed": { "mode": "live|demo|idle", "limit": 30, "items": [{ "id", "name", "text", "at" }] } }

// đổi nguồn / mode / reset / connect / disconnect
{ "type": "chat-feed", "mode": "live|demo|idle", "limit": 30, "items": [{ "id", "name", "text", "at" }] }

// tin mới
{ "type": "chat", "source": "live|demo", "item": { "id", "name", "text", "at" } }
```

- `items` cũ → mới, tối đa 30 tin RAM server; client hiển thị tối đa 80 tin gần nhất trong RAM (dedupe theo `id`, sort theo `at` tăng dần).
- Khi `mode` là `live`/`demo`, `chat` có `source` khác mode hiện tại bị bỏ qua để không trộn bình luận LIVE thật với demo; `chat-feed` đổi mode trước khi tin mới tới.
- Mobile **không** tự tạo lời đọc/TTS cho chat; A/B/C/D vẫn tính phiếu ở `quiz.handleChat` như cũ; chat mới không thêm TTS.

## 2. Tính năng UI mobile

### Mục Bình luận trong menu (`/mobile/`)
- Thêm section **`💬 Bình luận`** ngay đầu menu: hiển thị **tên người xem** + **nội dung**, tin mới nhất ở **cuối** danh sách, tự cuộn tới cuối khi mở/ có tin mới nếu đang ở gần cuối; hiển thị mode + số tin (`LIVE · 8 tin`, `Demo · …`, `Chưa LIVE · …`).
- Nút **`🔎 Đọc to bình luận gần đây`** mở màn đọc toàn màn hình (`#commentsReader`) chữ lớn dễ đọc trên điện thoại; nút **`← Quay lại`** đóng màn đọc + menu, trả MC về **đúng câu đang chơi** (không reload iframe, không tạo WebSocket mới, không đổi câu/đáp án/Top 5/điểm).
- Khi mất mạng/WS nối lại, `init.chatFeed` gửi lại lịch sử RAM; client nhận và dedupe theo `id`, không mất danh sách đang có trong RAM nếu server chưa kịp gửi feed.

### Tùy chọn `Hiện bình luận trên màn game`
- Mặc định **tắt**, lưu `localStorage` (`kcn_comments_prefs = { "showOnGame": true|false }`), giữ nguyên qua reload.
- Khi bật, khung `#gameComments` hiện **3 bình luận mới nhất** (tự giảm còn 2–1 dòng nếu màn thấp) trong **vùng đáy đang chừa** dưới Top 5 / MC strip, canh đúng ngang với khung Top 5 theo tỷ lệ T0 (toạ độ đáy 1574/1774):
  - Màn thường (iframe `fit=contain`): khung `x=30..329`, `y=641..717` trên 360×780; Top 5 kết thúc `y=637.85`; không chồng Top 5, không chồng Camera MC PiP (z-index khung 25 < PiP 30), không che câu hỏi/đáp án.
  - **Lên Sóng Sạch** (`fill-tall`): khung `x=12..348`, `y=642..718`; Top 5 kết thúc `y=638.83`; chừa chỗ cho thanh trạng thái LIVE ở đáy nên không chồng.
  - Khung nằm trong DOM của `/mobile/` (trên iframe) nên **đi cùng hình game khi chia sẻ toàn màn hình TikTok**.
- **Trong Lên Sóng Sạch, khung chỉ hiện khi người vận hành bật tùy chọn**; tắt tùy chọn thì ẩn hoàn toàn ở cả màn thường và Lên Sóng Sạch.
- Trước khi bấm `▶ Bắt đầu trò chơi`, khung bị màn Start che kín (`body.start-gate-open #gameComments { display: none !important }`), không lộ ra màn vào game; sau Start hiện ngay nếu tùy chọn đã bật.
- **Chốt trao quà:** giữ nguyên hành vi tắt tiếng (`Đã tắt âm` + `award-silent`), không phát thêm TTS/SFX; khung bình luận (nếu đang bật) nằm dưới dải MC, không chồng panel/nút `Mở phiên mới`/footer/MC strip của bố cục T0.

## 3. Kiểm tra

### Unit / static (`tiktok-live-kit`)
- `node --test` (TEMP/TMP sạch, trên nền `9975ed2`): **75/75 pass, 0 fail**.
- `node --check` inline script `public/mobile/index.html`: đạt.
- Test mới trong `test/mobile-quiz-menu.test.js`:
  - `mobile comments feed shows viewer name/text newest last and keeps a short deduped RAM list`
  - `mobile game comments toggle is opt-in, persists and only shows when enabled including Clean Stage`
  - bổ sung `msg.type === 'chat-feed' → applyChatFeedInit(msg)`.

### Playwright (Chrome headless, viewport 360×780 CSS, DPR 3 = ảnh 1080×2340 đúng tỷ lệ Galaxy A56 19.5:9, local server thật, fake camera)
**15/15 check đạt, `consoleErrors=[]`, `pageErrors=[]`** (chi tiết `metrics.json`):

1. `preStartHiddenAndSilentUi` — trước Start: màn Start che khung bình luận, chưa vào game.
2. `startFlowNormalAndHiddenWhenOff` — Start vào màn thường có `☰ Menu`, không reload iframe, WS `1→1`, không đổi câu/đáp án/Top 5; mặc định tắt nên khung ẩn.
3. `menuShowsRecentNewestLast` — mở Menu thấy đủ tên + nội dung 8 tin, tin mới nhất ở cuối, tự cuộn cuối, meta `LIVE · 8 tin`.
4. `togglePersistsAndOn` — bật tùy chọn ghi `localStorage` + `body.show-game-comments`.
5. `readerShowsFeedNewestLast` — màn đọc to hiển thị đúng thứ tự, mới nhất cuối, có nút `← Quay lại`.
6. `readerBackReturnsSameGame` — bấm `Quay lại` về đúng câu hiện tại (marker iframe giữ, WS không đổi, không request mới, câu/đáp án/Top 5 giữ nguyên).
7. `gameOverlayShows3NewestInReservedBottom` — khung hiện 3 tin mới nhất trong vùng đáy chừa, canh ngang Top 5, không chồng Top 5/Camera MC, z-index dưới PiP.
8. `layoutPreservedAndNoReload` — rect câu hỏi/đáp án/Top 5/qFoot giữ nguyên tuyệt đối; marker/WS/iframe src không đổi; không request mới.
9. `chatEventsDedupeAndSeparate` — tin mới thêm cuối; gửi trùng `id` không nhân đôi; tin `source:'demo'` bị bỏ khi đang `live`; reconnect `init` sắp xếp lại cũ→mới, dedupe.
10. `chatFeedModeSwitchApplied` — `chat-feed` đổi `live → demo` hiển thị `Demo`, tin live bị bỏ, tin demo nhận; đổi `idle` rỗng hiển thị placeholder.
11. `cleanStageOverlayFollowingGame` — vào Lên Sóng Sạch khi tùy chọn bật: khung vẫn hiện 3 tin trong vùng đáy `fill-tall`, không chồng Top 5/Camera/live bar; marker/WS/câu hỏi giữ nguyên.
12. `cleanStageOnlyWhenOptIn` — trong Lên Sóng Sạch tắt tùy chọn: khung ẩn hoàn toàn; bật lại mới hiện.
13. `awardSilenceAndFinalLayoutKept` — Chốt trao quà: `Đã tắt âm`/`award-silent`, 0 TTS/SFX mới, khung không chồng panel/nút `Mở phiên mới`/MC strip/footer.
14. `prefBeforeStartHiddenThenShown` — bật tùy chọn trước Start: bị màn Start che; bấm Start hiện ngay 3 tin, nhãn `Demo`.
15. `cameraVideoOnly` — `getUserMedia` chỉ gọi `audio:false`.

## 4. Ảnh evidence (tỷ lệ Galaxy A56: 360×780 @ DPR3 = 1080×2340)

| Tệp | Nội dung |
|---|---|
| `comments-menu-a56.jpg` | Menu `/mobile/`: mục Bình luận, tên + nội dung, mới nhất cuối, công tắc `Hiện bình luận trên màn game` đang bật, nút `Đọc to`. |
| `comments-reader-a56.jpg` | Màn đọc toàn màn hình cho MC: chữ lớn, nút `← Quay lại`. |
| `game-comments-normal-a56.jpg` | Màn game thường sau Start: `☰ Menu`, câu hỏi/đáp án/Top 5/Camera MC nguyên bố cục, khung 3 bình luận mới nhất trong vùng đáy chừa. |
| `game-comments-clean-a56.jpg` | Lên Sóng Sạch khi tùy chọn bật: full-bleed, ẩn Menu, khung bình luận đi cùng hình game. |
| `game-comments-clean-off-a56.jpg` | Lên Sóng Sạch khi tùy chọn tắt: không có khung bình luận. |
| `game-comments-final-a56.jpg` | Chốt trao quà: `Đã tắt âm`, bố cục T0 giữ nguyên, khung bình luận không chồng panel/nút/MC strip. |

## 5. Giới hạn / còn phối hợp

- Harness Playwright kiểm UI bằng cách gọi trực tiếp handler feed theo đúng hợp đồng control WS (`applyChatFeedInit` / `handleChatMessage`), vì backend T1B commit riêng sau; sau khi T1B merge nhánh này vào `integration/kcn-award-audio-google` và test T1C trên Galaxy A56 thật, cần xác nhận thêm luồng LIVE TikTok thật + chia sẻ toàn màn hình TikTok thật.
- Chưa kiểm APK mới (chỉ cập nhật web `/mobile/`, không cần APK mới).
