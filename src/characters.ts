import * as THREE from 'three';
import { canvasTexture, SUN } from './arena.ts';
import skinPale from './assets/da-nam-sang.webp?inline';
import skinMale from './assets/da-nam.webp?inline';
import shoesWhite from './assets/giay-05.webp?inline';
import teeRim from './assets/ao-phong.webp?inline';
import teePlain from './assets/ao-phong-tron.webp?inline';
import eyes from './assets/mat.webp?inline';
import browMap from './assets/may-001.webp?inline';
import rivalFile from './assets/tanbinh.glb?inline';
import rivalShirt from './assets/tanbinh-ao.webp?inline';
import suitBlack from './assets/vest.webp?inline';
import coatBeige from './assets/ao-khoac-be.webp?inline';
import coatCoal from './assets/ao-khoac-than.webp?inline';
import hairCurtain from './assets/toc-hoc-sinh.webp?inline';
import { loadTexture, parseGlb } from './load.ts';
import { clamp } from './physics.ts';
import { createStroke, type View } from './stroke.ts';

const STEP_TIME = { slow: 0.17, fast: 0.135 }; // giây cho một bước chân, khi nhích và khi chạy
const FACE = { w: 0.2, h: 0.27, r: 0.062, handle: 0.135 }; // vợt pickleball: mặt chữ nhật bo góc, cán ngắn, dài cả thảy 40 cm
const GRIP = 0.035; // tay nắm dưới cổ vợt chừng này

const WRIST = 0.8; // cổ tay gập tối đa, radian
const IDENTITY = new THREE.Quaternion();

/** Gốc tọa độ ở giữa mặt vợt, cán hướng xuống -y, lòng bàn tay ở phía -z. */
function createPaddle(edge: number) {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, y, z);
    mesh.castShadow = true;
    group.add(mesh);
  };
  /** Mặt vợt, thóp dần về cổ. grow: rộng thêm bao nhiêu. */
  const outline = (grow: number) => {
    const [w, h, r] = [FACE.w / 2 + grow, FACE.h / 2 + grow, FACE.r];
    const neck = 0.02 + grow;
    const s = new THREE.Shape();
    s.moveTo(-neck, -h);
    s.lineTo(neck, -h);
    s.bezierCurveTo(neck + 0.012, -h + 0.03, w, -h + 0.04, w, -h + 0.105);
    s.lineTo(w, h - r);
    s.quadraticCurveTo(w, h, w - r, h);
    s.lineTo(r - w, h);
    s.quadraticCurveTo(-w, h, -w, h - r);
    s.lineTo(-w, -h + 0.105);
    s.bezierCurveTo(-w, -h + 0.04, -neck - 0.012, -h + 0.03, -neck, -h);
    return s;
  };
  const slab = (grow: number, depth: number) => new THREE.ExtrudeGeometry(outline(grow), { depth, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -depth / 2);
  const wrap = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.9 });
  const rim = new THREE.MeshBasicMaterial({ color: edge });
  add(slab(0, 0.013), rim);
  add(slab(-0.006, 0.0155), new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.75 }));
  const top = -FACE.h / 2;
  add(new THREE.CylinderGeometry(0.0165, 0.0165, FACE.handle, 14).scale(1, 1, 0.86), wrap, top - FACE.handle / 2 + 0.008);
  add(new THREE.CylinderGeometry(0.0195, 0.0195, 0.014, 14), wrap, top - 0.004);
  add(new THREE.CylinderGeometry(0.0195, 0.0205, 0.012, 14), wrap, top - FACE.handle + 0.006);
  return { group, rim, offset: FACE.h / 2 + GRIP };
}

const basis = new THREE.Matrix4();
const [bx, by, bz] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** Hướng quay có trục x theo dir và mặt phẳng xy chứa pole. */
function frame(dir: THREE.Vector3, pole: THREE.Vector3, out: THREE.Quaternion) {
  bx.copy(dir).normalize();
  bz.crossVectors(bx, pole).normalize();
  by.crossVectors(bz, bx);
  return out.setFromRotationMatrix(basis.makeBasis(bx, by, bz));
}

type Limb = { a: THREE.Object3D; b: THREE.Object3D; end: THREE.Object3D; restB: THREE.Vector3; restEnd: THREE.Vector3; invA: THREE.Quaternion; invB: THREE.Quaternion };

