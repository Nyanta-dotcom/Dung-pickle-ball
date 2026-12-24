/** Các nấc đồ họa, từ nhẹ tới nặng. ratio: số điểm vẽ cho mỗi điểm ảnh CSS. */
export const LEVELS = [
  { name: 'Rất thấp', ratio: 0.7, glow: false, samples: 0, shadows: false },
  { name: 'Thấp', ratio: 1, glow: false, samples: 0, shadows: false },
  { name: 'Vừa', ratio: 1, glow: true, samples: 4, shadows: true },
  { name: 'Cao', ratio: 2, glow: true, samples: 4, shadows: true },
];
export const START_LEVEL = 3;

const SLOW = 0.023; // giây mỗi khung, khoảng 43 FPS
const SMOOTH = 0.0185; // khoảng 54 FPS
const CALM = 20; // giây chạy mượt liên tục thì thử nâng lại một nấc

/**
 * Theo dõi nhịp khung hình và trả về nấc nên dùng. Chậm thì hạ ngay; mượt lâu thì thử nâng lại,
 * nhưng nấc nào đã phải hạ hai lần thì thôi, để hình không đổi qua đổi lại.
 * dt phải là thời gian thật, chưa bị giới hạn.
 */
export function createGovernor() {
  const failed = LEVELS.map(() => 0);
  let frames = 0;
  let time = -1; // bỏ qua giây đầu, lúc trình duyệt còn biên dịch shader
  let calm = 0;
  return (level: number, dt: number) => {
    if (dt > 1) return level; // vừa quay lại từ tab khác
    time += dt;
    if (time <= 0) return level;
    frames++;
    if (time < 1 || frames < 8) return level;
    const average = time / frames;
    calm = average < SMOOTH ? calm + time : 0;
    frames = 0;
    time = 0;
    if (average > SLOW) {
      time = -0.4;
      failed[level]++;
      return Math.max(0, level - (average > 0.05 ? 2 : 1));
    }
    if (calm < CALM || level === LEVELS.length - 1 || failed[level + 1] > 1) return level;
    calm = 0;
    time = -0.4;
    return level + 1;
  };
}
