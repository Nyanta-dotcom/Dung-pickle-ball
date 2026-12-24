export const STEP = 1 / 240;
export const MAX_DELTA = 0.1;

/** Nửa sân dọc (skinny singles): dài đủ 13,41 m, rộng 3,05 m. Lưới võng ở giữa. */
export const COURT = { halfL: 6.705, halfW: 1.525, kitchen: 2.135, netSide: 0.914, netMid: 0.864, netHalfW: 1.7 };
export const BALL_R = 0.037;
export const FOOT = 0.12; // từ tâm người tới mũi chân, để xét giẫm vạch kitchen

/** Số chỉnh được lúc chạy qua bảng ?debug. */
export const C = {
  gravity: 9.81,
  drag: 0.036, // 1/m, bóng ngoài trời: Cd 0,33, nặng 26 g, đường kính 74 mm
  bounce: 0.64,
  grip: 0.76, // phần tốc độ ngang còn lại sau khi nảy
  netDamp: 0.12,

  paddleR: 0.19, // vùng chạm bóng, rộng hơn mặt vợt nhìn thấy
  paddleSpeed: 9, // m/s
  paddleFollow: 90, // 1/s
  magnet: 0.65, // 0-1, vợt tự dịch ngang về phía bóng bao nhiêu

  run: 4.4, // m/s
  runAccel: 15, // m/s^2, cũng là độ phanh: chạy nhanh lên lưới thì dễ trượt vào kitchen

  blockSwing: 0.2, // m/s, dưới mức này là chỉ giơ vợt đỡ
  softSwing: 1, // m/s, vung chậm hơn mức này là dink
  hardSwing: 3.2, // m/s, từ mức này là đánh sâu hết sân
  overSwing: 6.5, // m/s, vung quá tay thì bóng ra ngoài
  driveBase: 10,
  driveGain: 0.75, // m/s bóng thêm cho mỗi m/s vung
  smashY: 1.3, // mét, bóng cao từ đây thì đập được
  smashSpeed: 17,
  sideGain: 0.32, // mét lệch ngang cho mỗi m/s vung ngang
  jolt: 7, // m/s, chỉ giơ vợt đỡ bóng nhanh hơn mức này thì bóng văng
  mishit: 0.05, // bóng chạm lệch tâm vợt thì bay lệch
  perfectWindow: 0.8, // m/s, bóng gần đỉnh nảy
  perfectBoost: 1.12,

  ai: {
    reaction: 0.2, // giây
    speed: 3.7, // m/s
    moveError: 0.01, // mét lệch vợt cho mỗi m/s bóng tới
    aimError: 0.27, // m/s
    power: 12.8, // m/s
    wide: 1.3, // mét, đánh ra xa giữa sân tới đâu
    patience: 0.6, // 0-1, tỉ lệ dink tiếp thay vì đánh mạnh
    approach: 0.75, // 0-1, tỉ lệ lên lưới sau cú trả sâu hoặc cú thả
  },
};

export const SWING_STEPS = 12; // 12 bước = 50 ms
/** Tầm vợt so với thân: ngang, xa nhất và gần nhất phía trước. */
export const REACH = { x: 1.1, far: 1.2, near: 0.3 };
export const REST = { x: 0.3, z: 0.65 };
export const PADDLE_Y = { min: 0.12, max: 2.3, idle: 0.98, speed: 8 };
export const HOME = { back: 7.1, net: 2.55 };
export const LEAN = 0.6; // mét, đẩy vợt hết cỡ khi đứng ở lưới thì người bước tới chừng này
export const STAND = { fore: 0.55, back: 0.42, z: 0.8 }; // chỗ đứng so với điểm chạm bóng
export const SERVE = { y: 0.84, x: 0.32, z: 0.74, speed: 9.5 }; // chạm bóng dưới thắt lưng, so với thân
export const AI_SERVE_DELAY = 0.9;
export const TOSS_TIME = 0.42;
export const POINT_DELAY = 2.4;
export const VOLLEY_WATCH = 0.7; // giây sau cú vô-lê mà đà vẫn có thể kéo người vào kitchen
export const WIN_SCORE = 7;
export const WIN_LEAD = 2;
export const SMASH_SPEED = 15.5;

export const RIVAL = { name: 'Tân Binh', accent: 0x4fc3ff, height: 1.76 };
