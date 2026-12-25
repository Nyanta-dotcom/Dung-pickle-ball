import { expect, test } from 'vitest';
import { makeAi, stepAi } from './ai.ts';
import { ARMED, BALL_R, C, CAST, CHARGE, COURT, EFFECTS, FOG, LEVELS, LOOT, ME, PITY, POINT, PULLS, SKILLS, STEP, type Level } from './constants.ts';
import { netTop, solveShot, stepBall, teamOf, type Ball, type GameEvent, type Kind, type Point, type Vec } from './physics.ts';
import { blind, makeIntent, planShot, runSpeed, stepPlayer, strike, type Intent } from './player.ts';
import { createGovernor, LEVELS as QUALITY } from './quality.ts';
import { matchPoint, newGame, startMatch, think, tick, type Game } from './rules.ts';
import { roll } from './skills.ts';

const ball = (pos: Vec, vel: Vec): Ball => ({ pos: { ...pos }, vel: { ...vel } });
/** Bay tới sự kiện đầu tiên. */
const flyTo = (b: Ball) => {
  const events: GameEvent[] = [];
  for (let n = 0; n < 2000 && !events.length; n++) stepBall(b, events);
  return events[0];
};

test('thả từ 1,981 m thì nảy lên trong khoảng 0,762-0,864 m', () => {
  const b = ball({ x: 0, y: 1.981 + BALL_R, z: 3 }, { x: 0, y: 0, z: 0 });
  flyTo(b);
  let top = 0;
  for (let n = 0; n < 240 && b.vel.y > 0; n++) {
    stepBall(b, []);
    top = Math.max(top, b.pos.y - BALL_R);
  }
  expect(top).toBeGreaterThan(0.762);
  expect(top).toBeLessThan(0.864);
});

test('lực cản làm bóng bay ngắn hơn', () => {
  const land = () => {
    const e = flyTo(ball({ x: 0, y: 1, z: 6 }, { x: 0, y: 4, z: -8 }));
    return e.type === 'bounce' ? 6 - e.z : 0;
  };
  const withDrag = land();
  const { drag } = C;
  C.drag = 0;
  const free = land();
  C.drag = drag;
  expect(withDrag).toBeLessThan(free * 0.9);
});

test('bóng rất nhanh không xuyên lưới hay sân', () => {
  for (const x of [-3, 0, 1.7, 3.2]) {
    const b = ball({ x, y: 0.6, z: 1 }, { x: 0, y: 0, z: -90 });
    expect(flyTo(b).type).toBe('net');
    expect(b.pos.z).toBeGreaterThan(0);
  }
  const b = ball({ x: 0, y: 1, z: 3 }, { x: 0, y: -90, z: 0 });
  expect(flyTo(b).type).toBe('bounce');
  expect(b.pos.y).toBeGreaterThanOrEqual(BALL_R);
});

test('dink, đánh mạnh, lốp không sai số rơi cách điểm ngắm dưới 0,15 m', () => {
  const cases: [Kind, number, Vec, number, number][] = [
    ['dink', 0, { x: 1, y: 0.4, z: 2.4 }, -1, -1.3],
    ['dink', 0, { x: -2, y: 0.5, z: 6.4 }, 0.5, -1.4],
    ['drive', 0, { x: 0, y: 0.8, z: 6.5 }, 2.4, -5.8],
    ['drive', 0.5, { x: -1, y: 1, z: 6 }, 2, -5.5],
    ['drive', 1, { x: 0.5, y: 1.6, z: 2.6 }, -2.5, -4.5],
    ['lob', 0, { x: 0, y: 0.4, z: 2.5 }, 1, -6],
    ['lob', 0, { x: 2, y: 0.6, z: 7 }, -2, -6],
  ];
  for (const [kind, power, from, x, z] of cases) {
    const shot = planShot(from, { x, z }, kind, power);
    expect(shot.clear, `${kind} ${power}`).toBe(true);
    const e = flyTo(ball(from, shot.vel));
    expect(e.type).toBe('bounce');
    if (e.type === 'bounce') expect(Math.hypot(e.x - x, e.z - z)).toBeLessThan(0.15);
  }
});

test('bóng thấp mà đánh hết lực thì vướng lưới, bóng cao thì qua; dink rơi trong kitchen nảy thấp hơn lưới', () => {
  const hard = (y: number, z: number) => planShot({ x: 0, y, z }, { x: 0, z: -5 }, 'drive', 1).clear;
  expect(hard(0.4, 6)).toBe(false);
  expect(hard(0.4, 2.5)).toBe(false);
  expect(hard(1.5, 2.5)).toBe(true);
  const b = ball({ x: 0, y: 0.4, z: 2.5 }, planShot({ x: 0, y: 0.4, z: 2.5 }, { x: 0, z: -1.3 }, 'dink', 0).vel);
  const e = flyTo(b);
  expect(e.type === 'bounce' && -e.z < COURT.kitchen).toBe(true);
  let top = 0;
  for (let n = 0; n < 200; n++) {
    stepBall(b, []);
    top = Math.max(top, b.pos.y);
  }
  expect(top).toBeLessThan(netTop(0));
});