/** Bộ công cụ điều khiển xương. Mọi xương ở tư thế gốc đều có trục trùng trục của thân người, nên hướng quay tính thẳng theo thân. */
function createRig(body: THREE.Object3D) {
  const bone = (name: string) => body.getObjectByName(name)!;
  const [root, to, elbow, side, tmp] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const [q, parent, twist] = Array.from({ length: 3 }, () => new THREE.Quaternion());

  /** Đặt hướng quay của xương theo tọa độ thế giới. */
  function turn(joint: THREE.Object3D, world: THREE.Quaternion) {
    joint.parent!.getWorldQuaternion(parent).invert();
    joint.quaternion.multiplyQuaternions(parent, world);
    joint.updateWorldMatrix(false, true);
  }

  function limb(a: string, b: string, end: string, restPole: THREE.Vector3): Limb {
    const l = { a: bone(a), b: bone(b), end: bone(end) };
    const inverse = (v: THREE.Vector3) => frame(v, restPole, new THREE.Quaternion()).invert();
    return { ...l, restB: l.b.position.clone(), restEnd: l.end.position.clone(), invA: inverse(l.b.position), invB: inverse(l.end.position) };
  }

  /**
   * Đưa đầu chi tới target, khuỷu cong về phía pole. Quá tầm thì đốt trên (phần khuất) dài ra tối đa maxStretch lần.
   * hand: hướng quay của bàn tay, để cẳng tay xoay theo một nửa như người thật.
   */
  function reach(l: Limb, target: THREE.Vector3, pole: THREE.Vector3, maxStretch: number, hand?: THREE.Quaternion) {
    const scale = body.scale.x;
    l.a.getWorldPosition(root);
    to.copy(target).sub(root);
    const distance = to.length();
    const l2 = l.restEnd.length() * scale;
    const stretch = clamp((distance / 0.995 - l2) / (l.restB.length() * scale), 1, maxStretch);
    l.b.position.copy(l.restB).multiplyScalar(stretch);
    const l1 = l.restB.length() * scale * stretch;
    const d = clamp(distance, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.0005);
    to.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    side.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
    elbow.copy(to).multiplyScalar(along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    turn(l.a, frame(elbow, side, q).multiply(l.invA));
    tmp.copy(to).multiplyScalar(d).sub(elbow);
    frame(tmp, side, q).multiply(l.invB);
    if (hand) {
      twist.copy(q).invert().multiply(hand);
      tmp.copy(l.restEnd).normalize();
      const along2 = tmp.x * twist.x + tmp.y * twist.y + tmp.z * twist.z;
      let angle = 2 * Math.atan2(along2, twist.w);
      if (angle > Math.PI) angle -= 2 * Math.PI;
      if (angle < -Math.PI) angle += 2 * Math.PI;
      q.multiply(twist.setFromAxisAngle(tmp, angle * 0.6));
    }
    turn(l.b, q);
    if (hand) turn(l.end, hand);
  }

  // Tay phải cầm vợt, tay trái theo hướng ngón tay.
  const arms = {
    right: limb('upperarmR', 'lowerarmR', 'handR', new THREE.Vector3(-0.3, -0.4, -1)),
    left: limb('upperarmL', 'lowerarmL', 'handL', new THREE.Vector3(0.3, -0.4, -1)),
  };
  const grips = { right: bone('grip'), left: bone('palm') };
  const undoInverse = { right: grips.right.quaternion, left: grips.left.quaternion };
  const undo = { right: grips.right.quaternion.clone().invert(), left: grips.left.quaternion.clone().invert() };
  const [handQ, bend, spin] = Array.from({ length: 3 }, () => new THREE.Quaternion());
  const [wrist, axis] = [new THREE.Vector3(), new THREE.Vector3()];
  /**
   * Đưa bàn tay tới vật đang cầm; offset: từ gốc vật xuống chỗ cầm, dọc trục -y.
   * Cổ tay chỉ gập được tới WRIST. Quá mức đó, hoặc quá tầm tay, thì vật xoay và dời theo tay.
   */
  function hold(which: 'right' | 'left', held: THREE.Object3D, offset: number, pole: THREE.Vector3, maxStretch: number) {
    const arm = arms[which];
    axis.copy(arm.restEnd).normalize();
    for (let i = 0; ; i++) {
      handQ.multiplyQuaternions(held.quaternion, undo[which]);
      wrist.set(0, -offset, 0).applyQuaternion(held.quaternion).add(held.position);
      tmp.copy(grips[which].position).multiplyScalar(body.scale.x).applyQuaternion(handQ);
      wrist.sub(tmp);
      reach(arm, wrist, pole, maxStretch, handQ);
      if (i === 4) break;
      // Tách phần xoay quanh cẳng tay (tự do) và phần gập cổ tay (có giới hạn).
      arm.b.getWorldQuaternion(parent);
      bend.copy(parent).invert().multiply(handQ);
      const along = axis.x * bend.x + axis.y * bend.y + axis.z * bend.z;
      spin.set(axis.x * along, axis.y * along, axis.z * along, bend.w).normalize();
      bend.multiply(twist.copy(spin).invert());
      const angle = 2 * Math.acos(Math.min(1, Math.abs(bend.w)));
      if (angle <= WRIST + 0.01) break;
      bend.slerp(IDENTITY, 1 - WRIST / angle);
      held.quaternion.copy(parent).multiply(bend).multiply(spin).multiply(undoInverse[which]);
    }
    held.position.add(arm.end.getWorldPosition(tmp).sub(wrist));
  }
  return { bone, turn, limb, reach, hold };
}

const Y = new THREE.Vector3(0, 1, 0);

/** Bóng đổ cho nấc đồ họa thấp: ép thân người xuống mặt sân theo hướng nắng, không cần bản đồ bóng. Stencil giữ cho chỗ chồng nhau không đậm gấp đôi. */
const flatShadow = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0.01, 0.03, 0.07), opacity: 0.74, transparent: true, depthWrite: false,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
});
flatShadow.onBeforeCompile = (shader) => {
  shader.uniforms.sun = { value: SUN.dir };
  shader.vertexShader = `uniform vec3 sun;\n${shader.vertexShader.replace('#include <project_vertex>', `vec4 onFloor = modelMatrix * vec4(transformed, 1.0);
    onFloor.xz -= sun.xz / sun.y * max(0.0, onFloor.y);
    onFloor.y = 0.012;
    vec4 mvPosition = viewMatrix * onFloor;
    gl_Position = projectionMatrix * mvPosition;`)}`;
};

