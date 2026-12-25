# Pickleball 3D
Game web 1v1 và 2v2, đấu với máy hoặc với bạn bè qua ID phòng, chơi trên máy tính. Yêu cầu đầy đủ: `PROMPT-pickleball.md`.

Chạy: `npm install`, `npm run dev`. Kiểm tra: `npm test`, `npm run build`. Đẩy lên `main` thì Vercel tự dựng và cập nhật link chơi. Thêm `?debug` vào URL để chỉnh số. `choi-game.html` là bản một tệp, bấm đúp là chơi. Đổi phím, luật, con số hay cách chạy thì sửa luôn `README.md`.

## Mục tiêu
Thắng được bằng cả hai cách: kiên nhẫn dink sát lưới, hoặc đánh mạnh đúng lúc. Nếu đánh mạnh luôn là tốt nhất thì chưa đạt.

## Quy tắc
- Vite + TypeScript thuần + three + peerjs (chỉ dùng trong `net.ts`). Chỉ thêm `@types/three`, `vitest`. YAGNI, KISS, DRY. Không gọi subagent.
- Luồng một chiều: input/ai/mạng -> player -> physics -> rules -> render. `physics`, `player`, `ai`, `skills`, `rules`, `online` không import three và không đụng tới trình duyệt.
- `input.ts`, `ai.ts` và khách online cùng tạo ra một kiểu `Intent`; máy không gian lận. Các mức khó (`LEVELS`) chỉ khác nhau bằng dữ liệu. Nhân vật (`CAST`) nào cũng cùng chỉ số, chỉ khác skill và áo quần, dù người hay máy điều khiển.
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

## Đánh đôi
- Tính điểm mỗi pha. Điểm chẵn thì người ô phải giao, ghi điểm khi đang giao thì hai người đổi ô (`spots` trong `rules.ts`). Chỉ người chéo ô được đỡ giao.
- `claim` trong `ai.ts` quyết bóng của ai trong đội: vòng vàng là của mình, vòng xanh nhạt (`MATE`) là của đồng đội. `separate` giữ hai người cùng đội không đứng chồng nhau.

