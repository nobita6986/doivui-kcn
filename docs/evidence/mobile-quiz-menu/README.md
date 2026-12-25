# Mobile quiz menu: Tạm dừng/Tiếp tục, Chọn lại chủ đề, nút Menu và Quay lại

Scope: `tiktok-live-kit/public/mobile/index.html` (+ static test `tiktok-live-kit/test/mobile-quiz-menu.test.js` and this evidence folder). No backend/theme/VPS changes. Branch `feat/mobile-quiz-menu` based on `main` `8c07975`; separate from navigation PR #16, perf PR #17 and quiz backend PR #14.

## What changed

- **Tạm dừng/Tiếp tục**
  - The pause control shows the full label `▶️ Tiếp tục` while paused (was `▶️ Tiếp`) and highlights the active state.
  - Click posts `{ action: "pause" | "resume" }` to `/api/quiz/action`, applies the returned quiz state immediately (label toggles before the debounced WS `state` arrives), and shows a matching toast. WebSocket state continues to keep the label in sync.
- **Chọn lại chủ đề**
  - Added a `🎯 Chọn lại chủ đề` box in the quiz section: current topic, a topic `<select>` populated from `st.quiz.topics` (HTML-escaped), and a note that during spinning/question the new topic applies from the next question.
  - Selecting a topic posts `{ action: "setTopic", topicId }` to `/api/quiz/action`.
  - Coordinates with PR #14 (`pendingTopic`):
    - In `intermission`/`leaderboard`, selection is applied immediately (`selectedTopic` changes, no pending notice).
    - In `spinning`/`question`/`reveal`/`podium`, the current spin/question stays unchanged; the UI shows `⏳ Chờ áp dụng từ câu kế tiếp: <topic>` from `state.pendingTopic` and selects the pending topic in the dropdown. On the next spinning, the pending topic becomes `selectedTopic` and that notice clears.
    - If an older server has no `pendingTopic` field, the UI still works against `selectedTopic` and does not invent a pending state.
- **Nút `☰ Menu` trên màn game (chế độ điều khiển thường)**
  - Added a fixed top-left `☰ Menu` button (`#btnOpenMenu`, 42px pill, above the stage iframe) visible whenever the drawer is closed in normal mode.
  - Tapping it opens the existing control panel from Vòng quay / Câu hỏi / Đáp án (same page/iframe session, no reload), with the Pause/Resume and topic controls visible without scrolling on both 360×800 and 412×916.
  - The button is hidden while the menu is open, and in Lên Sóng Sạch (clean stage).
- **Nút `← Quay lại`**
  - Added a full-width `← Quay lại` button at the top of the menu sheet (`#btnCloseMenu`) that closes the drawer and returns to the exact game screen/phase currently running (iframe not reloaded).
- **Lên Sóng Sạch**
  - Unchanged 2-second top-left hold (`#unlockHotspot`, `HOLD_MS = 2000`, progress ring) reopens the menu; the `☰ Menu` button stays hidden during clean stage and the hold hint remains.

## Verification (combined tree)

