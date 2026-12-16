import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls, Sparkles, useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalDef, AnimalDisplay } from '@/types';
import { assetUrl } from '@/lib/assets';
import { COSMETIC_BY_ID, DECOR_BY_ID } from '@/config/cosmetics';
import { boxOf, frameBox, poseIdle, VIEW_DIR } from '@/three/studio';

interface Props {
  def: AnimalDef;
  display: AnimalDisplay;
  clipId: string;
  autoRotate: boolean;
  onLoaded: () => void;
  onInteract: () => void;
}

interface Frame { distance: number; target: THREE.Vector3; size: THREE.Vector3; center: THREE.Vector3 }

function Lights() {
  return (
    <>
      <hemisphereLight args={[0xffffff, 0xf3ebe0, 1.55]} />
      <directionalLight position={[3.5, 6, 4.5]} intensity={1.9} />
      <directionalLight position={[-4, 2.5, 3]} intensity={0.55} color={0xfff4e6} />
    </>
  );
}

/** A habitat prop from the same pack. Scaled uniformly (never stretched) and turned to face the animal. */
function DecorProp({ model, x, z, scale, rotation }: { model: string; x: number; z: number; scale: number; rotation: number }) {
  const gltf = useGLTF(assetUrl(model));
  const obj = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const faceCentre = Math.atan2(-x, -z) + THREE.MathUtils.degToRad(rotation);
  return <primitive object={obj} position={[x, 0, z]} rotation={[0, faceCentre, 0]} scale={scale} />;
}

function Scene({ def, display, clipId, autoRotate, onLoaded, onInteract }: Props) {
  const gltf = useGLTF(assetUrl(def.model!));
  const root = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const group = useRef<THREE.Group>(null!);
  const controls = useRef<ElementRef<typeof OrbitControls>>(null);
  const { actions } = useAnimations(gltf.animations, group);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const [frame, setFrame] = useState<Frame | null>(null);

  // Frame the animal from its own bounding box (so every animal fills the view equally).
  useLayoutEffect(() => {
    poseIdle(root, gltf.animations);
    const animalBox = boxOf(root);
    const animalSize = animalBox.getSize(new THREE.Vector3());
    // frame the animal AND its pedestal, so the whole display stage is always in view
    const pedR = Math.max(animalSize.x, animalSize.z) / 2 * 1.3 + 0.25;
    const stage = animalBox.clone().union(new THREE.Box3(new THREE.Vector3(-pedR, -0.14, -pedR), new THREE.Vector3(pedR, 0, pedR)));
    camera.aspect = size.width / Math.max(1, size.height);
    const f = frameBox(camera, stage, VIEW_DIR, 0.84);
    setFrame({ distance: f.distance, target: f.target.clone(), size: animalSize, center: f.center });
    if (controls.current) {
      controls.current.target.copy(f.target);
      controls.current.update();
    }
    onLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, size.width, size.height]);

  // Play the requested clip with a short cross-fade; fall back to the first clip the file has.
  useEffect(() => {
    const wanted = def.clips.find((c) => c.id === clipId)?.name;
    const action = (wanted && actions[wanted]) || actions[def.clips[0]?.name ?? ''] || Object.values(actions)[0];
    if (!action) return;
    action.reset().fadeIn(0.25).play();
    return () => { action.fadeOut(0.25); };
  }, [clipId, actions, def.clips]);

  const ped = COSMETIC_BY_ID[display.pedestal] ?? COSMETIC_BY_ID.stone;
  const effect = display.effect ? COSMETIC_BY_ID[display.effect] : null;
  const footprint = frame ? Math.max(frame.size.x, frame.size.z) / 2 : 1;
  const baseScale = frame ? THREE.MathUtils.clamp(Math.max(frame.size.x, frame.size.y, frame.size.z) / 2.4, 0.4, 1) : 1;
  const pedRadius = footprint * 1.3 + 0.25;

  return (
    <>
      <Lights />
      <group ref={group}><primitive object={root} /></group>

      {frame && (
        <>
          <mesh position={[0, -0.07, 0]}>
            <cylinderGeometry args={[pedRadius, pedRadius * 1.1, 0.14, 12]} />
            <meshStandardMaterial attach="material-0" color={ped.colors[1] ?? ped.colors[0]} flatShading />
            <meshStandardMaterial attach="material-1" color={ped.colors[0]} flatShading />
            <meshStandardMaterial attach="material-2" color={ped.colors[1] ?? ped.colors[0]} flatShading />
          </mesh>
          <ContactShadows position={[0, 0.005, 0]} opacity={0.32} scale={pedRadius * 3.2} blur={2.6} far={Math.max(1.5, frame.size.y)} resolution={256} />

          {display.decor.flatMap((packId) =>
            (DECOR_BY_ID[packId]?.pieces ?? []).map((p, i) => {
              const a = THREE.MathUtils.degToRad(p.angle);
              const r = p.radius * (footprint + 0.55) + pedRadius * 0.35;
              return (
                <Suspense key={`${packId}-${i}`} fallback={null}>
                  <DecorProp model={p.model} x={Math.cos(a) * r} z={Math.sin(a) * r} scale={baseScale * (p.scale ?? 1)} rotation={p.rotation ?? 0} />
                </Suspense>
              );
            }),
          )}

          {effect && (
            <Sparkles
              count={effect.id === 'snow' ? 70 : 38}
              scale={[pedRadius * 2.6, frame.size.y * 1.7 + 0.6, pedRadius * 2.6]}
              position={[0, frame.size.y * 0.7, 0]}
              size={effect.id === 'snow' ? 6 : 4}
              speed={effect.id === 'snow' ? 0.25 : 0.4}
              color={effect.colors[0]}
              opacity={0.95}
            />
          )}
        </>
      )}

      <OrbitControls
        ref={controls}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        autoRotate={autoRotate}
        autoRotateSpeed={1.1}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2 - 0.04}
        minDistance={frame ? frame.distance * 0.55 : 1}
        maxDistance={frame ? frame.distance * 1.9 : 30}
        onStart={onInteract}
      />
    </>
  );
}

export default function AnimalViewerCanvas(props: Props) {
  return (
    <Canvas
      flat
      dpr={[1, 1.75]}
      camera={{ fov: 26, near: 0.05, far: 500, position: [4, 3, 7] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      style={{ touchAction: 'pan-y' }}
    >
      <Suspense fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}
