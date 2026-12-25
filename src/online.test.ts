import { expect, test } from 'vitest';
import { ME, SKILLS, STEP } from './constants.ts';
import { change, cleanSpans, createGuest, createRemote, HOST, hostWishes, isNews, join, leave, openRoom, seenFrom, sit, snapshot, type Span } from './online.ts';
import { makeIntent } from './player.ts';
import { newGame, startMatch, think, tick, toMenu, type Game } from './rules.ts';

const shared = (g: Game) => snapshot(g, g.ais.map((a) => a.intent), false, createRemote(0));

test('nhìn từ chỗ khác: mình luôn là người 0 ở nửa sân gần, làm hai lần thì về như cũ', () => {
  const g = newGame(2);
  startMatch(g, [7, 1, 2, 3]); // Lí Thông, Lộc, Six Cau, ThinCao
  g.cool = g.cool.map(() => 0);
  for (let n = 0; n < 6 / STEP; n++) tick(g, think(g, 0));
  Object.assign(g.world, { fog: [0, 5] });
  const s = shared(g);
  expect(s.world.duel).not.toBeNull(); // Lí Thông đã mở hang
  for (const seat of [1, 2, 3]) {
    const mine = seenFrom(s, seat);
    expect(mine.cast[0]).toBe(s.cast[seat]);
    expect(mine.world.fog[0]).toBe(s.world.fog[seat % 2]);
    expect(mine.world.duel!.pair[0]).toBe(s.world.duel!.pair[seat % 2] ^ seat);
    expect(mine.world.players[0].pos.z).toBeGreaterThan(0);
    expect(mine.world.players[2].pos.z).toBeGreaterThan(0);
    expect(mine.world.players[1].pos.z).toBeLessThan(0);
    // Trừ -0 và 0 thì phải y hệt.
    expect(JSON.stringify(seenFrom(mine, seat))).toBe(JSON.stringify(s));
  }
});

/** Chủ phòng và một khách, mạng trễ `lag` bước mỗi chiều. Trả về độ lệch lớn nhất của bóng và của chính khách. */
function link(seat: number, pair: boolean, lag: number, seconds: number) {
  const host = newGame(8);
  startMatch(host, pair ? [ME, 1, 0, 2] : [ME, 1]);
  const mirror = newGame(1);
  const remote = createRemote(seat);
  const guest = createGuest(mirror);
  const up: { at: number; spans: Span[] }[] = [];
  const down: { at: number; data: string }[] = [];
  let own = 0;
  let ball = 0;
  let hits = 0;
  let started = false;
  for (let n = 0; n < seconds / STEP; n++) {
    while (up[0]?.at <= n) remote.push(cleanSpans(JSON.parse(JSON.stringify(up.shift()!.spans))));
    const rest = hostWishes(host, [remote]);
    const me = think(host, 0);
    const { state } = host;
    const events = tick(host, me, rest);
    if (n % 8 === 0 || isNews(host, state, events)) down.push({ at: n + lag, data: JSON.stringify(snapshot(host, [me, ...rest], false, remote)) });
    if (down[0]?.at <= n) {
      const s = JSON.parse(down.shift()!.data);
      const { state } = guest.scene;
      const before = structuredClone(guest.scene.world);
      guest.apply(s);
      const { world } = guest.scene;
      if (started && state === 'rally' && guest.scene.state === 'rally') {
        own = Math.max(own, Math.hypot(before.players[0].pos.x - world.players[0].pos.x, before.players[0].pos.z - world.players[0].pos.z));
        ball = Math.max(ball, Math.hypot(before.ball.pos.x - world.ball.pos.x, before.ball.pos.z - world.ball.pos.z));
      }
      started = true;
    }
    if (!started) continue;
    // Khách để máy chơi hộ, theo đúng những gì khách nhìn thấy.
    mirror.level = { ...mirror.level, reaction: 0.25, error: 1 };
    const wish = think(mirror, 0);
    guest.step(wish);
    if (n % 4) continue;
    for (const e of guest.show(STEP * 4)) if (e.type === 'hit' && e.by === 0) hits++;
    up.push({ at: n + lag, spans: guest.take() });
  }
  return { host, mirror, own, ball, hits };
}

test.each([[1, false], [2, true], [3, true]])('khách ở chỗ %i đánh được qua mạng trễ 60 ms, trận hai bên khớp nhau', (seat, pair) => {
  const { host, mirror, own, ball, hits } = link(seat, pair, Math.round(0.06 / STEP), 40);
  expect(hits).toBeGreaterThan(3);
  expect(host.score[0] + host.score[1]).toBeGreaterThan(0);
  const seen = seenFrom(shared(host), seat);
  expect(mirror.score.reduce((a, b) => a + b)).toBeCloseTo(seen.score.reduce((a, b) => a + b), -0.5);
  expect(mirror.cast).toEqual(seen.cast);
  expect(own).toBeLessThan(0.25); // mình chạy trên máy mình không bị kéo giật
  expect(ball).toBeLessThan(0.8); // đối thủ đánh thì bóng không nhảy hàng mét như khi đoán lố; phần lệch này main.ts trượt dần cho hết
});

