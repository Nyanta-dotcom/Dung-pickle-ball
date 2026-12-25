import { ARMED, BALL_R, BUFF, C, CHARGE, COURT, FLIGHT_DIST, FOG, FOOT_R, HIT_Y, HOME, LINE, NERF, PULLS, STEP, TAP } from './constants.ts';
import { clamp, inCourt, lerp, random, sign, solveShot, teamOf, type Ball, type Flaw, type GameEvent, type Kind, type Point, type Side, type Vec } from './physics.ts';

/** Ý định của người chơi hoặc máy. Hai bên dùng chung kiểu này, nên máy không làm được gì hơn người. */
export type Intent = {
  move: Point; // hướng chạy, độ dài tối đa 1
  aim: Point; // điểm ngắm trên sân đối thủ
  hold: boolean; // chuột trái đang giữ
  lob: boolean; // chuột phải đang giữ
  skill: boolean; // phím skill đang giữ
};
export const makeIntent = (side: Side): Intent => ({ move: { x: 0, z: 0 }, aim: { x: 0, z: -sign(side) * 4 }, hold: false, lob: false, skill: false });

export type Player = {
  pos: Point;
  vel: Point;
  held: number; // giây đã giữ chuột trái, 0 là không giữ
  lobbing: boolean; // chuột phải ở bước trước
  shot: { kind: Kind; power: number; age: number } | null; // cú đánh đang sẵn sàng
  gap: number; // khoảng cách tới bóng ở bước trước
  speed: number; // lần tốc độ chạy
  error: number; // lần sai số
  buff: number; // giây còn được Trò chơi ngàn năm tăng sức
  stun: number; // giây còn đứng khựng
  nerf: boolean; // đang bị kéo vào lãnh địa của đối thủ
  pet: number; // con gacha đang bám theo, theo thứ tự PULLS
  petLeft: number; // giây con đó còn tác dụng
};
/** Trong lãnh địa: mỗi đội còn ai trên sân, và ai là người bị bắt vào. */
export type Duel = { pair: [number, number]; foe: number };
export type World = {
  ball: Ball;
  players: Player[]; // 2 hoặc 4 người, đội của từng người theo teamOf
  lastHit: Side;
  hitter: number; // người đánh cú cuối
  taker: number; // người bên kia sẽ đỡ cú đó: cú giao thì theo luật, các cú sau thì ai tiện hơn
  hitId: number; // tăng sau mỗi cú đánh
  hits: number; // số cú đánh trong pha, kể cả cú giao
  bounces: number; // số lần nảy từ cú đánh cuối
  server: number;
  box: number; // ô nhận giao nằm bên x dương (1) hay âm (-1)
  live: boolean; // false: pha đã xong, vợt không chạm được bóng
  fog: [number, number]; // giây còn lại của sương mù che mắt từng đội
  duel: Duel | null; // pha này đánh trong lãnh địa
  seed: number;
};

export const makePlayer = (side: Side): Player => ({
  pos: { x: 0, z: sign(side) * HOME.back }, vel: { x: 0, z: 0 }, held: 0, lobbing: false, shot: null, gap: 99, speed: 1, error: 1, buff: 0, stun: 0, nerf: false, pet: 0, petLeft: 0,
});

/** Con gacha đang có tác dụng lên người này. */
export const petOf = (p: Player) => (p.petLeft > 0 ? PULLS[p.pet] : null);
/** Tốc độ chạy và sai số, đã tính cả skill. */
export const runSpeed = (p: Player) => C.run * p.speed * (p.buff > 0 ? BUFF.speed : 1) * (p.nerf ? NERF.speed : 1) * (petOf(p)?.speed ?? 1);
const mistake = (p: Player) => p.error * (p.buff > 0 ? BUFF.error : 1) * (p.nerf ? NERF.error : 1) * (petOf(p)?.error ?? 1);

/** Người bị để lại bên ngoài khi hai người khác vào lãnh địa. */
export const outside = (w: World, i: number) => !!w.duel && !w.duel.pair.includes(i);
/** Đội này còn hai người trên sân. */
export const paired = (w: World) => w.players.length > 2 && !w.duel;
/** Nhìn từ phía đội này thì bóng nằm trong hoặc sau tường sương, và không bay vọt qua trên đầu sương. */
export const behindFog = (w: World, side: Side) => w.ball.pos.z * sign(side) < FOG.deep && w.ball.pos.y < FOG.high;
/** Sương mù đang che bóng khỏi mắt đội này. */
export const blind = (w: World, side: Side) => w.fog[side] > 0 && behindFog(w, side);

