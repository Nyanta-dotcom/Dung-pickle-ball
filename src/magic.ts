import * as THREE from 'three';
import { canvasTexture } from './arena.ts';
import { COURT, FOG, PULLS, SKILLS } from './constants.ts';
import { PET_ART } from './pets.ts';
import { clamp, lerp, teamOf, type Point } from './physics.ts';
import { petOf } from './player.ts';
import type { Game } from './rules.ts';
import { skillOf } from './skills.ts';

const LAYERS = 5; // lớp sương
const RADIUS = 70; // mét, vòm trời của lãnh địa khi đã mở hết
const FLOOR = 26; // mét, ảnh mặt sân của lãnh địa rộng chừng này
const WAVES = 4; // vòng sóng của tiếng sủa
export const OPEN_AT = 1.15; // giây trong cảnh ra chiêu, lúc lãnh địa bắt đầu nở ra
const NIGHT_MIST = new THREE.Color(0.42, 0.36, 0.6);
const GOLD = new THREE.Color(1.5, 0.95, 0.22);
const VIOLET = new THREE.Color(0.42, 0.08, 0.68);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Cảnh nền của lãnh địa: trăng khổng lồ, con gà trống gáy trên nóc nhà tranh, lũy tre. Vẽ rộng 120 độ, chân trời ở 91% chiều cao. */
function nightView(c: CanvasRenderingContext2D) {
  const [w, h] = [c.canvas.width, c.canvas.height];
  const ground = h * 0.91;
  const [mx, my, mr] = [w * 0.5, h * 0.7, h * 0.25];
  const glow = c.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 3.4);
  glow.addColorStop(0, 'rgba(255,196,110,.55)');
  glow.addColorStop(0.35, 'rgba(236,92,70,.22)');
  glow.addColorStop(1, 'rgba(120,40,140,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fff';
  for (let i = 0; i < 420; i++) {
    c.globalAlpha = 0.2 + ((i * 0.618) % 1) * 0.8;
    c.beginPath();
    c.arc(((i * 0.7548) % 1) * w, ((i * 0.5698) % 1) * ground, 0.6 + ((i * 0.317) % 1) * 1.5, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  const disc = c.createRadialGradient(mx - mr * 0.3, my - mr * 0.35, mr * 0.1, mx, my, mr);
  disc.addColorStop(0, '#fff6d8');
  disc.addColorStop(0.7, '#ffd487');
  disc.addColorStop(1, '#ee8a4c');
  c.fillStyle = disc;
  c.beginPath();
  c.arc(mx, my, mr, 0, 7);
  c.fill();
  c.fillStyle = 'rgba(190,96,54,.22)';
  for (const [x, y, r] of [[-0.5, -0.1, 0.2], [0.42, -0.42, 0.14], [0.55, 0.2, 0.24], [-0.15, -0.6, 0.1], [-0.62, 0.36, 0.12]]) {
    c.beginPath();
    c.arc(mx + x * mr, my + y * mr, r * mr, 0, 7);
    c.fill();
  }
  // Dãy đồi xa, rồi mái nhà tranh và lũy tre đen ở gần.
  const hills = (color: string, base: number, tall: number, step: number, shift: number) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) c.lineTo(x, base - tall * (0.5 + 0.5 * Math.sin(x / step + shift)) - tall * 0.4 * Math.sin(x / (step * 0.37) + shift * 2));
    c.lineTo(w, h);
    c.fill();
  };
  hills('#3a1846', ground - h * 0.02, h * 0.07, 130, 1);
  hills('#1d0c2b', ground, h * 0.045, 80, 4);
  c.fillStyle = c.strokeStyle = '#0c0614';
  const roof = new Path2D(`M${mx - h * 0.62} ${h}L${mx - h * 0.62} ${ground - h * 0.005}Q${mx - h * 0.4} ${ground - h * 0.02} ${mx - h * 0.24} ${ground - h * 0.068}L${mx + h * 0.24} ${ground - h * 0.068}Q${mx + h * 0.4} ${ground - h * 0.02} ${mx + h * 0.62} ${ground - h * 0.005}L${mx + h * 0.62} ${h}Z`);
  c.fill(roof);
  c.save();
  c.translate(mx + h * 0.02, ground - h * 0.066);
  c.scale(h * 0.00072, h * 0.00072);
  // Gà trống đang ngửa cổ gáy, nhìn ngang, hai chân ở gốc tọa độ.
  c.fill(new Path2D('M-34 -52C-70 -58 -92 -84 -98 -118C-120 -136 -148 -120 -150 -82C-172 -108 -166 -156 -128 -168C-164 -176 -178 -146 -182 -128C-184 -176 -140 -204 -98 -190C-76 -182 -62 -160 -44 -148C-14 -140 8 -150 22 -178C32 -198 34 -218 42 -234C46 -246 56 -254 68 -254L98 -268L82 -246C86 -240 86 -232 80 -226C84 -214 78 -206 70 -210C72 -178 70 -132 46 -96C34 -76 16 -58 -4 -52L0 -24L16 -4L-2 -8L-10 -2L-10 -26L-16 -50L-24 -24L-10 -2L-28 -8L-40 -2L-34 -26Z'));
  c.fill(new Path2D('M46 -246C36 -258 40 -274 48 -270C48 -286 60 -286 62 -272C70 -284 80 -276 76 -262C70 -254 58 -250 46 -246Z'));
  c.restore();
  c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const x = mx + side * (h * 0.78 + (((i * 0.618) % 1) ** 1.3) * (w * 0.5 - h * 0.78));
    const tall = h * (0.3 + ((i * 0.377) % 1) * 0.42);
    const bend = side * -h * (0.03 + ((i * 0.23) % 1) * 0.09);
    c.lineWidth = 3 + ((i * 0.51) % 1) * 5;
    c.stroke(new Path2D(`M${x} ${h}Q${x} ${ground - tall * 0.6} ${x + bend} ${ground - tall}`));
    for (let k = 0; k < 9; k++) {
      const u = 0.45 + k * 0.06;
      const [lx, ly] = [x + bend * u * u, ground - tall * u];
      const way = k % 2 ? 1 : -1;
      c.fill(new Path2D(`M${lx} ${ly}Q${lx + way * h * 0.03} ${ly - h * 0.012} ${lx + way * h * 0.06} ${ly + h * 0.022}Q${lx + way * h * 0.025} ${ly + h * 0.012} ${lx} ${ly}`));
    }
  }
  // Đèn lồng treo thành dây hai bên nhà.
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const u = Math.floor(i / 2) / 6;
    const [x, y] = [mx + side * h * (0.3 + u * 0.95), ground - h * (0.085 + 0.16 * (u - 0.42) ** 2 * 4)];
    const light = c.createRadialGradient(x, y, 0, x, y, h * 0.045);
    light.addColorStop(0, '#fff3c4');
    light.addColorStop(0.2, '#ff9a3c');
    light.addColorStop(1, 'rgba(255,90,30,0)');
    c.fillStyle = light;
    c.fillRect(x - h * 0.05, y - h * 0.05, h * 0.1, h * 0.1);
  }
  // Mép ảnh mờ dần vào vòm trời.
  c.globalCompositeOperation = 'destination-in';
  const side = c.createLinearGradient(0, 0, w, 0);
  for (const [at, a] of [[0, 0], [0.12, 1], [0.88, 1], [1, 0]]) side.addColorStop(at, `rgba(0,0,0,${a})`);
  c.fillStyle = side;
  c.fillRect(0, 0, w, h);
  const top = c.createLinearGradient(0, 0, 0, h * 0.4);
  top.addColorStop(0, 'rgba(0,0,0,0)');
  top.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = top;
  c.fillRect(0, 0, w, h);
}

