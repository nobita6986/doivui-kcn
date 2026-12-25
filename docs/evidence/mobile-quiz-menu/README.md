# Mobile quiz menu: Tạm dừng/Tiếp tục + Chọn lại chủ đề

Scope: `tiktok-live-kit/public/mobile/index.html` (+ static test `tiktok-live-kit/test/mobile-quiz-menu.test.js` and this evidence folder). No backend/theme/VPS changes. Branch `feat/mobile-quiz-menu` based on `main` `8c07975`; separate from navigation PR #16, perf PR #17 and quiz backend PR #14.

## What changed

- **Tạm dừng/Tiếp tục**
  - The existing pause control now uses the full label `▶️ Tiếp tục` while paused (was `▶️ Tiếp`) and highlights the active state.
  - Click posts `{ action: "pause" | "resume" }` to `/api/quiz/action`, applies the returned quiz state immediately (so the label toggles before the debounced WS `state` arrives), and shows a matching toast. WebSocket state continues to keep the label in sync.
- **Chọn lại chủ đề**
  - Added a `🎯 Chọn lại chủ đề` box in the quiz section: current topic, a topic `<select>` populated from `st.quiz.topics` (HTML-escaped), and a note that during spinning/question the new topic applies from the next question.
  - Selecting a topic posts `{ action: "setTopic", topicId }` to `/api/quiz/action`.
  - Coordinates with PR #14 (`pendingTopic`):
    - In `intermission`/`leaderboard`, selection is applied immediately (`selectedTopic` changes, no pending notice).
    - In `spinning`/`question`/`reveal`/`podium`, the current spin/question stays unchanged; the UI shows `⏳ Chờ áp dụng từ câu kế tiếp: <topic>` from `state.pendingTopic` and selects the pending topic in the dropdown. On the next spinning, the pending topic becomes `selectedTopic` and that notice clears.
    - If an older server has no `pendingTopic` field, the UI still works against `selectedTopic` and does not invent a pending state.

## Verification (combined tree)

Verified against the combined integration tree `0d6e27e` (contains #14 `pendingTopic`, #15 tall clean stage, #16 navigation and #17 wheel optimization) with this PR's `mobile/index.html` copied in. That matches how the mobile menu runs once coordinated PRs land.

- Headless Chrome 159, local server on `127.0.0.1`, fresh `KIT_DATA_DIR`, theme `thanh-pho-kcn`.
- Viewports `360x800` and `412x916` CSS px at DPR 2 (screenshots: 720x1600 and 824x1832 px).
- `errors: []` (no runtime exceptions).

| Check | Result |
|---|---|
| Pause via menu | server `paused=true`; button text `▶️ Tiếp tục`; active style on; toast `⏸ Đã tạm dừng` |
| Resume via menu | server `paused=false`; button text `⏸ Tạm dừng`; active style off; toast `▶️ Đã tiếp tục` |
| Pick topic in intermission (`bac_ninh`) | `selectedTopic=bac_ninh`; no pending warning; toast `✅ Đã chọn chủ đề`; dropdown shows `bac_ninh` |
| Pick topic while spinning (`bac_giang`) | current spin/question stays `bac_ninh`; `pendingTopic=bac_giang`; UI shows `⏳ Chờ áp dụng từ câu kế tiếp: ⚡ KCN Bắc Giang`; after current question + reveal, next spinning has `selectedTopic=bac_giang`, `pendingTopic=null`, notice hidden |
| Pick topic while question (`bac_ninh`) | current question stays `bac_giang`; `pendingTopic=bac_ninh`; reveal keeps `bac_giang` + pending; next spinning picks `bac_ninh`, pending clears |
| Menu layout 360x800 | topic box `x=42..318`, `y=449..568` inside sheet `y=14..786`; sheet `scrollWidth=clientWidth=334` (no horizontal overflow); sheet scrolls vertically for lower sections |
| Menu layout 412x916 | topic box `x=42..370`, `y=449..568` inside sheet `y=14..902`; sheet `scrollWidth=clientWidth=386` (no horizontal overflow) |

Raw output: `verify.json`.

## Screenshots

- `menu-360x800.png`: menu at 360x800, quiz controls with `Tạm dừng` and `Chọn lại chủ đề`.
- `menu-412x916.png`: menu at 412x916.
- `menu-360x800-paused.png`: paused state (`▶️ Tiếp tục`, active highlight).
- `menu-360x800-pending.png`: pending topic notice while a question is active.

## Compatibility notes

- Test file only asserts static markup/actions and parses the inline mobile script; it does not depend on #14, #15 or #16.
- With #16, the quiz-bank link becomes `/quiz-admin/?from=mobile` and `back-nav.js` is loaded before the inline script; this PR does not touch those lines. With #15, only the stage-fit message/Load handler and `stageViewportRect` are touched; this PR touches the quiz section/CSS/WS state helpers only. With #17, only theme files are touched; this PR does not touch themes. Merge order should still be checked in the combined integration branch.
