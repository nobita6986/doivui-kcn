# setTopic khi vòng quay đang chạy (`spinning`) — bằng chứng và bản sửa

- **Base kiểm tra:** `8c07975289d8d4cd867bb4bf632b85ef0d2d8d3a` (`main`)
- **Nhánh sửa:** `fix/quiz-settopic-spinning`
- **Endpoint:** `POST /api/quiz/action` → `quiz.handleAction({ action: 'setTopic', topicId })`
- **Hàm:** `createQuiz` trong `tiktok-live-kit/src/core/quiz.js` (case `'setTopic'`, `enterSpinning()`, `getState()`)

## Hành vi mong đợi

- Khi `phase === 'spinning'`, câu hỏi của lượt hiện tại đã được `enterSpinning()` → `pickNextQuestion()` chọn xong.
- Gọi `setTopic` lúc này phải **giữ nguyên lượt hiện tại** (`selectedTopic` và `question.topic` khớp nhau, vòng quay dừng đúng chủ đề câu hỏi), và chỉ áp dụng chủ đề mới từ câu kế tiếp (lần `enterSpinning()` kế tiếp).
- `getState()` nên cho biết chủ đề đang chờ áp dụng (`pendingTopic`) để UI diễn đạt đúng "áp dụng từ câu kế tiếp".

## Hành vi thực tế trên `8c07975` (lỗi)

`quiz.js` case `setTopic`:

```js
forcedTopicId = target.id;
if (phase === 'intermission' || phase === 'spinning' || phase === 'leaderboard') {
  selectedTopic = target;
}
```

Vì `'spinning'` nằm trong điều kiện, `selectedTopic` đổi ngay trong khi `currentQuestion` vẫn là câu cũ. Overlay dùng `selectedTopic` cho cả vòng quay (`startWheelSpin` trong `thanh-pho-kcn/theme.js`) lẫn nhãn chủ đề câu hỏi, nên vòng quay dừng ở chủ đề mới trong khi câu hỏi là chủ đề cũ.

Bằng chứng API (`before-api-8c07975.json`), sau `setTopic` lúc `spinning`:

```json
{
  "name": "spinning.setTopic(hai_phong)",
  "state": {
    "phase": "spinning",
    "selectedTopic": { "id": "hai_phong", "name": "KCN Hải Phòng" },
    "question": { "id": "bn_02", "topic": "bac_ninh" },
    "topicMatch": false
  }
}
```

Sai lệch kéo dài sang `question` và `reveal`:

```json
{ "step": "question.afterSpinningEnds", "state": { "selectedTopic": { "id": "hai_phong" }, "question": { "id": "bn_02", "topic": "bac_ninh" }, "topicMatch": false } }
{ "step": "reveal.afterQuestionEnds",  "state": { "selectedTopic": { "id": "hai_phong" }, "question": { "id": "bn_02", "topic": "bac_ninh" }, "topicMatch": false } }
```

Đến lượt kế tiếp mới khớp: `nextQuestion` có `selectedTopic = hai_phong`, `question = hp_02 (hai_phong)`, `topicMatch: true`.

- `before-engine.json`: kiểm tra trực tiếp `createQuiz` — Case A (intermission → setTopic) đúng; **Case B (spinning → setTopic) sai** như trên; Case C (question → setTopic) đã đúng (giữ lượt hiện tại, áp dụng ở lượt sau).
- `before-api-8c07975.json`: kiểm tra qua HTTP `/api/quiz/action` trên server local — tái hiện đúng lỗi.
- Ghi chú: `setTopic` trong `question`/`reveal` vốn đã giữ nguyên `selectedTopic`; chỉ riêng `spinning` bị cập nhật sớm.

## Bản sửa đề xuất

1. Bỏ `'spinning'` khỏi điều kiện cập nhật `selectedTopic` ngay trong `setTopic`:
   - `intermission` / `leaderboard`: đặt `selectedTopic` ngay (chưa có câu hỏi của lượt).
   - `spinning` / `question` / `reveal`: giữ nguyên `selectedTopic` + `currentQuestion`, lưu `forcedTopicId` để `pickNextQuestion()` dùng ở lần `enterSpinning()` kế tiếp.
2. Thêm `pendingTopic` vào `getState()` (và tự động có trong `/api/quiz`, response `/api/quiz/action`, WS `state`) để UI biết đang chờ chủ đề nào.
3. Thêm test hồi quy trong `tiktok-live-kit/test/quiz.test.js` cho `spinning → setTopic` và `question → setTopic`.

Sau khi sửa (`after-fix-api.json`), cùng kịch bản:

```json
{
  "name": "spinning.setTopic(hai_phong)",
  "state": {
    "phase": "spinning",
    "selectedTopic": { "id": "bac_ninh", "name": "KCN Bắc Ninh" },
    "pendingTopic": { "id": "hai_phong", "name": "KCN Hải Phòng" },
    "question": { "id": "bn_02", "topic": "bac_ninh" },
    "topicMatch": true
  }
}
```

`question` và `reveal` vẫn giữ Bắc Ninh + `pendingTopic = hai_phong`; `nextSpinning`/`nextQuestion` chuyển sang Hải Phòng (`selectedTopic = hai_phong`, `question = hp_01`, `topicMatch: true`, `pendingTopic: null`).

## Kiểm tra

- `node --test` trong `tiktok-live-kit`: 48/48 pass (gồm 2 test mới).