/** Hướng bàn tay trái của người nhìn về -z: ngón tay chỉ về fingers, mu bàn tay về back. */
const leftHand = (fingers: [number, number, number], back: [number, number, number]) => {
  const y = new THREE.Vector3(...fingers).normalize();
  const z = new THREE.Vector3(...back);
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
};
const RELAXED = leftHand([0.3, 0.45, -1], [-0.75, 0.75, 0.1]);
/** Tay buông thõng: cẳng tay thẳng xuống, mặt vợt chếch ra trước, mu bàn tay quay ra ngoài. */
const HANGING = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -0.866, -0.5), new THREE.Vector3(0, -0.5, 0.866), new THREE.Vector3(-1, 0, 0)),
);
const OFFER_FACING = leftHand([0.45, 0.05, -1], [0, -1, 0]).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)); // ngửa lòng bàn tay nâng bóng
const PHONE_FACING = leftHand([0.35, 0.9, -0.2], [-0.2, -0.3, -1]).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)); // cầm điện thoại trước mặt
const SIGN_FACING = leftHand([0.15, 1, -0.05], [-1, 0, -0.35]).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)); // bàn tay dựng đứng trước ngực
const PHONE_AT = new THREE.Vector3(-0.01, 0.05, -0.022);
const RELAXED_FACING = RELAXED.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI));

/** Lưới thưa dùng chung đỉnh với lưới gốc: các đỉnh nằm trong cùng một ô vuông cạnh cell gộp làm một, trừ khi khác chỗ trên ảnh màu. */
function coarsen(fine: THREE.BufferGeometry, cell: number) {
  const at = fine.getAttribute('position');
  const uv = fine.getAttribute('uv');
  const first = new Map<string, number>();
  const same = Array.from({ length: at.count }, (_, i) => {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v / cell)).join() + (uv ? `|${Math.round(uv.getX(i) * 12)},${Math.round(uv.getY(i) * 12)}` : '');
    if (!first.has(key)) first.set(key, i);
    return first.get(key)!;
  });
  const old = fine.index!.array;
  const kept: number[] = [];
  for (let i = 0; i < old.length; i += 3) {
    const [a, b, c] = [same[old[i]], same[old[i + 1]], same[old[i + 2]]];
    if (a !== b && b !== c && c !== a) kept.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  for (const name in fine.attributes) out.setAttribute(name, fine.attributes[name]);
  return out.setIndex(kept);
}

/** Mesh tóc trong tanbinh.glb: rẽ ngôi dài, ngắn rẽ lệch, ngắn có mái, rối dài vừa, bồng rẽ ngôi; rồi hai mảng đắp thêm: gáy dài, mái thẳng. */
const CUTS = ['hair', 'short', 'crop', 'messy', 'fluffy', 'nape', 'bangs'] as const;
/** Quần áo: tên mesh và ảnh vải. Bộ mặc ngoài dài tay thì che băng cổ tay. */
const OUTFITS = { shirt: 'cloth', rim: 'tee', plain: 'tee', suit: 'suit', beige: 'jacket', coal: 'jacket' } as const;
/** Kính: nửa bề ngang, nửa bề cao, bán kính gọng (mét), màu. round: tròng tròn. */
const FRAMES = {
  slim: { w: 0.027, h: 0.0165, wire: 0.0017, color: 0x1a1c22, round: false },
  thick: { w: 0.0285, h: 0.0195, wire: 0.0028, color: 0x0c0d10, round: false },
  round: { w: 0.0265, h: 0.0245, wire: 0.0017, color: 0xa88d4e, round: true },
};
/** Vẻ ngoài thay được giữa các trận. shirt: màu nhân lên ảnh vải. hair: màu nhân lên ảnh tóc đen, trắng là giữ nguyên. cuts: kiểu tóc và mảng đắp thêm. plump: 0-1, thân hình đầy đặn tới đâu, số âm là gầy đi. chin: 0-1, cằm nhọn tới đâu. */
export type Look = { outfit: keyof typeof OUTFITS; shirt: string; accent: number; tie?: boolean; cuts: (typeof CUTS)[number][]; hair?: THREE.ColorRepresentation; pale?: boolean; shoes?: string; glasses?: keyof typeof FRAMES; plump?: number; chin?: number };

/** Vẻ ngoài của từng nhân vật, cùng thứ tự với CAST trong constants.ts. */
export const LOOKS: Look[] = [
  { outfit: 'rim', shirt: '#dedcda', accent: 0x2fbf71, cuts: ['short'], hair: new THREE.Color(2.4, 1.75, 1.35) },
  { outfit: 'shirt', shirt: '#d6d6e0', accent: 0x3a6bff, tie: true, cuts: ['crop'], hair: new THREE.Color(1.25, 1.3, 1.5), pale: true, glasses: 'slim', plump: 1 },
  { outfit: 'plain', shirt: '#dfe0e2', accent: 0xe5262f, cuts: ['crop'], shoes: '#3a3a40', plump: -0.4 },
  { outfit: 'shirt', shirt: '#b9aee6', accent: 0x9b5cff, cuts: ['short'], pale: true, glasses: 'slim', chin: 1 },
  { outfit: 'shirt', shirt: '#d3d0de', accent: 0xffc928, tie: true, cuts: ['hair'], pale: true },
  { outfit: 'suit', shirt: '#ffffff', accent: 0xff5a36, cuts: ['messy'], pale: true, shoes: '#26262b', plump: -0.3 },
  { outfit: 'beige', shirt: '#ffffff', accent: 0x35c46a, cuts: ['fluffy', 'nape'], hair: new THREE.Color(1.2, 1.15, 1.2), pale: true, plump: -0.4 },
  { outfit: 'coal', shirt: '#ffffff', accent: 0xe08a2c, cuts: ['crop', 'bangs'], hair: new THREE.Color(1.5, 1.2, 1.1), shoes: '#55555c', glasses: 'round' },
  { outfit: 'shirt', shirt: '#dcdeea', accent: 0x5865f2, tie: true, cuts: ['fluffy'], pale: true, shoes: '#26262b', glasses: 'thick', plump: 0.65 },
];

