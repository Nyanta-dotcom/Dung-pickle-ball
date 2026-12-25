import { ARMED, CHARGE, COURT, HIT_Y, HOME, SERVE, STEP, TAP, type Level } from './constants.ts';
import { clamp, lerp, predictPath, random, sign, teamOf, type Point, type Sample, type Side, type Vec } from './physics.ts';
import { blind, landsIn, makeIntent, outside, paired, planShot, runSpeed, steer, type Intent, type Player, type World } from './player.ts';

export type Ai = {
  intent: Intent;
  seen: number; // hitId đã xử lý
  wait: number; // giây phản xạ còn lại
  serve: number; // giây đã cầm bóng chờ giao
  home: number; // đứng chờ cách lưới bao xa
  force: number; // giây giữ nút cho cú giao
  habit: number; // 0-1, gần đây đối thủ hay đánh sâu vào góc tới mức nào
  plan: { at: Point; time: number; release: number; hold: number; lob: boolean } | null; // đứng đâu, bao lâu nữa bóng tới, thả nút sớm bao nhiêu, giữ bao lâu
};
export const makeAi = (side: Side): Ai => ({ intent: makeIntent(side), seen: -1, wait: 0, serve: 0, home: HOME.back, force: 0, habit: 0, plan: null });

const spread = (w: World, size: number) => (random(w) * 2 - 1) * size;

const gap = (p: Player, s: Sample) => Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z);
/** Chạy hết sức vẫn còn thiếu bao nhiêu mét mới với tới bóng ở điểm này. */
const shortOf = (p: Player, s: Sample) => Math.max(0, gap(p, s) - 0.6 - runSpeed(p) * Math.max(0, s.time - 0.1));

/** Chỗ đón bóng: chỗ kịp chạy tới, bóng càng cao càng tốt để đập. Vô-lê thì phải đứng hẳn ngoài kitchen. */
function pickSpot(w: World, i: number, path: Sample[]) {
  const p = w.players[i];
  const side = teamOf(i);
  let best: Sample | null = null;
  let cost = Infinity;
  for (const s of path) {
    const z = s.pos.z * sign(side);
    if (s.bounces === 0 && w.hits <= 2) continue; // phải chờ nảy
    if (z < (s.bounces ? 0.3 : HOME.net) || s.bounces > 1 || s.pos.y < 0.2 || s.pos.y > HIT_Y.max - 0.3) continue;
    // Gần lưới thì đập được dốc, xa lưới thì bóng cao cũng ít lợi hơn.
    const c = shortOf(p, s) * 5 - Math.min(s.pos.y, 1.9) + z * 0.06;
    if (c < cost) [best, cost] = [s, c];
  }
  return best;
}

/** Đánh đôi: ai trong đội tới chỗ đón bóng dễ hơn thì người đó đỡ. */
export function claim(w: World, side: Side): number {
  if (w.duel) return w.duel.pair[side];
  if (w.players.length === 2) return side;
  const path = predictPath(w.ball);
  const [a, b] = [side, side + 2].map((i) => {
    const spot = pickSpot(w, i, path);
    return spot ? shortOf(w.players[i], spot) * 5 + gap(w.players[i], spot) : Infinity;
  });
  return a <= b ? side : side + 2;
}

/** Chỗ trống bên kia lưới. Đánh đôi thì trong vài chỗ, lấy chỗ xa cả hai người nhất, nên hay nhắm giữa hai người. */
function openX(w: World, side: Side) {
  const [a, b] = w.players.filter((_, i) => teamOf(i) !== side && !outside(w, i)).map((p) => p.pos.x);
  if (b === undefined) return (a > 0 ? -1 : 1) * lerp(1.2, COURT.halfW - 0.45, random(w));
  const room = (x: number) => Math.min(Math.abs(x - a), Math.abs(x - b));
  return [-2.35, -1.2, 0, 1.2, 2.35].reduce((best, x) => (room(x) > room(best) ? x : best)) + spread(w, 0.25);
}

