import { makeAi, stepAi, type Ai } from './ai.ts';
import { BALL_R, C, COURT, LEVELS, POINT, SERVE, SLIDE, STEP, WIN } from './constants.ts';
import { clamp, inCourt, lerp, other, sign, stepBall, type GameEvent, type Point, type Side } from './physics.ts';
import { inKitchen, landsIn, makeIntent, makePlayer, steer, stepPlayer, strike, type Intent, type World } from './player.ts';

export type State = 'menu' | 'serve' | 'rally' | 'point' | 'win' | 'lose';
export type Reason = 'net' | 'out' | 'box' | 'serveKitchen' | 'double' | 'missed' | 'kitchen' | 'slide';
/** Thống kê cả trận, xem ở màn hình kết thúc. */
export type Stats = {
  longest: number; // số cú của pha dài nhất
  fastest: number; // m/s, cú nhanh nhất của người chơi
  winners: number; // điểm mà máy không đỡ được
  faults: Partial<Record<Reason, number>>; // vì sao người chơi mất điểm
};
const noStats = (): Stats => ({ longest: 0, fastest: 0, winners: 0, faults: {} });

export type Game = {
  state: State;
  timer: number; // giây đã ở trong trạng thái hiện tại
  world: World;
  ai: Ai;
  level: number;
  score: [number, number];
  toss: number; // giây từ lúc thả nút giao, 0 là chưa giao
  force: number; // 0-1, lực cú giao
  fresh: boolean; // đã buông chuột từ khi pha trước kết thúc, để một lần bấm không vừa bỏ qua vừa giao
  stats: Stats;
  slide: [number, number]; // giây còn lại mà mỗi bên phải giữ chân ngoài kitchen sau cú vô-lê
  loser: Side;
  reason: Reason;
};

export function newGame(seed: number): Game {
  const world: World = {
    ball: { pos: { x: 0, y: BALL_R, z: 0 }, vel: { x: 0, y: 0, z: 0 } },
    players: [makePlayer(0), makePlayer(1)],
    lastHit: 1, hitId: 0, hits: 0, bounces: 0, server: 0, box: -1, live: false, seed,
  };
  const g: Game = { state: 'menu', timer: 0, world, ai: makeAi(1), level: 0, score: [0, 0], toss: 0, force: 0, fresh: true, stats: noStats(), slide: [0, 0], loser: 1, reason: 'out' };
  toServe(g);
  g.state = 'menu';
  return g;
}

export function startMatch(g: Game, level: number) {
  g.level = level;
  g.score = [0, 0];
  g.stats = noStats();
  g.ai = makeAi(1);
  g.loser = 1; // người chơi giao trước
  toServe(g);
}

export const toMenu = (g: Game) => enter(g, 'menu');

function enter(g: Game, state: State) {
  g.state = state;
  g.timer = 0;
}

/** Chỗ đứng của pha tới: điểm người giao chẵn thì giao từ bên phải của họ, lẻ thì bên trái. */
function spots(g: Game) {
  const server = other(g.loser);
  const s = sign(server);
  const x = g.score[server] % 2 ? -s : s;
  const at: Point[] = [];
  at[server] = { x: x * SERVE.x, z: s * SERVE.back };
  at[g.loser] = { x: -x * SERVE.receiveX, z: -s * SERVE.back };
  return { server, box: -x, at };
}

function toServe(g: Game) {
  const w = g.world;
  const { server, box, at } = spots(g);
  Object.assign(w, { server, box, live: false, hits: 0, bounces: 0 });
  w.players.forEach((p, i) => Object.assign(p, { pos: { ...at[i] }, vel: { x: 0, z: 0 }, held: 0, shot: null }));
  g.slide = [0, 0];
  g.toss = 0;
  holdBall(w);
  enter(g, 'serve');
}

/** Bóng nằm trên tay người giao; lift: đang được tung lên bao nhiêu mét. */
function holdBall(w: World, lift = 0) {
  const { pos } = w.players[w.server];
  const s = sign(w.server);
  const { x, y, z } = SERVE.ball;
  Object.assign(w.ball.pos, { x: pos.x + s * x, y: y + lift, z: pos.z - s * z });
  Object.assign(w.ball.vel, { x: 0, y: 0, z: 0 });
}

/** Điểm ngắm khi giao luôn nằm trong ô chéo. Trợ lực càng cao thì càng cách xa các vạch. */
export function serveAim(w: World, aim: Point): Point {
  const s = -sign(w.server);
  const inset = 0.05 + C.assist * 0.4;
  return {
    x: w.box * clamp(aim.x * w.box, inset, COURT.halfW - inset),
    z: s * clamp(aim.z * s, COURT.kitchen + inset, COURT.halfL - inset),
  };
}

/** Pha bóng hỏng vì cú nảy này thì trả về bên hỏng và lý do. */
function judge(w: World, side: Side, x: number, z: number): [Side, Reason] | null {
  const { lastHit } = w;
  if (w.bounces > 1) return [other(lastHit), side !== lastHit && inCourt(x, z) ? 'double' : 'missed'];
  if (side === lastHit) return [lastHit, 'net'];
  if (landsIn(w, x, z)) return null;
  if (!inCourt(x, z)) return [lastHit, 'out'];
  return [lastHit, Math.abs(z) <= COURT.kitchen + BALL_R ? 'serveKitchen' : 'box'];
}

