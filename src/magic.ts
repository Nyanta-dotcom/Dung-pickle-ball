import * as THREE from 'three';
import { canvasTexture } from './arena.ts';
import { COURT, EFFECTS, FOG, SKILLS, type Mark } from './constants.ts';
import { MARKS } from './marks.ts';
import { clamp, lerp, sign, teamOf, type Point, type Side } from './physics.ts';
import type { Game } from './rules.ts';
import { skillOf } from './skills.ts';

const LAYERS = 5; // lớp sương
const RADIUS = 70; // mét, vòm hang khi đã mở hết
const FLOOR = 26; // mét, ảnh nền hang rộng chừng này
const WAVES = 4; // vòng sóng của tiếng chửi
const NOTES = 90; // tờ tiền rải trên mỗi nửa sân
const SLOTS = 3; // hình bay quanh mỗi người
export const OPEN_AT = 1.15; // giây trong cảnh ra chiêu, lúc hang bắt đầu nở ra
const NIGHT_MIST = new THREE.Color(0.42, 0.36, 0.6);
const NAMES = Object.keys(MARKS) as Mark[];
const at01 = (i: number, k: number) => (i * k) % 1; // rải đều mà không lặp
const ease = (t: number) => t * t * (3 - 2 * t);

/** Cảnh nền trong hang: vách đá tối, cửa hang đầy trăng có con đại bàng đang dang cánh, nhũ đá, đuốc và những cặp mắt rình trong bóng tối. Vẽ rộng 120 độ, chân trời ở 91% chiều cao. */
function caveView(c: CanvasRenderingContext2D) {
  const [w, h] = [c.canvas.width, c.canvas.height];
  const ground = h * 0.91;
  const [mx, my] = [w * 0.5, h * 0.62];
  const rock = c.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of [[0, '#0b0a10'], [0.55, '#231a22'], [0.9, '#2f2226'], [1, '#120d12']] as const) rock.addColorStop(at, color);
  c.fillStyle = rock;
  c.fillRect(0, 0, w, h);
  // Mặt đá gồ ghề: nhiều mảng đa giác sáng tối.
  for (let i = 0; i < 520; i++) {
    const [x, y, r] = [at01(i, 0.7548) * w, at01(i, 0.5698) * h, 14 + at01(i, 0.377) * 52];
    c.fillStyle = i % 3 ? `rgba(8,6,10,${0.12 + at01(i, 0.13) * 0.2})` : `rgba(150,110,96,${0.05 + at01(i, 0.29) * 0.08})`;
    c.beginPath();
    for (let k = 0; k < 6; k++) c.lineTo(x + Math.cos(k * 1.05 + i) * r * (0.6 + at01(i + k, 0.618) * 0.7), y + Math.sin(k * 1.05 + i) * r * (0.4 + at01(i * 3 + k, 0.618) * 0.6));
    c.fill();
  }
  // Cửa hang: khoảng trời đêm có trăng.
  const mouth = new Path2D();
  for (let k = 0; k <= 40; k++) {
    const a = Math.PI + (k / 40) * Math.PI;
    const r = 1 + 0.07 * Math.sin(k * 2.3) + 0.05 * Math.sin(k * 5.1);
    mouth.lineTo(mx + Math.cos(a) * h * 0.52 * r, ground + Math.sin(a) * h * 0.66 * r);
  }
  mouth.closePath();
  c.save();
  c.shadowColor = '#7fb2ff';
  c.shadowBlur = 60;
  c.fillStyle = '#0d1f4a';
  c.fill(mouth);
  c.restore();
  c.save();
  c.clip(mouth);
  const sky = c.createRadialGradient(mx, my, h * 0.1, mx, my, h * 0.62);
  sky.addColorStop(0, '#a9ccff');
  sky.addColorStop(0.4, '#3a62b4');
  sky.addColorStop(1, '#0d1c46');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fdf6d8';
  c.beginPath();
  c.arc(mx, my, h * 0.2, 0, 7);
  c.fill();
  c.fillStyle = '#0b1230';
  c.beginPath();
  c.moveTo(mx - h, h);
  for (let x = -h; x <= h; x += 10) c.lineTo(mx + x, ground - h * (0.05 + 0.035 * Math.sin(x / 70) + 0.02 * Math.sin(x / 23)));
  c.lineTo(mx + h, h);
  c.fill();
  c.restore();
  // Đại bàng đậu trên mỏm đá giữa cửa hang, dang cánh trước mặt trăng.
  c.fillStyle = '#07060c';
  c.save();
  c.translate(mx, ground - h * 0.1);
  c.scale(h * 0.0016, h * 0.0016);
  const wing = 'C-30 -104 -70 -150 -124 -164C-176 -178 -220 -160 -262 -128C-238 -132 -226 -128 -216 -116C-232 -108 -240 -96 -246 -80C-226 -90 -208 -90 -196 -80C-206 -70 -210 -58 -210 -44C-192 -58 -174 -62 -160 -54C-166 -44 -166 -32 -162 -20C-146 -40 -126 -46 -110 -42C-112 -32 -108 -22 -100 -14C-88 -34 -60 -44 -28 -40Z';
  c.fill(new Path2D(`M0 -92${wing}`));
  c.scale(-1, 1);
  c.fill(new Path2D(`M0 -92${wing}`));
  c.scale(-1, 1);
  c.fill(new Path2D('M-34 -84C-34 -118 -22 -136 -14 -146C-12 -164 6 -172 20 -164C32 -162 42 -152 44 -138C36 -142 30 -142 24 -138C32 -120 36 -104 34 -84C34 -50 22 -26 14 -14L30 26L10 18L0 34L-10 18L-30 26L-14 -14C-24 -28 -34 -52 -34 -84Z'));
  c.fillStyle = '#ffcf4a';
  c.beginPath();
  c.arc(20, -150, 4.5, 0, 7);
  c.fill();
  c.restore();
  c.fillStyle = '#07060c';
  c.fill(new Path2D(`M${mx - h * 0.3} ${h}L${mx - h * 0.2} ${ground - h * 0.03}L${mx - h * 0.09} ${ground - h * 0.085}L${mx + h * 0.08} ${ground - h * 0.09}L${mx + h * 0.19} ${ground - h * 0.025}L${mx + h * 0.32} ${h}Z`));
  // Nhũ đá buông xuống từ trần, măng đá mọc lên hai bên.
  for (let i = 0; i < 90; i++) {
    const x = at01(i, 0.618) * w;
    const near = i > 45;
    const long = h * (near ? 0.12 + at01(i, 0.377) ** 2 * 0.42 : 0.1 + at01(i, 0.377) * 0.2);
    const wide = long * (0.1 + at01(i, 0.23) * 0.09);
    c.fillStyle = near ? '#08070c' : '#1b141c';
    c.fill(new Path2D(`M${x - wide} -4Q${x - wide * 0.3} ${long * 0.5} ${x} ${long}Q${x + wide * 0.3} ${long * 0.5} ${x + wide} -4Z`));
    if (Math.abs(x - mx) < h * 0.62) continue;
    const tall = long * 0.55;
    c.fill(new Path2D(`M${x - wide} ${h}Q${x - wide * 0.3} ${ground - tall * 0.4} ${x} ${ground - tall}Q${x + wide * 0.3} ${ground - tall * 0.4} ${x + wide} ${h}Z`));
  }
  // Đuốc cắm trên vách.
  for (const [k, y] of [[-1.5, 0.58], [-0.86, 0.66], [0.86, 0.66], [1.5, 0.58]]) {
    const [x, top] = [mx + k * h * 0.86, h * y];
    const light = c.createRadialGradient(x, top, 0, x, top, h * 0.3);
    light.addColorStop(0, 'rgba(255,190,90,.75)');
    light.addColorStop(0.25, 'rgba(255,120,40,.28)');
    light.addColorStop(1, 'rgba(255,90,20,0)');
    c.fillStyle = light;
    c.fillRect(x - h * 0.3, top - h * 0.3, h * 0.6, h * 0.6);
    c.fillStyle = '#2a160a';
    c.fillRect(x - h * 0.007, top, h * 0.014, h * 0.14);
    c.fillStyle = '#ff8a2a';
    c.fill(new Path2D(`M${x - h * 0.02} ${top}Q${x - h * 0.026} ${top - h * 0.03} ${x} ${top - h * 0.075}Q${x + h * 0.026} ${top - h * 0.03} ${x + h * 0.02} ${top}Z`));
    c.fillStyle = '#fff0a8';
    c.fill(new Path2D(`M${x - h * 0.01} ${top}Q${x - h * 0.012} ${top - h * 0.016} ${x} ${top - h * 0.04}Q${x + h * 0.012} ${top - h * 0.016} ${x + h * 0.01} ${top}Z`));
  }
  // Mắt rình trong bóng tối.
  c.fillStyle = '#ffd23f';
  for (const [k, y] of [[-1.22, 0.78], [-0.72, 0.42], [0.7, 0.36], [1.2, 0.74], [1.66, 0.8], [-1.72, 0.44]]) {
    for (const d of [-1, 1]) {
      c.beginPath();
      c.ellipse(mx + k * h * 0.86 + d * h * 0.017, h * y, h * 0.009, h * 0.0055, d * 0.5, 0, 7);
      c.fill();
    }
  }
  // Hai mép bên mờ dần vào vòm tối.
  c.globalCompositeOperation = 'destination-in';
  const side = c.createLinearGradient(0, 0, w, 0);
  for (const [at, a] of [[0, 0], [0.12, 1], [0.88, 1], [1, 0]]) side.addColorStop(at, `rgba(0,0,0,${a})`);
  c.fillStyle = side;
  c.fillRect(0, 0, w, h);
}