test('trận của chủ phòng kết thúc thì máy khách về menu mà không hỏng', () => {
  const host = newGame(8);
  startMatch(host, [ME, 1, 0, 2]);
  const mirror = newGame(1); // máy khách không tự dựng trận nên không có máy đánh nào
  createGuest(mirror).apply(snapshot(host, host.cast.map(() => makeIntent(0)), false, createRemote(1)));
  toMenu(mirror);
  expect(tick(mirror, makeIntent(0))).toEqual([]);
});

test('mạng khựng một lần rồi thôi thì độ trễ của khách trở lại như cũ', () => {
  const remote = createRemote(1);
  const wish = makeIntent(0);
  let sent = 0;
  const send = (n: number) => remote.push([{ from: (sent += n) - n, n, wish }]);
  const run = (seconds: number) => {
    for (let n = 0; n < seconds / STEP; n++) {
      if (n % 4 === 0) send(4);
      remote.pull();
    }
    return sent - remote.done;
  };
  run(1);
  for (let n = 0; n < 60; n++) remote.pull(); // 0,25 giây không có gói nào
  send(60); // rồi tới cùng lúc
  expect(run(0.1)).toBeGreaterThan(50);
  expect(run(4)).toBeLessThan(10);
});

test('gói hỏng từ mạng không lọt vào trận', () => {
  const [span] = cleanSpans([{ from: 'x', n: 1e9, wish: { move: { x: NaN, z: 50 }, aim: null, hold: 'yes' } }]);
  expect(span).toEqual({ from: 0, n: 240, wish: { move: { x: 0, z: 1 }, aim: { x: 0, z: 0 }, hold: false, lob: false, skill: false } });
  expect(cleanSpans('abc')).toEqual([]);
});

test('phòng: vào, chọn trùng nhân vật, đổi nhân vật, đổi chỗ, rời đi', () => {
  let seats = openRoom(true, 1);
  expect(seats.map((s) => s.owner)).toEqual([HOST, '', '', '']);
  expect(new Set(seats.map((s) => s.who)).size).toBe(4);
  seats = join(seats, 'a', 1)!; // cùng nhân vật với chủ phòng cũng được
  expect(seats[1]).toEqual({ owner: 'a', who: 1 });
  seats = change(seats, 'a', 3);
  expect(seats.map((s) => s.who).slice(0, 2)).toEqual([1, 3]);
  expect(change(seats, 'a', 99)).toEqual(seats);
  seats = sit(seats, 'a', 2);
  expect(seats.map((s) => s.owner)).toEqual([HOST, '', 'a', '']);
  expect(seats[2].who).toBe(3);
  expect(sit(seats, 'a', 0)).toBe(seats); // chỗ có người thì không ngồi được
  seats = join(join(seats, 'b', 3)!, 'c', 3)!;
  expect(join(seats, 'd', 0)).toBeNull();
  expect(leave(seats, 'a')[2].owner).toBe('');
  expect(join(join(openRoom(false, ME), 'a', 0)!, 'b', 1)).toBeNull();
});

test('khách bấm skill thì chủ phòng thấy, và trận hai bên vẫn khớp nhau', () => {
  const host = newGame(3);
  startMatch(host, [0, ME]);
  host.cool = [0, 0];
  const mirror = newGame(1);
  const remote = createRemote(1);
  const guest = createGuest(mirror);
  const wish = makeIntent(0);
  guest.apply(snapshot(host, [makeIntent(0), makeIntent(1)], false, remote));
  for (let n = 0; n < (SKILLS.puzzle.scene + 0.5) / STEP; n++) {
    wish.skill = n > 40 && n < 60;
    guest.step(wish);
    remote.push(cleanSpans(JSON.parse(JSON.stringify(guest.take()))));
    const rest = hostWishes(host, [remote]);
    tick(host, makeIntent(0), rest);
    if (n % 8 === 0) guest.apply(JSON.parse(JSON.stringify(snapshot(host, [makeIntent(0), ...rest], false, remote))));
  }
  expect(host.world.players[1].fx.puzzle).toBeGreaterThan(0);
  expect(host.cool[1]).toBeGreaterThan(0);
  expect(mirror.world.players[0].fx).toEqual(host.world.players[1].fx);
});
