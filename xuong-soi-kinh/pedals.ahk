#Requires AutoHotkey v2.0
; Script bắt phím bàn đạp USB toàn cục (Global Hotkey) cho Xưởng Soi Kính Online.
; Không cần focus vào cửa sổ trình duyệt hay OBS/TikTok LIVE Studio.
; Tuyệt đối KHÔNG dùng F5 để tránh reload trình duyệt làm gián đoạn hình ảnh.
;
; Gán phần cứng bàn đạp/nút bấm USB sang F13 - F16:
;   F13 (Pedal trái) : Mở ca <-> Kết thúc ca (40p / 10p giải lao)
;   F14 (Pedal giữa) : Đọc TTS cảm ơn người gift gần nhất
;   F15 (Pedal phải) : Tặng 1 công nhân ngẫu nhiên 5 phút năng suất x2
;   F16 (Nút to USB) : Mở / Xác nhận mini-game "Cứu kít hàng"

#SingleInstance Force
Persistent

BaseUrl := "http://127.0.0.1:3939/api/pedal"

SendPedal(endpoint, freq := 660) {
    try {
        req := ComObject("WinHttp.WinHttpRequest.5.1")
        req.Open("POST", BaseUrl . "/" . endpoint, true)
        req.SetTimeouts(1000, 1000, 1500, 1500)
        req.Send("")
        SoundBeep(freq, 80)
    } catch {
        SoundBeep(320, 140)
    }
}

*F13::SendPedal("shift", 587)
*F14::SendPedal("thank-gift", 659)
*F15::SendPedal("boost-random", 784)
*F16::SendPedal("confirm-minigame", 880)
