# Đố vui KCN cho Windows

Mở `DoVuiKCN-LIVEStudio-Windows-x64-unsigned.exe` trên Windows 10/11 (x64) và đăng nhập như
trên điện thoại. App dùng `https://live.hrpartner.vn/mobile/` nên cần Internet.
Khi bật Camera MC, chọn **Cho phép** trong hộp thoại của WebView2. Phiên đăng nhập
và cài đặt của app lưu trong `%LOCALAPPDATA%\HRPartner\DoVuiKCN\WebView2`.

File EXE có sẵn .NET runtime. Nếu máy báo thiếu WebView2, cài [Microsoft Edge
WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download-section)
rồi mở lại app. File xuất ra là bản chưa ký số. Nếu máy chặn vì Smart App Control,
có thể mở [bản web cho Studio](https://live.hrpartner.vn/mobile/?studio=1) bằng Edge.

## Dùng với TikTok LIVE Studio

1. Sau khi đăng nhập, bấm **Nguồn Full HD** hoặc **F9**. Cửa sổ điều khiển giữ
   kích thước mặc định. App mở thêm **Đố vui KCN — Nguồn LIVE Full HD**, dựng
   khung dọc **1080×1920** và đặt sát mép màn hình để chừa chỗ thao tác.
2. Trong cảnh **Dọc 9:16** của LIVE Studio, chọn **Thêm nguồn → Ghi cửa sổ →
   Đố vui KCN — Nguồn LIVE Full HD**. Căn vừa khung dọc, giữ nguồn mở và dùng
   **Xem trên điện thoại** để kiểm tra trước khi phát.
3. Bấm **Bắt đầu**, chỉnh **Camera MC** và đọc bình luận ở cửa sổ điều khiển.
   Nguồn Full HD hiển thị cùng trận, camera và bình luận. Nguồn vẫn giữ nguyên
   kích thước khi thu/phóng cửa sổ điều khiển.
   Bắt đầu phát bằng LIVE Studio rồi **Kết nối LIVE** đúng `@kênh` trong game.
4. Trong **Bộ trộn âm thanh**, chọn thiết bị đang phát tiếng từ cửa sổ điều
   khiển và thêm micro riêng nếu cần. Cửa sổ nguồn Full HD chỉ cung cấp hình.
   Khi phát xong, dùng mũi tên cạnh **Nguồn Full HD** → **Đóng nguồn Full HD**.

Nếu dùng một cửa sổ, **F11** bật **Vừa màn hình 9:16**, **Shift+F11** bật
Full HD trực tiếp. Trong Full HD trực tiếp, **F8** chuyển phần xem trên/dưới
trên màn hình ngang. **F11** đưa cửa sổ về chế độ thường.

Chất lượng tới người xem phụ thuộc cả nguồn ghi, bộ mã hóa và mạng. Chế độ
**Vừa màn hình** có thể nhỏ hơn 1080×1920; chỉnh 1080p trong Studio sẽ phóng to
nguồn nhỏ đó. Với game hỏi đáp, có thể thử **1080p 30 FPS** nếu 60 FPS rớt khung
hình hoặc hình kém nét trong phần xem trước.

## Build lại

Cần .NET 10 SDK. Từ thư mục gốc của repo:

```powershell
.\desktop-windows\build-exe.ps1
```

File xuất ra: `dist\DoVuiKCN-LIVEStudio-Windows-x64-unsigned.exe`.
