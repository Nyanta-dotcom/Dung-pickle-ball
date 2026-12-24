import { REACH, REST } from './constants.ts';
import { clamp } from './physics.ts';
import type { Input } from './rules.ts';

/** Chuột, cảm ứng, phím -> chỗ đưa vợt so với thân. `press` và `toggle` giữ true đến khi vòng lặp dùng xong. */
export function createInput(canvas: HTMLElement, netButton: HTMLElement) {
  const input: Input = { x: REST.x, z: -REST.z, press: false, toggle: false };
  const options = { sensitivity: 1 };
  function aim(e: PointerEvent) {
    const nx = (e.clientX / innerWidth) * 2 - 1;
    const ny = (e.clientY / innerHeight) * 2 - 1;
    // Màn dọc hẹp nên mỗi phần màn hình ứng với quãng ngắn hơn.
    input.x = clamp(nx * (innerWidth > innerHeight ? 1.7 : 1.2) * options.sensitivity, -REACH.x, REACH.x);
    input.z = -clamp(REST.z - (ny - 0.45) * 1.3 * options.sensitivity, REACH.near, REACH.far);
  }
  canvas.addEventListener('pointermove', aim);
  canvas.addEventListener('pointerdown', (e) => {
    aim(e);
    input.press = true;
    // Chuột: nhấn lúc đang đánh là lên lưới hoặc lùi về. Cảm ứng thì có nút riêng, vì ngón tay luôn chạm màn hình.
    if (e.pointerType === 'mouse') input.toggle = true;
  });
  netButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.toggle = true;
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && !(e.target instanceof HTMLButtonElement)) input.press = input.toggle = true;
  });
  return { input, options };
}
