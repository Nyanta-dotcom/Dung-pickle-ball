import { BALL_R, C, COURT, FOOT, HOME, PADDLE_Y, REST, STEP, SWING_STEPS, VOLLEY_WATCH } from './constants.ts';

export type Vec = { x: number; y: number; z: number };
/** 0 = người chơi (z > 0), 1 = máy (z < 0). */
export type Side = 0 | 1;
export type Ball = { pos: Vec; vel: Vec };
export type Kind = 'dink' | 'drive' | 'smash';
export type Shot = { x: number; z: number; speed: number; kind: Kind; clearance?: number; error?: Vec };
/** Chân đứng ở đâu, đang chạy thế nào. */
export type Body = { x: number; z: number; vx: number; vz: number };
export type Paddle = {
  pos: Vec;
  prev: Vec;
  history: { x: number; z: number }[]; // vị trí so với thân, để chạy không bị tính là vung
  shot: Shot | null; // máy chọn sẵn cú đánh; người chơi để null và dùng cú vung
};
export type Fault = 'kitchen' | 'early';
export type GameEvent = { type: 'hit' | 'bounce' | 'net' | 'fault'; side: Side; speed: number; x: number; z: number; kind?: Kind; volley?: boolean; perfect?: boolean; fault?: Fault };
export type World = {
  ball: Ball;
  bodies: [Body, Body];
  paddles: [Paddle, Paddle];
  lastHit: Side;
  hitId: number; // tăng sau mỗi cú đánh, kể cả giao bóng
  hits: number; // số cú trong pha này, giao bóng là 1
  bounced: number; // số lần nảy kể từ cú đánh cuối
  volleyed: [number, number]; // giây còn phải coi chừng đà sau cú vô-lê
  live: boolean; // false: vợt không chạm được bóng
  seed: number;
};

export const sign = (side: Side) => (side === 0 ? 1 : -1);
export const other = (side: Side): Side => (side === 0 ? 1 : 0);
export const sideOf = (z: number): Side => (z >= 0 ? 0 : 1);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const netTop = (x: number) => lerp(COURT.netMid, COURT.netSide, Math.min(1, (x / COURT.halfW) ** 2));
export const inCourt = (x: number, z: number) => Math.abs(x) <= COURT.halfW + BALL_R && Math.abs(z) <= COURT.halfL + BALL_R;
export const inKitchen = (b: Body, side: Side) => b.z * sign(side) - FOOT < COURT.kitchen;
/** Cú giao và cú trả giao phải để nảy; từ cú thứ ba trở đi mới được vô-lê. */
export const mayVolley = (w: World) => w.hits >= 3;

