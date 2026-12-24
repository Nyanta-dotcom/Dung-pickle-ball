import * as THREE from 'three';
import { BALL_R, C, SERVE, TOSS_TIME } from './constants.ts';
import { clamp, lerp, sign, type Side } from './physics.ts';
import type { Game } from './rules.ts';

const FOLLOW = 0.45; // giây vung theo sau khi chạm bóng
const FAR = 9; // "còn lâu mới chạm bóng"

const smooth = (t: number) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/**
 * Động tác đánh bóng của một bên, chỉ để vẽ. Chung cho người chơi và máy: cả hai cầm vợt tay phải.
 * Bóng thấp: đầu vợt chúc xuống, đẩy từ dưới lên bằng vai. Bóng ngang hông: vợt nằm ngang. Bóng trên đầu: vợt dựng, đập xuống.
 * Hướng trong file này theo người đánh: phải, lên, trước.
 */
export function createStroke(me: Side) {
  const dir = sign(me);
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), me === 0 ? 0 : Math.PI);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const contact = new THREE.Vector3();
  const nudge = new THREE.Vector3();
  let seenHit = 0;
  let sinceHit = FAR;
  let before = FAR;
  let strength = 1;
  let engaged = 0; // 0: thế chờ, 1: đang đánh

  const s = {
    side: 0.4, // 1: thuận tay, -1: trái tay
    pull: 0, // 0-1, đang kéo vợt ra sau
    swing: 0, // 0-1, đang vung theo
    serving: 0, // 0-1, tay trái đang nâng bóng
    height: 1, // độ cao sẽ chạm bóng
    over: 0, // 0-1, đang đập trên đầu
    at: new THREE.Vector3(), // tâm mặt vợt
    turn: new THREE.Quaternion(),
    palm: new THREE.Vector3(), // chỗ lòng bàn tay trái khi giao bóng

    update(g: Game, dt: number) {
      const w = g.world;
      const p = w.paddles[me].pos;
      const { pos: ball, vel } = w.ball;
      const plan = g.movers[me].contact;
      sinceHit += dt;
      if (w.hitId !== seenHit) {
        seenHit = w.hitId;
        if (w.lastHit === me) {
          sinceHit = 0;
          strength = clamp(Math.hypot(vel.x, vel.z) / 12, 0.4, 1.3);
        }
      }

      // Còn bao lâu thì bóng tới mặt vợt.
      const serving = g.state === 'serve' && g.server === me;
      const incoming = w.live && w.lastHit !== me && plan !== null;
      let left = FAR;
      if (serving) left = TOSS_TIME - g.toss;
      else if (incoming) {
        left = ((p.z - ball.z) * dir) / Math.max(1, Math.abs(vel.z));
        if (w.bounced === 0 && !plan.volley) left += 0.12;
        if (left <= 0 && before > 0) sinceHit = 0; // hụt bóng thì tay vẫn vung
      }
      before = left;
      const following = sinceHit < FOLLOW;
      const active = serving || following || (incoming && left < 0.95);

      // Chọn thuận tay hay trái tay theo bên bóng tới, đã vung thì không đổi nữa.
      const committed = following || left < 0.2;
      let side = s.side >= 0 ? 1 : -1;
      if (serving) side = 1;
      else if (!committed && incoming) side = (plan.x - w.bodies[me].x) * dir > (side > 0 ? -0.05 : 0.08) ? 1 : -1;
      s.side += ((active ? side : 0.35) - s.side) * ease(dt, active ? 13 : 6);
      engaged += ((active ? 1 : 0) - engaged) * ease(dt, 9);
      if (!following) s.height += ((serving ? SERVE.y : incoming ? plan.y : 1) - s.height) * ease(dt, 9);
      const over = clamp((s.height - C.smashY + 0.15) / 0.35, 0, 1);
      s.over += (over * (active ? 1 : 0) - s.over) * ease(dt, 10);

      s.pull = left > 0 && left < FAR ? smooth((0.7 - left) / 0.4) * Math.sin(clamp(left / 0.2, 0, 1) * (Math.PI / 2)) : 0;
      s.swing = following ? Math.sin(Math.PI * Math.pow(sinceHit / FOLLOW, 0.75)) * strength : 0;

      // Dời mặt vợt cho trúng giữa quả bóng, rồi trả về chỗ vợt thật.
      if (serving) contact.set(ball.x, SERVE.y, ball.z);
      else contact.set(ball.x + vel.x * left, ball.y + vel.y * left - (C.gravity * left * left) / 2, p.z);
      const near = serving || (left > 0 && left < 0.16 && Math.hypot(contact.x - p.x, contact.y - p.y) < 0.27);
      if (near) nudge.lerp(contact.sub(p as THREE.Vector3), left < 0.12 ? Math.max(ease(dt, 30), 1 - left / 0.12) : ease(dt, 8));
      else nudge.multiplyScalar(1 - ease(dt, following ? 5 : 9));

      const fore = (s.side + 1) / 2;
      const back = 1 - fore;
      const { over: high } = s;
      const swing = s.swing * (me === 0 ? 0.65 : 1); // nhìn từ mắt thì vung theo ngắn hơn, để tay không che sân
      const pull = s.pull * (me === 0 ? 0.6 : 1); // nhìn từ mắt thì kéo ngắn hơn, để vợt không ra khỏi màn hình
      const ground = 1 - high;
      const right = ground * (fore * (pull * 0.14 - swing * 0.3) + back * (-pull * 0.1 + swing * 0.28)) - high * swing * 0.12 + s.serving * 0.2; // cầm bóng chờ giao thì vợt né tay trái
      const up = ground * (-pull * 0.12 + swing * 0.38) + high * (pull * 0.05 - swing * 0.5);
      const front = ground * (fore * (swing * 0.32 - pull * 0.42) + back * (swing * 0.3 - pull * 0.26)) + high * (swing * 0.32 - pull * 0.22);
      const rest = 1 - engaged;
      s.at.set(p.x + nudge.x + right * dir, p.y + nudge.y + up + rest * 0.1, p.z + nudge.z - front * dir);

      // Đầu vợt: dựng khi chờ và khi đập, nằm ngang rồi chúc xuống khi bóng thấp.
      const low = clamp((1.15 - s.height) / 0.6, 0, 1);
      const roll = lerp(-0.45, lerp(lerp(-1.15, -2.05, low), -0.12, high), engaged);
      // yaw 0: lòng bàn tay hướng tới trước; yaw PI: mu bàn tay hướng tới trước. Bóng thấp thì mặt vợt hơi ngửa.
      const face = lerp(-0.12, lerp(0.1, 0.26, low), engaged) * ground + high * (pull * 0.9 - swing * 1.15);
      euler.set(
        s.side * face,
        back * Math.PI + ground * (fore * (swing * 0.8 - pull * 0.6) + back * (pull * 0.45 - swing * 0.6)),
        roll + ground * engaged * swing * 0.9,
      );
      s.turn.setFromEuler(euler).premultiply(flip);

      // Tay trái nâng bóng rồi buông ra.
      const holding = serving && g.toss < 0.08;
      s.serving += ((holding ? 1 : 0) - s.serving) * ease(dt, holding ? 12 : 7);
      if (holding) s.palm.set(ball.x, ball.y - BALL_R - 0.018, ball.z - 0.045 * dir);
    },
  };
  return s;
}