export const inKitchen = (p: Player) => Math.abs(p.pos.z) - FOOT_R <= COURT.kitchen && Math.abs(p.pos.x) - FOOT_R <= COURT.halfW;
export const gapTo = (p: Player, ball: Vec) => Math.hypot(ball.x - p.pos.x, ball.z - p.pos.z);
/** Luật hai lần nảy: cú giao và cú trả giao đều phải để nảy rồi mới được đánh. */
export const mustWait = (w: World, side: Side) => w.live && w.lastHit !== side && w.hits <= 2 && w.bounces === 0;
/** Chỗ này có tính là trong không. Cú giao phải vào ô chéo và không được chạm vạch kitchen. */
export const landsIn = (w: World, x: number, z: number) =>
  inCourt(x, z) && (w.hits !== 1 || (Math.abs(z) > COURT.kitchen + BALL_R && x * w.box >= -LINE / 2 - BALL_R));
/** Bóng đang ở bên mình, trong tầm với, và tới lượt mình đánh. Cú giao chỉ người nhận giao được đỡ. */
export const canHit = (w: World, i: number, side = teamOf(i)) =>
  w.live && w.lastHit !== side && (w.hits > 1 || w.taker === i) && !mustWait(w, side) && w.bounces < 2 && w.ball.pos.z * sign(side) > 0 && w.ball.pos.y > HIT_Y.min && w.ball.pos.y < HIT_Y.max && gapTo(w.players[i], w.ball.pos) < C.reach;

/** Bóng đã ngang tầm vợt, phía trước ngực một chút: lúc đẹp nhất để đánh. */
export const atHand = (p: Player, side: Side, ball: Vec) => (p.pos.z - ball.z) * sign(side) < 0.4;

/** Hướng chạy để dừng đúng ở goal, giảm ga khi gần tới. */
export function steer(p: Player, goal: Point): Point {
  const dx = goal.x - p.pos.x;
  const dz = goal.z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) return { x: 0, z: 0 };
  const pace = Math.min(1, (Math.sqrt(2 * C.brake * d) / runSpeed(p)) * 0.8);
  return { x: (dx / d) * pace, z: (dz / d) * pace };
}

/** 0-1: lực ứng với số giây đã giữ chuột. */
export const charge = (held: number) => clamp((held - TAP) / (CHARGE - TAP), 0, 1);

function move(p: Player, side: Side, want: Point) {
  const size = Math.max(1, Math.hypot(want.x, want.z));
  const top = runSpeed(p) * lerp(1, C.chargeRun, charge(p.held)); // giữ lực thì chạy chậm lại
  const dx = (want.x / size) * top - p.vel.x;
  const dz = (want.z / size) * top - p.vel.z;
  const rate = want.x || want.z ? C.accel : C.brake;
  const k = Math.min(1, (rate * STEP) / (Math.hypot(dx, dz) || 1));
  p.vel.x += dx * k;
  p.vel.z += dz * k;
  p.pos.x += p.vel.x * STEP;
  p.pos.z += p.vel.z * STEP;
  const s = sign(side);
  const stop = { x: clamp(p.pos.x, -4.7, 4.7), z: s * clamp(p.pos.z * s, FOOT_R + 0.15, 10) };
  if (stop.x !== p.pos.x) p.vel.x = 0;
  if (stop.z !== p.pos.z) p.vel.z = 0;
  Object.assign(p.pos, stop);
}

/** Nút bấm thành cú đánh sẵn sàng: nhấn nhanh là dink, giữ rồi thả là đánh mạnh, chuột phải là lốp. */
function arm(p: Player, i: Intent) {
  if (p.shot && (p.shot.age += STEP) > ARMED) p.shot = null;
  if (i.hold) p.held += STEP;
  else if (p.held > 0) {
    p.shot = p.held < TAP ? { kind: 'dink', power: 0, age: 0 } : { kind: 'drive', power: charge(p.held), age: 0 };
    p.held = 0;
  }
  if (i.lob && !p.lobbing) p.shot = { kind: 'lob', power: 0, age: 0 };
  p.lobbing = i.lob;
}

/** Giây bay mong muốn. Dink và lốp đổi theo căn bậc hai quãng đường, đánh mạnh thì giữ nguyên tốc độ. */
export function flightTime(kind: Kind, power: number, dist: number) {
  const far = dist / FLIGHT_DIST[kind];
  if (kind === 'drive') return lerp(C.driveSlow, C.driveFast, power) * far;
  return (kind === 'dink' ? C.dinkTime : C.lobTime) * Math.sqrt(far);
}

