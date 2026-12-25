# Pickleball 3D

Game pickleball 1v1 và 2v2, đấu với máy hoặc với bạn bè qua ID phòng, chơi ngay trên trình duyệt máy tính. Bối cảnh là sân trường VNUK (Đại học Đà Nẵng) mùa phượng nở.

**Chơi ngay: https://dung-pickle-ball.vercel.app** (không cần cài đặt, cần chuột và bàn phím)

![Trang chủ](anh/trang-chu.jpg)

## Mục lục

**Cho người chơi**
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Chế độ chơi](#chế-độ-chơi)
- [Chơi online với bạn bè](#chơi-online-với-bạn-bè)
- [Điều khiển](#điều-khiển)
- [Nhìn gì trên sân](#nhìn-gì-trên-sân)
- [Luật](#luật)
- [Các cú đánh](#các-cú-đánh)
- [Vì sao bóng bay lệch](#vì-sao-bóng-bay-lệch)
- [Chín nhân vật và skill](#chín-nhân-vật-và-skill)
- [Độ khó của máy](#độ-khó-của-máy)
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

1. Mở link, bấm **Đấu 1v1**, **Đấu với máy**, chọn nhân vật cho bạn, chọn đối thủ rồi chọn độ khó. Người mới nên chọn **Dễ**.
2. Bạn giao trước. Nhấn chuột trái một cái để giao an toàn.
3. Chạy bằng **WASD** tới vòng vàng, là chỗ bóng sắp nảy.
4. Rê chuột để chọn chỗ bóng rơi bên sân đối thủ.
5. Nhấn chuột ngay trước khi bóng tới tay. Nhân vật tự vung vợt khi bóng ngang tầm.
6. Khi ô skill bên trái màn hình sáng vàng, bấm **E** để ra chiêu.
7. Ai được 11 điểm trước và hơn đối thủ ít nhất 2 điểm thì thắng.

Năm pha đầu có chữ hướng dẫn ngay trên màn hình.

## Chế độ chơi

| | Đấu với máy | Đấu với người (ID phòng) |
| --- | --- | --- |
| **1v1** | Bạn đấu với một nhân vật do máy điều khiển | Hai người, mỗi người một máy tính |
| **2v2** | Bạn và một đồng đội máy đấu với hai đối thủ máy | Từ 2 tới 4 người, chỗ còn trống do máy đánh |

Chế độ nào cũng có trang chọn nhân vật, xem [chín nhân vật](#chín-nhân-vật-và-skill). Ai cũng chạy và đánh như nhau, chỉ khác nhau ở skill. Đấu với máy thì chọn thêm [độ khó](#độ-khó-của-máy). Không thích skill thì tắt được, lúc đó mọi nhân vật giống hệt nhau.

![Đánh đôi](anh/danh-doi.jpg)

## Chơi online với bạn bè

![Phòng chơi](anh/phong-online.jpg)

**Người mở phòng**
1. Bấm **Đấu 1v1** hoặc **Đấu 2v2**, rồi **Đấu với người**, chọn nhân vật.
2. Bấm **Tạo phòng mới** và gửi ID 6 số hiện ra cho bạn bè.
3. Khi bạn bè đã vào, bấm **Bắt đầu**.

**Người vào phòng**
1. Bấm **Đấu 1v1** hoặc **Đấu 2v2** (chọn cái nào cũng được, chế độ do chủ phòng quyết), rồi **Đấu với người**, chọn nhân vật.
2. Nhập ID rồi bấm **Vào phòng**.

**Nên biết**
- Ở 2v2, bấm vào chỗ đang do máy giữ để đổi chỗ. Hai ô xanh là một đội, hai ô đỏ là đội kia.
- Nhiều người chọn cùng một nhân vật được. Trong phòng, bấm vào ô của mình để đổi nhân vật.
- Chủ phòng quyết bật hay tắt skill và độ khó của máy (ở 2v2), cả phòng cùng thấy.
- Trận chạy trên máy của chủ phòng. Chủ phòng phải để tab game mở và đang hiện; chủ phòng thoát thì phòng đóng.
- Chỉ chủ phòng tạm dừng được, bấm **Chơi lại** được và đưa cả phòng về màn chờ được.
- Khách thoát giữa trận thì máy đánh thay. ID còn dùng được, nên khách vào lại được.
- Mọi người phải chạy cùng một bản game. Game báo khác bản thì cả hai bấm `Ctrl + F5`.
- Góc dưới bên trái của người vào phòng có số **Trễ mạng**. Dưới 150 ms là chơi tốt, trên 300 ms thì cú đánh của người khác tới muộn thấy rõ.
- Hai máy nối thẳng với nhau, nên mạng trường học hoặc công ty có thể chặn. Khi đó hãy thử mạng khác, ví dụ phát wifi từ điện thoại.

## Điều khiển

| Nút | Tác dụng |
| --- | --- |
| `W` `A` `S` `D` hoặc phím mũi tên | Chạy |
| Di chuột | Ngắm chỗ bóng rơi bên sân đối thủ |
| Nhấn nhanh chuột trái (dưới 0,15 giây) | Dink: thả bóng ngắn, sát lưới |
| Giữ chuột trái rồi thả | Đánh mạnh. Giữ 0,8 giây là đủ lực |
| Nhấn chuột phải | Lốp: đưa bóng cao qua đầu |
| Nhấn hoặc giữ chuột trái khi tới lượt giao | Giao an toàn, hoặc giao mạnh |
| `E` | Dùng skill của nhân vật |
| Bấm chuột khi vừa hết pha | Bỏ qua thời gian chờ |
| `Esc` | Tạm dừng. Chuyển sang tab khác game cũng tự dừng |
| `M` | Bật, tắt tiếng |
| Mũi tên và `Enter` | Chọn nút trong menu |

## Nhìn gì trên sân

![Đang chơi](anh/trong-tran.jpg)

| Dấu hiệu | Ý nghĩa |
| --- | --- |
| Vòng vàng bên sân bạn | Chỗ bóng sẽ nảy, và bóng này là của bạn. Vòng khép nhỏ dần theo lúc bóng rơi |
| Vòng xanh dương nhạt bên sân bạn (2v2) | Chỗ bóng sẽ nảy, nhưng để đồng đội đánh |
| Vòng đỏ bên sân bạn | Bóng sẽ ra ngoài, cứ để bóng đi là được điểm |
| Bia cam bên sân đối thủ | Chỗ bạn đang ngắm |
| Bia xanh lá bên sân đối thủ | Bạn đang ngắm vào kitchen, hợp để dink |
| Vòng trắng quanh chân | Tầm với của vợt. Chuyển xanh khi đánh được bóng |
| Vạch kitchen sáng vàng | Chân bạn đang trong kitchen, chưa được đánh bóng chưa nảy |
| Thanh cạnh nhân vật | Lực đang giữ |
| Chữ cạnh nhân vật sau cú đánh | Lý do chính khiến cú đó kém chính xác |
| Chấm vàng trên bảng điểm | Bên đang giao bóng |
| Ô có chữ E bên trái màn hình | Skill của bạn: đang hồi còn mấy giây, dùng được, hoặc đang có tác dụng |
| Hào quang vàng, cam, xanh quanh người | Đang được skill tăng sức |
| Hào quang tím quanh người | Đang bị skill làm yếu đi |
| Hình nhỏ bay cạnh người | Tác dụng nào đang có: gà chọi, nước thánh, thịt chó, tiền, x2, con gacha |
| Mây đen trên đầu | Đang suy sụp, chưa vung vợt được |
| Tiền rải trên sân | Bên đó đang trơn, khó dừng và khó đổi hướng |

## Luật

**Sân** rộng 6,1 m, dài 13,41 m. Lưới cao 91,4 cm ở hai bên và 86,4 cm ở giữa. **Kitchen** là vùng xanh nhạt sâu 2,13 m ở mỗi bên lưới.

**Giao bóng**
- Bạn giao quả đầu trận. Sau đó ai thắng pha thì giao pha kế.
- Điểm của người giao là số chẵn thì đứng bên phải, số lẻ thì đứng bên trái.
- Bóng phải rơi vào ô chéo và không được chạm kitchen hay vạch kitchen.
- Bóng chạm lưới mà vẫn vào đúng ô thì chơi tiếp.

**Giao bóng 2v2**
- Điểm đội giao là số chẵn thì người đứng bên phải giao, số lẻ thì người đứng bên trái giao.
- Đội đang giao mà ghi điểm thì hai người đổi ô cho nhau, nên vẫn người cũ giao tiếp.
- Chỉ người đứng chéo ô với người giao mới được đỡ cú giao. Sau đó ai trong đội đánh cũng được, không cần thay phiên.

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

## Chín nhân vật và skill

![Trang chọn nhân vật](anh/chon-nhan-vat.jpg)

Chín nhân vật có chỉ số y như nhau. Mỗi người có một skill riêng, bấm `E` để dùng. Skill càng mạnh thì hồi càng lâu.

**Trang chọn nhân vật** có chân dung cả chín người. Rê chuột hoặc dùng phím mũi tên để xem chú thích, skill và dáng người, bấm hoặc `Enter` để chọn. Hàng ô phía trên là các chỗ trong trận: bạn, đồng đội, đối thủ. Bấm vào ô nào thì chọn lại người cho ô đó. Nhiều chỗ chọn cùng một người được, còn ô **?** thì chọn ngẫu nhiên.

| Nhân vật | Chú thích trong game | Skill | Tác dụng | Hồi chiêu |
| --- | --- | --- | --- | --- |
| **Phú Bình Định** | Gáy to, đánh gà | Hùng kê quyền | Bài võ gà chọi của đất võ Bình Định. Trong 10 giây, cú đánh mạnh của cả đội bay nhanh hơn 25% và sai số còn một nửa | 57 giây |
| **Lộc Vua Gacha** | Gacha đến chết | Gacha đến chết | Bấm điện thoại quay ngẫu nhiên một con 3, 4 hoặc 5 sao, sao càng cao càng mạnh. Xem [các con trong máy gacha](#các-con-trong-máy-gacha) | 35 giây |
| **Six Cau** (trùm thịt chó) | Tâm theo thánh, mồm theo chó | Nước thánh, thịt chó | Trong 8 giây, nước thánh giúp cả đội mình chạy nhanh hơn 6%, sai số còn 65%; thịt chó làm cả đội bên kia chạy chậm còn 90%, sai số gấp 1,3 lần | 54 giây |
| **ThinCao** (ThinOSU) | Tôi cằm nhọn 1 mình | Sương mù | Sương phủ kín lưới 8 giây. Đối thủ không thấy bóng cho tới khi bóng bay ra khỏi sương | 72 giây |
| **dungGay** | Chủ nhân Trò chơi ngàn năm | Trò chơi ngàn năm | Chạy nhanh hơn 35% và gần như không đánh lệch trong 10 giây. Hết giờ giữa pha thì còn giữ tới hết pha | 60 giây |
| **Trùm blame** | Hay chửi nhau khi cay vì thua game | Chửi cho suy sụp | Cả đội bên kia mất cú đang chuẩn bị, 1 giây không vung vợt được và chỉ còn 45% tốc độ chạy | 58 giây |
| **Tee** | Đại gia vung tiền như rác | Vung tiền như rác | Rải tiền kín sân bên kia 10 giây. Đối thủ trượt chân, độ bám còn 55%, sai số gấp 1,4 lần | 45 giây |
| **Lí Thông** | Mưu hèn kế bẩn | Lừa vào hang | Dụ một đối thủ vào hang đấu tay đôi trong một pha. Trong hang họ chạy chậm còn 68% và sai số gấp 1,9 lần | 50 giây |
| **Chủ group Discord** | Hay ăn hôi | Ăn hôi | Gọi cả group vào ăn hôi: đội mình thắng pha đó thì được 2 điểm. Thua thì mất lượt, bên kia vẫn được 1 điểm | 36 giây |

| | |
| --- | --- |
| ![Hùng kê quyền](anh/skill-hung-ke.jpg) | ![Quay gacha ra Rimuru](anh/skill-gacha.jpg) |
| ![Nước thánh, thịt chó](anh/skill-nuoc-thanh.jpg) | ![Sương mù](anh/skill-suong-mu.jpg) |
| ![Trò chơi ngàn năm](anh/skill-ngan-nam.jpg) | ![Chửi cho suy sụp](anh/skill-chui.jpg) |
| ![Vung tiền như rác](anh/skill-tien.jpg) | ![Lừa vào hang](anh/skill-hang.jpg) |
| ![Ăn hôi](anh/skill-an-hoi.jpg) | ![Đấu tay đôi trong hang](anh/trong-hang.jpg) |

### Các con trong máy gacha

| | Con | Sao | Cơ hội | Tác dụng |
| --- | --- | --- | --- | --- |
| <img src="src/assets/gacha/ga-con.svg" width="56" alt=""> | Gà con | 3 sao | 20% | Lộc chạy nhanh hơn 15% |
| <img src="src/assets/gacha/meo-muop.svg" width="56" alt=""> | Mèo mướp | 3 sao | 20% | Lộc đánh chuẩn hơn, sai số còn 55% |
| <img src="src/assets/gacha/oc-sen.svg" width="56" alt=""> | Ốc sên | 3 sao | 20% | Cả đội bên kia chạy chậm còn 86% |
| <img src="src/assets/gacha/cao-lua.svg" width="56" alt=""> | Cáo lửa | 4 sao | 15% | Lộc chạy nhanh hơn 28%, sai số còn 30% |
| <img src="src/assets/gacha/cu-tuyet.svg" width="56" alt=""> | Cú tuyết | 4 sao | 15% | Cả đội bên kia chạy chậm còn 75%, sai số gấp 1,7 lần |
| <img src="src/assets/gacha/rimuru.svg" width="56" alt=""> | Rimuru | 5 sao | 10% | Quay ngược thời gian về đầu pha. Vừa mất điểm thì điểm đó được trả lại |

- **Bảo hiểm:** trượt 5 sao ba lần liền thì lần thứ tư chắc chắn ra Rimuru. Ô skill hiện đã trượt mấy lần. Tính cả bảo hiểm thì trung bình khoảng 3,4 lần quay ra một Rimuru.
- **Ánh sáng quanh điện thoại** báo trước số sao ngay trước khi thẻ lật: xanh là 3 sao, tím là 4 sao, vàng là 5 sao.
- Con 3 sao và 4 sao có tác dụng 10 giây, tính lúc bóng đang đánh. Hết giờ giữa pha thì còn giữ tới hết pha. Con đó bay cạnh người đang chịu tác dụng.
- Quay ra con mới khi con cũ còn tác dụng lên cùng một người thì con mới thay con cũ.

![Cáo lửa bay theo Lộc](anh/gacha-cao-lua.jpg)

**Khi nào dùng được**
- **Lừa vào hang** và **Ăn hôi** ra chiêu ở đầu pha, trước khi giao bóng. Bấm giữa pha thì game giữ lệnh tới pha sau. Với hang ở 2v2, rê dấu ngắm về phía đối thủ nào thì bắt người đó. Trong lúc đấu tay đôi, hai người còn lại đứng ngoài.
- **Gacha** quay được khi bóng đang đánh, hoặc khi vừa mất điểm cho tới lúc pha sau bắt đầu. Ra Rimuru khi đang đánh thì đánh lại pha đó, ra khi vừa mất điểm thì lấy lại điểm.
- **Chửi cho suy sụp** chỉ dùng được khi bóng đang đánh. Hợp nhất là lúc bóng đang bay sang sân bên kia.
- **Các skill còn lại** dùng lúc nào cũng được. Thời gian tác dụng chỉ trôi khi bóng đang đánh. Hết giờ giữa pha thì còn giữ tới hết pha, trừ sương mù.

**Hồi chiêu**
- Đầu trận, mọi skill đã hồi sẵn một nửa.
- Cầm bóng không giao quá 3 giây thì skill ngừng hồi, để không ai câu giờ.
- Lúc ra chiêu cả sân đứng yên, nên không ai mất điểm vì cảnh diễn.

**Bật, tắt skill** ở màn chọn độ khó, trong **Cài đặt** (cả lúc đang tạm dừng, có tác dụng ngay), hoặc trong phòng. Chơi online thì chủ phòng chỉnh.

## Độ khó của máy

Độ khó chỉ áp dụng cho người do máy điều khiển, nhân vật nào cũng vậy:

| | Dễ | Vừa | Khó |
| --- | --- | --- | --- |
| Lối chơi | Chạy chậm, hay đánh hỏng | Đỡ dai, thỉnh thoảng mới nhắm chỗ trống | Lên lưới chờ đập, luôn tìm chỗ trống |
| Phản xạ | 0,34 giây | 0,26 giây | 0,19 giây |
| Tốc độ chạy so với bạn | 74% | 100% | 100% |
| Sai số so với bạn | 3,2 lần | 2,1 lần | 1,6 lần |
| Đoán bài của bạn | Hầu như không | Có | Có |
| Điểm yếu | Chạy chậm, hay nhìn nhầm chỗ bóng rơi | Hay lốp nên cho bạn cơ hội đập | Hay áp lưới nên có thể bị lốp qua đầu |

Máy dùng cùng cách điều khiển và cùng luật vật lý với bạn: cũng phải chạy, ngắm, giữ nút, bấm skill, và cũng phạm lỗi kitchen.

Tỉ lệ thắng từng pha ở 1v1 khi tắt skill, đo bằng người chơi giả lập nên chỉ để tham khảo:

| Người chơi | Dễ | Vừa | Khó |
| --- | --- | --- | --- |
| Mới chơi | khoảng 40% | khoảng 15% | khoảng 10% |
| Trung bình | 90% | 55% | 20% |
| Giỏi | gần 100% | 95% | 55% |

## Mẹo để thắng

- **Đánh xong thì về giữa sân ngay.** Tới sớm và đứng vững thì cú sau chính xác hơn nhiều.
- **Thấy vòng đỏ thì đừng đánh.** Chạm vào bóng sắp ra ngoài là cứu điểm cho đối thủ.
- **Dink cho tới khi đối thủ trả bổng, rồi mới đập.** Máy dink lâu cũng mất kiên nhẫn và đánh ẩu dần.
- **Đừng lúc nào cũng giữ hết lực.** Lối chơi đó thua máy mức Khó.
- **2v2: giữ nửa sân của mình.** Vòng xanh dương nhạt là bóng của đồng đội, cứ lo về chỗ.
- **Đổi góc liên tục.** Máy từ mức Vừa trở lên nhớ nếu bạn cứ đánh sâu vào góc, rồi đón trước.
- **Để dành skill cho điểm quan trọng.** Khi ô skill của Lộc báo lần này chắc 5 sao thì giữ lại, chờ mất một điểm đáng giá rồi hãy quay.
- **Phú thì đánh mạnh, Tee thì đổi góc.** Hùng kê quyền chỉ làm nhanh cú đánh mạnh. Còn đối thủ đang giẫm lên tiền thì rất khó quay đầu.
- **Chủ group thì gọi ăn hôi lúc đối thủ vừa dùng hết skill.** Thua pha đó là phí một lượt.
- **Gặp sương mù thì lùi về giữa sân.** Bóng ló ra khỏi sương vẫn còn đủ thời gian để đỡ.
- **Dừng hẳn trước vạch kitchen rồi mới vô-lê.** Nhân vật có đà, buông phím vẫn trượt thêm một đoạn.

## Cài đặt và xử lý trục trặc

Nút **Cài đặt** có ở trang chủ và lúc tạm dừng.

- **Âm thanh:** bật hoặc tắt.
- **Skill:** bật hoặc tắt.
- **Đồ họa:** Tự động, Cao, Vừa, Thấp, Rất thấp. Chế độ Tự động hạ hình khi máy chậm và nâng lại khi chạy mượt.

| Trục trặc | Cách xử lý |
| --- | --- |
| Game giật, mờ, hoặc trang chủ báo không dùng card đồ họa | Trong Chrome hoặc Edge, vào Cài đặt > Hệ thống, bật "tăng tốc đồ họa", rồi mở lại trình duyệt |
| Vẫn giật | Đặt Đồ họa thành Thấp hoặc Rất thấp, đóng bớt tab |
| Báo không mở được đồ họa 3D | Cập nhật trình duyệt và bật tăng tốc đồ họa như trên |
| Không có tiếng | Bấm vào trang một lần, vì trình duyệt chỉ cho phát tiếng sau lần bấm đầu. Sau đó thử phím `M` |
| Mở trên điện thoại không chơi được | Game chưa hỗ trợ cảm ứng |
| Không tìm thấy phòng | Kiểm tra lại ID. Chủ phòng phải còn mở phòng |
| Không nối được tới chủ phòng | Mạng của một trong hai máy chặn kết nối thẳng. Thử mạng khác |
| Người vào phòng thấy lag, Trễ mạng cao | Hai bên dùng wifi gần bộ phát hoặc cắm dây, tắt tải tệp và xem phim, rồi vào lại phòng. Đang dùng 4G thì thử wifi |
| Người vào phòng thấy lag, Trễ mạng thấp | Máy đó vẽ không kịp. Bật tăng tốc đồ họa hoặc hạ Đồ họa như trên |
| Bản game của hai máy khác nhau | Cả hai bấm `Ctrl + F5` |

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

`npm run build` gộp cả hình, chữ, mã vào đúng một tệp `dist/index.html` nặng khoảng 9,6 MB. Gửi riêng tệp đó cho bạn bè, bấm đúp là chơi được. Đấu với máy thì không cần mạng.

## Đưa lên web

Kho này đã nối với [Vercel](https://vercel.com). Mỗi lần đẩy mã lên nhánh `main`, Vercel tự dựng và cập nhật https://dung-pickle-ball.vercel.app. Không cần tệp cấu hình vì Vercel tự nhận ra Vite.

Muốn đặt ở nơi khác thì chỉ cần tải `dist/index.html` lên bất kỳ chỗ nào chứa được trang tĩnh. Game không có máy chủ riêng, không có tài khoản và không cần biến môi trường. Chơi online dùng máy chủ công cộng miễn phí của [PeerJS](https://peerjs.com) để hai máy tìm thấy nhau; dịch vụ này ngừng thì chỉ phần online không dùng được.

## Cấu trúc mã

Vite, TypeScript thuần, [three.js](https://threejs.org) và [PeerJS](https://peerjs.com) cho phần online. Không dùng framework giao diện hay thư viện vật lý.

```
index.html        khung trang, kiểu chữ, menu, hộp thoại
src/
  main.ts         vòng lặp chính, nối các phần lại với nhau
  constants.ts    mọi con số chỉnh được: sân, vật lý, cú đánh, độ khó, nhân vật, skill
  input.ts        bàn phím và chuột -> ý định (Intent)
  ai.ts           máy -> ý định (Intent)
  player.ts       chạy, chuẩn bị cú đánh, chạm bóng, sai số
  physics.ts      bóng bay, nảy, chạm lưới, tính cú đánh, số ngẫu nhiên có seed
  rules.ts        giao bóng, lỗi, điểm số, thắng thua, ra chiêu
  skills.ts       khi nào dùng được skill, tác dụng, hồi chiêu
  online.ts       trận qua mạng: gửi gì, đoán trước ra sao, chỗ ngồi trong phòng
  net.ts          tạo phòng, vào phòng, truyền dữ liệu (PeerJS)
  scene.ts        ánh sáng, máy quay, dấu trên sân, vẽ từng khung hình
  arena.ts        sân trường, dán ảnh đã dựng sẵn
  characters.ts   nhân vật, vợt, quần áo
  stroke.ts       tư thế và động tác vung vợt
  effects.ts      vệt bóng, tia lửa, vòng nảy
  magic.ts        cảnh của skill: hang, sương mù, hào quang, tiền, hồn gà
  marks.ts        mỗi tác dụng có hình và hào quang gì
  pets.ts         hình các con gacha
  quality.ts      tự chọn mức đồ họa theo độ mượt
  audio.ts        phát tiếng đúng lúc
  synth.ts        tạo mọi âm thanh bằng code
  ui.ts           bảng điểm, chữ hướng dẫn, menu, bảng ?debug
  load.ts         đọc hình và mẫu 3D nhúng sẵn
  game.test.ts    kiểm thử luật, vật lý, máy, cân bằng
  online.test.ts  kiểm thử trận qua mạng có độ trễ
  assets/         hình, mẫu 3D, phông chữ
cong-cu/          script dựng hình ảnh, không cần khi chạy game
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

- **Người, máy và bạn bè như nhau.** `input.ts`, `ai.ts` và dữ liệu từ mạng cùng tạo ra một kiểu `Intent` gồm hướng chạy, điểm ngắm, hai nút chuột và nút skill.
- **Bước cố định.** Mô phỏng chạy 240 bước mỗi giây, tách khỏi tốc độ khung hình, nên máy nhanh hay chậm thì bóng vẫn bay như nhau.
- **Lặp lại được.** Mọi ngẫu nhiên trong trận đi qua một hàm có seed. Cùng seed và cùng thao tác thì ra cùng kết quả.
- **Tách khỏi phần vẽ.** `physics`, `player`, `ai`, `skills`, `rules` không dùng three.js nên kiểm thử được mà không cần trình duyệt.

Trạng thái trận chỉ đổi trong `rules.ts`:

```mermaid
stateDiagram-v2
  [*] --> menu
  menu --> serve: chọn xong
  serve --> rally: giao bóng
  rally --> point: có lỗi
  point --> serve: chưa ai thắng
  serve --> skill: ra chiêu
  rally --> skill: ra chiêu
  point --> skill: ra chiêu
  skill --> serve: đánh lại pha hoặc pha mới
  skill --> rally: đánh tiếp
  point --> win: bạn đủ điểm
  point --> lose: máy đủ điểm
  win --> serve: chơi lại
  lose --> serve: chơi lại
  win --> menu
  lose --> menu
```

**Bóng.** Chịu trọng lực và lực cản tăng theo bình phương tốc độ, mất bớt tốc độ mỗi lần nảy. Va chạm xét theo cả đoạn đường vừa bay nên bóng nhanh không xuyên lưới. Game không mô phỏng độ xoáy.

**Cú đánh.** Game tính vận tốc để bóng rơi đúng điểm ngắm sau một khoảng thời gian tùy loại cú, nâng nhẹ đường bóng nếu sắp vướng lưới, rồi cộng sai số. Phần nâng này có giới hạn, nên bóng thấp đánh hết lực vẫn vướng lưới.

**Máy.** Chờ hết thời gian phản xạ, đoán đường bóng, chọn chỗ đón, chọn cú rồi bấm nút. Các mức khó chỉ khác nhau ở các con số trong `LEVELS`. Ở 2v2, hai người cùng đội chia bóng theo ai tới chỗ đón dễ hơn (`claim` trong `ai.ts`).

**Skill.** Mỗi skill là một dòng số trong `SKILLS`, mỗi tác dụng lên người là một dòng trong `EFFECTS`. Ra chiêu thì trận sang trạng thái `skill`, cả sân đứng yên cho tới hết cảnh. Các con gacha là các dòng số trong `PULLS`, quay bằng hàm ngẫu nhiên có seed nên hai máy online ra cùng một con. Rimuru cần dựng lại pha bóng, nên game giữ lại tỉ số và người giao của pha đang đánh lẫn pha vừa xong để dựng lại đúng pha đó; đoạn tua ngược trên màn hình là phát lại vị trí đã ghi.

**Online.** Trình duyệt của chủ phòng chạy trận thật. Khách gửi `Intent` lên và nhận trạng thái trận về 30 lần mỗi giây. Vì mô phỏng lặp lại được, máy khách chạy tiếp từ trạng thái vừa nhận tới hiện tại bằng đúng bộ luật đó, nên khách bấm là thấy nhân vật mình chạy và đánh ngay dù mạng trễ. Cú đánh của người khác thì phải chờ tin mới biết, nên máy khách vẽ họ trễ đúng bằng độ trễ mạng, và cho bóng chạy chậm lại một chút khi bay về phía họ, nhanh lên một chút khi bay về phía mình. Nhờ vậy bóng không nhảy chỗ. Người chơi nào cũng thấy mình ở nửa sân gần: `seenFrom` trong `online.ts` xoay trận theo chỗ ngồi.

## Chỉnh số

Thêm `?debug` vào cuối địa chỉ để mở bảng chỉnh trực tiếp khi đang chơi, ví dụ https://dung-pickle-ball.vercel.app/?debug. Bảng có vật lý bóng, cú đánh, sai số, di chuyển, từng mức khó, thời gian hồi của từng skill và cơ hội ra của từng con gacha.

Các số chỉnh ở đây mất khi tải lại trang. Muốn giữ thì bấm **Sao chép các số hiện tại**, sửa vào `C`, `LEVELS`, `SKILLS` và `PULLS` trong `src/constants.ts`, rồi chạy `npm test`.

Vài số hay cần trong `src/constants.ts`. Các số trong `C` áp dụng cho cả bạn lẫn máy, còn `LEVELS` chỉ áp dụng cho người do máy điều khiển:

| Số | Hiện tại | Tăng lên thì |
| --- | --- | --- |
| `C.run` | 4,8 m/s | Cả hai bên chạy nhanh hơn |
| `C.reach` | 1,25 m | Với được bóng xa hơn |
| `C.assist` | 0,6 (từ 0 tới 1) | Cả hai bên ít sai số hơn và dễ đưa bóng qua lưới |
| `C.driveFast` | 0,46 giây | Cú đánh hết lực chậm lại |
| `C.popup` | 2 m/s | Bị ép thì bóng bổng hơn |
| `LEVELS[…].reaction` | 0,19 tới 0,34 giây | Đối thủ phản xạ chậm hơn |
| `LEVELS[…].error` | 1,6 tới 3,2 | Đối thủ đánh lệch nhiều hơn |
| `SKILLS.….cool` | 35 tới 72 giây | Skill hồi lâu hơn |
| `SKILLS.….last` | tùy skill | Tác dụng lâu hơn |
| `EFFECTS.…` | tùy tác dụng | `speed`: chạy nhanh hơn. `error`: đánh lệch hơn. `grip`: bám chân hơn. `pace`: cú đánh mạnh bay chậm hơn |
| `LOOT` | 2 | Ăn hôi được nhiều điểm hơn |
| `PULLS[…].rate` | tổng là 100 | Con đó dễ ra hơn |
| `PITY` | 4 | Lâu được bảo hiểm 5 sao hơn |
| `WIN.score` | 11 | Trận dài hơn |

Chơi online thì mọi người phải dùng cùng một bộ số. Đổi số rồi đưa lên web thì tăng `VERSION` trong `src/net.ts`, để người còn mở bản cũ được nhắc tải lại.

## Kiểm thử

`npm test` chạy 48 bài kiểm tra trong khoảng 20 giây:

- **Vật lý:** độ nảy đúng chuẩn, bóng không xuyên lưới, cú đánh rơi gần điểm ngắm.
- **Điều khiển:** nhấn nhanh, giữ, chuột phải ra đúng cú; một lần bấm chỉ tính một cú.
- **Luật:** giao bóng, hai lần nảy, kitchen, chạm vạch, điều kiện thắng.
- **2v2:** thứ tự giao và đỡ, chia bóng, trận nào cũng kết thúc.
- **Skill:** từng skill có đúng tác dụng, hồi xong mới dùng lại được, tắt thì không ai dùng được, gacha ra đúng tỉ lệ, đúng bảo hiểm, Rimuru trả đúng điểm và người giao.
- **Online:** khách ở mọi chỗ đánh được khi mạng trễ 60 ms mỗi chiều, bóng không nhảy chỗ, hai bên khớp tỉ số, mạng khựng xong thì hết trễ, gói dữ liệu hỏng bị loại, chọn trùng nhân vật, đổi chỗ, rời phòng, khách ra chiêu thì hai bên vẫn khớp.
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

Bộ đồ, màu áo, kính, kiểu tóc và dáng người của từng nhân vật nằm ở `LOOKS` trong `src/characters.ts`, sửa ở đó không phải dựng lại mẫu 3D. Sửa xong thì chụp lại chân dung ở trang chọn nhân vật, cần [Playwright](https://playwright.dev):

```bash
npm run dev -- --port 5198       # để nguyên cửa sổ này
node cong-cu/chan-dung.cjs       # chạy ở cửa sổ khác
```

## Giới hạn hiện tại

- Chơi online phụ thuộc máy chủ công cộng của PeerJS và kết nối thẳng giữa các máy, nên có mạng sẽ không vào được phòng. Không có danh sách phòng hay ghép người lạ.
- Chỉ chơi được bằng chuột và bàn phím.
- Không lưu kết quả hay cài đặt giữa các lần mở.
- Chưa có độ xoáy và nhạc nền.
- Độ khó và thời gian hồi chiêu mới cân bằng bằng máy đấu máy, chưa đo với người thật.
- Tòa nhà mô phỏng theo một ảnh trên vnuk.udn.vn. Phần sân, cây và dãy lớp học là phỏng đoán.

## Nguồn và giấy phép

| Phần | Nguồn | Giấy phép |
| --- | --- | --- |
| Cơ thể nhân vật | [MakeHuman](https://github.com/makehumancommunity/makehuman) | CC0 1.0 |
| Phông tiêu đề Kanit | [cadsondemak/kanit](https://github.com/cadsondemak/kanit) | SIL Open Font License 1.1 |
| Chơi online | [PeerJS](https://github.com/peers/peerjs) | MIT |
| Đồ họa 3D | [three.js](https://github.com/mrdoob/three.js) | MIT |
| Phong cảnh | Dựng bằng code trong Blender, xem `cong-cu/` | Của dự án này |
| Âm thanh | Tạo bằng code lúc chạy, xem `src/synth.ts` | Của dự án này |

Chi tiết ở [src/assets/NGUON.md](src/assets/NGUON.md). Mã nguồn của dự án chưa chọn giấy phép.
