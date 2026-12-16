import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ElementRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalDef, DecorPackDef } from '@/types';
import { assetUrl } from '@/lib/assets';
import { hashString, mulberry32 } from '@/lib/rng';
import {
  ACTIVITY_LABEL, angleDelta, behaviorsFor, headingTo, isFeedModel, pickWaypoint, placePack, planNext, propCircles, resolveCollisions,
  type Circle, type Placement, type Plan, type Vec2,
} from '@/lib/zoo';
import { ZOO_DECOR_PLOTS, ZOO_HALF, ZOO_HOMES, ZOO_SCENERY, ZOO_WALK_HALF, ZOO_WORLD } from '@/config/zoo';
import { disposeMerged, mergeStatic, type StaticPlacement } from '@/three/merge';
import { boxOf, frameBox, poseIdle } from '@/three/studio';

export interface ZooAnimalInfo { def: AnimalDef; level: number }

export interface ZooCanvasProps {
  animals: ZooAnimalInfo[];
  /** Habitat decoration packs to show (the ones the player owns and has switched on). */
  packs: DecorPackDef[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Called when an animal starts doing something new, with a short label like "Eating". */
  onStatus: (id: string, label: string) => void;
  onLoaded: () => void;
  /** Bump to put the camera back to its starting view. */
  resetSignal: number;
}

/** What the animals need to know about the habitat. Filled in once the props have loaded. */
interface World {
  ready: boolean;
  obstacles: Circle[];
  feedSpots: Circle[];
  animals: Map<string, Circle>;
  /** Solid circles and feeding spots, per group of props (scenery, decoration packs). */
  sets: Map<string, { obstacles: Circle[]; feeds: Circle[] }>;
}

function publish(world: World, id: string, set: { obstacles: Circle[]; feeds: Circle[] } | null) {
  if (set) world.sets.set(id, set); else world.sets.delete(id);
  const all = [...world.sets.values()];
  world.obstacles = all.flatMap((x) => x.obstacles);
  world.feedSpots = all.flatMap((x) => x.feeds);
  world.ready = world.sets.has('scenery');
}

// ───────────────────────────────── shared bits ─────────────────────────────────

function Lights() {
  return (
    <>
      <hemisphereLight args={[0xffffff, 0xf3ebe0, 1.55]} />
      <directionalLight position={[5, 9, 6]} intensity={1.9} />
      <directionalLight position={[-6, 4, 4]} intensity={0.55} color={0xfff4e6} />
    </>
  );
}

let blob: THREE.CanvasTexture | null = null;
/** A soft round shadow, drawn once and shared. */
function blobTexture() {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(20,40,30,0.55)');
    r.addColorStop(1, 'rgba(20,40,30,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    blob = new THREE.CanvasTexture(c);
  }
  return blob;
}

function BlobShadow({ x = 0, z = 0, sx, sz, opacity = 1 }: { x?: number; z?: number; sx: number; sz: number; opacity?: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.025, z]} scale={[sx, sz, 1]} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={blobTexture()} transparent depthWrite={false} opacity={opacity} toneMapped={false} />
    </mesh>
  );
}

// ───────────────────────────────── ground, fence and props ─────────────────────────────────

const rad = (deg: number) => (deg * Math.PI) / 180;