function decide(ai: Ai, w: World, i: number, level: Level) {
  const side = teamOf(i);
  const me = w.players[i];
  const s = sign(side);
  // Đang đánh chuẩn thì cứ đánh mạnh vào chỗ trống. 2v2 thì ít chỗ trống nên giữ lối cũ, trừ khi bóng của mình đi rất nhanh.
  if (me.fx.rooster || (me.fx.puzzle && !w.players[2])) level = { ...level, dink: level.dink * 0.3, power: 0.95, place: 0.95 };
  const path = predictPath(w.ball);
  const land = path.find((q) => q.bounces === 1);
  ai.plan = null;
  if (!land || land.pos.z * s < 0) return; // bóng không qua lưới
  const deep = Math.abs(land.pos.x) > 1.6 && Math.abs(land.pos.z) > 4;
  ai.habit = lerp(ai.habit, deep ? 1 : 0, 0.3);
  if (w.taker !== i) return; // bóng của đồng đội
  // Nhìn bằng mắt nên có lúc nhầm: để yên bóng trong sân, hoặc đánh cả bóng ra ngoài.
  if (!landsIn(w, land.pos.x + spread(w, level.eye), land.pos.z + spread(w, level.eye))) return;
  const spot = pickSpot(w, i, path);
  if (!spot) return;
  const near = Math.abs(spot.pos.z) < 3.8;
  const high = spot.pos.y > COURT.netSide + 0.15;
  const smash = spot.pos.y > 1.5;
  // Phải chạy gần hết sức mới tới nơi thì trả bóng an toàn, đừng cố ăn điểm.
  const rush = gap(me, spot) - 0.6 > runSpeed(me) * (spot.time - 0.15) * 0.6;
  const roll = random(w);
  // Pha càng dài càng nôn nóng: bớt dink, đánh mạnh hơn, nhắm góc nhiều hơn.
  const itch = Math.max(0, w.hits - level.patience);
  const calm = level.dink + 0.35 - itch * 0.05;
  const soft = !high && roll < (near ? calm : level.dink * (Math.abs(spot.pos.z) < 6 ? 0.5 : 0.15)); // thả bóng từ cuối sân rất dễ vướng lưới
  const lob = !soft && !high && random(w) < level.lob;
  let power = clamp(level.power + (smash ? 0.4 : high ? 0.35 : 0) + Math.min(0.4, itch * 0.03) + spread(w, 0.15), 0.05, 1);
  if (!paired(w)) ai.home = (soft || near || smash) && random(w) < level.net ? HOME.net : near ? 3.6 : HOME.back; // thả bóng ngắn hay đập xong thì theo lên lưới
  let x = spread(w, COURT.halfW - 0.6);
  if (random(w) < level.place + (smash ? 0.25 : 0) + itch * 0.03) x = openX(w, side);
  ai.intent.aim = { x, z: -s * (soft ? 1.35 : lob ? 5.6 : smash ? lerp(4.2, 5.8, random(w)) : high && near ? lerp(3.2, 5, random(w)) : lerp(4.6, 5.8, random(w))) };
  if (rush && !high && itch < 12) {
    power *= 0.4;
    ai.intent.aim.x *= 0.6;
  }
  // Bóng thấp thì đánh nhẹ lại cho qua lưới. Trừ hao vì lúc chạm bóng có thể đã rơi thêm.
  if (!soft && !lob) power = clearPower({ ...spot.pos, y: spot.pos.y - (smash ? 0.6 : 0.25) }, ai.intent.aim, power);
  // Đứng lệch sang trái bóng để đánh thuận tay, hơi lùi sau bóng; không kịp thì với tay ở phía đang đứng, kể cả trái tay. Vô-lê thì phải lùi khỏi kitchen, người non tay hay đứng lấn.
  const back = Math.abs(spot.pos.z) + 0.35;
  ai.plan = {
    at: { x: spot.pos.x + (rush ? clamp(me.pos.x - spot.pos.x, -0.75, 0.75) : -s * 0.5), z: s * (spot.bounces ? back : Math.max(back, HOME.net) - random(w) * level.feet) },
    time: spot.time,
    release: 0.06 + spread(w, level.timing),
    hold: soft ? STEP * 6 : lob ? 0 : TAP + power * (CHARGE - TAP),
    lob,
  };
}

