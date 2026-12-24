import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COURT } from './constants.ts';

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** Màu tòa nhà VNUK, lấy theo ảnh trên vnuk.udn.vn. */
const MINT = '#a9cdbd';
const BAND = '#66768a';
const HAZE = new THREE.Color(0xe6cfae);

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }`;

/** Vẽ bầu trời buổi chiều một lần vào ảnh, lúc chơi chỉ việc dán ảnh nên rất nhẹ. */
function paintSky(renderer: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(2048, 1024, { generateMipmaps: false, type: THREE.HalfFloatType });
  target.texture.wrapS = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; ${NOISE}
      void main() {
        float az = (vUv.x - 0.5) * 6.2832, h = vUv.y;
        vec3 sky = mix(vec3(0.98, 0.80, 0.58), vec3(0.42, 0.62, 0.86), smoothstep(0.0, 0.28, h));
        sky = mix(sky, vec3(0.17, 0.35, 0.68), smoothstep(0.25, 1.0, h));
        // Mây trắng. Chỗ nối hai đầu ảnh nằm sau lưng người chơi.
        vec2 p = vec2(az * 2.2, h * 8.0);
        vec2 warp = vec2(fbm(p * 1.3 + 4.0), fbm(p * 1.3 + 9.0));
        float n = fbm(p + warp * 0.8);
        float lit = fbm(p + warp * 0.8 + vec2(0.10, 0.18));
        float cloud = smoothstep(0.47, 0.66, n) * smoothstep(0.9, 0.35, h);
        sky = mix(sky, mix(vec3(0.72, 0.70, 0.76), vec3(1.0, 0.92, 0.80), clamp((n - lit) * 5.0 + 0.6, 0.0, 1.0)), cloud * 0.9);
        // Dãy núi mờ phía xa, như bán đảo Sơn Trà nhìn từ Đà Nẵng.
        float ridge = 0.030 + 0.035 * fbm(vec2(az * 2.4 + 3.0, 1.0)) * smoothstep(-0.2, 0.8, az);
        sky = mix(sky, vec3(0.62, 0.62, 0.66), smoothstep(0.003, -0.003, h - ridge));
        gl_FragColor = vec4(pow(sky, vec3(2.0)), cloud);
      }`,
    depthTest: false,
    blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  material.dispose();
  return target.texture;
}

