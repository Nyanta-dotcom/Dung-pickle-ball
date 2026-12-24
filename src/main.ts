import { createAudio } from './audio.ts';
import { MAX_DELTA, SMASH_SPEED, STEP } from './constants.ts';
import { createInput } from './input.ts';
import type { GameEvent } from './physics.ts';
import { matchWinner, newGame, tick } from './rules.ts';
import { createScene } from './scene.ts';
import { createDebugPanel, createSettings, drawUi, pop, showSoftwareWarning } from './ui.ts';

const HIT_STOP = 0.06; // giây khựng hình khi đập mạnh
const SLOW_TIME = 0.4; // giây quay chậm sau khi ghi điểm bằng cú mạnh
const SLOW_TIME_MATCH = 0.9; // quay chậm lâu hơn ở điểm kết thúc trận
const SLOW_RATE = 0.3;

const scene = await createScene();
const audio = createAudio();
const { input, options } = createInput(scene.canvas, document.querySelector<HTMLElement>('#net')!);
const game = newGame(Date.now() | 0);
const settings = createSettings({ audio, options, setReticle: scene.setReticle, chooseLevel: scene.chooseLevel });
if (scene.software) showSoftwareWarning();
if (new URLSearchParams(location.search).has('debug')) createDebugPanel();

const events: GameEvent[] = [];
let last = performance.now();
let owed = 0;
let freeze = 0;
let slow = 0;
let lastPower = 0;
let rallyHits = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const real = Math.max(0, (now - last) / 1000);
  const delta = Math.min(MAX_DELTA, real);
  last = now;
  if (document.hidden) return;
  settings.draw(scene.level);
  if (settings.open) {
    input.press = input.toggle = false;
    audio.follow(0, 0, 0);
    return; // đang mở cài đặt thì game đứng yên
  }

  // Khựng hình và quay chậm chỉ đổi nhịp gọi tick, không đổi kết quả mô phỏng.
  let dt = delta * (slow > 0 ? SLOW_RATE : 1);
  slow -= delta;
  if (freeze > 0) dt = 0;
  freeze -= delta;
  owed += dt;
  events.length = 0;
  while (owed >= STEP) {
    const before = game.state;
    const now = tick(game, input);
    input.press = input.toggle = false;
    owed -= STEP;
    events.push(...now);
    for (const e of now) {
      if (e.type !== 'hit') continue;
      lastPower = e.speed;
      if (e.speed >= SMASH_SPEED || e.perfect) freeze = HIT_STOP;
      rallyHits++;
      if (e.side === 1) continue;
      if (e.kind === 'smash') pop('Đập!');
      else if (e.perfect) pop('Hoàn hảo!');
    }
    if (before === 'rally' && game.state === 'point') {
      const over = matchWinner(game.score) !== null;
      audio.onPoint(game.loser === 1, over, rallyHits >= 8 || lastPower >= SMASH_SPEED);
      rallyHits = 0;
      if (over) slow = SLOW_TIME_MATCH;
      else if (lastPower >= SMASH_SPEED) slow = SLOW_TIME;
    }
    if (freeze > 0) {
      owed = 0;
      break;
    }
  }
  const { pos, vel } = game.world.ball;
  for (const e of events) audio.onEvent(e, pos.x);
  audio.follow(game.state === 'rally' && dt > 0 ? Math.hypot(vel.x, vel.y, vel.z) : 0, pos.x - game.world.bodies[0].x, pos.z - game.world.bodies[0].z);
  scene.draw(game, input, events, dt, real);
  drawUi(game);
}
requestAnimationFrame(frame);

// Quay lại tab thì chạy tiếp từ chỗ cũ, không bù thời gian đã trôi.
document.addEventListener('visibilitychange', () => {
  last = performance.now();
});
