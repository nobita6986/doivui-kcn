# Evidence — giờ thử lại + khóa nút Kết nối LIVE

- **Ngày kiểm:** 2026-12-26 16:00:53–16:00:58 +07
- **Base SHA:** `bebaecb7a26663f4a8395ba61892f8206efbf38c` (`origin/main`, sau PR #34)
- **Kết quả:** `node --test` **99/99 pass**; browser harness **12/12 check pass**, không có lỗi trang.

## Thay đổi

- `src/providers/manager.js`: `live.retryAt` (epoch ms) được đưa vào `manager.status` mỗi lần xếp lịch thử lại (429 hoặc backoff), giữ nguyên mốc khi bấm lại trong cùng cooldown, xóa về `0` khi kết nối / dừng.
- `public/mobile/index.html`:
  - Hiển thị giờ hệ thống sẽ thử lại (`HH:MM:SS`, có ngày nếu khác ngày) trong header LIVE, thanh trạng thái, thông báo lỗi 429 và màn chờ bắt đầu.
  - Khóa nút **Kết nối LIVE** trong thời gian chờ, đổi nhãn thành `⏳ Chờ HH:MM:SS`, tự mở khóa đúng mốc `retryAt`.
  - Khi lưu Euler API Key / Proxy mới, mở khóa ngay để người dùng được phép thử lại theo cấu hình mới.
- Test bổ sung trong `test/manager.test.js` và `test/mobile-quiz-menu.test.js`.

## Kiểm chứng

- `cooldown-locked.png`: màn hình app khi `retryAt = 16:01:04`, nút Kết nối LIVE bị khóa và giờ thử lại hiển thị ở header, banner 429 và nút.
- `verify-results.json`: kết quả harness Playwright/Chrome với các check:
  - khóa nút khi cooldown;
  - nhãn nút + lỗi + trạng thái hiển thị đúng giờ `retryAt`;
  - hàng nút không tràn viewport, chữ trạng thái không bị cắt;
  - tự mở khóa sau khi hết giờ chờ (không cần state mới);
  - lưu cấu hình LIVE mới mở khóa ngay;
  - state `connected` mở khóa và ẩn lỗi.
- `manager.test.js`: xác nhận `retryAt` có giá trị, giữ nguyên khi bấm lại cùng cooldown, đổi khi có key mới và reset về `0` khi dừng.
