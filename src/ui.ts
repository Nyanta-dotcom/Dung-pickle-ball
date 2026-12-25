import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { C, CAST, CHARGE, EFFECTS, LEVELS, LOOT, ME, PITY, PULLS, SKILLS, TAP, type Skill } from './constants.ts';
import { PET_ART } from './pets.ts';
import { clamp, teamOf, type Flaw } from './physics.ts';
import type { Room, Terms } from './net.ts';
import { HOST } from './online.ts';
import { blind, canHit, inKitchen, mustWait, outside } from './player.ts';
import { LEVELS as QUALITY } from './quality.ts';
import { matchPoint, prize, type Game, type Reason } from './rules.ts';
import { canCast, skillOf, targetOf } from './skills.ts';

const $ = (id: string) => document.getElementById(id)!;
const WHY: Record<Reason, string> = {
  net: 'Không qua lưới',
  out: 'Ra ngoài',
  box: 'Giao sai ô',
  serveKitchen: 'Giao bóng chạm kitchen',
  double: 'Để bóng nảy hai lần',
  missed: 'Không đỡ được',
  kitchen: 'Vô-lê trong kitchen',
  slide: 'Vô-lê rồi trượt vào kitchen',
};
const FLAW: Record<Flaw, string> = { early: 'Vung sớm', late: 'Vung muộn', far: 'Với xa', run: 'Đang chạy', fast: 'Bóng tới quá nhanh', force: 'Giao quá mạnh' };

const setText = (id: string, text: string) => {
  if ($(id).textContent !== text) $(id).textContent = text;
};

const COACHED = 5; // hướng dẫn trong lúc chơi chỉ hiện ở chừng này pha đầu, kể từ lúc mở trang
let rallies = 0;

let online = false; // đang chơi với người qua mạng
/** Tên gọi trong trận. */
function nameOf(g: Game, i: number) {
  const { who, short } = CAST[g.cast[i]];
  return i === 0 ? 'Bạn' : g.cast.length > 2 || online ? short : who;
}
/** Tên một đội: hai người thì nối lại. */
const teamName = (g: Game, side: number) => g.cast.map((_, i) => i).filter((i) => i % 2 === side).map((i) => nameOf(g, i)).join(' & ');

/** Lời thoại bật ra trong cảnh ra chiêu. */
const SHOUTS: Partial<Record<Skill, [string, string, string]>> = {
  rooster: ['Ò', 'Ó', 'O!'],
  blame: ['Tại mày!', 'Đánh kiểu gì?!', '#@%&!!'],
  cash: ['Tiền nè!', 'Khỏi thối!', 'Lụm đi!'],
  holy: ['Amen!', 'Ngon không?', 'Mời cả nhà!'],
  cave: ['Huynh đệ ơi', 'Vào đây chơi', 'Hay lắm!'],
  loot: ['@everyone vào ăn hôi!', 'Tới liền', 'Chừa phần với!'],
};
const REVEAL = 0.95; // giây trong cảnh quay gacha, lúc thẻ lật ra; khớp với các con số ở #gacha trong index.html
/** Con vừa quay ra làm gì, nhìn từ phía mình. */
const effect = (g: Game, { by, pull }: NonNullable<Game['act']>) => {
  const { mark, about } = PULLS[pull];
  const team = g.cast.length > 2 ? 'đội bạn' : 'bạn';
  return `${mark && EFFECTS[mark].to === 'foes' ? (teamOf(by) ? team : 'bên kia') : ''} ${about}`.trim();
};

