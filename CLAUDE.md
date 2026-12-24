# Pickleball 3D (bản thử)
Đấu đơn với máy trên nửa sân dọc (skinny singles), góc nhìn thứ nhất, sân trường VNUK. Vite + TypeScript + three. Tách riêng khỏi game bóng bàn ở `D:\game bóng bàn 3d`.

Chạy: `npm install`, `npm run dev`. Kiểm tra: `npm test`, `npm run build`. Chơi ngay: bấm đúp `choi-pickleball.html`. Thêm `?debug` để chỉnh số.

## Quy tắc
- YAGNI, KISS, DRY. Giao diện tiếng Việt.
- `physics.ts`, `players.ts`, `rules.ts` không import three. Luồng một chiều: input + máy -> vật lý -> luật -> vẽ. Trạng thái chỉ đổi trong `rules.ts`.
- Ngẫu nhiên trong mô phỏng chỉ dùng `random(w)` có seed.
- Chưa làm: đánh đôi, độ xoáy, nhiều đối thủ, nâng cấp, nhiều sân. Chờ người dùng chơi thử thấy vui rồi mới bàn.

## Cách chơi được mã hóa
- Người tự chạy tới bóng (`runTo`), người chơi điều khiển vợt so với thân. Vung nhẹ là dink, vung mạnh là đánh sâu, bóng cao trên 1,3 m là đập (`swingShot`). Chỉ giơ vợt đỡ thì bóng bổng hoặc văng.
- Vô-lê chỉ từ cú thứ ba (`mayVolley`). Chân trong kitchen khi vô-lê, hoặc bị đà kéo vào sau đó, là lỗi (`watchKitchen`).
- Mỗi pha một điểm, ai thắng pha thì giao, chạm 7 hơn 2.
- `stroke.ts` chỉ để vẽ. Tư thế theo ảnh người dùng gửi: vợt dựng khi chờ, chúc xuống khi dink, duỗi tay khi đập. Trong ảnh "thuận tay / trái tay", hình trái tay thực ra vẫn là thuận tay, nên trái tay làm theo kỹ thuật chuẩn.

## Tọa độ
x sang phải, y lên, z về phía người chơi, mét. Lưới ở z = 0. Người chơi z > 0.
