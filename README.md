# Pickleball 3D

Game pickleball đánh đơn, một người đấu với máy, chơi ngay trên trình duyệt máy tính. Bối cảnh là sân trường VNUK (Đại học Đà Nẵng) mùa phượng nở.

**Chơi ngay: https://dung-pickle-ball.vercel.app** (không cần cài đặt, cần chuột và bàn phím)

![Trang chủ](anh/trang-chu.jpg)

## Mục lục

**Cho người chơi**
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Điều khiển](#điều-khiển)
- [Nhìn gì trên sân](#nhìn-gì-trên-sân)
- [Luật](#luật)
- [Các cú đánh](#các-cú-đánh)
- [Vì sao bóng bay lệch](#vì-sao-bóng-bay-lệch)
- [Ba đối thủ](#ba-đối-thủ)
- [Mẹo để thắng](#mẹo-để-thắng)
- [Cài đặt và xử lý trục trặc](#cài-đặt-và-xử-lý-trục-trặc)

**Cho người sửa mã**
- [Chạy trên máy](#chạy-trên-máy)
- [Đưa lên web](#đưa-lên-web)
- [Cấu trúc mã](#cấu-trúc-mã)
- [Cách game hoạt động](#cách-game-hoạt-động)
- [Chỉnh số](#chỉnh-số)
- [Kiểm thử](#kiểm-thử)
- [Dựng lại hình ảnh](#dựng-lại-hình-ảnh)
- [Giới hạn hiện tại](#giới-hạn-hiện-tại)
- [Nguồn và giấy phép](#nguồn-và-giấy-phép)

---

## Bắt đầu nhanh

1. Mở link, bấm **Chơi**, chọn đối thủ. Người mới nên chọn **Phú Bình Định (Dễ)**.
2. Bạn giao trước. Nhấn chuột trái một cái để giao an toàn.
3. Chạy bằng **WASD** tới vòng vàng, là chỗ bóng sắp nảy.
4. Rê chuột để chọn chỗ bóng rơi bên sân đối thủ.
5. Nhấn chuột ngay trước khi bóng tới tay. Nhân vật tự vung vợt khi bóng ngang tầm.
6. Ai được 11 điểm trước và hơn đối thủ ít nhất 2 điểm thì thắng.

Năm pha đầu có chữ hướng dẫn ngay trên màn hình.

## Điều khiển

| Nút | Tác dụng |
| --- | --- |
| `W` `A` `S` `D` hoặc phím mũi tên | Chạy |
| Di chuột | Ngắm chỗ bóng rơi bên sân đối thủ |
| Nhấn nhanh chuột trái (dưới 0,15 giây) | Dink: thả bóng ngắn, sát lưới |
| Giữ chuột trái rồi thả | Đánh mạnh. Giữ 0,8 giây là đủ lực |
| Nhấn chuột phải | Lốp: đưa bóng cao qua đầu |
| Nhấn hoặc giữ chuột trái khi tới lượt giao | Giao an toàn, hoặc giao mạnh |
| Bấm chuột khi vừa hết pha | Bỏ qua thời gian chờ |
| `Esc` | Tạm dừng. Chuyển sang tab khác game cũng tự dừng |
| `M` | Bật, tắt tiếng |
| Mũi tên và `Enter` | Chọn nút trong menu |

## Nhìn gì trên sân

![Đang chơi](anh/trong-tran.jpg)

| Dấu hiệu | Ý nghĩa |
| --- | --- |
| Vòng vàng bên sân bạn | Chỗ bóng sẽ nảy. Vòng khép nhỏ dần theo lúc bóng rơi |
| Vòng đỏ bên sân bạn | Bóng sẽ ra ngoài, cứ để bóng đi là được điểm |
| Bia cam bên sân đối thủ | Chỗ bạn đang ngắm |
| Bia xanh lá bên sân đối thủ | Bạn đang ngắm vào kitchen, hợp để dink |
| Vòng trắng quanh chân | Tầm với của vợt. Chuyển xanh khi đánh được bóng |
| Vạch kitchen sáng vàng | Chân bạn đang trong kitchen, chưa được đánh bóng chưa nảy |
| Thanh cạnh nhân vật | Lực đang giữ |
| Chữ cạnh nhân vật sau cú đánh | Lý do chính khiến cú đó kém chính xác |
| Chấm vàng trên bảng điểm | Bên đang giao bóng |

## Luật

**Sân** rộng 6,1 m, dài 13,41 m. Lưới cao 91,4 cm ở hai bên và 86,4 cm ở giữa. **Kitchen** là vùng xanh nhạt sâu 2,13 m ở mỗi bên lưới.

**Giao bóng**
- Bạn giao quả đầu trận. Sau đó ai thắng pha thì giao pha kế.
- Điểm của người giao là số chẵn thì đứng bên phải, số lẻ thì đứng bên trái.
- Bóng phải rơi vào ô chéo và không được chạm kitchen hay vạch kitchen.
- Bóng chạm lưới mà vẫn vào đúng ô thì chơi tiếp.

**Hai lần nảy.** Cú giao phải nảy một lần rồi mới được trả. Cú trả giao cũng phải nảy một lần rồi mới được đánh. Trong lúc đó màn hình hiện "Chờ nảy" và vợt sẽ không vung.

**Kitchen.** Khi chân còn chạm kitchen thì không được vô-lê, tức là đánh bóng chưa nảy. Vô-lê ở ngoài rồi trượt chân vào kitchen trong 0,4 giây sau đó cũng là lỗi. Bóng đã nảy thì đứng trong kitchen đánh thoải mái.

**Bạn mất điểm khi**

| Game báo | Chuyện gì đã xảy ra |
| --- | --- |
| Không qua lưới | Bóng bạn đánh rơi lại bên sân mình |
| Ra ngoài | Bóng rơi ngoài vạch. Chạm vạch vẫn là trong |
| Giao sai ô | Cú giao không vào ô chéo |
| Giao bóng chạm kitchen | Cú giao rơi vào kitchen hoặc vạch kitchen |
| Để bóng nảy hai lần | Không kịp đánh trước lần nảy thứ hai trong sân |
| Không đỡ được | Bóng nảy trong sân rồi đi mất |
| Vô-lê trong kitchen | Đánh bóng chưa nảy khi chân ở trong kitchen |
| Vô-lê rồi trượt vào kitchen | Đà chạy đưa chân vào kitchen ngay sau cú vô-lê |

**Khác với luật truyền thống:** pha nào cũng có điểm, dù ai giao. Theo luật truyền thống, chỉ bên giao mới ghi điểm. Game cũng không có đổi sân và nghỉ giữa trận.

## Các cú đánh

| Cú | Khi nào dùng | Rủi ro |
| --- | --- | --- |
| **Dink** | Bóng thấp, cả hai ở gần lưới. Rơi vào kitchen thì đối thủ khó đập | Thả từ cuối sân rất dễ vướng lưới |
| **Đánh mạnh** | Bóng cao hơn lưới, hoặc đối thủ đứng lệch một bên | Giữ lực thì chạy chậm lại, tối đa còn 60% tốc độ. Bóng thấp mà đánh hết lực thì vướng lưới |
| **Lốp** | Đối thủ áp sát lưới, hoặc bạn cần thời gian về chỗ | Bóng bổng, lốp ngắn là bị đập |

Bạn không cần chọn thuận tay, trái tay hay đập trên đầu. Nhân vật tự chọn theo phía bóng tới và độ cao của bóng.

![Dink sát lưới](anh/dink.jpg)

## Vì sao bóng bay lệch

Bóng luôn nhắm vào chỗ bạn ngắm, rồi cộng thêm sai số. Bạn càng bị ép thì sai số càng lớn, bóng cũng bổng và chậm hơn, thành cơ hội cho đối thủ. Khi có một lý do nổi bật, game hiện nó cạnh nhân vật:

| Game báo | Cách sửa |
| --- | --- |
| Vung sớm | Thả nút muộn hơn một chút. Cú đánh chỉ sẵn sàng trong 0,4 giây sau khi thả |
| Vung muộn | Thả nút trước khi bóng trôi ra sau lưng |
| Với xa | Chạy tới gần bóng hơn |
| Đang chạy | Tới sớm và dừng lại rồi hãy đánh |
| Bóng tới quá nhanh | Lùi ra sau, hoặc đừng trả bóng bổng cho đối thủ đập |
| Giao quá mạnh | Giữ nút ngắn hơn khi giao |

## Ba đối thủ

![Chọn đối thủ](anh/chon-doi-thu.jpg)

| | Phú Bình Định (Dễ) | Lộc Vua Gacha (Vừa) | Khoa (Khó) |
| --- | --- | --- | --- |
| Chú thích trong game | Gáy to, đánh gà | Gacha đến chết | Lên lưới, chờ bóng bổng để đập |
| Lối chơi | Mới tập, đánh bừa | Đỡ dai, hay lốp | Dink kiên nhẫn, theo lên lưới rồi đập |
| Phản xạ | 0,34 giây | 0,26 giây | 0,19 giây |
| Tốc độ chạy so với bạn | 74% | 100% | 100% |
| Sai số so với bạn | 3,2 lần | 2,1 lần | 1,6 lần |
| Đoán bài của bạn | Hầu như không | Có | Có |
| Điểm yếu | Chạy chậm, hay nhìn nhầm chỗ bóng rơi | Ít lên lưới, hay lốp nên cho bạn cơ hội đập | Hay áp lưới nên có thể bị lốp qua đầu |

Máy dùng cùng cách điều khiển và cùng luật vật lý với bạn: cũng phải chạy, ngắm, giữ nút, và cũng phạm lỗi kitchen.

Tỉ lệ thắng từng pha, đo bằng người chơi giả lập nên chỉ để tham khảo:

| Người chơi | Dễ | Vừa | Khó |
| --- | --- | --- | --- |
| Mới chơi | 50–60% | 20–30% | khoảng 10% |
| Trung bình | 75% | 45–50% | 15–20% |

## Mẹo để thắng

- **Đánh xong thì về giữa sân ngay.** Tới sớm và đứng vững thì cú sau chính xác hơn nhiều.
- **Thấy vòng đỏ thì đừng đánh.** Chạm vào bóng sắp ra ngoài là cứu điểm cho đối thủ.
- **Dink cho tới khi đối thủ trả bổng, rồi mới đập.** Máy dink lâu cũng mất kiên nhẫn và đánh ẩu dần.
- **Đừng lúc nào cũng giữ hết lực.** Lối chơi đó thua Khoa.
- **Đổi góc liên tục.** Lộc và Khoa nhớ nếu bạn cứ đánh sâu vào góc, rồi đón trước.
- **Dừng hẳn trước vạch kitchen rồi mới vô-lê.** Nhân vật có đà, buông phím vẫn trượt thêm một đoạn.

## Cài đặt và xử lý trục trặc

Nút **Cài đặt** có ở trang chủ và lúc tạm dừng.

- **Âm thanh:** bật hoặc tắt.
- **Đồ họa:** Tự động, Cao, Vừa, Thấp, Rất thấp. Chế độ Tự động hạ hình khi máy chậm và nâng lại khi chạy mượt.

| Trục trặc | Cách xử lý |
| --- | --- |
| Game giật, mờ, hoặc trang chủ báo không dùng card đồ họa | Trong Chrome hoặc Edge, vào Cài đặt > Hệ thống, bật "tăng tốc đồ họa", rồi mở lại trình duyệt |
| Vẫn giật | Đặt Đồ họa thành Thấp hoặc Rất thấp, đóng bớt tab |
| Báo không mở được đồ họa 3D | Cập nhật trình duyệt và bật tăng tốc đồ họa như trên |
| Không có tiếng | Bấm vào trang một lần, vì trình duyệt chỉ cho phát tiếng sau lần bấm đầu. Sau đó thử phím `M` |
| Mở trên điện thoại không chơi được | Game chưa hỗ trợ cảm ứng |

---

## Chạy trên máy

Cần [Node.js](https://nodejs.org) bản 24, hoặc bản 22 từ 22.12 trở lên.

```bash
git clone https://github.com/Nyanta-dotcom/Dung-pickle-ball.git
cd Dung-pickle-ball
npm install
npm run dev
```

Mở địa chỉ hiện ra trong cửa sổ lệnh, thường là http://localhost:5173.

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev` | Chạy để sửa, lưu tệp là trang tự cập nhật |
| `npm test` | Chạy toàn bộ kiểm thử |
| `npm run build` | Kiểm tra kiểu rồi dựng bản chính thức vào `dist/` |
| `npm run preview` | Xem thử bản vừa dựng |

`npm run build` gộp cả hình, chữ, mã vào đúng một tệp `dist/index.html` nặng khoảng 8 MB. Gửi riêng tệp đó cho bạn bè, bấm đúp là chơi được, không cần mạng.

## Đưa lên web

Kho này đã nối với [Vercel](https://vercel.com). Mỗi lần đẩy mã lên nhánh `main`, Vercel tự dựng và cập nhật https://dung-pickle-ball.vercel.app. Không cần tệp cấu hình vì Vercel tự nhận ra Vite.

Muốn đặt ở nơi khác thì chỉ cần tải `dist/index.html` lên bất kỳ chỗ nào chứa được trang tĩnh. Game không có máy chủ riêng, không có tài khoản và không cần biến môi trường.

## Cấu trúc mã

Vite, TypeScript thuần và [three.js](https://threejs.org). Không dùng framework giao diện hay thư viện vật lý.

```
index.html        khung trang, kiểu chữ, menu, hộp thoại
src/
  main.ts         vòng lặp chính, nối các phần lại với nhau
  constants.ts    mọi con số chỉnh được: sân, vật lý, cú đánh, ba đối thủ
  input.ts        bàn phím và chuột -> ý định (Intent)
  ai.ts           máy -> ý định (Intent)
  player.ts       chạy, chuẩn bị cú đánh, chạm bóng, sai số
  physics.ts      bóng bay, nảy, chạm lưới, tính cú đánh, số ngẫu nhiên có seed
  rules.ts        giao bóng, lỗi, điểm số, thắng thua
  scene.ts        ánh sáng, máy quay, dấu trên sân, vẽ từng khung hình
  arena.ts        sân trường, dán ảnh đã dựng sẵn
  characters.ts   nhân vật, vợt, quần áo
  stroke.ts       tư thế và động tác vung vợt
  effects.ts      vệt bóng, tia lửa, vòng nảy
  quality.ts      tự chọn mức đồ họa theo độ mượt
  audio.ts        phát tiếng đúng lúc
  synth.ts        tạo mọi âm thanh bằng code
  ui.ts           bảng điểm, chữ hướng dẫn, menu, bảng ?debug
  load.ts         đọc hình và mẫu 3D nhúng sẵn
  game.test.ts    kiểm thử
  assets/         hình, mẫu 3D, phông chữ
cong-cu/          script Python dựng hình ảnh, không cần khi chạy game
anh/              ảnh dùng trong README
CLAUDE.md         quy tắc và ghi chú cho người (hoặc AI) sửa mã
PROMPT-pickleball.md   yêu cầu ban đầu của game
```

## Cách game hoạt động

Dữ liệu chỉ đi một chiều:

```
input.ts ─┐
          ├─> player.ts ─> physics.ts ─> rules.ts ─> scene.ts, audio.ts, ui.ts
ai.ts ────┘
```

- **Người và máy như nhau.** `input.ts` và `ai.ts` cùng tạo ra một kiểu `Intent` gồm hướng chạy, điểm ngắm và hai nút chuột.
- **Bước cố định.** Mô phỏng chạy 240 bước mỗi giây, tách khỏi tốc độ khung hình, nên máy nhanh hay chậm thì bóng vẫn bay như nhau.
- **Lặp lại được.** Mọi ngẫu nhiên trong trận đi qua một hàm có seed. Cùng seed và cùng thao tác thì ra cùng kết quả.
- **Tách khỏi phần vẽ.** `physics`, `player`, `ai`, `rules` không dùng three.js nên kiểm thử được mà không cần trình duyệt.

Trạng thái trận chỉ đổi trong `rules.ts`:

```mermaid
stateDiagram-v2
  [*] --> menu
  menu --> serve: chọn đối thủ
  serve --> rally: giao bóng
  rally --> point: có lỗi
  point --> serve: chưa ai thắng
  point --> win: bạn đủ điểm
  point --> lose: máy đủ điểm
  win --> serve: chơi lại
  lose --> serve: chơi lại
  win --> menu
  lose --> menu
```

**Bóng.** Chịu trọng lực và lực cản tăng theo bình phương tốc độ, mất bớt tốc độ mỗi lần nảy. Va chạm xét theo cả đoạn đường vừa bay nên bóng nhanh không xuyên lưới. Game không mô phỏng độ xoáy.

**Cú đánh.** Game tính vận tốc để bóng rơi đúng điểm ngắm sau một khoảng thời gian tùy loại cú, nâng nhẹ đường bóng nếu sắp vướng lưới, rồi cộng sai số. Phần nâng này có giới hạn, nên bóng thấp đánh hết lực vẫn vướng lưới.

**Máy.** Chờ hết thời gian phản xạ, đoán đường bóng, chọn chỗ đón, chọn cú rồi bấm nút. Ba đối thủ chỉ khác nhau ở các con số trong `LEVELS`.

## Chỉnh số

Thêm `?debug` vào cuối địa chỉ để mở bảng chỉnh trực tiếp khi đang chơi, ví dụ https://dung-pickle-ball.vercel.app/?debug. Bảng có vật lý bóng, cú đánh, sai số, di chuyển và từng đối thủ.

Các số chỉnh ở đây mất khi tải lại trang. Muốn giữ thì bấm **Sao chép các số hiện tại**, sửa vào `C` và `LEVELS` trong `src/constants.ts`, rồi chạy `npm test`.

Vài số hay cần trong `src/constants.ts`. Các số trong `C` áp dụng cho cả bạn lẫn máy, còn `LEVELS` chỉ áp dụng cho đối thủ:

| Số | Hiện tại | Tăng lên thì |
| --- | --- | --- |
| `C.run` | 4,8 m/s | Cả hai bên chạy nhanh hơn |
| `C.reach` | 1,25 m | Với được bóng xa hơn |
| `C.assist` | 0,6 (từ 0 tới 1) | Cả hai bên ít sai số hơn và dễ đưa bóng qua lưới |
| `C.driveFast` | 0,46 giây | Cú đánh hết lực chậm lại |
| `C.popup` | 2 m/s | Bị ép thì bóng bổng hơn |
| `LEVELS[…].reaction` | 0,19 tới 0,34 giây | Đối thủ phản xạ chậm hơn |
| `LEVELS[…].error` | 1,6 tới 3,2 | Đối thủ đánh lệch nhiều hơn |
| `WIN.score` | 11 | Trận dài hơn |

## Kiểm thử

`npm test` chạy 23 bài kiểm tra trong khoảng 15 giây:

- **Vật lý:** độ nảy đúng chuẩn, bóng không xuyên lưới, cú đánh rơi gần điểm ngắm.
- **Điều khiển:** nhấn nhanh, giữ, chuột phải ra đúng cú; một lần bấm chỉ tính một cú.
- **Luật:** giao bóng, hai lần nảy, kitchen, chạm vạch, điều kiện thắng.
- **Đồ họa:** tự hạ và nâng mức hình.
- **Cân bằng:** cho máy đấu máy để chắc rằng mức khó hơn thật sự khó hơn, dink kiên nhẫn và đánh mạnh đúng lúc đều thắng được, còn lúc nào cũng đánh hết lực thì thua mức Khó.

## Dựng lại hình ảnh

Chỉ cần khi muốn đổi phong cảnh hoặc nhân vật. Hình đã dựng sẵn nằm trong `src/assets`.

**Phong cảnh** được dựng và tính sáng trước trong Blender, game chỉ dán ảnh lên nên máy yếu vẫn đẹp. Dựng lại toàn bộ mất khoảng một giờ.

```bash
pip install bpy OpenEXR numpy pillow
mkdir ra
python cong-cu/dung-may.py ra/may.exr <bề ngang> <số mẫu>
python cong-cu/dung-canh.py ra <tỉ lệ 0-1> <số mẫu> [tên lớp ...]
python cong-cu/dong-goi-canh.py ra src/assets/canh
```

Script cần phông Inter ở `/usr/share/fonts/opentype/inter` (trên Ubuntu cài gói `fonts-inter`). Thử trước với tỉ lệ và số mẫu nhỏ cho nhanh. Đổi hướng nắng thì phải sửa giống nhau ở `SUN` trong `src/arena.ts` và trong hai tệp `dung-may.py`, `dung-canh.py`.

**Nhân vật** dựng từ dữ liệu của MakeHuman, cần `numpy` và `pillow`:

```bash
python cong-cu/dung-nguoi.py <thư mục data của repo makehuman> <thư mục data của gói makehuman-data> <thư mục ra>
```

Màu áo, kính, kiểu tóc, dáng người, và việc mặc sơ mi hay áo phông của từng đối thủ nằm ở `RIVALS` trong `src/scene.ts`, sửa ở đó không phải dựng lại gì.

## Giới hạn hiện tại

- Chỉ có đánh đơn với máy. Chưa có đánh đôi và chơi qua mạng.
- Chỉ chơi được bằng chuột và bàn phím.
- Không lưu kết quả hay cài đặt giữa các lần mở.
- Chưa có độ xoáy và nhạc nền.
- Độ khó mới cân bằng bằng người chơi giả lập, chưa đo với người thật.
- Tòa nhà mô phỏng theo một ảnh trên vnuk.udn.vn. Phần sân, cây và dãy lớp học là phỏng đoán.

## Nguồn và giấy phép

| Phần | Nguồn | Giấy phép |
| --- | --- | --- |
| Cơ thể nhân vật | [MakeHuman](https://github.com/makehumancommunity/makehuman) | CC0 1.0 |
| Phông tiêu đề Kanit | [cadsondemak/kanit](https://github.com/cadsondemak/kanit) | SIL Open Font License 1.1 |
| Đồ họa 3D | [three.js](https://github.com/mrdoob/three.js) | MIT |
| Phong cảnh | Dựng bằng code trong Blender, xem `cong-cu/` | Của dự án này |
| Âm thanh | Tạo bằng code lúc chạy, xem `src/synth.ts` | Của dự án này |

Chi tiết ở [src/assets/NGUON.md](src/assets/NGUON.md). Mã nguồn của dự án chưa chọn giấy phép.