/** Skill vừa ra làm gì. */
function deed(g: Game, { by, foe, pull }: NonNullable<Game['act']>) {
  const pair = g.cast.length > 2;
  const [mine, theirs] = [pair ? 'đội bạn' : 'bạn', pair ? 'đội bên kia' : 'đối thủ'];
  const [us, them] = teamOf(by) ? [theirs, mine] : [mine, theirs]; // đội ra chiêu, đội còn lại
  switch (skillOf(g, by)) {
    case 'gacha':
      return g.timer < REVEAL ? 'đang quay gacha' : `quay ra ${PULLS[pull].name} ${PULLS[pull].star} sao: ${effect(g, g.act!)}`;
    case 'cave':
      return `lừa ${foe ? nameOf(g, foe) : 'bạn'} vào hang đấu tay đôi`;
    case 'puzzle':
      return 'đeo Trò chơi ngàn năm, chạy nhanh hơn, đánh chuẩn hơn';
    case 'fog':
      return teamOf(by) ? 'thả sương che lưới, bạn chỉ thấy bóng khi bóng bay ra' : 'thả sương che lưới, đối thủ không thấy hướng bóng';
    case 'rooster':
      return `múa Hùng kê quyền, ${pair ? `${us} ` : ''}đánh mạnh là bóng bay vù vù`;
    case 'holy':
      return `rẩy nước thánh để đánh chuẩn hơn, mời ${them} ăn thịt chó cho mất tập trung`;
    case 'blame':
      return `chửi cho ${them} suy sụp, không vung vợt nổi`;
    case 'cash':
      return `vung tiền đầy sân, ${them} giẫm lên là trượt`;
    case 'loot':
      return `gọi cả group vào ăn hôi, ${us} thắng pha này được ${LOOT} điểm`;
  }
}

/** Dòng chữ giữa màn hình. out: bóng đang tới sẽ ra ngoài. aimX: đang ngắm sang đâu. */
function hint(g: Game, out: boolean, aimX: number) {
  const w = g.world;
  const me = w.players[0];
  const pair = g.cast.length > 2;
  const coach = rallies < COACHED;
  if (g.act) return `${nameOf(g, g.act.by)} ${deed(g, g.act)}`;
  if (g.state === 'point') return `${nameOf(g, g.by)} mất điểm: ${WHY[g.reason]}`;
  if (outside(w, 0)) return 'Bạn đứng ngoài hang, chờ hết pha này';
  if (g.state === 'serve') {
    if (g.toss) return '';
    const last = matchPoint(g);
    const lead = last === null ? '' : last === 0 ? `Điểm quyết định của ${pair ? 'đội bạn' : 'bạn'}. ` : `Cẩn thận, điểm quyết định của ${pair ? 'đội bên kia' : nameOf(g, 1)}. `;
    const rich = ([0, 1] as const).find((side) => prize(g, side) > 1);
    const stake = rich === undefined ? '' : `${rich ? (pair ? 'Đội bên kia' : nameOf(g, 1)) : pair ? 'Đội bạn' : 'Bạn'} thắng pha này được ${LOOT} điểm. `;
    const taker = !pair ? '' : w.taker === 0 ? ', bạn đỡ' : w.taker === 2 ? `, ${nameOf(g, 2)} đỡ` : '';
    if (w.server) return `${lead}${stake}${nameOf(g, w.server)} giao bóng${taker}`;
    return lead + stake + (coach ? 'Nhấn chuột để giao an toàn, giữ rồi thả để giao mạnh' : 'Nhấn hoặc giữ chuột để giao bóng');
  }
  if (me.fx.blame) return 'Bạn đang suy sụp, chưa vung vợt được';
  if (g.state === 'rally' && g.armed[0] && skillOf(g, 0) === 'cave') return `Hang sẽ mở ở đầu pha tới và bắt ${nameOf(g, targetOf(g, 0, aimX))}${pair ? '. Rê chuột để chọn người' : ''}`;
  if (g.state !== 'rally' || w.lastHit === 0) return '';
  if (blind(w, 0)) return 'Sương che mất bóng, chờ bóng bay ra';
  if (w.taker === 2) return `Để ${nameOf(g, 2)} đỡ`;
  if (mustWait(w, 0)) return 'Chờ nảy';
  if (w.bounces === 0 && inKitchen(me)) return 'Chân đang trong kitchen: chờ bóng nảy rồi mới đánh';
  if (!coach) return '';
  if (out) return 'Vòng đỏ: bóng sẽ ra ngoài, cứ để bóng đi';
  return canHit(w, 0) ? 'Nhấn: dink. Giữ rồi thả: đánh mạnh' : w.bounces === 0 ? 'Chạy tới vòng vàng' : '';
}