function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Sân trường VNUK (Đại học Đà Nẵng) một chiều nắng. Phong cảnh dựng gọn lại, không đúng tỉ lệ thật. */
export function createArena(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  // Phong cảnh chỉ để nhìn, dùng dãy số cố định để lần nào cũng giống nhau.
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  scene.fog = new THREE.Fog(HAZE.clone().multiplyScalar(0.75), 25, 190);

  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: { map: { value: paintSky(renderer) } },
    vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; varying vec3 dir;
      void main() {
        vec3 d = normalize(dir);
        float u = atan(d.x, -d.z) / 6.2832 + 0.5;
        vec4 s = texture2D(map, vec2(u, clamp(d.y * 0.98 + 0.01, 0.002, 0.998)));
        gl_FragColor = vec4(s.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 32), skyMaterial);
  sky.renderOrder = 1; // vẽ sau các vật đặc, chỗ bị che khỏi tốn công
  scene.add(sky);

  function add(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const solid = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  /** Mặt nhà ở xa: ảnh vẽ sẵn cả sáng tối, không tính đèn. */
  const painted = (map: THREE.Texture, shade = 1) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(shade * 1.08, shade, shade * 0.88) });

  // Tòa nhà: tháp cầu thang kín xanh bạc hà kẻ sọc xám, khối kính bên phải, hai khối thấp hai bên.
  const wall = (w: number, h: number, floors: number, draw?: (c: CanvasRenderingContext2D, floor: number) => void) =>
    canvasTexture(w, h, (c) => {
      c.fillStyle = MINT;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        c.fillStyle = `rgba(${rnd() > 0.5 ? '70,95,90' : '235,250,240'},${rnd() * 0.06})`;
        c.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 50, 20 + rnd() * 120);
      }
      const floor = h / floors;
      c.fillStyle = BAND;
      for (let y = floor * 0.72; y < h; y += floor) c.fillRect(0, y, w, floor * 0.24);
      draw?.(c, floor);
    });
  const letters = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) => {
    c.font = `800 ${size}px system-ui, sans-serif`;
    c.fillStyle = 'rgba(30,45,55,.45)';
    c.fillText(text, x + size * 0.05, y + size * 0.06);
    c.fillStyle = color;
    c.fillText(text, x, y);
  };
  const vnuk = (c: CanvasRenderingContext2D, x: number, y: number, size: number) => {
    letters(c, 'VN', x, y, size, '#c8402c');
    const after = x + c.measureText('VN').width;
    letters(c, '-', after, y, size, '#c8402c');
    letters(c, 'UK', after + c.measureText('-').width, y, size, '#2c4f86');
  };
  const towerFront = wall(512, 1024, 9, (c, floor) => {
    c.textAlign = 'left';
    c.fillStyle = MINT;
    c.fillRect(0, 0, 512, floor * 2.72);
    letters(c, 'ĐẠI HỌC', 92, 105, 78, '#2458b4');
    letters(c, 'ĐÀ NẴNG', 84, 190, 78, '#2458b4');
    vnuk(c, 92, 290, 104);
  });
  const glass = canvasTexture(512, 1024, (c) => {
    c.fillStyle = '#2f7a78';
    c.fillRect(0, 0, 512, 1024);
    const floor = 1024 / 9;
    for (let y = 0; y < 9; y++)
      for (let x = 0; x < 6; x++) {
        const g = c.createLinearGradient(0, y * floor, 0, (y + 1) * floor);
        g.addColorStop(0, '#8fd0cf');
        g.addColorStop(1, rnd() > 0.5 ? '#3f8f92' : '#2b6f78');
        c.fillStyle = g;
        c.fillRect(x * 85.4 + 3, y * floor + 30, 79, floor - 36);
        if (x % 3 !== 1) continue;
        c.strokeStyle = '#eef3ee';
        c.lineWidth = 7;
        c.strokeRect(x * 85.4 + 10, y * floor + 44, 64, floor - 62);
      }
    c.fillStyle = '#dfe9e4';
    for (let y = 0; y < 9; y++) for (const k of [0, 13, 26]) c.fillRect(0, y * floor + k, 512, 3);
  });
  const podium = wall(1024, 256, 2, (c) => {
    // Hàng cửa sổ và lối vào có mái đua
    for (const x of [60, 190, 320, 760, 890]) {
      c.fillStyle = '#e9f1ec';
      c.fillRect(x - 5, 128, 90, 84);
      c.fillStyle = '#3b7d86';
      c.fillRect(x, 133, 38, 74);
      c.fillRect(x + 42, 133, 38, 74);
    }
    c.fillStyle = '#4e5a6b';
    c.fillRect(455, 118, 250, 22);
    c.fillStyle = '#24474f';
    c.fillRect(475, 140, 210, 116);
    c.fillStyle = '#cfe6e2';
    for (const x of [475, 527, 578, 630, 681]) c.fillRect(x, 140, 4, 116);
    vnuk(c, 492, 96, 78);
  });
  const block = (w: number, h: number, d: number, x: number, z: number, front: THREE.Texture, side: THREE.Texture = wallSide) => {
    const plain = new THREE.MeshBasicMaterial({ color: 0x8d9aa0 });
    // Mặt phải khuất nắng, mặt trái và mặt trước đón nắng.
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [painted(side, 0.62), painted(side, 0.95), plain, plain, painted(front, 0.92), plain]);
    mesh.position.set(x, h / 2, z);
    scene.add(mesh);
    scene.add(new THREE.Mesh(box(w + 0.5, 0.35, d + 0.5, x, h, z), new THREE.MeshBasicMaterial({ color: 0xa8a29a })));
  };
  const wallSide = wall(512, 1024, 9);
  block(8.4, 11.6, 8, -9.5, -47, towerFront);
  block(9.5, 10.4, 6, 1.4, -51, glass);
  block(3.2, 10.4, 5.6, -4.6, -50.6, wall(128, 1024, 9));
  block(21, 5.2, 7, 7.2, -43.5, podium, wall(256, 256, 2));
  block(7, 5.6, 7, -17.6, -45, wall(256, 256, 2), wall(256, 256, 2));

  // Phố xá phía sau, mờ trong nắng
  const homes: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  const dye = (g: THREE.BufferGeometry, color: THREE.Color) => {
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(c, i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 1.5 - Math.PI * 0.75;
    const far = 72 + rnd() * 30;
    const h = 5 + rnd() * rnd() * 13;
    const x = Math.sin(a) * far;
    const z = -Math.cos(a) * far;
    homes.push(dye(box(5 + rnd() * 7, h, 6, x, h / 2, z), tint.setHSL([0.1, 0.55, 0.04, 0.12][i % 4], 0.2, 0.42 + rnd() * 0.14)));
    homes.push(dye(box(4, 0.8 + rnd(), 4, x, h + 0.4, z), tint.setHSL(0.03, 0.4, 0.34)));
  }
  add(mergeGeometries(homes), new THREE.MeshBasicMaterial({ vertexColors: true }));

  // Sân gạch, bồn cỏ hai bên
  const pavers = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#b7aa9e';
    c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const v = 168 + rnd() * 26;
        c.fillStyle = (x + y) % 4 === 0 ? `rgb(${v * 0.96},${v * 0.82},${v * 0.74})` : `rgb(${v},${v * 0.955},${v * 0.89})`;
        c.fillRect(x * 64 + 1.5, y * 64 + 1.5, 61, 61);
      }
  });
  pavers.wrapS = pavers.wrapT = THREE.RepeatWrapping;
  pavers.repeat.set(22, 22);
  add(new THREE.PlaneGeometry(88, 88).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pavers, color: 0xe6dfd4, roughness: 0.9 }), 0, 0, -20);
  const curb: THREE.BufferGeometry[] = [];
  const lawn: THREE.BufferGeometry[] = [];
  const bed = (x: number, z: number, w: number, d: number) => {
    lawn.push(box(w, 0.2, d, x, 0.13, z));
    curb.push(box(w + 0.3, 0.22, 0.15, x, 0.11, z + d / 2), box(w + 0.3, 0.22, 0.15, x, 0.11, z - d / 2));
    curb.push(box(0.15, 0.22, d, x - w / 2, 0.11, z), box(0.15, 0.22, d, x + w / 2, 0.11, z));
  };
  for (const s of [-1, 1]) {
    bed(s * 8, -1, 4.4, 27);
    bed(s * 9.5, -27, 9, 15);
  }
  add(mergeGeometries(lawn), solid(0x5d9a3c, 0.95));
  add(mergeGeometries(curb), solid(0xd8d2c8, 0.85));

  // Cây: mỗi tán là nhiều tấm lá chồng nhau, sáng tối nướng sẵn vào màu đỉnh nên không tốn đèn.
  const leaves = canvasTexture(256, 256, (c) => {
    // Lá phượng: cuống dài, lá chét nhỏ hai bên.
    for (let i = 0; i < 34; i++) {
      const a = rnd() * 7;
      const r = rnd() * 62;
      c.save();
      c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      c.rotate(rnd() * 7);
      const v = 150 + rnd() * 105;
      c.fillStyle = c.strokeStyle = `rgb(${v},${v},${v})`;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(62, 0);
      c.stroke();
      for (let k = 4; k < 62; k += 6)
        for (const s of [-1, 1]) {
          c.beginPath();
          c.ellipse(k, s * 9 * Math.sin((k / 66) * 2.6 + 0.4), 3.4, 9, s * 0.35, 0, 7);
          c.fill();
        }
      c.restore();
    }
  });
  const cards: THREE.BufferGeometry[] = [];
  const wood: THREE.BufferGeometry[] = [];
  const [turn, up, dir, spot] = [new THREE.Matrix4(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3()];
  const card = (x: number, y: number, z: number, size: number, light: number, bloom: number) => {
    const g = new THREE.PlaneGeometry(size, size).rotateZ(rnd() * 7);
    // Tấm lá luôn gần như quay mặt về người chơi, chỉ lệch chút cho tán có khối.
    dir.set(-x * 0.5 + (rnd() - 0.5) * 8, 2 + rnd() * 3, 3 - z).normalize();
    g.applyMatrix4(turn.lookAt(dir, spot.set(0, 0, 0), up)).translate(x, y, z);
    if (rnd() < bloom) tint.setRGB(0.95 * light + 0.05, 0.2 * light, 0.08 * light);
    else tint.setRGB(0.42 * light, 0.72 * light, 0.2 * light);
    cards.push(dye(g, tint));
  };
  const tree = (x: number, z: number, h: number, r: number, bloom: number, count = 60) => {
    wood.push(new THREE.CylinderGeometry(h * 0.022, h * 0.04, h * 0.8, 8).translate(x, h * 0.4, z));
    for (const s of [-1, 1]) wood.push(new THREE.CylinderGeometry(h * 0.01, h * 0.02, h * 0.45, 6).rotateZ(s * 0.8).translate(x - s * h * 0.14, h * 0.7, z));
    for (let i = 0; i < count; i++) {
      const a = rnd() * 7;
      const k = Math.sqrt(rnd()) * r;
      const lift = (rnd() - 0.35) * r * 0.75 * Math.sqrt(1 - (k / r) ** 2 * 0.8);
      const sun = 0.5 + (lift / r) * 0.75 - (Math.cos(a) * k) / r * 0.14 + rnd() * 0.16;
      card(x + Math.cos(a) * k, h + lift, z + Math.sin(a) * k * 0.8, r * (0.55 + rnd() * 0.35), Math.min(1.05, Math.max(0.24, sun)), lift > 0 ? bloom : bloom * 0.3);
    }
  };
  tree(-7.6, -10.5, 4.6, 2.7, 0.3);
  tree(8.2, -9.5, 4.8, 2.9, 0.34);
  tree(-13.5, -22, 6, 4, 0.1);
  tree(13.5, -21, 6.2, 4.2, 0.12);
  tree(-21, -34, 7, 5, 0.05);
  tree(20.5, -35, 7, 5, 0.2);
  for (const [x, z] of [[-30, -46], [31, -47], [-38, -36], [39, -34], [-27, -20], [28, -18]]) tree(x, z, 7, 6, 0.06, 44);
  // Hàng rào cây thấp trước tòa nhà
  for (let x = -20; x <= 20; x += 0.9) if (Math.abs(x - 7.9) > 3) card(x, 0.7 + rnd() * 0.3, -38.5, 1.9, 0.45 + rnd() * 0.35, 0.05);
  const foliage = add(mergeGeometries(cards), new THREE.MeshBasicMaterial({ map: leaves, color: 0xffeccb, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide }));
  foliage.receiveShadow = false;
  add(mergeGeometries(wood), solid(0x6d5a48, 0.95));

  // Ghế đá, cột cờ
  const stone: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1])
    for (const z of [-4.2, -8.4]) {
      stone.push(box(0.5, 0.08, 1.6, s * 5.35, 0.46, z), box(0.09, 0.42, 1.6, s * 5.59, 0.68, z));
      for (const k of [-0.6, 0.6]) stone.push(box(0.4, 0.42, 0.14, s * 5.35, 0.21, z + k));
    }
  add(mergeGeometries(stone), solid(0xcfc8bb, 0.8)).castShadow = true;
  const metal = solid(0x9aa3ad, 0.35, 0.7);
  add(new THREE.CylinderGeometry(0.05, 0.07, 9, 8), metal, 5.4, 4.5, -29);
  const flagMap = canvasTexture(192, 128, (c) => {
    c.fillStyle = '#da251d';
    c.fillRect(0, 0, 192, 128);
    c.fillStyle = '#ffdf1a';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 15 : 39;
      c.lineTo(96 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    c.fill();
  });
  const flag = add(new THREE.PlaneGeometry(2.4, 1.6, 10, 1).translate(1.2, 0, 0), new THREE.MeshBasicMaterial({ map: flagMap, side: THREE.DoubleSide }), 5.45, 7.4, -29);
  const cloth = flag.geometry.getAttribute('position');

  // Sân pickleball: nền xanh lá, lòng sân xanh dương, kitchen nhạt hơn, vạch trắng 5 cm
  const { halfL, halfW, kitchen, netSide, netMid, netHalfW } = COURT;
  const slab = (w: number, d: number, z: number, y: number, color: number) => add(box(w, 0.004, d), solid(color, 0.9), 0, y, z);
  slab(halfW * 2 + 3.6, halfL * 2 + 4.6, 0, 0.004, 0x4f8a5f);
  slab(halfW * 2, halfL * 2, 0, 0.006, 0x2a62a3);
  slab(halfW * 2, kitchen * 2, 0, 0.008, 0x5f93c4);
  const lines: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    lines.push(box(0.05, 0.004, halfL * 2, s * (halfW - 0.025)), box(0.05, 0.004, halfL - kitchen, 0, 0, (s * (halfL + kitchen)) / 2));
    lines.push(box(halfW * 2, 0.004, 0.05, 0, 0, s * (halfL - 0.025)), box(halfW * 2, 0.004, 0.05, 0, 0, s * (kitchen - 0.025)));
  }
  add(mergeGeometries(lines), solid(0xf4f6f2, 0.8), 0, 0.01);
  // Lưới võng nhẹ ở giữa
  const weave = canvasTexture(64, 64, (c) => {
    c.strokeStyle = 'rgba(20,24,28,.95)';
    c.lineWidth = 9;
    c.strokeRect(0, 0, 64, 64);
  });
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set((netHalfW * 2) / 0.045, netSide / 0.045);
  const top = (x: number) => netMid + (netSide - netMid) * Math.min(1, Math.abs(x) / halfW);
  const mesh = new THREE.PlaneGeometry(netHalfW * 2, 1, 16, 1).translate(0, 0.5, 0);
  const strip = new THREE.BoxGeometry(netHalfW * 2, 0.055, 0.014, 16, 1, 1);
  for (const [g, shift] of [[mesh, false], [strip, true]] as const) {
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i++) at.setY(i, shift ? at.getY(i) + top(at.getX(i)) - 0.0275 : at.getY(i) * top(at.getX(i)));
  }
  add(mesh, new THREE.MeshBasicMaterial({ map: weave, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })).renderOrder = 2;
  add(strip, solid(0xf7f7f2, 0.8)).castShadow = true;
  add(mergeGeometries([-1, 1].map((s) => new THREE.CylinderGeometry(0.04, 0.04, netSide + 0.03, 12).translate(s * (netHalfW + 0.03), (netSide + 0.03) / 2, 0))), solid(0x1f5a44, 0.5, 0.3)).castShadow = true;

  let time = 0;

  return {
    sky,
    update(dt: number) {
      time += dt;
      for (let i = 0; i < cloth.count; i++) cloth.setZ(i, Math.sin(cloth.getX(i) * 2.6 - time * 5) * 0.16 * cloth.getX(i));
      cloth.needsUpdate = true;
    },
  };
}
