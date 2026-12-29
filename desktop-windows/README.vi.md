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

1. Sau khi đăng nhập, chọn **Full HD dọc (Shift+F11)** để tạo nguồn gốc
   **1080×1920**, hoặc **Vừa màn hình 9:16 (F11)** để nhìn trọn game trên máy.
   Hai chế độ đều bỏ thanh công cụ và giữ kích thước nguồn. Trên màn ngang,
   **F8** chuyển phần trên/dưới của khung Full HD mà không đổi kích thước ghi.
   **F11** thoát chế độ ghi về cửa sổ thường.
2. Trong cảnh **Dọc 9:16** của LIVE Studio, chọn **Thêm nguồn → Ghi cửa sổ** và
   chọn **Đố vui KCN — TikTok LIVE Studio**. Căn vừa khung dọc một lần. Giữ cửa
   sổ mở, và dùng **Xem trên điện thoại** để kiểm tra trước khi phát.
3. Bật **Lên Sóng Sạch** nếu cần. Bình luận hiện bên dưới game, kể cả khi lên
   sóng sạch. Mục **Menu → Bình luận** cho biết trạng thái và số tin nhận được.
   Bắt đầu phát bằng LIVE Studio rồi **Kết nối LIVE** đúng `@kênh` trong game.
4. Kiểm tra tiếng game trong **Bộ trộn âm thanh** của LIVE Studio; chọn thiết bị
   đang phát tiếng game và thêm micro riêng nếu cần.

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
