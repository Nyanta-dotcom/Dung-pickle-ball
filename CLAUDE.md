# Pickleball 3D
Game web 1v1 và 2v2, đấu với máy hoặc với bạn bè qua ID phòng, chơi trên máy tính. Yêu cầu đầy đủ: `PROMPT-pickleball.md`.

Chạy: `npm install`, `npm run dev`. Kiểm tra: `npm test`, `npm run build`. Đẩy lên `main` thì Vercel tự dựng và cập nhật link chơi. Thêm `?debug` vào URL để chỉnh số. `choi-game.html` là bản một tệp, bấm đúp là chơi. Đổi phím, luật, con số hay cách chạy thì sửa luôn `README.md`.

## Mục tiêu
Thắng được bằng cả hai cách: kiên nhẫn dink sát lưới, hoặc đánh mạnh đúng lúc. Nếu đánh mạnh luôn là tốt nhất thì chưa đạt.

## Quy tắc
- Vite + TypeScript thuần + three + peerjs (chỉ dùng trong `net.ts`). Chỉ thêm `@types/three`, `vitest`. YAGNI, KISS, DRY. Không gọi subagent.
- Luồng một chiều: input/ai/mạng -> player -> physics -> rules -> render. `physics`, `player`, `ai`, `rules`, `online` không import three và không đụng tới trình duyệt.
- `input.ts`, `ai.ts` và khách online cùng tạo ra một kiểu `Intent`; máy không gian lận. Các mức khó chỉ khác nhau bằng dữ liệu. Người điều khiển nhân vật nào cũng mạnh như nhau.
- `physics.step` trả về mảng sự kiện, `player` thêm sự kiện `hit`. Không có event bus.
- Trạng thái trận là một biến, chỉ đổi trong `rules.ts`. Mọi số cần chỉnh nằm trong `constants.ts`.
- Ngẫu nhiên trong mô phỏng chỉ dùng `random(w)` có seed. Bước cố định 1/240 giây.
- Không tạo object Three.js trong vòng lặp. Giao diện tiếng Việt.
- Đồ họa (người dùng chốt 24/12/2026, thay phần "khối cơ bản, không asset" trong yêu cầu gốc): sân trường VNUK và nhân vật học sinh có xương, đẹp hết mức có thể. Asset nhúng thẳng vào tệp HTML. Động tác chỉ đọc state, không ảnh hưởng cú đánh.
- Phong cảnh đứng yên dựng và tính sáng sẵn trong Blender (`cong-cu/dung-may.py`, `dung-canh.py`, `dong-goi-canh.py` -> `src/assets/canh`), `arena.ts` chỉ dán ảnh lên nên máy không có card đồ họa vẫn thấy đẹp. Muốn đổi nhà, cây, màu sân, kích thước sân thì sửa `dung-canh.py` rồi dựng lại (khoảng 1 giờ), không vẽ thêm bằng code trong `arena.ts`.
- Hướng và độ sáng nắng (`SUN`), `PEAK` trong `arena.ts` phải trùng với các tệp trong `cong-cu`. Máy quay chỉ nhìn về -z trong khoảng 60 độ mỗi bên; quay chỗ khác thì phải dựng lại ảnh.
- Nhân vật dựng bằng `cong-cu/dung-nguoi.py` (`characters.ts`, `stroke.ts`).
- Không làm: điện thoại, tài khoản, backend riêng, danh sách phòng, ghép người lạ, lưu tiến trình, cửa hàng, nâng cấp, độ xoáy, model nhân vật thật.
- Một lỗi sửa 3 lần chưa được thì dừng và báo nguyên nhân.

## Tọa độ
Mét. x sang phải, y lên, z về phía người chơi. Lưới ở z = 0. Người chơi (bên 0) ở z > 0, đối thủ (bên 1) ở z < 0.

Người trong trận đánh số 0-3: 0 là mình, 2 là đồng đội, 1 và 3 là đối thủ. `teamOf(i)` = i % 2, đồng đội là i ^ 2. 1v1 chỉ có 0 và 1. Hỏi "người nào" thì dùng số người (`server`, `taker`, `hitter`, `by`), hỏi "bên nào" thì dùng bên (`lastHit`, `loser`, `score`).

## Đánh đôi và phase 2
- Tính điểm mỗi pha. Điểm chẵn thì người ô phải giao, ghi điểm khi đang giao thì hai người đổi ô (`spots` trong `rules.ts`). Chỉ người chéo ô được đỡ giao.
- `claim` trong `ai.ts` quyết bóng của ai trong đội: vòng vàng là của mình, vòng xanh nhạt (`MATE`) là của đồng đội. `separate` giữ hai người cùng đội không đứng chồng nhau.
- Phase 2 (người dùng đặt): một bên được `PHASE2.score` điểm thì trận sang trạng thái `awaken`, ThinCao đeo Trò chơi ngàn năm (`createPuzzle`) rồi đánh theo `phase2` trong `LEVELS`. Xét trước `toServe` để bộ đếm giao bóng không chạy trong lúc diễn.