/** Bảng thống kê cuối trận. */
function drawStats({ stats: [stats] }: Game) {
  const [why, times] = Object.entries(stats.faults).sort((a, b) => b[1] - a[1])[0] ?? [];
  const rows: [string, string][] = [
    ['Pha dài nhất', `${stats.longest} cú`],
    ['Cú nhanh nhất của bạn', `${Math.round(stats.fastest * 3.6)} km/h`],
    ['Điểm bạn đánh thắng', String(stats.winners)],
    ['Hay mất điểm nhất vì', why ? `${WHY[why as Reason].toLowerCase()} (${times} lần)` : 'chưa mất điểm nào'],
  ];
  fill($('stats'), rows);
}

let refused = 0; // tới lúc nào thì thôi báo vì sao chưa ra chiêu được
/** Ô skill của người chơi: tên, còn hồi bao lâu, hoặc còn tác dụng bao lâu. */
function drawSkill(g: Game, show: boolean) {
  $('skill').hidden = !show || !g.skills;
  if ($('skill').hidden) return;
  const skill = skillOf(g, 0);
  const { name, when, cool, last, marks: [mark] } = SKILLS[skill];
  const { players, fog } = g.world;
  const left = !last ? 0 : skill === 'fog' ? fog[1] : (mark && players[+(EFFECTS[mark].to === 'foes')].fx[mark]) || 0;
  const wait = g.cool[0];
  const ready = !wait && canCast(g, 0);
  setText('skill-name', name);
  const note = left ? `còn ${Math.ceil(left)} giây` : wait ? `hồi ${Math.ceil(wait)} giây` : g.armed[0] ? 'chờ đầu pha tới' : 'sẵn sàng';
  const luck = skill !== 'gacha' ? '' : g.missed[0] === PITY - 1 ? ', lần này chắc 5 sao' : `, bảo hiểm ${g.missed[0]}/${PITY - 1}`;
  setText('skill-note', performance.now() < refused && !ready && !wait ? when : note + luck);
  $('skill').dataset.mode = left ? 'on' : wait ? 'wait' : g.armed[0] ? 'armed' : ready ? 'ready' : 'idle';
  $('skill').style.setProperty('--k', (left ? left / last : 1 - wait / cool).toFixed(3));
}

/** Các màn đã mở từ trang chủ tới đây; rỗng là đang ở trang chủ. Quay lại là vẽ lại màn trước. */
const trail: (() => void)[] = [];
let page: 'pick' | 'roster' | 'room' = 'pick'; // màn đang mở khi không ở trang chủ: danh sách nút, chọn nhân vật, hay phòng chơi online
let shown = '';
/** Độ trễ mạng của khách, tính bằng giây. 0: không có gì để báo. */
export const showPing = (lag: number) => setText('ping', lag ? `Trễ mạng ${Math.round(lag * 100)}0 ms` : '');

/** Vẽ chữ theo trạng thái trận. Chỉ đụng vào trang khi có gì đổi. note: dòng báo thay cho gợi ý, ví dụ mất mạng. */
export function drawUi(g: Game, paused: boolean, out: boolean, aimX: number, note = '') {
  const menu = g.state === 'menu';
  const over = g.state === 'win' || g.state === 'lose';
  const playing = !menu && !over && !paused;
  setText('hint', playing ? note || hint(g, out, aimX) : '');
  drawSkill(g, playing);
  if (g.act) $('cast').dataset.far = String(g.timer > SKILLS[skillOf(g, g.act.by)].close);
  $('hint').dataset.side = g.state === 'point' ? String(g.loser) : '';
  const key = [menu || over ? g.state : paused, trail.length, page, g.score, g.world.server, g.cast, g.act?.by, g.world.duel?.foe].join();
  if (key === shown) return;
  if (g.state === 'point') rallies++;
  if (!menu && online) page = 'room'; // chủ phòng bắt đầu lúc mình đang đổi nhân vật
  shown = key;
  const { classList } = document.body;
  classList.toggle('playing', playing);
  classList.toggle('dark', !menu && !!g.world.duel);
  $('cast').hidden = !g.act || paused;
  if (g.act) {
    const skill = skillOf(g, g.act.by);
    setText('cast-name', SKILLS[skill].name);
    $('cast').dataset.skill = skill;
    [...$('shouts').children].forEach((b, i) => (b.textContent = SHOUTS[skill]?.[i] ?? ''));
    const pull = PULLS[g.act.pull];
    if (pull) {
      $('cast').dataset.star = String(pull.star);
      setText('pull-rank', ['R', 'SR', 'SSR'][pull.star - 3]);
      setText('pull-name', pull.name);
      setText('pull-about', effect(g, g.act));
      $('pull-art').setAttribute('href', PET_ART[g.act.pull]);
    }
  }
  $('hud').hidden = menu;
  setText('mine', String(g.score[0]));
  setText('theirs', String(g.score[1]));
  setText('us', teamName(g, 0));
  setText('foe', teamName(g, 1) + (g.cast.length > 2 || online ? '' : ` (${g.level.name})`));
  $('hud').dataset.server = String(g.world.server % 2);
  $('logo').hidden = $('home').hidden = !menu || trail.length > 0;
  for (const id of ['pick', 'roster', 'room']) $(id).hidden = !menu || !trail.length || page !== id;
  $('end').hidden = !over;
  $('pause').hidden = !paused || menu || over;
  setText('result', g.state === 'win' ? 'Bạn thắng' : 'Bạn thua');
  setText('final', `${g.score[0]} – ${g.score[1]} trước ${teamName(g, 1)}`);
  if (over) drawStats(g);
  // Mở màn nào thì chọn sẵn nút đầu của màn đó, để bấm Enter là đi tiếp. Các màn chọn tự lo phần này.
  const front = [...document.querySelectorAll<HTMLElement>('#home, #pause, #end')].find((e) => e.checkVisibility());
  [...(front?.querySelectorAll('button') ?? [])].find((b) => !b.hidden)?.focus();
}

