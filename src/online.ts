import { CAST, STEP } from './constants.ts';
import { clamp, lerp, type GameEvent, type Point, type Side, type Vec } from './physics.ts';
import { makeIntent, type Duel, type Intent } from './player.ts';
import { think, tick, type Game, type Round } from './rules.ts';

/**
 * Chơi qua mạng. Máy của chủ phòng chạy trận thật; khách gửi ý định, nhận lại trạng thái rồi chạy tiếp cùng bộ luật
 * trên máy mình cho tới hiện tại, nên thấy mình chạy và đánh ngay, không phải chờ một vòng mạng.
 * Bóng và người khác thì vẽ trễ đúng bằng độ trễ mạng, nên cú đánh của họ tới nơi trước khi bóng được vẽ tới tay họ (xem createGuest).
 * Ai cũng thấy mình là người 0: chỗ i của chủ phòng là chỗ i ^ seat của khách ngồi ở seat.
 */
const SHARED = ['state', 'timer', 'clock', 'world', 'cast', 'right', 'score', 'toss', 'force', 'stats', 'slide', 'loser', 'by', 'reason', 'skills', 'cool', 'called', 'armed', 'missed', 'act', 'now', 'was'] as const;
type Shared = Pick<Game, (typeof SHARED)[number]>;
/** ack: chủ phòng đã dùng tới bước thứ mấy của khách. */
export type Snapshot = Shared & { wishes: Intent[]; paused: boolean; ack: number };
/** n bước liên tiếp có cùng ý định, bắt đầu từ bước thứ from của khách. */
export type Span = { from: number; n: number; wish: Intent };

/** Cùng một trận nhìn từ chỗ khác. Sang bên kia lưới thì xoay cả sân nửa vòng. Làm hai lần thì về như cũ. */
export function seenFrom<T extends Shared & { wishes: Intent[] }>(s: T, seat: number): T {
  const across = seat % 2;
  const flip = across ? -1 : 1;
  const turn = <P extends Point | Vec>(p: P): P => ({ ...p, x: p.x * flip, z: p.z * flip });
  const seats = <A>(list: A[]) => list.map((_, i) => list[i ^ seat]);
  const sides = <A>([a, b]: [A, A]): [A, A] => (across ? [b, a] : [a, b]);
  const duel = (d: Duel | null) => d && { pair: sides(d.pair).map((i) => i ^ seat) as Duel['pair'], foe: d.foe ^ seat };
  const right = (r: Game['right']) => sides(r).map((i) => i ^ seat) as Game['right'];
  const round = (r: Round | null) => r && { score: sides(r.score), loser: (r.loser ^ across) as Side, server: r.server ^ seat, right: right(r.right), duel: duel(r.duel) };
  const { world: w } = s;
  return {
    ...s,
    state: across && s.state === 'win' ? 'lose' : across && s.state === 'lose' ? 'win' : s.state,
    world: {
      ...w,
      ball: { pos: turn(w.ball.pos), vel: turn(w.ball.vel) },
      players: seats(w.players).map((p) => ({ ...p, pos: turn(p.pos), vel: turn(p.vel) })),
      lastHit: w.lastHit ^ across, hitter: w.hitter ^ seat, taker: w.taker ^ seat, server: w.server ^ seat, box: w.box * flip, fog: sides(w.fog), duel: duel(w.duel),
    },
    cast: seats(s.cast), stats: seats(s.stats), slide: seats(s.slide),
    cool: seats(s.cool), called: seats(s.called), armed: seats(s.armed), missed: seats(s.missed), now: round(s.now), was: round(s.was),
    act: s.act && { ...s.act, by: s.act.by ^ seat, foe: s.act.foe ^ seat },
    right: right(s.right), score: sides(s.score), loser: s.loser ^ across, by: s.by ^ seat,
    wishes: seats(s.wishes).map((i) => turnWish(i, seat)),
  } as T;
}

