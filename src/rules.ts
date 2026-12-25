import { claim, makeAi, stepAi, type Ai } from './ai.ts';
import { BALL_R, C, COURT, HOME, LEVELS, LOOT, ME, POINT, SERVE, SKILLS, SLIDE, STEP, WIN, type Level } from './constants.ts';
import { clamp, inCourt, lerp, other, sign, stepBall, teamOf, type GameEvent, type Point, type Side } from './physics.ts';
import { inKitchen, landsIn, makeIntent, makePlayer, outside, paired, steer, stepPlayer, strike, type Duel, type Intent, type World } from './player.ts';
import { affect, canCast, passTime, rewinds, roll, sceneTime, skillOf, targetOf, wantsSkill, wearOff } from './skills.ts';

/** skill: cảnh ra chiêu, cả sân đứng yên rồi tiếp tục như cũ. */
export type State = 'menu' | 'skill' | 'serve' | 'rally' | 'point' | 'win' | 'lose';
export type Reason = 'net' | 'out' | 'box' | 'serveKitchen' | 'double' | 'missed' | 'kitchen' | 'slide';
/** Thống kê cả trận của một người, xem ở màn hình kết thúc. */
export type Stats = {
  longest: number; // số cú của pha dài nhất
  fastest: number; // m/s, cú nhanh nhất
  winners: number; // điểm mà bên kia không đỡ được cú của mình
  faults: Partial<Record<Reason, number>>; // vì sao mình làm mất điểm
};
/** Những gì cần để dựng lại đầu một pha. */
export type Round = { score: [number, number]; loser: Side; server: number; right: [number, number]; duel: Duel | null };
const noStats = (): Stats => ({ longest: 0, fastest: 0, winners: 0, faults: {} });

export type Game = {
  state: State;
  timer: number; // giây đã ở trong trạng thái hiện tại
  world: World;
  ais: Ai[]; // mỗi người một bộ, chỉ dùng khi máy điều khiển người đó
  cast: number[]; // mỗi chỗ đứng là nhân vật nào, theo thứ tự CAST
  level: Level; // sức của máy
  skills: boolean; // trận này có dùng skill
  cool: number[]; // giây hồi chiêu còn lại của từng người
  called: boolean[]; // phím skill của từng người ở bước trước
  armed: boolean[]; // đã bấm, chờ tới lúc ra chiêu được
  missed: number[]; // từng người đã quay gacha trượt 5 sao mấy lần liền
  act: { by: number; foe: number; back: State; timer: number; pull: number } | null; // ai đang ra chiêu, nhắm vào ai, xong thì về đâu, quay ra con nào (-1: không phải gacha)
  now: Round | null; // đầu pha đang chơi
  was: Round | null; // đầu pha trước
  clock: number; // số bước đã chạy, không về 0 khi sang trận mới
  right: [number, number]; // đánh đôi: ai của mỗi đội đang giữ ô bên phải
  score: [number, number];
  toss: number; // giây từ lúc thả nút giao, 0 là chưa giao
  force: number; // 0-1, lực cú giao
  fresh: boolean; // đã buông chuột từ khi pha trước kết thúc, để một lần bấm không vừa bỏ qua vừa giao
  stats: Stats[];
  slide: number[]; // giây còn lại mà mỗi người phải giữ chân ngoài kitchen sau cú vô-lê
  loser: Side;
  by: number; // người làm mất điểm
  reason: Reason;
};

export function newGame(seed: number): Game {
  const world: World = {
    ball: { pos: { x: 0, y: BALL_R, z: 0 }, vel: { x: 0, y: 0, z: 0 } },
    players: [], lastHit: 1, hitter: 1, taker: 0, hitId: 0, hits: 0, bounces: 0, server: 1, box: -1, live: false, fog: [0, 0], duel: null, seed,
  };
  const g: Game = {
    state: 'menu', timer: 0, clock: 0, world, ais: [], cast: [], level: LEVELS[1], skills: true, cool: [], called: [], armed: [], missed: [], act: null, now: null, was: null,
    right: [0, 1], score: [0, 0], toss: 0, force: 0, fresh: true, stats: [], slide: [], loser: 1, by: 1, reason: 'out',
  };
  startMatch(g, [ME, 0]);
  g.state = 'menu';
  return g;
}

