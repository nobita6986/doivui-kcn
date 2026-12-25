# KCN overlay performance on simulated Android WebView

Scope: `xuong-soi-kinh/themes/thanh-pho-kcn/{index.html,theme.js}` only. No VPS or backend changes.
Branch based on `origin/main` (`8c07975`), separate from T1B navigation worktree (`D:\HRP-app\doivui-kcn-nav`, which does not touch these theme files).

## Simulated Android WebView configuration

Same config for every before/after run:

- Headless Chrome `HeadlessChrome/159.0.0.0` (Windows), separate fresh profile and server process per run.
- Local server `tiktok-live-kit` on `127.0.0.1:3995`, fresh `KIT_DATA_DIR`, theme `thanh-pho-kcn`, `?obs=1&fit=contain&mute=1`.
- CDP viewport `360x800` CSS px, `deviceScaleFactor: 3` (`1080x2400` physical), touch emulation enabled, CPU throttling `10x`.
- CDP layout viewport uses `mobile: false` so `window.innerWidth === 360`; `Live.stage(...,1080,1920)` scales the stage by `0.3333` to `360x640` with `80px` top/bottom letterbox. (With `mobile: true`, headless Chrome expanded `innerWidth` to the unscaled `1080px` stage width and cropped the viewport, which is not the mobile WebView layout.)
- Headless Chrome runs rAF at the host's 144Hz; after values above 60 FPS therefore mean headroom, not a claim of >60 FPS on a 60Hz phone. Compare relative gains and frame times / jank.
- 3 independent runs per phase (`before-run-1..3.json`, `after-run-1..3.json`); table reports medians.
- `question+state-storm`: control WS sends `sim like` every 50ms (~20/s, 12 debounced `state` messages over 3.2s).
- `question+storm`: control WS sends mixed `sim like` / `sim chat` every 50ms (~20/s, includes quiz votes and flying voter bubbles).

## Before / after (3-run medians)