/** Lý do cú đánh kém chính xác, hiện cạnh nhân vật. */
export function showFlaw(flaw: Flaw, at: { x: number; y: number }) {
  const el = $('flaw');
  el.textContent = FLAW[flaw];
  el.style.translate = `${at.x + 46}px ${at.y - 34}px`;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate({ opacity: [1, 1, 0] }, 1100);
}

/** Thanh lực cạnh nhân vật, chỉ hiện khi giữ quá ngưỡng nhấn nhanh. */
export function showPower(held: number, at: { x: number; y: number }) {
  const bar = $('power');
  bar.hidden = held < TAP;
  if (bar.hidden) return;
  bar.style.translate = `${at.x + 46}px ${at.y}px`;
  (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp((held - TAP) / (CHARGE - TAP), 0, 1)})`;
}

type Actions = {
  /** Đấu với máy: nhân vật ở từng chỗ, mình là chỗ đầu. */
  start(cast: number[]): void;
  again(): void;
  resume(): void;
  menu(): void;
  /** Những nhân vật đứng trên sân ở màn đang mở, theo thứ tự chỗ trong trận. */
  show(cast: number[]): void;
  create(pair: boolean, me: number): void;
  enter(code: string, me: number): void;
  sit(to: number): void;
  /** Đổi nhân vật trong phòng. */
  pick(who: number): void;
  /** Đổi sức của máy, bật tắt skill. */
  terms(terms: Terms): void;
  go(): void;
  leave(): void;
  mute(): boolean;
  quality(choice: number | null): void;
  tick(press: boolean): void;
};
/** about: các dòng giới thiệu, mỗi dòng có tên và lời. */
type Choice = { label: string; small?: string; about?: [string, string][]; cast: number[]; go(): void };

const terms: Terms = { skills: true, level: 1 }; // lựa chọn của người chơi này; trong phòng thì theo chủ phòng
const skillLine = (c: number): [string, string] => {
  const { name, about, cool } = SKILLS[CAST[c].skill];
  return [name, `${about} Hồi ${cool} giây.`];
};
const fill = (dl: Element, rows: [string, string][]) =>
  dl.replaceChildren(
    ...rows.flatMap(([name, value]) => {
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }),
  );

const makeButton = (label: string, small = '') => {
  const b = document.createElement('button');
  const note = document.createElement('small');
  note.textContent = small;
  b.append(label, note);
  return b;
};

/** Ảnh chân dung của một nhân vật, nền theo màu skill. null: chưa chọn ai. */
function portrait(c: number | null) {
  const face = document.createElement('i');
  face.className = 'face';
  if (c === null) face.textContent = '?';
  else {
    face.dataset.skill = CAST[c].skill;
    face.style.setProperty('--n', String(c));
  }
  return face;
}

let seated = { me: 0, who: ME }; // mình ngồi đâu trong phòng, đang là ai
/** Màn phòng chơi. null: chưa vào phòng nào. */
export function drawRoom(room: Room | null, hosting: boolean, status: string) {
  online = !!room;
  $('enter').hidden = !!room;
  $('lobby').hidden = !room;
  setText('status', status);
  setText('change', room ? 'Về phòng' : 'Đổi đối thủ');
  $('again').hidden = $('change').hidden = !!room && !hosting; // chơi tiếp hay không là do chủ phòng
  $('quit').hidden = !room;
  if (!room) return;
  setText('code', room.code);
  seated = { me: room.me, who: room.seats[room.me].who };
  const people = room.seats.filter((s) => s.owner).length;
  const held = (document.activeElement as HTMLElement | null)?.dataset.seat; // vẽ lại thì vẫn chọn đúng ô đang bấm
  $('seats').replaceChildren(
    ...room.seats.map((seat, i) => {
      const waiting = !seat.owner && room.seats.length === 2; // 1v1 thì chỗ trống chờ người, không có máy
      const b = makeButton(waiting ? 'Chỗ trống' : CAST[seat.who].short, waiting ? 'đang chờ bạn bè' : i === room.me ? 'bạn, bấm để đổi nhân vật' : seat.owner === HOST ? 'chủ phòng' : seat.owner ? 'người chơi' : 'máy, bấm để ngồi đây');
      b.dataset.seat = String(i);
      b.prepend(portrait(waiting ? null : seat.who));
      b.disabled = i !== room.me && (!!seat.owner || room.seats.length < 4);
      return b;
    }),
  );
  if (held) (document.querySelector(`[data-seat="${held}"]`) as HTMLElement).focus();
  const { skills, level } = room.terms;
  fill($('mine-skill'), skills ? [skillLine(room.seats[room.me].who)] : []);
  setText('room-skills', `Skill: ${skills ? 'bật' : 'tắt'}`);
  setText('room-level', `Máy: ${LEVELS[level].name.toLowerCase()}`);
  $('room-level').hidden = room.seats.length < 4;
  for (const id of ['room-skills', 'room-level']) ($(id) as HTMLButtonElement).disabled = !hosting;
  $('go').hidden = !hosting;
  ($('go') as HTMLButtonElement).disabled = people < 2;
  if (!status) setText('status', people < 2 ? 'Gửi ID này cho bạn bè để họ vào phòng.' : hosting ? (people < room.seats.length ? 'Bắt đầu được rồi, chỗ trống do máy đánh.' : 'Đủ người rồi, bấm Bắt đầu.') : 'Chờ chủ phòng bấm Bắt đầu.');
  if (hosting && people > 1 && !held) $('go').focus();
}

export function bindButtons(on: Actions) {
  const about = $('about');
  const open = (step: () => void) => {
    trail.push(step);
    step();
  };
  /** Một màn chọn: đầu đề và danh sách nút. Rê tới nút nào thì xem trước nhân vật của nút đó. */
  const ask = (title: string, choices: Choice[]) => {
    page = 'pick';
    setText('ask', title);
    about.hidden = !choices[0].about;
    const buttons = choices.map(({ label, small, about: rows, cast, go }) => {
      const b = makeButton(label, small);
      b.onclick = go;
      b.onfocus = () => {
        on.show(cast);
        if (!rows) return;
        fill(about.firstElementChild!, rows);
      };
      return b;
    });
    $('choices').replaceChildren(...buttons);
    // Màn vừa hiện ở khung hình tới thì mới nhận được chọn sẵn.
    soon(() => (buttons.find((b) => b.matches(':hover')) ?? buttons[0]).focus());
    on.show(choices[0].cast);
  };
  /** Hai khung hình nữa thì màn vừa mở mới hiện ra và nhận được chọn sẵn. */
  const soon = (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run));

  /**
   * Trang chọn nhân vật: các chỗ trong trận ở trên, bảng chân dung ở dưới, người đang xem đứng trên sân.
   * Chọn xong chỗ này thì sang chỗ còn trống kế tiếp, đủ người thì đi tiếp. seats: tên chỗ và số chỗ trong trận.
   * cast: ai đang ở chỗ nào, theo số chỗ trong trận.
   */
  function roster(title: string, seats: { label: string; seat: number }[], done: (cast: number[]) => void, cast: number[] = []) {
    let now = 0;
    const full = () => seats.every(({ seat }) => cast[seat] !== undefined);
    const preview = (c?: number) => {
      const trial = [...cast];
      if (c !== undefined) trial[seats[now].seat] = c;
      const shown = trial.filter((x) => x !== undefined);
      on.show(shown.length ? shown : [ME]);
    };
    const drawSlots = () => {
      $('slots').replaceChildren(...seats.map(({ label, seat }, i) => {
        const c = cast[seat];
        const b = makeButton(label, c === undefined ? (i === now ? 'đang chọn' : 'chưa chọn') : CAST[c].short);
        b.prepend(portrait(c ?? null));
        b.dataset.team = String(seat % 2);
        b.classList.toggle('now', i === now);
        b.onclick = () => {
          now = i;
          drawSlots();
          focus();
        };
        return b;
      }));
      $('next').hidden = !full();
    };
    const choose = (c: number) => {
      cast[seats[now].seat] = c;
      const empty = seats.findIndex(({ seat }) => cast[seat] === undefined);
      if (empty < 0) return done([...cast]);
      now = empty;
      drawSlots();
      preview();
    };
    const tiles = [...CAST.keys(), null].map((c) => {
      const b = document.createElement('button');
      const name = document.createElement('span');
      name.textContent = c === null ? 'Ngẫu nhiên' : CAST[c].short;
      b.append(portrait(c), name);
      b.onclick = () => choose(c ?? Math.floor(Math.random() * CAST.length));
      b.onfocus = () => {
        preview(c ?? undefined);
        const { who, nick, style } = CAST[c ?? 0];
        fill($('bio'), c === null ? [['Ngẫu nhiên', 'Trúng ai thì chơi người đó.']] : [[nick ? `${who}, ${nick}` : who, `${style}.`], ...(terms.skills ? [skillLine(c)] : [])]);
      };
      return b;
    });
    const focus = () => tiles[cast[seats[now].seat] ?? ME].focus();
    return () => {
      page = 'roster';
      setText('who', title);
      $('faces').replaceChildren(...tiles);
      $('next').onclick = () => done([...cast]);
      drawSlots();
      preview();
      soon(focus);
    };
  }

  /** Màn cuối trước khi vào trận với máy. */
  const pickLevel = (cast: number[]) => () => ask('Chọn độ khó', [
    ...LEVELS.map(({ name, about }, level): Choice => ({ label: name, about: [[name, about]], cast, go: () => {
      setTerms({ level });
      on.start(cast);
    } })),
    { label: 'Skill', small: terms.skills ? 'đang bật' : 'đang tắt', about: [['Skill', 'Tắt thì cả trận không ai dùng được skill.']], cast, go: () => {
      setTerms({ skills: !terms.skills });
      pickLevel(cast)();
    } },
  ]);
  const YOU = { label: 'Bạn', seat: 0 };
  const FOE = { label: 'Đối thủ', seat: 1 };
  const pickCast = (pair: boolean) => roster('Chọn nhân vật', pair ? [YOU, { label: 'Đồng đội', seat: 2 }, FOE, { label: 'Đối thủ', seat: 3 }] : [YOU, FOE], (cast) => open(pickLevel(cast)));
  const pickMe = (go: (me: number) => void, was?: number[]) => roster('Chọn nhân vật của bạn', [YOU], ([me]) => go(me), was);
  let mine = ME; // nhân vật mang vào phòng online
  let pairs = false;
  const pickRoom = (pair: boolean, me: number) => () => {
    [mine, pairs, page] = [me, pair, 'room'];
    on.show([me]);
    drawRoom(null, false, '');
    soon(() => $('create').focus());
  };
  const pickMode = (pair: boolean) => () => ask(pair ? 'Đấu 2v2' : 'Đấu 1v1', [
    { label: 'Đấu với máy', cast: [ME], go: () => open(pickCast(pair)) },
    { label: 'Đấu với người', small: 'ID phòng', cast: [ME], go: () => open(pickMe((me) => open(pickRoom(pair, me)))) },
  ]);
  const exitRoom = () => {
    if (page !== 'room' && !online) return;
    on.leave();
    drawRoom(null, false, '');
  };
  const back = () => {
    if (page === 'roster' && online) return void (page = 'room'); // đang đổi nhân vật trong phòng
    exitRoom();
    trail.pop();
    if (trail.length) trail.at(-1)!();
    else on.show([ME]);
  };

  drawRoom(null, false, '');
  $('single').onclick = () => open(pickMode(false));
  $('double').onclick = () => open(pickMode(true));
  for (const b of document.querySelectorAll<HTMLElement>('.back')) b.onclick = back;
  $('create').onclick = () => {
    setText('status', 'Đang tạo phòng…');
    on.create(pairs, mine);
  };
  ($('join') as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const code = ($('id') as HTMLInputElement).value.replace(/\D/g, '');
    if (code.length !== 6) return setText('status', 'ID phòng gồm 6 chữ số.');
    setText('status', `Đang vào phòng ${code}…`);
    on.enter(code, mine);
  };
  $('seats').onclick = (e) => {
    const seat = (e.target as Element).closest('button')?.dataset.seat;
    if (seat === undefined) return;
    if (Number(seat) !== seated.me) return on.sit(Number(seat));
    pickMe((who) => {
      page = 'room';
      on.pick((mine = who));
    }, [mine])();
  };
  $('room-skills').onclick = $('skills').onclick = () => setTerms({ skills: !terms.skills });
  $('room-level').onclick = () => setTerms({ level: (terms.level + 1) % LEVELS.length });
  $('go').onclick = on.go;
  $('again').onclick = on.again;
  $('resume').onclick = on.resume;
  $('change').onclick = () => {
    on.menu();
    if (online) return;
    trail.pop(); // bỏ màn chọn độ khó, về trang chọn nhân vật
    trail.at(-1)?.();
  };
  $('leave').onclick = $('quit').onclick = () => {
    exitRoom();
    trail.length = 0;
    on.menu();
    on.show([ME]);
  };
  for (const b of document.querySelectorAll<HTMLElement>('[data-open]')) b.onclick = () => ($(b.dataset.open!) as HTMLDialogElement).showModal();

  /** Đang ở phòng của người khác thì theo luật của họ, lựa chọn này để dành cho trận sau. */
  function setTerms(change: Partial<Terms>) {
    on.terms(Object.assign(terms, change));
    setText('skills', terms.skills ? 'Bật' : 'Tắt');
  }

  const mute = () => setText('mute', on.mute() ? 'Tắt' : 'Bật');
  $('mute').onclick = mute;
  let choice: number | null = null;
  $('quality').onclick = () => {
    choice = choice === null ? QUALITY.length - 1 : choice ? choice - 1 : null;
    setText('quality', choice === null ? 'Tự động' : QUALITY[choice].name);
    on.quality(choice);
  };

  // Rê chuột hay bấm phím mũi tên đều là chọn nút, nên lúc nào cũng chỉ có một nút sáng.
  const buttonOf = (e: Event) => (e.target as Element).closest?.('button');
  addEventListener('pointerover', (e) => buttonOf(e)?.focus());
  addEventListener('focusin', (e) => buttonOf(e) && on.tick(false));
  addEventListener('click', (e) => buttonOf(e) && on.tick(true));
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) mute();
    if (e.code === 'KeyE') refused = performance.now() + 1600;
    const dialog = document.querySelector('dialog[open]');
    if (e.code === 'Escape' && !dialog && [...document.querySelectorAll('.back')].some((b) => b.checkVisibility())) back();
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (!step || document.activeElement instanceof HTMLInputElement) return;
    const buttons = [...(dialog ?? document).querySelectorAll('button')].filter((b) => b.checkVisibility() && !b.disabled);
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const row = e.code === 'ArrowDown' || e.code === 'ArrowUp' ? 5 : 1; // bảng chân dung mỗi hàng năm người
    buttons.at(now < 0 ? 0 : (now + step * (buttons[now].closest('#faces') ? row : 1)) % buttons.length)?.focus();
  });
}

/** Bảng chỉnh số, chỉ hiện khi mở trang với ?debug. */
export function debugPanel() {
  const gui = new GUI({ title: 'Chỉnh số', width: 330 });
  const NAMES: [string, [keyof typeof C, string, number, number][]][] = [
    ['Bóng', [['gravity', 'Trọng lực', 4, 16], ['drag', 'Lực cản', 0, 0.12], ['bounce', 'Độ nảy', 0.4, 0.95], ['grip', 'Giữ tốc độ khi nảy', 0.4, 1]]],
    ['Cú đánh', [
      ['dinkTime', 'Dink: giây bay', 0.5, 1.5], ['driveSlow', 'Mạnh, giữ ít: giây bay', 0.5, 1.6], ['driveFast', 'Mạnh, giữ đủ: giây bay', 0.3, 1.2],
      ['lobTime', 'Lốp: giây bay', 1, 3], ['assist', 'Trợ lực', 0, 1], ['stretch', 'Trợ lực: kéo dài bay', 0, 1],
    ]],
    ['Sai số', [
      ['errorDink', 'Dink', 0, 0.1], ['errorDrive', 'Đánh mạnh', 0, 0.1], ['errorLob', 'Lốp', 0, 0.1],
      ['errorTiming', 'Vung sớm/muộn', 0, 5], ['errorReach', 'Với xa', 0, 5], ['errorRun', 'Đang chạy', 0, 5], ['errorFast', 'Bóng tới nhanh', 0, 5], ['errorServe', 'Giao mạnh', 0, 5], ['popup', 'Bị ép thì bóng bổng', 0, 5],
    ]],
    ['Di chuyển', [['reach', 'Tầm với', 0.6, 2.5], ['run', 'Tốc độ chạy', 2, 8], ['accel', 'Gia tốc', 5, 60], ['brake', 'Hãm (nhỏ: trượt dài)', 4, 60], ['chargeRun', 'Tốc độ khi giữ lực (lần)', 0.2, 1]]],
  ];
  for (const [title, rows] of NAMES) {
    const folder = gui.addFolder(title);
    for (const [key, label, min, max] of rows) folder.add(C, key, min, max, 0.001).name(label);
  }
  for (const level of LEVELS) {
    const folder = gui.addFolder(`Máy: ${level.name}`);
    folder.add(level, 'reaction', 0, 1, 0.01).name('Phản xạ trễ (giây)');
    folder.add(level, 'speed', 0.3, 1.5, 0.01).name('Tốc độ chạy (lần)');
    folder.add(level, 'error', 0, 8, 0.1).name('Sai số (lần)');
    folder.add(level, 'timing', 0, 0.5, 0.01).name('Vung lệch nhịp (giây)');
    folder.add(level, 'dink', 0, 1, 0.01).name('Thích dink');
    folder.add(level, 'power', 0, 1, 0.01).name('Lực đánh mạnh');
    folder.add(level, 'place', 0, 1, 0.01).name('Đánh vào chỗ trống');
    folder.add(level, 'lob', 0, 1, 0.01).name('Thích lốp');
    folder.add(level, 'net', 0, 1, 0.01).name('Hay lên lưới');
    folder.add(level, 'serve', 0.25, 1, 0.01).name('Lực giao bóng');
    folder.add(level, 'read', 0, 1, 0.01).name('Đoán bài người chơi');
    folder.add(level, 'eye', 0, 1, 0.01).name('Nhìn nhầm chỗ rơi (mét)');
    folder.add(level, 'feet', 0, 1, 0.01).name('Lấn vào kitchen (mét)');
    folder.add(level, 'patience', 0, 40, 1).name('Kiên nhẫn (số cú)');
    folder.close();
  }
  const skills = gui.addFolder('Hồi chiêu (giây)');
  for (const { short, skill } of CAST) skills.add(SKILLS[skill], 'cool', 0, 120, 1).name(`${short}: ${SKILLS[skill].name}`);
  const odds = gui.addFolder('Gacha: cơ hội ra');
  for (const pull of PULLS) odds.add(pull, 'rate', 0, 100, 1).name(`${pull.name}, ${pull.star} sao`);
  const copy = {
    async run() {
      const text = JSON.stringify({ C, LEVELS, SKILLS, PULLS }, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        button.name('Đã sao chép');
      } catch {
        prompt('Trình duyệt chặn sao chép, hãy tự chép:', text);
      }
      setTimeout(() => button.name('Sao chép các số hiện tại'), 1500);
    },
  };
  const button = gui.add(copy, 'run').name('Sao chép các số hiện tại');
}
