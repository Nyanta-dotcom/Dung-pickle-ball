import { COURT } from './constants.ts';
import { clamp, lerp, type Point } from './physics.ts';
import { makeIntent } from './player.ts';

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(area: HTMLElement) {
  const intent = makeIntent(0);
  const keys = new Set<string>();
  const queue: { time: number; button: 'hold' | 'lob' | 'skill'; down: boolean }[] = [];

  const steer = () => {
    const move: Point = { x: 0, z: 0 };
    for (const code of keys) {
      move.x += MOVE[code][0];
      move.z += MOVE[code][1];
    }
    intent.move = { x: clamp(move.x, -1, 1), z: clamp(move.z, -1, 1) };
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyE' && !e.repeat) queue.push({ time: e.timeStamp, button: 'skill', down: true });
    if (!(e.code in MOVE)) return;
    e.preventDefault();
    keys.add(e.code);
    steer();
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'KeyE') queue.push({ time: e.timeStamp, button: 'skill', down: false });
    keys.delete(e.code);
    steer();
  });
  /** Cả màn hình ứng thẳng với nửa sân đối thủ, nên dấu ngắm đứng yên khi camera chạy và gần hay xa đều dễ ngắm như nhau. */
  addEventListener('mousemove', (e) => {
    const across = (e.clientX / innerWidth) * 2 - 1;
    const down = (e.clientY / innerHeight - 0.08) / 0.7;
    intent.aim = { x: clamp(across * 1.35, -1, 1) * COURT.halfW, z: -lerp(COURT.halfL, 0.5, clamp(down, 0, 1)) };
  });
  const press = (e: MouseEvent, down: boolean) => {
    if (e.button === 0 || e.button === 2) queue.push({ time: e.timeStamp, button: e.button ? 'lob' : 'hold', down });
  };
  area.addEventListener('mousedown', (e) => press(e, true));
  addEventListener('mouseup', (e) => press(e, false));
  area.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    intent,
    /** Áp dụng nút bấm theo đúng lúc bấm, mỗi bước một lần, nên máy chậm vẫn phân biệt được nhấn nhanh và giữ. */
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
      intent.hold = intent.lob = intent.skill = false;
    },
  };
}