export const turnWish = (i: Intent, seat: number): Intent => {
  const flip = seat % 2 ? -1 : 1;
  return { ...i, move: { x: i.move.x * flip, z: i.move.z * flip }, aim: { x: i.aim.x * flip, z: i.aim.z * flip } };
};

/** Dữ liệu từ máy khác: chỉ nhận số trong khoảng hợp lệ, để một gói hỏng không làm hỏng trận. */
const number = (v: unknown, most: number) => clamp(Number(v) || 0, -most, most);
const point = (p: Partial<Point> | undefined, most: number): Point => ({ x: number(p?.x, most), z: number(p?.z, most) });
export const cleanSpans = (list: unknown): Span[] =>
  (Array.isArray(list) ? list.slice(0, 60) : []).map((s: Partial<Span>) => ({
    from: number(s?.from, 1e9), n: Math.round(clamp(Number(s?.n) || 1, 1, 240)),
    wish: { move: point(s?.wish?.move, 1), aim: point(s?.wish?.aim, 8), hold: s?.wish?.hold === true, lob: s?.wish?.lob === true, skill: s?.wish?.skill === true },
  }));

const sameButtons = (a: Intent, b: Intent) => a.hold === b.hold && a.lob === b.lob && a.skill === b.skill;

// Ý định của khách tới không đều nên chủ phòng luôn giữ một ít để dành. Mạng khựng một lần, hay máy chủ phòng chạy chậm hơn, thì
// phần để dành phình ra và cộng thẳng vào độ trễ của khách, nên phần thừa phải đọc nhanh dần cho hết.
const SPARE = 4; // bước để dành
const WATCH = 120; // bước, theo dõi trong chừng này để biết thừa bao nhiêu, rồi đọc hết phần thừa trong cũng chừng ấy
const LATE = 60; // bước (0,25 giây), dồn quá chừng này thì bỏ ngay

/** Phía chủ phòng: ý định của một khách, đọc dần mỗi bước mô phỏng một nấc. */
export function createRemote(seat: number) {
  const queue: Span[] = [];
  let wish = makeIntent(0);
  let done = 0;
  let count = 0;
  let least = Infinity; // từ đầu lượt theo dõi, lúc ít nhất còn dư mấy bước
  let extra = 0; // số bước cần đọc thêm
  const next = () => {
    const span = queue[0];
    if (!span) return;
    wish = span.wish;
    done = ++span.from;
    if (--span.n === 0) queue.shift();
  };
  /** Đọc thêm một bước. Dừng ở chỗ nút bấm vừa đổi, kẻo mất một lần bấm. */
  const skip = () => {
    const span = queue[0];
    if (!span || !sameButtons(span.wish, wish)) return false;
    next();
    return true;
  };
  return {
    seat,
    push: (spans: Span[]) => void queue.push(...spans),
    /** Ý định của khách, theo hướng nhìn của chủ phòng. */
    pull() {
      next();
      let waiting = queue.reduce((sum, s) => sum + s.n, 0);
      least = Math.min(least, waiting);
      if (++count % WATCH === 0) {
        extra = Math.max(0, least - SPARE);
        least = Infinity;
      }
      if (extra && count % Math.ceil(WATCH / extra) === 0 && skip()) waiting--;
      while (waiting > LATE && skip()) waiting--;
      return turnWish(wish, seat);
    },
    get done() {
      return done;
    },
  };
}
export type Remote = ReturnType<typeof createRemote>;

/** Ý định của những người còn lại trong máy chủ phòng: khách thì đọc từ mạng, chỗ trống thì máy đánh. */
export const hostWishes = (g: Game, remotes: Remote[]) =>
  g.cast.slice(1).map((_, k) => remotes.find((r) => r.seat === k + 1)?.pull() ?? think(g, k + 1));

/** Có chuyện khách không tự đoán được: phải báo đúng ở bước đó, không chờ tới lượt gửi. was: trạng thái trước bước này. */
export const isNews = (g: Game, was: Game['state'], events: GameEvent[]) => g.state !== was || events.some((e) => e.type === 'hit');

