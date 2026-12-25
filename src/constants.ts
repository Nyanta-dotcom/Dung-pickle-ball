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

/** Ba đối thủ chỉ khác nhau ở đây. Người mới: đánh bừa. Người đỡ dai: đứng cuối sân, hay lốp. Người lên lưới: dink rồi chờ đập. */
export const LEVELS = [
  {
    name: 'Dễ',
    who: 'Phú Bình Định',
    style: 'gáy to, đánh gà',
    reaction: 0.34, // giây
    speed: 0.74, // lần tốc độ chạy của người chơi
    error: 3.2, // lần sai số của người chơi
    timing: 0.28, // giây, vung lệch nhịp tối đa
    dink: 0.3, // 0-1, thích dink hay đánh mạnh
    lob: 0.08, // 0-1, hay lốp
    net: 0.5, // 0-1, hay theo lên lưới
    power: 0.3, // 0-1, thường giữ lực tới đâu
    serve: 0.25, // 0-1, lực giao bóng
    place: 0.15, // 0-1, hay đánh vào chỗ trống tới mức nào
    read: 0.1, // 0-1, đoán góc mà người chơi hay đánh
    eye: 0.45, // mét, nhìn nhầm chỗ bóng rơi tối đa
    feet: 0.35, // mét, đứng lấn về phía kitchen tối đa khi vô-lê
    patience: 6, // số cú trong pha trước khi bắt đầu nôn nóng
  },
  { name: 'Vừa', who: 'Lộc Vua Gacha', style: 'gacha đến chết', reaction: 0.26, speed: 1, error: 2.1, timing: 0.18, dink: 0.35, lob: 0.3, net: 0.25, power: 0.4, serve: 0.45, place: 0.4, read: 0.9, eye: 0.25, feet: 0.2, patience: 10 },
  { name: 'Khó', who: 'Khoa', style: 'lên lưới, chờ bóng bổng để đập', reaction: 0.19, speed: 1, error: 1.6, timing: 0.14, dink: 0.65, lob: 0.06, net: 1, power: 0.6, serve: 0.65, place: 0.75, read: 0.9, eye: 0.08, feet: 0.06, patience: 8 },
];
export type Level = (typeof LEVELS)[number];
