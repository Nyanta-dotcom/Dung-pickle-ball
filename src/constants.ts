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
  errorLob: 0.026,
  errorTiming: 1.4, // vung sớm hoặc muộn làm sai số tăng thêm bấy nhiêu lần
  errorReach: 1.4,
  errorRun: 1,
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
/** Giao bóng: chỗ đứng, chỗ cầm bóng so với thân, giây từ lúc nhấn tới lúc chạm bóng, lực. */
export const SERVE = { x: 1.1, back: COURT.halfL + 0.4, receiveX: 1.6, ball: { x: 0.32, y: 0.85, z: 0.5 }, toss: 0.32, power: 0.25, wait: 0.35 };
export const SLIDE = 0.4; // giây sau cú vô-lê mà chân vẫn không được chạm kitchen
export const POINT = { time: 2, walk: 0.6 }; // nghỉ giữa hai pha, và lúc bắt đầu đi về chỗ
export const WIN = { score: 11, lead: 2 };

/** Các mức máy chỉ khác nhau ở đây. */
export const LEVELS = [
  {
    name: 'Dễ',
    reaction: 0.34, // giây
    speed: 0.74, // lần tốc độ chạy của người chơi
    error: 3.2, // lần sai số của người chơi
    timing: 0.28, // giây, vung lệch nhịp tối đa
    dink: 0.45, // 0-1, thích dink hay đánh mạnh
    power: 0.25, // 0-1, thường giữ lực tới đâu
    place: 0.15, // 0-1, hay đánh vào chỗ trống tới mức nào
    patience: 6, // số cú trong pha trước khi bắt đầu nôn nóng
  },
  { name: 'Vừa', reaction: 0.26, speed: 0.88, error: 2.4, timing: 0.2, dink: 0.55, power: 0.4, place: 0.4, patience: 10 },
  { name: 'Khó', reaction: 0.19, speed: 1, error: 1.8, timing: 0.16, dink: 0.65, power: 0.55, place: 0.7, patience: 16 },
];
export type Level = (typeof LEVELS)[number];
