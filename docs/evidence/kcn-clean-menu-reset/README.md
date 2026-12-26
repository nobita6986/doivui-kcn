# KCN — Giữ ☰ Menu sau Bắt đầu, nút gọn ở Lên Sóng Sạch và ↻ Chơi lại từ đầu

## Phạm vi / SHA

- Base: `main` `38278b91fba45bc75fbba0425394a77bb605c5e7`.
- Nhánh: `feat/kcn-clean-menu-reset`.
- Commit mã kiểm (cây sạch, harness chạy đúng commit này): `74a358b8fb2b8da7f9d51a504b54743370447d56`.
- Tệp mã sửa: `tiktok-live-kit/public/mobile/index.html`, `tiktok-live-kit/test/mobile-quiz-menu.test.js`. Chỉ thêm `docs/evidence/kcn-clean-menu-reset/` ở commit evidence sau đó; không sửa backend/theme/VPS.
- Phối hợp T1B: chốt dùng **`POST /api/quiz/action` body `{ "action": "newMatch" }`** (response `{ok:true, action:"newMatch", state}`; `matchNumber` tăng 1; `phase="intermission"`, `paused=false`, `blockNumber=1`, `questionInBlock=0`, `question=null`, xóa điểm/leaderboard trận cũ; giữ ngân hàng câu hỏi, bảng trao quà và LIVE). T1B đã merge phần `quiz-admin/index.html` + test vào commit `c456f4f` / PR #26, **không sửa `mobile/index.html`**. T1A giữ toàn bộ thay đổi mobile, gồm busy guard single-flight trong handler `[data-qact]` để một lần xác nhận chỉ gửi đúng 1 POST.

## Thay đổi

1. **Nút `☰ Menu` sau khi bấm Bắt đầu trò chơi**
   - Cổng Bắt đầu còn mở: Menu vẫn ẩn (`#startGate:not(.hidden) ~ #btnOpenMenu`).
   - Sau khi bấm **▶ Bắt đầu trò chơi**: cổng ẩn, bảng điều khiển đóng, `☰ Menu` đầy đủ hiện ở góc trên trái (`x=12, y=12, 85.67×42` CSS px) ở cả 360×780 và 412×916.
   - Mở/đóng Menu chỉ ẩn/hiện drawer, **không** đổi `src` iframe, không reload, không tạo lại WebSocket/LIVE.
2. **Nút Menu gọn ở Lên Sóng Sạch**
   - Giữ chế độ `clean-stage` / `fill-tall` đã duyệt; bỏ hẳn hotspot nhấn giữ 2 giây và `#holdHint`.
   - Nút gọn chỉ còn icon `☰` (DOM/`aria-label` gốc vẫn là `☰ Menu`, ẩn chữ bằng `font-size:0` + `::before`), đặt sát mép trái trong dải trống ngay dưới ticker/bên trái đồng hồ.
   - Nút `#btnCleanStage` đổi thành toggle: `🎬 Lên Sóng Sạch` ↔ `🎬 Thoát Lên Sóng Sạch` để vẫn thoát được chế độ gọn.
   - Mở Menu trong Lên Sóng Sạch: drawer mở trên nền `fill-tall`; đóng Menu: quay lại đúng chế độ gọn, cùng câu, cùng iframe/LIVE.
3. **`↻ Chơi lại từ đầu` thay cho `Trận mới`**
   - Nút full-width `#btnRestartMatch` (`data-qact="newMatch"`, chữ `↻ Chơi lại từ đầu`, 276×42, không tràn ngang ở 360×780 và 412×916), tách thành hàng riêng dưới `💡 Gợi ý` / `⚡ X2`.
   - Confirm đúng nguyên văn: `Chơi lại từ đầu?` + `Thao tác này sẽ xóa điểm trận hiện tại và bắt đầu lại từ Chặng 1 · Câu 1.`
   - Hủy confirm: **0 POST**, Menu vẫn mở, nút vẫn bấm lại được.
   - Đồng ý: nút disable + `aria-busy="true"` khi request đang chạy, double-tap bị bỏ qua; chỉ **1 POST** `newMatch`.
   - Thành công: đóng drawer (kể cả đóng comments reader nếu đang mở), quay về game, hiện toast `↻ Đã bắt đầu lại từ Chặng 1 · Câu 1`; vẫn thấy nút Menu (đầy đủ ở màn thường, gọn ở Lên Sóng Sạch).
   - Toast màn thường (Menu đóng, không ở cổng Bắt đầu): đặt trong dải trên cùng bên phải nút Menu (`left:104px; right:8px; top:14px`) để toast không che nút `☰ Menu`; toast trong `.sheet` (BUG-03) và toast Lên Sóng Sạch giữ nguyên vị trí cũ.
   - State sau reset: `matchNumber` tăng 1, `blockNumber=1`, `questionInBlock=0`, `phase=intermission`, `paused=false`, `question=null`, `leaderboard=[]`, `responderCount=0`.

