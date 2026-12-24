import { MAX_DELTA, STEP } from './constants.ts';
import { createInput } from './input.ts';
import { newGame, tick } from './rules.ts';
import { createScene } from './scene.ts';
import { debugPanel, showHint, showPower } from './ui.ts';

const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const view = await createScene(canvas);
const input = createInput(canvas);
const game = newGame(Date.now() | 0);
if (new URLSearchParams(location.search).has('debug')) debugPanel();

let paused = true;
let last = performance.now();
let left = 0; // thời gian chưa mô phỏng

canvas.addEventListener('mousedown', () => {
  if (!paused) return;
  paused = false;
  input.reset(); // lần nhấn này chỉ để bắt đầu
});
const pause = () => {
  paused = true;
  input.reset();
};
addEventListener('blur', () => input.reset());
document.addEventListener('visibilitychange', () => document.hidden && pause());

function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  const dt = Math.min(MAX_DELTA, Math.max(0, real));
  last = now;
  const { x, z } = view.pick(input.mouse);
  input.aimAt(x, z);
  if (!paused) {
    left += dt;
    for (; left >= STEP; left -= STEP) {
      input.advance(now - left * 1000);
      view.note(game, tick(game, input.intent));
    }
  }
  view.draw(game, input.intent, paused ? 0 : dt, real);
  showHint(game, paused);
  const me = game.world.players[0];
  showPower(me.held, view.shoulder(me));
}
requestAnimationFrame(frame);
