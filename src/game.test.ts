import { expect, test } from 'vitest';
import { BALL_R, C, COURT, HOME, REST, STEP } from './constants.ts';
import { findContact, inCourt, launch, netTop, solveShot, step, stepBall, swingShot, type GameEvent, type Side } from './physics.ts';
import { matchWinner, newGame, startMatch, tick, type Game, type Input } from './rules.ts';

const rest = (): Input => ({ x: REST.x, z: -REST.z, press: false, toggle: false });
const rally = (hits: number, lastHit: Side = 1): Game => {
  const g = newGame(1);
  startMatch(g);
  g.state = 'rally';
  g.world.live = true;
  Object.assign(g.world, { hits: hits - 1, lastHit });
  return g;
};
const shoot = (g: Game, side: Side, from: [number, number, number], x: number, z: number, speed: number) => {
  Object.assign(g.world.ball.pos, { x: from[0], y: from[1], z: from[2] });
  launch(g.world, side, solveShot(g.world.ball.pos, x, z, speed), []);
};
/** Chạy tới khi hết pha bóng. */
const settle = (g: Game, input: Input, seconds = 5) => {
  for (let t = 0; t < seconds && g.state === 'rally'; t += STEP) tick(g, input);
  return g;
};

test('bóng rơi tự do nảy lên đúng hệ số nảy', () => {
  const b = { pos: { x: 0, y: 2 + BALL_R, z: 3 }, vel: { x: 0, y: 0, z: 0 } };
  let top = 0;
  let hits = 0;
  for (let i = 0; i < 480 && hits < 2; i++) {
    const ev: GameEvent[] = [];
    stepBall(b, ev);
    hits += ev.length;
    if (hits === 1) top = Math.max(top, b.pos.y - BALL_R);
  }
  expect(top).toBeGreaterThan(2 * C.bounce ** 2 * 0.9);
  expect(top).toBeLessThan(2 * C.bounce ** 2 * 1.02);
});

test('cú đánh rơi đúng chỗ nhắm và qua lưới, từ mọi chỗ đứng', () => {
  for (const [y, z, tz, speed] of [[0.5, 7, -5.4, 13], [0.3, 2.6, -1.3, 5.4], [0.5, 7, -1.3, 7], [2, 2.5, -4.4, 17], [0.2, 1.5, -5.4, 14]]) {
    const b = { pos: { x: 0.8, y, z }, vel: solveShot({ x: 0.8, y, z }, -1, tz, speed) };
    const ev: GameEvent[] = [];
    let over = 0;
    while (!ev.length) {
      const before = b.pos.z;
      stepBall(b, ev);
      if (before > 0 && b.pos.z <= 0) over = b.pos.y - netTop(b.pos.x);
    }
    expect(ev[0].type).toBe('bounce');
    expect(over).toBeGreaterThan(BALL_R);
    expect(Math.hypot(ev[0].x + 1, ev[0].z - tz)).toBeLessThan(0.05);
  }
});

test('luật: ra ngoài, không qua lưới, giao vào kitchen, nảy hai lần', () => {
  const cases: [number, number, number, number, string][] = [
    [3, 0, 7.6, 1, 'out'],
    [3, 2.2, 5, 1, 'out'],
    [1, 0, 1.2, 1, 'short'],
    [3, 0, 5, 0, 'double'],
  ];
  for (const [hits, x, z, loser, reason] of cases) {
    const g = rally(hits);
    shoot(g, 1, [0, 1, -6.8], x, z, 9);
    settle(g, { ...rest(), x: x > 0 ? -1.1 : 1.1 });
    if (reason !== 'double') expect([g.loser, g.reason]).toEqual([loser, reason]);
  }
  const g = rally(3);
  Object.assign(g.world.ball.pos, { x: 0, y: 0.5, z: -5 });
  launch(g.world, 1, { x: 0, y: 1, z: 9 }, []);
  settle(g, rest());
  expect([g.loser, g.reason]).toEqual([1, 'net']);
});

