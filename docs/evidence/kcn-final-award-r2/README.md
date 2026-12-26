# KCN — Nút Bắt đầu trò chơi, khóa tiếng trước khi bắt đầu, màn trao quà T0 r2

- **Nhánh:** `feat/kcn-award-silent-final` (base `origin/main` `33a84f5`).
- **Commit chức năng:** `694e903c422d943f17ef831b78092d9a3d7e4b9b` (start gate + audio gate theme/mobile + final layout r2).
- **Commit bổ sung:** `38be624c38ed24f3968cb86f37c988d8a0e469bc` (theme lọc TTS theo mốc `Live.audioStart()` / `ev.seq`).
- **Phạm vi T1A:** `tiktok-live-kit/public/mobile/index.html`, `tiktok-live-kit/test/mobile-quiz-menu.test.js`, `xuong-soi-kinh/themes/thanh-pho-kcn/index.html`, `xuong-soi-kinh/themes/thanh-pho-kcn/theme.js`. Không sửa backend `src/core/quiz.js` / `src/server.js` / SDK.
- **Phối hợp T1B:** T1B làm server `requestSeq` + WS `audio.start` + SDK `Live.audioStart`/`Live.prewarmAudio`/`Live.audioGate` + `Kit.audio` + đo jank A56. Theme đã gọi `Live.audioStart()` nếu có và lọc `ev.seq <= boundarySeq`; khi SDK chưa có hàm này, theme vẫn khóa tiếng trước Start và bỏ TTS đến trước Start như bình thường.

## 1. Nút “Bắt đầu trò chơi” khi vừa vào `/mobile/`

- Màn vào game `#startGate` (overlay toàn màn hình) phủ ngay khi mở `/mobile/`; nút vàng lớn `#btnStartGame` **`▶ Bắt đầu trò chơi`** (cao 62px, full chiều rộng card, font 20px/900), logo HR Partner vuông 74×74, tiêu đề `ĐỐ VUI KCN` đủ dấu, trạng thái LIVE gọn và nút phụ `⚙️ Cấu hình LIVE / Camera`.
- `#drawerWrap` mặc định ẩn, `#btnOpenMenu` bị ẩn khi `body.start-gate-open`; bấm `⚙️ Cấu hình LIVE / Camera` mở bảng điều khiển cũ, bấm `← Quay lại` quay về màn Start (chưa vào game/audio vẫn khóa).
- Bấm `▶ Bắt đầu trò chơi` (hoặc `🎬 Lên Sóng Sạch` sau khi cấu hình):
  - Ẩn `#startGate`, vào `clean-stage` full-bleed tall (giữ nguyên khung T0 887×1774), gửi `postMessage({ type: 'kcn-start-game' })` vào iframe overlay để mở cổng audio.
  - **Không** đổi `stageFrame.src`, **không** reload iframe, **không** tạo WebSocket mới, **không** gọi API quiz → câu hỏi, điểm, Top 5, camera PiP và kết nối LIVE giữ nguyên.
  - Sau khi vào game vẫn giữ thao tác nhấn giữ 2 giây góc trên trái để mở lại Menu.

## 2. Cổng âm thanh trong theme

- `startGateOpen` mặc định `false` khi overlay nằm trong iframe `/mobile/` (`window.parent !== window`); overlay mở trực tiếp top-level (OBS) mặc định `true` để không phá luồng OBS cũ. Mobile gửi `kcn-start-game` → `openStartGate()`.
- Trước khi bấm Start: `playSfx`/`getAudioCtx` không tạo tiếng; `enqueueTts` bỏ hoàn toàn, không xếp hàng, không đổi dải MC; lời thoại đến muộn trước Start cũng bị bỏ.
- `prewarmAudio()` khởi tạo AudioContext sớm nhưng **trì hoãn sau paint** (`requestIdleCallback` timeout 1800ms hoặc `setTimeout` 300ms), không tạo oscillator/graph, không phát tiếng → hạn chế jank lúc mở app; bấm Start gọi `Live.audioStart()` nếu SDK cung cấp, chờ mốc `boundarySeq` (TTS mới trong lúc chờ được giữ tạm), sau đó lọc bỏ `ev.seq <= boundarySeq` (gồm bản tổng hợp về muộn).
- Sau khi bấm Start: TTS/SFX phát theo thiết lập tiếng (`localMuted`/`Live.muted`); nếu đang tắt tiếng thì giữ tắt.
- **Chốt trao quà:** `enterAwardSilence()` dừng ngay TTS đang phát, hủy tone SFX, dừng vòng quay/confetti/fly voter; khóa mọi TTS/SFX/confetti mới; hiện `Đã tắt âm` + icon loa-x; bấm mute trong màn trao quà bị bỏ qua, không ghi đè thiết lập tiếng đã lưu.
- **Mở phiên mới:** `exitAwardSilence()` khôi phục đúng thiết lập trước lúc chốt (trước bật → bật lại; trước tắt → giữ tắt); bảng chốt cũ vẫn giữ trong `rewardFinal`/`rewardHistory` và xem lại được ở mobile.
- **Âm báo bắt đầu/kết thúc trận:** `startCueMatch`/`endCueMatch` dedupe theo `matchNumber`; mỗi trận tối đa 1 lần, chỉ khi tiếng game bật và không ở màn trao quà; state lặp lại hoặc đã xử lý lúc tắt tiếng/trước Start không phát bù.

