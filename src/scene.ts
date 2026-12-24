import * as THREE from 'three';
import { BALL_R, C, COURT } from './constants.ts';
import { clamp, inCourt, netTop, predictLanding, sign, type GameEvent, type Point, type Side } from './physics.ts';
import { canHit, inKitchen, type Intent, type Player } from './player.ts';
import type { Game } from './rules.ts';

const LINE = 0.05;
const SWING = 0.28; // giây
const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const flat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

function box(parent: THREE.Object3D, m: THREE.Material, size: [number, number, number], at: [number, number, number]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}
/** Tấm phẳng nằm trên sân. */
function patch<M extends THREE.Material>(parent: THREE.Object3D, m: M, w: number, l: number, x: number, z: number, y: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function ground(parent: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.MeshBasicMaterial, y: number) {
  const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), m);
  mesh.position.y = y;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}

function buildCourt(scene: THREE.Scene) {
  const { halfW: w, halfL: l, kitchen: k } = COURT;
  patch(scene, mat('#4f9b63'), 60, 60, 0, 0, -0.02);
  patch(scene, mat('#2f7f86'), 13, 21, 0, 0, -0.01);
  patch(scene, mat('#2c62b4'), w * 2, l * 2, 0, 0, 0);
  patch(scene, mat('#e0743f'), w * 2, k * 2, 0, 0, 0.003);
  const white = mat('#ffffff');
  for (const s of [-1, 1]) {
    patch(scene, white, LINE, l * 2, s * (w - LINE / 2), 0, 0.007);
    patch(scene, white, w * 2, LINE, 0, s * (l - LINE / 2), 0.007);
    patch(scene, white, LINE, l - k, 0, (s * (l + k)) / 2, 0.007);
  }
  // Vạch kitchen thuộc về kitchen. Mỗi bên một vạch riêng để sáng lên riêng.
  const kitchenLines = [1, -1].map((s) => patch(scene, new THREE.MeshBasicMaterial({ color: '#ffffff' }), w * 2, LINE * 1.4, 0, s * (k - LINE * 0.7), 0.008));

  // Lưới võng nhẹ: mép giữa thấp hơn hai biên.
  const net = new THREE.PlaneGeometry(COURT.netHalfW * 2, 1, 40, 14);
  const band = new THREE.PlaneGeometry(COURT.netHalfW * 2, 1, 40, 1);
  const p = net.attributes.position;

  for (let i = 0; i < p.count; i++) p.setY(i, (p.getY(i) + 0.5) * netTop(p.getX(i)));
  const q = band.attributes.position;
  for (let i = 0; i < q.count; i++) q.setY(i, netTop(q.getX(i)) - (q.getY(i) < 0 ? 0.06 : 0));
  const back = new THREE.Mesh(net, flat('#0d1c26', 0.32));
  const mesh = new THREE.Mesh(net, new THREE.MeshBasicMaterial({ color: '#0b1820', wireframe: true, transparent: true, opacity: 0.4 }));
  scene.add(back, mesh, new THREE.Mesh(band, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })));
  const post = mat('#28333b');
  for (const s of [-1, 1]) box(scene, post, [0.07, 0.96, 0.07], [s * COURT.netHalfW, 0.48, 0]);

  // Hàng rào và cây bằng khối cho có chiều sâu.
  const fence = mat('#1f5a4a');
  box(scene, fence, [16, 1.3, 0.1], [0, 0.65, -11.5]);
  for (const s of [-1, 1]) box(scene, fence, [0.1, 1.3, 24], [s * 8, 0.65, 0]);
  const leaf = mat('#3c8f4c', { flatShading: true });
  const trunk = mat('#7a5638');
  for (let i = 0; i < 9; i++) {
    const x = -16 + i * 4;
    box(scene, trunk, [0.3, 1.8, 0.3], [x, 0.9, -15]);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 + (i % 3) * 0.3), leaf);
    crown.position.set(x, 2.8, -15);
    scene.add(crown);
  }
  return kitchenLines;
}

