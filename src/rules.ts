import { BALL_R, FEED, LEVELS, STEP } from './constants.ts';
import { makeAi, stepAi, type Ai } from './ai.ts';
import { inCourt, other, random, sign, solveShot, stepBall, type GameEvent, type Side } from './physics.ts';
import { launched, makePlayer, stepPlayer, type Intent, type World } from './player.ts';

export type State = 'rally' | 'point';
export type Reason = 'net' | 'out' | 'double' | 'missed';
export type Game = {
  state: State;
  timer: number; // giây đã ở trong trạng thái hiện tại
  world: World;
  ai: Ai;
  level: number;
  loser: Side;
  reason: Reason;
};

export function newGame(seed: number): Game {
  const world: World = {
    ball: { pos: { x: 0, y: BALL_R, z: 0 }, vel: { x: 0, y: 0, z: 0 } },
    players: [makePlayer(0), makePlayer(1)],
    lastHit: 1, hitId: 0, bounces: 0, live: false, seed,
  };
  const g: Game = { state: 'rally', timer: 0, world, ai: makeAi(1), level: 0, loser: 0, reason: 'out' };
  feed(g);
  return g;
}

function enter(g: Game, state: State) {
  g.state = state;
  g.timer = 0;
}

/** Giai đoạn 2: máy phát một quả dễ sang bên người chơi để tập. Giai đoạn 3 thay bằng giao bóng. */
function feed(g: Game) {
  const w = g.world;
  const s = sign(1);
  Object.assign(w.ball.pos, { x: w.players[1].pos.x, y: FEED.y, z: s * FEED.z });
  Object.assign(w.ball.vel, solveShot(w.ball.pos, { x: (random(w) - 0.5) * 3, z: 3.6 + random(w) * 1.4 }, FEED.time).vel);
  launched(w, 1);
  w.live = true;
  enter(g, 'rally');
}

/** Pha bóng hỏng vì sự kiện này thì trả về bên hỏng và lý do. */
function judge(w: World, e: GameEvent): { loser: Side; reason: Reason } | null {
  if (e.type !== 'bounce') return null;
  const { lastHit, bounces } = w;
  if (bounces > 1) return { loser: other(lastHit), reason: e.side !== lastHit && inCourt(e.x, e.z) ? 'double' : 'missed' };
  if (e.side === lastHit) return { loser: lastHit, reason: 'net' };
  return inCourt(e.x, e.z) ? null : { loser: lastHit, reason: 'out' };
}

/** Một bước game: ý định -> người -> bóng -> luật. foe: thay máy bằng ý định khác, dùng khi mô phỏng. */
export function tick(g: Game, mine: Intent, foe = stepAi(g.ai, g.world, 1, LEVELS[g.level])): GameEvent[] {
  const w = g.world;
  const events: GameEvent[] = [];
  g.timer += STEP;
  stepPlayer(w, 0, mine, events);
  stepPlayer(w, 1, foe, events);
  const before = events.length;
  stepBall(w.ball, events);
  for (const e of events.slice(before)) {
    if (e.type === 'bounce') w.bounces++;
    if (g.state !== 'rally') continue;
    const lost = judge(w, e);
    if (!lost) continue;
    Object.assign(g, lost);
    w.live = false;
    enter(g, 'point');
  }
  if (g.state === 'point' && g.timer >= FEED.wait) feed(g);
  return events;
}
