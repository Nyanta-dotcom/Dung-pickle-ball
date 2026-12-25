export const STEP = 1 / 240;
export const MAX_DELTA = 0.1;

export const COURT = { halfW: 3.05, halfL: 6.705, kitchen: 2.13, netSide: 0.914, netMid: 0.864, netHalfW: 3.35 };
export const BALL_R = 0.037; // nặng 0,024 kg, khối lượng đã nằm trong hệ số cản
export const FOOT_R = 0.16; // vòng tròn chân trên mặt sân

/** Số chỉnh được lúc chạy qua bảng ?debug. */
export const C = {
  gravity: 9.81,
  drag: 0.05, // 1/m, gia tốc cản = drag * |v| * v
  bounce: 0.69,
  grip: 0.8, // phần tốc độ ngang còn lại sau khi nảy

  run: 4.8, // m/s
  accel: 24, // m/s^2
  brake: 15, // m/s^2, nhỏ thì trượt dài, dễ trượt vào kitchen
  chargeRun: 0.6, // lần tốc độ chạy khi đang giữ đủ lực
  reach: 1.25, // mét, tầm với tính từ thân

  // Giây bay cho quãng chuẩn FLIGHT_DIST; xa hơn thì bay lâu hơn.
  dinkTime: 0.92,
  driveSlow: 1.0, // giữ chuột ngắn nhất
  driveFast: 0.46, // giữ đủ 0,8 giây
  lobTime: 1.75,

  assist: 0.6, // 0-1, giảm sai số và kéo dài thời gian bay để qua lưới
  stretch: 0.38, // trợ lực 1 được kéo dài thời gian bay thêm tối đa chừng này
  errorDink: 0.034, // radian, độ lệch cơ bản
  errorDrive: 0.022,
  errorLob: 0.036,
  errorServe: 1.6, // giao hết lực làm sai số tăng thêm bấy nhiêu lần
  errorTiming: 1.4, // vung sớm hoặc muộn làm sai số tăng thêm bấy nhiêu lần
  errorReach: 1.4,
  errorRun: 1,
  errorFast: 1.6, // bóng tới càng nhanh càng khó trả chắc
  popup: 2, // m/s, đánh lúc bị ép thì bóng bổng lên bấy nhiêu, thành cơ hội cho đối thủ
};

export const FLIGHT_DIST = { dink: 4.3, drive: 10, lob: 9 };
export const TAP = 0.15; // giây, nhấn nhanh hơn là dink
export const CHARGE = 0.8; // giây giữ chuột để đạt lực tối đa
export const ARMED = 0.4; // giây cú đánh còn sẵn sàng sau khi thả nút
export const HIT_Y = { min: 0.05, max: 2.35 }; // tầm cao với tới bóng
export const NET_CLEAR = 0.05; // khoảng hở mà trợ lực nhắm qua mép lưới
export const HOME = { back: 6.9, net: COURT.kitchen + FOOT_R + 0.12 };
export const LINE = 0.05; // bề rộng vạch
/** Giao bóng: chỗ đứng, chỗ cầm bóng so với thân, giây từ lúc thả nút tới lúc chạm bóng, lực khi chỉ nhấn nhanh. */
export const SERVE = { x: 1.1, back: COURT.halfL + 0.4, receiveX: 1.6, ball: { x: 0.34, y: 0.85, z: 0.5 }, toss: 0.36, power: 0.25, wait: 0.35 };
export const SLIDE = 0.4; // giây sau cú vô-lê mà chân vẫn không được chạm kitchen
export const POINT = { time: 2, walk: 0.6 }; // nghỉ giữa hai pha, và lúc bắt đầu đi về chỗ (từ đó bấm chuột để bỏ qua)
export const WIN = { score: 11, lead: 2 };