Verified against integration commit `e885866` (which already contains main `8c07975`, #14, #17, #15, #16 and the earlier #18 menu) with this PR's new menu/back changes 3-way applied cleanly, preserving #16's `id="btnQuizAdmin" href="/quiz-admin/?from=mobile"`. Headless Chrome 159, local server on `127.0.0.1`, fresh `KIT_DATA_DIR`, theme `thanh-pho-kcn`, viewports `360x800` and `412x916` CSS px at DPR 2.

- `node --test` on the combined tree: **58/58 pass** (`mobile-quiz-menu.test.js` adds 2 tests: game-screen Menu/Back controls, and 2s clean-stage hold).
- Runtime exceptions: `errors: []`.
- Button taps were real hit-tested CDP mouse clicks (`document.elementFromPoint` at the button center returned `btnOpenMenu` / `btnCloseMenu`, above the iframe).
- Iframe marker preserved across menu open/back and phase transitions (`360-session`, `412-session`), proving `← Quay lại` returns to the same running game screen without reloading.

| Check | Result |
|---|---|
| Initial menu open → `← Quay lại` | drawer closes (`menuOpen=false`), `☰ Menu` shown (`display:flex`), hit-test on button center returns `btnOpenMenu`, game stays intermission |
| Spinning: `☰ Menu` → open menu | drawer opens, `☰ Menu` hidden, `← Quay lại` visible; quiz section fully visible at 360 (`y=398..729`), 412 (`y=398..729`); sheet has no horizontal overflow (`scrollWidth == clientWidth`) |
| Pause via menu (360 + 412) | server `paused=true`, label `▶️ Tiếp tục`, active highlight on, toast `⏸ Đã tạm dừng` |
| Resume via menu (360 + 412) | server `paused=false`, label `⏸ Tạm dừng`, active highlight off, toast `▶️ Đã tiếp tục` |
| Pick topic while spinning | server keeps current spin topic and sets `pendingTopic`; UI shows `⏳ Chờ áp dụng từ câu kế tiếp: …` |
| `← Quay lại` from spinning / question / reveal | drawer closes, phase unchanged on server and DOM (`spinning`/`question`/`reveal`), same iframe marker; `☰ Menu` visible again |
| Pending topic during question/reveal | #14 pending notice remains visible from server `pendingTopic` |
| Pending topic application | after reveal → next spinning, `selectedTopic` becomes the pending topic, `pendingTopic=null`, notice hidden |
| Lên Sóng Sạch | `☰ Menu` hidden (`display:none`), `#unlockHotspot.active`; during 1.1s hold menu still closed; after 2s hold menu reopens, hotspot inactive, same game session |
| Menu layout 360×800 | sheet `x=12..348`, `scrollWidth=clientWidth=334`; `← Quay lại` `y=82..122`; pause `y=452..491`; topic box `y=500..619` |
| Menu layout 412×916 | sheet `x=12..400`, `scrollWidth=clientWidth=386`; `← Quay lại` `y=82..122`; pause `y=452..491`; topic box `y=500..619` |

Raw output: `verify.json`.

## Screenshots

- `game-360x800-spinning.jpg`: `☰ Menu` on Vòng quay (360×800).
- `game-360x800-question.jpg`: `☰ Menu` on Câu hỏi (360×800).
- `game-360x800-reveal.jpg`: `☰ Menu` on Đáp án (360×800).
- `menu-360x800.png`: menu opened from Vòng quay with `← Quay lại`, `Tạm dừng`, `Chọn lại chủ đề`.
- `menu-360x800-paused.png`: paused state (`▶️ Tiếp tục`, active highlight, toast).
- `menu-360x800-pending.png`: pending topic notice from #14 while spinning.
- `clean-360x800-hold.jpg`: Lên Sóng Sạch, 2-second top-left hold ring in progress.
- `menu-360x800-clean-reopened.png`: menu reopened after the 2-second hold.
- `game-412x916-spinning.jpg`: `☰ Menu` on Vòng quay (412×916).
- `game-412x916-question.jpg`: `☰ Menu` on Câu hỏi (412×916).
- `game-412x916-reveal.jpg`: `☰ Menu` on Đáp án (412×916).
- `menu-412x916.png`: menu opened from Vòng quay with `← Quay lại`.
- `menu-412x916-paused.png`: paused state at 412×916.
- `menu-412x916-pending.png`: pending topic notice at 412×916.

## Compatibility notes

- Test file only asserts static markup/actions and parses the inline mobile script; it does not depend on #14, #15 or #16.
- With #16, the quiz-bank link stays `/quiz-admin/?from=mobile` and `back-nav.js` is loaded before the inline script; this PR does not touch those lines. With #15, only the stage-fit message/Load handler and `stageViewportRect` are touched; this PR touches the quiz section/CSS/WS state helpers and adds the fixed menu button. With #17, only theme files are touched; this PR does not touch themes. Merge/cherry-pick order should still be checked in the combined integration branch.
