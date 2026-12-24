import { C, COURT, HOME, LEAN, PADDLE_Y, REACH, REST, STAND, STEP } from './constants.ts';
import { clamp, findContact, inCourt, lerp, moveBody, movePaddle, random, sign, type Contact, type Shot, type Side, type World } from './physics.ts';

/** Việc chạy chỗ, chung cho người chơi và máy: cùng một cách chạy tới bóng rồi về chỗ. */
export type Mover = {
  net: boolean; // muốn giữ lưới
  seen: string;
  contact: Contact | null;
  standX: number; // chỗ đứng khi đón bóng
  wait: number; // giây phản xạ còn lại
  offX: number; // máy đưa vợt lệch bao nhiêu
};
export const makeMover = (): Mover => ({ net: false, seen: '', contact: null, standX: 0, wait: 0, offX: 0 });

/** Tính lại chỗ đón khi có cú đánh mới, bóng sượt lưới, hoặc đổi ý lên lưới. Trả về true nếu vừa tính. */
export function track(m: Mover, w: World, side: Side, cord: number): boolean {
  const key = `${w.hitId}|${m.net}|${cord}`;
  if (m.seen === key) return false;
  m.seen = key;
  m.contact = w.live && w.lastHit !== side ? findContact(w, side, m.net) : null;
  if (!m.contact) return false;
  const s = sign(side);
  const { x } = m.contact;
  const b = w.bodies[side];
  const [fore, back] = [x - s * STAND.fore, x + s * STAND.back];
  m.standX = Math.abs(fore - b.x) < Math.abs(back - b.x) + 0.3 ? fore : back; // hơi ưu tiên thuận tay
  return true;
}

export function runTo(m: Mover, w: World, side: Side, speed: number, lean: number) {
  const s = sign(side);
  const b = w.bodies[side];
  const c = m.contact;
  if (c && m.wait <= 0) {
    const z = c.z * s + STAND.z;
    return moveBody(b, m.standX, s * (c.volley ? Math.max(z, HOME.net) - lean * LEAN : z), speed);
  }
  // Vừa giao bóng thì phải ở lại cuối sân chờ cú trả nảy.
  const stay = w.hits < 2 && w.lastHit === side;
  moveBody(b, clamp(w.ball.pos.x * 0.3, -0.6, 0.6) - s * 0.15, s * (m.net && !stay ? HOME.net - lean * LEAN : HOME.back), speed);
}

/** Bóng còn xa thì đưa vợt sẵn ngang tầm sẽ chạm; tới gần mới bám đúng độ cao của bóng. */
function paddleY(m: Mover, w: World) {
  const c = m.contact;
  if (!c || !w.live) return PADDLE_Y.idle;
  const far = Math.abs(c.z - w.ball.pos.z);
  return far < 1.5 ? w.ball.pos.y : lerp(c.y, PADDLE_Y.idle, clamp((far - 1.5) / 4, 0, 1));
}

/** Vợt người chơi: theo con trỏ, tính từ thân. */
export function playerPaddle(m: Mover, w: World, x: number, z: number) {
  const b = w.bodies[0];
  const p = w.paddles[0];
  let tx = clamp(x, -REACH.x, REACH.x);
  const c = m.contact;
  if (c) {
    const off = c.x - b.x - tx;
    if (Math.abs(off) < 0.75) tx += off * C.magnet;
  }
  const from = p.history.at(-1)!;
  const dx = tx - from.x;
  const dz = clamp(z, -REACH.far, -REACH.near) - from.z;
  const k = Math.min(1 - Math.exp(-C.paddleFollow * STEP), (C.paddleSpeed * STEP) / (Math.hypot(dx, dz) || 1));
  movePaddle(p, b, b.x + from.x + dx * k, b.z + from.z + dz * k, paddleY(m, w));
}

const spread = (w: World, size: number) => (random(w) * 2 - 1) * size;

/** Máy chọn cú đánh: giữ kiên nhẫn ở lưới, thả bóng khi đối thủ đã lên lưới, đập khi bóng cao. */
function chooseShot(w: World, c: Contact, rush: number): Shot {
  const foe = w.bodies[0];
  const foeAtNet = foe.z < 4;
  const near = Math.abs(c.z) < 3.6;
  const away = foe.x > 0 ? -1 : 1;
  const dist = Math.abs(c.z);
  const error = C.ai.aimError * (1 + rush * 1.8 + w.hits * 0.07); // pha càng dài càng dễ hỏng
  const x = away * C.ai.wide * (0.35 + random(w) * 0.65);
  const make = (kind: Shot['kind'], tx: number, z: number, speed: number, loose: number): Shot => ({
    kind, x: tx, z, speed, clearance: 0.22, error: { x: spread(w, error * loose), y: spread(w, error * loose * 0.7), z: spread(w, error * loose) },
  });
  if (c.volley && c.y > C.smashY && near) return make('smash', x, 4.2, C.ai.power * 1.35, 1);
  const wantsSoft = near ? c.y < COURT.netSide || random(w) < C.ai.patience : foeAtNet && random(w) < 0.65;
  if (wantsSoft) return make('dink', x * 0.9, 1.35 + (near ? 0 : random(w) * 0.8), 4.4 + dist * 0.36, 1.1);
  return make('drive', foeAtNet ? foe.x + spread(w, 0.7) : x, foeAtNet ? 4.4 : 5.3, C.ai.power * (0.9 + random(w) * 0.2), 1);
}

/** Máy: phản xạ, đoán bóng ra ngoài, chọn chỗ đứng và cú đánh. */
export function stepAi(m: Mover, w: World, cord: number) {
  const b = w.bodies[1];
  const p = w.paddles[1];
  const fresh = m.seen.split('|')[0] !== String(w.hitId);
  if (track(m, w, 1, cord) && fresh) {
    const c = m.contact!;
    m.wait = C.ai.reaction;
    const out = c.land && !inCourt(c.land.x * 0.97, c.land.z * 0.97); // chỉ bỏ bóng khi thấy ra ngoài rõ
    if (out) m.contact = null;
    else {
      const speed = Math.hypot(w.ball.vel.x, w.ball.vel.z);
      const need = Math.hypot(m.standX - b.x, c.z - STAND.z - b.z) / Math.max(0.1, c.time - m.wait);
      const rush = clamp(need / C.ai.speed - 0.5, 0, 1.5);
      m.offX = spread(w, C.ai.moveError * speed * (1 + rush));
      p.shot = chooseShot(w, c, rush);
      if (w.hits >= 2) m.net ||= p.shot.kind !== 'drive' && random(w) < C.ai.approach;
      else m.net = random(w) < C.ai.approach; // trả giao xong thì lên lưới
      if (m.net) m.seen = `${w.hitId}|true|${cord}`; // chỗ đón đã chọn thì giữ nguyên
    }
  }
  m.wait -= STEP;
  runTo(m, w, 1, C.ai.speed, 0);
  const c = m.wait <= 0 ? m.contact : null;
  const relX = clamp(c ? c.x + m.offX - b.x : -REST.x, -REACH.x, REACH.x);
  const relZ = clamp(c ? c.z - b.z : REST.z, REACH.near, REACH.far);
  const k = 1 - Math.exp(-14 * STEP);
  const last = p.history.at(-1)!;
  movePaddle(p, b, b.x + last.x + (relX - last.x) * k, b.z + last.z + (relZ - last.z) * k, paddleY(m, w));
}