## 3. Màn trao quà đúng mẫu T0 mới (r2)

- Logo HR Partner vuông cân **122×122** (trong khung 887×1774); tiêu đề `ĐỐ VUI KCN` font 57px, padding mở rộng chống cắt dấu, hiển thị đủ `ĐỐ VUI KCN`.
- Trạng thái **`Đã tắt âm`** + icon loa-x suốt màn trao quà (`#muteBtn.award-silent.muted`); ẩn icon loa-bật.
- Chỉ **1 nút** trong `#view-final`: nút vàng **`Mở phiên mới`** 388×96px, tâm ngang đúng giữa khung (`x=443.5/887`), có icon làm mới; không còn nút khác trong nội dung trao quà.
- Kicker `BẢNG KẾT QUẢ CUỐI BUỔI`; tiêu đề `TRẢ LỜI ĐÚNG NHIỀU NHẤT`; seal `ĐÃ CHỐT TRAO QUÀ`; meta `PHIÊN #1 · TRẬN #1 · CHẶNG 1/3`; footer `Đã chốt lúc HH:mm`; dải MC `Đã lưu bảng trao quà của phiên này.`; nội dung rỗng `Chưa có ai trả lời đúng trong phiên này.`
- Panel Top 5 / rỗng nằm trên vùng bình luận 18%, không chồng footer/nút/MC strip; danh sách 5 dòng vừa khung (`319/319` px), rỗng `130/130`.
- Ghi chú mẫu T0: ảnh mẫu có pill `Menu` góc trên trái; `/mobile/` clean-stage ẩn `#btnOpenMenu` có chủ đích từ vòng trước (mở lại bằng nhấn giữ 2 giây) và giữ nguyên `.t0-frame` 887×1774 cho các màn đã duyệt. Xem `Menu` là chrome app mobile; không dời header/topbar.

## 4. Kết quả kiểm tra (Chrome headless DPR 2, local server thật, `KIT_DATA_DIR` tạm, fake camera)

Toàn bộ: **startGatePass=true, visualPass=true, audioPass=true, realButtonPass=true, gumVideoOnly=true; consoleErrors=[], pageErrors=[]** (không còn lỗi Google Fonts ngoài mạng). Số liệu chi tiết trong `metrics.json`.

### A. Trước khi bấm / sau khi bấm / giữ nguyên phiên đang chạy

| Hạng mục | 360×780 | 412×893 | 360×640 |
|---|---|---|---|
| Nút `▶ Bắt đầu trò chơi` (CSS px) | 286×62 tại `x=37,y=482.4` | 338×62 tại `x=37,y=529.5` | 286×62 tại `x=37,y=412.4` |
| Logo màn Start | 74×74 | 74×74 | 74×74 |
| Trạng thái LIVE không cắt ellipsis | `142/142` | `142/142` | `142/142` |
| Context prewarm trước Start | có, không phát audio | có | có |
| Sau Start: gate ẩn, `clean-stage`, Menu ẩn | đạt | đạt | đạt |
| Giữ câu hỏi/đáp án/Top 5, marker iframe, `Live.connected` | đạt | đạt | đạt |
| WebSocket iframe / mobile trước-sau | `1→1`, `1→1` | `1→1`, `1→1` | `1→1`, `1→1` |
| Request mới khi bấm Start / state server đổi | `[]`, không đổi | `[]`, không đổi | `[]`, không đổi |
| TTS trước Start (kể cả đến muộn) bị bỏ | đạt | đạt | đạt |

### B. Âm thanh — 12/12 bước đạt