export type Level = {
  name: string;
  about: string;
  reaction: number; // giây
  speed: number; // lần tốc độ chạy của người chơi
  error: number; // lần sai số của người chơi
  timing: number; // giây, vung lệch nhịp tối đa
  dink: number; // 0-1, thích dink hay đánh mạnh
  lob: number; // 0-1, hay lốp
  net: number; // 0-1, hay theo lên lưới
  power: number; // 0-1, thường giữ lực tới đâu
  serve: number; // 0-1, lực giao bóng
  place: number; // 0-1, hay đánh vào chỗ trống tới mức nào
  read: number; // 0-1, đoán góc mà người chơi hay đánh
  eye: number; // mét, nhìn nhầm chỗ bóng rơi tối đa
  feet: number; // mét, đứng lấn về phía kitchen tối đa khi vô-lê
  patience: number; // số cú trong pha trước khi bắt đầu nôn nóng
};
/** Sức của máy. Nhân vật nào cũng như nhau, chỉ độ khó mới làm máy đánh hay hơn hay dở hơn. */
export const LEVELS: Level[] = [
  { name: 'Dễ', about: 'Máy chạy chậm và hay đánh hỏng.', reaction: 0.34, speed: 0.74, error: 3.2, timing: 0.28, dink: 0.35, lob: 0.1, net: 0.5, power: 0.3, serve: 0.25, place: 0.15, read: 0.1, eye: 0.45, feet: 0.35, patience: 6 },
  { name: 'Vừa', about: 'Máy đỡ dai, thỉnh thoảng mới nhắm chỗ trống.', reaction: 0.26, speed: 1, error: 2.1, timing: 0.18, dink: 0.4, lob: 0.2, net: 0.5, power: 0.4, serve: 0.45, place: 0.4, read: 0.9, eye: 0.25, feet: 0.2, patience: 10 },
  { name: 'Khó', about: 'Máy phản xạ nhanh, lên lưới chờ đập và luôn tìm chỗ trống.', reaction: 0.19, speed: 1, error: 1.6, timing: 0.14, dink: 0.6, lob: 0.1, net: 0.95, power: 0.6, serve: 0.65, place: 0.75, read: 0.9, eye: 0.08, feet: 0.06, patience: 8 },
];

/**
 * Tác dụng của skill lên một người. to: lên chính người ra chiêu, cả đội mình, hay cả đội bên kia.
 * speed, error, grip, pace: nhân với sức chạy, sai số, độ bám chân, giây bay của cú đánh mạnh.
 */
export type Effect = { to: 'self' | 'team' | 'foes'; speed?: number; error?: number; grip?: number; pace?: number };
export type Mark = 'chick' | 'cat' | 'snail' | 'fox' | 'owl' | 'puzzle' | 'rooster' | 'holy' | 'meat' | 'cash' | 'blame' | 'cave' | 'loot';
export const EFFECTS: Record<Mark, Effect> = {
  chick: { to: 'self', speed: 1.15 },
  cat: { to: 'self', error: 0.55 },
  snail: { to: 'foes', speed: 0.86 },
  fox: { to: 'self', speed: 1.28, error: 0.3 },
  owl: { to: 'foes', speed: 0.75, error: 1.7 },
  puzzle: { to: 'self', speed: 1.35, error: 0.12 },
  rooster: { to: 'team', error: 0.5, pace: 0.8 },
  holy: { to: 'team', speed: 1.06, error: 0.65 },
  meat: { to: 'foes', speed: 0.9, error: 1.3 },
  cash: { to: 'foes', grip: 0.55, error: 1.4 },
  blame: { to: 'foes', speed: 0.45 }, // và không vung vợt được, xem stepPlayer
  cave: { to: 'foes', speed: 0.68, error: 1.9 }, // chỉ người bị bắt vào hang
  loot: { to: 'self' }, // đội mình thắng pha này thì được LOOT điểm
};
export const LOOT = 2;

/** Một con trong máy gacha của Lộc. rate: phần trăm quay ra. Con 5 sao không có tác dụng nào, nó quay ngược thời gian. */
export type Pull = { name: string; star: 3 | 4 | 5; rate: number; about: string; mark?: Mark };
export const PULLS: Pull[] = [
  { name: 'Gà con', star: 3, rate: 20, about: 'chạy nhanh hơn một chút', mark: 'chick' },
  { name: 'Mèo mướp', star: 3, rate: 20, about: 'đánh chuẩn hơn một chút', mark: 'cat' },
  { name: 'Ốc sên', star: 3, rate: 20, about: 'chạy chậm lại một chút', mark: 'snail' },
  { name: 'Cáo lửa', star: 4, rate: 15, about: 'chạy nhanh và đánh chuẩn hơn nhiều', mark: 'fox' },
  { name: 'Cú tuyết', star: 4, rate: 15, about: 'chạy chậm và đánh lệch nhiều', mark: 'owl' },
  { name: 'Rimuru', star: 5, rate: 10, about: 'quay ngược thời gian về đầu pha' },
];
export const PITY = 4; // lần quay thứ mấy thì chắc chắn 5 sao, nếu các lần trước đều trượt
const odds = (star: number) => `${star} sao (${PULLS.reduce((sum, p) => sum + (p.star === star ? p.rate : 0), 0)}%)`;

export type Skill = 'gacha' | 'cave' | 'puzzle' | 'fog' | 'rooster' | 'holy' | 'blame' | 'cash' | 'loot';
/**
 * cool: giây hồi chiêu, càng mạnh thì càng lâu, chỉnh theo kết quả cho máy đấu máy.
 * scene: giây của cảnh ra chiêu, lúc đó cả sân đứng yên. close: máy quay ở gần người ra chiêu tới giây này, phần còn lại để người chơi nhìn lại sân. last: tác dụng bao nhiêu giây, chỉ tính lúc bóng đang đánh; hết giờ giữa pha thì giữ tới hết pha, trừ sương mù và lời chửi. 0: đúng một pha. marks: để lại tác dụng nào.
 */