/** Bóng bay thẳng vào vợt người chơi đang đứng ở z. */
const volleyAt = (z: number, hits: number, vz = 0) => {
  const g = rally(hits);
  Object.assign(g.world.bodies[0], { x: 0, z, vz });
  const p = g.world.paddles[0];
  Object.assign(p.pos, { x: 0, y: 1, z: z - REST.z });
  Object.assign(p.prev, p.pos);
  Object.assign(g.world.ball.pos, { x: 0, y: 1, z: z - REST.z - 0.3 });
  launch(g.world, 1, { x: 0, y: 0.5, z: 9 }, []);
  const events: GameEvent[] = [];
  for (let i = 0; i < 60; i++) {
    const b = g.world.bodies[0];
    const slow = Math.sign(b.vz) * Math.min(Math.abs(b.vz), C.runAccel * STEP);
    b.vz -= slow;
    b.z += b.vz * STEP;
    events.push(...step(g.world));
  }
  return events;
};

test('kitchen: vô-lê sau vạch thì được, trong vạch hoặc bị đà kéo vào thì lỗi', () => {
  expect(volleyAt(HOME.net, 4).some((e) => e.type === 'hit' && e.volley)).toBe(true);
  expect(volleyAt(HOME.net, 4).some((e) => e.type === 'fault')).toBe(false);
  expect(volleyAt(COURT.kitchen, 4).find((e) => e.type === 'fault')?.fault).toBe('kitchen');
  expect(volleyAt(HOME.net, 4, -4).find((e) => e.type === 'fault')?.fault).toBe('kitchen');
});

test('luật hai lần nảy: cú trả giao và cú thứ ba phải chờ bóng nảy', () => {
  expect(volleyAt(6, 1).find((e) => e.type === 'fault')?.fault).toBe('early');
  expect(volleyAt(6, 2).find((e) => e.type === 'fault')?.fault).toBe('early');
  expect(volleyAt(6, 3).some((e) => e.type === 'fault')).toBe(false);
});

test('bóng đã nảy thì được bước vào kitchen để đánh', () => {
  const g = rally(5);
  Object.assign(g.world.bodies[0], { x: 0, z: HOME.net });
  shoot(g, 1, [0, 0.6, -2.6], 0.4, 1.1, 5.4);
  g.movers[0].net = true;
  const input = rest();
  let hit: GameEvent | undefined;
  for (let i = 0; i < 480 && !hit; i++) hit = tick(g, input).find((e) => e.type === 'hit' && e.side === 0);
  expect(hit?.volley).toBe(false);
  expect(g.state).toBe('rally');
  expect(hit?.kind).toBe('dink');
});

test('vung nhẹ là dink rơi trong kitchen, vung mạnh là đánh sâu, bóng cao là đập, vung quá tay thì ra ngoài', () => {
  const g = newGame(1);
  const p = g.world.paddles[0];
  const vung = (speed: number, y: number, z: number) => {
    p.history.forEach((h, i) => Object.assign(h, { x: 0, z: -i * STEP * speed }));
    return swingShot(p, 0, { x: 0, y, z }, true);
  };
  expect(vung(0.5, 0.5, 2.6)).toMatchObject({ kind: 'dink' });
  expect(-vung(0.5, 0.5, 6.5).z).toBeLessThan(COURT.kitchen);
  const drive = vung(4, 0.5, 6.5);
  expect(drive.kind).toBe('drive');
  expect(inCourt(drive.x, drive.z)).toBe(true);
  expect(vung(4, 1.7, 2.6).kind).toBe('smash');
  expect(inCourt(0, vung(9, 0.5, 6.5).z)).toBe(false);
});

test('thắng khi đủ 7 và hơn 2', () => {
  expect(matchWinner([7, 5])).toBe(0);
  expect(matchWinner([7, 6])).toBe(null);
  expect(matchWinner([8, 10])).toBe(1);
});

