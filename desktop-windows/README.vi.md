# Đố vui KCN cho Windows

Mở `DoVuiKCN-LIVEStudio-Windows-x64-unsigned.exe` trên Windows 10/11 (x64) và đăng nhập như
trên điện thoại. App dùng `https://live.hrpartner.vn/mobile/` nên cần Internet.
Khi bật Camera MC, chọn **Cho phép** trong hộp thoại của WebView2. Phiên đăng nhập
và cài đặt của app lưu trong `%LOCALAPPDATA%\HRPartner\DoVuiKCN\WebView2`.

File EXE có sẵn .NET runtime. Nếu máy báo thiếu WebView2, cài [Microsoft Edge
WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download-section)
rồi mở lại app. File xuất hiện ở đây là bản chưa ký số. Nếu máy chặn vì
Smart App Control, có thể mở [bản web](https://live.hrpartner.vn/mobile/) bằng Edge.

## Dùng với TikTok LIVE Studio

1. Sau khi đăng nhập, bấm **Khung LIVE 9:16** hoặc **F11** để chuyển sang cửa sổ
   dọc bỏ thanh tiêu đề và thanh công cụ. Bấm **F11** lần nữa để trở về cửa sổ thường.
2. Trong cảnh dọc của LIVE Studio, chọn **Thêm nguồn → Ghi cửa sổ** rồi chọn
   **Đố vui KCN — TikTok LIVE Studio**. Có thể bật **Lên Sóng Sạch** trong Menu
   của game trước khi ghi hình.
3. Kiểm tra tiếng game trong **Bộ trộn âm thanh** của LIVE Studio. Chọn loa/thiết
   bị đang phát tiếng Đố vui KCN một lần và thêm micro riêng nếu cần.

Khung sẽ co vừa màn hình. Kích thước video phát do cấu hình trong LIVE Studio.

## Build lại

Cần .NET 10 SDK. Từ thư mục gốc của repo:

```powershell
.\desktop-windows\build-exe.ps1
```

File xuất ra: `dist\DoVuiKCN-LIVEStudio-Windows-x64-unsigned.exe`.