/** Đẩy đỉnh theo các độ lệch có sẵn trong tệp: người đầy đặn, cằm nhọn. Sửa thẳng vào dữ liệu đỉnh nên lưới thưa và bóng đổ cũng theo. */
function createFlesh(geometry: THREE.BufferGeometry) {
  const parts = [['position', '_fat', '_chin'], ['normal', '_fatn', '_chinn']].map(([name, ...by]) => {
    const now = geometry.getAttribute(name);
    const more = by.map((key) => geometry.getAttribute(key));
    for (const key of by) geometry.deleteAttribute(key); // không cần gửi lên card đồ họa
    return { now, more, rest: Float32Array.from({ length: now.count * 3 }, (_, i) => now.getComponent(Math.floor(i / 3), i % 3)) };
  });
  return (...amount: number[]) => {
    for (const { now, more, rest } of parts) {
      for (let i = 0; i < rest.length; i++) {
        const [at, axis] = [Math.floor(i / 3), i % 3];
        const to = more.reduce((sum, by, k) => sum + (by ? by.getComponent(at, axis) * amount[k] : 0), rest[i]);
        now.setComponent(at, axis, now.normalized ? clamp(to, -1, 1) : to);
      }
      now.needsUpdate = true;
    }
  };
}

/** Kính, gắn vào xương đầu. */
function createGlasses({ w, h, wire: thick, color, round }: (typeof FRAMES)[keyof typeof FRAMES]) {
  const glasses = new THREE.Group();
  const wire = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: round ? 0.5 : 0 });
  // Gọng chữ nhật bo góc, hoặc tròn.
  const corners = round ? Array.from({ length: 12 }, (_, i) => [Math.cos((i / 6) * Math.PI), Math.sin((i / 6) * Math.PI)]) : [[-1, 0.5], [-0.8, 1], [0.8, 1], [1, 0.5], [0.9, -0.6], [0.6, -1], [-0.6, -1], [-0.9, -0.6]];
  const frame = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(corners.map(([x, y]) => new THREE.Vector3(x * w, y * h, 0)), true), 40, thick, 6, true);
  for (const x of [-0.034, 0.034]) {
    const rim = new THREE.Mesh(frame, wire);
    rim.position.set(x, 0.043, 0.105);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(thick * 1.8, thick * 2.4, 0.1), wire);
    arm.position.set(x * 1.95, 0.047, 0.055);
    glasses.add(rim, arm);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.016, thick * 2, thick * 2), wire);
  bridge.position.set(0, 0.047, 0.106);
  glasses.add(bridge);
  return glasses;
}

const PENDANT = { half: 0.084, tall: 0.152 }; // mét

/** Trò chơi ngàn năm: kim tự tháp vàng lộn ngược có hình con mắt, đeo bằng dây trước ngực. Nằm trong hệ tọa độ của xương ngực; neck: gốc cổ. */
function createPuzzle(neck: THREE.Vector3) {
  // Mỗi mặt bên là một tam giác, đáy ở trên. Vẽ các khối ghép và con mắt.
  const face = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#e9b23c';
    c.fillRect(0, 0, 256, 256);
    c.lineCap = c.lineJoin = 'round';
    const draw = (color: string, width: number, path: string) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(new Path2D(path));
    };
    const blocks = 'M0 34H58V66H92M256 34H198V66H164M92 34V8M164 34V8M58 100H88V150H104M198 100H168V150H152M104 196H152M128 196V256';
    draw('#8a5a12', 7, blocks);
    draw('#ffe08a', 2, blocks);
    const eye = 'M66 104Q128 48 190 104Q128 146 66 104M64 80Q128 26 194 78M112 128V164M146 126Q152 158 172 152Q184 146 176 136';
    draw('#5b3608', 13, eye);
    draw('#fff0b0', 4, eye);
    c.fillStyle = '#4a2a06';
    c.beginPath();
    c.arc(128, 98, 17, 0, 7);
    c.fill();
    c.fillStyle = '#fff6cf';
    c.beginPath();
    c.arc(133, 92, 5, 0, 7);
    c.fill();
  });
  const gold = new THREE.MeshStandardMaterial({ map: face, metalness: 0.35, roughness: 0.3, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const { half, tall } = PENDANT;
  const corners = [[-half, half], [half, half], [half, -half], [-half, -half]];
  const at: number[] = [];
  const uv: number[] = [];
  corners.forEach(([x, z], i) => {
    const [x2, z2] = corners[(i + 1) % 4];
    at.push(x, 0, z, 0, -tall, 0, x2, 0, z2, 0, 0.012, 0, x, 0, z, x2, 0, z2);
    uv.push(0, 1, 0.5, 0, 1, 1, 0.5, 0.9, 0, 0.99, 1, 0.99);
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.computeVertexNormals();
  const pendant = new THREE.Group();
  const plain = new THREE.MeshStandardMaterial({ color: 0xe0a63a, metalness: 0.35, roughness: 0.35, emissive: 0x6b430a });
  pendant.add(new THREE.Mesh(shape, gold), new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.005, 8, 20), plain));
  pendant.children[0].position.set(0, -0.03, 0.03);
  pendant.children[1].position.y = -0.008;
  // Dây vòng ngoài cổ áo sơ mi: [x, cao hơn gốc cổ, z] từ ngực lên vai rồi ra sau gáy, nửa kia đối xứng.
  const side = [[0.02, -0.114, 0.16], [0.039, -0.066, 0.143], [0.079, -0.024, 0.131], [0.09, 0.001, 0.087], [0.088, 0.006, 0.047], [0.085, 0.006, 0.013], [0.068, 0.008, -0.011], [0.043, 0.008, -0.021]];
  const front = new THREE.Vector3(0, neck.y - 0.15, 0.172);
  const loop = [front, ...[...side, ...side.toReversed().map(([x, y, z]) => [-x, y, z])].map(([x, y, z]) => new THREE.Vector3(x, neck.y + y, z))];
  const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 90, 0.004, 6, true), plain);
  const group = new THREE.Group();
  group.add(cord, pendant);
  return {
    group,
    /** k: 0-1, đã rơi vào chỗ tới đâu. lean: thân đang cúi bao nhiêu, để mặt dây vẫn buông thẳng xuống. */
    update(k: number, lean: number, sway: number) {
      group.visible = k > 0;
      cord.visible = k > 0.85;
      const left = (1 - k) ** 2;
      pendant.position.copy(front);
      pendant.position.y += left * 0.75;
      pendant.position.z += left * 0.12;
      pendant.scale.setScalar(1 + left * 0.8);
      pendant.rotation.set(-Math.max(0, lean), left * 14, sway);
      gold.emissiveIntensity = 0.35 + left * 1.6;
    },
  };
}

