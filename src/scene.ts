import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createArena } from './arena.ts';
import { createArms, createPaddle, createRival } from './characters.ts';
import { BALL_R, PADDLE_Y, REACH, RIVAL } from './constants.ts';
import { createEffects } from './effects.ts';
import { clamp, inCourt, isRipe, swingShot, type GameEvent } from './physics.ts';
import { createGovernor, LEVELS, START_LEVEL } from './quality.ts';
import { serveTarget, type Game, type Input } from './rules.ts';

/** Mắt người chơi, đi theo thân. low: bóng thấp thì khuỵu xuống chừng này. */
const EYE = { y: 1.55, behind: 0.42, pitch: 0.2, fov: 62, low: 0.36 };

export async function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(EYE.fov, 1, 0.05, 220);
  camera.rotation.order = 'YXZ';

  const arena = createArena(scene, renderer);
  // Ánh sáng môi trường lấy từ chính bầu trời, nên kim loại và da ăn màu đúng cảnh.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyOnly = new THREE.Scene();
  skyOnly.add(arena.sky);
  scene.environment = pmrem.fromScene(skyOnly, 0.02, 0.1, 200).texture;
  scene.environmentIntensity = 0.6;
  scene.add(arena.sky);
  pmrem.dispose();

  const haze = new THREE.HemisphereLight(0xcfe6ff, 0x9a8f7c);
  scene.add(haze);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sun.position.set(-6.4, 13, 6.8);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  const front = new THREE.DirectionalLight(0xffffff, 0.5); // từ phía người chơi, cho mặt đối thủ và tay khỏi tối
  front.position.set(1, 2.6, 5);
  const rim = new THREE.PointLight(0xffffff, 2.5, 4); // viền sau lưng đối thủ theo màu riêng
  scene.add(sun, sun.target, front, rim);

  const effects = createEffects(scene);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshBasicMaterial());
  // Viền tối quanh bóng, để bóng không chìm vào nền sáng.
  const outline = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0x141826, side: THREE.BackSide }));
  outline.scale.setScalar(1.18);
  ball.add(outline);
  scene.add(ball);
  const flat = (geometry: THREE.BufferGeometry, color: number, opacity: number, map: THREE.Texture | null = null) => {
    const material = new THREE.MeshBasicMaterial({ color, opacity, map, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
    scene.add(mesh);
    return mesh;
  };
  const shadow = flat(new THREE.CircleGeometry(BALL_R * 1.7, 24), 0x08101c, 0.6)
  const marker = flat(new THREE.RingGeometry(0.15, 0.2, 40), 0xffdf3f, 1);
  marker.visible = false;
  const reticle = flat(new THREE.PlaneGeometry(0.7, 0.7), 0xffffff, 0.95, reticleMap());
  const aimed = new THREE.Vector3(0, 0.02, -4);

  const plainBall = new THREE.Color(0.86, 1.15, 0.06);
  const ripeBall = new THREE.Color(3, 1.1, 0.05);

  const paddles = [createPaddle(0xe5262f), createPaddle(RIVAL.accent)];
  scene.add(...paddles.map((p) => p.group));
  const [arms, rival] = await Promise.all([createArms(paddles[0]), createRival(paddles[1])]);
  scene.add(arms.body, rival.body);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 1);
  // Phần phát sáng vốn mờ, tính ở nửa độ phân giải là đủ và nhẹ hơn nhiều.
  const bloomSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let level = START_LEVEL;
  let auto = true;
  let baseFov = EYE.fov;
  let time = 0;
  let showReticle = true;
  const eye = new THREE.Vector3(0, EYE.y, 7);
  let pitch = EYE.pitch;
  const govern = createGovernor();

  function resize() {
    const ratio = Math.min(devicePixelRatio, LEVELS[level].ratio);
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    // Màn hẹp thì mở góc nhìn để luôn thấy trọn bề ngang sân.
    const vertical = Math.tan(THREE.MathUtils.degToRad(EYE.fov / 2));
    baseFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(vertical, 0.5 / camera.aspect)));
    camera.fov = baseFov;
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
    rim.visible = shadows; // mỗi đèn đều làm mọi điểm ảnh tốn thêm
    resize();
  }
  addEventListener('resize', resize);

  // Tắt tăng tốc phần cứng thì trình duyệt vẽ 3D bằng CPU, rất chậm.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|basic render|software/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
  setLevel(software ? 0 : START_LEVEL);

  return {
    canvas: renderer.domElement,
    software,
    get level() {
      return level;
    },
    /** Người chơi tự chọn nấc thì thôi tự hạ. */
    chooseLevel(next: number) {
      auto = false;
      setLevel(next);
    },
    setReticle(on: boolean) {
      showReticle = on;
    },

    /**
     * events: sự kiện từ lần vẽ trước. dt: giây hình ảnh đã trôi. realDt: giây thật giữa hai khung, không giới hạn.
     */
    draw(g: Game, input: Input, events: GameEvent[], dt: number, realDt: number) {
      if (auto) {
        const next = govern(level, realDt);
        if (next !== level) setLevel(next);
      }
      time += dt;
      const { world: w } = g;
      const { pos } = w.ball;
      const me = w.paddles[0];
      const body = w.bodies[0];
      const plan = g.movers[0].contact;

      for (const e of events) effects.onEvent(e, pos);
      if (g.state === 'serve') effects.clear(pos);
      const shake = effects.update(pos, dt, g.state !== 'serve');

      ball.position.copy(pos);
      const close = body.z - pos.z < REACH.far + 1.4;
      const ripe = w.live && w.lastHit === 1 && w.bounced < 2 && close && isRipe(w);
      ball.material.color.copy(ripe ? ripeBall : plainBall);
      ball.scale.setScalar(ripe ? 1.25 : 1);
      shadow.position.set(pos.x, 0.016, pos.z);
      shadow.scale.setScalar(1 + pos.y * 0.35);

      // Vòng báo chỗ bóng sẽ nảy: vàng là trong sân, đỏ là ra ngoài (cứ để bóng đi).
      const land = w.lastHit === 1 && w.bounced === 0 && g.state === 'rally' ? plan?.land : null;
      marker.visible = !!land;
      if (land) {
        marker.position.set(land.x, 0.018, land.z);
        marker.material.color.set(inCourt(land.x, land.z) ? 0xffdf3f : 0xff4030);
      }

      // Tâm ngắm: chỗ bóng sẽ rơi nếu đánh ngay lúc này. Xanh lá là dink, trắng là đánh sâu, cam là đập.
      const serving = g.state === 'serve' && g.server === 0;
      reticle.visible = serving || (showReticle && g.state === 'rally' && w.lastHit === 1);
      const shot = serving ? { ...serveTarget(input), kind: 'drive' as const } : swingShot(me, 0, plan ?? me.pos, true);
      const ease = 1 - Math.exp(-dt * 16);
      aimed.x += (shot.x - aimed.x) * ease;
      aimed.z += (shot.z - aimed.z) * ease;
      reticle.position.copy(aimed);
      reticle.material.color.set(shot.kind === 'dink' ? 0x8dff9a : shot.kind === 'smash' ? 0xffb03a : 0xffffff);

      // Mắt đi theo thân, khuỵu xuống và nhìn theo khi bóng tới gần.
      const follow = 1 - Math.exp(-dt * 14);
      const menu = g.state === 'menu';
      const near = plan && w.live && w.lastHit === 1 ? clamp(1 - (plan.z - pos.z) / 5, 0, 1) : 0;
      const target = near ? plan!.y : PADDLE_Y.idle;
      const low = serving ? 0.8 : clamp((PADDLE_Y.idle - target) / 0.7, 0, 1) * near;
      const high = clamp((target - 1.3) / 0.8, 0, 1) * near;
      eye.x += ((menu ? Math.sin(time * 0.35) * 0.3 : body.x) - eye.x) * follow;
      eye.z += (body.z + EYE.behind - eye.z) * follow;
      eye.y += (EYE.y - low * EYE.low + Math.sin(time * 1.9) * 0.006 - eye.y) * (1 - Math.exp(-dt * 8));
      const atNet = clamp((5.5 - body.z) / 3, 0, 1);
      pitch += (EYE.pitch + atNet * 0.08 + low * 0.3 - high * 0.42 - pitch) * (1 - Math.exp(-dt * 7));
      const t = performance.now();
      camera.position.set(eye.x + Math.sin(t * 0.09) * shake * 0.02, eye.y + Math.cos(t * 0.11) * shake * 0.018, eye.z);
      camera.rotation.set(-pitch, eye.x * 0.03, -body.vx * 0.004);
      const fov = baseFov + shake * 2.5;
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      arms.update(g, dt, eye, baseFov);
      rival.update(g, dt);
      rim.color.set(RIVAL.accent);
      rim.position.set(rival.body.position.x, 1.9, rival.body.position.z - 0.9);
      arena.update(dt);

      if (LEVELS[level].glow) composer.render(dt);
      else renderer.render(scene, camera);
    },
  };
}

function reticleMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.translate(128, 128);
  c.strokeStyle = c.fillStyle = '#fff';
  c.lineWidth = 17;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.arc(0, 0, 78, 0.28, Math.PI / 2 - 0.28);
    c.stroke();
    c.fillRect(62, -9, 54, 18);
    c.rotate(Math.PI / 2);
  }
  c.beginPath();
  c.arc(0, 0, 18, 0, 7);
  c.fill();
  return new THREE.CanvasTexture(canvas);
}
