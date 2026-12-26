# KCN — Bắt đầu trò chơi (màn thường có ☰ Menu) tách khỏi Lên Sóng Sạch (ẩn Menu)

- **Nhánh:** `feat/kcn-award-silent-final` (base `origin/main` `33a84f5`, PR #23).
- **Commit chức năng:** `694e903c422d943f17ef831b78092d9a3d7e4b9b` (start gate + audio gate + final T0 r2).
- **Commit lọc TTS:** `38be624c38ed24f3968cb86f37c988d8a0e469bc` (theme chờ `Live.audioStart()`, lọc `ev.seq <= boundarySeq`).
- **Commit sửa tách thao tác:** `16a0561` — `Start` vào màn game thường có nút `☰ Menu`; chỉ `Lên Sóng Sạch` mới ẩn Menu.
- **Phạm vi T1A:** `tiktok-live-kit/public/mobile/index.html`, `tiktok-live-kit/test/mobile-quiz-menu.test.js`, `xuong-soi-kinh/themes/thanh-pho-kcn/index.html`, `theme.js`. Không sửa backend `quiz.js`/`server.js`/SDK.
- **Phối hợp T1B:** T1B giữ nhánh `feat/kcn-audio-gate-perf` (server `requestSeq` + WS `audio.start`, SDK `Live.audioStart`/`Live.prewarmAudio`/`Live.audioGate`, `Kit.audio`, probe `__kcnAudioMetrics`, tối ưu FPS/đo A56). T1A giữ `openStartGate()` gọi `Live.audioStart()` + lọc `ev.seq <= boundarySeq` (commit `38be624`); khi gộp dùng `theme.js` mới nhất của PR #23 làm nền rồi thêm probe T1B để không mất logic audio gate/không đụng tối ưu FPS.

## 1. Tách hai thao tác (đúng yêu cầu)

### `▶ Bắt đầu trò chơi` (`#btnStartGame`)
- Ẩn màn Start, mở khóa audio trong overlay (`kcn-start-game`) theo đúng thiết lập tiếng hiện tại (đang bật → phát; đang tắt → giữ tắt).
- Đưa về **màn game thường**: body **không** `clean-stage`, `#drawerWrap` ẩn, `#unlockHotspot` không active, **nút `☰ Menu` (`#btnOpenMenu`) hiển thị rõ** ở góc trên trái; stage fit `contain` (không tự bật ẩn Menu).
- **Không reload game**: không đổi `stageFrame.src`, không tạo WebSocket mới, không gọi API quiz → giữ nguyên câu hỏi, đáp án, Top 5, camera PiP và kết nối LIVE.

### `🎬 Lên Sóng Sạch (Ẩn Menu)` (`#btnCleanStage`)
- **Chỉ** khi người vận hành chủ động bấm nút này mới vào `clean-stage`: ẩn Menu, `#unlockHotspot.active` hiện vòng nhấn giữ, stage `fit = fill-tall` full-bleed tall.
- **Không mở khóa audio**: nếu bấm `Lên Sóng Sạch` trước khi bấm `Bắt đầu trò chơi`, game vẫn im tiếng hoàn toàn (TTS/SFX/context đều bị khóa).
- Giữ nguyên thao tác **nhấn giữ 2 giây góc trên trái** (`#unlockHotspot`, `HOLD_MS = 2000`) để mở lại Menu; đóng Menu trở về màn game thường có `☰ Menu` (hoặc về màn Start nếu chưa bấm Bắt đầu).
- Chuyển chế độ chỉ gửi `postMessage({ type: 'kcn-stage-fit' })` và đổi class body — **không tải lại iframe/không nối lại LIVE/không gọi mạng**. Vòng quay đang chạy (WAAPI) vẫn tiếp tục animation khi vào `Lên Sóng Sạch`; các tối ưu FPS trong `theme.js` (wheel WAAPI, canvas ~30fps, cache layout fly-voter) giữ nguyên, không bị sửa trong vòng này.

## 2. Cổng âm thanh (giữ im tiếng trước khi bấm Bắt đầu)

- `startGateOpen` mặc định `false` khi overlay trong iframe `/mobile/`; overlay top-level `/overlay` (OBS) mặc định `true` để giữ luồng OBS cũ. Mobile gửi `kcn-start-game` khi bấm `Bắt đầu trò chơi` → `openStartGate()`.
- Trước Start: `playSfx`/`getAudioCtx` không tạo tiếng; `enqueueTts` bỏ hoàn toàn, không xếp hàng, không đổi dải MC kể cả lời thoại đến muộn; bấm `Lên Sóng Sạch` trước Start cũng không mở audio.
- `prewarmAudio()` khởi tạo AudioContext sớm nhưng **trì hoãn sau paint** (`requestIdleCallback` timeout 1800ms hoặc `setTimeout` 300ms), không tạo oscillator/graph, không phát tiếng → hạn chế jank lúc mở app.
- Sau Start: gọi `Live.audioStart()` nếu SDK có, chờ mốc `boundarySeq` (buffer TTS trong lúc chờ), lọc bỏ `ev.seq <= boundarySeq`; phát theo thiết lập tiếng.
- **Chốt trao quà:** dừng ngay TTS đang phát, hủy tone SFX, dừng vòng quay/confetti/fly voter; khóa mọi TTS/SFX/confetti mới; hiện `Đã tắt âm` + icon loa-x; bấm mute trong màn trao quà bị bỏ qua, không ghi đè thiết lập đã lưu.
- **Mở phiên mới:** khôi phục đúng thiết lập tiếng trước lúc chốt (trước bật → bật lại; trước tắt → giữ tắt); bảng chốt cũ vẫn giữ trong `rewardFinal`/`rewardHistory` và xem lại được ở mobile.
- **Âm báo bắt đầu/kết thúc trận:** dedupe theo `matchNumber` (`startCueMatch`/`endCueMatch`), tối đa 1 lần/trận, chỉ khi tiếng game bật và không ở màn trao quà.

## 3. Màn trao quà đúng mẫu T0 mới (không đổi)

- Logo HR Partner vuông cân **122×122**; tiêu đề `ĐỐ VUI KCN` font 57px đủ dấu/đủ chữ (`padding` mở rộng chống cắt dấu).
- Trạng thái **`Đã tắt âm`** + icon loa-x suốt màn trao quà (`#muteBtn.award-silent.muted`); ẩn icon loa-bật.
- Chỉ **1 nút** trong `#view-final`: nút vàng **`Mở phiên mới`** 388×96px căn giữa (`x=443.5/887`), icon làm mới.
- Kicker `BẢNG KẾT QUẢ CUỐI BUỔI`; tiêu đề `TRẢ LỜI ĐÚNG NHIỀU NHẤT`; seal `ĐÃ CHỐT TRAO QUÀ`; meta `PHIÊN #1 · TRẬN #1 · CHẶNG 1/3`; footer `Đã chốt lúc HH:mm`; dải MC `Đã lưu bảng trao quà của phiên này.`; rỗng `Chưa có ai trả lời đúng trong phiên này.`
- Top 5/rỗng không tràn/chồng footer/nút/MC strip; kiểm cả trong `Lên Sóng Sạch` (T0 full-bleed) và màn game thường (`finalNormal` trong metrics).

## 4. Kết quả kiểm tra (Chrome headless DPR 2, local server thật, `KIT_DATA_DIR` tạm, fake camera)

**startGatePass=true, visualPass=true, audioPass=true, realButtonPass=true, gumVideoOnly=true; consoleErrors=[], pageErrors=[]**. Chi tiết trong `metrics.json`.

### A. Trước/sau Start, Lên Sóng Sạch, nhấn giữ 2 giây

| Hạng mục | 360×780 | 412×893 | 360×640 |
|---|---|---|---|
| Trước Start: nút `▶ Bắt đầu trò chơi` | 286×62, `x=37,y=482.4` | 338×62, `x=37,y=529.5` | 286×62, `x=37,y=412.4` |
| Trước Start: Menu ẩn, audio 0 phát, prewarm ctx có | đạt | đạt | đạt |
| Sau Start: gate ẩn, `clean-stage=false`, **`☰ Menu` hiện**, drawer ẩn, unlock không active | đạt | đạt | đạt |
| Sau Start: marker iframe giữ, WS `1→1`, không request mới, state server không đổi, câu hỏi/đáp án/Top 5 giữ nguyên | đạt | đạt | đạt |
| Mở Menu bằng `☰ Menu` → bấm `Lên Sóng Sạch` | đạt | đạt | đạt |
| Trong Lên Sóng Sạch: `clean-stage=true`, Menu ẩn, unlock active, stage `fill-tall`, marker/WS giữ nguyên, không request mới | đạt | đạt | đạt |
| Nhấn giữ 2 giây góc trên trái: mở lại Menu (drawer hiện, clean tắt, unlock tắt) | đạt | đạt | đạt |
| Đóng Menu: về màn thường có `☰ Menu`, marker/WS giữ, server không đổi | đạt | đạt | đạt |
| `Lên Sóng Sạch` trước Start: vẫn im tiếng (0 TTS/SFX), giữ 2s mở menu, đóng menu về màn Start | đạt | — | — |
| Màn trao quà ở màn thường (`finalNormal`) vẫn đủ layout/nút/MC strip/không tràn | đạt | đạt | đạt |

### B. Âm thanh — 14/14 bước đạt

1. `prewarm_before_start_no_audio`
2. `clean_stage_before_start_stays_silent_and_hold2s_reopens_menu`
3. `start_opens_gate_normal_game_with_menu_without_replaying_prestart_tts_or_cues`
4. `post_start_tts_plays_new_only_and_drops_old_seq`
5. `post_start_match_3_start_cue_once`
6. `post_start_match_3_end_cue_once`
7. `muted_no_cues_and_no_replay_after_unmute`
8. `new_match_5_and_spin_state_pre_award`
9. `mode_switch_to_clean_stage_keeps_iframe_spin_fps_without_reload` — chuyển sang Lên Sóng Sạch khi đang quay: marker giữ, wheel animation vẫn chạy, WS `1→1`, không request mới, stage `fill-tall`.
10. `award_event_stops_tts_fly_wheel_sfx_immediately`
11. `final_view_layout_and_tts_blocked`
12. `mute_click_ignored_during_award`
13. `new_session_restores_sound_on`
14. `new_session_keeps_prior_muted_preference`

- `getUserMedia` chỉ gọi `audio:false` (giữ mic cho TikTok LIVE); camera PiP vẫn `video` track `live` sau Chốt/Mở phiên mới.

### C. Nút `Mở phiên mới` thật (API backend local)

- `finalizeReward` HTTP 200, `ok:true`, snapshot `rf-…`, `finalized:true`; bấm `#finalNewSessionBtn` trong iframe → server phiên #2 `finalized:false`, `rewardFinal.id` giữ nguyên, `rewardHistory.length=1`; mobile hiện `📋 Xem lại kết quả` + select lịch sử, mở hộp thoại xem lại phiên #1; mute về `Tắt âm`; vẫn ở màn game thường có `☰ Menu`; camera PiP vẫn chạy.

### D. Kiểm tra tĩnh / unit

- `node --check xuong-soi-kinh/themes/thanh-pho-kcn/theme.js` — đạt; inline script `public/mobile/index.html` parse đạt.
- `node --test` trong `tiktok-live-kit` (TEMP/TMP sạch): **65/65 pass, 0 fail** (test start gate cập nhật: Start mở màn thường có Menu; chỉ `Lên Sóng Sạch` gọi `setCleanMode(true)`).

## 5. Ảnh evidence

| Ca | Tệp |
|---|---|
| Trước khi bấm Bắt đầu (màn Start) 360×780 / 412×893 | `start-gate-360x780.jpg`, `start-gate-412x893.jpg` |
| Sau khi bấm Bắt đầu — màn game thường có nút `☰ Menu` 360×780 / 412×893 | `after-start-normal-360x780.jpg`, `after-start-normal-412x893.jpg` |
| Chủ động bấm Lên Sóng Sạch — ẩn Menu, full-bleed tall (cùng câu/điểm/kết nối) 360×780 / 412×893 | `clean-stage-360x780.jpg`, `clean-stage-412x893.jpg` |
| Nhấn giữ 2 giây góc trên trái trong Lên Sóng Sạch mở lại Menu | `clean-hold-menu-360x780.jpg` |
| Lúc Chốt trao quà — có Top 5, 360×780 / 412×893 | `final-top5-360x780.jpg`, `final-top5-412x893.jpg` |
| Lúc Chốt trao quà — chưa có người trả lời đúng, 360×780 / 412×893 | `final-empty-360x780.jpg`, `final-empty-412x893.jpg` |
| So sánh mẫu T0 mới (trái) và màn trao quà render (phải) | `compare-t0-final-360x780.jpg` |

## 6. Giới hạn / còn phối hợp

- Camera kiểm bằng fake camera Chromium; chưa kiểm camera thật/TikTok LIVE thật/APK trên Galaxy A56 thật trong vòng này (T1C/T1B đo trên A56 thật ở nhánh audio-gate-perf).
- Server `requestSeq`/WS `audio.start`/SDK `Live.audioStart`/`Kit.audio` + probe jank do T1B gộp sau trên nhánh riêng; evidence này kiểm cơ chế theme với stub `Live.audioStart()` trả `boundarySeq=5`.
- Overlay top-level `/overlay` (OBS) mở trực tiếp giữ hành vi cũ (không khóa Start); cổng Start áp dụng khi overlay trong iframe `/mobile/`.
