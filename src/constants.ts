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
  driveFast: 0.52, // giữ đủ 0,8 giây
  lobTime: 1.75,

  assist: 0.6, // 0-1, giảm sai số và kéo dài thời gian bay để qua lưới
  stretch: 0.38, // trợ lực 1 được kéo dài thời gian bay thêm tối đa chừng này
  errorDink: 0.026, // radian, độ lệch cơ bản
  errorDrive: 0.022,
  errorLob: 0.026,
  errorTiming: 1.4, // vung sớm hoặc muộn làm sai số tăng thêm bấy nhiêu lần
  errorReach: 1.4,
  errorRun: 1,
};

export const FLIGHT_DIST = { dink: 4.3, drive: 10, lob: 9 };
export const TAP = 0.15; // giây, nhấn nhanh hơn là dink
export const CHARGE = 0.8; // giây giữ chuột để đạt lực tối đa
export const ARMED = 0.4; // giây cú đánh còn sẵn sàng sau khi thả nút
export const HIT_Y = { min: 0.05, max: 2.35 }; // tầm cao với tới bóng
export const NET_CLEAR = 0.05; // khoảng hở mà trợ lực nhắm qua mép lưới
export const HOME = { back: 6.9, net: COURT.kitchen + FOOT_R + 0.12 };
export const FEED = { y: 1.1, z: 6.2, time: 1.35, wait: 1.3 }; // phát quả mới để tập

/** Các mức máy chỉ khác nhau ở đây. */
export const LEVELS = [
  {
    name: 'Dễ',
    reaction: 0.3, // giây
    speed: 0.78, // lần tốc độ chạy của người chơi
    error: 4.5, // lần sai số của người chơi
    dink: 0.5, // 0-1, thích dink hay đánh mạnh
    power: 0.35, // 0-1, thường giữ lực tới đâu
  },
];
export type Level = (typeof LEVELS)[number];