## Skill (người dùng đặt ngày 25/12/2026)
- Người dùng đặt: Lộc Gacha đến chết, ThinCao Sương mù, dungGay Trò chơi ngàn năm, Six Cau tung nước thánh và thịt chó, Trùm blame chửi cho đối thủ suy sụp không đánh được, Phú một skill liên quan tới Bình Định. Mình chọn: Hùng kê quyền cho Phú, Vung tiền như rác cho Tee (họ nhờ nghĩ), Ăn hôi cho Chủ group. Lí Thông lấy skill hang (lãnh địa cũ của Phú) vì họ ghi "Phú Bình Định" sau tên người này; đó là cách mình hiểu, chờ họ xác nhận. Skill mạnh thì hồi lâu; người chơi bật tắt được.
- Tác dụng lên người là bảng `EFFECTS`, ghi vào `Player.fx` theo tên `Mark`, nhiều tác dụng thì nhân với nhau (`boost`). Thêm tác dụng: một dòng `EFFECTS`, một dòng `MARKS` trong `marks.ts`. Hết giờ giữa pha thì giữ ở `STEP` tới hết pha, `wearOff` dọn khi sang pha mới; riêng `blame` hết giờ là thôi.
- `skills.ts`: khi nào dùng được, tác dụng lên người và sân, hồi chiêu. `rules.ts`: ra chiêu (`callSkills`), hết cảnh (`release`), dựng lại pha bóng. `magic.ts` và `#cast` trong `index.html`: hình. Luật không biết gì về hình.
- Ra chiêu thì trận sang trạng thái `skill`, mọi thứ đứng yên `SKILLS[…].scene` giây rồi về trạng thái cũ (`act.back`). Bấm lúc chưa dùng được thì giữ lệnh trong `armed`.
- Hang (`cave`): `World.duel` ghi hai người đang đấu, người khác là `outside` nên đứng ngoài, không đánh và không ra chiêu được. Tan sau một pha.
- Gacha (người dùng yêu cầu 3, 4, 5 sao ngẫu nhiên; các con ngoài Rimuru, tỉ lệ và bảo hiểm là mình gợi ý): `PULLS` là bảng số, `roll` quay lúc ra chiêu và ghi vào `act.pull`, `missed` đếm số lần trượt để bảo hiểm. Con 3, 4 sao là các `Mark` như mọi tác dụng khác; 5 sao (`rewinds`) thì cảnh dài thêm đoạn tua ngược. Thêm con mới thì thêm một dòng `PULLS`, một tệp svg và một dòng trong `pets.ts`, cùng thứ tự, rồi `EFFECTS` và `MARKS`. Mốc giờ của thẻ nằm ở `#gacha` trong `index.html`, `REVEAL` trong `ui.ts` và `gacha` trong `synth.ts`, phải khớp nhau.
- Rimuru: `now` và `was` là tỉ số, người giao, ô đứng của pha đang đánh và pha vừa xong, `replay` dựng lại từ đó. Đoạn tua ngược là `scene.ts` phát lại vị trí đã ghi, không phải mô phỏng lùi.
- Ăn hôi (`loot`): `prize` trong `rules.ts` là số điểm của pha, nên `matchPoint` và lúc chuyển điểm vì lỗi trượt cũng tính theo đó.
- Sương mù: `World.fog[bên]` là giây còn bị che của bên đó; `blind` cho máy, `scene.ts` ẩn bóng cho người.
- Thêm skill hay đổi số thì chạy lại máy đấu máy ở mức Vừa và Khó, cả 1v1 lẫn 2v2: skill chỉ lợi cho một người thì yếu đi ở 2v2, skill lên cả đội hay cả sân thì mạnh lên. Đo ngày 25/12/2026, phần trăm điểm giành được khi gặp lần lượt các nhân vật kia, sai số khoảng 2 (1v1 Vừa, 1v1 Khó, 2v2 Vừa, 2v2 Khó): Phú 53, 53, 52, 54; Lộc 49, 49, 47, 49; Six Cau 48, 50, 48, 52; ThinCao 48, 47, 55, 55; dungGay 55, 51, 48, 45; Blame 46, 49, 52, 54; Tee 49, 54, 51, 49; Lí Thông 49, 49, 52, 49; Chủ group 50, 46, 50, 52.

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
- Độ khó Dễ, Vừa, Khó tách khỏi nhân vật. Trong `LEVELS`, `eye` là độ nhìn nhầm chỗ bóng rơi, `feet` là độ lấn vào kitchen, nên máy cũng phạm lỗi như người. Áo quần từng người ở `LOOKS` trong `characters.ts`; đổi xong thì chạy `cong-cu/chan-dung.cjs` để chụp lại chân dung.
- dungGay, nhân vật mặc định (`ME`, trước đây tên Tân Binh), theo ảnh người dùng gửi ngày 25/12/2026: sơ mi trắng, cà vạt đen, tóc dài rẽ ngôi (`curtain_hair` trong `dung-nguoi.py`). Chỉ lấy kiểu tóc và trang phục, không dùng mặt, tên hay phù hiệu của người thật. Ở menu nhân vật quay mặt lại phía máy quay.
- Tám người còn lại cũng theo ảnh người dùng gửi, tên, biệt danh và chú thích do họ đặt. Chỉ lấy kiểu tóc, áo, kính, dáng người; không dùng mặt, phù hiệu hay hình in trên áo. Các kiểu tóc và bốn bộ đồ nằm chung trong `tanbinh.glb`, chọn bằng `cuts` và `outfit` trong `Look`. Cánh tay trần là mesh riêng (`arms`), mặc áo dài tay thì ẩn. `plump` làm người đầy đặn hơn (số âm thì gầy đi), `chin` làm cằm nhọn, theo độ lệch từng đỉnh `_FAT` và `_CHIN` có sẵn trong tệp đó (`morph` trong `dung-nguoi.py`).
- Tỉ lệ thắng pha 1v1 khi tắt skill, đo ngày 25/12/2026 (Dễ, Vừa, Khó): người mới 39%, 15%, 10%; trung bình 89%, 54%, 18%; giỏi 100%, 93%, 54%.
- Máy dink lâu thì mất kiên nhẫn (`patience`). Đổi số trong `constants.ts` xong phải chạy `npm test`: test cuối kiểm tra mức khó, hai lối chơi, và việc lúc nào cũng đánh hết lực thì thua.
- Góc trên bên phải là chỗ ngắm cuối sân, giữa cạnh dưới là chỗ bóng sâu rơi, nên lúc đang chơi không đặt gì ở hai chỗ đó.
- Trang chủ là cảnh 3D thật phủ kín màn hình, chữ đè lên trên. Cỡ chữ và nút ở đó tính bằng `--u` trong `index.html` để bố cục giữ nguyên ở mọi cỡ cửa sổ. Chỗ đứng nhân vật ở `STAGE` trong `scene.ts`. Chữ tiêu đề và nút dùng phông Kanit nhúng sẵn.
- Chuột ứng thẳng với nửa sân đối thủ (`input.ts`), không chiếu qua camera, để dấu ngắm không trôi khi chạy.
- `AudioContext` phải tạo ở `RATE` 44100; loa 48000 Hz từng làm game đứng.

## Giai đoạn
Cả 5 giai đoạn trong yêu cầu đã xong. Build + test đạt rồi mới commit.