/** Kết thúc pha, đúng một điểm. Nếu vừa xong mà người thắng lại phạm lỗi thì điểm đó chuyển sang bên kia. */
function lose(g: Game, loser: Side, reason: Reason) {
  if (g.state === 'point') {
    if (g.loser === loser) return;
    g.score[g.loser]++;
    g.score[loser]--;
  } else {
    g.score[other(loser)]++;
    g.world.live = false;
    enter(g, 'point');
  }
  g.loser = loser;
  g.reason = reason;
}

/** Ghi thống kê khi một pha vừa kết thúc hẳn. */
function record({ stats, world, loser, reason }: Game) {
  stats.longest = Math.max(stats.longest, world.hits);
  if (loser === 0) stats.faults[reason] = (stats.faults[reason] ?? 0) + 1;
  else if (reason === 'missed' || reason === 'double') stats.winners++;
}

/** Đang ở điểm quyết định của bên nào: ghi thêm một điểm là thắng. */
export const matchPoint = ({ score }: Game): Side | null => {
  const lead: Side = score[0] > score[1] ? 0 : 1;
  return score[lead] >= WIN.score - 1 && score[lead] - score[other(lead)] >= WIN.lead - 1 ? lead : null;
};

const STAY = makeIntent(0);

/** Một bước game: ý định -> người -> bóng -> luật. foe: thay máy bằng ý định khác, dùng khi mô phỏng. */
export function tick(g: Game, mine: Intent, foe = stepAi(g.ai, g.world, 1, LEVELS[g.level])): GameEvent[] {
  const w = g.world;
  const events: GameEvent[] = [];
  if (g.state === 'menu') return events;
  g.timer += STEP;
  const pressed = mine.hold || mine.lob;
  if (!pressed) g.fresh = true;
  if (g.state === 'rally') g.fresh = false;
  else if (g.state === 'serve' && !g.fresh) mine = { ...mine, hold: false, lob: false };
  else if (g.state === 'point' && g.fresh && pressed && g.timer > POINT.walk) {
    g.timer = POINT.time; // bấm để khỏi chờ
    g.fresh = false;
  }
  let intents = [mine, foe];

  if (g.state === 'serve') {
    const p = w.players[w.server];
    const wish = intents[w.server];
    intents[w.server] = { ...wish, move: STAY.move }; // người giao đứng tại chỗ
    // Thả nút sớm quá thì cú giao vẫn được giữ lại tới lúc giao được.
    if (p.shot && !g.toss && g.timer > SERVE.wait) {
      g.toss = STEP;
      g.force = lerp(SERVE.power, 1, p.shot.power);
    }
    if (g.toss && (g.toss += STEP) >= SERVE.toss) {
      p.shot = { kind: 'drive', power: g.force, age: 0 };
      strike(w, w.server, serveAim(w, wish.aim), events);
      w.live = true;
      enter(g, 'rally');
    }
  } else if (g.state !== 'rally') {
    // Hết pha thì tự đi về chỗ của pha tới.
    const walk = g.state === 'point' && g.timer > POINT.walk;
    if (walk) intents = spots(g).at.map((at, i) => ({ ...STAY, move: steer(w.players[i], at) }));
    else if (g.state !== 'point') intents = [STAY, STAY];
  }
  stepPlayer(w, 0, intents[0], events);
  stepPlayer(w, 1, intents[1], events);

  // Luật kitchen: cấm vô-lê khi chân chạm kitchen, và cấm trượt vào ngay sau cú vô-lê.
  for (const side of [0, 1] as const) {
    if (g.slide[side] <= 0) continue;
    g.slide[side] -= STEP;
    if (inKitchen(w.players[side])) lose(g, side, 'slide');
  }
  for (const e of events) {
    if (e.type !== 'hit') continue;
    if (e.side === 0) g.stats.fastest = Math.max(g.stats.fastest, e.speed);
    if (!e.volley) continue;
    if (inKitchen(w.players[e.side])) lose(g, e.side, 'kitchen');
    else g.slide[e.side] = SLIDE;
  }

  if (g.state === 'serve') {
    // Nửa sau của nhịp giao thì tay buông, bóng nhích lên rồi rơi về đúng chỗ vợt đánh.
    const u = clamp((g.toss / SERVE.toss - 0.4) / 0.6, 0, 1);
    holdBall(w, 0.48 * u * (1 - u));
    return events;
  }
  const before = events.length;
  stepBall(w.ball, events);
  for (const e of events.slice(before)) {
    if (e.type !== 'bounce') continue;
    w.bounces++;
    const lost = g.state === 'rally' && judge(w, e.side, e.x, e.z);
    if (lost) lose(g, ...lost);
  }
  if (g.state === 'point' && g.timer >= POINT.time) {
    record(g);
    const top = Math.max(...g.score);
    if (top >= WIN.score && top - Math.min(...g.score) >= WIN.lead) enter(g, g.score[0] === top ? 'win' : 'lose');
    else toServe(g);
  }
  return events;
}
