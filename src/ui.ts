import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { BUSES, type Bus, type createAudio } from './audio.ts';
import { C, RIVAL, WIN_LEAD, WIN_SCORE } from './constants.ts';
import { LEVELS } from './quality.ts';
import { startMatch, type Game, type Reason, type State } from './rules.ts';
import { TIERS, type Tier } from './synth.ts';

const find = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!;
const [hint, hud, foe, mine, theirs, info, panel, popup, slow, net] = ['hint', 'hud', 'foe', 'mine', 'theirs', 'info', 'panel', 'pop', 'slow', 'net'].map((id) => find(id));

const LOST: Record<Reason, string> = {
  net: 'bóng không qua lưới',
  out: 'bóng ra ngoài',
  double: 'không đỡ được, bóng nảy hai lần',
  short: 'giao bóng rơi vào kitchen',
  kitchen: 'vô-lê khi chân chạm kitchen',
  early: 'phải để bóng nảy trước khi đánh',
};

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

function element(tag: string, text: string, className = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

function button(text: string, onclick: () => void, className = 'main') {
  const e = element('button', text, className) as HTMLButtonElement;
  e.onclick = onclick;
  return e;
}

/** Nội dung bảng giữa màn hình theo trạng thái; không có bảng thì trả về null. */
const PANELS: Partial<Record<State, (g: Game) => HTMLElement[]>> = {
  menu: (g) => [
    element('h1', 'Pickleball 3D'),
    element('p', 'Người tự chạy tới bóng, bạn lo cây vợt: đưa vợt sang bên bóng tới, rồi đẩy lên lúc bóng hóa cam. Đẩy nhẹ là dink, đẩy mạnh là đánh sâu.'),
    element('p', 'Nhấn chuột hoặc phím cách để lên lưới và lùi về. Ở lưới được vô-lê, nhưng chân không được chạm ô kitchen. Cú giao và cú trả giao phải để nảy.', 'soft'),
    button('Bắt đầu', () => startMatch(g)),
  ],
  win: (g) => [element('h1', 'Bạn thắng!'), element('p', `${g.score[0]}–${g.score[1]} trước ${RIVAL.name}.`), button('Đánh lại', () => startMatch(g))],
  lose: (g) => [element('h2', `Thua ${g.score[0]}–${g.score[1]}`), element('p', 'Thử dink để kéo máy lên lưới, rồi đập khi bóng nảy cao.'), button('Đánh lại', () => startMatch(g))],
};

function hintText(g: Game) {
  if (g.state === 'point') return `${g.loser === 0 ? 'Bạn mất điểm' : 'Ghi điểm! Máy lỗi'}: ${LOST[g.reason]}`;
  if (g.state === 'rally') return g.world.hits === 1 && g.server === 1 ? 'Để bóng nảy rồi mới trả' : '';
  if (g.state !== 'serve') return '';
  const [a, b] = g.score;
  const last = Math.max(a, b) >= WIN_SCORE - 1 && Math.abs(a - b) >= WIN_LEAD - 1 ? 'Điểm quyết định! ' : '';
  return last + (g.server === 0 ? 'Đưa vợt để chọn chỗ giao, nhấn để giao bóng' : 'Máy giao bóng, chuẩn bị đỡ');
}

let shown = '';
let software = false;

export function drawUi(g: Game) {
  const text = hintText(g);
  if (hint.textContent !== text) hint.textContent = text;

  net.hidden = g.state !== 'rally';
  const label = g.movers[0].net ? 'Lùi về' : 'Lên lưới';
  if (net.textContent !== label) net.textContent = label;

  const key = `${g.state}|${g.server}|${g.score}`;
  if (key === shown) return;
  shown = key;
  const content = PANELS[g.state]?.(g);
  panel.hidden = !content;
  slow.hidden = !software || !content; // không che sân lúc đang đánh
  if (content) {
    panel.replaceChildren(...content);
    panel.querySelector('button')?.focus({ preventScroll: true });
  }
  hud.hidden = g.state === 'menu';
  hud.style.setProperty('--accent', css(RIVAL.accent));
  foe.textContent = RIVAL.name;
  mine.textContent = String(g.score[0]);
  theirs.textContent = String(g.score[1]);
  info.textContent = `${g.server === 0 ? 'Bạn' : 'Máy'} giao bóng · chạm ${WIN_SCORE}, hơn ${WIN_LEAD}`;
}

/** Chữ bật lên giữa sân: Hoàn hảo, Đập. */
export function pop(text: string, kind = '') {
  popup.textContent = text;
  popup.className = kind;
  void popup.offsetWidth; // chạy lại hoạt cảnh CSS
  popup.classList.add('go');
}

type SettingsParts = {
  audio: ReturnType<typeof createAudio>;
  options: { sensitivity: number };
  setReticle: (on: boolean) => void;
  chooseLevel: (level: number) => void;
};

/** Bảng cài đặt. Trong lúc mở thì game dừng. */
export function createSettings({ audio, options, setReticle, chooseLevel }: SettingsParts) {
  const dialog = find<HTMLDialogElement>('settings');
  const row = (label: string, ...controls: HTMLElement[]) => {
    const r = element('label', '', 'row');
    r.append(element('span', label), ...controls);
    return r;
  };
  const slider = (value: number, min: number, max: number, onChange: (v: number) => void) => {
    const input = document.createElement('input');
    const read = element('output', '');
    Object.assign(input, { type: 'range', min, max, step: 0.05, value });
    const show = () => (read.textContent = `${Math.round(+input.value * 100)}%`);
    input.oninput = () => {
      onChange(+input.value);
      show();
    };
    show();
    return [input, read];
  };
  const group = (...buttons: HTMLElement[]) => {
    const g = element('div', '', 'group');
    g.append(...buttons);
    return g;
  };
  const listen = group(...TIERS.map((name, i) => button(name, () => audio.preview(i as Tier), 'small')));
  const mute = button('Tắt hết tiếng', () => (mute.textContent = audio.toggleMute() ? 'Bật lại tiếng' : 'Tắt hết tiếng'), 'small');
  const check = document.createElement('input');
  Object.assign(check, { type: 'checkbox', checked: true });
  check.onchange = () => setReticle(check.checked);
  const levels = LEVELS.map(({ name }, i) => button(name, () => chooseLevel(i), 'small'));

  const close = button('Chơi tiếp', () => dialog.close());
  const listenRow = element('div', '', 'row');
  listenRow.append(element('span', 'Nghe thử theo lực đánh'), listen);
  const levelRow = element('div', '', 'row');
  levelRow.append(element('span', 'Đồ họa'), group(...levels));
  dialog.append(
    element('h2', 'Cài đặt'),
    element('h3', 'Âm thanh'),
    listenRow,
    ...(Object.keys(BUSES) as Bus[]).map((bus) => row(BUSES[bus], ...slider(audio.volumes[bus], 0, 1.5, (v) => audio.setVolume(bus, v)))),
    mute,
    element('h3', 'Điều khiển'),
    row('Độ nhạy vợt', ...slider(1, 0.5, 2, (v) => (options.sensitivity = v))),
    row('Hiện tâm ngắm', check),
    element('h3', 'Hình ảnh'),
    levelRow,
    close,
  );
  find('gear').onclick = () => dialog.showModal();
  let current = -1;
  return {
    get open() {
      return dialog.open;
    },
    /** Đánh dấu nấc đồ họa đang dùng, vì game có thể tự hạ nấc. */
    draw(level: number) {
      if (level === current) return;
      current = level;
      levels.forEach((b, i) => b.setAttribute('aria-pressed', String(i === level)));
    },
  };
}

export function showSoftwareWarning() {
  software = true;
}

/** Bảng chỉnh số, chỉ hiện khi URL có ?debug. */
export function createDebugPanel() {
  const gui = new GUI({ title: 'Chỉnh cảm giác đánh' });

  const world = gui.addFolder('Bóng');
  world.add(C, 'gravity', 4, 15, 0.1).name('Trọng lực');
  world.add(C, 'bounce', 0.4, 0.9, 0.01).name('Độ nảy');
  world.add(C, 'grip', 0.4, 1, 0.01).name('Giữ tốc độ khi nảy');
  world.add(C, 'drag', 0, 0.12, 0.002).name('Lực cản');

  const hit = gui.addFolder('Cú đánh');
  hit.add(C, 'softSwing', 0.3, 3, 0.1).name('Ngưỡng dink');
  hit.add(C, 'hardSwing', 1.5, 6, 0.1).name('Ngưỡng đánh sâu');
  hit.add(C, 'overSwing', 4, 9, 0.1).name('Ngưỡng quá tay');
  hit.add(C, 'driveBase', 6, 16, 0.5).name('Lực đánh sâu');
  hit.add(C, 'smashSpeed', 10, 26, 0.5).name('Lực đập');
  hit.add(C, 'sideGain', 0, 0.8, 0.02).name('Đánh chéo');
  hit.add(C, 'magnet', 0, 1, 0.05).name('Vợt tự hút về bóng');
  hit.add(C, 'paddleR', 0.1, 0.35, 0.01).name('Vùng chạm vợt');
  hit.add(C, 'run', 2, 8, 0.1).name('Tốc độ chạy');

  const ai = gui.addFolder('Máy');
  ai.add(C.ai, 'reaction', 0, 0.8, 0.01).name('Phản xạ trễ (giây)');
  ai.add(C.ai, 'speed', 1, 7, 0.1).name('Tốc độ chạy');
  ai.add(C.ai, 'aimError', 0, 1.5, 0.05).name('Ngắm lệch');
  ai.add(C.ai, 'power', 7, 20, 0.5).name('Lực đánh');
  ai.add(C.ai, 'wide', 0, 1.4, 0.05).name('Ép góc');
  ai.add(C.ai, 'patience', 0, 1, 0.05).name('Kiên nhẫn dink');
  ai.add(C.ai, 'approach', 0, 1, 0.05).name('Hay lên lưới');

  const copy = gui
    .add(
      {
        async copy() {
          const text = JSON.stringify(C, null, 2);
          try {
            await navigator.clipboard.writeText(text);
            copy.name('Đã sao chép');
          } catch {
            console.log(text);
            copy.name('Không sao chép được, xem trong Console');
          }
          setTimeout(() => copy.name('Sao chép các số hiện tại'), 2000);
        },
      },
      'copy',
    )
    .name('Sao chép các số hiện tại');
}
