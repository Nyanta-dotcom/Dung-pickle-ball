import { COURT } from './constants.ts';
import { clamp, type Point } from './physics.ts';
import { makeIntent } from './player.ts';

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(area: HTMLElement) {
  const intent = makeIntent(0);
  const keys = new Set<string>();
  const queue: { time: number; button: 'hold' | 'lob'; down: boolean }[] = [];
  /** Vị trí chuột, -1 tới 1. */
  const mouse = { x: 0, y: 0.1 };

  const steer = () => {
    const move: Point = { x: 0, z: 0 };
    for (const code of keys) {
      move.x += MOVE[code][0];
      move.z += MOVE[code][1];
    }
    intent.move = { x: clamp(move.x, -1, 1), z: clamp(move.z, -1, 1) };
  };
  addEventListener('keydown', (e) => {
    if (!(e.code in MOVE)) return;
    e.preventDefault();
    keys.add(e.code);
    steer();
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    steer();
  });
  addEventListener('mousemove', (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = 1 - (e.clientY / innerHeight) * 2;
  });
  const press = (e: MouseEvent, down: boolean) => {
    if (e.button === 0 || e.button === 2) queue.push({ time: e.timeStamp, button: e.button ? 'lob' : 'hold', down });
  };
  area.addEventListener('mousedown', (e) => press(e, true));
  addEventListener('mouseup', (e) => press(e, false));
  area.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    intent,
    mouse,
    aimAt(x: number, z: number) {
      intent.aim = { x: clamp(x, -COURT.halfW, COURT.halfW), z: clamp(z, -COURT.halfL, -0.4) };
    },
    /** Áp dụng nút chuột theo đúng lúc bấm, mỗi bước một lần, nên máy chậm vẫn phân biệt được nhấn nhanh và giữ. */
    advance(time: number) {
      if (queue.length && queue[0].time <= time) {
        const { button, down } = queue.shift()!;
        intent[button] = down;
      }
    },
    reset() {
      keys.clear();
      queue.length = 0;
      steer();
      intent.hold = intent.lob = false;
    },
  };
}
