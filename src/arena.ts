import * as THREE from 'three';
import treeImage from './assets/canh/cay.webp?inline';
import shapes from './assets/canh/canh.glb?inline';
import envImage from './assets/canh/moi.webp?inline';
import groundImage from './assets/canh/nen.webp?inline';
import propImage from './assets/canh/vat.webp?inline';
import { COURT } from './constants.ts';
import { loadTexture, parseGlb } from './load.ts';

// Ảnh nướng sẵn lưu độ sáng đã chia cho các số này, trùng với cong-cu/dong-goi-canh.py.
const PEAK = 2;
export const PEAK_ENV = 4;
/** Nắng chiều, đúng hướng và độ sáng đã dùng để nướng cảnh trong cong-cu/dung-canh.py. */
export const SUN = { dir: new THREE.Vector3(-10.5, 9.5, 5.5).normalize(), color: new THREE.Color(1, 0.76, 0.49), power: 5.6 };
const LAYERS = ['nguoi-3', 'nguoi-1', 'nguoi-2', 'cay-3', 'cay-4', 'cay-1', 'cay-2', 'canh-1', 'canh-2']; // vẽ từ xa tới gần, người trước cây
const PETALS = 60;
const POLE = { x: 9.6, y: 11.3, z: -35 };

export function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/**
 * Sân trường VNUK (Đại học Đà Nẵng) một chiều nắng. Nhà, cây, mặt sân, ghế đá dựng bằng Blender và tính sẵn ánh sáng,
 * nên lúc chơi chỉ việc dán ảnh: đẹp như nhau ở mọi nấc đồ họa. Lưới và lá cờ là vật động, vẽ ngay tại đây.
 */