/** Lực lớn nhất không quá `power` mà bóng vẫn qua được lưới. */
function clearPower(from: Vec, aim: Point, power: number) {
  while (power > 0.1 && !planShot(from, aim, 'drive', power).clear) power -= 0.15;
  return Math.max(0, power);
}

/** Đánh đôi: đứng chờ cách lưới bao xa. Đội giao phải ở lại cuối sân tới khi đánh xong cú thứ ba; sau đó cả đội tìm cách lên lưới. */
function pairHome(w: World, i: number, level: Level) {
  const now = Math.max(HOME.net, Math.abs(w.players[i].pos.z));
  const free = w.hits >= (teamOf(w.server) === teamOf(i) ? 3 : 2);
  if (!free || w.lastHit !== teamOf(i)) return now;
  return now < 3.8 || random(w) < 0.35 + level.net * 0.65 ? HOME.net : now;
}

/** Máy: chờ hết phản xạ, đoán chỗ đón, chạy tới, bấm nút như người. */
export function stepAi(ai: Ai, w: World, i: number, level: Level): Intent {
  const { intent } = ai;
  const side = teamOf(i);
  const s = sign(side);
  const p = w.players[i];
  const mate = paired(w) ? w.players[i ^ 2] : null;
  p.speed = level.speed;
  p.error = level.error;
  if (ai.seen !== w.hitId) {
    ai.seen = w.hitId;
    ai.plan = null;
    ai.wait = level.reaction * (1 - ai.habit * level.read * 0.7); // quen bài rồi thì đón trước
    intent.hold = intent.lob = false;
    if (mate && w.live) ai.home = pairHome(w, i, level);
  }
  // Bóng còn trong sương thì chưa biết bay đi đâu.
  if (w.live && w.lastHit !== side && !blind(w, side) && ai.wait > 0 && (ai.wait -= STEP) <= 0) decide(ai, w, i, level);

  const { plan } = ai;
  if (!w.live) ai.home = HOME.back;
  // Chờ cú kế thì đứng hơi lệch về phía bóng. Đánh đôi thì mỗi người giữ một nửa sân, đồng đội sang bên này thì mình sang bên kia.
  const lane = mate ? (p.pos.x >= mate.pos.x ? 1.45 : -1.45) : 0;
  let goal = plan?.at ?? { x: lane + w.ball.pos.x * (mate ? 0.18 : 0.25), z: s * ai.home };
  if (w.hits === 0 || (w.hits === 1 && teamOf(w.server) !== side && !plan)) goal = p.pos; // chờ giao thì đứng yên
  if (plan) {
    plan.time -= STEP;
    const { time, release, hold } = plan;
    intent.hold = !plan.lob && time < release + hold && time > release;
    intent.lob = plan.lob && time < release && time > -ARMED;
    if (time < -ARMED) ai.plan = null;
  }
  // Giao bóng: ngắm quanh giữa ô, giữ nút theo sức của từng mức.
  ai.serve = w.hits === 0 && w.server === i ? ai.serve + STEP : 0;
  if (ai.serve === STEP) {
    intent.aim = { x: w.box * (1.5 + spread(w, 0.9)), z: -s * lerp(4.2, 5.7, random(w)) };
    const power = clearPower(w.ball.pos, intent.aim, clamp(level.serve + spread(w, 0.2), SERVE.power, 1));
    ai.force = power > SERVE.power ? TAP + ((power - SERVE.power) / (1 - SERVE.power)) * (CHARGE - TAP) : TAP / 2;
  }
  if (ai.serve) intent.hold = ai.serve > 0.8 && ai.serve < 0.8 + ai.force;
  intent.move = steer(p, goal);
  return intent;
}
