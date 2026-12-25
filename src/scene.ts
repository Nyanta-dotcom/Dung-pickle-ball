import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { canvasTexture, createArena, PEAK_ENV, SUN } from './arena.ts';
import { createPerson, type Look } from './characters.ts';
import { BALL_R, C, CAST, CHARGE, COURT, HIT_Y, ME, SERVE, SKILLS, STEP } from './constants.ts';
import { createEffects } from './effects.ts';
import { createMagic, OPEN_AT } from './magic.ts';
import { clamp, lerp, predictPath, sign, teamOf, type GameEvent, type Point, type Sample, type Side, type Vec } from './physics.ts';
import { atHand, behindFog, blind, canHit, gapTo, inKitchen, landsIn, outside, type Intent, type Player } from './player.ts';
import { createGovernor, LEVELS, START_LEVEL } from './quality.ts';
import { serveAim, type Game } from './rules.ts';
import { rewinds, sceneTime, skillOf } from './skills.ts';
import type { View } from './stroke.ts';

const BALL_SCALE = 1.4; // vẽ bóng to hơn thật cho dễ nhìn, và càng xa máy quay càng to thêm
/** Vẻ ngoài của từng nhân vật, cùng thứ tự với CAST trong constants.ts. */
const LOOKS: Look[] = [
  { shirt: '#dedcda', accent: 0x2fbf71, tie: false, cut: 'short', hair: new THREE.Color(2.4, 1.75, 1.35), pale: false, tee: 'rim' },
  { shirt: '#d6d6e0', accent: 0x3a6bff, tie: true, cut: 'crop', hair: new THREE.Color(1.25, 1.3, 1.5), pale: true, glasses: true, plump: 1 },
  { shirt: '#dfe0e2', accent: 0xe5262f, tie: false, cut: 'crop', hair: '#ffffff', pale: false, tee: 'plain', shoes: '#3a3a40', plump: -0.4 },
  { shirt: '#b9aee6', accent: 0x9b5cff, tie: false, cut: 'short', hair: '#ffffff', pale: true, glasses: true, chin: 1 },
  { shirt: '#d3d0de', accent: 0xffc928, tie: true, cut: 'hair', hair: '#ffffff', pale: true },
];
const OUT = 0xff4030; // màu dấu rơi khi bóng sẽ ra ngoài
const MATE = 0x9fd0ff; // màu dấu rơi khi bóng của đồng đội
/** Chỗ đứng ngoài trận theo số người đang đứng: một người, hai người, hay đủ hai đội (người chơi và đồng đội bên trái). */
const STAGE: Record<number, { x: number; z: number }[]> = {
  1: [{ x: 1.1, z: 7.2 }],
  2: [{ x: 0.55, z: 7.1 }, { x: 1.85, z: 7.1 }],
  4: [{ x: 0.45, z: 6 }, { x: 2.15, z: 6 }, { x: 1.15, z: 5.5 }, { x: 2.85, z: 5.5 }],
};
/** Quay ngược thời gian: tua lại pha bóng trong chừng này giây, xong trước khi cảnh hết một chút. */
const REWIND = { time: 1.35, rest: 0.25 };
const TAPE = 1500; // khung hình giữ lại để tua
const MOON = new THREE.Color(0.42, 0.5, 1); // ánh sáng trong lãnh địa
const makeView = (): View => ({
  x: 0, z: 0, vx: 0, vz: 0, ball: { x: 0, y: 0, z: 0 }, contact: null, left: 9, ready: false, charge: 0, hits: 0, force: 0, hitAt: { x: 0, y: 0, z: 0 }, serve: false, offer: false, over: false, happy: false, calm: false, mood: 0, pose: null,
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
  const magic = createMagic(scene);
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
  // Bóng khuất sau người thì vẫn hiện mờ xuyên qua.
  const ghost = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0xe4f23a, transparent: true, opacity: 0.55, depthFunc: THREE.GreaterDepth, depthWrite: false }));
  ghost.renderOrder = 6;
  ball.add(ghost);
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
  // Dấu ngắm màu cam viền tối: không lẫn với vạch trắng, chữ trên sân hay áo đối thủ.
  const aim = flat(new THREE.RingGeometry(0.2, 0.28, 40), 0xffffff, 1, 0.022);
  aim.add(new THREE.Mesh(new THREE.CircleGeometry(0.075, 20).rotateX(-Math.PI / 2), aim.material));
  const edge = new THREE.MeshBasicMaterial({ color: 0x141826, transparent: true, opacity: 0.8, depthTest: false });
  aim.add(new THREE.Mesh(new THREE.RingGeometry(0.17, 0.31, 40).rotateX(-Math.PI / 2), edge), new THREE.Mesh(new THREE.CircleGeometry(0.1, 20).rotateX(-Math.PI / 2), edge));
  // Hai dấu này luôn thấy, kể cả khi nằm sau lưới hay sau lưng người chơi.
  aim.material.depthTest = landing.material.depthTest = false;
  aim.children.forEach((c, i) => (c.renderOrder = i ? 2 : 3));
  aim.renderOrder = landing.renderOrder = 3;

  const worn = [ME, 0, 1, 2]; // mỗi người đang mang vẻ ngoài của nhân vật nào
  const people = await Promise.all(worn.map((c) => createPerson(LOOKS[c])));
  const views = people.map(makeView);
  let stage = [ME]; // những nhân vật đứng ở trang chủ và ở các màn chọn
  const chosenAt = people.map(() => -Infinity);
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
  let auto = true;
  function resize() {
    const ratio = Math.min(devicePixelRatio, LEVELS[level].ratio);
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = clamp(86 / camera.aspect, 46, 74);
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
          // Dùng chung màu để thay áo, thay tóc ở nấc nào cũng ăn theo.
          Object.assign(twin, { color, emissive });
          now.userData.twin = twin;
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
    sun.castShadow = floor.visible = shadows;
    for (const p of people) p.setCheap(!shadows);
    resize();
  }
  addEventListener('resize', resize);
  if (software) arena.lightTextures();
  setLevel(software ? 0 : START_LEVEL);

  const eye = new THREE.Vector3(0, 1.4, 10.3);
  const look = new THREE.Vector3(0, 1.7, -4);
  const goal = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const screen = { x: 0, y: 0 };
  let filming = false; // máy quay đang ở gần người ra chiêu
  let path: Sample[] = [];
  let pathId = -1;
  let pathAt = 0; // clock lúc tính path
  let age = 0; // giây từ lúc tính path
  /** Pha bóng đang chơi hoặc vừa xong, để tua ngược khi có người quay ra Rimuru. */
  let tape: { ball: Vec; at: Point[] }[] = [];
  let last: Game['state'] = 'menu';

  /** Cảnh tua ngược: người và bóng đi giật lùi theo cuốn băng. */
  function rewound(g: Game): Game {
    const { timer, world: w } = g;
    const gone = clamp((timer - (sceneTime(g) - REWIND.time - REWIND.rest)) / REWIND.time, 0, 1);
    const shot = tape[Math.floor((1 - gone) * (tape.length - 1))];
    if (!shot) return g;
    const still = { x: 0, y: 0, z: 0 };
    return { ...g, act: null, state: 'rally', world: { ...w, live: false, ball: { pos: shot.ball, vel: still }, players: w.players.map((p, i) => ({ ...p, pos: shot.at[i], vel: still, held: 0, shot: null })) } };
  }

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

  function drawPerson(g: Game, i: number, dt: number) {
    const w = g.world;
    const v = views[i];
    const still = { vx: 0, vz: 0, contact: null, left: 9, serve: false, ready: false, offer: false, charge: 0, pose: null };
    if (g.state === 'menu') {
      // Ngoài trận: đứng gần máy quay, quay mặt lại. Người vừa được chọn thì ra oai một chút.
      const entering = performance.now() - chosenAt[i] < 1300;
      Object.assign(v, STAGE[stage.length][i], still, { over: entering, happy: true, calm: !entering, mood: stage[i] });
      Object.assign(v.ball, { x: eye.x, y: eye.y, z: eye.z });
      people[i].setAwake(+(CAST[stage[i]].skill === 'puzzle'));
      people[i].update(v, dt, false);
      return;
    }
    const p = w.players[i];
    const side = teamOf(i);
    const skill = g.act?.by === i ? skillOf(g, i) : null;
    people[i].setAwake(skill === 'puzzle' ? clamp((g.timer - 0.3) / 0.8, 0, 1) : +(p.buff > 0));
    if (skill && g.timer < SKILLS[skill].close) {
      // Ra chiêu: quay mặt về máy quay, mỗi skill một dáng.
      const armed = skill === 'bark' || (skill === 'puzzle' && g.timer > 1.05) || (skill === 'fog' && g.timer > 0.4);
      Object.assign(v, { x: p.pos.x, z: p.pos.z }, still, { over: armed, happy: true, calm: !armed, mood: skill === 'bark' ? 1 : 2 });
      v.pose = skill === 'gacha' ? 'phone' : skill === 'domain' ? 'sign' : null;
      Object.assign(v.ball, { x: eye.x, y: eye.y, z: eye.z });
      people[i].update(v, dt, false);
      return;
    }
    v.pose = null;
    v.calm = false;
    const s = -sign(side);
    Object.assign(v, { x: p.pos.x * s, z: p.pos.z * s, vx: p.vel.x * s, vz: p.vel.z * s });
    turn(v.ball, w.ball.pos, side);
    const serving = g.state === 'serve' && w.server === i;
    const c = w.live && w.lastHit !== side && (w.hits > 1 || w.taker === i) ? findContact(p, side, w.hits <= 2) : null;
    const at = serving && g.toss ? w.ball.pos : c?.pos;
    v.contact = at ? turn(v.contact ?? { x: 0, y: 0, z: 0 }, at, side) : null;
    v.left = serving ? SERVE.toss - g.toss : c ? c.time - age : 9;
    v.serve = serving;
    v.ready = p.held > 0 || p.shot !== null || (serving && g.toss > 0);
    v.offer = serving && g.toss < SERVE.toss * 0.4;
    v.charge = serving && g.toss ? g.force : Math.min(1, p.shot?.power || p.held / CHARGE);
    v.over = (g.state === 'point' && g.timer > 0.3) || g.state === 'win' || g.state === 'lose';
    v.happy = g.loser !== side;
    v.mood = g.score[0] + g.score[1] * 2 + i;
    people[i].update(v, dt, side === 0);
  }

  return {
    software,
    /** Số bước chân từng người đã đặt xuống. */
    steps: (i: number) => people[i].steps,
    /** Bóng đang bay tới sẽ ra ngoài. */
    get out() {
      return landing.visible && landing.material.color.getHex() === OUT;
    },
    /** Những nhân vật đứng ngoài trận, theo thứ tự chỗ trong trận. Người mới đổi thì ra oai. */
    show(next: number[]) {
      if (next.length > 1) next.forEach((c, i) => c !== stage[i] && (chosenAt[i] = performance.now()));
      stage = next;
    },
    /** null: tự chọn nấc theo độ mượt. */
    setQuality(choice: number | null) {
      auto = choice === null;
      setLevel(choice ?? (software ? 0 : START_LEVEL));
    },
    /** Gọi sau mỗi bước mô phỏng. */
    note(g: Game, events: GameEvent[]) {
      for (const e of events) {
        effects.onEvent(e, g.world.ball.pos);
        if (e.type === 'net') pathId = -1;
        if (e.type !== 'hit') continue;
        const v = views[e.by];
        v.hits++;
        v.force = e.speed;
        turn(v.hitAt, g.world.ball.pos, e.side);
      }
    },
    /** dt: giây hình ảnh đã trôi. realDt: giây thật giữa hai khung, không giới hạn. */
    draw(g: Game, intent: Intent, dt: number, realDt: number) {
      const act = g.act && skillOf(g, g.act.by);
      const close = !!act && g.timer < SKILLS[act].close; // máy quay đang ở gần người ra chiêu
      const caught = act === 'domain' && g.timer > OPEN_AT + 0.6 ? [g.act!.by, g.act!.foe] : null;
      if (g.state === 'rally' && last === 'serve') tape = [];
      if (g.state === 'rally' || g.state === 'point') tape.length < TAPE && tape.push({ ball: { ...g.world.ball.pos }, at: g.world.players.map((p) => ({ ...p.pos })) });
      if (g.state !== 'skill') last = g.state;
      if (rewinds(g) && !close) g = rewound(g);
      const next = auto ? govern(level, realDt) : level;
      if (next !== level) setLevel(next);
      const cast = g.state === 'menu' ? stage : g.cast;
      people.forEach((p, i) => {
        p.root.visible = i < cast.length && (g.state === 'menu' || (caught ? caught.includes(i) : !outside(g.world, i)));
        if (p.root.visible && worn[i] !== cast[i]) p.setLook(LOOKS[(worn[i] = cast[i])]);
      });
      const w = g.world;
      const me = w.players[0];
      const { pos } = w.ball;

      if (pathId !== w.hitId) {
        pathId = w.hitId;
        path = predictPath(w.ball);
        pathAt = g.clock;
      }
      if (g.act) pathAt = g.clock - age / STEP; // bóng đứng yên trong lúc có người ra chiêu
      age = (g.clock - pathAt) * STEP;
      cast.forEach((_, i) => drawPerson(g, i, dt));
      magic.update(g, w.players.map((p) => p.pos), dt);
      const inCourt = g.state !== 'menu' && !close;
      const unseen = w.live && (blind(w, 0) || (act === 'fog' && teamOf(g.act!.by) === 1 && behindFog(w, 0))); // bóng còn trong sương
      const holding = g.state === 'serve' || g.state === 'menu' || !!act || unseen;
      if (holding) effects.clear(pos);
      const shake = Math.max(effects.update(pos, dt, !holding), act === 'bark' && close ? 0.9 : 0, act === 'domain' && close && g.timer > OPEN_AT ? 0.5 : 0);

      ball.position.copy(pos);
      ball.rotation.x += (w.ball.vel.z / BALL_R) * dt * 0.25; // lăn chậm hơn thật để mắt kịp thấy lỗ bóng
      ball.rotation.z -= (w.ball.vel.x / BALL_R) * dt * 0.25;
      const grow = clamp(eye.distanceTo(ball.position) / 9, 1, 1.75);
      ball.scale.setScalar(BALL_SCALE * grow);
      ball.visible = shadow.visible = inCourt && !unseen;
      ghost.visible = w.live; // bóng còn trên tay thì khuất là đúng
      shadow.position.set(pos.x, 0.022, pos.z);
      shadow.scale.setScalar(grow + pos.y * 0.35);

      // Chỗ bóng sẽ nảy bên người chơi: vàng là bóng của mình, xanh là của đồng đội, đỏ là ra ngoài (cứ để bóng đi).
      const fall = w.live && w.lastHit === 1 && w.bounces === 0 ? path.find((s) => s.bounces === 1) : null;
      const land = fall?.pos;
      landing.visible = !!land && land.z > 0 && inCourt && !unseen;
      if (land) {
        landing.scale.setScalar(1 + clamp(fall!.time - age, 0, 1) * 1.5); // vòng khép dần theo lúc bóng rơi
        landing.position.set(land.x, 0.02, land.z);
        landing.material.color.set(!landsIn(w, land.x, land.z) ? OUT : w.taker === 0 ? 0xffdf3f : MATE);
      }
      const target = g.state === 'serve' && w.server === 0 ? serveAim(w, intent.aim) : intent.aim;
      const watching = outside(w, 0); // mình đang bị để lại ngoài lãnh địa
      aim.visible = (g.state === 'serve' || g.state === 'rally' || g.state === 'point') && !watching;
      aim.position.set(target.x, 0.022, target.z);
      aim.scale.setScalar(clamp((eye.z - target.z) / 10, 1, 1.7)); // ở xa thì to hơn cho dễ thấy
      aim.material.color.set(target.z > -COURT.kitchen ? 0x8dff9a : 0xff9a2e); // xanh lá: đang ngắm vào kitchen
      const now = canHit(w, 0);
      reach.visible = inCourt && !watching;
      reach.position.set(me.pos.x, 0.018, me.pos.z);
      reach.scale.setScalar(C.reach);
      reach.material.color.set(now ? 0x6dff4a : 0xffffff);
      reach.material.opacity = now ? 1 : 0.45;
      kitchenLine.visible = inKitchen(me);

      const t = performance.now();
      const menu = g.state === 'menu';
      const star = close ? w.players[g.act!.by].pos : null;
      // Cắt cảnh thẳng tới người ra chiêu rồi cắt về chỗ cũ, người chơi khỏi mất phương hướng.
      const cut = !!star !== filming;
      filming = !!star;
      const k = cut ? 1 : 1 - Math.exp(-dt * (menu ? 4 : 7));
      // Trang chủ: máy quay thấp và gần, nhân vật ở nửa phải, tòa nhà phía sau.
      if (menu) goal.set(Math.sin(t * 0.0002) * 0.12, 1.4, stage.length > 1 ? 10.8 : 9.75);
      else if (star) goal.set(star.x + 0.35 - g.timer * 0.12, 1.42, star.z + 2.5 - g.timer * 0.16);
      else goal.set(me.pos.x * 0.8, 4, Math.max(me.pos.z, 3.2) + 5.1);
      eye.lerp(goal, k);
      if (menu) goal.set(eye.x * 0.4, 1.7, eye.z - 14);
      else if (star) goal.set(star.x, 1.32, star.z);
      // Nhìn chếch theo bóng, và ngước lên khi bóng bổng.
      else goal.set(eye.x * 0.8 + pos.x * (pos.z > 0 ? 0.29 : 0.18), Math.max(0, pos.y - 2.4) * (pos.z > -6 ? 1.1 : 0.66), eye.z - 14);
      look.lerp(goal, k);
      camera.position.set(eye.x + Math.sin(t * 0.09) * shake * 0.02, eye.y + Math.cos(t * 0.11) * shake * 0.02, eye.z);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      const night = magic.night;
      arena.campus.visible = !magic.sealed;
      sun.color.copy(SUN.color).lerp(MOON, night);
      sun.intensity = SUN.power * lerp(1, 0.62, night);
      scene.environmentIntensity = PEAK_ENV * lerp(1, 0.4, night);
      haze.intensity = LEVELS[level].shadows ? 0 : lerp(1, 0.5, night); // vật liệu rẻ không nhận sáng từ môi trường nên bù bằng đèn này
      if (arena.campus.visible) arena.update(dt);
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
