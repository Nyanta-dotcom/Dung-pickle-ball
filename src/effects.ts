import * as THREE from 'three';
import { BALL_R, SMASH_SPEED } from './constants.ts';
import { clamp, type GameEvent, type Vec } from './physics.ts';

const TRAIL = 54;
const PER_FRAME = 3; // điểm vệt mỗi khung, để vệt liền mạch khi bóng nhanh
const SPARKS = 90;
const RINGS = 5;

/** Vệt bóng, tia lửa, vòng nảy. Mọi thứ cấp phát một lần rồi dùng lại. */
export function createEffects(scene: THREE.Scene) {
  const glow = (geometry: THREE.BufferGeometry, count: number) => {
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.setColorAt(0, new THREE.Color());
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const trail = glow(new THREE.SphereGeometry(BALL_R, 10, 8), TRAIL);
  const sparks = glow(new THREE.SphereGeometry(0.011, 6, 5), SPARKS);
  const rings = glow(new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2), RINGS);

  const path = Array.from({ length: TRAIL }, () => new THREE.Vector3());
  const bits = Array.from({ length: SPARKS }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 }));
  const waves = Array.from({ length: RINGS }, () => ({ x: 0, z: 0, life: 0 }));
  const last = new THREE.Vector3();
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  let nextBit = 0;
  let nextWave = 0;
  let heat = 0;
  let shake = 0;

  function burst(at: Vec, count: number, force: number) {
    for (let i = 0; i < count; i++) {
      const bit = bits[nextBit++ % SPARKS];
      bit.pos.copy(at);
      // Chỉ là hình ảnh, không ảnh hưởng kết quả trận, nên không cần dùng hàm có seed.
      bit.vel.randomDirection().multiplyScalar(force * (0.4 + Math.random() * 0.6));
      bit.life = 1;
    }
  }

  return {
    clear(at: Vec) {
      last.copy(at);
      for (const p of path) p.copy(at);
    },
    onEvent(e: GameEvent, ball: Vec) {
      if (e.type === 'hit') {
        heat = clamp((e.speed - 9) / (SMASH_SPEED - 9), 0, 1);
        const smash = e.speed >= SMASH_SPEED;
        burst(ball, smash || e.perfect ? 34 : 8, smash || e.perfect ? 3.4 : 1.5);
        if (smash) shake = 1;
        else if (e.perfect) shake = 0.5;
      }
      if (e.type === 'bounce') Object.assign(waves[nextWave++ % RINGS], { x: ball.x, z: ball.z, life: 1 });
      if (e.type === 'net') burst(ball, 6, 0.8);
    },
    /** Trả về độ rung camera 0-1. */
    update(ball: Vec, dt: number, visible: boolean) {
      if (dt > 0) {
        for (let i = 1; i <= PER_FRAME; i++) path.push(path.shift()!.copy(last).lerp(ball, i / PER_FRAME));
        last.copy(ball);
      }
      trail.visible = visible;
      for (let i = 0; i < TRAIL; i++) {
        const k = (i + 1) / TRAIL;
        const size = k * (0.5 + heat * 0.4);
        trail.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(path[i]));
        // Nguội: xanh nhạt. Nóng: đuôi đỏ, đầu vàng.
        color.setRGB(1 + heat * 1.1, 1 + heat * (k * 0.5 - 0.6), 0.75 * (1 - heat) + 0.03);
        trail.setColorAt(i, color);
      }
      bits.forEach((bit, i) => {
        bit.life = Math.max(0, bit.life - dt * 2.6);
        bit.vel.y -= 5 * dt;
        bit.pos.addScaledVector(bit.vel, dt);
        sparks.setMatrixAt(i, matrix.makeScale(bit.life, bit.life, bit.life).setPosition(bit.pos));
        sparks.setColorAt(i, color.setRGB(2.2, 0.5 + bit.life * 0.7, 0.12));
      });
      waves.forEach((wave, i) => {
        wave.life = Math.max(0, wave.life - dt * 3.2);
        const size = wave.life ? 0.06 + (1 - wave.life) * 0.24 : 0;
        rings.setMatrixAt(i, matrix.makeScale(size, 1, size).setPosition(wave.x, 0.016, wave.z));
        rings.setColorAt(i, color.setRGB(1, 1.6, 2).multiplyScalar(wave.life));
      });
      for (const m of [trail, sparks, rings]) m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
      shake = Math.max(0, shake - dt * 4);
      return shake;
    },
  };
}
