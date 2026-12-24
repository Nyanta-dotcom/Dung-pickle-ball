Làm một game web hoàn chỉnh: pickleball 3D, đánh đơn, 1 người đấu với máy, chơi trên máy tính.
Các quyết định dưới đây đã chốt. Chỉ hỏi khi bị chặn thật sự; chi tiết nhỏ thì tự chọn cách đơn giản nhất.

# MỤC TIÊU TRẢI NGHIỆM
Người chơi phải thắng được bằng cả hai cách: kiên nhẫn dink ở sát lưới, hoặc đánh mạnh đúng lúc. Nếu đánh mạnh luôn là lựa chọn tốt nhất thì game chưa đạt.

# SKILL
- Dùng ponytail khi viết code, nhưng không được bỏ bớt tính năng đã yêu cầu.
- Dùng superpowers:systematic-debugging khi có lỗi hoặc test thất bại.
- Dùng superpowers:verification-before-completion trước khi commit mỗi giai đoạn.
- Không dùng: brainstorming, writing-plans, web-game-workflow, subagent-driven-development, dispatching-parallel-agents. Không gọi subagent.
- Skill nào không có sẵn thì bỏ qua, không tự cài.

# CÔNG NGHỆ
- Vite + TypeScript (vanilla-ts) + three. Tạo dự án ngay trong thư mục hiện tại, giữ nguyên file PROMPT-pickleball.md, git init nếu chưa có.
- Chỉ được thêm @types/three và vitest (dev). Không thêm thư viện khác.
- Nguyên tắc YAGNI, KISS, DRY.

# CẤU TRÚC (src/)
- main.ts: khởi tạo, vòng lặp game
- constants.ts: mọi con số cần chỉnh
- physics.ts: bóng bay, lực cản, nảy, chạm lưới, hàm dự đoán quỹ đạo
- player.ts: di chuyển và cú đánh, dùng chung cho người chơi và máy
- input.ts: bàn phím/chuột -> ý định (hướng chạy, điểm ngắm, loại cú)
- ai.ts: máy -> cùng kiểu ý định như input.ts
- rules.ts: trạng thái trận, giao bóng, lỗi, tính điểm
- scene.ts: Three.js, chỉ đọc state để vẽ
- audio.ts, ui.ts: âm thanh, giao diện HTML

Chỉ tạo file khi đến giai đoạn cần nó.
physics, player, ai, rules không import three.
Luồng một chiều: input/ai -> player -> physics -> rules -> render.

# SÂN VÀ BÓNG (đơn vị mét)
- Sân 6.10 x 13.41. Kitchen (vùng cấm vô-lê) sâu 2.13 tính từ lưới mỗi bên, vạch kitchen thuộc kitchen.
- Vạch giữa chia đôi phần sân từ vạch kitchen đến cuối sân thành 2 ô giao bóng.
- Lưới cao 0.914 ở hai biên, 0.864 ở giữa.
- Bóng đường kính 0.074, nặng 0.024 kg.

# VẬT LÝ
- Bước cố định 1/240 giây dùng accumulator, giới hạn deltaTime 0.1 giây.
- Trọng lực và lực cản: gia tốc cản = k * |v| * v ngược chiều bay, k khởi điểm 0.05. Không được bỏ lực cản. Chưa làm độ xoáy.
- Độ nảy: thả bóng từ 1.981 m thì đỉnh bóng nảy lên trong khoảng 0.762-0.864 m.
- Va chạm lưới và sân kiểm tra theo cả quãng đường bóng đi, không để xuyên.
- Trả về mảng sự kiện mỗi bước (bounce, net). player bổ sung sự kiện hit. rules, audio và hiệu ứng đọc mảng này. Không làm event bus.

# DI CHUYỂN
- WASD hoặc phím mũi tên. Có gia tốc và quán tính ngắn, vì quán tính ảnh hưởng đến luật kitchen.
- Người chơi không qua được lưới. Vị trí chân là một hình tròn nhỏ trên mặt sân.
- Camera sau lưng người chơi, hơi cao, thấy trọn sân đối thủ và kitchen của mình.