/** Bóng đang bay tới người chơi đứng ở (0, 5); nhấn nút theo script. */
function volley(script: (n: number, i: Intent) => void, steps = 240) {
  const w = rally({ x: 0.5, y: 1.2, z: 1 }, { x: 0.5, z: 6.6 }, 0.7, 5).world;
  const i = makeIntent(0);
  const events: GameEvent[] = [];
  for (let n = 0; n < steps; n++) {
    script(n, i);
    stepPlayer(w, 0, i, events);
    stepBall(w.ball, events);
  }
  return events.filter((e) => e.type === 'hit');
}

test('nhấn nhanh là dink, giữ là đánh mạnh, chuột phải là lốp, không nhấn thì không đánh, hết 0,4 giây thì thôi', () => {
  const contact = Math.round(0.45 / STEP);
  expect(volley(() => {})).toHaveLength(0);
  expect(volley((n, i) => (i.hold = n > contact - 30 && n < contact - 10))[0]).toMatchObject({ kind: 'dink' });
  const soft = volley((n, i) => (i.hold = n > contact - 60 && n < contact - 10))[0];
  const full = volley((n, i) => (i.hold = n < contact - 10))[0];
  expect(soft).toMatchObject({ kind: 'drive' });
  expect(full.speed).toBeGreaterThan(soft.speed);
  expect(volley((n, i) => (i.lob = n > contact - 10))[0]).toMatchObject({ kind: 'lob' });
  const g = newGame(1);
  const i = makeIntent(0);
  const p = g.world.players[0];
  i.hold = true;
  stepPlayer(g.world, 0, i, []);
  i.hold = false;
  for (let n = 0; n < (ARMED - 0.05) / STEP; n++) stepPlayer(g.world, 0, i, []);
  expect(p.shot).not.toBeNull();
  for (let n = 0; n < 0.1 / STEP; n++) stepPlayer(g.world, 0, i, []);
  expect(p.shot).toBeNull();
});

test('một cú chỉ tính một lần dù bấm liên tục', () => {
  expect(volley((n, i) => (i.hold = n % 8 < 4), 480)).toHaveLength(1);
});

test('chạy có đà: buông phím thì trượt thêm một đoạn, và không qua được lưới', () => {
  const g = newGame(1);
  const i = makeIntent(0);
  const p = g.world.players[0];
  i.move.z = -1;
  for (let n = 0; n < 120; n++) stepPlayer(g.world, 0, i, []);
  const z = p.pos.z;
  i.move.z = 0;
  for (let n = 0; n < 120; n++) stepPlayer(g.world, 0, i, []);
  expect(z - p.pos.z).toBeGreaterThan(0.3);
  expect(z - p.pos.z).toBeLessThan(1.2);
  i.move.z = -1;
  for (let n = 0; n < 720; n++) stepPlayer(g.world, 0, i, []);
  expect(p.pos.z).toBeGreaterThan(0.2);
});

/** Trận đang giữa pha, máy vừa đánh, bóng bay từ `from` tới `to`, người chơi đứng ở (0, z). */
function rally(from: Vec, to: Point, time: number, z: number, hits = 5) {
  const g = newGame(3);
  startMatch(g, [ME, 0]);
  const w = g.world;
  g.state = 'rally';
  Object.assign(w, { live: true, hits, lastHit: 1, taker: 0, bounces: 0 });
  w.players[0].pos = { x: 0, z };
  Object.assign(w.ball.pos, from);
  Object.assign(w.ball.vel, solveShot(from, to, time).vel);
  return g;
}
const idle = [makeIntent(1)];
/** Chạy tới khi hết pha, máy đứng yên. */
function finish(g: Game, script: (n: number, i: Intent) => void = () => {}) {
  const i = makeIntent(0);
  const events: GameEvent[] = [];
  for (let n = 0; n < 2400 && g.state !== 'point'; n++) {
    script(n, i);
    events.push(...tick(g, i, idle));
  }
  return events;
}

/** Giao bóng tới đúng chỗ này, không sai số, không ai đánh trả. */
function serveTo(x: number, z: number, time = 1.1) {
  const g = newGame(1);
  startMatch(g, [ME, 0]);
  const w = g.world;
  g.state = 'rally';
  Object.assign(w, { live: true, hits: 1, lastHit: 0, bounces: 0 });
  Object.assign(w.ball.vel, solveShot(w.ball.pos, { x, z }, time).vel);
  const before = finish(g);
  return { g, before };
}

test('giao bóng: đúng ô, sai ô, chạm vạch kitchen, ra ngoài', () => {
  // Điểm 0: người chơi giao từ bên phải (x dương) sang ô x âm của đối thủ.
  expect(newGame(1).world.players[0].pos.x).toBeGreaterThan(0);
  expect(serveTo(-1.5, -5).g).toMatchObject({ loser: 1, score: [1, 0] });
  expect(serveTo(-0.02, -5).g.loser).toBe(1); // chạm vạch giữa vẫn đúng ô
  expect(serveTo(1.5, -5).g).toMatchObject({ loser: 0, reason: 'box', score: [0, 1] });
  expect(serveTo(-1.5, -COURT.kitchen, 1.4).g).toMatchObject({ loser: 0, reason: 'serveKitchen' });
  expect(serveTo(-1.5, -7).g).toMatchObject({ loser: 0, reason: 'out' });
});

