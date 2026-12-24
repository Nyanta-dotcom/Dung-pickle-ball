import { ARMED, C, CHARGE, COURT, HIT_Y, HOME, STEP, TAP, type Level } from './constants.ts';
import { clamp, inCourt, lerp, predictPath, random, sign, type Point, type Sample, type Side } from './physics.ts';
import { makeIntent, type Intent, type World } from './player.ts';

export type Ai = {
  intent: Intent;
  seen: number; // hitId đã xử lý
  wait: number; // giây phản xạ còn lại
  home: number; // đứng chờ cách lưới bao xa
  plan: { at: Point; time: number; hold: number; lob: boolean } | null; // đứng đâu, bao lâu nữa bóng tới, giữ nút bao lâu
};
export const makeAi = (side: Side): Ai => ({ intent: makeIntent(side), seen: -1, wait: 0, home: HOME.back, plan: null });

const spread = (w: World, size: number) => (random(w) * 2 - 1) * size;

/** Chỗ đón bóng: chỗ kịp chạy tới, bóng càng cao càng tốt. Vô-lê thì phải đứng hẳn ngoài kitchen. */
function pickSpot(w: World, side: Side, path: Sample[]) {
  const p = w.players[side];
  let best: Sample | null = null;
  let cost = Infinity;
  for (const s of path) {
    const z = s.pos.z * sign(side);
    if (z < (s.bounces ? 0.3 : HOME.net) || s.bounces > 1 || s.pos.y < 0.2 || s.pos.y > HIT_Y.max - 0.3) continue;
    const short = Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) - 0.6 - C.run * p.speed * Math.max(0, s.time - 0.1);
    const c = Math.max(0, short) * 5 - Math.min(s.pos.y, 1.3);
    if (c < cost) [best, cost] = [s, c];
  }
  return best;
}

function decide(ai: Ai, w: World, side: Side, level: Level) {
  const s = sign(side);
  const path = predictPath(w.ball);
  const land = path.find((q) => q.bounces === 1);
  ai.plan = null;
  if (!land || land.pos.z * s < 0 || !inCourt(land.pos.x, land.pos.z)) return; // bóng hỏng thì để yên
  const spot = pickSpot(w, side, path);
  if (!spot) return;
  const near = Math.abs(spot.pos.z) < 3.8;
  const high = spot.pos.y > COURT.netSide + 0.15;
  const roll = random(w);
  const soft = !high && roll < (near ? level.dink + 0.35 : level.dink * 0.5);
  const lob = !soft && !high && random(w) < 0.12;
  // Bóng thấp thì đánh nhẹ lại, bóng cao thì mạnh tay.
  const power = clamp(level.power + (high ? 0.35 : 0) + spread(w, 0.15), 0.05, 1);
  ai.home = soft || near ? HOME.net : HOME.back; // thả bóng ngắn xong thì theo lên lưới
  const x = spread(w, COURT.halfW - 0.6);
  ai.intent.aim = { x, z: -s * (soft ? 1.35 : lob ? 5.6 : lerp(4.6, 5.8, random(w))) };
  // Đứng lệch sang trái bóng để đánh thuận tay, hơi lùi sau bóng.
  ai.plan = { at: { x: spot.pos.x - s * 0.5, z: s * (spot.bounces ? Math.abs(spot.pos.z) + 0.35 : Math.max(Math.abs(spot.pos.z) + 0.35, HOME.net)) }, time: spot.time, hold: soft ? STEP * 6 : lob ? 0 : TAP + power * (CHARGE - TAP), lob };
}

/** Máy: chờ hết phản xạ, đoán chỗ đón, chạy tới, bấm nút như người. */
export function stepAi(ai: Ai, w: World, side: Side, level: Level): Intent {
  const { intent } = ai;
  const p = w.players[side];
  p.speed = level.speed;
  p.error = level.error;
  if (ai.seen !== w.hitId) {
    ai.seen = w.hitId;
    ai.plan = null;
    ai.wait = level.reaction;
    intent.hold = intent.lob = false;
  }
  if (w.live && w.lastHit !== side && ai.wait > 0 && (ai.wait -= STEP) <= 0) decide(ai, w, side, level);

  const s = sign(side);
  const { plan } = ai;
  if (!w.live) ai.home = HOME.back;
  const goal = plan?.at ?? { x: w.ball.pos.x * 0.25, z: s * ai.home };
  if (plan) {
    plan.time -= STEP;
    const release = 0.06; // thả nút trước khi bóng tới chừng này
    intent.hold = !plan.lob && plan.time < release + plan.hold && plan.time > release;
    intent.lob = plan.lob && plan.time < release;
    if (plan.time < -ARMED) ai.plan = null;
  }
  const dx = goal.x - p.pos.x;
  const dz = goal.z - p.pos.z;
  // Giảm ga khi gần tới nơi để khỏi trượt quá.
  const d = Math.hypot(dx, dz);
  const pace = d < 0.05 ? 0 : Math.min(1, Math.sqrt(2 * C.brake * d) / (C.run * p.speed) * 0.8);
  intent.move = d < 0.05 ? { x: 0, z: 0 } : { x: (dx / d) * pace, z: (dz / d) * pace };
  return intent;
}