export const SKILLS: Record<Skill, { name: string; about: string; when: string; cool: number; scene: number; close: number; last: number; marks: Mark[] }> = {
  gacha: { name: 'Gacha đến chết', about: `${odds(3)} giúp chút ít, ${odds(4)} giúp nhiều, ${odds(5)} là Rimuru: quay ngược thời gian, lấy lại điểm vừa mất. Trượt ${PITY - 1} lần thì lần sau chắc chắn 5 sao.`, when: 'Dùng khi bóng đang đánh hoặc khi vừa mất điểm', cool: 35, scene: 2.5, close: 1.9, last: 10, marks: [] },
  cave: { name: 'Lừa vào hang', about: 'Dụ một đối thủ vào hang đấu tay đôi trong một pha. Trong hang họ chạy chậm và đánh kém chính xác.', when: 'Hang mở ở đầu pha tới', cool: 50, scene: 2.6, close: 1.85, last: 0, marks: [] },
  puzzle: { name: 'Trò chơi ngàn năm', about: 'Đeo Trò chơi ngàn năm: chạy nhanh hơn và đánh chuẩn hơn nhiều, ít nhất tới hết pha.', when: '', cool: 60, scene: 2, close: 1.5, last: 10, marks: ['puzzle'] },
  fog: { name: 'Sương mù', about: 'Sương mù phủ kín lưới. Đối thủ không thấy bóng cho tới khi bóng bay ra khỏi sương.', when: '', cool: 72, scene: 1.8, close: 1.1, last: 8, marks: [] },
  rooster: { name: 'Hùng kê quyền', about: 'Bài võ gà chọi của đất võ Bình Định: cú đánh mạnh của đội mình bay nhanh và chuẩn hơn nhiều, ít nhất tới hết pha.', when: '', cool: 57, scene: 1.9, close: 1.35, last: 10, marks: ['rooster'] },
  holy: { name: 'Nước thánh, thịt chó', about: 'Nước thánh giúp cả đội chạy nhanh và đánh chuẩn hơn. Thịt chó làm đội bên kia thèm, chạy chậm và đánh lệch.', when: '', cool: 54, scene: 2, close: 1.4, last: 8, marks: ['holy', 'meat'] },
  blame: { name: 'Chửi cho suy sụp', about: 'Chửi một tràng làm cả đội bên kia suy sụp: lê từng bước và không vung vợt nổi trong chốc lát.', when: 'Dùng khi bóng đang đánh', cool: 58, scene: 1.6, close: 1.1, last: 1, marks: ['blame'] },
  cash: { name: 'Vung tiền như rác', about: 'Rải tiền kín sân bên kia. Đối thủ giẫm lên tiền thì trượt chân, khó dừng, khó đổi hướng và đánh lệch.', when: '', cool: 45, scene: 1.8, close: 1.1, last: 10, marks: ['cash'] },
  loot: { name: 'Ăn hôi', about: `Gọi cả group vào ăn hôi: đội mình thắng pha này thì được ${LOOT} điểm. Thua thì coi như mất lượt.`, when: 'Dùng lúc chờ giao bóng', cool: 36, scene: 1.8, close: 1.2, last: 0, marks: ['loot'] },
};
/** Tường sương ở lưới: dày tới đâu mỗi bên, cao bao nhiêu mét. */
export const FOG = { deep: 1.5, high: 3.3 };

/** Các nhân vật chỉ khác nhau vẻ ngoài và skill. */
export type Person = { who: string; short: string; nick?: string; style: string; skill: Skill };
export const CAST: Person[] = [
  { who: 'Phú Bình Định', short: 'Phú', style: 'gáy to, đánh gà', skill: 'rooster' },
  { who: 'Lộc Vua Gacha', short: 'Lộc', style: 'gacha đến chết', skill: 'gacha' },
  { who: 'Six Cau', short: 'Six Cau', nick: 'trùm thịt chó', style: 'tâm theo thánh, mồm theo chó', skill: 'holy' },
  { who: 'ThinCao', short: 'ThinCao', nick: 'ThinOSU', style: 'tôi cằm nhọn 1 mình', skill: 'fog' },
  { who: 'dungGay', short: 'dungGay', style: 'chủ nhân Trò chơi ngàn năm', skill: 'puzzle' },
  { who: 'Trùm blame', short: 'Blame', style: 'hay chửi nhau khi cay vì thua game', skill: 'blame' },
  { who: 'Tee', short: 'Tee', style: 'đại gia vung tiền như rác', skill: 'cash' },
  { who: 'Lí Thông', short: 'Lí Thông', style: 'mưu hèn kế bẩn', skill: 'cave' },
  { who: 'Chủ group Discord', short: 'Chủ group', style: 'hay ăn hôi', skill: 'loot' },
];
export const ME = 4; // nhân vật mặc định của người chơi