test('giao chạm lưới rồi vào đúng ô thì chơi tiếp', () => {
  // Dò một cú giao sượt mép lưới mà vẫn rơi vào ô.
  for (let vy = 2; vy < 6; vy += 0.02) {
    const g = newGame(1);
    startMatch(g, [ME, 0]);
    g.state = 'rally';
    Object.assign(g.world, { live: true, hits: 1, lastHit: 0 });
    Object.assign(g.world.ball.vel, { x: -4, y: vy, z: -20 });
    const events = finish(g);
    if (events[0].type !== 'net' || events[1].type !== 'bounce' || events[1].side !== 1 || Math.abs(events[1].z) < COURT.kitchen + 0.1) continue;
    expect(g).toMatchObject({ loser: 1, score: [1, 0] });
    return;
  }
  throw new Error('không tìm được cú giao sượt lưới');
});

test('nhấn để giao; bóng vào ô chéo; điểm lẻ thì giao từ bên trái', () => {
  for (const mine of [0, 1]) {
    const g = newGame(4);
    startMatch(g, [ME, 0]);
    g.score = [mine - 1, 0];
    if (mine) {
      g.state = 'rally';
      g.world.live = true;
      Object.assign(g.world, { hits: 5, lastHit: 1 });
      Object.assign(g.world.ball, { pos: { x: 0, y: 1, z: -1 }, vel: { x: 0, y: 0, z: -5 } });
    } else g.score = [0, 0];
    const i = makeIntent(0);
    let land: GameEvent | undefined;
    for (let n = 0; n < 2400 && !land; n++) {
      i.hold = g.state === 'serve' && g.timer > 0.6 && g.timer < 0.7;
      const e = tick(g, i, idle);
      if (g.world.hits === 1) land = e.find((q) => q.type === 'bounce');
    }
    expect(Math.sign(g.world.players[0].pos.x)).toBe(mine ? -1 : 1);
    expect(land?.type === 'bounce' && Math.sign(land.x)).toBe(mine ? 1 : -1);
    expect(g.state).toBe('rally');
  }
});

test('hai lần nảy: vợt không vung trước khi bóng giao nảy', () => {
  const press = (n: number, i: Intent) => (i.lob = n % 20 < 10);
  const early = finish(rally({ x: -0.5, y: 1.2, z: 1 }, { x: -0.5, z: 5.6 }, 0.7, 5, 1), press);
  const [first, second] = early.map((e) => e.type);
  expect([first, second]).toEqual(['bounce', 'hit']);
  const later = finish(rally({ x: 0.5, y: 1.2, z: 1 }, { x: 0.5, z: 5.6 }, 0.7, 5, 3), press);
  expect(later[0]).toMatchObject({ type: 'hit', volley: true });
});

test('kitchen: vô-lê trong kitchen là lỗi, đánh bóng đã nảy thì hợp lệ', () => {
  const tap = (n: number, i: Intent) => (i.lob = n % 20 < 10);
  const bad = rally({ x: 0.4, y: 1.4, z: -3 }, { x: 0.4, z: 4 }, 0.9, 1.8);
  finish(bad, tap);
  expect(bad).toMatchObject({ loser: 0, reason: 'kitchen', score: [0, 1] });
  const good = rally({ x: 0.4, y: 1, z: -2 }, { x: 0.4, z: 1.2 }, 0.9, 1.8);
  const events = finish(good, tap);
  expect(events.find((e) => e.type === 'hit')).toMatchObject({ volley: false });
  expect(good.reason).not.toBe('kitchen');
});

test('vô-lê ngoài rồi trượt vào kitchen là lỗi, kể cả khi pha vừa xong, và vẫn chỉ có một điểm', () => {
  const g = rally({ x: 0.4, y: 1.4, z: -3 }, { x: 0.4, z: 5 }, 0.8, 2.9);
  const events = finish(g, (n, i) => {
    i.lob = n % 20 < 10;
    if (g.world.lastHit === 0) i.move.z = -1;
  });
  expect(events.some((e) => e.type === 'hit' && e.volley)).toBe(true);
  expect(g).toMatchObject({ loser: 0, reason: 'slide', score: [0, 1] });

  const late = rally({ x: 0, y: 1, z: -3 }, { x: 0, z: 5 }, 0.8, 2.6);
  Object.assign(late, { state: 'point', loser: 1, score: [4, 2], slide: [0.4, 0] });
  const run = makeIntent(0);
  run.move.z = -1;
  for (let n = 0; n < 200; n++) tick(late, run, idle);
  expect(late).toMatchObject({ loser: 0, reason: 'slide', score: [3, 3] });
});

