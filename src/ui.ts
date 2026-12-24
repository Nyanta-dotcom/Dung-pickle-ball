import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { C, CHARGE, LEVELS, TAP } from './constants.ts';
import { clamp, type Flaw } from './physics.ts';
import { mustWait } from './player.ts';
import type { Game, Reason } from './rules.ts';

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
const FLAW: Record<Flaw, string> = { early: 'Vung sớm', late: 'Vung muộn', far: 'Với xa', run: 'Đang chạy' };

const setText = (id: string, text: string) => {
  if ($(id).textContent !== text) $(id).textContent = text;
};

function hint(g: Game) {
  const w = g.world;
  if (g.state === 'point') return `${g.loser === 0 ? 'Bạn' : 'Máy'} mất điểm: ${WHY[g.reason]}`;
  if (g.state === 'serve' && !g.toss) return w.server === 0 ? 'Nhấn chuột để giao bóng' : 'Máy giao bóng';
  return g.state === 'rally' && mustWait(w, 0) ? 'Chờ nảy' : '';
}

let shown = '';
/** Vẽ chữ theo trạng thái trận. Chỉ đụng vào trang khi có gì đổi. */
export function drawUi(g: Game, paused: boolean) {
  const over = g.state === 'win' || g.state === 'lose';
  const playing = g.state !== 'menu' && !over && !paused;
  setText('hint', playing ? hint(g) : '');
  $('hint').dataset.side = g.state === 'point' ? String(g.loser) : '';
  const key = [g.state === 'menu' || over ? g.state : paused, g.score, g.world.server].join();
  if (key === shown) return;
  shown = key;
  document.body.classList.toggle('playing', playing);
  $('hud').hidden = g.state === 'menu';
  setText('mine', String(g.score[0]));
  setText('theirs', String(g.score[1]));
  setText('foe', `Máy ${LEVELS[g.level].name}`);
  $('hud').dataset.server = String(g.world.server);
  $('menu').hidden = g.state !== 'menu';
  $('end').hidden = !over;
  $('pause').hidden = !paused || g.state === 'menu' || over;
  setText('result', g.state === 'win' ? 'Bạn thắng' : 'Bạn thua');
  setText('final', `${g.score[0]} – ${g.score[1]} trước máy mức ${LEVELS[g.level].name}`);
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

export function bindButtons(on: { start(level: number): void; resume(): void; menu(): void; mute(): boolean }) {
  LEVELS.forEach((level, i) => {
    const b = document.createElement('button');
    b.textContent = level.name;
    b.onclick = () => on.start(i);
    $('levels').append(b);
  });
  $('again').onclick = () => on.start(-1);
  $('resume').onclick = on.resume;
  for (const id of ['leave', 'change']) $(id).onclick = on.menu;
  $('mute').onclick = () => {
    const muted = on.mute();
    $('mute').textContent = muted ? 'Bật tiếng' : 'Tắt tiếng';
    $('mute').blur(); // để phím cách không bấm lại nút
  };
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
      ['errorTiming', 'Vung sớm/muộn', 0, 5], ['errorReach', 'Với xa', 0, 5], ['errorRun', 'Đang chạy', 0, 5], ['popup', 'Bị ép thì bóng bổng', 0, 5],
    ]],
    ['Di chuyển', [['reach', 'Tầm với', 0.6, 2.5], ['run', 'Tốc độ chạy', 2, 8], ['accel', 'Gia tốc', 5, 60], ['brake', 'Hãm (nhỏ: trượt dài)', 4, 60]]],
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
