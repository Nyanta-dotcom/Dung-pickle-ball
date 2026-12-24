import { createAudio } from './audio.ts';
import { MAX_DELTA, STEP } from './constants.ts';
import { createInput } from './input.ts';
import { newGame, startMatch, tick, toMenu } from './rules.ts';
import { createScene } from './scene.ts';
import { bindButtons, debugPanel, drawUi, showFlaw, showPower } from './ui.ts';

const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const view = await createScene(canvas).catch((e) => {
  document.querySelector('#loading')!.textContent = 'Trình duyệt này không mở được đồ họa 3D. Hãy cập nhật Chrome hoặc Edge, bật “tăng tốc đồ họa” trong Cài đặt, mục Hệ thống, rồi mở lại trang.';
  throw e;
});
const audio = createAudio();
const input = createInput(canvas);
const game = newGame(Date.now() | 0);
document.querySelector('#loading')!.remove();
document.body.classList.remove('loading');
document.querySelector<HTMLElement>('#slow')!.hidden = !view.software;
if (new URLSearchParams(location.search).has('debug')) debugPanel();

let paused = false;
let last = performance.now();
let left = 0; // thời gian chưa mô phỏng
const steps = [0, 0]; // số bước chân đã phát tiếng

const setPaused = (on: boolean) => {
  paused = on;
  input.reset();
};
bindButtons({
  start(level) {
    startMatch(game, level < 0 ? game.level : level);
    setPaused(false);
  },
  resume: () => setPaused(false),
  menu: () => toMenu(game),
  look(level) {
    if (level !== null) game.level = level;
    view.versus(level !== null);
  },
  mute: audio.toggleMute,
  quality: view.setQuality,
  tick: audio.onMenu,
});
const playing = () => ['serve', 'rally', 'point'].includes(game.state);
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && playing() && !document.querySelector('dialog[open]')) setPaused(!paused);
});
addEventListener('blur', () => input.reset());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing()) setPaused(true);
});

function frame(now: number) {
  requestAnimationFrame(frame);
  const real = Math.max(0, (now - last) / 1000);
  const dt = paused ? 0 : Math.min(MAX_DELTA, real);
  last = now;
  const me = game.world.players[0];
  const { state } = game;
  for (left += dt; left >= STEP; left -= STEP) {
    input.advance(now - left * 1000);
    const events = tick(game, input.intent);
    view.note(game, events);
    for (const e of events) {
      audio.onEvent(e, game.world.ball.pos.x);
      if (e.type === 'hit' && e.side === 0 && e.flaw) showFlaw(e.flaw, view.shoulder(me));
    }
  }
  if (game.state !== state) {
    if (game.state === 'point') audio.onPoint(game.loser === 1);
    if (game.state === 'win' || game.state === 'lose') audio.onEnd(game.state === 'win');
  }
  view.draw(game, input.intent, dt, real);
  for (const side of [0, 1] as const) {
    if (view.steps(side) !== steps[side]) audio.onStep(side, game.world.players[side].pos.x);
    steps[side] = view.steps(side);
  }
  drawUi(game, paused, view.out);
  showPower(playing() ? me.held : 0, view.shoulder(me));
}
requestAnimationFrame(frame);