/** Người hoàn chỉnh, dùng cho cả hai bên. */
export async function createPerson(look: Look) {
  const { accent } = look;
  const height = 1.74;
  const paddle = createPaddle(accent);
  const root = new THREE.Group();
  const body = (await parseGlb(rivalFile)).scene;
  const [skin, pale, shoes, hair, brows, eye, shirt, rim, plain, suit, beige, coal] = await Promise.all([skinMale, skinPale, shoesWhite, hairCurtain, browMap, eyes, rivalShirt, teeRim, teePlain, suitBlack, coatBeige, coatCoal].map(loadTexture));
  const fabrics = { shirt, rim, plain, suit, beige, coal };
  // Áo hơi tự sáng để màu không bị chìm.
  const cloth = new THREE.MeshStandardMaterial({ map: shirt, roughness: 0.75, side: THREE.DoubleSide, emissiveMap: shirt, emissiveIntensity: 0.1 });
  const hairy = new THREE.MeshStandardMaterial({ map: hair, roughness: 0.7, alphaTest: 0.4, side: THREE.DoubleSide });
  const bodySkin = new THREE.MeshStandardMaterial({ map: skin, roughness: 0.6 });
  const materials = {
    skin: bodySkin,
    arms: bodySkin,
    cloth,
    tee: cloth,
    suit: cloth,
    jacket: cloth,
    shoes: new THREE.MeshStandardMaterial({ map: shoes, roughness: 0.6 }),
    ...Object.fromEntries(CUTS.map((cut) => [cut, hairy])),
    brows: new THREE.MeshStandardMaterial({ map: brows, transparent: true, depthWrite: false }),
    tie: new THREE.MeshStandardMaterial({ color: 0x16171c, roughness: 0.55, side: THREE.DoubleSide }),
    eyes: new THREE.MeshStandardMaterial({ map: eye, roughness: 0.15 }),
    band: new THREE.MeshStandardMaterial({ color: new THREE.Color(accent).multiplyScalar(0.5), roughness: 0.85 }),
  };
  const flesh: ((...amount: number[]) => void)[] = [];
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.geometry.hasAttribute('_fat')) flesh.push(createFlesh(o.geometry));
    o.material = (materials as Record<string, THREE.Material>)[o.name];
    o.castShadow = o.name !== 'brows' && o.name !== 'eyes';
    o.frustumCulled = false;
  });
  const scale = height / new THREE.Box3().setFromObject(body.getObjectByName('hair')!).max.y;
  body.scale.setScalar(scale);

  // Nấc thấp: lưới thưa cho nhẹ, và bóng ép phẳng thay cho bản đồ bóng.
  const cheap: { mesh: THREE.SkinnedMesh; fine: THREE.BufferGeometry; coarse?: THREE.BufferGeometry }[] = [];
  const shadows: THREE.Mesh[] = [];
  body.traverse((m) => m instanceof THREE.SkinnedMesh && m.castShadow && cheap.push({ mesh: m, fine: m.geometry }));
  let plainly = false; // đang ở nấc thấp
  /** Lưới thưa chỉ dựng cho món đang mặc, lần đầu cần tới. */
  function thin() {
    for (const c of cheap) {
      const { mesh, fine } = c;
      if (plainly && mesh.visible && !c.coarse) {
        const cell = mesh.material === bodySkin ? 0.006 : mesh.name !== 'hair' && mesh.material === hairy ? 0.009 : 0.014; // da và tóc ngắn để dày hơn cho còn nét mặt
        c.coarse = coarsen(fine, cell / scale);
        const flat = new THREE.SkinnedMesh(coarsen(fine, 0.035 / scale), flatShadow);
        flat.bind(mesh.skeleton, mesh.bindMatrix);
        flat.frustumCulled = false;
        mesh.add(flat); // ẩn món nào thì bóng của món đó cũng ẩn theo
        shadows.push(flat);
      }
      mesh.geometry = (plainly && c.coarse) || fine;
    }
    for (const f of shadows) f.visible = plainly;
  }
  for (const m of [...paddle.group.children] as THREE.Mesh[]) {
    const flat = new THREE.Mesh(m.geometry, flatShadow);
    flat.position.copy(m.position);
    paddle.group.add(flat);
    flat.frustumCulled = false;
    shadows.push(flat);
  }

  const rig = createRig(body);
  const [hips, spine, chest, neck, head] = ['hips', 'spine', 'chest', 'neck', 'head'].map(rig.bone);
  const hipHeight = hips.position.y;
  const kneeRest = new THREE.Vector3(0, 0, 1);
  const legs = (['R', 'L'] as const).map((s, i) => {
    const l = rig.limb(`thigh${s}`, `calf${s}`, `foot${s}`, kneeRest);
    l.end.getWorldPosition(new THREE.Vector3());
    return {
      limb: l,
      out: i ? 1 : -1,
      ankle: (hipHeight + l.a.position.y + l.restB.y + l.restEnd.y) * scale,
      at: new THREE.Vector3(),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      t: 1, // 1: chân đang đứng yên
    };
  });
  const [at, foot, pole, goal, face] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const [q, free, headQ] = Array.from({ length: 3 }, () => new THREE.Quaternion());
  const left = new THREE.Object3D(); // chỗ đặt bàn tay trái
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const turnTo = (joint: THREE.Object3D, x: number, y: number, z: number) => rig.turn(joint, q.setFromEuler(euler.set(x, y, z)));
  const stroke = createStroke();
  const pos = { x: 0, z: 0 };
  const lunge = { x: 0, z: 0 };
  let steps = 0; // số bước đã đặt xuống, để phát tiếng chân
  let face0 = 0; // hướng thân theo hướng chạy
  let vx = 0;
  let vz = 0;
  let held = 0; // 0: vợt theo vật lý, 1: vợt theo tay trong lúc ăn mừng
  let time = 0;
  let crouch = 0.1;
  let offer = 0;
  const palm = new THREE.Vector3();
  let posed = 0; // 0-1, tay trái đã đưa lên cầm điện thoại hay bắt ấn
  // Điện thoại quay gacha, màn hình quay về phía mặt.
  const phone = new THREE.Group();
  phone.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.158, 0.009), new THREE.MeshStandardMaterial({ color: 0x2a63d8, roughness: 0.35, metalness: 0.3 })),
    new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.148).rotateY(Math.PI).translate(0, 0, -0.0052), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.5, 2.2) })),
    new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 16).rotateX(Math.PI / 2).translate(0.022, 0.058, 0.006), new THREE.MeshBasicMaterial({ color: 0x0b1220 })),
  );
  phone.visible = false;

  /** Hai chân thay nhau bước tới chỗ hông sẽ tới; chân trụ đứng yên. turned: hông xoay bao nhiêu thì hai bàn chân xoay theo. */
  function walk(dt: number, wide: number, turned: number) {
    const speed = Math.min(1, Math.hypot(vx, vz) / 4.8);
    const time = STEP_TIME.slow + (STEP_TIME.fast - STEP_TIME.slow) * speed;
    const lead = 0.16 - speed * 0.075; // chạy nhanh thì sải vừa phải, không xoạc
    const w = wide * (1 - speed * 0.55);
    const busy = legs.some((l) => l.t < 1);
    let worst = null;
    let far = 0.13;
    for (const l of legs) {
      l.to.set(pos.x + l.out * w * Math.cos(turned) + vx * lead, 0, pos.z - 0.02 - l.out * (0.05 + w * Math.sin(turned)) + vz * lead);
      const d = l.at.distanceTo(l.to);
      if (d > 1.2) l.at.copy(l.to);
      else if (l.t >= 1 && d > far) {
        far = d;
        worst = l;
      }
    }
    if (!busy && worst) {
      worst.t = 0;
      worst.from.copy(worst.at);
    }
    for (const l of legs) {
      if (l.t >= 1) continue;
      l.t = Math.min(1, l.t + dt / time);
      l.at.lerpVectors(l.from, l.to, l.t * l.t * (3 - 2 * l.t));
      if (l.t === 1 && speed > 0.15) steps++;
    }
    return speed;
  }

  let wornAccent = accent;
  const glasses = Object.entries(FRAMES).map(([name, frame]) => Object.assign(createGlasses(frame), { name }));
  head.add(...glasses);
  const wear = (name: string, on: boolean) => (body.getObjectByName(name)!.visible = on);
  const puzzle = createPuzzle(neck.position);
  chest.add(puzzle.group);
  let awake = 0; // 0-1, đã đeo báu vật tới đâu
  let build = '0,0';
  const paint = (m: THREE.MeshStandardMaterial, map: THREE.Texture) => {
    for (const one of [m, m.userData.twin as THREE.MeshLambertMaterial | undefined]) {
      if (!one) continue;
      one.map = map;
      if (one.emissiveMap) one.emissiveMap = map;
    }
  };
  /** Đổi vẻ ngoài. Bản vật liệu rẻ dùng chung màu nên chỉ phải đổi thêm ảnh da. */
  function setLook(l: Look) {
    cloth.color.set(l.shirt);
    cloth.emissive.set(l.shirt);
    paint(cloth, fabrics[l.outfit]);
    hairy.color.set(l.hair ?? '#ffffff');
    materials.band.color.set(l.accent).multiplyScalar(0.5);
    paddle.rim.color.set((wornAccent = l.accent));
    awake = 0;
    for (const g of glasses) g.visible = g.name === l.glasses;
    const amount = [l.plump ?? 0, l.chin ?? 0];
    if (build !== amount.join()) for (const f of flesh) f(...amount);
    build = amount.join();
    materials.shoes.color.set(l.shoes ?? '#ffffff');
    wear('tie', !!l.tie);
    for (const name of new Set(Object.values(OUTFITS))) wear(name, name === OUTFITS[l.outfit]);
    const short = ['cloth', 'tee'].includes(OUTFITS[l.outfit]); // áo ngắn tay
    wear('arms', short);
    wear('band', short);
    for (const cut of CUTS) wear(cut, l.cuts.includes(cut));
    paint(bodySkin, l.pale ? pale : skin);
    thin();
  }
  setLook(look);

  root.add(body, paddle.group, phone);
  return {
    root,
    setLook,
    /** Đeo Trò chơi ngàn năm. k: 0 là chưa, 1 là đã đeo xong. */
    setAwake(k: number) {
      if (k === awake) return;
      awake = k;
      paddle.rim.color.set(k ? 0xffd23f : wornAccent).multiplyScalar(k ? 1.5 : 1);
    },
    get steps() {
      return steps;
    },
    /** Nấc đồ họa thấp hay không. */
    setCheap(on: boolean) {
      plainly = on;
      thin();
    },
    /** back: quay lưng lại camera, tức đứng ở bên z > 0. Xương tính khi root chưa xoay, xong mới xoay cả người nửa vòng quanh giữa sân. */
    update(v: View, dt: number, back: boolean) {
      root.rotation.y = 0;
      root.updateMatrixWorld();
      const { ball, calm } = v;
      const emoting = v.over || calm;
      const happy = v.happy || calm;
      time += dt;

      stroke.update(v, dt);
      const { side, pull, swing, over } = stroke;
      const deep = clamp((1.05 - stroke.height) / 0.7, 0, 1) * (1 - over); // bóng thấp thì khuỵu gối, cúi người

      // Nhích người để bóng nằm chếch phía trước, cách thân một cánh tay: xa thì nhoài theo, sát quá thì né ra.
      const c = v.contact;
      const near = c && !v.serve ? clamp(1 - v.left / 0.3, 0, 1) * (v.ready ? 1 : 0.5) : 0;
      const wantX = c ? clamp(c.x - v.x + side * (0.56 - over * 0.3), -0.45, 0.45) * near : 0;
      const wantZ = c ? clamp(c.z - v.z - 0.34, -0.35, 0.45) * near : 0;
      const follow = 1 - Math.exp(-dt * (near ? 16 : 5));
      lunge.x += (wantX - lunge.x) * follow;
      lunge.z += (wantZ - lunge.z) * follow;
      pos.x = v.x + lunge.x;
      pos.z = v.z + lunge.z;
      const blend = 1 - Math.exp(-dt * 10);
      vx += (v.vx - vx) * blend;
      vz += (v.vz - vz) * blend;

      held += ((emoting ? 1 : 0) - held) * (1 - Math.exp(-dt * 7));
      if (held < 0.001) held = 0;

      // Kiểu ăn mừng: 0 nhảy giơ hai tay, 1 đấm tay xuống, 2 giơ cao vợt. Thất vọng: 0 chống gối, 1 ngửa mặt ôm đầu, 2 buông tay lắc đầu.
      const mood = calm ? 3 : v.mood % 3; // 3: đứng thoải mái, vác vợt trên vai
      const pump = Math.sin(time * 13);
      const hop = emoting && happy && mood % 2 === 0 ? Math.abs(Math.sin(time * 6.5)) * (mood ? 0.05 : 0.1) : 0;
      const bounce = emoting ? 0 : Math.sin(time * 7) * 0.008;
      const mopeCrouch = [0.13, 0.02, 0.04][mood];
      const cheerCrouch = [0.03, 0.12 + pump * 0.02, 0.03, 0.022 + Math.sin(time * 1.9) * 0.005][mood];
      crouch += ((emoting ? (happy ? cheerCrouch : mopeCrouch) : 0.15 + pull * 0.05 + deep * 0.17 - over * 0.12) - crouch) * (1 - Math.exp(-dt * 8));

      // Chạy thì xoay hông theo hướng chạy, người vẫn nhìn bóng; sắp đánh thì quay lại theo cú vung.
      const engaged = Math.max(pull, Math.min(1, swing));
      const running = Math.min(1, Math.hypot(vx, vz) / 4.8);
      const heading = running > 0.25 ? clamp(Math.atan2(vx, Math.max(0.6, vz) + 1.2), -1, 1) * running * (1 - engaged * 0.8) : 0;
      face0 += (heading - face0) * (1 - Math.exp(-dt * 9));
      const lean = (1 - held) * (0.4 + swing * 0.12 + deep * 0.28 - over * (0.42 + pull * 0.25) + (vz > 0 ? vz * 0.02 : 0)) + held * (happy ? [-0.08, 0.25, -0.12, -0.03][mood] : [0.75, -0.18, 0.3][mood]);
      const coil = (1 - held) * side * (swing * (side > 0 ? 0.8 : 0.6) - pull * (side > 0 ? 1.05 : 0.85));
      const yaw = clamp(coil + face0, -1.25, 1.25);
      const roll = clamp(-vx * 0.05, -0.2, 0.2) * (1 - held);
      walk(dt, emoting ? 0.15 : 0.25, yaw * 0.55);
      body.position.set(pos.x, 0, pos.z);
      hips.position.set(0, hipHeight + (hop - crouch + bounce) / scale, (-lean * 0.2) / scale);
      hips.updateWorldMatrix(true, true);
      turnTo(hips, lean * 0.35, yaw * 0.55, roll * 0.5);
      turnTo(spine, lean * 0.7, yaw * 0.8, roll * 0.8);
      turnTo(chest, lean, yaw, roll);
      puzzle.update(awake, lean, clamp(-vx * 0.06, -0.3, 0.3));
      // Mắt nhìn bóng.
      head.getWorldPosition(face);
      goal.copy(ball).sub(face);
      const gazeY = emoting && !calm ? (!happy && mood === 2 ? Math.sin(time * 5) * 0.35 : 0) : clamp(Math.atan2(goal.x, goal.z), -0.8, 0.8);
      const gazeX = emoting && !calm ? (happy ? -0.15 : [0.75, -0.55, 0.45][mood]) : clamp(-Math.atan2(goal.y, Math.hypot(goal.x, goal.z)), -0.9, 0.7);
      headQ.setFromEuler(euler.set(gazeX * 0.75, gazeY, roll * 0.3));
      chest.getWorldQuaternion(free);
      rig.turn(neck, free.slerp(headQ, 0.55));
      rig.turn(head, headQ);

      for (const l of legs) {
        const lift = l.t < 1 ? Math.sin(l.t * Math.PI) : 0;
        foot.copy(l.at);
        foot.y = l.ankle + lift * (0.07 + running * 0.13) + hop;
        pole.set(l.out * 0.35 + Math.sin(yaw * 0.55), 0.1, Math.cos(yaw * 0.55));
        rig.reach(l.limb, foot, pole, 1.15);
        turnTo(l.limb.end, lift * (0.45 + running * 0.5) + hop * 3, l.out * 0.25 + yaw * 0.55, 0);
      }

      // Vợt và tay phải
      paddle.group.quaternion.copy(stroke.turn);
      // Nhích người thì vợt đang chờ cũng đi theo; chạy thì tay đánh nhịp ngược với chân.
      const stride = clamp((legs[1].at.z - legs[0].at.z) * 0.35 + (legs[1].at.x - legs[0].at.x - 0.3) * 0.12 * Math.sign(vx), -0.2, 0.2) * running * (1 - engaged);
      paddle.group.position.copy(stroke.at);
      paddle.group.position.z += stride;
      paddle.group.position.y += Math.abs(stride) * 0.5;
      if (held > 0) {
        if (happy) {
          at.set(pos.x - [0.34, 0.42, 0.24, 0.3][mood], [height + 0.16 + pump * 0.06 + hop, height * 0.55, height + 0.24 + hop, height * 0.96][mood], pos.z + [0.12, 0.2, 0.1, -0.06][mood]);
          if (mood === 1) free.copy(HANGING);
          else free.setFromEuler(euler.set(calm ? 0.8 : 0.1, Math.PI, calm ? 0.25 : 0.45 - mood * 0.2));
        } else {
          at.set(pos.x - [0.24, 0.3, 0.34][mood], height * [0.36, 0.42, 0.4][mood], pos.z + [0.42, 0.05, 0.12][mood]);
          free.copy(HANGING);
        }
        paddle.group.position.lerp(at, held);
        paddle.group.quaternion.slerp(free, held);
      }
      pole.set(-0.7 + side * 0.25, -0.9, -0.4);
      rig.hold('right', paddle.group, paddle.offset, pole, 1.4);

      // Tay trái giữ thăng bằng, giơ lên khi ăn mừng.
      // Kéo vợt thuận tay thì tay trái chỉ về phía bóng; vung xong thì thu về ngực.
      left.position.set(pos.x + 0.24 + coil * 0.3 + deep * 0.08, height * (0.57 + over * pull * 0.35) + pull * 0.1 - deep * 0.12, pos.z + 0.4 - stride * 1.4 - swing * 0.12);
      left.quaternion.copy(RELAXED_FACING);
      // Chờ giao thì tay trái nâng bóng.
      offer += ((v.offer ? 1 : 0) - offer) * (1 - Math.exp(-dt * 12));
      if (offer > 0.001) {
        if (v.offer) palm.set(ball.x, ball.y - 0.07, ball.z - 0.045);
        left.position.lerp(palm, offer);
        left.quaternion.slerp(OFFER_FACING, offer);
      }
      if (held > 0) {
        if (happy) goal.set(pos.x + [0.38, 0.2, 0.3, 0.27][mood], [height * 1.08 + hop - pump * 0.05, height * (0.72 + pump * 0.05), height * 0.5, height * 0.45][mood], pos.z + [0.1, 0.38, 0.12, 0.05][mood]);
        else goal.set(pos.x + [0.2, 0.13, 0.3][mood], height * [0.38, 1.0, 0.42][mood], pos.z + [0.4, 0.08, 0.1][mood]);
        left.position.lerp(goal, held);
        const [upX, upZ] = happy ? [[0.1, -0.2], [0.5, 0], [2.7, 0], [2.9, 0]][mood] : [[2.4, 0], [0.4, 0.9], [2.8, 0]][mood];
        left.quaternion.slerp(free.setFromEuler(euler.set(upX, 0, upZ)), held);
      }
      posed += ((v.pose ? 1 : 0) - posed) * (1 - Math.exp(-dt * 11));
      phone.visible = v.pose === 'phone' && posed > 0.5;
      if (posed > 0.01) {
        const tap = v.pose === 'phone' ? Math.sin(time * 14) * 0.006 : 0;
        goal.set(pos.x + (v.pose === 'phone' ? 0.1 : 0.02), height * (v.pose === 'phone' ? 0.76 : 0.79) + tap, pos.z + 0.34);
        left.position.lerp(goal, posed);
        left.quaternion.slerp(v.pose === 'phone' ? PHONE_FACING : SIGN_FACING, posed);
        phone.position.copy(left.position).add(PHONE_AT);
        phone.quaternion.setFromEuler(euler.set(0.35, 0, 0));
      }
      pole.set(0.8, -0.7, -0.35);
      rig.hold('left', left, 0, pole, 1.25);
      if (back) root.rotation.y = Math.PI;
    },
  };
}
