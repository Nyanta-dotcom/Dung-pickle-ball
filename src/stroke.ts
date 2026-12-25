import * as THREE from 'three';
import { clamp, lerp, type Vec } from './physics.ts';

const FOLLOW = 0.5; // giây vung theo sau khi chạm bóng, rồi thu vợt về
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
  serve: boolean; // đang giao bóng
  offer: boolean; // tay trái đang nâng bóng chờ giao
  over: boolean; // pha bóng đã xong
  happy: boolean;
  calm: boolean; // đứng thoải mái, vác vợt trên vai, ở trang chủ
  mood: number; // chọn kiểu ăn mừng hay thất vọng, đổi sau mỗi pha
  pose: 'phone' | 'sign' | null; // tay trái đang cầm điện thoại, hay đang bắt ấn trước ngực
};

const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/**
 * Động tác đánh bóng, chỉ để vẽ. Hai bên đều cầm vợt tay phải.
 * Ba nhịp: xoay người kéo vợt ra sau, vung nhanh dần để chạm bóng đúng lúc nhanh nhất, rồi vung theo và thu về.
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
        strength = clamp((v.force - 3) / 12, 0.3, 1.25);
      }
      const following = sinceHit < FOLLOW;
      const c = following ? null : v.contact;
      const active = following || v.ready || v.serve || (c !== null && v.left < 0.8);

      // Chọn thuận tay hay trái tay theo bên bóng tới, sắp chạm thì không đổi nữa.
      let side = s.side >= 0 ? 1 : -1;
      if (v.serve) side = 1;
      else if (c && v.left > 0.12) side = v.x - c.x > (side > 0 ? -0.05 : 0.08) ? 1 : -1;
      s.side += ((active ? side : 0.35) - s.side) * ease(dt, active ? 13 : 6);
      engaged += ((active ? 1 : 0) - engaged) * ease(dt, 9);
      if (!following) s.height += ((c?.y ?? 1) - s.height) * ease(dt, 9);
      const over = clamp((s.height - OVERHEAD + 0.15) / 0.35, 0, 1);
      s.over += (over * (active ? 1 : 0) - s.over) * ease(dt, 10);

      // Thấy bóng tới là xoay người chuẩn bị; giữ nút càng lâu thì kéo vợt càng xa.
      const load = v.ready ? 0.62 + v.charge * 0.38 : v.serve ? 0.5 : c && v.left < 0.7 ? 0.45 : 0;
      draw += (load - draw) * ease(dt, 13);
      // Vợt nhanh dần tới lúc chạm bóng, nên quãng đường theo bình phương thời gian. Chưa bấm nút thì không vung.
      const go = c && v.ready ? clamp(1 - v.left / lerp(0.2, 0.14, v.charge), 0, 1) ** 2 : 0;
      s.pull = following ? 0 : draw * (1 - go);
      const t = sinceHit / FOLLOW;
      s.swing = following ? (t < 0.28 ? Math.sin((t / 0.28) * (Math.PI / 2)) : Math.cos(((t - 0.28) / 0.72) * (Math.PI / 2)) ** 2) * strength : 0;

      if (hit) base.set(v.hitAt.x - v.x, v.hitAt.y, v.hitAt.z - v.z);
      else if (!following) {
        goal.set(-0.3, 1.02, 0.5);
        if (v.serve) goal.set(-0.5, 0.72, 0.3);
        // Đưa vợt ngang tầm chỗ sẽ chạm bóng; phần kéo ra sau cộng thêm ở dưới.
        if (c && v.left < 0.8) goal.lerp(spot.set(c.x - v.x, c.y, c.z - v.z), v.ready ? 1 : 0.55);
        base.lerp(goal, ease(dt, v.ready ? lerp(16, 60, go) : 9));
      }

      const fore = (s.side + 1) / 2;
      const back = 1 - fore;
      const { over: high, pull, swing } = s;
      const ground = 1 - high;
      const out = clamp(0.55 + base.x, 0, 0.4); // bóng sát người thì kéo vợt vòng ra ngoài cho khỏi co tay
      const right = ground * (fore * (pull * (0.2 + out) - swing * 0.44) + back * (-pull * 0.08 + swing * 0.5)) + high * (pull * 0.06 - swing * 0.3);
      const up = ground * (-pull * 0.1 + swing * 0.34) - high * (pull * 0.12 + swing * 0.9);
      const front = ground * (fore * (swing * 0.3 - pull * 0.68) + back * (swing * 0.28 - pull * 0.4)) + high * (swing * 0.42 - pull * 0.42);
      s.at.set(v.x + base.x - right, base.y + up, v.z + base.z + front);

      // Đầu vợt: dựng khi chờ và khi đập, nằm ngang rồi chúc xuống khi bóng thấp.
      const low = clamp((1.15 - s.height) / 0.6, 0, 1);
      const roll = lerp(-0.45, lerp(lerp(-1.15, -2.05, low), -0.12, high), engaged);
      // yaw 0: lòng bàn tay hướng tới trước; yaw PI: mu bàn tay hướng tới trước. Bóng thấp thì mặt vợt hơi ngửa.
      const face = lerp(-0.12, lerp(0.1, 0.26, low), engaged) * ground + high * (pull * 1.1 - swing * 1.3);
      euler.set(s.side * face, back * Math.PI + ground * (fore * (swing * 1.1 - pull * 1.05) + back * (pull * 0.8 - swing * 0.95)), roll + ground * engaged * swing * 0.9);
      s.turn.setFromEuler(euler).premultiply(flip);
    },
  };
  return s;
}