# CÚ ĐÁNH
- Chuột ngắm một điểm trên sân đối thủ, có dấu ngắm.
- Chuột trái nhấn nhanh (dưới 0.15 giây) = dink. Giữ rồi thả = đánh mạnh, giữ càng lâu càng nhanh, tối đa 0.8 giây. Chuột phải = lốp.
- Khi thả nút, cú đánh "sẵn sàng" trong 0.4 giây. Bóng vào tầm với trong lúc đó thì vợt tự vung. Không nhấn thì không đánh.
- Mỗi cú đánh chỉ tính 1 lần: người vừa đánh không đánh lại được đến khi đối thủ chạm bóng hoặc bắt đầu pha mới.
- Mỗi loại cú có thời gian bay riêng. Tìm vận tốc đầu để rơi đúng điểm ngắm bằng cách lặp trên chính hàm mô phỏng của physics, có cả lực cản.
- Sai số tăng khi vung sớm/muộn, khi với xa và khi đang chạy nhanh.
- Trợ lực 0-1 (mặc định 0.6): giảm sai số và kéo dài thời gian bay vừa đủ để qua lưới. Phải hỗ trợ cả dink lẫn đánh mạnh.
- Cân bằng: bóng thấp hơn mép lưới mà đánh mạnh thì dễ vướng lưới hoặc ra ngoài; bóng nảy cao thì đánh mạnh rất lợi. Dink tốt rơi trong kitchen và nảy thấp.

# LUẬT
- Trạng thái là một biến duy nhất: menu | serve | rally | point | win | lose. Mọi chuyển đổi nằm trong rules.ts.
- Mỗi pha thắng được 1 điểm, người thắng pha giao tiếp theo. Thắng trận khi đạt ít nhất 11 điểm và hơn ít nhất 2 điểm.
- Giao bóng: đứng sau cuối sân, chéo sân, một lần duy nhất. Điểm người giao chẵn thì đứng bên phải, lẻ thì bên trái. Chuột ngắm, nhấn để giao, có trợ lực.
- Bóng giao phải rơi vào ô giao chéo, qua khỏi kitchen; chạm vạch kitchen là lỗi. Chạm lưới mà vẫn rơi đúng ô thì chơi tiếp.
- Ngoài trường hợp trên, bóng chạm vạch là trong sân.
- Luật hai lần nảy: bên nhận phải chờ bóng giao nảy, rồi bên giao phải chờ cú trả nảy. Trong lúc chờ, vợt không vung và hiện chữ "Chờ nảy".
- Luật kitchen: vô-lê khi chân chạm kitchen là lỗi. Vô-lê xong mà chân chạm kitchen trong 0.4 giây sau đó cũng là lỗi, kể cả khi pha bóng vừa kết thúc.
- Được đứng trong kitchen bất cứ lúc nào nếu đánh bóng đã nảy.
- Mất điểm khi: đánh ra ngoài, không qua lưới, để bóng nảy 2 lần bên mình, bóng đã nảy trong sân mình mà không đỡ được, hoặc phạm lỗi trên.
- Mỗi pha chỉ ghi đúng 1 điểm. Luôn hiện lý do, ví dụ "Vô-lê trong kitchen", "Ra ngoài".

# MÁY
- Dùng cùng player.ts và cùng luật với người chơi, không gian lận.
- 3 mức Dễ, Vừa, Khó, khác nhau bằng dữ liệu: phản xạ trễ, tốc độ chạy, sai số, mức thích dink hay đánh mạnh. Không viết class riêng.
- Biết chờ nảy, lên sát vạch kitchen khi có cơ hội, tránh vô-lê trong kitchen, bỏ qua bóng sắp ra ngoài. Phải đánh hỏng được một cách tự nhiên.

# GIÚP NGƯỜI CHƠI ĐỌC TÌNH HUỐNG
- Bóng đổ dưới quả bóng, vệt bay ngắn, dấu điểm sắp rơi bên phía người chơi.
- Kitchen có màu khác. Khi chân người chơi ở trong kitchen thì vạch kitchen sáng lên.
- Vòng tròn quanh nhân vật cho thấy tầm với, đổi màu khi đánh được.
- Thanh lực nhỏ khi giữ chuột.

