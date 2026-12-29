# Đố vui KCN cho Windows

Mở `DoVuiKCN-Windows-x64.exe` trên Windows 10/11 64-bit (x64) và đăng nhập như
trên điện thoại. App dùng `https://live.hrpartner.vn/mobile/` nên cần Internet.
Khi bật Camera MC, chọn **Cho phép** trong hộp thoại của WebView2. Phiên đăng nhập
và cài đặt của app lưu trong `%LOCALAPPDATA%\HRPartner\DoVuiKCN\WebView2`.

File EXE có sẵn .NET runtime. Nếu máy báo thiếu WebView2, cài [Microsoft Edge
WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download-section)
rồi mở lại app. Để phát từ máy tính, có thể chọn cửa sổ **Đố vui KCN** làm nguồn
ghi hình trong TikTok LIVE Studio khi tài khoản có quyền phát LIVE.

## Build lại

Cần .NET 10 SDK. Từ thư mục gốc của repo:

```powershell
.\desktop-windows\build-exe.ps1
```

File xuất ra: `dist\DoVuiKCN-Windows-x64.exe`.
