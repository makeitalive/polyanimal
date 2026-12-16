import * as THREE from 'three';

/**
 * Shared "studio" used by the thumbnail renderer and the live viewer so an animal looks the same
 * everywhere. Lights are neutral (white) and tone-mapping is off, so the pack's pastel colours are
 * shown as authored — the models are never recoloured, stretched or re-materialled.
 */
export function addStudioLights(scene: THREE.Scene | THREE.Group) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xf3ebe0, 1.55);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(3.5, 6, 4.5);
  const fill = new THREE.DirectionalLight(0xfff4e6, 0.55);
  fill.position.set(-4, 2.5, 3);
  scene.add(hemi, key, fill);
  return { hemi, key, fill };
}

/** Pose the model on its Idle clip (frame 0) so thumbnails and framing use a natural stance. */
export function poseIdle(root: THREE.Object3D, animations: THREE.AnimationClip[]) {
  if (animations.length) {
    const clip = animations.find((a) => /idle/i.test(a.name)) ?? animations[0];
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.update(0);
  }
  root.updateMatrixWorld(true);
}

export function boxOf(root: THREE.Object3D): THREE.Box3 {
  return new THREE.Box3().setFromObject(root, true);
}

const corners = (b: THREE.Box3) => {
  const { min, max } = b;
  const pts: THREE.Vector3[] = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) pts.push(new THREE.Vector3(x, y, z));
  return pts;
};

/**
 * Finds a camera position along `dir` (from the box centre) that keeps the whole bounding box
 * inside the frame with `fill` of the view used, and re-centres the target so the animal sits
 * in the middle of the picture whatever its proportions (a long crocodile or a tall giraffe).
 */
export function frameBox(camera: THREE.PerspectiveCamera, box: THREE.Box3, dir: THREE.Vector3, fill = 0.86) {
  const pts = corners(box);
  const center = box.getCenter(new THREE.Vector3());
  const target = center.clone();
  const d = dir.clone().normalize();
  let distance = Math.max(0.5, box.getSize(new THREE.Vector3()).length());

  const project = (dist: number, tgt: THREE.Vector3) => {
    camera.position.copy(tgt).addScaledVector(d, dist);
    camera.lookAt(tgt);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, behind = false;
    for (const p of pts) {
      const c = p.clone().applyMatrix4(camera.matrixWorldInverse);
      if (c.z >= -0.01) behind = true;
      const n = p.clone().project(camera);
      minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x); minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y);
    }
    return { minX, maxX, minY, maxY, behind };
  };

  for (let pass = 0; pass < 3; pass++) {
    let lo = 0.2, hi = 400;
    for (let i = 0; i < 28; i++) {
      distance = (lo + hi) / 2;
      const r = project(distance, target);
      const extent = Math.max(Math.abs(r.minX), Math.abs(r.maxX), Math.abs(r.minY), Math.abs(r.maxY));
      if (r.behind || extent > fill) lo = distance; else hi = distance;
    }
    distance = hi;
    const r = project(distance, target);
    // shift the look-at point so the projected box is centred in the frame
    const cx = (r.minX + r.maxX) / 2;
    const cy = (r.minY + r.maxY) / 2;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    target.addScaledVector(right, cx * halfH * camera.aspect).addScaledVector(up, cy * halfH);
  }
  project(distance, target);
  return { distance, target, center, size: box.getSize(new THREE.Vector3()) };
}

/** Front-3/4 view from slightly above — animals face +Z in glTF (the pack's −Y forward). */
export const VIEW_DIR = new THREE.Vector3(0.62, 0.36, 1);

export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
      Object.values(x).forEach((v) => { if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose(); });
      x.dispose();
    });
  });
}
