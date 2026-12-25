import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { C, CHARGE, LEVELS, TAP } from './constants.ts';
import { clamp, type Flaw } from './physics.ts';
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

/** Dòng chữ giữa màn hình. out: bóng đang tới sẽ ra ngoài. */
function hint(g: Game, out: boolean) {
  const w = g.world;
  const me = w.players[0];
  const coach = rallies < COACHED;
  if (g.state === 'point') return `${g.loser === 0 ? 'Bạn' : LEVELS[g.level].who} mất điểm: ${WHY[g.reason]}`;
  if (g.state === 'serve') {
    if (g.toss) return '';
    const last = matchPoint(g);
    const lead = last === null ? '' : last === 0 ? 'Điểm quyết định của bạn. ' : `Cẩn thận, điểm quyết định của ${LEVELS[g.level].who}. `;
    if (w.server === 1) return `${lead}${LEVELS[g.level].who} giao bóng`;
    return lead + (coach ? 'Nhấn chuột để giao an toàn, giữ rồi thả để giao mạnh' : 'Nhấn hoặc giữ chuột để giao bóng');
  }
  if (g.state !== 'rally' || w.lastHit === 0) return '';
  if (mustWait(w, 0)) return 'Chờ nảy';
  if (w.bounces === 0 && inKitchen(me)) return 'Chân đang trong kitchen: chờ bóng nảy rồi mới đánh';
  if (!coach) return '';
  if (out) return 'Vòng đỏ: bóng sẽ ra ngoài, cứ để bóng đi';
  return canHit(w, 0) ? 'Nhấn: dink. Giữ rồi thả: đánh mạnh' : w.bounces === 0 ? 'Chạy tới vòng vàng' : '';
}

/** Bảng thống kê cuối trận. */
function drawStats({ stats }: Game) {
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

let choosing = false; // đang ở màn chọn đối thủ, không phải trang chủ
let shown = '';
/** Vẽ chữ theo trạng thái trận. Chỉ đụng vào trang khi có gì đổi. */
export function drawUi(g: Game, paused: boolean, out: boolean) {
  const over = g.state === 'win' || g.state === 'lose';
  const playing = g.state !== 'menu' && !over && !paused;
  setText('hint', playing ? hint(g, out) : '');
  $('hint').dataset.side = g.state === 'point' ? String(g.loser) : '';
  const key = [g.state === 'menu' || over ? g.state : paused, choosing, g.score, g.world.server].join();
  if (key === shown) return;
  if (g.state === 'point' || over) rallies++;
  shown = key;
  document.body.classList.toggle('playing', playing);
  $('hud').hidden = g.state === 'menu';
  setText('mine', String(g.score[0]));
  setText('theirs', String(g.score[1]));
  setText('foe', `${LEVELS[g.level].who} (${LEVELS[g.level].name})`);
  $('hud').dataset.server = String(g.world.server);
  $('logo').hidden = $('home').hidden = g.state !== 'menu' || choosing;
  $('foes').hidden = g.state !== 'menu' || !choosing;
  $('end').hidden = !over;
  $('pause').hidden = !paused || g.state === 'menu' || over;
  setText('result', g.state === 'win' ? 'Bạn thắng' : 'Bạn thua');
  setText('final', `${g.score[0]} – ${g.score[1]} trước ${LEVELS[g.level].who}, mức ${LEVELS[g.level].name}`);
  if (over) drawStats(g);
  // Mở màn nào thì chọn sẵn nút đầu của màn đó, để bấm Enter là đi tiếp.
  const front = [...document.querySelectorAll<HTMLElement>('#home, #levels, #pause, #end')].find((e) => e.checkVisibility() || (e.id === 'levels' && !$('foes').hidden));
  front?.querySelectorAll('button')[front.id === 'levels' ? g.level : 0].focus();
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
  start(level: number): void;
  resume(): void;
  menu(): void;
  /** Xem trước một đối thủ; null là về trang chủ. */
  look(level: number | null): void;
  mute(): boolean;
  quality(choice: number | null): void;
  tick(press: boolean): void;
};

export function bindButtons(on: Actions) {
  const choose = (open: boolean) => {
    choosing = open;
    if (!open) on.look(null);
  };
  const about = $('about');
  LEVELS.forEach((level, i) => {
    const b = document.createElement('button');
    const name = document.createElement('small');
    name.textContent = level.name;
    b.append(level.who, name);
    b.onclick = () => on.start(i);
    b.onfocus = () => {
      on.look(i);
      about.querySelector('p')!.textContent = `${level.who}: ${level.style}.`;
      const bars = [(0.4 - level.reaction) / 0.22, level.power / 0.65, (4 - level.error) / 2.5];
      about.querySelectorAll('i').forEach((bar, k) => (bar.style.transform = `scaleX(${clamp(bars[k], 0, 1)})`));
    };
    $('levels').append(b);
  });
  for (const stat of ['Phản xạ', 'Lực đánh', 'Chắc tay']) {
    const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
    dt.textContent = stat;
    dd.append(document.createElement('i'));
    about.querySelector('dl')!.append(dt, dd);
  }
  $('play').onclick = () => choose(true);
  $('back').onclick = () => choose(false);
  $('again').onclick = () => on.start(-1);
  $('resume').onclick = on.resume;
  for (const id of ['leave', 'change'])
    $(id).onclick = () => {
      on.menu();
      choose(id === 'change');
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
    if (e.code === 'Escape' && choosing && !dialog) choose(false);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (!step) return;
    const buttons = [...(dialog ?? document).querySelectorAll('button')].filter((b) => b.checkVisibility());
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