| Phase | Before FPS | After FPS | Before avg / p95 (ms) | After avg / p95 (ms) | Before jank >50ms | After jank >50ms | Before / after layout (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| intermission | 15.5 | 100.4 | 65.82 / 139.14 | 9.99 / 14.00 | 35.6% | 0% | 0.712 / 0 |
| spinning | 10.2 | 65.4 | 101.91 / 142.98 | 15.37 / 20.90 | 90.0% | 0.5% | 1.426 / 0 |
| question steady | 21.2 | 97.3 | 48.00 / 91.57 | 10.31 / 20.75 | 40.3% | 0% | 0.256 / 0.016 |
| question + state storm (likes) | 10.3 | 84.9 | 100.60 / 189.76 | 11.83 / 20.88 | 74.2% | 0.4% | 0.785 / 0.070 |
| question + mixed storm (likes/chat votes) | 6.3 | 37.7 | 167.60 / 319.13 | 26.74 / 62.55 | 84.2% | 10.5% | 1.095 / 0.310 |
| reveal steady | 27.4 | 96.3 | 37.00 / 62.20 | 10.42 / 14.00 | 11.3% | 0% | 0 / 0 |

Script time per 3s sample was roughly unchanged for the static phases (~0.2-0.35s) and dropped for the state storm (0.68s -> 0.33s); the gains come from removing layout/paint work rather than hiding functionality.

## Isolation toggles (base `8c07975`, same simulated config)

Single diagnostic pass (`isolation.json`); the host is CPU-bound at 10x so single-run numbers are noisy, but the direction is clear:

| Phase / toggle | FPS | layout s | Conclusion |
|---|---:|---:|---|
| spinning baseline | 14.4 | 1.03 | per-frame `.wz` SVG `transform` attribute writes invalidate SVG layout |
| spinning, skip wheel label sync (`no-wz-sync`) | 71.1 | 0 | wheel label/attribute sync is the spinning bottleneck |
| spinning, skip spin rAF (`no-spin-raf`) | 76.9 | 0 | confirms spin loop |
| spinning, no canvas (`no-fx`) | 17.2 | 1.28 | canvas is a secondary cost only |
| question steady baseline | 45.2 | 0.13 | |
| question, no bgDrift + no backdrop-filter | 59.2 | 0.11 | background animation + blur adds per-frame compositing |
| question, no timer stroke-dashoffset transition | 66.9 | 0.12 | continuously transitioning filtered SVG ring repaints |
| question + state storm baseline | 20.0 | 0.70 | |
| question + mixed storm, drop WS state (`no-state`) | 20.8 | 0.31 | state UI rewrite is >half of mixed storm cost; remaining cost is event/vote bubbles |
| reveal steady baseline / no bgDrift + backdrop | 85.4 / 89.1 | 0 / 0 | bg/backdrop cost is smaller on reveal |

## Fixes applied

1. **Wheel (`theme.js`, `index.html`)**
   - Labels moved out of the rotating SVG into `.wheel-labels` HTML layer; SVG wedges rotate inside `.wheel-rotor`.
   - Spin uses WAAPI transform animations on the rotor and label layer instead of per-frame SVG attribute rewrites; `syncWheelContent` only applies the final transform once at stop.
   - Labels still stay horizontal during the spin; final angle still lands on `selectedTopic` (verified below).
2. **Background / CSS effects (`index.html`)**
   - Removed continuous full-stage `bgDrift` animation from `.bg-photo`.
   - Removed `backdrop-filter: blur(...)` from `.glass-card`, `.ticker-bar`, `.mc-strip`; increased their solid background opacity slightly to keep the dark glass look.
   - Removed `stroke-dashoffset` transition on the timer ring (kept stroke-colour transition); timer updates are cached and no longer reassign unchanged values.
   - Progress bars (`.opt-fill`, `.goal-fill`) animate `transform: scaleX()` instead of layout `width`.
   - Added `will-change` for ticker/shimmer/live-dot/countdown/x2/pod-crown transforms.
   - Canvas `fxLoop` capped at ~30fps (ambient bokeh/confetti are slow; halves canvas work).
3. **WebSocket state rendering (`theme.js`)**
   - `renderQuiz` diffs text/class/style/innerHTML (`setText`, `setClass`, `setStyle`, `setHtml`), caches option card refs, skips unchanged leaderboard/podium markup and `showPhase` if the view did not change.
   - `spawnFlyVoter` caches stage/option-card rects per phase/question/resize instead of forcing layout with `getBoundingClientRect` on every vote.
   - Clears the layout cache when question, phase, hint visibility, long-answer layout or fonts/resize change.

## Functional verification (`verify.json`, screenshots)

- Wheel intermission has 6 topic labels at the expected slots, all upright (`wheel-intermission.jpg`).
- Spinning lands on the server `selectedTopic` (`bac_giang`, index 1 of 6 in the final run): result pill `⚡ KCN Bắc Giang`, rotor `rotate(2070deg)`; wedge center `(1 + 0.5) * 60 = 90deg`, `90 + 2070 = 2160deg ≡ 0deg mod 360`, i.e. under the top pointer. Labels stay upright mid-spin (`wheel-spinning-mid.jpg`, computed label matrix `matrix(1,0,0,1,...)`).
- Question timer counts down (`20 -> 18` over 1.3s) and timer ring `strokeDashoffset` advances; question/options match `/api/quiz` (`question.jpg`).
- Reveal letter/answer and `.opt-card.correct` match server `correctIndex`/correct option; extras shown (`reveal.jpg`).
- No runtime exceptions (`errors: []`).

## Files

- `before-run-{1,2,3}.json`, `after-run-{1,2,3}.json`: raw perf results.
- `isolation.json`: effect-group toggle diagnostics.
- `verify.json`: functional verification output.
- `wheel-intermission.jpg`, `wheel-spinning-mid.jpg`, `question.jpg`, `reveal.jpg`: 360x800 screenshots from the final verification run.
