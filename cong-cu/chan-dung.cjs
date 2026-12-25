/**
 * Chụp lại ảnh chân dung cho trang chọn nhân vật, chạy sau khi đổi LOOKS trong src/characters.ts.
 *
 *   npx vite --port 5198 &
 *   node cong-cu/chan-dung.cjs [ảnh soi kỹ.png] [góc quay, độ] [cao tới đâu: mặt | người]
 *
 * Cần playwright. Không có tham số thì ghi src/assets/chan-dung.webp.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const [out, angle = '0', part = 'mặt'] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(String(e)));
  await page.route('**/trong.html', (r) => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto('http://localhost:5198/trong.html');
  const uri = await page.evaluate(async ({ angle, whole, big }) => {
    const THREE = await import('/@id/three');
    const { createPerson, LOOKS } = await import('/src/characters.ts');
    const [w, h] = whole ? [300, 620] : big ? [420, 420] : [220, 220];
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(w * 2, h * 2);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xfff1dc, 3.4);
    key.position.set(-1.6, 2.2, 3);
    const rim = new THREE.DirectionalLight(0xbfdcff, 3);
    rim.position.set(2.5, 2, -2);
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x9a8f86, 2.6), key, rim);
    const person = await createPerson(LOOKS[0]);
    scene.add(person.root);
    if (!whole && !big) person.root.children[1].visible = false; // chân dung thì bỏ cây vợt
    const still = { x: 0, z: 0, vx: 0, vz: 0, ball: { x: 0, y: 1.6, z: 4 }, contact: null, left: 9, ready: false, charge: 0, hits: 0, force: 0, hitAt: { x: 0, y: 0, z: 0 }, serve: false, offer: false, over: false, happy: true, calm: true, mood: 0, pose: null };
    const camera = new THREE.PerspectiveCamera(whole ? 30 : 17, w / h, 0.1, 20);
    const sheet = Object.assign(document.createElement('canvas'), { width: w * LOOKS.length, height: h });
    const pen = sheet.getContext('2d');
    LOOKS.forEach((look, i) => {
      person.setLook(look);
      for (let k = 0; k < 40; k++) person.update(still, 0.05, false);
      person.root.updateMatrixWorld(true);
      const head = person.root.getObjectByName('head').getWorldPosition(new THREE.Vector3());
      const a = whole || big ? angle : -0.38;
      const far = whole ? 3.7 : big ? 1.75 : 1.4;
      const look2 = whole ? new THREE.Vector3(0, 0.88, 0) : head.clone().add(new THREE.Vector3(0, 0.035, 0));
      camera.position.set(look2.x + Math.sin(a) * far, look2.y + 0.04, look2.z + Math.cos(a) * far);
      camera.lookAt(look2);
      renderer.render(scene, camera);
      pen.drawImage(renderer.domElement, i * w, 0, w, h);
    });
    return sheet.toDataURL(big || whole ? 'image/png' : 'image/webp', 0.86);
  }, { angle: (Number(angle) * Math.PI) / 180, whole: part === 'người', big: !!out });
  fs.writeFileSync(out ?? 'src/assets/chan-dung.webp', Buffer.from(uri.split(',')[1], 'base64'));
  await browser.close();
})();