## Kiểm chứng thực tế

- Server local thật chạy từ worktree nhánh, `KIT_DATA_DIR` tạm, bật `ADMIN_KEY` và **đăng nhập thật qua `/login?next=/mobile/`** (cookie same-origin). Fake camera bật PiP qua cờ Chrome.
- Playwright Chrome headless, viewport **360×780 CSS @ DPR 3 → 1080×2340** và **412×916 CSS @ DPR 3 → 1236×2748**.
- **21/21 check PASS**, `pageErrors=[]`, `httpErrors=[]`; `consoleErrors` chỉ có 404 `/favicon.ico` của trang `/login` (không phải lỗi tính năng). JSON đầy đủ: `verify-results.json`.
- `node --test` trong `tiktok-live-kit`: **80/80 pass, 0 fail** (thêm test cho nút gọn Lên Sóng Sạch, confirm/reset `newMatch` single-flight/đóng Menu, và vị trí toast màn thường).

### Hình học nút Menu gọn (Lên Sóng Sạch, `fit=fill-tall`)

| Viewport | View | Rect nút gọn (CSS px) | Ticker | Đồng hồ | PiP Camera MC | Overlap |
|---|---|---|---|---|---|---|
| 360×780 | Vòng quay / intermission | `x=0 y=126.56 w=24.78 h=34` | `y=108.77..122.57` (cách 3.99) | ẩn | `x=248..352 y=10..120.66` | **0/14 cặp** (logo, topbar, ticker, timer, q-card, options, q-foot, MC strip, PiP, LIVE, comments, final…) |
| 360×780 | Câu hỏi | `x=0 y=126.56 w=24.78 h=34` | ẩn | `x=26.79..88.48 y=112.12..173.81` (cách ngang 2.01) | `x=248..352 y=10..120.66` | **0/14 cặp** |
| 412×916 | Vòng quay / intermission | `x=0 y=144.27 w=28.66 h=34` | `y=124.48..140.28` (cách 3.99) | ẩn | `x=284..403.02 y=11..137.64` | **0/14 cặp** |
| 412×916 | Câu hỏi | `x=0 y=144.27 w=28.66 h=34` | ẩn | `x=30.66..101.26 y=128.2..198.8` (cách ngang 2.0) | `x=284..403.02 y=11..137.64` | **0/14 cặp** |

- Hit-test tại tâm nút trả về `#btnOpenMenu`; `font-size:0px`, `::before content "☰"` cỡ `15px`; nút vẫn có `textContent="☰ Menu"`.
- Logo `15.83..65.34 × 20.29..69.81` (360) / `18.11..74.78 × 23.22..79.89` (412), không bị che.

### Mở/đóng Menu giữ nguyên game, iframe và LIVE

- Marker gắn trong iframe (`window.__menuMarker = "menu-clean-a56"` / `"menu-clean-412"`) giữ nguyên qua mọi lần mở/đóng Menu, đổi Lên Sóng Sạch, và sau reset ở cả màn thường và Lên Sóng Sạch; số WebSocket tạo mới đứng yên (`frameWs=1`, `pageWs=1`), `Live.connected=true` ở tất cả các mốc kiểm.
- Mở/đóng Menu trên màn thường khi đang ở câu hỏi: cùng `questionText`, cùng `activeViewId`, iframe/LIVE không đổi; trên Lên Sóng Sạch: giữ `clean-stage=true`, `fit=fill-tall`, cùng câu, nút gọn trở lại sau khi đóng Menu.
- Toggle `🎬 Thoát Lên Sóng Sạch`: về màn thường (`clean-stage=false`, `fit=null`, `☰ Menu` đầy đủ trở lại), marker/LIVE giữ nguyên.

### Reset qua UI (`↻ Chơi lại từ đầu`)

| Ca | Trước reset | Confirm / POST | Sau reset | Menu sau thành công |
|---|---|---|---|---|
| Hủy confirm (Lên Sóng Sạch) | Trận #1, câu hỏi paused | Có dialog, **0 POST** | Không đổi state | Drawer vẫn mở, nút bật lại |
| Lên Sóng Sạch (câu hỏi paused `hp_02`) | `matchNumber=1`, `question` paused, `blockNumber=1`, `questionInBlock=1` | 1 dialog, **1 POST**, lúc gửi nút `disabled=true`, `aria-busy=true`; double-tap bị chặn | `matchNumber=2`, `phase=intermission`, `paused=false`, `blockNumber=1`, `questionInBlock=0`, `question=null`, `leaderboard=[]`, `responderCount=0` | Drawer đóng, vẫn `clean-stage=true`, vẫn thấy nút gọn, toast `↻ Đã bắt đầu lại từ Chặng 1 · Câu 1`, marker/WS/LIVE nguyên |
| Màn thường (câu hỏi paused `lc_02`) | `matchNumber=2`, `question` paused | 1 dialog, **1 POST** | `matchNumber=3`, `phase=intermission`, `paused=false`, `blockNumber=1`, `questionInBlock=0`, `question=null`, `leaderboard=[]` | Drawer đóng, `clean-stage=false`, `☰ Menu` đầy đủ, toast **không che** nút Menu (`x=104..352 y=14..44.25`, `scrollWidth=clientWidth`), marker/WS/LIVE nguyên |