/** cast: nhân vật ở từng chỗ, hai người là đánh đơn, bốn người là đánh đôi. */
export function startMatch(g: Game, cast: number[]) {
  g.cast = [...cast];
  g.cool = cast.map((_, i) => SKILLS[skillOf(g, i)].cool / 2);
  g.called = cast.map(() => false);
  g.armed = cast.map(() => false);
  g.missed = cast.map(() => 0);
  g.act = g.now = g.was = null;
  g.ais = cast.map((_, i) => makeAi(teamOf(i)));
  g.stats = cast.map(noStats);
  g.world.players = cast.map((_, i) => makePlayer(teamOf(i)));
  Object.assign(g.world, { server: 1, fog: [0, 0] });
  g.right = [0, 1];
  g.score = [0, 0];
  g.loser = 1; // đội người chơi giao trước
  toServe(g);
}

export const toMenu = (g: Game) => enter(g, 'menu');

function enter(g: Game, state: State) {
  g.state = state;
  g.timer = 0;
}

/**
 * Chỗ đứng của pha tới: điểm đội giao chẵn thì người bên phải giao, lẻ thì người bên trái.
 * Đánh đôi: đội vừa giao vừa thắng thì hai người đổi ô, nên vẫn người cũ giao; người giao bên kia lưới, chéo ô, là người nhận.
 */
function spots(g: Game, duel: Duel | null = null) {
  const team = other(g.loser);
  const s = sign(team);
  const even = g.score[team] % 2 === 0;
  const x = even ? s : -s;
  const right: Game['right'] = [...g.right];
  const pair = g.cast.length > 2;
  if (pair && teamOf(g.world.server) === team) right[team] ^= 2;
  const inBox = (side: Side) => (pair && !even ? right[side] ^ 2 : right[side]);
  const server = duel?.pair[team] ?? inBox(team);
  const taker = duel?.pair[g.loser] ?? inBox(g.loser);
  const at: Point[] = [];
  at[server] = { x: x * SERVE.x, z: s * SERVE.back };
  at[taker] = { x: -x * SERVE.receiveX, z: -s * SERVE.back };
  if (pair) {
    at[server ^ 2] = { x: -x * SERVE.receiveX, z: s * SERVE.back };
    at[taker ^ 2] = { x: x * SERVE.receiveX, z: -s * (HOME.net + 0.2) };
  }
  return { server, taker, right, box: -x, at };
}

function toServe(g: Game, duel: Duel | null = null) {
  const w = g.world;
  w.duel = duel;
  g.was = g.now;
  g.now = { score: [...g.score], loser: g.loser, server: w.server, right: [...g.right], duel };
  const { server, taker, right, box, at } = spots(g, duel);
  g.right = right;
  Object.assign(w, { server, taker, hitter: server, box, live: false, hits: 0, bounces: 0 });
  w.players.forEach((p, i) => Object.assign(p, { pos: { ...at[i] }, vel: { x: 0, z: 0 }, held: 0, shot: null }));
  if (duel) w.players[duel.foe].fx.cave = STEP;
  for (const ai of g.ais) ai.serve = 0; // pha bị dựng lại giữa chừng thì máy giao lại từ đầu
  g.slide = at.map(() => 0);
  g.toss = 0;
  holdBall(w);
  enter(g, 'serve');
}

/** Dựng lại đầu một pha đã chơi, có thể đổi người đấu. */
function replay(g: Game, { score, loser, server, right, duel }: Round, was: Round | null = null) {
  Object.assign(g, { score: [...score], loser, right: [...right] });
  g.world.server = server;
  toServe(g, duel);
  g.was = was;
}

