import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One static model placed in the world. `source` is the loaded glTF scene; it is read, never modified. */
export interface StaticPlacement {
  source: THREE.Object3D;
  x: number;
  y?: number;
  z: number;
  /** Radians about the vertical axis. */
  rotationY: number;
  /** Uniform scale only — models are never stretched. */
  scale: number;
}

const materialKey = (m: THREE.Material) => {
  const s = m as THREE.MeshStandardMaterial;
  return [s.color?.getHex(), s.metalness, s.roughness, s.emissive?.getHex(), s.emissiveIntensity, s.side, s.flatShading, s.transparent, s.opacity].join('|');
};

/**
 * Bakes many static placements into a handful of meshes — one per distinct material. The pack's models
 * are flat-coloured pieces, so a zoo with ~100 props would otherwise be ~300 draw calls; merged it is
 * about 30. Look and materials are unchanged (the original material objects are reused). Use it only for
 * things that never move: animals stay separate because they are animated.
 */
export function mergeStatic(placements: StaticPlacement[]): THREE.Group {
  const buckets = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[] }>();
  const place = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  const prepared = new Set<THREE.Object3D>();
  for (const p of placements) {
    if (!prepared.has(p.source)) { p.source.updateMatrixWorld(true); prepared.add(p.source); }
    place.compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), q.setFromAxisAngle(up, p.rotationY), new THREE.Vector3(p.scale, p.scale, p.scale));
    p.source.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const g = mesh.geometry.clone();
      // keep just what flat-coloured, textureless materials need, so every geometry has identical attributes
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.applyMatrix4(world.multiplyMatrices(place, mesh.matrixWorld));
      const key = materialKey(mesh.material);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material: mesh.material, geometries: [] }));
      b.geometries.push(g);
    });
  }

  const group = new THREE.Group();
  for (const { material, geometries } of buckets.values()) {
    const indexed = geometries.filter((g) => g.index).length;
    const same = indexed === 0 || indexed === geometries.length ? geometries : geometries.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(same);
    geometries.forEach((g) => g.dispose());
    if (merged) group.add(new THREE.Mesh(merged, material));
  }
  return group;
}

/** Frees the merged geometry (the shared materials belong to the loaded models and are left alone). */
export function disposeMerged(group: THREE.Group) {
  group.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); });
}