/** mulberry32: nguồn ngẫu nhiên duy nhất của game, trả về [0, 1). */
export function random(w: { seed: number }) {
  w.seed = (w.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(w.seed ^ (w.seed >>> 15), 1 | w.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const makeBody = (side: Side): Body => ({ x: 0, z: sign(side) * HOME.back, vx: 0, vz: 0 });
export function makePaddle(side: Side): Paddle {
  const s = sign(side);
  const pos = { x: s * REST.x, y: PADDLE_Y.idle, z: s * (HOME.back - REST.z) };
  return { pos, prev: { ...pos }, history: Array.from({ length: SWING_STEPS }, () => ({ x: s * REST.x, z: -s * REST.z })), shot: null };
}

/** Chạy tới (x, z), có đà nên không dừng ngay được. */
export function moveBody(b: Body, x: number, z: number, speed: number) {
  const dx = x - b.x;
  const dz = z - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const want = Math.min(speed, Math.sqrt(2 * C.runAccel * d) * 0.7, d / STEP);
  const ax = (dx / d) * want - b.vx;
  const az = (dz / d) * want - b.vz;
  const k = Math.min(1, (C.runAccel * STEP) / (Math.hypot(ax, az) || 1));
  b.vx += ax * k;
  b.vz += az * k;
  b.x += b.vx * STEP;
  b.z += b.vz * STEP;
}

/** Dời vợt một bước tới (x, z); độ cao tự theo bóng. Gọi sau moveBody. */
export function movePaddle(p: Paddle, body: Body, x: number, z: number, y: number) {
  Object.assign(p.prev, p.pos);
  const dy = PADDLE_Y.speed * STEP;
  p.pos.x = x;
  p.pos.y += clamp(clamp(y, PADDLE_Y.min, PADDLE_Y.max) - p.pos.y, -dy, dy);
  p.pos.z = z;
  p.history.push(p.history.shift()!);
  Object.assign(p.history[SWING_STEPS - 1], { x: x - body.x, z: z - body.z });
}

/** Vận tốc vung trung bình 50 ms gần nhất, không kể tốc độ chạy. */
export function swing(p: Paddle) {
  const t = (SWING_STEPS - 1) * STEP;
  const [a, b] = [p.history[0], p.history[SWING_STEPS - 1]];
  return { x: (b.x - a.x) / t, z: (b.z - a.z) / t };
}

/** Bay tự do một bước: trọng lực và lực cản. */
function fly({ pos, vel }: Ball) {
  const k = 1 - C.drag * Math.hypot(vel.x, vel.y, vel.z) * STEP;
  const { x, y, z } = vel;
  vel.x *= k;
  vel.y = y * k - C.gravity * STEP;
  vel.z *= k;
  pos.x += ((x + vel.x) / 2) * STEP;
  pos.y += ((y + vel.y) / 2) * STEP;
  pos.z += ((z + vel.z) / 2) * STEP;
}

/** Bay một bước, có lưới và mặt sân. */
export function stepBall(b: Ball, events: GameEvent[]) {
  const { pos, vel } = b;
  const from = { ...pos };
  fly(b);
  const speed = Math.hypot(vel.x, vel.y, vel.z);

  if (from.z * pos.z <= 0 && from.z !== pos.z) {
    const t = from.z / (from.z - pos.z);
    const y = lerp(from.y, pos.y, t);
    const x = lerp(from.x, pos.x, t);
    if (y < netTop(x) + BALL_R && Math.abs(x) < COURT.netHalfW) {
      const side = sideOf(from.z || -vel.z);
      // Sượt mép lưới thì bóng vẫn lọt qua, chậm lại; thấp hơn thì bật về.
      const cord = y > netTop(x);
      if (cord) {
        vel.x *= 0.6;
        vel.y = Math.abs(vel.y) * 0.3 + 0.8;
        vel.z *= 0.45;
      } else {
        pos.x = x;
        pos.y = y;
        pos.z = sign(side) * BALL_R;
        vel.x *= C.netDamp;
        vel.y *= C.netDamp;
        vel.z *= -C.netDamp;
      }
      events.push({ type: 'net', side, speed, x, z: 0 });
    }
  }

  if (pos.y <= BALL_R && vel.y < 0) {
    const t = clamp((from.y - BALL_R) / (from.y - pos.y || 1), 0, 1);
    const [x, z] = [lerp(from.x, pos.x, t), lerp(from.z, pos.z, t)];
    if (vel.y > -0.35) {
      vel.y = 0; // lăn trên sân
      vel.x *= 0.99;
      vel.z *= 0.99;
      pos.y = BALL_R;
    } else {
      const fall = C.gravity * (1 - t) * STEP; // phần trọng lực sau lúc chạm sân
      vel.x *= C.grip;
      vel.z *= C.grip;
      vel.y = -C.bounce * (vel.y + fall) - fall;
      pos.y = BALL_R + Math.max(0, vel.y * (1 - t) * STEP) + 1e-9;
    }
    events.push({ type: 'bounce', side: sideOf(z), speed, x, z });
  }
}

/**
 * Vận tốc để bóng rơi đúng (x, z), mô phỏng bằng chính fly().
 * Bay với tốc độ mong muốn; nếu quá thấp so với lưới thì bay chậm và cao hơn.
 */
export function solveShot(from: Vec, x: number, z: number, speed: number, clearance = 0.08): Vec {
  let time = Math.max(0.12, Math.hypot(x - from.x, z - from.z) / speed);
  let vel: Vec = { x: 0, y: 0, z: 0 };
  for (let tries = 0; tries < 30; tries++, time *= 1.05) {
    const steps = Math.round(time / STEP);
    const t = steps * STEP;
    vel = { x: (x - from.x) / t, y: (BALL_R - from.y) / t + (C.gravity * t) / 2, z: (z - from.z) / t };
    let clear = true;
    for (let i = 0; i < 5; i++) {
      const b = { pos: { ...from }, vel: { ...vel } };
      clear = true;
      for (let n = 0; n < steps; n++) {
        const z0 = b.pos.z;
        fly(b);
        if (z0 * b.pos.z <= 0 && b.pos.y < netTop(b.pos.x) + BALL_R + clearance) clear = false;
      }
      vel.x += (x - b.pos.x) / t;
      vel.y += (BALL_R - b.pos.y) / t;
      vel.z += (z - b.pos.z) / t;
    }
    if (clear) break;
  }
  return vel;
}

/** Lúc đánh đẹp nhất: bóng quanh đỉnh nảy, hoặc bóng vô-lê còn cao hơn mép lưới. */
export const isRipe = (w: World) => (w.bounced === 0 ? mayVolley(w) && w.ball.pos.y > COURT.netSide : Math.abs(w.ball.vel.y) < C.perfectWindow);

const forwardSwing = (p: Paddle, side: Side) => Math.max(0, -sign(side) * swing(p).z);

/** Cú vung hiện tại sẽ thành cú gì, rơi ở đâu, nếu chạm bóng ở `from`. Vung nhẹ là dink, vung mạnh là đánh sâu, bóng cao là đập. */
export function swingShot(p: Paddle, side: Side, from: Vec, ripe: boolean): Shot {
  const s = sign(side);
  const f = forwardSwing(p, side);
  const smash = from.y > C.smashY && f > C.softSwing * 1.6;
  const k = clamp((f - C.softSwing) / (C.hardSwing - C.softSwing), 0, 1);
  const hard = smash ? 1 : k * k * (3 - 2 * k);
  const dist = Math.abs(from.z);
  // Thả bóng từ xa mà không đúng nhịp thì rơi quá kitchen, đối thủ đập được.
  // Chỉ giơ vợt đỡ, không đẩy nhẹ, thì bóng bổng và dài, dễ bị đập.
  const lazy = f < C.blockSwing;
  const soft = 1.3 + (ripe ? 0 : Math.max(0, dist - 3.2) * 0.4) + (lazy ? 1.3 : 0);
  const deep = (smash ? 4.4 : 5.4) + Math.max(0, f - C.overSwing) * 0.6;
  const safeX = COURT.halfW - 0.15;
  return {
    x: clamp(from.x * 0.35 + swing(p).x * C.sideGain, -safeX, safeX),
    z: -s * lerp(soft, deep, hard),
    speed: lerp((4.4 + dist * 0.36) * (lazy ? 0.72 : 1), smash ? C.smashSpeed : C.driveBase + f * C.driveGain, hard) * (ripe && hard > 0.5 ? C.perfectBoost : 1),
    kind: smash ? 'smash' : hard > 0.5 ? 'drive' : 'dink',
  };
}

/** Ghi nhận một cú đánh (hoặc giao bóng). */
export function launch(w: World, side: Side, vel: Vec, events: GameEvent[], more: Partial<GameEvent> = {}) {
  Object.assign(w.ball.vel, vel);
  w.lastHit = side;
  w.hitId++;
  w.hits++;
  w.bounced = 0;
  events.push({ type: 'hit', side, speed: Math.hypot(vel.x, vel.y, vel.z), x: w.ball.pos.x, z: w.ball.pos.z, ...more });
}

/** Va chạm quét giữa đoạn bóng đi và đoạn vợt đi trong cùng một bước. */
function hitPaddle(w: World, side: Side, from: Vec, events: GameEvent[]) {
  if (!w.live || w.bounced > 1) return;
  const s = sign(side);
  const p = w.paddles[side];
  const to = w.ball.pos;
  const d0 = s * (from.z - p.prev.z);
  const d1 = s * (to.z - p.pos.z);
  if (d0 > 0 || d1 < -BALL_R) return; // bóng đã ở sau vợt, hoặc chưa tới
  const t = d1 > d0 ? clamp((-BALL_R - d0) / (d1 - d0), 0, 1) : 0;
  const at = { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), z: lerp(from.z, to.z, t) };
  const dx = at.x - lerp(p.prev.x, p.pos.x, t);
  const dy = at.y - lerp(p.prev.y, p.pos.y, t);
  if (Math.hypot(dx, dy) > C.paddleR + BALL_R) return;

  Object.assign(to, at);
  const volley = w.bounced === 0;
  const early = volley && !mayVolley(w);
  const ripe = isRipe(w);
  const shot = p.shot ?? swingShot(p, side, at, ripe);
  const incoming = Math.hypot(w.ball.vel.x, w.ball.vel.z);
  const vel = solveShot(at, shot.x, shot.z, shot.speed, shot.clearance);
  if (shot.error) {
    vel.x += shot.error.x;
    vel.y += shot.error.y;
    vel.z += shot.error.z;
  } else {
    vel.x += dx * C.mishit * shot.speed;
    vel.y += dy * C.mishit * shot.speed;
    if (forwardSwing(p, side) < C.blockSwing) {
      const jolt = Math.max(0, incoming - C.jolt);
      vel.y += jolt * 0.35;
      vel.z -= s * jolt * 0.4;
    }
  }
  launch(w, side, vel, events, { kind: shot.kind, volley, perfect: side === 0 && ripe && shot.kind !== 'dink' && Math.hypot(dx, dy) < C.paddleR * 0.6 });
  if (early) events.push({ type: 'fault', side, speed: 0, x: at.x, z: at.z, fault: 'early' });
  else if (volley) w.volleyed[side] = VOLLEY_WATCH;
}

/** Vô-lê khi chân trong kitchen, hoặc bị đà kéo vào sau khi vô-lê, đều là lỗi. */
function watchKitchen(w: World, events: GameEvent[]) {
  for (const side of [0, 1] as const) {
    if (w.volleyed[side] <= 0) continue;
    const b = w.bodies[side];
    if (inKitchen(b, side)) {
      w.volleyed[side] = 0;
      events.push({ type: 'fault', side, speed: 0, x: b.x, z: b.z, fault: 'kitchen' });
    } else w.volleyed[side] = -sign(side) * b.vz > 0.2 ? w.volleyed[side] - STEP : 0;
  }
}

/** Một bước vật lý. Thân và vợt phải được dời trước đó. */
export function step(w: World): GameEvent[] {
  const events: GameEvent[] = [];
  const from = { ...w.ball.pos };
  stepBall(w.ball, events);
  for (const e of events) if (e.type === 'bounce') w.bounced++;
  hitPaddle(w, other(w.lastHit), from, events);
  watchKitchen(w, events);
  return events;
}

export type Contact = Vec & { time: number; volley: boolean; land: { x: number; z: number } | null };

/** Chỗ `side` nên đón bóng. net: đang giữ lưới nên ưu tiên vô-lê, không thì chờ bóng nảy tới đỉnh. */
export function findContact(w: World, side: Side, net: boolean): Contact | null {
  const s = sign(side);
  const b = { pos: { ...w.ball.pos }, vel: { ...w.ball.vel } };
  const events: GameEvent[] = [];
  const plane = HOME.net - 0.6;
  let bounced = w.bounced;
  let land: Contact['land'] = null;
  let volley: Contact | null = null;
  for (let n = 1; n < 900; n++) {
    const before = b.pos.z * s;
    stepBall(b, events);
    for (const e of events) {
      if (e.type !== 'bounce') continue;
      if (e.side !== side) return null; // bóng không qua lưới
      land ??= { x: e.x, z: e.z };
      if (++bounced > 1) return null;
    }
    events.length = 0;
    const { x, y, z } = b.pos;
    const time = n * STEP;
    if (net && !volley && bounced === 0 && mayVolley(w) && before < plane && z * s >= plane && y > 0.3 && y < PADDLE_Y.max) volley = { x, y, z, time, volley: true, land: null };
    if (bounced === 1 && (b.vel.y < 0.25 || z * s > HOME.back + 1.6)) {
      const at = { x, y, z, time, volley: false, land };
      return volley ? { ...volley, land } : at;
    }
  }
  return null;
}