## Chơi online
- Máy chủ phòng chạy trận thật. Khách gửi `Intent` theo từng bước, nhận trạng thái 30 lần/giây rồi chạy lại những bước chưa được xác nhận bằng chính `tick`. Vì vậy mọi thứ trong `Shared` phải là JSON thường (không `Infinity`, không hàm), và luật không được dùng gì ngoài state và `random(w)`.
- Máy khách có hai giờ: `g` là hiện tại (chỉ đúng với chính mình), `guest.scene` là cảnh để vẽ, phát tiếng, hiện chữ (người khác và bóng theo tin đã xác nhận). Đừng vẽ thẳng `g`: đối thủ đánh thì tin tới sau một vòng mạng, bóng sẽ nhảy vài mét (lỗi lag người dùng báo ngày 25/12/2026).
- Chủ phòng gửi ngay ở bước có cú đánh hoặc đổi trạng thái (`isNews`), và đọc dần phần ý định bị dồn (`SPARE`) để độ trễ không tăng mãi sau mỗi lần mạng khựng.
- Ai cũng là người 0 trên máy mình. `seenFrom` đổi chỗ người và xoay sân; thêm trường mới vào `Game` hay `World` mà có vị trí, bên, hoặc số người thì phải thêm ở đó.
- Đổi dữ liệu gửi qua mạng, luật, hoặc số trong `constants.ts` thì tăng `VERSION` trong `net.ts`.
- Dùng máy chủ công cộng của PeerJS để tìm nhau, không có máy chủ riêng (người dùng muốn web tĩnh miễn phí). Khách thoát thì máy đánh thay, chủ phòng thoát thì phòng đóng.

## Cân bằng (đo bằng máy đấu máy)
- Người bị ép (với xa, đang chạy, vung sớm/muộn) đánh ra bóng bổng và chậm (`C.popup`), nên điểm đến từ cú kết thúc chứ không từ may rủi.
- Ngắm góc mãi không ăn: máy đếm tần suất người chơi đánh sâu vào góc (`habit`) và đoán trước nhanh hơn. Lốp mãi cũng không ăn: bóng bổng thì máy đập, và pha càng dài càng dễ sai.
- Giữ lực thì chạy chậm (`C.chargeRun`), giao mạnh thì dễ hỏng (`C.errorServe`), đỡ bóng nhanh thì dễ lệch (`C.errorFast`).
- Năm nhân vật, ai cũng chọn được để mình điều khiển. Khi máy đánh thì họ khác nhau bằng dữ liệu trong `LEVELS`: Phú Bình Định đánh bừa, Lộc Vua Gacha đỡ dai và hay lốp, Six Cau lên lưới chờ đập, ThinCao là trùm có hai phase, Tân Binh đánh đều tay. `eye` là độ nhìn nhầm chỗ bóng rơi, `feet` là độ lấn vào kitchen, nên máy cũng phạm lỗi như người. Áo quần từng người ở `LOOKS` trong `scene.ts`.
- Tân Binh, nhân vật mặc định (`ME`), theo ảnh người dùng gửi ngày 25/12/2026: sơ mi trắng, cà vạt đen, tóc dài rẽ ngôi (`curtain_hair` trong `dung-nguoi.py`). Chỉ lấy kiểu tóc và trang phục, không dùng mặt, tên hay phù hiệu của người thật. Ở menu nhân vật quay mặt lại phía máy quay.
- Phú Bình Định, Lộc Vua Gacha, Six Cau, ThinCao cũng theo ảnh người dùng gửi, tên, biệt danh và chú thích do họ đặt. Chỉ lấy kiểu tóc, áo, kính, dáng người; không dùng mặt, phù hiệu hay hình in trên áo. Các kiểu tóc và hai bộ áo nằm chung trong `tanbinh.glb`, chọn bằng `cut` và `tee` trong `Look`. `plump` làm người đầy đặn hơn (số âm thì gầy đi), `chin` làm cằm nhọn, theo độ lệch từng đỉnh `_FAT` và `_CHIN` có sẵn trong tệp đó (`morph` trong `dung-nguoi.py`).
- Tỉ lệ thắng pha 1v1, đo ngày 25/12/2026 (Phú, Lộc, Six Cau, ThinCao): người mới 51%, 22%, 10%, 11%; trung bình 86%, 59%, 14%, 20%; giỏi 99%, 96%, 43%, 43% (riêng phase 2 là 30%). 2v2, người trung bình với Lộc: 55% trước Phú và Six Cau.
- Máy dink lâu thì mất kiên nhẫn (`patience`). Đổi số trong `constants.ts` xong phải chạy `npm test`: test cuối kiểm tra mức khó, hai lối chơi, và việc lúc nào cũng đánh hết lực thì thua.
- Góc trên bên phải là chỗ ngắm cuối sân, nên lúc đang chơi không đặt nút nào ở đó.
- Trang chủ là cảnh 3D thật phủ kín màn hình, chữ đè lên trên. Cỡ chữ và nút ở đó tính bằng `--u` trong `index.html` để bố cục giữ nguyên ở mọi cỡ cửa sổ. Chỗ đứng nhân vật ở `STAGE` trong `scene.ts`. Chữ tiêu đề và nút dùng phông Kanit nhúng sẵn.
- Chuột ứng thẳng với nửa sân đối thủ (`input.ts`), không chiếu qua camera, để dấu ngắm không trôi khi chạy.
- `AudioContext` phải tạo ở `RATE` 44100; loa 48000 Hz từng làm game đứng.

## Giai đoạn
Cả 5 giai đoạn trong yêu cầu đã xong. Build + test đạt rồi mới commit.
