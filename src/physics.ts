import { BALL_R, C, COURT, NET_CLEAR, STEP } from './constants.ts';

export type Vec = { x: number; y: number; z: number };
export type Point = { x: number; z: number };
/** 0 = đội của người chơi (z > 0), 1 = đội bên kia lưới (z < 0). */
export type Side = 0 | 1;
export type Ball = { pos: Vec; vel: Vec };
export type Kind = 'dink' | 'drive' | 'lob';
export type Flaw = 'early' | 'late' | 'far' | 'run' | 'fast' | 'force';
export type GameEvent =
  | { type: 'bounce'; side: Side; x: number; z: number; speed: number }
  | { type: 'net'; side: Side; speed: number }
  /** by: người đánh. volley: đánh khi bóng chưa nảy. flaw: lý do chính khiến cú đánh kém chính xác. */
  | { type: 'hit'; side: Side; by: number; kind: Kind; speed: number; volley: boolean; flaw: Flaw | null };

export const sign = (side: Side) => (side === 0 ? 1 : -1);
export const other = (side: Side): Side => (side === 0 ? 1 : 0);
/** Người thứ i thuộc đội nào: 0 và 2 một đội, 1 và 3 một đội. Đánh đơn chỉ có 0 và 1. */
export const teamOf = (i: number) => (i % 2) as Side;
export const sideOf = (z: number): Side => (z >= 0 ? 0 : 1);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const netTop = (x: number) => lerp(COURT.netMid, COURT.netSide, Math.min(1, Math.abs(x) / COURT.halfW));
/** Bóng chạm vạch là trong sân. */
export const inCourt = (x: number, z: number) => Math.abs(x) <= COURT.halfW + BALL_R && Math.abs(z) <= COURT.halfL + BALL_R;

/** mulberry32: nguồn ngẫu nhiên duy nhất của game, trả về [0, 1). */
export function random(w: { seed: number }) {
  w.seed = (w.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(w.seed ^ (w.seed >>> 15), 1 | w.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Bay tự do một bước: trọng lực và lực cản. */
function fly({ pos, vel }: Ball) {
  const k = 1 - C.drag * Math.hypot(vel.x, vel.y, vel.z) * STEP;
  const { x, y, z } = vel;
  vel.x *= k;
  vel.y = y * k - C.gravity * STEP;
  vel.z *= k;
  // Vận tốc trung bình của bước, để độ cao nảy không bị hụt.
  pos.x += ((x + vel.x) / 2) * STEP;
  pos.y += ((y + vel.y) / 2) * STEP;
  pos.z += ((z + vel.z) / 2) * STEP;
}

/** Một bước bóng. Lưới và sân xét theo cả đoạn đường vừa đi nên bóng nhanh không xuyên qua. */
export function stepBall(b: Ball, events: GameEvent[]) {
  const { pos, vel } = b;
  const from = { ...pos };
  fly(b);
  const speed = Math.hypot(vel.x, vel.y, vel.z);

  if (from.z * pos.z <= 0 && from.z !== pos.z) {
    const t = from.z / (from.z - pos.z);
    const x = lerp(from.x, pos.x, t);
    const y = lerp(from.y, pos.y, t);
    const top = netTop(x);
    if (y < top + BALL_R && Math.abs(x) <= COURT.netHalfW) {
      const side = sideOf(from.z || -vel.z);
      if (y > top - BALL_R * 0.5) {
        // Sượt mép trên: bóng nảy nhẹ lên rồi rơi sang bên kia.
        vel.x *= 0.6;
        vel.y = Math.abs(vel.y) * 0.3 + 0.9;
        vel.z *= 0.4;
      } else {
        Object.assign(pos, { x, y, z: sign(side) * BALL_R });
        vel.x *= 0.2;
        vel.y *= 0.2;
        vel.z *= -0.1;
      }
      events.push({ type: 'net', side, speed });
    }
  }

  if (pos.y <= BALL_R && vel.y < 0) {
    const t = clamp((from.y - BALL_R) / (from.y - pos.y || 1), 0, 1);
    const at = { x: lerp(from.x, pos.x, t), z: lerp(from.z, pos.z, t) };
    vel.x *= C.grip;
    vel.z *= C.grip;
    if (vel.y > -0.35) {
      vel.y = 0; // hết nảy, lăn trên sân
      pos.y = BALL_R;
    } else {
      const fall = C.gravity * (1 - t) * STEP; // phần trọng lực sau lúc chạm sân
      vel.y = -C.bounce * (vel.y + fall) - fall;
      pos.y = BALL_R + Math.max(0, vel.y * (1 - t) * STEP) + 1e-9;
    }
    events.push({ type: 'bounce', side: sideOf(at.z), ...at, speed });
  }
}

/** Vận tốc đầu để sau `time` giây bóng chạm sân đúng `to`, lặp trên chính fly(). clear: có qua hẳn mép lưới không. */
export function solveShot(from: Vec, to: Point, time: number) {
  const steps = Math.max(6, Math.round(time / STEP));
  const t = steps * STEP;
  const vel = { x: (to.x - from.x) / t, y: (BALL_R - from.y) / t + (C.gravity * t) / 2, z: (to.z - from.z) / t };
  let clear = true;
  for (let i = 0; i < 9; i++) {
    const b = { pos: { ...from }, vel: { ...vel } };
    clear = true;
    for (let n = 0; n < steps; n++) {
      const z0 = b.pos.z;
      fly(b);
      if (z0 * b.pos.z <= 0 && b.pos.y < netTop(b.pos.x) + BALL_R + NET_CLEAR) clear = false;
    }
    const miss = { x: to.x - b.pos.x, y: BALL_R - b.pos.y, z: to.z - b.pos.z };
    if (Math.hypot(miss.x, miss.y, miss.z) < 0.002) break;
    vel.x += miss.x / t;
    vel.y += miss.y / t;
    vel.z += miss.z / t;
  }
  return { vel, clear };
}

export type Sample = Ball & { time: number; bounces: number };
/** Đường bóng từ lúc này tới lần nảy thứ hai, cứ 4 bước lấy một mẫu. */
export function predictPath(ball: Ball): Sample[] {
  const b = { pos: { ...ball.pos }, vel: { ...ball.vel } };
  const path: Sample[] = [];
  const events: GameEvent[] = [];
  let bounces = 0;
  for (let n = 1; n < 1200 && bounces < 2; n++) {
    stepBall(b, events);
    const bounced = events.some((e) => e.type === 'bounce');
    if (bounced) bounces++;
    if (bounced || n % 4 === 0) path.push({ pos: { ...b.pos }, vel: { ...b.vel }, time: n * STEP, bounces });
    events.length = 0;
  }
  return path;
}
