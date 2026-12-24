import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { canvasTexture, createArena, SUN } from './arena.ts';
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

/** Tắt tăng tốc phần cứng thì trình duyệt vẽ 3D bằng CPU, rất chậm. */
function drawsByCpu() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl!.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return /swiftshader|llvmpipe|basic render|software/i.test(name);
}

export async function createScene(canvas: HTMLCanvasElement) {
  const software = drawsByCpu();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !software, stencil: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fa3a8);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
  const arena = await createArena(scene, renderer);

  // Nắng và ánh trời đúng như lúc nướng cảnh, nên nhân vật đứng vào là ăn khớp.
  const haze = new THREE.HemisphereLight(new THREE.Color(0.45, 0.82, 1.48), new THREE.Color(0.64, 1.06, 1.45)); // thay ánh sáng môi trường ở nấc thấp
  const sun = new THREE.DirectionalLight(SUN.color, SUN.power);
  sun.position.copy(SUN.dir).multiplyScalar(16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 32 });
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  scene.add(haze, sun);
  // Mặt sân đã có sẵn bóng cây và bóng lưới, lớp này chỉ nhận thêm bóng người.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 24).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: new THREE.Color(0.01, 0.03, 0.07), opacity: 0.78, depthWrite: false }));
  floor.position.y = 0.006;
  floor.receiveShadow = true;
  scene.add(floor);

  const effects = createEffects(scene);
  // Bóng pickleball: vỏ nhựa vàng chanh có 40 lỗ.
  const holes = canvasTexture(512, 256, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#4c5a10';
    for (let i = 0; i < 40; i++) {
      const lat = Math.asin(1 - (2 * i + 1) / 40);
      c.beginPath();
      c.ellipse(((i * 0.618) % 1) * 512, 128 - (lat / Math.PI) * 256, Math.min(90, 11 / Math.cos(lat)), 11, 0, 0, 7);
      c.fill();
    }
  });
  // transparent để bóng vẽ sau cành cây sát máy quay, lúc nào cũng thấy bóng.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshBasicMaterial({ map: holes, color: new THREE.Color(0.95, 1.25, 0.07), transparent: true }));
  ball.renderOrder = 5;
  // Viền tối quanh bóng, để bóng không chìm vào nền sáng.
  const outline = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0x141826, side: THREE.BackSide, transparent: true }));
  outline.renderOrder = 4;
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.14, 0.5, 1.1);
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
    camera.fov = clamp(100 / camera.aspect, 52, 78);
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
    haze.intensity = shadows ? 0 : 1; // vật liệu rẻ không nhận sáng từ môi trường nên bù bằng đèn này
    sun.castShadow = floor.visible = shadows;
    for (const p of people) p.setCheap(!shadows);
    resize();
  }
  addEventListener('resize', resize);
  if (software) arena.lightTextures();
  setLevel(software ? 0 : START_LEVEL);

  // Màn hình chọn độ khó: máy quay hạ thấp, nhìn trọn tòa nhà, sân nằm bên phải bảng chữ.
  const eye = new THREE.Vector3(0, 3.3, 13);
  const look = new THREE.Vector3(-4.6, 2.7, -2.6);
  const goal = new THREE.Vector3();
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
      ball.rotation.x += (w.ball.vel.z / BALL_R) * dt * 0.25; // lăn chậm hơn thật để mắt kịp thấy lỗ bóng
      ball.rotation.z -= (w.ball.vel.x / BALL_R) * dt * 0.25;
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
      reach.visible = g.state !== 'menu';
      reach.position.set(me.pos.x, 0.018, me.pos.z);
      reach.scale.setScalar(C.reach);
      reach.material.color.set(now ? 0x6dff4a : 0xffffff);
      reach.material.opacity = now ? 1 : 0.45;
      kitchenLine.visible = inKitchen(me);

      const t = performance.now();
      const menu = g.state === 'menu';
      const k = 1 - Math.exp(-dt * (menu ? 1.5 : 7));
      if (menu) goal.set(Math.sin(t * 0.00016) * 0.9, 3.3, 13);
      else goal.set(me.pos.x * 0.72, 4.2, Math.max(me.pos.z, 3.2) + 5.4);
      eye.lerp(goal, k);
      if (menu) goal.set(eye.x - 4.6, 2.7, eye.z - 15.6);
      else goal.set(eye.x * 0.8, 0, eye.z - 15.7);
      look.lerp(goal, k);
      camera.position.set(eye.x + Math.sin(t * 0.09) * shake * 0.02, eye.y + Math.cos(t * 0.11) * shake * 0.02, eye.z);
      camera.lookAt(look);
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
