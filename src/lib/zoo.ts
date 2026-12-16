// Pure logic for the 3-D zoo: what each animal does, where it walks, and how it avoids props and friends.
// No three.js in here — the scene (src/components/zoo) executes the plans this module produces, and
// tests/unit/zoo.test.ts exercises it directly.

import type { AnimalDef, DecorPackDef } from '@/types';

export interface Vec2 { x: number; z: number }
export interface Circle extends Vec2 { r: number }

// ─────────────────────────────────── behaviours ───────────────────────────────────

export interface Behaviors {
  /** Exact glTF clip names. */
  idle: string;
  move: { clip: string; id: string; /** metres per second at the animal's natural size */ speed: number } | null;
  /** A quicker way of travelling (a penguin's belly slide). */
  fast: { clip: string; id: string; speed: number } | null;
  eat: string | null;
  shows: { clip: string; label: string }[];
}

const MOVE_IDS: Record<string, number> = { walk: 0.95, waddle: 0.6, crawl: 0.7, scoot: 0.55 };
const FAST_IDS: Record<string, number> = { slide: 2.1 };
const EAT_IDS = ['eat', 'peck'];

/** Works out what an animal can do from the clips in its config entry — nothing is hard-coded per species. */
export function behaviorsFor(def: AnimalDef): Behaviors {
  const byId = new Map(def.clips.map((c) => [c.id, c]));
  const idle = byId.get('idle') ?? def.clips[0];

  const moveId = def.zoo?.move && byId.has(def.zoo.move) ? def.zoo.move : Object.keys(MOVE_IDS).find((id) => byId.has(id));
  const move = moveId ? { clip: byId.get(moveId)!.name, id: moveId, speed: MOVE_IDS[moveId] ?? 0.8 } : null;

  const fastId = Object.keys(FAST_IDS).find((id) => byId.has(id));
  const fast = fastId ? { clip: byId.get(fastId)!.name, id: fastId, speed: FAST_IDS[fastId] } : null;

  const eatId = def.zoo?.eat && byId.has(def.zoo.eat) ? def.zoo.eat : EAT_IDS.find((id) => byId.has(id));
  const eat = eatId ? byId.get(eatId)!.name : null;

  const used = new Set([idle?.id, move?.id, fast?.id, eatId]);
  const shows = def.clips.filter((c) => !used.has(c.id)).map((c) => ({ clip: c.name, label: c.label }));

  return { idle: idle?.name ?? '', move, fast, eat, shows };
}

/** Plain-English status for the "what is it doing" label. */
export const ACTIVITY_LABEL = { idle: 'Relaxing', move: 'Wandering', fast: 'Sliding', eat: 'Eating' } as const;

// ─────────────────────────────────── planning ───────────────────────────────────

export type Plan =
  | { kind: 'idle'; seconds: number }
  | { kind: 'move'; to: Vec2; fast: boolean; then: { face: number } | null }
  | { kind: 'act'; clip: string; label: string; cycles: number };