1. `prewarm_before_start_no_audio` — AudioContext được prewarm nhưng 0 Audio/TTS/SFX trước Start.
2. `start_opens_gate_without_replaying_prestart_tts_or_cues` — mở gate, không phát bù TTS/cue cũ.
3. `post_start_tts_plays_new_only_and_drops_old_seq` — gọi `Live.audioStart()` 1 lần; TTS `seq=4 <= boundary 5` bị bỏ, `seq=6` phát.
4. `post_start_match_3_start_cue_once` — `matchStart` đúng 1 lần, state lặp lại không phát lại.
5. `post_start_match_3_end_cue_once` — `podium` đúng 1 lần, state lặp lại không phát lại.
6. `muted_no_cues_and_no_replay_after_unmute` — tắt tiếng không phát cue, bật lại không phát bù.
7. `new_match_5_and_spin_state_pre_award` — trận 5 phát cue bắt đầu, vào spinning quay vòng.
8. `award_event_stops_tts_fly_wheel_sfx_immediately` — `quiz.rewardFinalized` dừng ngay TTS/fly/wheel/SFX, hiện `Đã tắt âm`.
9. `final_view_layout_and_tts_blocked` — TTS mới bị chặn, layout đúng, camera PiP sống (video live, không audio track).
10. `mute_click_ignored_during_award` — bấm mute trong màn trao quà không đổi thiết lập.
11. `new_session_restores_sound_on` — mở phiên mới khôi phục tiếng đang bật, MC strip đổi lại.
12. `new_session_keeps_prior_muted_preference` — trước khi chốt đã tắt tiếng → sau khi mở phiên mới vẫn tắt (`Bật âm`).

- `getUserMedia` chỉ gọi `audio:false` (giữ mic cho TikTok LIVE); camera PiP vẫn `video` track `live`, `videoW=720` sau Chốt/Mở phiên mới.

### C. Nút `Mở phiên mới` thật (API backend local)

- `finalizeReward` HTTP 200, `ok:true`, snapshot `rf-…`, `finalized:true`; bấm `#finalNewSessionBtn` trong iframe → server phiên #2 `finalized:false`, `rewardFinal.id` giữ nguyên, `rewardHistory.length=1`; mobile hiện `📋 Xem lại kết quả` + select lịch sử, mở hộp thoại xem lại phiên #1; mute về `Tắt âm`; camera PiP vẫn chạy.

### D. Kiểm tra tĩnh / unit

- `node --check xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` — đạt.
- Inline script `public/mobile/index.html` — parse đạt.
- `node --test` trong `tiktok-live-kit` (TEMP/TMP sạch): **65/65 pass, 0 fail** (thêm 1 test cho start gate + postMessage `kcn-start-game`).

## 5. Ảnh evidence

| Ca | Tệp |
|---|---|
| Trước khi bấm Bắt đầu (màn Start) 360×780 / 412×893 | `start-gate-360x780.jpg`, `start-gate-412x893.jpg` |
| Sau khi bấm Bắt đầu (màn game hiện tại — câu hỏi + camera MC) 360×780 / 412×893 | `after-start-question-360x780.jpg`, `after-start-question-412x893.jpg` |
| Lúc Chốt trao quà — có Top 5, 360×780 / 412×893 | `final-top5-360x780.jpg`, `final-top5-412x893.jpg` |
| Lúc Chốt trao quà — chưa có người trả lời đúng, 360×780 / 412×893 | `final-empty-360x780.jpg`, `final-empty-412x893.jpg` |
| So sánh mẫu T0 mới (trái) và màn trao quà render (phải) | `compare-t0-final-360x780.jpg` |

## 6. Giới hạn / còn phối hợp

- Camera kiểm bằng fake camera Chromium; chưa kiểm camera thật/TikTok LIVE thật/APK trên Galaxy A56 thật trong vòng này (T1C đang đo baseline `89d2d83`; T1B đo jank sau khi gộp).
- Phía server/SDK (`requestSeq`, WS `audio.start`, `Live.audioStart`, `Live.prewarmAudio`, lọc TTS phía server) do T1B triển khai trên nhánh riêng và gộp sau; evidence này kiểm cơ chế theme với stub `Live.audioStart()` trả `boundarySeq=5`, không kiểm server T1B.
- Overlay top-level mở trực tiếp `/overlay` (OBS) giữ hành vi cũ (không bị khóa Start); cổng Start áp dụng khi overlay nằm trong iframe `/mobile/`.