# ĐỒ HỌA VÀ ÂM THANH
- Sân ngoài trời lúc chiều, màu tươi, bóng vàng luôn dễ nhìn. Dựng bằng khối cơ bản, không tải asset.
- Nhân vật là khối đơn giản với vợt lơ lửng, vung bằng code. Không làm hoạt ảnh khung xương.
- RoomEnvironment, 1 đèn chính có bóng mềm, MeshStandardMaterial, ACES tone mapping, khử răng cưa, pixel ratio tối đa 2.
- Tia nhỏ và rung camera rất nhẹ khi đánh mạnh.
- Âm thanh tạo bằng Web Audio, không dùng file: tiếng "pốc" đặc trưng khi chạm vợt (dink nhẹ, đánh mạnh to), nảy, lưới, ghi điểm. Bật sau lần nhấn đầu tiên, có nút tắt tiếng.

# GIAO DIỆN (tiếng Việt)
- Màn bắt đầu: chọn độ khó, cách điều khiển, giải thích kitchen và hai lần nảy trong 2 câu.
- Trong trận: tỉ số, ai giao bóng, lý do mất điểm. Hết trận: thắng/thua, chơi lại.
- Bảng lil-gui (từ three/addons) chỉ hiện khi URL có ?debug: trọng lực, lực cản, độ nảy, thời gian bay từng loại cú, trợ lực, tầm với, tốc độ chạy, thông số máy. Có nút sao chép các số hiện tại.

# ỔN ĐỊNH
- Ngẫu nhiên dùng một hàm có seed. Cùng seed và cùng input thì ra cùng kết quả.
- Mục tiêu 60 FPS. Không tạo object Three.js mới trong vòng lặp; tái sử dụng vector, tia lửa, vệt bóng.
- Tự tạm dừng khi chuyển tab. Xử lý đổi kích thước cửa sổ. Tắt menu chuột phải trên vùng game.

# KHÔNG LÀM
Đánh đôi, multiplayer, điện thoại, tài khoản, backend, lưu tiến trình, cửa hàng, nâng cấp, độ xoáy, model nhân vật thật.

# THỨ TỰ
Mỗi giai đoạn xong thì build + test đạt rồi commit:
1. Tạo dự án và CLAUDE.md ngắn ghi các quy tắc trên
2. Sân, vật lý bóng, di chuyển, 3 loại cú đánh, máy mức Dễ đánh trả được, dấu hiệu đọc tình huống, bảng ?debug. Bóng hỏng thì tự phát quả mới, chưa cần luật và điểm.

DỪNG sau giai đoạn 2 để tôi chơi thử và chỉnh cảm giác đánh. Tôi đồng ý mới làm tiếp:

3. Giao bóng, toàn bộ luật, một trận hoàn chỉnh
4. Máy 3 mức độ khó, cân bằng dink và đánh mạnh
5. Âm thanh, đồ họa, hiệu ứng, giao diện hoàn chỉnh

# KIỂM TRA
Vitest, viết theo giai đoạn tương ứng:
- Độ nảy đúng khoảng nêu trên; bóng nhanh không xuyên lưới hay sân; lực cản làm bóng bay ngắn hơn.
- Dink, đánh mạnh, lốp với sai số bằng 0 rơi cách điểm ngắm dưới 0.15 m khi có quỹ đạo hợp lệ.
- Một cú đánh chỉ tính 1 lần; cùng seed ra cùng kết quả.
- Giao bóng: đúng ô, sai ô, chạm vạch kitchen, chạm lưới rồi vào đúng ô.
- Hai lần nảy; vô-lê trong kitchen; vô-lê ngoài rồi trượt vào kitchen; đánh bóng đã nảy trong kitchen là hợp lệ.
- Bóng chạm vạch là trong; mỗi pha 1 điểm; thắng cách 2.

Mô phỏng máy đấu máy nhiều trận không cần đồ họa: không có NaN, bóng không kẹt, mọi pha đều kết thúc, mức Khó thắng mức Dễ rõ rệt, và cả dink lẫn đánh mạnh đều có tạo ra điểm.

npm run build không lỗi. Nếu có công cụ trình duyệt thì mở game và kiểm tra console.
Một lỗi sửa 3 lần chưa được thì dừng và báo nguyên nhân, không lặp tiếp.

# MỖI LẦN DỪNG
Báo ngắn gọn: cách chạy, phần đã kiểm tra, phần chưa kiểm tra được, và 5 hằng số nên chỉnh đầu tiên để thay đổi cảm giác đánh.