test('chạm vạch là trong, nảy hai lần thì mất điểm', () => {
  const line = rally({ x: 0, y: 1, z: -5 }, { x: COURT.halfW, z: COURT.halfL }, 1, 3);
  finish(line);
  expect(line).toMatchObject({ loser: 0, reason: 'missed' });
  const out = rally({ x: 0, y: 1, z: -5 }, { x: 0, z: COURT.halfL + 0.2 }, 1, 3);
  finish(out);
  expect(out).toMatchObject({ loser: 1, reason: 'out', score: [1, 0] });
  const short = rally({ x: 0, y: 1, z: -3 }, { x: 0, z: 1 }, 1, 6.9);
  finish(short);
  expect(short).toMatchObject({ loser: 0, reason: 'double' });
});

test('thắng khi đủ 11 điểm và hơn 2', () => {
  const next = (score: [number, number]) => {
    const g = newGame(1);
    startMatch(g, [ME, 0]);
    Object.assign(g, { state: 'point', score, loser: score[0] > score[1] ? 1 : 0 });
    while (g.state === 'point') tick(g, makeIntent(0), idle);
    return g.state;
  };
  expect(next([11, 9])).toBe('win');
  expect(next([11, 10])).toBe('serve');
  expect(next([10, 12])).toBe('lose');
  expect(next([10, 8])).toBe('serve');
});

test('giao bóng: nhấn ngay khi vừa vào pha vẫn được tính, giữ thì mạnh hơn nhấn', () => {
  const serve = (seconds: number) => {
    const g = newGame(3);
    startMatch(g, [ME, 0]);
    const press = makeIntent(0);
    for (let n = 0; n < 480; n++) {
      press.hold = n * STEP < seconds;
      for (const e of tick(g, press, idle)) if (e.type === 'hit') return e.speed;
    }
    throw new Error('không giao');
  };
  expect(serve(CHARGE)).toBeGreaterThan(serve(0.05) * 1.25);
});

test('hết pha: bấm thì bỏ qua thời gian chờ, và lần bấm đó không giao luôn quả sau', () => {
  const g = newGame(1);
  startMatch(g, [ME, 0]);
  Object.assign(g, { state: 'point', loser: 1, reason: 'missed', fresh: false });
  g.world.hits = 9;
  const press = makeIntent(0);
  let waited = 0;
  for (; g.state === 'point'; waited += STEP) {
    press.hold = waited > 0.1;
    tick(g, press, idle);
  }
  expect(waited).toBeLessThan(POINT.time * 0.7);
  expect(g.stats[0]).toMatchObject({ longest: 9, winners: 1 });
  for (let n = 0; n < 480; n++) tick(g, press, idle);
  expect(g).toMatchObject({ state: 'serve', toss: 0 });
});

test('điểm quyết định: 10 điểm và dẫn trước', () => {
  const at = (a: number, b: number) => matchPoint({ ...newGame(1), score: [a, b] });
  expect([at(10, 3), at(4, 10), at(10, 10), at(12, 11), at(9, 0)]).toEqual([0, 1, null, 0, null]);
});

test('chất lượng hình: chậm thì hạ, mượt lâu thì nâng lại, nấc đã hỏng hai lần thì thôi', () => {
  const govern = createGovernor();
  const top = QUALITY.length - 1;
  const run = (level: number, dt: number, seconds: number) => {
    for (let t = 0; t < seconds; t += dt) level = govern(level, dt);
    return level;
  };
  expect(run(top, 1 / 60, 10)).toBe(top);
  let level = top;
  for (let i = 0; i < 2; i++) {
    while (level === top) level = govern(level, 0.03);
    expect(level).toBe(top - 1);
    level = run(level, 1 / 60, 30);
    expect(level).toBe(i ? top - 1 : top);
  }
});

/** Máy đấu máy, bên 0 dùng `mine`, bên 1 dùng mức `level`. */
function duel(seed: number, level: number, mine: Level, matches: number) {
  const g = newGame(seed);
  Object.assign(g, { level: LEVELS[level], skills: false });
  const me = makeAi(0);
  const out = { won: 0, rallies: 0, hits: 0, longest: 0, trace: 0, by: {} as Record<string, number>, why: {} as Record<string, number> };
  let kinds: string[] = [];
  for (let m = 0; m < matches; m++) {
    startMatch(g, [ME, 0]);
    for (let n = 0; g.state !== 'win' && g.state !== 'lose'; n++) {
      if (n > 3600 / STEP) throw new Error('trận không kết thúc');
      const { state } = g;
      const sum = g.score[0] + g.score[1];
      for (const e of tick(g, stepAi(me, g.world, 0, mine))) {
        if (e.type !== 'hit') continue;
        out.hits++;
        if (e.side === 0) kinds.push(e.kind);
      }
      const { pos } = g.world.ball;
      if (!Number.isFinite(pos.x + pos.y + pos.z)) throw new Error('NaN');
      if (state === 'rally') out.longest = Math.max(out.longest, g.timer);
      if (state !== 'rally' || g.state !== 'point') continue;
      expect(g.score[0] + g.score[1]).toBe(sum + 1);
      out.rallies++;
      out.trace += pos.x * 7 + pos.z;
      const why = `${g.loser} ${g.reason}`;
      out.why[why] = (out.why[why] ?? 0) + 1;
      // Điểm nhờ dink: cú cuối là dink, hoặc cú dink ép đối thủ trả bổng để đập ở cú kế.
      const by = kinds.slice(-2).includes('dink') ? 'dink' : kinds.at(-1)!;
      if (g.loser === 1) out.by[by] = (out.by[by] ?? 0) + 1;
      kinds = [];
    }
    if (g.state === 'win') out.won++;
  }
  return out;
}

