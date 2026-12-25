# Pickleball 3D
Game web đánh đơn, 1 người đấu với máy, chơi trên máy tính. Yêu cầu đầy đủ: `PROMPT-pickleball.md`.

Chạy: `npm install`, `npm run dev`. Kiểm tra: `npm test`, `npm run build`. Đẩy lên `main` thì Vercel tự dựng và cập nhật link chơi. Thêm `?debug` vào URL để chỉnh số. `choi-game.html` là bản một tệp, bấm đúp là chơi. Đổi phím, luật, con số hay cách chạy thì sửa luôn `README.md`.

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
- Đồ họa (người dùng chốt 24/12/2026, thay phần "khối cơ bản, không asset" trong yêu cầu gốc): sân trường VNUK và nhân vật học sinh có xương, đẹp hết mức có thể. Asset nhúng thẳng vào tệp HTML. Động tác chỉ đọc state, không ảnh hưởng cú đánh.
- Phong cảnh đứng yên dựng và tính sáng sẵn trong Blender (`cong-cu/dung-may.py`, `dung-canh.py`, `dong-goi-canh.py` -> `src/assets/canh`), `arena.ts` chỉ dán ảnh lên nên máy không có card đồ họa vẫn thấy đẹp. Muốn đổi nhà, cây, màu sân, kích thước sân thì sửa `dung-canh.py` rồi dựng lại (khoảng 1 giờ), không vẽ thêm bằng code trong `arena.ts`.
- Hướng và độ sáng nắng (`SUN`), `PEAK` trong `arena.ts` phải trùng với các tệp trong `cong-cu`. Máy quay chỉ nhìn về -z trong khoảng 60 độ mỗi bên; quay chỗ khác thì phải dựng lại ảnh.
- Nhân vật dựng bằng `cong-cu/dung-nguoi.py` (`characters.ts`, `stroke.ts`).
- Không làm: đánh đôi, multiplayer, điện thoại, tài khoản, backend, lưu tiến trình, cửa hàng, nâng cấp, độ xoáy, model nhân vật thật.
- Một lỗi sửa 3 lần chưa được thì dừng và báo nguyên nhân.

## Tọa độ
Mét. x sang phải, y lên, z về phía người chơi. Lưới ở z = 0. Người chơi (bên 0) ở z > 0, máy (bên 1) ở z < 0.

## Cân bằng (đo bằng máy đấu máy)
- Người bị ép (với xa, đang chạy, vung sớm/muộn) đánh ra bóng bổng và chậm (`C.popup`), nên điểm đến từ cú kết thúc chứ không từ may rủi.
- Ngắm góc mãi không ăn: máy đếm tần suất người chơi đánh sâu vào góc (`habit`) và đoán trước nhanh hơn. Lốp mãi cũng không ăn: bóng bổng thì máy đập, và pha càng dài càng dễ sai.
- Giữ lực thì chạy chậm (`C.chargeRun`), giao mạnh thì dễ hỏng (`C.errorServe`), đỡ bóng nhanh thì dễ lệch (`C.errorFast`).
- Ba đối thủ khác nhau bằng dữ liệu trong `LEVELS`: Phú Bình Định đánh bừa, Lộc Vua Gacha đỡ dai và hay lốp, Khoa lên lưới chờ đập. `eye` là độ nhìn nhầm chỗ bóng rơi, `feet` là độ lấn vào kitchen, nên máy cũng phạm lỗi như người. Áo quần từng người ở `RIVALS` trong `scene.ts`.
- Nhân vật của người chơi (`ME`) theo ảnh người dùng gửi ngày 25/12/2026: sơ mi trắng, cà vạt đen, tóc dài rẽ ngôi (`curtain_hair` trong `dung-nguoi.py`). Chỉ lấy kiểu tóc và trang phục, không dùng mặt, tên hay phù hiệu của người thật. Ở menu nhân vật quay mặt lại phía máy quay.
- Phú Bình Định (Dễ) và Lộc Vua Gacha (Vừa) cũng theo ảnh người dùng gửi, tên và chú thích do họ đặt. Chỉ lấy kiểu tóc, áo, kính; không dùng mặt hay hình in trên áo. Ba kiểu tóc và hai bộ áo nằm chung trong `tanbinh.glb`, chọn bằng `cut` và `tee` trong `Look`. `plump` (0-1) làm người đầy đặn hơn, theo độ lệch từng đỉnh `_FAT` có sẵn trong tệp đó (`PLUMP` trong `dung-nguoi.py`).
- Tỉ lệ thắng pha, đo ngày 25/12/2026: người mới 50-60% ở Dễ, 20-30% ở Vừa, khoảng 10% ở Khó; người chơi trung bình 75%, 45-50%, 15-20%.
- Máy dink lâu thì mất kiên nhẫn (`patience`). Đổi số trong `constants.ts` xong phải chạy `npm test`: test cuối kiểm tra mức khó, hai lối chơi, và việc lúc nào cũng đánh hết lực thì thua.
- Góc trên bên phải là chỗ ngắm cuối sân, nên lúc đang chơi không đặt nút nào ở đó.
- Trang chủ là cảnh 3D thật phủ kín màn hình, chữ đè lên trên. Cỡ chữ và nút ở đó tính bằng `--u` trong `index.html` để bố cục giữ nguyên ở mọi cỡ cửa sổ. Chỗ đứng nhân vật ở `STAGE` trong `scene.ts`. Chữ tiêu đề và nút dùng phông Kanit nhúng sẵn.
- Chuột ứng thẳng với nửa sân đối thủ (`input.ts`), không chiếu qua camera, để dấu ngắm không trôi khi chạy.
- `AudioContext` phải tạo ở `RATE` 44100; loa 48000 Hz từng làm game đứng.

## Giai đoạn
Cả 5 giai đoạn trong yêu cầu đã xong. Build + test đạt rồi mới commit.
