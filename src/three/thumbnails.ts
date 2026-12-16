import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addStudioLights, boxOf, disposeTree, frameBox, poseIdle, VIEW_DIR } from './studio';

// Renders any .glb into a square transparent PNG using ONE shared WebGL context.
//   • Each model is auto-framed from its own bounding box, so every picture has the same size and
//     margin and the model keeps its true proportions (no stretching).
//   • Renders happen one at a time and are cached, so a page with 9 animals needs 1 WebGL context
//     (browsers allow only ~16) and stays smooth on phones.
//   • In production builds the result is also kept in localStorage so repeat visits are instant.

const SIZE = 448;
const CACHE_VERSION = 'v1';
const loader = new GLTFLoader();
let renderer: THREE.WebGLRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();
const memory = new Map<string, Promise<string>>();

function getRenderer(): THREE.WebGLRenderer {
  if (renderer) return renderer;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

const storageKey = (url: string) => `paw-thumb:${CACHE_VERSION}:${url}`;

async function renderOnce(url: string): Promise<string> {
  const gltf = await loader.loadAsync(url);
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  addStudioLights(scene);
  poseIdle(gltf.scene, gltf.animations);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 500);
  frameBox(camera, boxOf(gltf.scene), VIEW_DIR, 0.88);
  const r = getRenderer();
  r.render(scene, camera);
  const png = r.domElement.toDataURL('image/png');
  disposeTree(gltf.scene);
  return png;
}

export function getModelThumbnail(url: string): Promise<string> {
  const hit = memory.get(url);
  if (hit) return hit;
  const p = new Promise<string>((resolve, reject) => {
    if (!import.meta.env.DEV) {
      try {
        const saved = localStorage.getItem(storageKey(url));
        if (saved) return resolve(saved);
      } catch { /* storage unavailable */ }
    }
    queue = queue.then(() =>
      renderOnce(url).then((png) => {
        if (!import.meta.env.DEV) {
          try { localStorage.setItem(storageKey(url), png); } catch { /* quota — fine */ }
        }
        resolve(png);
      }, reject),
    );
  });
  memory.set(url, p);
  p.catch(() => memory.delete(url)); // allow a later retry
  return p;
}