/** Skill chỉ ra được ở đầu pha. */
const EARLY = ['cave', 'loot'];
/** Bấm skill: bấm sớm quá thì những skill chờ đầu pha còn nhớ, các skill khác thì thôi. */
function callSkills(g: Game, intents: Intent[]) {
  intents.forEach(({ skill, aim }, i) => {
    if (g.act) return; // người khác vừa ra chiêu, xong cảnh mới xét tiếp
    if (skill && !g.called[i] && g.skills && g.cool[i] <= 0) g.armed[i] = canCast(g, i) || EARLY.includes(skillOf(g, i));
    g.called[i] = skill;
    if (!g.armed[i] || !canCast(g, i)) return;
    g.armed[i] = false;
    g.cool[i] = SKILLS[skillOf(g, i)].cool;
    g.act = { by: i, foe: targetOf(g, i, aim.x), back: g.state, timer: g.timer, pull: skillOf(g, i) === 'gacha' ? roll(g, i) : -1 };
    enter(g, 'skill');
  });
}

/** Cảnh ra chiêu vừa xong. */
function release(g: Game, { by, foe, back, timer, pull }: NonNullable<Game['act']>) {
  const undo = rewinds(g);
  g.act = null;
  if (undo) g.world.players.forEach(wearOff);
  if (undo) return replay(g, (back === 'serve' ? g.was : g.now)!);
  if (skillOf(g, by) === 'cave') {
    const pair: Duel['pair'] = teamOf(by) === 0 ? [by, foe] : [foe, by];
    return replay(g, { ...g.now!, duel: { pair, foe } }, g.was);
  }
  affect(g, by, pull);
  enter(g, back);
  g.timer = timer;
}

/** Bóng nằm trên tay người giao; lift: đang được tung lên bao nhiêu mét. */
function holdBall(w: World, lift = 0) {
  const { pos } = w.players[w.server];
  const s = sign(teamOf(w.server));
  const { x, y, z } = SERVE.ball;
  Object.assign(w.ball.pos, { x: pos.x + s * x, y: y + lift, z: pos.z - s * z });
  Object.assign(w.ball.vel, { x: 0, y: 0, z: 0 });
}

