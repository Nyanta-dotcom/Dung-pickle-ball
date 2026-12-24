import { AI_SERVE_DELAY, C, COURT, HOME, POINT_DELAY, REST, SERVE, STEP, TOSS_TIME, WIN_LEAD, WIN_SCORE } from './constants.ts';
import { clamp, inCourt, launch, makeBody, makePaddle, movePaddle, other, random, sign, solveShot, step, type GameEvent, type Side, type World } from './physics.ts';
import { makeMover, playerPaddle, runTo, stepAi, track, type Mover } from './players.ts';

export type State = 'menu' | 'serve' | 'rally' | 'point' | 'win' | 'lose';
export type Reason = 'net' | 'out' | 'double' | 'short' | 'kitchen' | 'early';
export type Input = {
  x: number; // vợt so với thân
  z: number;
  press: boolean; // giao bóng
  toggle: boolean; // lên lưới hoặc lùi về
};
export type Game = {
  state: State;
  timer: number; // giây đã ở trong trạng thái hiện tại
  world: World;
  movers: [Mover, Mover];
  score: [number, number];
  server: Side;
  toss: number; // giây từ lúc tung bóng, 0 là đang cầm
  cords: number; // số lần bóng chạm lưới, để tính lại đường bóng
  loser: Side;
  reason: Reason;
};

export function newGame(seed: number): Game {
  const world: World = {
    ball: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } },
    bodies: [makeBody(0), makeBody(1)],
    paddles: [makePaddle(0), makePaddle(1)],
    lastHit: 1, hitId: 0, hits: 0, bounced: 0, volleyed: [0, 0], live: false, seed,
  };
  const g: Game = { state: 'menu', timer: 0, world, movers: [makeMover(), makeMover()], score: [0, 0], server: 0, toss: 0, cords: 0, loser: 0, reason: 'out' };
  holdBall(g);
  return g;
}

function enter(g: Game, state: State) {
  g.state = state;
  g.timer = 0;
}

export function startMatch(g: Game) {
  if (g.state !== 'menu' && g.state !== 'win' && g.state !== 'lose') return;
  g.score = [0, 0];
  g.server = 0;
  readyToServe(g);
}

function readyToServe(g: Game) {
  const w = g.world;
  w.live = false;
  w.hits = w.bounced = 0;
  w.volleyed = [0, 0];
  w.lastHit = g.server;
  g.movers = [makeMover(), makeMover()];
  enter(g, 'serve');
  holdBall(g);
}

export function matchWinner([a, b]: [number, number]): Side | null {
  if (Math.max(a, b) < WIN_SCORE || Math.abs(a - b) < WIN_LEAD) return null;
  return a > b ? 0 : 1;
}

/** Chỗ người chơi đang nhắm giao: sang ngang là hướng, đẩy vợt tới là giao sâu. Luôn quá kitchen. */
export function serveTarget(input: Pick<Input, 'x' | 'z'>) {
  return { x: clamp(input.x * 1.2, -1.3, 1.3), z: -clamp(4.6 + (-input.z - REST.z) * 3.2, COURT.kitchen + 0.5, COURT.halfL - 0.45) };
}

function holdBall(g: Game) {
  const { ball, bodies } = g.world;
  const s = sign(g.server);
  const b = bodies[g.server];
  g.toss = 0;
  Object.assign(ball.pos, { x: b.x + s * SERVE.x, y: SERVE.y, z: b.z - s * SERVE.z });
  Object.assign(ball.vel, { x: 0, y: 0, z: 0 });
}

/** Bóng nhấc nhẹ khỏi tay rồi rơi về đúng chỗ cũ sau TOSS_TIME. */
function toss(g: Game, input: Input): GameEvent[] {
  const w = g.world;
  g.toss += STEP;
  w.ball.pos.y = SERVE.y + (C.gravity * g.toss * Math.max(0, TOSS_TIME - g.toss)) / 2;
  if (g.toss < TOSS_TIME) return [];
  const events: GameEvent[] = [];
  const to = g.server === 0 ? serveTarget(input) : { x: (random(w) * 2 - 1) * C.ai.wide, z: 4 + random(w) * 2.2 };
  launch(w, g.server, solveShot(w.ball.pos, to.x, to.z, SERVE.speed), events, { kind: 'drive' });
  w.live = true;
  enter(g, 'rally');
  return events;
}

/** Ai mất điểm vì sự kiện này, hoặc null nếu pha bóng tiếp tục. */
function judge(g: Game, e: GameEvent): { loser: Side; reason: Reason } | null {
  const { lastHit, bounced, hits } = g.world;
  if (e.type === 'fault') return { loser: e.side, reason: e.fault! };
  if (e.type !== 'bounce') return null;
  if (bounced > 1) return { loser: other(lastHit), reason: 'double' };
  if (e.side === lastHit) return { loser: lastHit, reason: 'net' };
  if (!inCourt(e.x, e.z)) return { loser: lastHit, reason: 'out' };
  if (hits === 1 && Math.abs(e.z) <= COURT.kitchen) return { loser: lastHit, reason: 'short' };
  return null;
}

function afterPoint(g: Game) {
  const winner = matchWinner(g.score);
  if (winner !== null) return enter(g, winner === 0 ? 'win' : 'lose');
  g.server = other(g.loser); // thắng pha bóng thì được giao
  readyToServe(g);
}

/** Đi lại vào vị trí giữa hai pha bóng. */
function settle(g: Game, side: Side) {
  const w = g.world;
  const s = sign(side);
  const b = w.bodies[side];
  // Người giao đứng sau vạch, người đỡ lùi thêm một chút.
  const dz = s * (g.state === 'serve' && g.server !== side ? HOME.back + 0.2 : HOME.back) - b.z;
  b.vx = clamp(-b.x * 4, -4, 4);
  b.vz = clamp(dz * 4, -4.6, 4.6);
  b.x += b.vx * STEP;
  b.z += b.vz * STEP;
  if (side === 0) return;
  movePaddle(w.paddles[1], b, b.x - REST.x, b.z + REST.z, 1);
}

/** Một bước game: input + máy -> vật lý -> luật. */
export function tick(g: Game, input: Input): GameEvent[] {
  const w = g.world;
  g.timer += STEP;
  const [me, foe] = g.movers;

  if (g.state !== 'rally') {
    settle(g, 0);
    settle(g, 1);
    playerPaddle(me, w, input.x, input.z);
    if (g.state === 'serve') {
      if (g.toss > 0) return toss(g, input);
      holdBall(g);
      const ready = Math.abs(w.bodies[g.server].z) > HOME.back - 0.1 && Math.abs(w.bodies[other(g.server)].z) > HOME.back - 0.4;
      return ready && (g.server === 0 ? input.press : g.timer >= AI_SERVE_DELAY) ? toss(g, input) : [];
    }
    if (g.state !== 'point') return [];
    const events = step(w);
    if (g.timer >= POINT_DELAY) afterPoint(g);
    return events;
  }

  if (input.toggle) me.net = !me.net;
  track(me, w, 0, g.cords);
  runTo(me, w, 0, C.run, clamp((-input.z - 0.9) / 0.3, 0, 1));
  playerPaddle(me, w, input.x, input.z);
  stepAi(foe, w, g.cords);
  const events = step(w);
  for (const e of events) {
    if (e.type === 'net') g.cords++;
    const lost = judge(g, e);
    if (!lost) continue;
    Object.assign(g, lost);
    g.score[other(g.loser)]++;
    w.live = false;
    me.contact = foe.contact = null;
    enter(g, 'point');
    break;
  }
  return events;
}
