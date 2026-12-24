# Pickleball 3D
Game web đánh đơn, 1 người đấu với máy, chơi trên máy tính. Yêu cầu đầy đủ: `PROMPT-pickleball.md`.

Chạy: `npm install`, `npm run dev`. Kiểm tra: `npm test`, `npm run build`. Thêm `?debug` vào URL để chỉnh số. `choi-game.html` là bản một tệp, bấm đúp là chơi.

## Mục tiêu
Thắng được bằng cả hai cách: kiên nhẫn dink sát lưới, hoặc đánh mạnh đúng lúc. Nếu đánh mạnh luôn là tốt nhất thì chưa đạt.

## Quy tắc
- Vite + TypeScript thuần + three. Chỉ thêm `@types/three`, `vitest`. YAGNI, KISS, DRY. Không gọi subagent.
- Luồng một chiều: input/ai -> player -> physics -> rules -> render. `physics`, `player`, `ai`, `rules` không import three.
- `input.ts` và `ai.ts` cùng tạo ra một kiểu `Intent`; máy không gian lận. Các mức khó chỉ khác nhau bằng dữ liệu.
- `physics.step` trả về mảng sự kiện, `player` thêm sự kiện `hit`. Không có event bus.
- Trạng thái trận là một biến, chỉ đổi trong `rules.ts`. Mọi số cần chỉnh nằm trong `constants.ts`.
- Ngẫu nhiên trong mô phỏng chỉ dùng `random(w)` có seed. Bước cố định 1/240 giây.
- Không tạo object Three.js trong vòng lặp. Giao diện tiếng Việt.
- Đồ họa (người dùng chốt 24/12/2026, thay phần "khối cơ bản, không asset" trong yêu cầu gốc): sân trường VNUK (`arena.ts`), nhân vật học sinh có xương (`characters.ts`, `stroke.ts`), `src/assets` dựng bằng `cong-cu/dung-nguoi.py`. Asset nhúng thẳng vào tệp HTML. Động tác chỉ đọc state, không ảnh hưởng cú đánh.
- Không làm: đánh đôi, multiplayer, điện thoại, tài khoản, backend, lưu tiến trình, cửa hàng, nâng cấp, độ xoáy, model nhân vật thật.
- Một lỗi sửa 3 lần chưa được thì dừng và báo nguyên nhân.

## Tọa độ
Mét. x sang phải, y lên, z về phía người chơi. Lưới ở z = 0. Người chơi (bên 0) ở z > 0, máy (bên 1) ở z < 0.

## Cân bằng (đo bằng máy đấu máy)
- Người bị ép (với xa, đang chạy, vung sớm/muộn) đánh ra bóng bổng và chậm (`C.popup`), nên điểm đến từ cú kết thúc chứ không từ may rủi.
- Máy dink lâu thì mất kiên nhẫn (`patience`). Đổi số trong `constants.ts` xong phải chạy `npm test`: test cuối kiểm tra mức khó, hai lối chơi, và việc lúc nào cũng đánh hết lực thì thua.
- Chuột ứng thẳng với nửa sân đối thủ (`input.ts`), không chiếu qua camera, để dấu ngắm không trôi khi chạy.
- `AudioContext` phải tạo ở `RATE` 44100; loa 48000 Hz từng làm game đứng.

## Giai đoạn
Cả 5 giai đoạn trong yêu cầu đã xong. Build + test đạt rồi mới commit.
