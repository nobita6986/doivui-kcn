# ← Quay lại nhất quán cho `/app/` và `/control/`

- **Base:** `8c07975289d8d4cd867bb4bf632b85ef0d2d8d3a`.
- **Fix:** `3c24c52d92eee4b8ad462f658c004d32fa852f10` (branch `fix/control-back-navigation`).
- **Không gồm:** fix `setTopic` quay mãi (PR #14 riêng).

## Thay đổi

- Thêm `/sdk/back-nav.js`: chỉ điều hướng same-origin trong các đường dẫn game, bỏ hash/`?tab=` khi so sánh trang, ưu tiên `?back=` / `?from=mobile|app`, lịch sử tab trong trang, fallback referrer/history, mặc định `/app/`. Không dùng `window.open`, không reset cookie/session.
- `/app/`: nút **← Quay lại** ở góc trên trái trên cả 4 tab (`Điều khiển Live`, `Ngân hàng câu hỏi`, `Xem trước 9:16`, `Xưởng Soi Kính`); tab → tab trước đó → subtab control → trang game trước → mặc định tab Điều khiển Live; đóng modal Hướng dẫn trước; ẩn nút Back của iframe con để không trùng.
- `/control/`: nút **← Quay lại** cùng vị trí trên cả 5 tab (`Live`, `Luật`, `Thử nghiệm`, `Thống kê`, `Hướng dẫn`); lịch sử subtab → Live → `/app/`; direct-open tab → mặc định game-control.
- `/quiz-admin/`: nút **← Quay lại** trên header; đóng modal câu hỏi/CSV trước; `?from=mobile` quay về `/mobile/`; direct → `/app/`. Link từ `/mobile/` dùng `/quiz-admin/?from=mobile`; giữ query khi redirect login (`next`).
- Xưởng Soi Kính admin: nút **← Quay lại** cùng logic; direct → `/app/`.
- `/mobile/`: ghi nhận trang để quay lại đúng luồng; link Ngân hàng câu hỏi mang `?from=mobile`.

## Kết quả kiểm tra (Chrome headless 159, viewport 1280×900, server local `127.0.0.1:4065`, `ADMIN_KEY` bật)

- `node --test`: **51/51 pass, 0 fail** (gồm 5 test mới `navigation.test.js`).
- Browser verification: **19/19 assertion pass**, `errors=[]`. Raw: `verify-nav.json`.
- Ảnh minh họa: `contact-app.png` (4 tab `/app/`) và `contact-control.png` (5 tab `/control/`).

| Hạng mục | Kết quả |
|---|---|
| Nút trên `/app/` 4 tab | `← Quay lại`, visible; cùng rect `x=16, y=12, 91×35` ở control/quiz/preview/admin |
| Nút trên `/control/` 5 tab | `← Quay lại`, visible; cùng rect `x=43, y=15, 89×34` ở live/rules/lab/stats/guide |
| Iframe con trong `/app/` | Nút Back nội bộ `hidden`/không hiển thị (control, quiz-admin, workshop admin) |
| `/app/` lịch sử tab | admin → preview → quiz → control |
| `/app/#quiz` direct | → tab control mặc định |
| `/app/?tab=admin` direct | → tab control mặc định |
| Modal Hướng dẫn `/app/` | Back đóng modal trước, không rời trang |
| Subtab `/control/` trong tab Điều khiển Live | rules → live, vẫn ở `/app/` |
| Chuyển tab `/app/` | `frame-control` không reload; marker giữ nguyên; LIVE WS `readyState=1` |
| `/control/` lịch sử tab | guide → stats → lab → rules → live → `/app/` (tab control) |
| `/control/?tab=guide` direct | → live → `/app/` (tab control) |
| `/control/` direct LIVE WS | `ws://127.0.0.1:4065/ws`, `readyState=1` |
| `/quiz-admin/` direct | → `/app/` (tab control) |
| `/quiz-admin/?from=mobile` direct | → `/mobile/`, drawer mở |
| `/mobile/` → Ngân hàng câu hỏi | `/quiz-admin/?from=mobile`; Back đóng modal; Back lần 2 → `/mobile/`; drawer mở, link còn, WS `readyState=1` |
| Xưởng Soi Kính admin direct | → `/app/` (tab control) |
| Cookie đăng nhập | `hrp_admin` HttpOnly còn nguyên; `/api/quiz/bank` trả 200 sau toàn bộ điều hướng |
| LIVE / quiz | Không gọi API reset/ngắt LIVE; `/api/health` `live:"idle"` trước và sau; không có lỗi console |
| Ghi chú direct `/control/` | Khi localStorage còn tab cũ, app khôi phục tab đó như hành vi cũ; kiểm tra direct mặc định được chạy với localStorage sạch |
