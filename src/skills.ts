import { CAST, EFFECTS, PITY, PULLS, SKILLS, STEP, type Mark } from './constants.ts';
import { random, teamOf, type Side } from './physics.ts';
import { outside, type Player } from './player.ts';
import type { Game } from './rules.ts';

export const skillOf = (g: Game, i: number) => CAST[g.cast[i]].skill;
const STALL = 3; // giây, chờ giao lâu hơn chừng này thì thôi hồi chiêu, để không ai cầm bóng câu giờ

/** Người thứ i quay gacha, trả về con nào trong PULLS. Trượt 5 sao mấy lần liền thì chắc chắn ra. */
export function roll(g: Game, i: number) {
  const sure = ++g.missed[i] >= PITY;
  const pool = PULLS.map((p) => (sure && p.star < 5 ? 0 : p.rate));
  let left = random(g.world) * pool.reduce((a, b) => a + b);
  const pull = pool.findIndex((rate) => (left -= rate) < 0);
  if (PULLS[pull].star === 5) g.missed[i] = 0;
  return pull;
}
/** Đang quay ngược thời gian: có người quay ra 5 sao. */
export const rewinds = ({ act }: Game) => !!act && PULLS[act.pull]?.star === 5;
const REWIND = 1.6; // giây, đoạn tua ngược thêm vào cuối cảnh
/** Cảnh ra chiêu đang diễn dài bao nhiêu giây. */
export const sceneTime = (g: Game) => SKILLS[skillOf(g, g.act!.by)].scene + (rewinds(g) ? REWIND : 0);

/** Người thứ i ra chiêu được ngay lúc này không. */
export function canCast(g: Game, i: number) {
  if (!g.skills || g.cool[i] > 0 || outside(g.world, i)) return false;
  const waiting = g.state === 'serve' && !g.toss;
  if (!waiting && g.state !== 'rally' && g.state !== 'point') return false;
  switch (skillOf(g, i)) {
    case 'gacha': // đang đánh thì về đầu pha này, vừa mất điểm thì về đầu pha vừa mất
      return g.state === 'rally' || (g.loser === teamOf(i) && !!(waiting ? g.was : g.now));
    case 'cave':
      return waiting && !g.world.duel;
    case 'loot':
      return waiting;
    case 'blame':
      return g.state === 'rally';
    default:
      return true;
  }
}

/** Hang bắt ai: trong hai đối thủ, người ở gần dấu ngắm hơn. */
export function targetOf(g: Game, i: number, aimX: number) {
  const [a, b] = [1 - teamOf(i), 3 - teamOf(i)];
  const { players } = g.world;
  return !players[b] || Math.abs(players[a].pos.x - aimX) <= Math.abs(players[b].pos.x - aimX) ? a : b;
}

/** Máy có nên bấm skill lúc này không. */
export function wantsSkill(g: Game, i: number) {
  if (!canCast(g, i)) return false;
  const { hits, lastHit, bounces } = g.world;
  switch (skillOf(g, i)) {
    case 'gacha':
      return g.state !== 'rally' && g.timer > 0.5; // để dành cho lúc mất điểm
    case 'blame':
      return hits > 2 && lastHit === teamOf(i) && bounces === 0; // bóng đang bay sang bên kia
    default:
      return g.state === 'serve';
  }
}

/** Thời gian trôi trong một bước. Tác dụng của skill chỉ hao khi bóng đang đánh. */
export function passTime(g: Game) {
  if (g.state !== 'serve' || g.timer < STALL) g.cool = g.cool.map((t) => Math.max(0, t - STEP));
  if (g.state !== 'rally') return;
  const { fog, players } = g.world;
  for (const side of [0, 1]) fog[side] = Math.max(0, fog[side] - STEP);
  // Hết giờ giữa pha thì còn giữ tới hết pha đó, riêng lời chửi thì hết giờ là thôi.
  for (const { fx } of players) for (const mark in fx) fx[mark as Mark] &&= Math.max(mark === 'blame' ? 0 : STEP, fx[mark as Mark]! - STEP);
}
/** Sang pha mới thì bỏ những tác dụng đã hết giờ. */
export function wearOff({ fx }: Player) {
  for (const mark in fx) if (mark === 'blame' || fx[mark as Mark]! <= STEP) delete fx[mark as Mark];
}

/** Những skill chỉ tác động lên người và sân. Hang và Rimuru phải dựng lại pha bóng nên nằm ở rules.ts. */
export function affect(g: Game, by: number, pull: number) {
  const { players, fog } = g.world;
  const skill = skillOf(g, by);
  const foes: Side = teamOf(by) === 0 ? 1 : 0;
  const { last, marks } = SKILLS[skill];
  if (skill === 'fog') fog[foes] = last;
  for (const mark of skill === 'gacha' ? [PULLS[pull].mark!] : marks) {
    const { to } = EFFECTS[mark];
    players.forEach((p, i) => (to === 'self' ? i === by : (teamOf(i) === foes) === (to === 'foes')) && (p.fx[mark] = Math.max(STEP, last)));
  }
}
