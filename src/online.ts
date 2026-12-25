import { LEVELS, ME } from './constants.ts';
import { clamp, type GameEvent, type Point, type Vec } from './physics.ts';
import { makeIntent, type Intent } from './player.ts';
import { think, tick, type Game } from './rules.ts';

/**
 * Chơi qua mạng. Máy của chủ phòng chạy trận thật; khách gửi ý định, nhận lại trạng thái rồi chạy tiếp cùng bộ luật
 * trên máy mình cho tới hiện tại, nên thấy mình chạy và đánh ngay, không phải chờ một vòng mạng.
 * Ai cũng thấy mình là người 0: chỗ i của chủ phòng là chỗ i ^ seat của khách ngồi ở seat.
 */
const SHARED = ['state', 'timer', 'world', 'cast', 'right', 'awake', 'score', 'toss', 'force', 'stats', 'slide', 'loser', 'by', 'reason'] as const;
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
  const { world: w } = s;
  return {
    ...s,
    state: across && s.state === 'win' ? 'lose' : across && s.state === 'lose' ? 'win' : s.state,
    world: {
      ...w,
      ball: { pos: turn(w.ball.pos), vel: turn(w.ball.vel) },
      players: seats(w.players).map((p) => ({ ...p, pos: turn(p.pos), vel: turn(p.vel) })),
      lastHit: w.lastHit ^ across, hitter: w.hitter ^ seat, taker: w.taker ^ seat, server: w.server ^ seat, box: w.box * flip,
    },
    cast: seats(s.cast), stats: seats(s.stats), slide: seats(s.slide),
    right: sides(s.right).map((i) => i ^ seat), score: sides(s.score),
    awake: s.awake < 0 ? -1 : s.awake ^ seat, loser: s.loser ^ across, by: s.by ^ seat,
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
    wish: { move: point(s?.wish?.move, 1), aim: point(s?.wish?.aim, 8), hold: s?.wish?.hold === true, lob: s?.wish?.lob === true },
  }));

const LATE = 36; // bước (0,15 giây): ý định của khách dồn lại quá chừng này thì bỏ bớt cho kịp

/** Phía chủ phòng: ý định của một khách, đọc dần mỗi bước mô phỏng một nấc. */
export function createRemote(seat: number) {
  const queue: Span[] = [];
  let wish = makeIntent(0);
  let done = 0;
  const next = () => {
    const span = queue[0];
    if (!span) return;
    wish = span.wish;
    done = ++span.from;
    if (--span.n === 0) queue.shift();
  };
  return {
    seat,
    push: (spans: Span[]) => void queue.push(...spans),
    /** Ý định của khách, theo hướng nhìn của chủ phòng. */
    pull() {
      next();
      for (let waiting = queue.reduce((sum, s) => sum + s.n, 0); waiting > LATE; waiting--) next();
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

export function snapshot(g: Game, wishes: Intent[], paused: boolean, remote: Remote): Snapshot {
  const shared = Object.fromEntries(SHARED.map((key) => [key, g[key]])) as Shared;
  return seenFrom({ ...shared, wishes, paused, ack: remote.done }, remote.seat);
}

const same = (a: Intent, b: Intent) => a.hold === b.hold && a.lob === b.lob && a.move.x === b.move.x && a.move.z === b.move.z && a.aim.x === b.aim.x && a.aim.z === b.aim.z;

/** Phía khách: nhớ ý định của mình, gửi đi, và mỗi khi có trạng thái mới thì chạy lại từ đó tới hiện tại. */
export function createGuest(g: Game) {
  let past: Span[] = []; // những bước chủ phòng chưa dùng
  let now = 0; // số bước đã chạy
  let sent = 0;
  let rest: Intent[] = g.cast.slice(1).map(() => makeIntent(0));
  // Bấm để khỏi chờ giữa hai pha là việc của chủ phòng.
  const step = (wish: Intent) => tick(g, g.state === 'point' ? { ...wish, hold: false, lob: false } : wish, rest);
  return {
    /** Một bước trên máy khách. */
    step(wish: Intent): GameEvent[] {
      const last = past.at(-1);
      if (last && last.from >= sent && same(last.wish, wish)) last.n++;
      else past.push({ from: now, n: 1, wish: { ...wish } });
      now++;
      return step(wish);
    },
    /** Những bước chưa gửi. */
    take() {
      const fresh = past.filter((s) => s.from >= sent);
      sent = now;
      return fresh;
    },
    /** Nhận trạng thái mới. Trả về cú đánh mà máy khách chưa kịp thấy, để có tiếng và hiệu ứng. */
    apply(s: Snapshot): GameEvent[] {
      const known = g.world.hitId;
      const { wishes, paused, ack, ...shared } = s;
      Object.assign(g, shared);
      rest = wishes.slice(1);
      past = past.filter((p) => p.from + p.n > ack);
      if (!paused) for (const p of past) for (let i = Math.max(p.from, ack); i < p.from + p.n; i++) step(p.wish);
      const { hitId, hitter, lastHit, ball, bounces } = g.world;
      if (hitId <= known) return [];
      return [{ type: 'hit', side: lastHit, by: hitter, kind: 'drive', speed: Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z), volley: bounces === 0, flaw: null }];
    },
  };
}

/** Một chỗ trong phòng. owner: ai đang giữ chỗ, rỗng là máy. */
export type Seat = { who: number; owner: string };
export const HOST = 'host';
/** Mọi nhân vật, nhân vật mặc định đứng đầu. */
export const ROSTER = [ME, ...LEVELS.keys()].slice(0, LEVELS.length);

/** Không ai trùng nhân vật: người vào sau, rồi tới máy, lấy nhân vật còn trống. */
function dealt(seats: Seat[]): Seat[] {
  const used = new Set<number>();
  const pick = (want: number) => {
    const who = used.has(want) || !LEVELS[want] ? ROSTER.find((c) => !used.has(c))! : want;
    used.add(who);
    return who;
  };
  const out = seats.map((s) => ({ ...s }));
  for (const s of out) if (s.owner === HOST) s.who = pick(s.who);
  for (const s of out) if (s.owner && s.owner !== HOST) s.who = pick(s.who);
  for (const s of out) if (!s.owner) s.who = pick(s.who);
  return out;
}
export const openRoom = (pair: boolean, who: number) => dealt((pair ? [who, 0, 1, 2] : [who, 0]).map((w, i) => ({ who: w, owner: i ? '' : HOST })));
/** null: phòng đã đủ người. */
export function join(seats: Seat[], owner: string, who: number) {
  const free = seats.findIndex((s) => !s.owner);
  return free < 0 ? null : dealt(seats.map((s, i) => (i === free ? { who, owner } : s)));
}
export const leave = (seats: Seat[], owner: string) => dealt(seats.map((s) => (s.owner === owner ? { ...s, owner: '' } : s)));
/** Đổi sang một chỗ đang do máy giữ. */
export function sit(seats: Seat[], owner: string, to: number) {
  const from = seats.findIndex((s) => s.owner === owner);
  if (from < 0 || !seats[to] || seats[to].owner) return seats;
  return seats.map((s, i) => (i === to ? seats[from] : i === from ? seats[to] : s));
}