export function snapshot(g: Game, wishes: Intent[], paused: boolean, remote: Remote): Snapshot {
  const shared = Object.fromEntries(SHARED.map((key) => [key, g[key]])) as Shared;
  return seenFrom({ ...shared, wishes, paused, ack: remote.done }, remote.seat);
}

const same = (a: Intent, b: Intent) => sameButtons(a, b) && a.move.x === b.move.x && a.move.z === b.move.z && a.aim.x === b.aim.x && a.aim.z === b.aim.z;

/** Một bước đã chạy trên máy khách: trận lúc đó và những gì vừa xảy ra. */
type Frame = { game: Game; events: GameEvent[] };
const copy = (g: Game): Game => {
  const { ball, players } = g.world;
  return {
    ...g, score: [...g.score],
    world: { ...g.world, ball: { pos: { ...ball.pos }, vel: { ...ball.vel } }, players: players.map((p) => ({ ...p, pos: { ...p.pos }, vel: { ...p.vel }, fx: { ...p.fx } })) },
  };
};
const EASE = 0.35; // giây, cảnh vẽ đuổi theo chỗ cần tới nhanh cỡ nào
const FORGET = 12; // bước mỗi giây, mạng hết khựng thì độ trễ giảm nhanh cỡ này
const FILM = 480; // bước, giữ lại chừng này để vẽ trễ

/**
 * Phía khách: nhớ ý định của mình, gửi đi, và mỗi khi có trạng thái mới thì chạy lại từ đó tới hiện tại.
 *
 * Trạng thái ở hiện tại (`g`) chỉ đúng với chính khách. Cú đánh của người khác thì một vòng mạng sau mới biết, lúc đó bóng đã
 * bay lố vài mét; vẽ thẳng `g` thì mỗi cú đánh bóng lại nhảy. Vì vậy `show` vẽ người khác trễ `lag` bước, và cho bóng chạy hơi
 * chậm lại khi bay về phía họ, hơi nhanh lên khi bay về phía mình: tới tay ai thì đúng giờ của người đó.
 */
