import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createArena } from './arena.ts';
import { createPerson } from './characters.ts';
import { BALL_R, C, CHARGE, COURT, HIT_Y, SERVE } from './constants.ts';
import { createEffects } from './effects.ts';
import { clamp, predictPath, sign, type GameEvent, type Sample, type Side, type Vec } from './physics.ts';
import { atHand, canHit, gapTo, inKitchen, landsIn, type Intent, type Player } from './player.ts';
import { createGovernor, LEVELS, START_LEVEL } from './quality.ts';
import { serveAim, type Game } from './rules.ts';
import type { View } from './stroke.ts';

const BALL_SCALE = 1.4; // vẽ bóng to hơn thật cho dễ nhìn
const PEOPLE = [
  { shirt: '#5fb0ff', accent: 0xffc928 },
  { shirt: '#ffffff', accent: 0xe5262f },
];
const makeView = (): View => ({
  x: 0, z: 0, vx: 0, vz: 0, ball: { x: 0, y: 0, z: 0 }, contact: null, left: 9, ready: false, charge: 0, hits: 0, force: 0, hitAt: { x: 0, y: 0, z: 0 }, offer: false, over: false, happy: false,
});

export async function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
  const arena = createArena(scene, renderer);
  // Ánh sáng môi trường lấy từ chính bầu trời, nên da và vải ăn màu đúng cảnh.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyOnly = new THREE.Scene();
  skyOnly.add(arena.sky);
  scene.environment = pmrem.fromScene(skyOnly, 0.02, 0.1, 200).texture;
  scene.environmentIntensity = 0.6;
  scene.add(arena.sky);
  pmrem.dispose();

  const haze = new THREE.HemisphereLight(0xffe6c8, 0x9a8f7c);
  const sun = new THREE.DirectionalLight(0xffd59a, 2.7); // nắng chiều, thấp và vàng
  sun.position.set(-10.5, 9.5, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 32 });
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  const front = new THREE.DirectionalLight(0xffffff, 0.5); // từ phía người chơi, cho mặt đối thủ khỏi tối
  front.position.set(1, 2.6, 5);
  scene.add(haze, sun, front);

  const effects = createEffects(scene);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.86, 1.15, 0.06) }));
  // Viền tối quanh bóng, để bóng không chìm vào nền sáng.
  const outline = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0x141826, side: THREE.BackSide }));
  outline.scale.setScalar(1.22);
  ball.add(outline);
  ball.scale.setScalar(BALL_SCALE);
  scene.add(ball);
  const flat = (geometry: THREE.BufferGeometry, color: number, opacity: number, y: number) => {
    const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
    mesh.position.y = y;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  };
  const shadow = flat(new THREE.CircleGeometry(BALL_R * 2, 24), 0x08101c, 0.6, 0.022);
  const landing = flat(new THREE.RingGeometry(0.17, 0.25, 40), 0xffdf3f, 1, 0.02);
  const reach = flat(new THREE.RingGeometry(0.97, 1, 72), 0xffffff, 0.4, 0.018);
  const kitchenLine = flat(new THREE.PlaneGeometry(COURT.halfW * 2, 0.12), 0xfff200, 1, 0.017);
  kitchenLine.position.z = COURT.kitchen - 0.06;
  const aim = flat(new THREE.RingGeometry(0.2, 0.28, 40), 0xffffff, 1, 0.022);
  aim.add(new THREE.Mesh(new THREE.CircleGeometry(0.075, 20).rotateX(-Math.PI / 2), aim.material));
  aim.material.depthTest = false; // luôn thấy, kể cả khi nằm sau lưới
  aim.renderOrder = aim.children[0].renderOrder = 3;

  const people = await Promise.all(PEOPLE.map((p) => createPerson(p.shirt, p.accent)));
  const views = PEOPLE.map(makeView);
  scene.add(...people.map((p) => p.root));

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 1);
  // Phần phát sáng vốn mờ, tính ở nửa độ phân giải là đủ và nhẹ hơn nhiều.
  const bloomSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let level = START_LEVEL;
  const govern = createGovernor();
  function resize() {
    const ratio = Math.min(devicePixelRatio, LEVELS[level].ratio);
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = clamp(96 / camera.aspect, 50, 78);
    camera.updateProjectionMatrix();
  }
  /** Nấc thấp: thay mọi vật liệu vật lý bằng bản rẻ hơn. */
  const plainOf = new Map<THREE.Material, THREE.Material>();
  const fullOf = new Map<THREE.Material, THREE.Material>();
  function setPlain(plain: boolean) {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const now = o.material as THREE.Material;
      if (!plain) o.material = fullOf.get(now) ?? now;
      else if (now instanceof THREE.MeshStandardMaterial) {
        let twin = plainOf.get(now);
        if (!twin) {
          const { map, color, side, alphaTest, transparent, opacity, depthWrite, emissive, emissiveMap, emissiveIntensity } = now;
          twin = new THREE.MeshLambertMaterial({ map, color, side, alphaTest, transparent, opacity, depthWrite, emissive, emissiveMap, emissiveIntensity });
          plainOf.set(now, twin);
          fullOf.set(twin, now);
        }
        o.material = twin;
      }
    });
  }
  function setLevel(next: number) {
    level = next;
    const { samples, shadows } = LEVELS[level];
    for (const target of [composer.renderTarget1, composer.renderTarget2]) {
      target.samples = samples;
      target.dispose(); // cấp phát lại với số mẫu mới
    }
    setPlain(!shadows);
    haze.intensity = shadows ? 0.6 : 1.5; // vật liệu rẻ không nhận sáng từ bầu trời nên bù bằng đèn này
    sun.castShadow = shadows;
    resize();
  }
  addEventListener('resize', resize);
  // Tắt tăng tốc phần cứng thì trình duyệt vẽ 3D bằng CPU, rất chậm.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|basic render|software/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
  setLevel(software ? 0 : START_LEVEL);

  const eye = new THREE.Vector3(0, 4.5, 11.4);
  const spot = new THREE.Vector3();
  const screen = { x: 0, y: 0 };
  let path: Sample[] = [];
  let pathId = -1;
  let age = 0; // giây từ lúc tính path

  /** Đổi sang hệ tọa độ của người đó: bên người chơi thì xoay nửa vòng quanh giữa sân. */
  const turn = (to: Vec, v: Vec, side: Side) => Object.assign(to, { x: -v.x * sign(side), y: v.y, z: -v.z * sign(side) });

  /** Chỗ người này sẽ chạm bóng nếu cứ đứng đây, theo đúng cách player.ts chọn lúc vung. */
  function findContact(p: Player, side: Side, noVolley: boolean) {
    let before = Infinity;
    let last: Sample | null = null;
    for (const s of path) {
      if (noVolley && s.bounces === 0) continue;
      if (s.time < age || s.pos.z * sign(side) < 0 || s.bounces > 1) continue;
      const gap = gapTo(p, s.pos);
      const inside = gap < C.reach && s.pos.y > HIT_Y.min && s.pos.y < HIT_Y.max;
      if (inside && (gap >= before || atHand(p, side, s.pos))) return s;
      if (inside) last = s;
      before = gap;
    }
    return last;
  }

  function drawPerson(g: Game, side: Side, dt: number) {
    const w = g.world;
    const p = w.players[side];
    const v = views[side];
    const s = -sign(side);
    Object.assign(v, { x: p.pos.x * s, z: p.pos.z * s, vx: p.vel.x * s, vz: p.vel.z * s });
    turn(v.ball, w.ball.pos, side);
    const serving = g.state === 'serve' && w.server === side;
    const c = w.live && w.lastHit !== side ? findContact(p, side, w.hits <= 2) : null;
    const at = serving && g.toss ? w.ball.pos : c?.pos;
    v.contact = at ? turn(v.contact ?? { x: 0, y: 0, z: 0 }, at, side) : null;
    v.left = serving ? SERVE.toss - g.toss : c ? c.time - age : 9;
    v.ready = p.held > 0 || p.shot !== null || (serving && g.toss > 0);
    v.offer = serving && g.toss < SERVE.toss * 0.6;
    v.charge = Math.min(1, p.shot?.power || p.held / CHARGE);
    v.over = (g.state === 'point' && g.timer > 0.3) || g.state === 'win' || g.state === 'lose';
    v.happy = g.loser !== side;
    people[side].update(v, dt, side === 0);
  }

  return {
    software,
    /** Gọi sau mỗi bước mô phỏng. */
    note(g: Game, events: GameEvent[]) {
      for (const e of events) {
        effects.onEvent(e, g.world.ball.pos);
        if (e.type === 'net') pathId = -1;
        if (e.type !== 'hit') continue;
        const v = views[e.side];
        v.hits++;
        v.force = e.speed;
        turn(v.hitAt, g.world.ball.pos, e.side);
      }
    },
    /** dt: giây hình ảnh đã trôi. realDt: giây thật giữa hai khung, không giới hạn. */
    draw(g: Game, intent: Intent, dt: number, realDt: number) {
      const next = govern(level, realDt);
      if (next !== level) setLevel(next);
      const w = g.world;
      const me = w.players[0];
      const { pos } = w.ball;

      age += dt;
      if (pathId !== w.hitId) {
        pathId = w.hitId;
        path = predictPath(w.ball);
        age = 0;
      }
      drawPerson(g, 0, dt);
      drawPerson(g, 1, dt);
      const holding = g.state === 'serve' || g.state === 'menu';
      if (holding) effects.clear(pos);
      const shake = effects.update(pos, dt, !holding);

      ball.position.copy(pos);
      shadow.position.set(pos.x, 0.022, pos.z);
      shadow.scale.setScalar(1 + pos.y * 0.35);

      // Chỗ bóng sẽ nảy bên người chơi: vàng là trong sân, đỏ là ra ngoài (cứ để bóng đi).
      const land = w.live && w.lastHit === 1 && w.bounces === 0 ? path.find((s) => s.bounces === 1)?.pos : null;
      landing.visible = !!land && land.z > 0;
      if (land) {
        landing.position.set(land.x, 0.02, land.z);
        landing.material.color.set(landsIn(w, land.x, land.z) ? 0xffdf3f : 0xff4030);
      }
      const target = g.state === 'serve' && w.server === 0 ? serveAim(w, intent.aim) : intent.aim;
      aim.visible = g.state === 'serve' || g.state === 'rally' || g.state === 'point';
      aim.position.set(target.x, 0.022, target.z);
      aim.scale.setScalar(clamp((eye.z - target.z) / 10, 1, 1.7)); // ở xa thì to hơn cho dễ thấy
      aim.material.color.set(target.z > -COURT.kitchen ? 0x8dff9a : 0xffffff); // xanh lá: đang ngắm vào kitchen
      const now = canHit(w, 0);
      reach.position.set(me.pos.x, 0.018, me.pos.z);
      reach.scale.setScalar(C.reach);
      reach.material.color.set(now ? 0x6dff4a : 0xffffff);
      reach.material.opacity = now ? 1 : 0.45;
      kitchenLine.visible = inKitchen(me);

      const k = 1 - Math.exp(-dt * 7);
      eye.x += (me.pos.x * 0.72 - eye.x) * k;
      eye.z += (Math.max(me.pos.z, 3.2) + 4.5 - eye.z) * k;
      const t = performance.now();
      camera.position.set(eye.x + Math.sin(t * 0.09) * shake * 0.02, eye.y + Math.cos(t * 0.11) * shake * 0.02, eye.z);
      camera.lookAt(eye.x * 0.8, 0, eye.z - 11.8);
      camera.updateMatrixWorld();
      arena.update(dt);
      if (LEVELS[level].glow) composer.render(dt);
      else renderer.render(scene, camera);
    },
    /** Vị trí ngang vai người chơi trên màn hình, để đặt thanh lực. */
    shoulder(p: Player) {
      spot.set(p.pos.x, 1.4, p.pos.z).project(camera);
      screen.x = ((spot.x + 1) / 2) * innerWidth;
      screen.y = ((1 - spot.y) / 2) * innerHeight;
      return screen;
    },
  };
}