export async function createArena(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const [file, ground, trees, props, around] = await Promise.all([parseGlb(shapes), ...[groundImage, treeImage, propImage, envImage].map(loadTexture)]);
  const baked = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color().setScalar(PEAK) });
  const part = (name: string, material: THREE.Material, order = 0) => {
    const mesh = file.scene.getObjectByName(name) as THREE.Mesh;
    mesh.material = material;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  };
  ground.anisotropy = 8;
  const land = part('nen', baked(ground), 1); // vẽ sau các vật đặc, chỗ bị che khỏi tốn công
  const things = part('vat', baked(props));
  const leafy = Object.assign(baked(trees), { transparent: true, depthWrite: false });
  const swaying = LAYERS.map((name, i) => {
    const at = part(name, leafy, i - 10).geometry.getAttribute('position');
    return { mesh: file.scene.getObjectByName(name)!, at, rest: at.array.slice(), limp: { canh: 0.035, cay: 0.012 }[name.split('-')[0]] ?? 0, phase: i * 1.9 };
  });
  const sides = ['dat-trai', 'dat-phai'].map((name) => part(name, leafy, -20)); // mặt đất hai bên sát máy quay
  const campus = new THREE.Group(); // mọi thứ trừ lưới: ẩn đi khi vào lãnh địa
  campus.add(land, things, ...sides, ...swaying.map((t) => t.mesh));
  scene.add(campus);

  // Ánh sáng môi trường lấy từ chính khung cảnh, nên da và vải ăn màu đúng cảnh.
  around.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(around).texture;
  scene.environmentIntensity = PEAK_ENV;
  pmrem.dispose();
  around.dispose();

  // Lưới võng nhẹ ở giữa
  const { halfW, netSide, netMid, netHalfW } = COURT;
  const weave = canvasTexture(64, 64, (c) => {
    c.strokeStyle = 'rgba(16,20,24,.95)';
    c.lineWidth = 13;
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
  const net = new THREE.Mesh(mesh, new THREE.MeshBasicMaterial({ map: weave, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  net.renderOrder = 2;
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ec, roughness: 0.8 });
  // Đai giữa giữ lưới thấp xuống
  scene.add(net, new THREE.Mesh(strip, white), new THREE.Mesh(new THREE.BoxGeometry(0.05, netMid, 0.012).translate(0, netMid / 2, 0), white));

  // Lá cờ bay về phía trái, chỗ trời trống giữa tòa nhà và tán cây: sóng chạy từ cán ra ngọn, chỗ quay về phía nắng thì sáng.
  const flagMap = canvasTexture(384, 256, (c) => {
    c.fillStyle = '#d3221b';
    c.fillRect(0, 0, 384, 256);
    c.fillStyle = '#ffd91a';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 29 : 76;
      c.lineTo(192 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    }
    c.fill();
  });
  const cloth = new THREE.PlaneGeometry(3.3, 2.2, 22, 4).translate(1.65, -1.1, 0);
  const flat = cloth.getAttribute('position').clone();
  const wave = cloth.getAttribute('position');
  const light = new THREE.BufferAttribute(new Float32Array(wave.count * 3), 3);
  cloth.setAttribute('color', light);
  const flag = new THREE.Mesh(cloth, new THREE.MeshBasicMaterial({ map: flagMap, vertexColors: true, side: THREE.DoubleSide }));
  flag.position.set(POLE.x, POLE.y, POLE.z);
  flag.frustumCulled = false;
  campus.add(flag);

  // Cánh phượng rơi quanh sân, tránh lòng sân để khỏi lẫn với bóng.
  const petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.1, 0.03), side: THREE.DoubleSide }), PETALS);
  petals.frustumCulled = false;
  campus.add(petals);
  const flake = new THREE.Object3D();

  let time = 0;

  return {
    campus,
    /** Lọc ảnh kiểu rẻ nhất, cho máy vẽ bằng CPU. Gọi trước lần vẽ đầu. */
    lightTextures() {
      for (const map of [ground, trees, props]) Object.assign(map, { anisotropy: 1, minFilter: THREE.LinearMipmapNearestFilter });
    },
    update(dt: number) {
      time += dt;
      for (let i = 0; i < PETALS; i++) {
        // Mỗi cánh có chỗ rơi, nhịp rơi riêng tính từ số thứ tự; rơi hết 6 m thì quay lại từ đầu.
        const a = (i * 0.618) % 1;
        const b = (i * 0.754) % 1;
        const drop = (time * (0.05 + a * 0.05) + b) % 1;
        const side = i % 2 ? 1 : -1;
        flake.position.set(side * (5.2 + a * 8) + Math.sin(time * 1.3 + i) * 0.35 - drop * 1.6, 6 * (1 - drop), -20 + b * 24 + Math.cos(time * 1.1 + i) * 0.3);
        flake.rotation.set(time * 2 + i, time * 1.4 + i * 2, i);
        flake.updateMatrix();
        petals.setMatrixAt(i, flake.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < wave.count; i++) {
        const x = flat.getX(i);
        const y = flat.getY(i);
        const angle = x * 2.3 + y * 0.5 - time * 4.6;
        const swing = 0.13 * Math.min(1, x);
        wave.setXYZ(i, -x * 0.96, y - x * x * 0.035 + Math.sin(angle * 0.5) * 0.05 * x, Math.sin(angle) * swing * 1.6);
        const shade = 0.95 - Math.cos(angle) * swing * 3.4;
        light.setXYZ(i, shade * 1.12, shade, shade * 0.86);
      }
      wave.needsUpdate = light.needsUpdate = true;
      for (const { at, rest, limp, phase } of swaying) {
        // Gốc đứng yên, càng lên cao càng đưa mạnh.
        for (let i = 0; i < at.count; i++) {
          const y = rest[i * 3 + 1];
          const push = limp * Math.max(0, y - 2.5) * (Math.sin(time * 1.1 + phase + rest[i * 3] * 0.35) + 0.4 * Math.sin(time * 2.7 + phase + y));
          at.setXY(i, rest[i * 3] + push, y + push * 0.25);
        }
        at.needsUpdate = true;
      }
    },
  };
}