/** Nền hang: đá tối nứt nẻ, vạch sân phát sáng. */
function caveFloor(c: CanvasRenderingContext2D) {
  const size = c.canvas.width;
  const m = size / FLOOR;
  const base = c.createRadialGradient(size / 2, size * 0.42, 0, size / 2, size / 2, size / 2);
  base.addColorStop(0, '#332a2e');
  base.addColorStop(0.55, '#1d161b');
  base.addColorStop(1, '#0c090d');
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const [x, y, r] = [((i * 0.7548) % 1) * size, ((i * 0.5698) % 1) * size, 10 + ((i * 0.377) % 1) * 46];
    c.fillStyle = i % 2 ? 'rgba(0,0,0,.16)' : 'rgba(190,150,130,.045)';
    c.beginPath();
    for (let k = 0; k < 6; k++) c.lineTo(x + Math.cos(k * 1.05 + i) * r * (0.6 + (((i + k) * 0.618) % 1) * 0.7), y + Math.sin(k * 1.05 + i) * r * (0.6 + (((i * 3 + k) * 0.618) % 1) * 0.7));
    c.fill();
  }
  c.translate(size / 2, size / 2);
  c.scale(m, m);
  const { halfW, halfL, kitchen } = COURT;
  c.fillStyle = 'rgba(70,150,210,.13)';
  c.fillRect(-halfW, -halfL, halfW * 2, halfL * 2);
  c.fillStyle = 'rgba(255,150,60,.13)';
  c.fillRect(-halfW, -kitchen, halfW * 2, kitchen * 2);
  const lines = new Path2D(`M${-halfW} ${-halfL}H${halfW}V${halfL}H${-halfW}ZM${-halfW} ${-kitchen}H${halfW}M${-halfW} ${kitchen}H${halfW}M0 ${-halfL}V${-kitchen}M0 ${halfL}V${kitchen}`);
  // Vết nứt rực lửa chạy ra ngoài sân.
  const cracks = new Path2D();
  for (let i = 0; i < 26; i++) {
    let a = (i / 26) * Math.PI * 2;
    let r = 7.8 + ((i * 0.618) % 1);
    cracks.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    for (let k = 0; k < 5; k++) {
      a += (((i * 7 + k) * 0.618) % 1) * 0.16 - 0.08;
      r += 0.35 + (((i + k * 3) * 0.377) % 1) * 0.6;
      cracks.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  for (const [path, color, wide] of [[cracks, '#ff7a2a', 0.045], [lines, '#7fd0ff', 0.06]] as const) {
    c.strokeStyle = color;
    for (const [k, a] of [[7, 0.1], [3.5, 0.2], [1, 1]]) {
      c.globalAlpha = a;
      c.lineWidth = wide * k;
      c.stroke(path);
    }
  }
}

/** Hình ảnh của các skill. Mọi thứ dựng sẵn một lần, chưa dùng tới thì ẩn đi. */
export function createMagic(scene: THREE.Scene) {
  const put = <T extends THREE.Object3D>(o: T, order = 0) => {
    o.renderOrder = order;
    o.frustumCulled = false;
    scene.add(o);
    return o;
  };

  // --- Hang: một vòm đá tối nở ra từ chân người ra chiêu, nuốt cả sân trường ---
  const dusk = canvasTexture(4, 256, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 256);
    for (const [at, color] of [[0, '#060508'], [0.36, '#0e0b11'], [0.5, '#2a1f24'], [0.51, '#0c090d'], [1, '#0c090d']] as const) sky.addColorStop(at, color);
    c.fillStyle = sky;
    c.fillRect(0, 0, 4, 256);
  });
  const dome = new THREE.Group();
  dome.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ map: dusk, side: THREE.BackSide })));
  const view = new THREE.Mesh(
    new THREE.CylinderGeometry(0.93, 0.93, 0.55, 48, 1, true, (Math.PI * 2) / 3, (Math.PI * 2) / 3).translate(0, 0.225, 0),
    new THREE.MeshBasicMaterial({ map: canvasTexture(2560, 720, caveView), side: THREE.BackSide, transparent: true, depthWrite: false }),
  );
  view.renderOrder = -30;
  dome.add(view);
  put(dome);
  const ground = canvasTexture(2048, 2048, caveFloor);
  const plate = put(new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ground, color: new THREE.Color().setScalar(1.5) })), 1);
  plate.position.y = 0.003;
  const centre = { x: 0, z: 0 };
  let opened = 0; // 0-1, hang đã nở tới đâu

  // --- Sương mù: vài lớp mây trôi ngược nhau dọc theo lưới ---
  const puffs = canvasTexture(512, 256, (c) => {
    c.fillStyle = 'rgba(214,224,234,.84)';
    c.fillRect(0, 0, 512, 256);
    // Mỗi cụm mây sáng ở trên, xám xanh ở dưới; vẽ lặp ra ngoài mép để ảnh nối liền.
    for (let i = 0; i < 64; i++) {
      const [x, y, r] = [at01(i, 0.618) * 512, at01(i, 0.7548) * 256, 26 + at01(i, 0.377) * 46];
      for (const dx of [-512, 0, 512]) for (const dy of [-256, 0, 256]) for (const [shift, color] of [[r * 0.45, '116,140,168'], [0, '255,255,255']] as const) {
        const g = c.createRadialGradient(x + dx, y + dy + shift, 0, x + dx, y + dy + shift, r);
        g.addColorStop(0, `rgba(${color},.42)`);
        g.addColorStop(1, `rgba(${color},0)`);
        c.fillStyle = g;
        c.fillRect(x + dx - r, y + dy + shift - r, r * 2, r * 2);
      }
    }
  });
  /** Hình bao của lớp sương: nhiều cụm tròn chồng nhau. tall: cụm cao nhất tới đâu. */
  const bank = (tall: number) => {
    const map = canvasTexture(512, 256, (c) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, 512, 256);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 150; i++) {
        const u = at01(i, 0.618);
        const edge = Math.min(1, u * 6, (1 - u) * 6);
        const r = 24 + at01(i, 0.377) * 34;
        const y = 256 - at01(i, 0.7548) * (256 * tall - r) * (0.55 + edge * 0.45) * (0.86 + 0.14 * Math.sin(u * 23));
        const x = 62 + u * 388;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, '#9a9a9a');
        g.addColorStop(1, '#000');
        c.fillStyle = g;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      c.globalCompositeOperation = 'multiply';
      const foot = c.createLinearGradient(0, 214, 0, 252);
      foot.addColorStop(0, '#fff');
      foot.addColorStop(1, '#000');
      c.fillStyle = foot;
      c.fillRect(0, 0, 512, 256);
    });
    map.colorSpace = THREE.NoColorSpace;
    return map;
  };
  const rims = [bank(1), bank(0.9)];
  const floorRim = canvasTexture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 30, 128, 128, 126);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
  floorRim.colorSpace = THREE.NoColorSpace;
  const [wide, high] = [COURT.halfW * 2 + 6, FOG.high + 0.9];
  const wall = new THREE.PlaneGeometry(wide, high).translate(0, high / 2 - 0.12, 0);
  const carpet = new THREE.PlaneGeometry(wide + 0.6, FOG.deep * 5).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
  const mist = Array.from({ length: LAYERS + 1 }, (_, i) => {
    const flat = i === LAYERS; // lớp cuối nằm rạp trên sân, để chân tường sương không bị cắt thẳng
    const map = puffs.clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1.7 + i * 0.13, 1);
    const mesh = put(new THREE.Mesh(flat ? carpet : wall, new THREE.MeshBasicMaterial({ map, alphaMap: flat ? floorRim : rims[i % 2], transparent: true, depthWrite: false, side: THREE.DoubleSide })), 3.4 + i * 0.01); // sau vòng bóng rơi, trước quả bóng
    if (flat) mesh.renderOrder = 3.39;
    else mesh.position.z = lerp(-1, 1, i / (LAYERS - 1)) * (FOG.deep - 0.2);
    return mesh;
  });
  let cover = 0; // 0-1, sương đã phủ tới đâu
  let thick = 0; // 0: đội mình thả nên nhìn xuyên được, 1: che kín mắt mình

  // --- Hào quang: màu theo tác dụng đang có, xem marks.ts ---
  const streaks = canvasTexture(256, 128, (c) => {
    for (let i = 0; i < 40; i++) {
      const x = ((i * 0.618) % 1) * 256;
      const wide = 3 + ((i * 0.377) % 1) * 12;
      const g = c.createLinearGradient(0, 128, 0, 128 - 50 - ((i * 0.754) % 1) * 78);
      g.addColorStop(0, 'rgba(255,255,255,.75)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(x, 0, wide, 128);
    }
  });
  streaks.wrapS = THREE.RepeatWrapping;
  const sleeve = new THREE.CylinderGeometry(0.85, 0.5, 1.7, 28, 1, true).translate(0, 0.85, 0);
  const auras = Array.from({ length: 4 }, () => {
    const map = streaks.clone();
    return put(new THREE.Mesh(sleeve, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), 4);
  });

  // --- Tiếng chửi: vòng sóng phóng ra từ miệng ---
  const waves = Array.from({ length: WAVES }, () => put(new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 56), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.4, 0.25), transparent: true, depthWrite: false })), 6));

  // --- Hình của từng tác dụng bay theo người đang chịu nó; vài hình cũng dùng trong cảnh ra chiêu ---
  const looks = Object.fromEntries(NAMES.map((name) => {
    const { art } = MARKS[name];
    const map = art ? new THREE.TextureLoader().load(art) : null;
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    return [name, map];
  })) as Record<Mark, THREE.Texture | null>;
  const icon = (name: Mark, order = 5) => put(new THREE.Sprite(new THREE.SpriteMaterial({ map: looks[name], transparent: true, depthWrite: false })), order);
  const icons = Array.from({ length: 4 * SLOTS }, () => icon('loot'));
  const thrown = [icon('holy', 6), icon('meat', 6)];
  const spirit = icon('rooster', 3); // hồn gà chọi hiện sau lưng Phú

  // --- Tiền: vung từ tay người ra chiêu, bay qua lưới rồi nằm rải trên sân bên kia ---
  const bill = canvasTexture(128, 60, (c) => {
    c.fillStyle = '#4fbf78';
    c.fillRect(0, 0, 128, 60);
    c.strokeStyle = '#d9ffe2';
    c.lineWidth = 4;
    c.strokeRect(6, 6, 116, 48);
    c.fillStyle = '#e9ffe9';
    c.beginPath();
    c.arc(64, 30, 17, 0, 7);
    c.fill();
    c.fillStyle = '#1d6b3a';
    c.font = 'bold 15px sans-serif';
    c.textAlign = 'center';
    c.fillText('500', 64, 35);
  });
  const note = new THREE.PlaneGeometry(0.34, 0.16).rotateX(-Math.PI / 2);
  const cash = ([0, 1] as Side[]).map((side) => {
    const mesh = put(new THREE.InstancedMesh(note, new THREE.MeshLambertMaterial({ map: bill, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: bill, emissiveIntensity: 0.25 }), NOTES), 1);
    return { side, mesh, age: 9, from: { x: 0, z: 0 } }; // age: giây từ lúc vung
  });
  const paper = new THREE.Object3D();

  let time = 0;
  const toward = (v: number, goal: number, step: number) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

  return {
    /** 0-1, hang đã thay sân trường tới đâu. */
    get night() {
      return ease(clamp(opened * 1.6 - 0.6, 0, 1));
    },
    /** Hang đã trùm kín, không còn thấy sân trường. */
    get sealed() {
      return opened === 1;
    },
    /** at: chỗ đứng của từng người khi vẽ. */
    update(g: Game, at: Point[], dt: number) {
      time += dt;
      const { act, world: w } = g;
      const skill = act && skillOf(g, act.by);
      const playing = g.state !== 'menu';

      // Đang diễn thì nở ra từ người ra chiêu, hết pha thì co lại về giữa sân.
      const opening = playing && (!!w.duel || (skill === 'cave' && g.timer > OPEN_AT));
      if (skill === 'cave' && opened === 0) Object.assign(centre, at[act!.by]);
      opened = playing ? toward(opened, +opening, dt / (opening ? 1 : 0.5)) : 0;
      dome.visible = plate.visible = opened > 0;
      if (opened) {
        const r = lerp(0.2, RADIUS, opened ** 3);
        const home = 1 - opened;
        dome.position.set(centre.x * home, 0, centre.z * home);
        dome.scale.setScalar(r);
        plate.position.set(dome.position.x, 0.003, dome.position.z);
        plate.scale.set(r, 1, r);
        // Mặt đĩa to dần nhưng ảnh sân phải nằm yên một chỗ.
        ground.repeat.setScalar((2 * r) / FLOOR);
        ground.offset.set(0.5 + (dome.position.x - r) / FLOOR, 0.5 - (dome.position.z + r) / FLOOR);
      }

      const casting = skill === 'fog' && g.timer > 0.5;
      const against = w.fog[0] > 0 || (casting && teamOf(act!.by) === 1);
      const foggy = playing && (against || w.fog[1] > 0 || casting);
      cover = playing ? toward(cover, +foggy, dt / 0.8) : 0;
      if (foggy) thick = cover < 0.05 ? +against : toward(thick, +against, dt / 0.5);
      mist.forEach((m, i) => {
        m.visible = cover > 0;
        if (!m.visible) return;
        const { map, color } = m.material;
        map!.offset.set(time * (i % 2 ? 0.035 : -0.028) + i * 0.37, i * 0.21 + Math.sin(time * 0.3 + i) * 0.03);
        m.scale.set(i % 2 ? 1 : -1, 0.3 + ease(cover) * 0.7, 1);
        m.material.opacity = ease(cover) * lerp(0.24, 1, thick);
        color.setRGB(1, 1, 1).lerp(NIGHT_MIST, this.night);
      });

      auras.forEach((a, i) => {
        const fx = w.players[i]?.fx;
        const worn = skill === 'puzzle' && act!.by === i && g.timer > 0.9 ? 'puzzle' : fx && NAMES.find((name) => fx[name] && MARKS[name].glow);
        a.visible = playing && !!worn;
        if (!worn || !a.visible) return;
        const [red, green, blue] = MARKS[worn].glow!;
        const good = EFFECTS[worn].to !== 'foes';
        a.position.set(at[i].x, 0, at[i].z);
        a.rotation.y = time * 1.7;
        a.scale.set(1, good ? 1 + Math.sin(time * 11) * 0.06 : 0.42, 1);
        a.material.map!.offset.x = time * 0.12;
        const fade = worn === 'cave' || act ? 1 : clamp(fx[worn]! / 1.5, 0.15, 1); // sắp hết thì nhạt dần
        a.material.color.setRGB(red, green, blue).multiplyScalar(fade * (0.75 + Math.sin(time * 17) * 0.12));
      });

      icons.forEach((s, k) => {
        const i = Math.floor(k / SLOTS);
        const slot = k % SLOTS;
        const fx = w.players[i]?.fx;
        // Bỏ qua slot hình đầu, vì các ô trước đã lấy.
        let skip = slot;
        const name = playing && fx ? NAMES.find((n) => fx[n] && looks[n] && skip-- === 0) : undefined;
        s.visible = !!name;
        if (!name) return;
        if (s.material.map !== looks[name]) s.material.map = looks[name];
        const near = teamOf(i) === 0;
        const float = Math.sin(time * 4 + k) * 0.07;
        // Mây suy sụp treo trên đầu. Hình khác bay cạnh người, bên gần thì thấp ngang hông để không che mắt người chơi.
        if (name === 'blame') s.position.set(at[i].x, 2.3 + float * 0.5, at[i].z);
        else s.position.set(at[i].x + (slot % 2 ? 0.85 : -0.85), (near ? 0.95 : 1.6) + (slot > 1 ? 0.6 : 0) + float, at[i].z);
        s.material.opacity = name === 'loot' ? 1 : clamp(fx![name]! + 0.5, 0.5, 1);
        s.scale.setScalar(name === 'blame' ? 0.85 : near ? 0.5 : 0.7);
      });

      // Hồn gà chọi dâng lên sau lưng.
      const star = act && at[act.by];
      spirit.visible = skill === 'rooster' && g.timer > 0.25 && g.timer < SKILLS.rooster.close;
      if (spirit.visible) {
        const rise = ease(clamp((g.timer - 0.25) / 0.35, 0, 1));
        spirit.position.set(star!.x - 0.15, 0.5 + rise * 1.05, star!.z - 1.1);
        spirit.scale.setScalar(1.3 + rise * 0.95 + Math.sin(time * 9) * 0.05);
        spirit.material.opacity = rise * 0.9;
      }

      // Nước thánh và đĩa thịt: nằm trên hai tay, rồi nước bay về sân mình, đĩa bay sang sân bên kia.
      thrown.forEach((s, k) => {
        s.visible = skill === 'holy' && g.timer > 0.15;
        if (!s.visible) return;
        const u = clamp((g.timer - 0.95) / 0.85, 0, 1);
        const mine = sign(teamOf(act!.by));
        const goal = (k ? -mine : mine) * 3.6;
        const pop = ease(clamp((g.timer - 0.15 - k * 0.2) / 0.2, 0, 1));
        s.position.set(lerp(star!.x + (k ? 0.62 : -0.62), 0, u), 1.45 + Math.sin(time * 5 + k * 2) * 0.03 + Math.sin(u * Math.PI) * 1.9 - u * 0.7, lerp(star!.z + 0.25, goal, u));
        s.scale.setScalar(pop * lerp(0.55, 1.3, u));
        s.material.opacity = clamp((1 - u) * 8, 0, 1);
      });

      for (const c of cash) {
        const flying = skill === 'cash' && teamOf(act!.by) !== c.side && g.timer > 0.45;
        const lying = w.players.some((p, i) => teamOf(i) === c.side && p.fx.cash);
        c.mesh.visible = playing && (flying || lying);
        if (!c.mesh.visible) {
          c.age = -1;
          continue;
        }
        if (c.age < 0) {
          c.age = flying ? 0 : 9; // khách vào giữa chừng thì tiền đã nằm sẵn
          if (star) Object.assign(c.from, star);
        } else if (c.age > 3) continue; // đã nằm yên
        c.age += dt;
        for (let i = 0; i < NOTES; i++) {
          const u = clamp((c.age - at01(i, 0.377) * 0.55) / 1.1, 0, 1);
          const x = (at01(i, 0.618) * 2 - 1) * (COURT.halfW + 0.35);
          const z = sign(c.side) * (0.35 + at01(i, 0.7548) * (COURT.halfL + 0.2));
          const spin = (1 - u) * 9;
          paper.position.set(lerp(c.from.x + (i % 2 ? 0.75 : -0.75), x, u), 0.03 + at01(i, 0.29) * 0.012 + (1 - u) * 1.9 + Math.sin(u * Math.PI) * 2.2, lerp(c.from.z, z, u));
          paper.rotation.set(spin * at01(i, 0.13), at01(i, 0.91) * 6.28 + spin, spin * at01(i, 0.47));
          paper.scale.setScalar(u > 0 ? 1 : 0);
          paper.updateMatrix();
          c.mesh.setMatrixAt(i, paper.matrix);
        }
        c.mesh.instanceMatrix.needsUpdate = true;
      }

      waves.forEach((r, i) => {
        const t = skill === 'blame' ? ((g.timer - 0.12 - i * 0.09) % 0.5) / 0.45 : 2;
        r.visible = t > 0 && t < 1 && g.timer < SKILLS.blame.scene - 0.4;
        if (!r.visible) return;
        r.position.set(star!.x, 1.5, star!.z + 0.35 + t * 0.7);
        r.scale.setScalar(0.12 + t * 1.5);
        r.material.opacity = (1 - t) * 0.9;
      });
    },
  };
}
