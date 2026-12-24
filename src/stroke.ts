import * as THREE from 'three';
import { clamp, lerp, type Vec } from './physics.ts';

const FOLLOW = 0.45; // giây vung theo sau khi chạm bóng
const OVERHEAD = 1.35; // mét, bóng cao hơn mức này thì đập trên đầu

/** Những gì cần để vẽ một người, tính trong hệ tọa độ mà người đó nhìn về +z, tay phải ở phía -x. */
export type View = {
  x: number;
  z: number;
  vx: number;
  vz: number;
  ball: Vec;
  /** Chỗ sẽ chạm bóng và còn bao nhiêu giây; null khi không có bóng để đón. */
  contact: Vec | null;
  left: number;
  ready: boolean; // đang giữ nút hoặc cú đánh đang sẵn sàng
  charge: number; // 0-1, lực đang giữ
  hits: number; // tăng mỗi khi người này đánh trúng
  force: number; // m/s, tốc độ cú vừa đánh
  hitAt: Vec; // chỗ vừa chạm bóng
  offer: boolean; // tay trái đang nâng bóng chờ giao
  over: boolean; // pha bóng đã xong
  happy: boolean;
};

const smooth = (t: number) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/**
 * Động tác đánh bóng, chỉ để vẽ. Hai bên đều cầm vợt tay phải.
 * Bóng thấp: đầu vợt chúc xuống, đẩy từ dưới lên bằng vai. Bóng ngang hông: vợt nằm ngang. Bóng trên đầu: vợt dựng, đập xuống.
 */
export function createStroke() {
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const base = new THREE.Vector3(-0.3, 1.02, 0.5); // giữa mặt vợt so với thân, chưa kể động tác vung
  const [goal, spot] = [new THREE.Vector3(), new THREE.Vector3()];
  let hits = 0;
  let sinceHit = FOLLOW;
  let strength = 1;
  let engaged = 0; // 0: thế chờ, 1: đang đánh
  let draw = 0; // 0-1, đang kéo vợt ra sau

  const s = {
    side: 0.4, // 1: thuận tay, -1: trái tay
    pull: 0,
    swing: 0, // 0-1, đang vung theo
    height: 1, // độ cao sẽ chạm bóng
    over: 0, // 0-1, đang đập trên đầu
    at: new THREE.Vector3(), // tâm mặt vợt
    turn: new THREE.Quaternion(),

    update(v: View, dt: number) {
      sinceHit += dt;
      const hit = v.hits !== hits;
      if (hit) {
        hits = v.hits;
        sinceHit = 0;
        strength = clamp(v.force / 13, 0.4, 1.3);
      }
      const following = sinceHit < FOLLOW;
      const c = following ? null : v.contact;
      const active = following || v.ready || (c !== null && v.left < 0.8);

      // Chọn thuận tay hay trái tay theo bên bóng tới, sắp chạm thì không đổi nữa.
      let side = s.side >= 0 ? 1 : -1;
      if (c && v.left > 0.12) side = v.x - c.x > (side > 0 ? -0.05 : 0.08) ? 1 : -1;
      s.side += ((active ? side : 0.35) - s.side) * ease(dt, active ? 13 : 6);
      engaged += ((active ? 1 : 0) - engaged) * ease(dt, 9);
      if (!following) s.height += ((c?.y ?? 1) - s.height) * ease(dt, 9);
      const over = clamp((s.height - OVERHEAD + 0.15) / 0.35, 0, 1);
      s.over += (over * (active ? 1 : 0) - s.over) * ease(dt, 10);

      // Giữ nút thì kéo vợt ra sau, giữ lâu kéo càng xa; sát lúc chạm thì đưa vợt tới bóng.
      draw += ((v.ready ? 0.45 + v.charge * 0.55 : 0) - draw) * ease(dt, 14);
      const near = c ? smooth(1 - v.left / 0.16) : 0;
      s.pull = following ? 0 : draw * (1 - near);
      s.swing = following ? Math.sin(Math.PI * (sinceHit / FOLLOW) ** 0.75) * strength : 0;

      if (hit) base.set(v.hitAt.x - v.x, v.hitAt.y, v.hitAt.z - v.z);
      else if (!following) {
        goal.set(-0.3, 1.02, 0.5);
        // Chưa nhấn nút thì chỉ đưa vợt về phía bóng, không chạm.
        if (c && v.left < 0.8) goal.lerp(spot.set(c.x - v.x, c.y, c.z - v.z), v.ready ? 1 : 0.55);
        base.lerp(goal, ease(dt, lerp(9, 45, v.ready ? near : 0)));
      }

      const fore = (s.side + 1) / 2;
      const back = 1 - fore;
      const { over: high, pull, swing } = s;
      const ground = 1 - high;
      const right = ground * (fore * (pull * 0.14 - swing * 0.3) + back * (-pull * 0.1 + swing * 0.28)) - high * swing * 0.12;
      const up = ground * (-pull * 0.12 + swing * 0.38) + high * (pull * 0.05 - swing * 0.5);
      const front = ground * (fore * (swing * 0.32 - pull * 0.42) + back * (swing * 0.3 - pull * 0.26)) + high * (swing * 0.32 - pull * 0.22);
      s.at.set(v.x + base.x - right, base.y + up, v.z + base.z + front);

      // Đầu vợt: dựng khi chờ và khi đập, nằm ngang rồi chúc xuống khi bóng thấp.
      const low = clamp((1.15 - s.height) / 0.6, 0, 1);
      const roll = lerp(-0.45, lerp(lerp(-1.15, -2.05, low), -0.12, high), engaged);
      // yaw 0: lòng bàn tay hướng tới trước; yaw PI: mu bàn tay hướng tới trước. Bóng thấp thì mặt vợt hơi ngửa.
      const face = lerp(-0.12, lerp(0.1, 0.26, low), engaged) * ground + high * (pull * 0.9 - swing * 1.15);
      euler.set(s.side * face, back * Math.PI + ground * (fore * (swing * 0.8 - pull * 0.6) + back * (pull * 0.45 - swing * 0.6)), roll + ground * engaged * swing * 0.9);
      s.turn.setFromEuler(euler).premultiply(flip);
    },
  };
  return s;
}