/** Điểm ngắm khi giao luôn nằm trong ô chéo. Trợ lực càng cao thì càng cách xa các vạch. */
export function serveAim(w: World, aim: Point): Point {
  const s = -sign(teamOf(w.server));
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

/** Đội này thắng pha đang đánh thì được mấy điểm. */
export const prize = ({ world: { players } }: Game, side: Side) => (players.some((p, i) => teamOf(i) === side && p.fx.loot) ? LOOT : 1);

/** Kết thúc pha và tính điểm. Nếu vừa xong mà người thắng lại phạm lỗi thì điểm đó chuyển sang bên kia. */
function lose(g: Game, loser: Side, reason: Reason, by: number) {
  if (g.state === 'point') {
    if (g.loser === loser) return;
    g.score[loser] -= prize(g, loser);
  } else {
    g.world.live = false;
    enter(g, 'point');
  }
  g.score[other(loser)] += prize(g, other(loser));
  g.loser = loser;
  g.by = by;
  g.reason = reason;
}

/** Ghi thống kê khi một pha vừa kết thúc hẳn. */
function record({ stats, world, loser, by, reason }: Game) {
  stats.forEach((s, i) => {
    s.longest = Math.max(s.longest, world.hits);
    if (by === i) s.faults[reason] = (s.faults[reason] ?? 0) + 1;
    else if (world.hitter === i && teamOf(i) !== loser && (reason === 'missed' || reason === 'double')) s.winners++;
  });
}

/** Đang ở điểm quyết định của bên nào: thắng pha này là thắng trận. */
export const matchPoint = (g: Game): Side | null => {
  const lead: Side = g.score[0] > g.score[1] ? 0 : 1;
  return [lead, other(lead)].find((side) => {
    const then = g.score[side] + prize(g, side);
    return then >= WIN.score && then - g.score[other(side)] >= WIN.lead;
  }) ?? null;
};

const STAY = makeIntent(0);
const BODY = 0.6; // mét, hai đồng đội đứng gần nhau nhất

/** Hai đồng đội không đứng chồng lên nhau: sát quá thì cùng dạt sang hai bên. */
function separate(w: World) {
  if (!paired(w)) return;
  const [a, b, c, d] = w.players;
  for (const [p, q] of [[a, c], [b, d]]) {
    const dx = p.pos.x - q.pos.x;
    if (Math.hypot(dx, p.pos.z - q.pos.z) >= BODY) continue;
    const push = (dx >= 0 ? 1 : -1) * STEP;
    p.pos.x += push;
    q.pos.x -= push;
  }
}

/** Ý định của máy cho người thứ i. */
export function think(g: Game, i: number): Intent {
  if (g.state === 'skill' || outside(g.world, i)) return g.ais[i].intent;
  const intent = stepAi(g.ais[i], g.world, i, g.level);
  intent.skill = wantsSkill(g, i);
  return intent;
}

/** Một bước game: ý định -> người -> bóng -> luật. rest: ý định của những người còn lại, bỏ trống thì máy điều khiển họ. */
export function tick(g: Game, mine: Intent, rest?: Intent[]): GameEvent[] {
  const w = g.world;
  const events: GameEvent[] = [];
  if (g.state === 'menu') return events;
  g.clock++;
  rest ??= g.cast.slice(1).map((_, k) => think(g, k + 1));
  g.timer += STEP;
  if (g.act) {
    if (g.timer >= sceneTime(g)) release(g, g.act);
    return events;
  }
  passTime(g);
  const pressed = mine.hold || mine.lob;
  if (!pressed) g.fresh = true;
  if (g.state === 'rally') g.fresh = false;
  else if (g.state === 'serve' && !g.fresh) mine = { ...mine, hold: false, lob: false };
  else if (g.state === 'point' && g.fresh && pressed && g.timer > POINT.walk) {
    g.timer = POINT.time; // bấm để khỏi chờ
    g.fresh = false;
  }
  let intents = [mine, ...rest];
  callSkills(g, intents);
  if (g.act) return events;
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
    else if (g.state !== 'point') intents = intents.map(() => STAY);
  }
  intents.forEach((wish, i) => outside(w, i) || stepPlayer(w, i, wish, events));
  separate(w);

  // Luật kitchen: cấm vô-lê khi chân chạm kitchen, và cấm trượt vào ngay sau cú vô-lê.
  w.players.forEach((p, i) => {
    if (g.slide[i] <= 0) return;
    g.slide[i] -= STEP;
    if (inKitchen(p)) lose(g, teamOf(i), 'slide', i);
  });
  for (const e of events) {
    if (e.type !== 'hit') continue;
    g.stats[e.by].fastest = Math.max(g.stats[e.by].fastest, e.speed);
    if (w.hits > 1) w.taker = claim(w, other(e.side));
    if (!e.volley) continue;
    if (inKitchen(w.players[e.by])) lose(g, e.side, 'kitchen', e.by);
    else g.slide[e.by] = SLIDE;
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
    if (lost) lose(g, ...lost, lost[0] === w.lastHit ? w.hitter : w.taker);
  }
  if (g.state === 'point' && g.timer >= POINT.time) {
    record(g);
    const top = Math.max(...g.score);
    if (top >= WIN.score && top - Math.min(...g.score) >= WIN.lead) enter(g, g.score[0] === top ? 'win' : 'lose');
    else {
      w.players.forEach(wearOff);
      toServe(g);
    }
  }
  return events;
}
