# Đố vui KCN cho iPhone

Bản iPhone yêu cầu **iOS 16.0 trở lên**. App mở `https://live.hrpartner.vn/mobile/`
và dùng chung ngân hàng câu hỏi, giao diện, giọng MC và Menu với bản Android.
Khi bật Camera MC, app chỉ xin quyền camera, không xin quyền micro.

## Đóng gói IPA trên macOS

Dùng Xcode 26 trở lên và chạy từ thư mục gốc của repo:

```bash
bash mobile-ios/build-ipa.sh
```

File xuất ra: `mobile-ios/build/DoVuiKCN-iPhone-iOS16-unsigned.ipa`.
Kho lưu trữ Xcode nằm cùng thư mục. Quy trình GitHub Actions cũng xuất IPA chưa ký
để kiểm tra kết quả build; **IPA chưa ký không cài trực tiếp trên iPhone**.

## Cài thử trên iPhone

Mở `mobile-ios/DoVuiKCN.xcodeproj` trên Mac, chọn Apple Team trong **Signing &
Capabilities**, kết nối thiết bị rồi chọn **Run**. Nếu mã `com.hrpartner.doivuikcn`
không thuộc Apple Team của anh, đổi Bundle Identifier trong Xcode trước khi ký.

Muốn xuất IPA đã ký để cài lên các iPhone đã đăng ký, dùng **Product → Archive →
Distribute App** và chọn phương thức phân phối thiết bị phù hợp với Apple Team.
Nếu phát qua TestFlight, dùng luồng phân phối App Store Connect. Xem [hướng dẫn
của Apple](https://developer.apple.com/documentation/xcode/distributing-your-app-to-registered-devices).

App kết nối với TikTok LIVE qua VPS. Các thao tác dò Room ID qua cầu nối riêng
của Android không có trên iOS. Việc phát màn hình vẫn do TikTok quản lý, theo
quyền LIVE của tài khoản.
