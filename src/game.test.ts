import { expect, test } from 'vitest';
import { makeAi, stepAi } from './ai.ts';
import { ARMED, BALL_R, C, COURT, LEVELS, STEP } from './constants.ts';
import { netTop, solveShot, stepBall, type Ball, type GameEvent, type Kind, type Vec } from './physics.ts';
import { makeIntent, planShot, stepPlayer, type Intent } from './player.ts';
import { newGame, tick } from './rules.ts';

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
  const g = newGame(3);
  const w = g.world;
  w.players[0].pos = { x: 0, z: 5 };
  Object.assign(w.ball.pos, { x: 0.5, y: 1.2, z: 1 });
  Object.assign(w.ball.vel, solveShot(w.ball.pos, { x: 0.5, z: 6.6 }, 0.7).vel);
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

/** Máy đấu máy. */
function duel(seed: number, seconds: number) {
  const g = newGame(seed);
  const me = makeAi(0);
  const out = { rallies: 0, hits: 0, foeHits: 0, kinds: {} as Record<string, number>, why: {} as Record<string, number>, longest: 0, trace: 0 };
  for (let n = 0; n < seconds / STEP; n++) {
    const was = g.state;
    for (const e of tick(g, stepAi(me, g.world, 0, LEVELS[0]))) {
      if (e.type !== 'hit') continue;
      out.hits++;
      out.foeHits += e.side;
      out.kinds[e.kind] = (out.kinds[e.kind] ?? 0) + 1;
    }
    const { pos } = g.world.ball;
    if (!Number.isFinite(pos.x + pos.y + pos.z)) throw new Error('NaN');
    if (g.state === 'rally') out.longest = Math.max(out.longest, g.timer);
    if (was === 'rally' && g.state === 'point') {
      out.rallies++;
      const k = `${g.loser} ${g.reason}`;
      out.why[k] = (out.why[k] ?? 0) + 1;
      out.trace += pos.x * 7 + pos.z;
    }
  }
  return out;
}

test('máy Dễ đánh trả được, có lúc hỏng, pha nào cũng kết thúc, cùng seed ra cùng kết quả', () => {
  const a = duel(5, 400);
  expect(a.hits / a.rallies).toBeGreaterThan(3);
  expect(a.rallies).toBeGreaterThan(20);
  expect(a.longest).toBeLessThan(120);
  expect(duel(5, 60)).toEqual(duel(5, 60));
});
