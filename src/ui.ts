import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { C, CHARGE, LEVELS, TAP } from './constants.ts';
import { clamp } from './physics.ts';
import type { Game, Reason } from './rules.ts';

const $ = (id: string) => document.getElementById(id)!;
const WHY: Record<Reason, string> = { net: 'Không qua lưới', out: 'Ra ngoài', double: 'Bóng nảy hai lần', missed: 'Không đỡ được' };

export function showHint(g: Game, paused: boolean) {
  const text = paused ? 'Nhấn chuột để chơi' : g.state === 'point' ? `${g.loser === 0 ? 'Bạn hỏng' : 'Máy hỏng'}: ${WHY[g.reason]}` : '';
  if ($('hint').textContent !== text) $('hint').textContent = text;
}

/** Thanh lực cạnh nhân vật, chỉ hiện khi giữ quá ngưỡng nhấn nhanh. */
export function showPower(held: number, at: { x: number; y: number }) {
  const bar = $('power');
  bar.hidden = held < TAP;
  if (bar.hidden) return;
  bar.style.translate = `${at.x + 46}px ${at.y}px`;
  (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp((held - TAP) / (CHARGE - TAP), 0, 1)})`;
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
      ['errorTiming', 'Vung sớm/muộn', 0, 5], ['errorReach', 'Với xa', 0, 5], ['errorRun', 'Đang chạy', 0, 5],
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
    folder.add(level, 'dink', 0, 1, 0.01).name('Thích dink');
    folder.add(level, 'power', 0, 1, 0.01).name('Lực đánh mạnh');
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
