# BUG-02 — Bằng chứng kiểm tra Nền Cam KCN trên 20:9

- **Base:** `c0f94177fa2006b00d45a80ae08b1849dc89774f` (`main`, đã có PR #11 + #12, nền Cổng KCN).
- **Fix:** `37237c2fb794862c59025e528140eca25333098b` (PR #13).
- **Môi trường:** Chrome headless 159, fake camera 720×1280, DPR 2, local `/mobile/` dùng `fit=contain`.

## Ảnh

- `cong-kcn-len-song-sach-412x916.png`: `/mobile/` chế độ thường sau khi bấm **Lên Sóng Sạch**; iframe `fit=contain`, nền `cong-kcn-nen-san-khau.webp` (1080×1920, opacity 0.92).
- `cambg-before-after-412x916.png`, `cambg-before-after-360x800.png`: Nền Cam trước/sau; vạch đỏ đánh dấu mép trên/dưới stage.
- `switch-pip-cambg-412x916.png`, `switch-pip-cambg-360x800.png`: cùng một trang `/mobile/`, chuyển Khung MC → Nền Cam → Khung MC bằng menu mở lại sau giữ 2 giây.

## Đo mép sân khấu (ΔRGB lớn nhất giữa 2 hàng lân cận tại mép)

| Viewport | Mép | Base `c0f9417` | Fix `37237c2` |
|---|---|---|---|
| 412×916 | trên y=92px | 64 | 2 |
| 412×916 | dưới y=824px | 87 | 1 |
| 360×800 | trên y=80px | 64 | 2 |
| 360×800 | dưới y=720px | 98 | 1 |

## Camera MC / chuyển chế độ

- 412×916: PiP `281,110,114×114` nằm trong slot `281,102,114×130`; video 720×1280; không chồng HUD, `belowWidgets=0`, `belowLeaves=0`.
- 360×800: PiP `245,96,100×100` nằm trong slot `245,89,100×113`; video 720×1280; không chồng HUD, `belowWidgets=0`, `belowLeaves=0`.
- Chuyển Khung MC → Nền Cam → Khung MC: PiP ẩn khi bật Nền Cam, `camBgVideo` 720×1280 hoạt động, quay lại Khung MC thì PiP khôi phục đúng vị trí; không lỗi console.