/** Vận tốc cú đánh chưa có sai số. Trợ lực kéo dài thời gian bay vừa đủ qua lưới, nhưng chỉ tới một mức. */
export function planShot(from: Vec, aim: Point, kind: Kind, power: number): { vel: Vec; clear: boolean } {
  const time = flightTime(kind, power, Math.hypot(aim.x - from.x, aim.z - from.z));
  let shot = solveShot(from, aim, time);
  const most = 1 + C.stretch * C.assist;
  for (let k = 1.04; !shot.clear && k <= most; k += 0.04) shot = solveShot(from, aim, time * k);
  return shot;
}

const ERROR = { dink: 'errorDink', drive: 'errorDrive', lob: 'errorLob' } as const;
const wobble = (w: World) => random(w) + random(w) + random(w) - 1.5; // gần giống phân bố chuông, trong khoảng -1,5 tới 1,5

export function strike(w: World, i: number, aim: Point, events: GameEvent[]) {
  const p = w.players[i];
  const side = teamOf(i);
  const { kind, power, age } = p.shot!;
  const { pos, vel } = w.ball;
  const shot = planShot(pos, aim, kind, power);
  // Sớm: thả nút lâu rồi bóng mới tới. Muộn: bóng đã trôi ra sau lưng.
  const early = (age / ARMED) ** 2;
  const late = clamp(((pos.z - p.pos.z) * sign(side)) / 0.8, 0, 1);
  const costs: [Flaw, number][] = [
    [early > late ? 'early' : 'late', C.errorTiming * Math.max(early, late)],
    ['far', C.errorReach * clamp(gapTo(p, pos) / C.reach, 0, 1) ** 3],
    ['run', C.errorRun * (Math.hypot(p.vel.x, p.vel.z) / C.run)],
    ['fast', w.hits ? C.errorFast * clamp((Math.hypot(vel.x, vel.y, vel.z) - 9) / 10, 0, 1.4) : 0],
    ['force', w.hits ? 0 : C.errorServe * power ** 2],
  ];
  const strain = costs.reduce((sum, [, cost]) => sum + cost, 0);
  const worst = costs.reduce((a, b) => (b[1] > a[1] ? b : a));
  const loose = mistake(p) * (1 - 0.7 * C.assist);
  const spread = C[ERROR[kind]] * loose * (1 + strain) * Math.hypot(shot.vel.x, shot.vel.y, shot.vel.z);
  // Bị ép thì bóng bổng và chậm lại: vẫn rơi gần chỗ ngắm nhưng đối thủ có thời gian đập.
  const lift = w.hits ? C.popup * loose * strain * random(w) : 0;
  const time = Math.hypot(aim.x - pos.x, aim.z - pos.z) / Math.hypot(shot.vel.x, shot.vel.z);
  const slow = 1 / (1 + (2 * lift) / (C.gravity * time));
  Object.assign(vel, {
    x: shot.vel.x * slow + wobble(w) * spread * sign(side), // lệch theo hướng của người đánh, để hai bên lưới nhìn trận như nhau
    y: shot.vel.y + lift + wobble(w) * spread,
    z: shot.vel.z * slow + wobble(w) * spread * sign(side),
  });
  events.push({ type: 'hit', side, by: i, kind, speed: Math.hypot(vel.x, vel.y, vel.z), volley: w.hits > 0 && w.bounces === 0, flaw: worst[1] > 0.7 ? worst[0] : null });
  p.shot = null;
  w.lastHit = side;
  w.hitter = i;
  w.hitId++;
  w.hits++;
  w.bounces = 0;
}

/** Chạy, rồi vung nếu đang sẵn sàng. Vợt chờ bóng tới ngang tầm tay mới vung, không với ngay khi bóng vừa vào tầm. */
export function stepPlayer(w: World, i: number, wish: Intent, events: GameEvent[]) {
  const p = w.players[i];
  const side = teamOf(i);
  if (p.stun > 0) {
    // Giật mình: chân khựng lại, mất cả cú đánh đang chuẩn bị.
    p.stun -= STEP;
    Object.assign(p, { held: 0, shot: null, gap: gapTo(p, w.ball.pos) });
    return move(p, side, { x: 0, z: 0 });
  }
  move(p, side, wish.move);
  arm(p, wish);
  const gap = gapTo(p, w.ball.pos);
  const leaving = gap >= p.gap || atHand(p, side, w.ball.pos) || (p.shot !== null && p.shot.age > ARMED - STEP * 2);
  p.gap = gap;
  if (!p.shot || !canHit(w, i) || !leaving) return;
  strike(w, i, wish.aim, events);
}