test('máy đấu máy: trận nào cũng kết thúc, cùng seed ra cùng kết quả', () => {
  const a = duel(5, 0, LEVELS[0], 3);
  expect(a.hits / a.rallies).toBeGreaterThan(3);
  expect(a.longest).toBeLessThan(120);
  expect(duel(5, 0, LEVELS[0], 1)).toEqual(duel(5, 0, LEVELS[0], 1));
});

/** Người chơi giả, tay chắc, ba lối chơi khác nhau. */
const human = { name: '', about: '', reaction: 0.22, speed: 1, error: 1, timing: 0.1, place: 0.6, lob: 0.12, net: 1, serve: 0.4, read: 0, eye: 0, feet: 0 };
const PATIENT = { ...human, dink: 1, power: 0.5, patience: 40 };
const DRIVER = { ...human, dink: -0.4, power: 0.9, patience: 0 };

test('mức khó hơn thắng rõ rệt, dink kiên nhẫn và đánh mạnh đúng lúc đều thắng được', () => {
  const hard = duel(2, 0, LEVELS[2], 6);
  expect(hard.won).toBe(6);
  expect(duel(2, 1, LEVELS[2], 6).won).toBeGreaterThanOrEqual(4);
  for (const style of [PATIENT, DRIVER]) expect(duel(3, 1, style, 4).won).toBeGreaterThanOrEqual(3);
  const { by, rallies } = duel(4, 1, PATIENT, 6);
  expect(by.dink / rallies).toBeGreaterThan(0.15);
  expect(by.drive / rallies).toBeGreaterThan(0.15);
}, 30000);

test('lúc nào cũng đánh hết lực thì thua mức Khó', () => {
  const g = newGame(9);
  Object.assign(g, { level: LEVELS[2], skills: false });
  const me = makeAi(0);
  let won = 0;
  let points = 0;
  startMatch(g, [ME, 0]);
  for (let n = 0; n < 1200 / STEP; n++) {
    const { state } = g;
    const i = stepAi(me, g.world, 0, DRIVER);
    if (me.plan) me.plan.hold = CHARGE + 0.05;
    tick(g, i);
    if (state === 'rally' && g.state === 'point') {
      points++;
      won += g.loser;
    }
    if (g.state === 'win' || g.state === 'lose') startMatch(g, [ME, 0]);
  }
  expect(won / points).toBeLessThan(0.4);
}, 30000);

/** Trận đánh đôi, cả bốn người do máy điều khiển, chạy tới khi `stop` trả về true. */
function pairs(seed: number, cast: [number, number, number, number], stop: (g: Game, events: GameEvent[]) => unknown) {
  const g = newGame(seed);
  startMatch(g, cast);
  for (let n = 0; !stop(g, tick(g, think(g, 0))); n++) if (n > 3600 / STEP) throw new Error('trận không kết thúc');
  return g;
}

test('đánh đôi: ai giao, ai nhận, đứng đâu, theo điểm của đội giao', () => {
  const g = newGame(1);
  startMatch(g, [ME, 0, 1, 2]);
  const w = g.world;
  const next = (loser: 0 | 1) => {
    g.score[1 - loser]++;
    Object.assign(g, { state: 'point', loser, timer: POINT.time });
    tick(g, makeIntent(0));
    return [w.server, w.taker, Math.sign(w.players[w.server].pos.x)];
  };
  expect([w.server, w.taker, Math.sign(w.players[0].pos.x)]).toEqual([0, 1, 1]);
  expect(w.players[3].pos.z).toBeGreaterThan(-3); // đồng đội người nhận giao đứng sát lưới
  expect(next(1)).toEqual([0, 3, -1]); // 1-0: vẫn người 0 giao, từ bên trái, sang người 3
  expect(next(1)).toEqual([0, 1, 1]); // 2-0
  expect(next(0)).toEqual([3, 2, 1]); // 2-1: đổi giao, điểm lẻ thì người đứng ô trái giao
  expect(next(0)).toEqual([3, 0, -1]); // 2-2: người 3 giao tiếp từ ô phải của mình
  expect(next(1)).toEqual([2, 1, -1]); // 3-2: đội 0 lại giao, điểm lẻ, người đang ở ô trái
});

test('đánh đôi: cú giao chỉ người nhận giao được đỡ, các cú sau thì ai trong đội cũng đánh được', () => {
  const hitters = new Set<number>();
  let returns = 0;
  pairs(3, [ME, 1, 2, 3], (g, events) => {
    for (const e of events) {
      if (e.type !== 'hit') continue;
      if (g.world.hits === 2) {
        expect(e.by).toBe(receiver);
        returns++;
      }
      hitters.add(e.by);
    }
    receiver = g.world.hits === 0 ? g.world.taker : receiver;
    return g.state === 'win' || g.state === 'lose';
  });
  expect(returns).toBeGreaterThan(8);
  expect(hitters.size).toBe(4);
});
let receiver = 0;