function Ground() {
  const { grass, path, fence, corner, gate } = ZOO_WORLD.models;
  const [g, p, f, c, gt] = useGLTF([assetUrl(grass), assetUrl(path), assetUrl(fence), assetUrl(corner), assetUrl(gate)]);
  const { tiles, tileSize, groundThickness, pathX, fenceInset } = ZOO_WORLD;

  // Static, so it is baked into a few draw calls (see mergeStatic).
  const merged = useMemo(() => {
    const out: StaticPlacement[] = [];
    const centres = Array.from({ length: tiles }, (_, i) => (i - (tiles - 1) / 2) * tileSize);
    const put = (source: THREE.Object3D, x: number, y: number, z: number, rotationY: number) => out.push({ source, x, y, z, rotationY, scale: 1 });
    for (const x of centres) for (const z of centres) put((x === pathX ? p : g).scene, x, -groundThickness, z, x === pathX ? Math.PI / 2 : 0);
    const edge = ZOO_HALF - fenceInset;
    for (const x of centres) {
      put(f.scene, x, 0, -edge, 0);
      put((x === pathX ? gt : f).scene, x, 0, edge, 0);
    }
    for (const z of centres) {
      put(f.scene, edge, 0, z, Math.PI / 2);
      put(f.scene, -edge, 0, z, Math.PI / 2);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(c.scene, sx * edge, 0, sz * edge, 0);
    return mergeStatic(out);
  }, [g, p, f, c, gt, tiles, tileSize, groundThickness, pathX, fenceInset]);
  useEffect(() => () => disposeMerged(merged), [merged]);

  return (
    <>
      <primitive object={merged} />
      {/* a soft shadow under the whole platform so it sits on the sky instead of floating */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -groundThickness - 0.02, 0]} scale={[ZOO_HALF * 3.1, ZOO_HALF * 3.1, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={blobTexture()} transparent depthWrite={false} opacity={0.5} toneMapped={false} />
      </mesh>
    </>
  );
}

/** Scenery and decoration-pack pieces. Also tells the animals where the solid things and feeding spots are. */
function PropSet({ id, placements, world }: { id: string; placements: Placement[]; world: MutableRefObject<World> }) {
  const urls = useMemo(() => [...new Set(placements.map((p) => assetUrl(p.model)))], [placements]);
  const gltfs = useGLTF(urls);

  const items = useMemo(() => {
    const byUrl = new Map(urls.map((u, i) => [u, gltfs[i]]));
    return placements.map((p) => {
      const src = byUrl.get(assetUrl(p.model))!.scene;
      const box = boxOf(src);
      const size = box.getSize(new THREE.Vector3());
      const lc = box.getCenter(new THREE.Vector3());
      const rotY = rad(p.rotation);
      // where the model's own centre ends up once it is scaled, turned and placed
      const centre: Vec2 = {
        x: p.x + (lc.x * Math.cos(rotY) + lc.z * Math.sin(rotY)) * p.scale,
        z: p.z + (-lc.x * Math.sin(rotY) + lc.z * Math.cos(rotY)) * p.scale,
      };
      const solid = size.y * p.scale > 0.5; // pools, grass tufts and the like can be walked over
      const circles = solid ? propCircles(centre, { x: size.x, z: size.z }, rotY, p.scale) : [];
      const feed: Circle | null = isFeedModel(p.model) ? { ...centre, r: (Math.max(size.x, size.z) * p.scale) / 2 } : null;
      return { src, p, rotY, circles, feed };
    });
  }, [placements, urls, gltfs]);

  const merged = useMemo(
    () => mergeStatic(items.map((i) => ({ source: i.src, x: i.p.x, z: i.p.z, rotationY: i.rotY, scale: i.p.scale }))),
    [items],
  );
  useEffect(() => () => disposeMerged(merged), [merged]);

  useLayoutEffect(() => {
    const w = world.current;
    publish(w, id, { obstacles: items.flatMap((i) => i.circles), feeds: items.flatMap((i) => (i.feed ? [i.feed] : [])) });
    return () => { if (w.sets.get(id)) publish(w, id, null); };
  }, [items, id, world]);

  return <primitive object={merged} />;
}

// ───────────────────────────────── the animals ─────────────────────────────────

type Task =
  | { kind: 'idle'; until: number }
  | { kind: 'move'; to: Vec2; fast: boolean; then: { face: number } | null; since: number }
  | { kind: 'act'; until: number; face: number | null };

interface AnimalProps {
  def: AnimalDef;
  world: MutableRefObject<World>;
  selected: boolean;
  onSelect: (id: string | null) => void;
  onStatus: (id: string, label: string) => void;
}

function ZooAnimal({ def, world, selected, onSelect, onStatus }: AnimalProps) {
  const gltf = useGLTF(assetUrl(def.model!));
  const root = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const group = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const { actions } = useAnimations(gltf.animations, group);
  const b = useMemo(() => behaviorsFor(def), [def]);

  const body = useMemo(() => {
    poseIdle(root, gltf.animations);
    const box = boxOf(root);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    return { size, centre, radius: Math.max(0.3, Math.max(size.x, size.z) * 0.5 * 0.82) };
  }, [root, gltf.animations]);
  const bigness = Math.max(body.size.x, body.size.z);
  const speedScale = THREE.MathUtils.clamp(0.6 + bigness * 0.22, 0.75, 1.3);
  const turnRate = THREE.MathUtils.clamp(3.4 - bigness * 0.6, 1.3, 3);

  const s = useRef<{
    pos: Vec2; heading: number; task: Task; clock: number; label: string; action: THREE.AnimationAction | null;
    checkAt: number; checkPos: Vec2; tapped: boolean;
  } | null>(null);

  const play = (clip: string, timeScale = 1) => {
    const st = s.current!;
    const a = actions[clip] ?? actions[b.idle];
    if (!a) return;
    if (st.action !== a) {
      st.action?.fadeOut(0.25);
      a.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).fadeIn(0.25).play();
      st.action = a;
    } else {
      a.setEffectiveTimeScale(timeScale);
    }
  };
  const setLabel = (label: string) => {
    if (s.current && s.current.label !== label) { s.current.label = label; onStatus(def.id, label); }
  };
  const clipSeconds = (clip: string) => actions[clip]?.getClip().duration ?? 2;

  const others = useRef<Circle[]>([]);
  const gatherOthers = () => {
    others.current.length = 0;
    world.current.animals.forEach((c, id) => { if (id !== def.id) others.current.push(c); });
    return others.current;
  };

  const begin = (plan: Plan) => {
    const st = s.current!;
    if (plan.kind === 'idle') {
      st.task = { kind: 'idle', until: st.clock + plan.seconds };
      play(b.idle);
      setLabel(ACTIVITY_LABEL.idle);
    } else if (plan.kind === 'move' && b.move) {
      const clip = plan.fast && b.fast ? b.fast.clip : b.move.clip;
      st.task = { kind: 'move', to: plan.to, fast: plan.fast && !!b.fast, then: plan.then, since: st.clock };
      st.checkAt = st.clock + 2.5;
      st.checkPos = { ...st.pos };
      play(clip);
      setLabel(plan.fast && b.fast ? ACTIVITY_LABEL.fast : ACTIVITY_LABEL.move);
    } else if (plan.kind === 'act') {
      st.task = { kind: 'act', until: st.clock + Math.max(1.4, plan.cycles * clipSeconds(plan.clip)), face: null };
      play(plan.clip);
      setLabel(plan.label);
    }
  };

  const planInput = () => ({
    rnd: Math.random, b, pos: s.current!.pos, radius: body.radius, home: ZOO_HOMES[def.habitat], bounds: ZOO_WALK_HALF,
    obstacles: world.current.obstacles, feedSpots: world.current.feedSpots, others: gatherOthers(),
  });

  useFrame((state, rawDt) => {
    const w = world.current;
    if (!w.ready || !group.current) return;
    const dt = Math.min(rawDt, 0.1);

    // first frame: choose a free starting spot near this habitat's corner
    if (!s.current) {
      const start = mulberry32(hashString(def.id));
      const home = ZOO_HOMES[def.habitat];
      const pos = pickWaypoint({ rnd: start, pos: { x: 999, z: 999 }, radius: body.radius, home, bounds: ZOO_WALK_HALF, obstacles: w.obstacles, others: gatherOthers() }) ?? home;
      s.current = { pos, heading: start() * Math.PI * 2, task: { kind: 'idle', until: 0 }, clock: 0, label: '', action: null, checkAt: 0, checkPos: pos, tapped: false };
      begin({ kind: 'idle', seconds: 0.4 + start() * 2 });
    }
    const st = s.current;
    st.clock += dt;

    // a tap makes the animal stop and show off (or eat, if it has nothing flashier)
    if (st.tapped) {
      st.tapped = false;
      const show = b.shows.length ? b.shows[Math.floor(Math.random() * b.shows.length)] : null;
      if (show) begin({ kind: 'act', clip: show.clip, label: show.label, cycles: 1 });
      else if (b.eat) begin({ kind: 'act', clip: b.eat, label: ACTIVITY_LABEL.eat, cycles: 2 });
    }

    const t = st.task;
    if (t.kind === 'idle') {
      if (st.clock >= t.until) begin(planNext(planInput()));
    } else if (t.kind === 'act') {
      if (t.face != null) st.heading += THREE.MathUtils.clamp(angleDelta(st.heading, t.face), -turnRate * dt, turnRate * dt);
      if (st.clock >= t.until) begin(planNext(planInput()));
    } else {
      const left = Math.hypot(t.to.x - st.pos.x, t.to.z - st.pos.z);
      if (left < 0.14) {
        if (t.then && b.eat) {
          begin({ kind: 'act', clip: b.eat, label: ACTIVITY_LABEL.eat, cycles: 2 });
          if (st.task.kind === 'act') st.task.face = t.then.face;
        } else {
          begin({ kind: 'idle', seconds: 0.6 + Math.random() * 1.4 });
        }
      } else {
        const want = headingTo(st.pos, t.to);
        const diff = angleDelta(st.heading, want);
        st.heading += THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
        const align = Math.max(0, 1 - Math.abs(diff) / 1.1);
        const base = (t.fast && b.fast ? b.fast.speed : b.move!.speed) * speedScale;
        const speed = base * (0.3 + 0.7 * align);
        const step = Math.min(left, speed * dt);
        const next = { x: st.pos.x + Math.sin(st.heading) * step, z: st.pos.z + Math.cos(st.heading) * step };
        st.pos = resolveCollisions(next, body.radius, w.obstacles, gatherOthers(), ZOO_WALK_HALF);
        st.action?.setEffectiveTimeScale(0.55 + 0.45 * align);
        // jammed against something for a couple of seconds? give up on this trip
        if (st.clock >= st.checkAt) {
          if (Math.hypot(st.pos.x - st.checkPos.x, st.pos.z - st.checkPos.z) < 0.35) begin({ kind: 'idle', seconds: 0.5 + Math.random() });
          else { st.checkAt = st.clock + 2.5; st.checkPos = { ...st.pos }; }
        }
      }
    }

    w.animals.set(def.id, { x: st.pos.x, z: st.pos.z, r: body.radius });
    group.current.position.set(st.pos.x, 0, st.pos.z);
    group.current.rotation.y = st.heading;
    if (ring.current) {
      const k = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.04;
      ring.current.scale.set(k, k, 1);
    }
  });

  useEffect(() => () => { world.current.animals.delete(def.id); }, [def.id, world]);

  const hitHeight = Math.max(body.size.y, 0.8);
  return (
    <group ref={group}>
      <primitive object={root} />
      <BlobShadow x={body.centre.x} z={body.centre.z} sx={body.size.x * 1.35 + 0.3} sz={body.size.z * 1.35 + 0.3} />
      {selected && (
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[body.centre.x, 0.05, body.centre.z]} renderOrder={2}>
          <ringGeometry args={[body.radius * 1.2, body.radius * 1.2 + 0.1, 48]} />
          <meshBasicMaterial color="#2fa066" transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {/* an invisible, generous tap target around the animal */}
      <mesh
        position={[body.centre.x, hitHeight / 2, body.centre.z]}
        onClick={(e) => {
          if (e.delta > 6) return; // that was a drag to look around, not a tap
          e.stopPropagation();
          if (s.current) s.current.tapped = true;
          onSelect(def.id);
        }}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}
      >
        <cylinderGeometry args={[body.radius * 1.05, body.radius * 1.05, hitHeight, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

// ───────────────────────────────── camera ─────────────────────────────────

const VIEW = new THREE.Vector3(0.35, 0.8, 1);

function Rig({ resetSignal }: { resetSignal: number }) {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const size = useThree((st) => st.size);
  const controls = useRef<ElementRef<typeof OrbitControls>>(null);
  const [distance, setDistance] = useState(30);

  // Fit the whole habitat in view whatever the screen shape (a tall phone or a wide desktop).
  useLayoutEffect(() => {
    camera.aspect = size.width / Math.max(1, size.height);
    const box = new THREE.Box3(new THREE.Vector3(-ZOO_HALF, -0.5, -ZOO_HALF), new THREE.Vector3(ZOO_HALF, 2.4, ZOO_HALF));
    const f = frameBox(camera, box, VIEW, 0.94);
    if (controls.current) {
      controls.current.target.copy(f.target);
      controls.current.update();
    }
    setDistance(f.distance);
  }, [camera, size.width, size.height, resetSignal]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      minDistance={distance * 0.3}
      maxDistance={distance * 1.2}
      minPolarAngle={0.2}
      maxPolarAngle={Math.PI / 2 - 0.1}
    />
  );
}

// ───────────────────────────────── scene ─────────────────────────────────

function Scene({ animals, packs, selectedId, onSelect, onStatus, onLoaded, resetSignal }: ZooCanvasProps) {
  const world = useRef<World>({ ready: false, obstacles: [], feedSpots: [], animals: new Map(), sets: new Map() });

  const packPlacements = useMemo<Placement[]>(
    () => packs.flatMap((pack, i) => placePack(pack, ZOO_DECOR_PLOTS[Math.min(i, ZOO_DECOR_PLOTS.length - 1)])),
    [packs],
  );

  useEffect(() => { onLoaded(); }, [onLoaded]);

  return (
    <>
      <Lights />
      <Ground />
      <PropSet id="scenery" placements={ZOO_SCENERY} world={world} />
      {/* their own boundary: switching a pack on must not blank the rest of the scene while its models load */}
      <Suspense fallback={null}>{packPlacements.length > 0 && <PropSet id="packs" placements={packPlacements} world={world} />}</Suspense>
      {animals.map((a) => (
        <ZooAnimal key={a.def.id} def={a.def} world={world} selected={selectedId === a.def.id} onSelect={onSelect} onStatus={onStatus} />
      ))}
      <Rig resetSignal={resetSignal} />
    </>
  );
}

export default function ZooCanvas(props: ZooCanvasProps) {
  return (
    <Canvas
      flat
      dpr={[1, 1.6]}
      camera={{ fov: 30, near: 0.1, far: 300, position: [12, 20, 24] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      onPointerMissed={() => props.onSelect(null)}
      style={{ touchAction: 'pan-y' }}
    >
      <Suspense fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}