/** Mặt sân của lãnh địa: đất tối, vạch sân phát sáng, vòng ấn lông gà ở giữa. */
function nightFloor(c: CanvasRenderingContext2D) {
  const size = c.canvas.width;
  const m = size / FLOOR;
  const base = c.createRadialGradient(size / 2, size * 0.42, 0, size / 2, size / 2, size / 2);
  base.addColorStop(0, '#2b1436');
  base.addColorStop(0.55, '#180b24');
  base.addColorStop(1, '#0c0614');
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  c.translate(size / 2, size / 2);
  c.scale(m, m);
  const { halfW, halfL, kitchen } = COURT;
  c.fillStyle = 'rgba(47,191,113,.13)';
  c.fillRect(-halfW, -halfL, halfW * 2, halfL * 2);
  c.fillStyle = 'rgba(255,150,60,.13)';
  c.fillRect(-halfW, -kitchen, halfW * 2, kitchen * 2);
  const lines = new Path2D(`M${-halfW} ${-halfL}H${halfW}V${halfL}H${-halfW}ZM${-halfW} ${-kitchen}H${halfW}M${-halfW} ${kitchen}H${halfW}M0 ${-halfL}V${-kitchen}M0 ${halfL}V${kitchen}`);
  const seal = new Path2D();
  for (const r of [8.2, 8.55, 11.4]) {
    seal.moveTo(r, 0);
    seal.arc(0, 0, r, 0, 7);
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const p = (r: number, turn: number) => `${Math.cos(a + turn) * r} ${Math.sin(a + turn) * r}`;
    seal.addPath(new Path2D(`M${p(8.8, 0)}Q${p(10, 0.09)} ${p(11.1, 0)}Q${p(10, -0.09)} ${p(8.8, 0)}M${p(8.8, 0)}L${p(11.1, 0)}`));
  }
  for (const [path, color, wide] of [[seal, '#a8392f', 0.05], [lines, '#48ffa0', 0.06]] as const) {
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

  // --- Lãnh địa: một vòm trời đêm nở ra từ chân người ra chiêu, nuốt cả sân trường ---
  const dusk = canvasTexture(4, 256, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 256);
    for (const [at, color] of [[0, '#07030f'], [0.36, '#1a0a33'], [0.47, '#4b1b52'], [0.5, '#7a2c4c'], [0.51, '#0c0614'], [1, '#0c0614']] as const) sky.addColorStop(at, color);
    c.fillStyle = sky;
    c.fillRect(0, 0, 4, 256);
  });
  const dome = new THREE.Group();
  dome.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ map: dusk, side: THREE.BackSide })));
  const view = new THREE.Mesh(
    new THREE.CylinderGeometry(0.93, 0.93, 0.55, 48, 1, true, (Math.PI * 2) / 3, (Math.PI * 2) / 3).translate(0, 0.225, 0),
    new THREE.MeshBasicMaterial({ map: canvasTexture(2560, 720, nightView), side: THREE.BackSide, transparent: true, depthWrite: false }),
  );
  view.renderOrder = -30;
  dome.add(view);
  put(dome);
  const ground = canvasTexture(2048, 2048, nightFloor);
  const plate = put(new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ground, color: new THREE.Color().setScalar(1.5) })), 1);
  plate.position.y = 0.003;
  const centre = { x: 0, z: 0 };
  let opened = 0; // 0-1, lãnh địa đã nở tới đâu

  // --- Sương mù: vài lớp mây trôi ngược nhau dọc theo lưới ---
  const at01 = (i: number, k: number) => (i * k) % 1; // rải đều mà không lặp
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

  // --- Hào quang: vàng khi được buff, tím khi bị lãnh địa làm yếu đi ---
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

  // --- Tiếng sủa: vòng sóng, và dấu chấm than trên đầu người giật mình ---
  const waves = Array.from({ length: WAVES }, () => put(new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 56), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.45, 0.3), transparent: true, depthWrite: false })), 6));
  const alarm = canvasTexture(64, 128, (c) => {
    c.fillStyle = '#ffd23f';
    c.strokeStyle = '#0e1c2c';
    c.lineWidth = 12;
    c.lineJoin = 'round';
    for (const p of [new Path2D('M20 12H46L40 78H26Z'), new Path2D('M24 92H42V112H24Z')]) {
      c.stroke(p);
      c.fill(p);
    }
  });
  const alarms = Array.from({ length: 4 }, () => {
    const s = put(new THREE.Sprite(new THREE.SpriteMaterial({ map: alarm, depthTest: false, transparent: true })), 6);
    s.scale.set(0.34, 0.68, 1);
    return s;
  });

  // --- Con gacha đang có tác dụng thì bay theo người đó ---
  const looks = PET_ART.map((uri) => {
    const map = new THREE.TextureLoader().load(uri);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  });
  const pets = Array.from({ length: 4 }, () => put(new THREE.Sprite(new THREE.SpriteMaterial({ map: looks[0], transparent: true, depthWrite: false })), 5));

  let time = 0;
  const toward = (v: number, goal: number, step: number) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

  return {
    /** 0-1, thế giới trường học đã bị lãnh địa thay tới đâu. */
    get night() {
      return ease(clamp(opened * 1.6 - 0.6, 0, 1));
    },
    /** Lãnh địa đã trùm kín, không còn thấy sân trường. */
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
      const opening = playing && (!!w.duel || (skill === 'domain' && g.timer > OPEN_AT));
      if (skill === 'domain' && opened === 0) Object.assign(centre, at[act!.by]);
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
        const p = w.players[i];
        const pet = p && petOf(p);
        const gold = !!p && (p.buff > 0 || pet?.foes === false || (skill === 'puzzle' && act!.by === i && g.timer > 0.9));
        a.visible = playing && !!p && (gold || p.nerf || !!pet);
        if (!a.visible) return;
        a.position.set(at[i].x, 0, at[i].z);
        a.rotation.y = time * 1.7;
        a.scale.set(1, gold ? 1 + Math.sin(time * 11) * 0.06 : 0.42, 1);
        a.material.map!.offset.x = time * 0.12;
        const left = Math.max(p.buff, p.petLeft);
        const fade = left && !p.nerf ? clamp(left / 1.5, 0.15, 1) : 1; // sắp hết thì nhạt dần
        a.material.color.copy(gold ? GOLD : VIOLET).multiplyScalar(fade * (0.75 + Math.sin(time * 17) * 0.12));
      });

      pets.forEach((s, i) => {
        const p = w.players[i];
        s.visible = playing && !!p && p.petLeft > 0;
        if (!s.visible) return;
        s.material.map = looks[p.pet];
        s.material.opacity = clamp(p.petLeft, 0.5, 1);
        // Bay cạnh người, bên gần thì thấp ngang hông để không che mắt người chơi.
        const near = teamOf(i) === 0;
        s.position.set(at[i].x - 0.85, (near ? 0.95 : 1.6) + Math.sin(time * 4) * 0.07, at[i].z);
        s.scale.setScalar((near ? 0.5 : 0.7) * (PULLS[p.pet].star === 4 ? 1.25 : 1));
      });

      waves.forEach((r, i) => {
        const t = skill === 'bark' ? ((g.timer - 0.12 - i * 0.09) % 0.62) / 0.55 : 2;
        r.visible = t > 0 && t < 1 && g.timer < SKILLS.bark.scene - 0.4;
        if (!r.visible) return;
        r.position.set(at[act!.by].x, 1.5, at[act!.by].z + 0.35 + t * 0.7);
        r.scale.setScalar(0.12 + t * 1.5);
        r.material.opacity = (1 - t) * 0.9;
      });
      alarms.forEach((s, i) => {
        const p = w.players[i];
        s.visible = playing && !!p && p.stun > 0;
        if (s.visible) s.position.set(at[i].x + Math.sin(time * 60) * 0.02, 2.25, at[i].z);
      });
    },
  };
}
