import { CAST, PITY, PULLS, SKILLS, STEP } from './constants.ts';
import { random, teamOf, type Side } from './physics.ts';
import { outside } from './player.ts';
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
    case 'domain':
      return waiting && !g.world.duel;
    case 'bark':
      return g.state === 'rally';
    default:
      return true;
  }
}

/** Lãnh địa bắt ai: trong hai đối thủ, người ở gần dấu ngắm hơn. */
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
    case 'bark':
      return hits > 2 && lastHit === teamOf(i) && bounces === 0; // bóng đang bay sang bên kia
    default:
      return g.state === 'serve';
  }
}

/** Thời gian trôi trong một bước. Tác dụng của skill chỉ hao khi bóng đang đánh. */
export function passTime(g: Game) {
  if (g.state !== 'serve' || g.timer < STALL) g.cool = g.cool.map((t) => Math.max(0, t - STEP));
  const { fog, players } = g.world;
  if (g.state !== 'rally') {
    for (const p of players) {
      if (p.buff <= STEP) p.buff = 0;
      if (p.petLeft <= STEP) p.petLeft = 0;
    }
    return;
  }
  for (const side of [0, 1]) fog[side] = Math.max(0, fog[side] - STEP);
  // Hết giờ giữa pha thì còn giữ tới hết pha đó.
  const wear = (left: number) => left && Math.max(STEP, left - STEP);
  for (const p of players) Object.assign(p, { buff: wear(p.buff), petLeft: wear(p.petLeft) });
}

/** Những skill chỉ tác động lên người và sân. Lãnh địa và Rimuru phải dựng lại pha bóng nên nằm ở rules.ts. */
export function affect(g: Game, by: number, pull: number) {
  const { players, fog } = g.world;
  const skill = skillOf(g, by);
  const foes: Side = teamOf(by) === 0 ? 1 : 0;
  const { last } = SKILLS[skill];
  if (skill === 'gacha') players.forEach((p, i) => (PULLS[pull].foes ? teamOf(i) === foes : i === by) && Object.assign(p, { pet: pull, petLeft: last }));
  if (skill === 'puzzle') players[by].buff = last;
  if (skill === 'fog') fog[foes] = last;
  if (skill === 'bark') players.forEach((p, i) => teamOf(i) === foes && (p.stun = last));
}