function buildPerson(scene: THREE.Scene, side: Side, shirt: string) {
  const root = new THREE.Group(); // mặt nhìn về -z
  root.rotation.y = side === 0 ? 0 : Math.PI;
  const skin = mat('#e8b58e');
  const dark = mat('#26344a');
  const legs = [-1, 1].map((s) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.12, 0.78, 0);
    box(leg, dark, [0.17, 0.36, 0.19], [0, -0.16, 0]);
    box(leg, skin, [0.12, 0.36, 0.13], [0, -0.5, 0]);
    box(leg, mat('#ffffff'), [0.15, 0.1, 0.28], [0, -0.73, -0.05]);
    root.add(leg);
    return leg;
  });
  const body = new THREE.Group();
  root.add(body);
  box(body, mat(shirt), [0.46, 0.56, 0.26], [0, 1.08, 0]);
  box(body, skin, [0.25, 0.27, 0.25], [0, 1.53, 0]);
  box(body, mat(shirt), [0.28, 0.09, 0.28], [0, 1.69, 0]);
  box(body, mat(shirt), [0.26, 0.03, 0.14], [0, 1.66, -0.19]);
  const paddle = new THREE.Group(); // gốc ở giữa mặt vợt
  box(paddle, mat(side === 0 ? '#ffcf33' : '#f04f5f'), [0.21, 0.26, 0.02], [0, 0, 0]);
  box(paddle, mat('#1b2229'), [0.035, 0.15, 0.035], [0, -0.2, 0]);
  root.add(paddle);
  scene.add(root);
  const shade = ground(scene, new THREE.CircleGeometry(0.36, 20), flat('#06141c', 0.35), 0.012);
  return { root, legs, body, paddle, shade, stride: 0, swing: SWING, hitAt: new THREE.Vector3() };
}
type Person = ReturnType<typeof buildPerson>;

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let ratio = Math.min(2, devicePixelRatio);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd0ee');
  scene.fog = new THREE.Fog('#9fd0ee', 22, 48);
  const sun = new THREE.DirectionalLight('#ffe7c4', 2.6);
  sun.position.set(5, 9, 6);
  scene.add(sun, new THREE.HemisphereLight('#dff1ff', '#5c7f63', 1.7));
  const kitchenLines = buildCourt(scene);
  const people = [buildPerson(scene, 0, '#f2f5f7'), buildPerson(scene, 1, '#d8433f')];

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffee2e' }));
  const rim = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.3, 16, 12), new THREE.MeshBasicMaterial({ color: '#3a3600', side: THREE.BackSide }));
  ball.add(rim);
  ball.scale.setScalar(1.4); // vẽ to hơn thật cho dễ nhìn
  scene.add(ball);
  const shade = ground(scene, new THREE.CircleGeometry(0.075, 20), flat('#020a10', 0.6), 0.02);
  const TRAIL = 18;
  const trail = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R * 0.8, 8, 6), flat('#fffbd0', 0.7), TRAIL);
  trail.frustumCulled = false;
  scene.add(trail);
  const past = Array.from({ length: TRAIL }, () => new THREE.Vector3(0, -1, 0));
  let head = 0;
  let steps = 0;

  const aim = ground(scene, new THREE.RingGeometry(0.2, 0.29, 32), flat('#ffffff', 1), 0.022);
  aim.add(new THREE.Mesh(new THREE.CircleGeometry(0.08, 16).rotateX(-Math.PI / 2), aim.material));
  aim.material.depthTest = false; // luôn thấy, kể cả khi nằm sau lưới
  const landing = ground(scene, new THREE.RingGeometry(0.16, 0.25, 32), flat('#ffee2e', 0.95), 0.021);
  const reach = ground(scene, new THREE.RingGeometry(0.965, 1, 64), flat('#ffffff', 0.4), 0.018);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  const eye = new THREE.Vector3(0, 5.6, 11.6);
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const spot = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const target = new THREE.Vector3();
  const screen = { x: 0, y: 0 };
  let landId = -1;
  let land: Point | null = null;

  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = clamp(50 * (1.5 / camera.aspect), 46, 75);
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  function drawPerson(g: Game, side: Side, dt: number) {
    const o: Person = people[side];
    const p: Player = g.world.players[side];
    const s = sign(side);
    const b = g.world.ball.pos;
    o.root.position.set(p.pos.x, 0, p.pos.z);
    o.shade.position.set(p.pos.x, 0.012, p.pos.z);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    o.stride += speed * dt * 4.2;
    const swing = Math.sin(o.stride) * Math.min(0.75, speed * 0.2);
    o.legs[0].rotation.x = swing;
    o.legs[1].rotation.x = -swing;
    o.body.position.y = -0.05 + Math.abs(swing) * 0.05;
    o.body.rotation.x = -0.1 - Math.min(0.12, speed * 0.02);

    // Vợt lơ lửng: thế chờ, kéo ra sau khi giữ nút, đón bóng, rồi vung theo.
    const local = target.set((b.x - p.pos.x) * s, b.y, (b.z - p.pos.z) * s);
    const right = local.x > -0.15 ? 1 : -1;
    const ready = canHit(g.world, side) || (p.shot && Math.hypot(local.x, local.z) < C.reach * 1.6);
    const pull = p.held > 0 ? Math.min(1, p.held * 2) : p.shot ? 0.35 : 0;
    o.swing = Math.min(SWING, o.swing + dt);
    const { position, rotation } = o.paddle;
    if (o.swing < SWING) {
      const t = o.swing / SWING;
      const { x, y, z } = o.hitAt;
      const side1 = x > -0.15 ? 1 : -1;
      position.set(x * (1 - t * 0.75), y + Math.sin(t * Math.PI * 0.5) * 0.35, z - Math.sin(t * Math.PI) * 0.5);
      rotation.set(-0.5 * t, side1 * t * 1.1, side1 * -0.9);
    } else {
      const k = 1 - Math.exp(-dt * 16);
      const far = Math.max(1, Math.hypot(local.x, local.z) / 0.95);
      if (ready) local.set(local.x / far, clamp(local.y, 0.25, 2), local.z / far + pull * 0.45);
      else local.set(0.34 * right + 0.1 * pull * right, 1.02, -0.36 + pull * 0.7);
      position.lerp(local, k);
      rotation.x += (0.15 + pull * 0.35 - rotation.x) * k;
      rotation.y += (-right * pull * 0.7 - rotation.y) * k;
      rotation.z += (-right * 0.7 - rotation.z) * k;
    }
  }

  return {
    camera,
    /** Điểm chuột đang chỉ trên mặt sân; chỉ lên trời thì trả về điểm xa nhất. */
    pick(mouse: { x: number; y: number }) {
      ray.setFromCamera(pointer.set(mouse.x, mouse.y), camera);
      if (!ray.ray.intersectPlane(floor, spot) || spot.z < -30) spot.copy(ray.ray.direction).multiplyScalar(COURT.halfL / Math.max(0.01, -ray.ray.direction.z));
      return spot;
    },
    /** Máy yếu thì giảm độ nét. Trả về false khi đã ở mức thấp nhất. */
    lighter() {
      if (ratio <= 0.6) return false;
      ratio = Math.max(0.6, ratio * 0.8);
      resize();
      return true;
    },
    /** Gọi sau mỗi bước mô phỏng. */
    note(g: Game, events: GameEvent[]) {
      if (++steps % 3 === 0) past[(head = (head + 1) % TRAIL)].copy(g.world.ball.pos);
      for (const e of events) {
        if (e.type === 'net') landId = -1;
        if (e.type !== 'hit') continue;
        const o = people[e.side];
        const p = g.world.players[e.side];
        const s = sign(e.side);
        const b = g.world.ball.pos;
        o.hitAt.set((b.x - p.pos.x) * s, b.y, (b.z - p.pos.z) * s);
        o.swing = 0;
      }
    },
    draw(g: Game, intent: Intent, dt: number) {
      const w = g.world;
      const me = w.players[0];
      drawPerson(g, 0, dt);
      drawPerson(g, 1, dt);

      ball.position.copy(w.ball.pos);
      shade.position.set(w.ball.pos.x, 0.02, w.ball.pos.z);
      shade.scale.setScalar(1 + w.ball.pos.y * 0.35);
      for (let i = 0; i < TRAIL; i++) {
        const at = past[(head - i + TRAIL) % TRAIL];
        const jump = i > 0 && at.distanceToSquared(past[(head - i + 1 + TRAIL) % TRAIL]) > 9; // bóng mới phát
        trail.setMatrixAt(i, matrix.makeScale(1 - i / TRAIL, 1 - i / TRAIL, 1 - i / TRAIL).setPosition(jump ? at.setY(-1) : at));
      }
      trail.instanceMatrix.needsUpdate = true;

      if (landId !== w.hitId) {
        landId = w.hitId;
        land = w.lastHit === 1 && w.bounces === 0 ? predictLanding(w.ball) : null;
      }
      landing.visible = w.live && w.bounces === 0 && land !== null && land.z > 0;
      if (landing.visible && land) {
        landing.position.set(land.x, 0.021, land.z);
        landing.material.color.set(inCourt(land.x, land.z) ? '#ffee2e' : '#ff4a3d');
      }
      aim.position.set(intent.aim.x, 0.022, intent.aim.z);

      const now = canHit(w, 0);
      reach.position.set(me.pos.x, 0.018, me.pos.z);
      reach.scale.setScalar(C.reach);
      reach.material.color.set(now ? '#7dff5a' : '#ffffff');
      reach.material.opacity = now ? 1 : 0.4;
      const inside = inKitchen(me);
      kitchenLines[0].material.color.set(inside ? '#fff200' : '#ffffff');
      kitchenLines[0].scale.z = inside ? 2.4 : 1;

      const k = 1 - Math.exp(-dt * 7);
      eye.x += (me.pos.x * 0.72 - eye.x) * k;
      eye.z += (Math.max(me.pos.z, 3.2) + 4.7 - eye.z) * k;
      camera.position.copy(eye);
      camera.lookAt(eye.x * 0.8, 0, eye.z - 9.6);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    },
    /** Vị trí ngang vai người chơi trên màn hình, để đặt thanh lực. */
    shoulder(p: Player) {
      target.set(p.pos.x, 1.4, p.pos.z).project(camera);
      screen.x = ((target.x + 1) / 2) * innerWidth;
      screen.y = ((1 - target.y) / 2) * innerHeight;
      return screen;
    },
  };
}
