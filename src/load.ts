import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const images = new THREE.TextureLoader();

/** Đọc thẳng từ data URI, không dùng fetch, để chạy được cả khi mở tệp bằng cách bấm đúp. */
export const parseGlb = (uri: string) =>
  loader.parseAsync(Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer, '');

export async function loadTexture(uri: string) {
  const map = await images.loadAsync(uri);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 4;
  return map;
}