test('đứng ở lưới thì chọn vô-lê, nhưng chỉ từ cú thứ ba', () => {
  const g = rally(4);
  shoot(g, 1, [0, 0.8, -6], 0, 5.5, 11);
  expect(findContact(g.world, 0, true)?.volley).toBe(true);
  expect(findContact(g.world, 0, false)?.volley).toBe(false);
  g.world.hits = 2;
  expect(findContact(g.world, 0, true)?.volley).toBe(false);
});

/** Người chơi giả: chờ bóng tới sát rồi đẩy nhẹ hoặc vung mạnh. */
function bot(g: Game, input: Input, skill: { dink: number; aim: number; net: boolean; sloppy?: number }, mem: { hit: number; hard: boolean; t: number; off: number }) {
  input.press = g.state === 'serve' && g.timer > 1;
  input.toggle = false;
  const m = g.movers[0];
  const w = g.world;
  if (g.state !== 'rally') return Object.assign(input, { x: REST.x, z: -REST.z });
  if (skill.net && !m.net && w.hits >= 2 && w.lastHit === 0) input.toggle = true;
  const c = m.contact;
  if (!c || w.lastHit === 0) return Object.assign(input, { x: REST.x, z: -REST.z });
  if (mem.hit !== w.hitId) Object.assign(mem, { hit: w.hitId, hard: c.y > 1.2 || !(Math.abs(c.z) < 3.4 && c.y < 0.9) && (w.seed & 1023) / 1023 > skill.dink, t: 0, off: (skill.sloppy ?? 0) * (((w.seed >>> 10) & 1023) / 511 - 1) });
  mem.t += STEP;
  const left = c.time - mem.t + mem.off * 0.15;
  const back = mem.hard ? 0.35 : 0.5;
  input.x = c.x - w.bodies[0].x + mem.off + (mem.hard && left < 0.08 ? -Math.sign(w.bodies[1].x || 1) * skill.aim * (0.08 - left) * 4 : 0);
  input.z = left > 0.09 ? -back : -Math.min(mem.hard ? 1.15 : 0.62, back + (0.09 - left) * (mem.hard ? 5 : 0.8));
}

function series(skill: { dink: number; aim: number; net: boolean; sloppy?: number } | null, matches = 6) {
  const out = { points: 0, hits: 0, won: 0, why: {} as Record<string, number>, stuck: 0 };
  for (let seed = 1; seed <= matches; seed++) {
    const g = newGame(seed * 77);
    startMatch(g);
    const input = rest();
    const mem = { hit: -1, hard: false, t: 0, off: 0 };
    let n = 0;
    while (g.state !== 'win' && g.state !== 'lose' && n++ < 240 * 600) {
      const before = g.state;
      if (skill) bot(g, input, skill, mem);
      else input.press = g.timer > 1;
      tick(g, input);
      if (before === 'rally' && g.state === 'point') {
        out.points++;
        out.hits += g.world.hits;
        out.won += g.loser;
        const k = `${g.loser ? 'máy' : 'bạn'} ${g.reason}`;
        out.why[k] = (out.why[k] ?? 0) + 1;
      }
    }
    if (g.state !== 'win' && g.state !== 'lose') out.stuck++;
  }
  return out;
}

test('trận nào cũng kết thúc; đứng yên thì thua, đánh đàng hoàng thì cân sức', () => {
  const idle = series(null);
  const base = series({ dink: 0.3, aim: 1, net: false });
  const net = series({ dink: 0.6, aim: 1, net: true });
  const clumsy = series({ dink: 0.4, aim: 0.6, net: true, sloppy: 0.8 });
  for (const r of [idle, base, net, clumsy]) expect(r.stuck).toBe(0);
  expect(idle.won / idle.points).toBeLessThan(0.35);
  expect(clumsy.won / clumsy.points).toBeLessThan(base.won / base.points);
  for (const r of [base, net]) {
    expect(r.won / r.points).toBeGreaterThan(0.3);
    expect(r.won / r.points).toBeLessThan(1);
    expect(r.hits / r.points).toBeGreaterThan(4);
  }
});