- Toast màn thường lúc bật camera cũng không che Menu: 360×780 toast `x=104..352 y=14..60.5` (2 dòng, vẫn trong dải trên trước mép iframe `y=70`), 412×916 `x=104..404 y=14..44.25`; nút Menu `x=12..97.67 y=12..54`.
- Toast Lên Sóng Sạch giữ vị trí cố định phía trên theo bản sửa BUG-03 đã duyệt; nút gọn ở `y≥126` nên không bị toast che.

### 21 check PASS

1. `startGateVisibleMenuHiddenBeforeStart`
2. `startShowsNormalMenuButton`
3. `menuHasRestartButtonLabelAndNoOverflow`
4. `openCloseNormalMenuPreservesGameAndConnections`
5. `openCloseNormalMenuKeepsSameQuestion`
6. `cleanCompactMenuNoOverlapWheelTickerLogoOrCam`
7. `cleanStageShowsCompactMenuTopLeft`
8. `cleanCompactMenuNoOverlapWithQuestionTimerLogoCam`
9. `cleanMenuOpenPreservesGameIframeLive`
10. `cleanMenuCloseRestoresCompactMenuAndGame`
11. `restartCancelSendsNoPostAndKeepsMenuOpen`
12. `restartConfirmTextIsClear`
13. `restartOneConfirmOnePostOneMatchAndBusyGuard`
14. `restartSuccessClosesMenuKeepsCompactMenuAndConnections`
15. `cleanToggleExitsBackToNormalWithFullMenu`
16. `openCloseNormalMenuKeepsRunningQuestionAndLive`
17. `normalRestartFromPausedQuestionResetsAndKeepsFullMenu`
18. `startShowsNormalMenuButton412x916`
19. `cleanCompactMenuFits412x916WithoutOverlap`
20. `restartButtonFits412x916Menu`
21. `cleanCompactMenuFits412x916QuestionWithoutOverlap`

## Ảnh đối chứng

Ảnh gốc giữ tỷ lệ DPR 3 (360×780 → 1080×2340; 412×916 → 1236×2748), nén JPEG chất lượng 88.

| Tệp | Nội dung |
|---|---|
| `after-start-normal-360x780.jpg` | Sau khi bấm Bắt đầu trò chơi ở 360×780: `☰ Menu` hiện góc trên trái, toast Khung MC nằm bên phải không che nút. |
| `after-start-normal-412x916.jpg` | Sau khi bấm Bắt đầu trò chơi ở 412×916: `☰ Menu` + toast Khung MC. |
| `menu-restart-360x780.jpg` | Menu 360×780 cuộn tới nút `↻ Chơi lại từ đầu` (full-width, không tràn). |
| `menu-restart-412x916.jpg` | Menu 412×916 cuộn tới nút `↻ Chơi lại từ đầu`. |
| `menu-open-clean-360x780.jpg` | Menu mở từ Lên Sóng Sạch trên nền `fill-tall`, có `← Quay lại`. |
| `clean-wheel-compact-menu-360x780.jpg` | Lên Sóng Sạch – Vòng quay 360×780: nút gọn `☰` dưới ticker, không đè logo/ticker/PiP. |
| `clean-question-compact-menu-360x780.jpg` | Lên Sóng Sạch – Câu hỏi 360×780: nút gọn bên trái đồng hồ, không đè timer/câu hỏi/đáp án/PiP. |
| `clean-wheel-compact-menu-412x916.jpg` | Lên Sóng Sạch – Vòng quay 412×916: nút gọn, không overlap. |
| `clean-question-compact-menu-412x916.jpg` | Lên Sóng Sạch – Câu hỏi 412×916: nút gọn bên trái đồng hồ, không overlap. |
| `after-restart-clean-360x780.jpg` | Sau khi `↻ Chơi lại từ đầu` thành công trong Lên Sóng Sạch: drawer đóng, về Trận #2 Chặng 1/3 · intermission, nút gọn vẫn hiện, toast xác nhận, iframe/LIVE giữ nguyên. |
| `after-restart-normal-360x780.jpg` | Sau khi `↻ Chơi lại từ đầu` thành công ở màn thường: drawer đóng, về Trận #3 Chặng 1/3, `☰ Menu` đầy đủ vẫn thấy rõ (toast đặt bên phải), iframe/LIVE giữ nguyên. |

## Giới hạn kiểm

- Kiểm trên Chrome headless với fake camera + server local, chưa phải điện thoại thật hay TikTok LIVE thật. Không thay đổi backend/theme trong PR này.
