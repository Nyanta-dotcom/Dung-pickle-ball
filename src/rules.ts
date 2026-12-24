import { makeAi, stepAi, type Ai } from './ai.ts';
import { BALL_R, C, COURT, LEVELS, POINT, SERVE, SLIDE, STEP, WIN } from './constants.ts';
import { clamp, inCourt, other, sign, stepBall, type GameEvent, type Point, type Side } from './physics.ts';
import { inKitchen, landsIn, makeIntent, makePlayer, steer, stepPlayer, strike, type Intent, type World } from './player.ts';

export type State = 'menu' | 'serve' | 'rally' | 'point' | 'win' | 'lose';
export type Reason = 'net' | 'out' | 'box' | 'serveKitchen' | 'double' | 'missed' | 'kitchen' | 'slide';
export type Game = {
  state: State;
  timer: number; // giây đã ở trong trạng thái hiện tại
  world: World;
  ai: Ai;
  level: number;
  score: [number, number];
  toss: number; // giây từ lúc nhấn giao, 0 là chưa nhấn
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
  const g: Game = { state: 'menu', timer: 0, world, ai: makeAi(1), level: 0, score: [0, 0], toss: 0, slide: [0, 0], loser: 1, reason: 'out' };
  toServe(g);
  g.state = 'menu';
  return g;
}

export function startMatch(g: Game, level: number) {
  g.level = level;
  g.score = [0, 0];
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

function holdBall(w: World) {
  const { pos } = w.players[w.server];
  const s = sign(w.server);
  const { x, y, z } = SERVE.ball;
  Object.assign(w.ball.pos, { x: pos.x + s * x, y, z: pos.z - s * z });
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

const STAY = makeIntent(0);

/** Một bước game: ý định -> người -> bóng -> luật. foe: thay máy bằng ý định khác, dùng khi mô phỏng. */
export function tick(g: Game, mine: Intent, foe = stepAi(g.ai, g.world, 1, LEVELS[g.level])): GameEvent[] {
  const w = g.world;
  const events: GameEvent[] = [];
  if (g.state === 'menu') return events;
  g.timer += STEP;
  let intents = [mine, foe];

  if (g.state === 'serve') {
    const p = w.players[w.server];
    const wish = intents[w.server];
    intents[w.server] = { ...wish, move: STAY.move }; // người giao đứng tại chỗ
    if (p.shot) {
      if (!g.toss && g.timer > SERVE.wait) g.toss = STEP;
      p.shot = null;
    }
    if (g.toss && (g.toss += STEP) >= SERVE.toss) {
      p.shot = { kind: 'drive', power: SERVE.power, age: 0 };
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
    if (e.type !== 'hit' || !e.volley) continue;
    if (inKitchen(w.players[e.side])) lose(g, e.side, 'kitchen');
    else g.slide[e.side] = SLIDE;
  }

  if (g.state === 'serve') {
    holdBall(w);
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
    const top = Math.max(...g.score);
    if (top >= WIN.score && top - Math.min(...g.score) >= WIN.lead) enter(g, g.score[0] === top ? 'win' : 'lose');
    else toServe(g);
  }
  return events;
}