export function createGuest(g: Game) {
  let past: Span[] = []; // những bước chủ phòng chưa dùng
  let now = 0; // số bước đã chạy
  let sent = 0;
  let rest: Intent[] = g.cast.slice(1).map(() => makeIntent(0));
  let film: Frame[] = []; // các bước gần đây, clock liền nhau, bước cuối là hiện tại
  let shown = 0; // clock đang vẽ
  let lag = 0; // bước, hiện tại đi trước tin mới nhất của chủ phòng bao xa
  let overdue: GameEvent[] = []; // chuyện của người khác tới quá trễ, cảnh đã vẽ qua lúc đó
  let scene = g;

  const frame = (clock: number) => film[clamp(Math.floor(clock) - film[0].game.clock, 0, film.length - 1)];
  function step(wish: Intent) {
    // Bấm để khỏi chờ giữa hai pha là việc của chủ phòng.
    const events = tick(g, g.state === 'point' ? { ...wish, hold: false, lob: false } : wish, rest);
    film.push({ game: copy(g), events });
  }
  function compose() {
    const at = frame(shown).game;
    const others = frame(g.clock - lag).game.world.players;
    // Vẽ giữa hai bước, vì giờ của bóng không chạy đúng nhịp khung hình.
    const { pos: a, vel } = at.world.ball;
    const { pos: b } = frame(shown + 1).game.world.ball;
    const k = shown % 1;
    const ball = { pos: { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) }, vel };
    scene = { ...at, world: { ...at.world, ball, players: others.map((p, i) => (i ? p : g.world.players[0])) } };
  }
  return {
    /** Một bước trên máy khách. */
    step(wish: Intent) {
      const last = past.at(-1);
      if (last && last.from >= sent && same(last.wish, wish)) last.n++;
      else past.push({ from: now, n: 1, wish: { ...wish } });
      now++;
      step(wish);
    },
    /** Những bước chưa gửi. */
    take() {
      const fresh = past.filter((s) => s.from >= sent);
      sent = now;
      return fresh;
    },
    /** Nhận trạng thái mới. */
    apply({ wishes, paused, ack, ...shared }: Snapshot) {
      const first = film[0]?.game.clock ?? Infinity;
      const known = film.length ? frame(shared.clock) : null;
      const events = known?.game.clock === shared.clock ? known.events : [];
      const { hitId, hitter, lastHit, ball, bounces } = shared.world;
      if (known && hitId > known.game.world.hitId) {
        const hit: GameEvent = { type: 'hit', side: lastHit, by: hitter, kind: 'drive', speed: Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z), volley: bounces === 0, flaw: null };
        (shared.clock > shown ? events : overdue).push(hit);
      }
      Object.assign(g, shared);
      rest = wishes.slice(1);
      past = past.filter((p) => p.from + p.n > ack);
      film = shared.clock >= first && shared.clock <= first + film.length ? film.slice(0, shared.clock - first) : [];
      film.push({ game: copy(g), events });
      if (!paused) for (const p of past) for (let i = Math.max(p.from, ack); i < p.from + p.n; i++) step(p.wish);
      lag = Math.max(g.clock - shared.clock, lag);
      if (!known) shown = g.clock - lag;
      compose();
    },
    /** Cho cảnh vẽ chạy tiếp dt giây. Trả về những gì vừa xảy ra trong cảnh. */
    show(dt: number): GameEvent[] {
      const { server, taker, lastHit } = g.world;
      lag = Math.max(0, lag - dt * FORGET);
      const mine = g.state === 'serve' ? server === 0 : lastHit === 1 && taker === 0; // sắp tới lượt mình đánh
      const behind = g.clock - shown - (mine ? 0 : lag);
      const from = Math.floor(shown);
      shown = Math.min(g.clock, shown + (dt / STEP) * (1 + clamp((behind * STEP) / EASE, -0.5, 1)));
      if (g.clock - shown > FILM / 2) shown = g.clock - lag; // đứng hình quá lâu
      const events = overdue;
      overdue = [];
      for (let c = Math.max(from + 1, film[0].game.clock); c <= shown; c++) events.push(...frame(c).events);
      if (film.length > FILM) film = film.slice(-FILM);
      compose();
      return events;
    },
    /** Trận để vẽ: mình ở hiện tại, bóng và người khác theo giờ đang vẽ. */
    get scene() {
      return scene;
    },
    /** Giây, từ lúc bấm tới lúc chủ phòng thấy rồi báo lại. */
    get lag() {
      return lag * STEP;
    },
  };
}

/** Một chỗ trong phòng. owner: ai đang giữ chỗ, rỗng là máy. */
export type Seat = { who: number; owner: string };
export const HOST = 'host';
/** Chọn trùng nhân vật cũng được. Chỗ của máy thì xếp sẵn các nhân vật khác. */
export const openRoom = (pair: boolean, who: number): Seat[] =>
  Array.from({ length: pair ? 4 : 2 }, (_, i) => ({ who: (who + i) % CAST.length, owner: i ? '' : HOST }));
/** null: phòng đã đủ người. */
export function join(seats: Seat[], owner: string, who: number) {
  const free = seats.findIndex((s) => !s.owner);
  return free < 0 ? null : change(seats.map((s, i) => (i === free ? { ...s, owner } : s)), owner, who);
}
export const leave = (seats: Seat[], owner: string) => seats.map((s) => (s.owner === owner ? { ...s, owner: '' } : s));
/** Đổi nhân vật của mình. */
export const change = (seats: Seat[], owner: string, who: number) => seats.map((s) => (s.owner === owner && CAST[who] ? { ...s, who } : s));
/** Đổi sang một chỗ đang do máy giữ. */
export function sit(seats: Seat[], owner: string, to: number) {
  const from = seats.findIndex((s) => s.owner === owner);
  if (from < 0 || !seats[to] || seats[to].owner) return seats;
  return seats.map((s, i) => (i === to ? seats[from] : i === from ? seats[to] : s));
}