// --- Skill ---
const [PHU, LOC, SIX, THIN, DUNG, BLAME, TEE, LI, BOSS] = CAST.keys();
/** Trận mà ai cũng đã hồi chiêu xong. */
function ready(cast: number[], state: Game['state'] = 'serve') {
  const g = newGame(4);
  startMatch(g, cast);
  Object.assign(g, { cool: cast.map(() => 0), state });
  return g;
}
/** Người i bấm skill một nhịp, rồi chờ hết cảnh ra chiêu. Người khác đứng yên. */
function call(g: Game, i: number, aimX = 0) {
  const wishes = g.cast.map((_, k) => makeIntent(teamOf(k)));
  Object.assign(wishes[i], { skill: true, aim: { x: aimX, z: 0 } });
  tick(g, wishes[0], wishes.slice(1));
  wishes[i].skill = false;
  const cast = g.state === 'skill';
  while (g.state === 'skill') tick(g, wishes[0], wishes.slice(1));
  tick(g, wishes[0], wishes.slice(1)); // buông phím
  return cast;
}
/** Người thứ nhất của đội này vừa để mất điểm. */
const concede = (g: Game, loser: 0 | 1) => {
  g.score[1 - loser]++;
  Object.assign(g, { state: 'point', loser, timer: 0.7 });
  g.world.live = false;
};

/** Chờ hết giờ nghỉ sau pha bóng. */
const settle = (g: Game) => {
  while (g.state === 'point') tick(g, makeIntent(0));
};

test('ai cũng cùng chỉ số, mỗi nhân vật một skill riêng; skill phải hồi xong mới dùng lại được', () => {
  expect(new Set(CAST.map((c) => c.skill)).size).toBe(CAST.length);
  const g = newGame(1);
  startMatch(g, [DUNG, THIN]);
  expect(call(g, 0)).toBe(false); // đầu trận còn đang hồi
  g.cool[0] = 0;
  expect(call(g, 0)).toBe(true);
  expect(g.cool[0]).toBeCloseTo(SKILLS.puzzle.cool, 0);
  expect(call(g, 0)).toBe(false);
  // Cầm bóng không giao thì chỉ hồi thêm được vài giây.
  for (let n = 0; n < 20 / STEP; n++) tick(g, makeIntent(0), idle);
  expect(g.cool[0]).toBeGreaterThan(SKILLS.puzzle.cool - 4);
});

test('tắt skill thì không ai ra chiêu được', () => {
  const g = ready([DUNG, THIN]);
  g.skills = false;
  expect(call(g, 0)).toBe(false);
  g.skills = true;
  expect(call(g, 0)).toBe(true);
});

test('Trò chơi ngàn năm: chạy nhanh hơn, chỉ hao khi bóng đang đánh, hết giờ giữa pha thì giữ tới hết pha', () => {
  const g = ready([DUNG, THIN]);
  const p = g.world.players[0];
  const before = runSpeed(p);
  call(g, 0);
  expect(runSpeed(p)).toBeGreaterThan(before);
  for (let n = 0; n < 5 / STEP; n++) tick(g, makeIntent(0), idle);
  expect(p.fx.puzzle).toBe(SKILLS.puzzle.last);
  for (let n = 0; n < (SKILLS.puzzle.last + 0.1) / STEP; n++) {
    g.state = 'rally';
    tick(g, makeIntent(0), idle);
  }
  g.state = 'rally';
  tick(g, makeIntent(0), idle);
  expect(runSpeed(p)).toBeGreaterThan(before);
  g.score = [0, 0]; // ép bóng đang đánh ở trên làm tỉ số chạy lung tung
  concede(g, 1);
  settle(g);
  expect(runSpeed(p)).toBe(before);
});

test('sương mù: bên kia không thấy bóng cho tới khi bóng ra khỏi sương, bên thả sương vẫn thấy', () => {
  const g = ready([THIN, DUNG]);
  call(g, 0);
  const see = (z: number, y = 1) => {
    Object.assign(g.world.ball.pos, { y, z });
    return [!blind(g.world, 0), !blind(g.world, 1)];
  };
  expect(see(3)).toEqual([true, false]);
  expect(see(0)).toEqual([true, false]);
  expect(see(-FOG.deep - 0.1)).toEqual([true, true]);
  expect(see(1, FOG.high + 0.1)).toEqual([true, true]); // lốp bổng qua đầu sương thì vẫn thấy
});

