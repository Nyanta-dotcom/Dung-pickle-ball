import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { C, CHARGE, LEVELS, ME, TAP, type Level } from './constants.ts';
import { clamp, type Flaw } from './physics.ts';
import type { Room } from './net.ts';
import { HOST, ROSTER } from './online.ts';
import { canHit, inKitchen, mustWait } from './player.ts';
import { LEVELS as QUALITY } from './quality.ts';
import { matchPoint, type Game, type Reason } from './rules.ts';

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
  const { who, short } = LEVELS[g.cast[i]];
  return i === 0 ? 'Bạn' : g.cast.length > 2 || online ? short : who;
}
/** Tên một đội: hai người thì nối lại. */
const teamName = (g: Game, side: number) => g.cast.map((_, i) => i).filter((i) => i % 2 === side).map((i) => nameOf(g, i)).join(' & ');

/** Dòng chữ giữa màn hình. out: bóng đang tới sẽ ra ngoài. */
function hint(g: Game, out: boolean) {
  const w = g.world;
  const me = w.players[0];
  const pair = g.cast.length > 2;
  const coach = rallies < COACHED;
  if (g.state === 'awaken') return `${nameOf(g, g.awake)} đeo Trò chơi ngàn năm`;
  if (g.state === 'point') return `${nameOf(g, g.by)} mất điểm: ${WHY[g.reason]}`;
  if (g.state === 'serve') {
    if (g.toss) return '';
    const last = matchPoint(g);
    const lead = last === null ? '' : last === 0 ? `Điểm quyết định của ${pair ? 'đội bạn' : 'bạn'}. ` : `Cẩn thận, điểm quyết định của ${pair ? 'đội bên kia' : nameOf(g, 1)}. `;
    const taker = !pair ? '' : w.taker === 0 ? ', bạn đỡ' : w.taker === 2 ? `, ${nameOf(g, 2)} đỡ` : '';
    if (w.server) return `${lead}${nameOf(g, w.server)} giao bóng${taker}`;
    return lead + (coach ? 'Nhấn chuột để giao an toàn, giữ rồi thả để giao mạnh' : 'Nhấn hoặc giữ chuột để giao bóng');
  }
  if (g.state !== 'rally' || w.lastHit === 0) return '';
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
  const rows = [
    ['Pha dài nhất', `${stats.longest} cú`],
    ['Cú nhanh nhất của bạn', `${Math.round(stats.fastest * 3.6)} km/h`],
    ['Điểm bạn đánh thắng', String(stats.winners)],
    ['Hay mất điểm nhất vì', why ? `${WHY[why as Reason].toLowerCase()} (${times} lần)` : 'chưa mất điểm nào'],
  ];
  $('stats').replaceChildren(
    ...rows.flatMap(([name, value]) => {
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

/** Các màn đã mở từ trang chủ tới đây; rỗng là đang ở trang chủ. Quay lại là vẽ lại màn trước. */
const trail: (() => void)[] = [];
let inRoom = false; // đang ở màn phòng chơi online
let shown = '';
/** Độ trễ mạng của khách, tính bằng giây. 0: không có gì để báo. */
export const showPing = (lag: number) => setText('ping', lag ? `Trễ mạng ${Math.round(lag * 100)}0 ms` : '');

/** Vẽ chữ theo trạng thái trận. Chỉ đụng vào trang khi có gì đổi. note: dòng báo thay cho gợi ý, ví dụ mất mạng. */
export function drawUi(g: Game, paused: boolean, out: boolean, note = '') {
  const menu = g.state === 'menu';
  const over = g.state === 'win' || g.state === 'lose';
  const playing = !menu && !over && !paused;
  setText('hint', playing ? note || hint(g, out) : '');
  $('hint').dataset.side = g.state === 'point' ? String(g.loser) : '';
  const key = [menu || over ? g.state : paused, trail.length, inRoom, g.score, g.world.server, g.cast, g.awake, g.state === 'awaken'].join();
  if (key === shown) return;
  if (g.state === 'point' || over) rallies++;
  shown = key;
  const { classList } = document.body;
  classList.toggle('playing', playing);
  classList.toggle('dark', !menu && g.awake >= 0);
  $('phase').hidden = g.state !== 'awaken' || paused;
  $('hud').hidden = menu;
  setText('mine', String(g.score[0]));
  setText('theirs', String(g.score[1]));
  setText('us', teamName(g, 0));
  setText('foe', teamName(g, 1) + (g.cast.length > 2 || online ? '' : ` (${LEVELS[g.cast[1]].name})`));
  $('hud').dataset.server = String(g.world.server % 2);
  $('logo').hidden = $('home').hidden = !menu || trail.length > 0;
  $('pick').hidden = !menu || !trail.length || inRoom;
  $('room').hidden = !menu || !inRoom;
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
  /** Đấu với máy: đối thủ, đồng đội, đối thủ thứ hai, rồi nhân vật của mình. */
  start(foe: number, mate: number | undefined, foe2: number | undefined, me: number): void;
  again(): void;
  resume(): void;
  menu(): void;
  /** Những nhân vật đứng trên sân ở màn đang mở, theo thứ tự chỗ trong trận. */
  show(cast: number[]): void;
  create(pair: boolean, me: number): void;
  enter(code: string, me: number): void;
  sit(to: number): void;
  go(): void;
  leave(): void;
  mute(): boolean;
  quality(choice: number | null): void;
  tick(press: boolean): void;
};
type Choice = { label: string; small?: string; about?: number[]; cast: number[]; go(): void };

const makeButton = (label: string, small = '') => {
  const b = document.createElement('button');
  const note = document.createElement('small');
  note.textContent = small;
  b.append(label, note);
  return b;
};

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
  const people = room.seats.filter((s) => s.owner).length;
  $('seats').replaceChildren(
    ...room.seats.map((seat, i) => {
      const waiting = !seat.owner && room.seats.length === 2; // 1v1 thì chỗ trống chờ người, không có máy
      const b = makeButton(waiting ? 'Chỗ trống' : LEVELS[seat.who].short, waiting ? 'đang chờ bạn bè' : i === room.me ? 'bạn' : seat.owner === HOST ? 'chủ phòng' : seat.owner ? 'người chơi' : 'máy, bấm để đổi chỗ');
      b.dataset.seat = String(i);
      b.disabled = !!seat.owner || room.seats.length < 4;
      return b;
    }),
  );
  // Đội của mỗi cột: chỗ 0 và 2 một đội, 1 và 3 một đội.
  $('go').hidden = !hosting;
  ($('go') as HTMLButtonElement).disabled = people < 2;
  if (!status) setText('status', people < 2 ? 'Gửi ID này cho bạn bè để họ vào phòng.' : hosting ? (people < room.seats.length ? 'Bấm Bắt đầu, hoặc chờ thêm bạn bè. Chỗ trống do máy đánh.' : 'Đủ người rồi, bấm Bắt đầu.') : 'Chờ chủ phòng bấm Bắt đầu.');
  if (hosting && people > 1) $('go').focus();
}

export function bindButtons(on: Actions) {
  const about = $('about');
  const open = (step: () => void) => {
    trail.push(step);
    step();
  };
  /** Một màn chọn: đầu đề và danh sách nút. Rê tới nút nào thì xem trước nhân vật của nút đó. */
  const ask = (title: string, choices: Choice[]) => {
    inRoom = false;
    setText('ask', title);
    about.hidden = !choices[0].about;
    const buttons = choices.map(({ label, small, about: who, cast, go }) => {
      const b = makeButton(label, small);
      b.onclick = go;
      b.onfocus = () => {
        on.show(cast);
        if (!who) return;
        about.querySelector('p')!.textContent = who.map((c) => `${LEVELS[c].who}${LEVELS[c].nick ? `, biệt danh ${LEVELS[c].nick}` : ''}: ${LEVELS[c].style}.`).join(' ');
        const mean = (of: (l: Level) => number) => who.reduce((sum, c) => sum + of(LEVELS[c]), 0) / who.length;
        const bars = [(0.4 - mean((l) => l.reaction)) / 0.22, mean((l) => l.power) / 0.65, (4 - mean((l) => l.error)) / 2.5];
        about.querySelectorAll('i').forEach((bar, k) => (bar.style.transform = `scaleX(${clamp(bars[k], 0, 1)})`));
      };
      return b;
    });
    $('choices').replaceChildren(...buttons);
    // Màn vừa hiện ở khung hình tới thì mới nhận được chọn sẵn.
    requestAnimationFrame(() => requestAnimationFrame(() => (buttons.find((b) => b.matches(':hover')) ?? buttons[0]).focus()));
    on.show(choices[0].cast);
  };
  const one = (c: number, cast: number[], go: () => void): Choice => ({ label: LEVELS[c].who, small: LEVELS[c].name, about: [c], cast, go });

  const pickFoe = (me: number) => () => ask('Chọn đối thủ', ROSTER.filter((c) => c !== me).map((c) => one(c, [me, c], () => on.start(c, undefined, undefined, me))));
  const pickFoes = (me: number, mate: number) => () => {
    const [a, b, c] = ROSTER.filter((x) => x !== me && x !== mate);
    ask('Chọn hai đối thủ', [[a, b], [a, c], [b, c]].map((two) => ({
      label: two.map((x) => LEVELS[x].short).join(' & '), about: two, cast: [me, two[0], mate, two[1]], go: () => on.start(two[0], mate, two[1], me),
    })));
  };
  const pickMate = (me: number) => () => ask('Chọn đồng đội', ROSTER.filter((c) => c !== me).map((c) => one(c, [me, c], () => open(pickFoes(me, c)))));
  const pickMe = (go: (me: number) => void) => () => ask('Chọn nhân vật của bạn', ROSTER.map((c) => ({ ...one(c, [c], () => go(c)), small: '' })));
  let mine = ME; // nhân vật mang vào phòng online
  let pairs = false;
  const pickRoom = (pair: boolean, me: number) => () => {
    [mine, pairs, inRoom] = [me, pair, true];
    on.show([me]);
    drawRoom(null, false, '');
    requestAnimationFrame(() => requestAnimationFrame(() => $('create').focus()));
  };
  const pickMode = (pair: boolean) => () => ask(pair ? 'Đấu 2v2' : 'Đấu 1v1', [
    { label: 'Đấu với máy', cast: [ME], go: () => open(pickMe((me) => open(pair ? pickMate(me) : pickFoe(me)))) },
    { label: 'Đấu với người', small: 'ID phòng', cast: [ME], go: () => open(pickMe((me) => open(pickRoom(pair, me)))) },
  ]);
  const exitRoom = () => {
    if (inRoom) {
      on.leave();
      drawRoom(null, false, '');
    }
    inRoom = false;
  };
  const back = () => {
    exitRoom();
    trail.pop();
    if (trail.length) trail.at(-1)!();
    else on.show([ME]);
  };

  drawRoom(null, false, '');
  for (const stat of ['Phản xạ', 'Lực đánh', 'Chắc tay']) {
    const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
    dt.textContent = stat;
    dd.append(document.createElement('i'));
    about.querySelector('dl')!.append(dt, dd);
  }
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
    if (seat) on.sit(Number(seat));
  };
  $('go').onclick = on.go;
  $('again').onclick = on.again;
  $('resume').onclick = on.resume;
  $('change').onclick = () => {
    on.menu();
    if (!inRoom) trail.at(-1)?.();
  };
  $('leave').onclick = $('quit').onclick = () => {
    exitRoom();
    trail.length = 0;
    on.menu();
    on.show([ME]);
  };
  for (const b of document.querySelectorAll<HTMLElement>('[data-open]')) b.onclick = () => ($(b.dataset.open!) as HTMLDialogElement).showModal();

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
    const dialog = document.querySelector('dialog[open]');
    if (e.code === 'Escape' && !dialog && [...document.querySelectorAll('.back')].some((b) => b.checkVisibility())) back();
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (!step || document.activeElement instanceof HTMLInputElement) return;
    const buttons = [...(dialog ?? document).querySelectorAll('button')].filter((b) => b.checkVisibility() && !b.disabled);
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons.at(now < 0 ? 0 : (now + step) % buttons.length)?.focus();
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
    const folder = gui.addFolder(`${level.who}: ${level.name}`);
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
  const copy = {
    async run() {
      const text = JSON.stringify({ C, LEVELS }, null, 2);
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
