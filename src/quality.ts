/** Các nấc đồ họa, từ nhẹ tới nặng. ratio: số điểm vẽ cho mỗi điểm ảnh CSS. */
export const LEVELS = [
  { name: 'Rất thấp', ratio: 0.55, glow: false, samples: 0, shadows: false },
  { name: 'Thấp', ratio: 0.85, glow: false, samples: 0, shadows: false },
  { name: 'Vừa', ratio: 1, glow: true, samples: 0, shadows: true },
  { name: 'Cao', ratio: 1.5, glow: true, samples: 4, shadows: true },
];
export const START_LEVEL = 2;

const SLOW = 0.023; // giây mỗi khung, khoảng 43 FPS

/**
 * Theo dõi nhịp khung hình và trả về nấc nên dùng. Chỉ hạ, không tự nâng, để hình không nhấp nháy.
 * dt phải là thời gian thật, chưa bị giới hạn.
 */
export function createGovernor() {
  let frames = 0;
  let time = -1; // bỏ qua giây đầu, lúc trình duyệt còn biên dịch shader
  return (level: number, dt: number) => {
    if (dt > 1) return level; // vừa quay lại từ tab khác
    time += dt;
    if (time <= 0) return level;
    frames++;
    if (time < 1 || frames < 8) return level;
    const average = time / frames;
    frames = 0;
    time = average > SLOW ? -0.4 : 0;
    if (average <= SLOW) return level;
    return Math.max(0, level - (average > 0.05 ? 2 : 1));
  };
}