test('chửi: cả đội bên kia lê từng bước, mất cú đang chuẩn bị, hết giờ là đánh lại được ngay giữa pha', () => {
  const g = ready([BLAME, DUNG, PHU, LOC]);
  expect(call(g, 0)).toBe(false); // chỉ chửi được khi bóng đang đánh
  g.state = 'rally';
  g.world.players[1].held = 0.5;
  const before = g.world.players.map(runSpeed);
  expect(call(g, 0)).toBe(true);
  g.world.players.forEach((p, i) => expect(runSpeed(p) / before[i]).toBeCloseTo(i % 2 ? EFFECTS.blame.speed! : 1));
  const hold = Object.assign(makeIntent(1), { hold: true });
  stepPlayer(g.world, 1, hold, []);
  expect(g.world.players[1]).toMatchObject({ held: 0, shot: null });
  for (let n = 0; n < SKILLS.blame.last / STEP; n++) {
    g.state = 'rally';
    tick(g, makeIntent(0), [hold, makeIntent(0), makeIntent(1)]);
  }
  expect(g.world.players.map(runSpeed)).toEqual(before);
  stepPlayer(g.world, 1, hold, []);
  expect(g.world.players[1].held).toBeGreaterThan(0);
});

test('Hùng kê quyền: cú đánh mạnh bay nhanh hơn và vẫn qua lưới, dink thì như cũ', () => {
  const speed = (kind: Kind, rooster: number) => {
    const { world: w } = newGame(2);
    Object.assign(w.players[0], { error: 0, shot: { kind, power: 0.6, age: 0 }, fx: { rooster } });
    Object.assign(w.ball.pos, { x: 0.3, y: 1.1, z: 5 });
    const events: GameEvent[] = [];
    strike(w, 0, { x: 0, z: -5.5 }, events);
    const { x, z } = w.ball.vel;
    expect(flyTo(w.ball)).toMatchObject({ type: 'bounce' }); // không vướng lưới
    expect(w.ball.pos.z).toBeLessThan(-4);
    return Math.hypot(x, z);
  };
  expect(speed('drive', 9)).toBeGreaterThan(speed('drive', 0) * 1.15);
  expect(speed('dink', 9)).toBeCloseTo(speed('dink', 0));
});

test('Hùng kê quyền và nước thánh cho cả đội mình, thịt chó cho đội bên kia, tiền rải bên kia thì khó dừng', () => {
  const kick = ready([PHU, DUNG, SIX, LOC]);
  call(kick, 0);
  expect(kick.world.players.map((p) => !!p.fx.rooster)).toEqual([true, false, true, false]);
  const holy = ready([SIX, DUNG, PHU, LOC]);
  call(holy, 0);
  expect(holy.world.players.map((p) => Object.keys(p.fx))).toEqual([['holy'], ['meat'], ['holy'], ['meat']]);
  const slide = (cash: number) => {
    const { world: w } = newGame(1);
    Object.assign(w.players[1], { vel: { x: 4, z: 0 }, fx: { cash } });
    const { x } = w.players[1].pos;
    for (let n = 0; n < 1 / STEP; n++) stepPlayer(w, 1, makeIntent(1), []);
    return w.players[1].pos.x - x;
  };
  expect(slide(9)).toBeGreaterThan(slide(0) * 1.5);
  const rain = ready([TEE, DUNG]);
  call(rain, 0);
  expect(rain.world.players.map((p) => !!p.fx.cash)).toEqual([false, true]);
});

test('ăn hôi: thắng pha đó được 2 điểm, thua thì bên kia vẫn 1 điểm, sang pha sau thì hết', () => {
  const play = (loser: 0 | 1) => {
    const g = ready([BOSS, DUNG]);
    expect(call(g, 0)).toBe(true);
    const from = { x: 0, y: 1, z: -5 };
    Object.assign(g, { state: 'rally' });
    Object.assign(g.world, { live: true, hits: 5, lastHit: 1, taker: 0, bounces: 0, ball: { pos: from, vel: solveShot(from, { x: 0, z: COURT.halfL + (loser ? 0.4 : -0.4) }, 1).vel } });
    finish(g);
    return g;
  };
  const won = play(1);
  expect(won).toMatchObject({ loser: 1, score: [LOOT, 0] });
  expect(play(0)).toMatchObject({ loser: 0, score: [0, 1] });
  settle(won);
  expect(won.world.players[0].fx).toEqual({});
  const near = ready([BOSS, DUNG]);
  near.score = [9, 9];
  expect(matchPoint(near)).toBe(null);
  call(near, 0);
  expect(matchPoint(near)).toBe(0);
});

test('gacha ra Rimuru: vừa mất điểm thì được trả lại điểm và đánh lại pha đó, đang đánh thì về đầu pha', () => {
  const g = ready([LOC, DUNG]);
  const lucky = () => (g.missed[0] = PITY); // lần này chắc chắn ra Rimuru
  lucky();
  Object.assign(g, { score: [3, 5], loser: 0 });
  concede(g, 1); // 4-5, đội mình vừa thắng thì không quay ngược được
  expect(call(g, 0)).toBe(false);
  settle(g);
  const { server } = g.world;
  concede(g, 0); // 4-6
  expect(call(g, 0)).toBe(true);
  expect(g).toMatchObject({ state: 'serve', score: [4, 5] });
  expect(g.world.server).toBe(server);
  // Lỡ sang đầu pha sau thì vẫn còn kịp.
  concede(g, 0);
  settle(g);
  expect(g).toMatchObject({ state: 'serve', score: [4, 6] });
  g.cool[0] = 0;
  lucky();
  expect(call(g, 0)).toBe(true);
  expect(g).toMatchObject({ state: 'serve', score: [4, 5] });
  expect(g.world.server).toBe(server);
  Object.assign(g, { state: 'rally' });
  g.world.hits = 4;
  g.cool[0] = 0;
  lucky();
  expect(call(g, 0)).toBe(true);
  expect(g).toMatchObject({ state: 'serve', score: [4, 5] });
  expect(g.world.hits).toBe(0);
});