export interface PlanInput {
  rnd: () => number;
  b: Behaviors;
  pos: Vec2;
  radius: number;
  home: Vec2;
  /** Walkable half-extent of the (square) habitat, from its centre. */
  bounds: number;
  obstacles: Circle[];
  feedSpots: Circle[];
  /** Other animals, not including this one. */
  others: Circle[];
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
/** Heading (radians about Y) that points from `from` to `to`; the models face +Z. */
export const headingTo = (from: Vec2, to: Vec2) => Math.atan2(to.x - from.x, to.z - from.z);

/** True if a body of `radius` standing at `p` would overlap a prop, another animal or the fence. */
export function blocked(p: Vec2, radius: number, obstacles: Circle[], others: Circle[], bounds: number, ignore?: Circle): boolean {
  if (Math.abs(p.x) > bounds - radius || Math.abs(p.z) > bounds - radius) return true;
  for (const o of obstacles) if (o !== ignore && dist(p, o) < o.r + radius + 0.12) return true;
  for (const o of others) if (dist(p, o) < o.r + radius + 0.3) return true;
  return false;
}

/** A free spot to walk to — mostly near home, sometimes anywhere — or null if a few tries all fail. */
export function pickWaypoint(i: Pick<PlanInput, 'rnd' | 'pos' | 'radius' | 'home' | 'bounds' | 'obstacles' | 'others'>): Vec2 | null {
  for (let n = 0; n < 16; n++) {
    let p: Vec2;
    if (i.rnd() < 0.7) {
      const a = i.rnd() * Math.PI * 2;
      const d = 0.8 + i.rnd() * 4.2;
      p = { x: i.home.x + Math.cos(a) * d, z: i.home.z + Math.sin(a) * d };
    } else {
      p = { x: (i.rnd() * 2 - 1) * (i.bounds - i.radius), z: (i.rnd() * 2 - 1) * (i.bounds - i.radius) };
    }
    if (dist(p, i.pos) < 1.8) continue;
    if (!blocked(p, i.radius, i.obstacles, i.others, i.bounds)) return p;
  }
  return null;
}

/** Where to stand to eat from a feeding spot: beside it, on the side the animal is already on. */
export function standPointFor(spot: Circle, from: Vec2, radius: number): Vec2 {
  const d = dist(spot, from) || 1;
  const gap = spot.r + radius + 0.25;
  return { x: spot.x + ((from.x - spot.x) / d) * gap, z: spot.z + ((from.z - spot.z) / d) * gap };
}

const range = (rnd: () => number, lo: number, hi: number) => lo + rnd() * (hi - lo);

/** Decide what an animal does next. Weighted dice: wander most, eat or show off sometimes, rest in between. */
export function planNext(i: PlanInput): Plan {
  const { rnd, b } = i;
  const weights: [Plan['kind'] | 'eat' | 'show', number][] = [
    ['idle', 1.4],
    ['move', b.move ? 4 : 0],
    ['eat', b.eat ? 2.2 : 0],
    ['show', b.shows.length ? 1.8 : 0],
  ];
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let roll = rnd() * total;
  let pick: string = 'idle';
  for (const [k, w] of weights) {
    if (roll < w) { pick = k; break; }
    roll -= w;
  }

  if (pick === 'move') {
    const to = pickWaypoint(i);
    if (to) return { kind: 'move', to, fast: !!b.fast && dist(to, i.pos) > 3.5 && i.rnd() < 0.3, then: null };
  }
  if (pick === 'eat' && b.eat) {
    // Prefer a proper feeding spot (hay rack, bucket…) when one is in reach; otherwise graze where it stands.
    const spots = [...i.feedSpots].sort((a, c) => dist(a, i.pos) - dist(c, i.pos)).filter((s) => dist(s, i.pos) < 11);
    for (const spot of spots.slice(0, 2)) {
      const stand = standPointFor(spot, i.pos, i.radius);
      if (!blocked(stand, i.radius, i.obstacles, i.others, i.bounds, spot)) {
        return { kind: 'move', to: stand, fast: false, then: { face: headingTo(stand, spot) } };
      }
    }
    return { kind: 'act', clip: b.eat, label: ACTIVITY_LABEL.eat, cycles: 1 + Math.floor(rnd() * 2) };
  }
  if (pick === 'show' && b.shows.length) {
    const s = b.shows[Math.floor(rnd() * b.shows.length)];
    return { kind: 'act', clip: s.clip, label: s.label, cycles: 1 };
  }
  return { kind: 'idle', seconds: range(rnd, 2, 5) };
}

/**
 * Keep a moving animal out of props, away from its neighbours and inside the fence. Props are
 * solid (the animal slides around them); neighbours are pushed half-and-half so nobody freezes.
 */
export function resolveCollisions(p: Vec2, radius: number, obstacles: Circle[], others: Circle[], bounds: number): Vec2 {
  let { x, z } = p;
  for (const o of obstacles) {
    const dx = x - o.x, dz = z - o.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    const min = o.r + radius;
    if (d < min) { x = o.x + (dx / d) * min; z = o.z + (dz / d) * min; }
  }
  for (const o of others) {
    const dx = x - o.x, dz = z - o.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    const min = o.r + radius;
    if (d < min) { const push = (min - d) * 0.5; x += (dx / d) * push; z += (dz / d) * push; }
  }
  const lim = bounds - radius;
  return { x: Math.max(-lim, Math.min(lim, x)), z: Math.max(-lim, Math.min(lim, z)) };
}

// ─────────────────────────────────── layout ───────────────────────────────────

/** Shortest signed angle from `a` to `b`, in (-π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Footprint circles of a prop, from its local (unrotated) size. Long thin props (a bench, a hay rack)
 * become a short chain of circles along their length so animals do not clip through the ends.
 */
export function propCircles(centre: Vec2, size: { x: number; z: number }, rotationY: number, scale: number): Circle[] {
  const sx = size.x * scale, sz = size.z * scale;
  const long = Math.max(sx, sz), short = Math.min(sx, sz);
  const r = Math.max(0.2, short * 0.5 * 0.92);
  const count = Math.max(1, Math.round(long / Math.max(short, 0.01)));
  const alongX = sx >= sz;
  const out: Circle[] = [];
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? 0 : (k / (count - 1) - 0.5) * (long - 2 * r);
    const lx = alongX ? t : 0, lz = alongX ? 0 : t;
    // rotate about Y: x' = x cos + z sin ; z' = -x sin + z cos
    out.push({
      x: centre.x + lx * Math.cos(rotationY) + lz * Math.sin(rotationY),
      z: centre.z - lx * Math.sin(rotationY) + lz * Math.cos(rotationY),
      r,
    });
  }
  return out;
}

export interface Placement { model: string; x: number; z: number; scale: number; /** degrees about Y */ rotation: number }

/** How far out from a plot's centre the pack pieces sit (the config radii are in "animal radii"). */
export const PACK_SPREAD = 0.95;

/** Lay a habitat decoration pack out around a plot, every piece turned to face the plot's centre. */
export function placePack(pack: DecorPackDef, plot: Vec2 & { rotation?: number }): Placement[] {
  return pack.pieces.map((p) => {
    const a = (p.angle * Math.PI) / 180;
    const x = plot.x + Math.cos(a) * p.radius * PACK_SPREAD;
    const z = plot.z + Math.sin(a) * p.radius * PACK_SPREAD;
    const faceCentre = (Math.atan2(plot.x - x, plot.z - z) * 180) / Math.PI;
    return { model: p.model, x, z, scale: p.scale ?? 1, rotation: faceCentre + (p.rotation ?? 0) + (plot.rotation ?? 0) };
  });
}

/** Props with these names are places an animal can eat from. */
export const isFeedModel = (model: string) => /(HayRack|HayBales|FeedBucket|FeedingPole)/.test(model);