test('gacha trong trận đôi: đánh lại đúng người giao, đúng ô', () => {
  const g = ready([LOC, DUNG, PHU, SIX]);
  for (const loser of [1, 1, 0, 1] as const) {
    concede(g, loser);
    settle(g);
  }
  const { server, taker, box } = g.world;
  const { right, score } = structuredClone({ right: g.right, score: g.score });
  concede(g, 0);
  Object.assign(g, { cool: [0, 9, 9, 9], missed: [PITY, 0, 0, 0] });
  expect(call(g, 0)).toBe(true);
  expect(g).toMatchObject({ right, score, world: { server, taker, box } });
});

test('gacha: ra con nào theo đúng tỉ lệ, trượt mấy lần liền thì chắc chắn 5 sao', () => {
  expect(PULLS.reduce((sum, p) => sum + p.rate, 0)).toBe(100);
  const g = ready([LOC, DUNG]);
  const seen = PULLS.map(() => 0);
  let dry = 0;
  for (let n = 0; n < 6000; n++) {
    const first = g.missed[0] === 0;
    const pull = roll(g, 0);
    if (first) seen[pull]++; // chỉ đếm lần quay chưa được bảo hiểm
    dry = PULLS[pull].star === 5 ? 0 : dry + 1;
    expect(dry).toBeLessThan(PITY);
  }
  const all = seen.reduce((a, b) => a + b);
  PULLS.forEach((p, i) => expect(Math.abs((100 * seen[i]) / all - p.rate)).toBeLessThan(4));
});

test('gacha ra 3, 4 sao: tác dụng lên đúng đội, pha bóng đánh tiếp như cũ', () => {
  for (const [pull, { mark }] of PULLS.entries()) {
    if (!mark) continue; // Rimuru
    const { to, speed = 1 } = EFFECTS[mark];
    const g = ready([LOC, DUNG, PHU, SIX], 'rally');
    const before = g.world.players.map(runSpeed);
    g.world.hits = 4;
    g.act = { by: 0, foe: 1, back: 'rally', timer: 2, pull };
    g.state = 'skill';
    while (g.act) tick(g, makeIntent(0));
    expect(g).toMatchObject({ state: 'rally', timer: 2, world: { hits: 4 } });
    g.world.players.forEach((p, i) => {
      const hit = to === 'foes' ? teamOf(i) === 1 : i === 0;
      expect(!!p.fx[mark]).toBe(hit);
      expect(runSpeed(p)).toBeCloseTo(before[i] * (hit ? speed : 1));
    });
  }
});

test('hang: bấm sớm thì chờ đầu pha, bắt đúng người đang ngắm, hai người kia ra ngoài, hết một pha thì tan', () => {
  const g = ready([LI, DUNG, BOSS, THIN]);
  g.cool = [0, 99, 0, 99];
  g.world.players[2].fx.loot = STEP; // đồng đội vừa gọi ăn hôi cho pha trước
  g.state = 'rally';
  expect(call(g, 0)).toBe(false); // đã bấm nhưng phải chờ
  concede(g, 1);
  const aim = { ...makeIntent(0), aim: { x: 0, z: -4 } };
  while (!g.act) {
    aim.aim.x = g.world.players[3].pos.x;
    tick(g, aim, [1, 2, 3].map(() => makeIntent(0)));
  }
  while (g.act) tick(g, makeIntent(0));
  const w = g.world;
  expect(w.duel).toEqual({ pair: [0, 3], foe: 3 });
  expect([w.server, w.taker]).toEqual([0, 3]);
  expect(w.players.map((p) => !!p.fx.cave)).toEqual([false, false, false, true]);
  expect(w.players[2].fx.loot).toBeUndefined();
  const hitters = new Set<number>();
  while (w.duel) for (const e of tick(g, think(g, 0))) if (e.type === 'hit') hitters.add(e.by);
  expect([...hitters].every((i) => i === 0 || i === 3)).toBe(true);
  expect(w.players.some((p) => p.fx.cave)).toBe(false);
  expect(g.score[0] + g.score[1]).toBe(2);
});

test('trận đôi có đủ skill vẫn kết thúc, ai cũng ra chiêu', () => {
  for (const cast of [[PHU, LOC, SIX, THIN], [BLAME, TEE, LI, BOSS]] as const) {
    const casts = new Set<number>();
    pairs(3, [...cast], (g) => {
      if (g.act) casts.add(g.act.by);
      return g.state === 'win' || g.state === 'lose';
    });
    expect(casts.size).toBe(4);
  }
});
