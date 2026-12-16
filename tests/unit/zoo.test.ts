// The 3-D zoo's rules: what each animal can do, where it walks, how it avoids props and friends.
import { describe, expect, test } from 'vitest';
import { ANIMALS, ANIMAL_BY_ID } from '@/config/animals';
import { DECOR_PACKS } from '@/config/cosmetics';
import { ZOO_DECOR_PLOTS, ZOO_HALF, ZOO_HOMES, ZOO_SCENERY, ZOO_WALK_HALF } from '@/config/zoo';
import { mulberry32 } from '@/lib/rng';
import {
  angleDelta, behaviorsFor, blocked, headingTo, isFeedModel, pickWaypoint, placePack, planNext, propCircles, resolveCollisions, standPointFor,
  type Circle, type Plan, type PlanInput,
} from '@/lib/zoo';
import type { AnimalDef } from '@/types';

const names = (def: AnimalDef) => behaviorsFor(def);

describe('behaviorsFor — worked out from each animal’s clips', () => {
  test.each([
    ['lion', 'Lion_Walk', 'Lion_Eat', ['Lion_Roar'], null],
    ['elephant', 'Elephant_Walk', 'Elephant_Eat', ['Elephant_TrunkSwing'], null],
    ['giraffe', 'Giraffe_Walk', 'Giraffe_Eat', ['Giraffe_Browse'], null],
    ['gorilla', 'Gorilla_Walk', 'Gorilla_Eat', ['Gorilla_ChestBeat'], null],
    ['giant-panda', 'GiantPanda_Walk', 'GiantPanda_Eat', ['GiantPanda_HeadShake'], null],
    ['flamingo', 'Flamingo_Walk', 'Flamingo_Peck', ['Flamingo_Flap', 'Flamingo_Display'], null],
    ['emperor-penguin', 'EmperorPenguin_Waddle', null, ['EmperorPenguin_Swim'], 'EmperorPenguin_Slide'],
    ['harbor-seal', 'HarborSeal_Scoot', null, ['HarborSeal_Swim'], null],
    ['crocodile', 'Crocodile_Crawl', null, ['Crocodile_Snap'], null],
  ])('%s', (id, move, eat, shows, fast) => {
    const b = names(ANIMAL_BY_ID[id]);
    expect(b.move?.clip).toBe(move);
    expect(b.eat).toBe(eat);
    expect(b.shows.map((s) => s.clip)).toEqual(shows);
    expect(b.fast?.clip ?? null).toBe(fast);
  });

  test('every animal has an idle clip from its own list and something to do besides standing still', () => {
    for (const a of ANIMALS) {
      const b = behaviorsFor(a);
      expect(a.clips.map((c) => c.name), a.id).toContain(b.idle);
      expect(b.move !== null || b.shows.length > 0 || b.eat !== null, a.id).toBe(true);
      // every clip the zoo may play is one the animal actually has
      const all = [b.move?.clip, b.fast?.clip, b.eat, ...b.shows.map((s) => s.clip)].filter(Boolean) as string[];
      for (const c of all) expect(a.clips.map((x) => x.name), `${a.id} ${c}`).toContain(c);
    }
  });

  test('a config entry can override the moving and eating clips', () => {
    const lion = ANIMAL_BY_ID.lion;
    const b = behaviorsFor({ ...lion, zoo: { move: 'roar', eat: 'idle' } });
    expect(b.move?.clip).toBe('Lion_Roar');
    expect(b.eat).toBe('Lion_Idle');
    // an override naming a clip the animal does not have is ignored
    expect(behaviorsFor({ ...lion, zoo: { move: 'nope' } }).move?.clip).toBe('Lion_Walk');
  });

  test('a brand-new animal with only an idle clip still works (it just stands there)', () => {
    const b = behaviorsFor({ ...ANIMAL_BY_ID.lion, clips: [{ id: 'idle', name: 'X_Idle', label: 'Idle' }], zoo: undefined });
    expect(b).toMatchObject({ idle: 'X_Idle', move: null, eat: null, shows: [] });
  });
});

// ─────────────────────────────── planning ───────────────────────────────

const rock: Circle = { x: 0, z: 0, r: 1 };
const bucket: Circle = { x: 4, z: -3, r: 0.5 };
const BOUNDS = ZOO_WALK_HALF;

function input(def: AnimalDef, rnd: () => number, over: Partial<PlanInput> = {}): PlanInput {
  return {
    rnd, b: behaviorsFor(def), pos: { x: -3, z: 2 }, radius: 0.6, home: ZOO_HOMES[def.habitat], bounds: BOUNDS,
    obstacles: [rock, { x: -5, z: -5, r: 1.2 }], feedSpots: [bucket], others: [{ x: 2, z: 2, r: 0.8 }], ...over,
  };
}

describe('planNext', () => {
  test('only ever plans things the animal can do, to places that are free', () => {
    for (const def of ANIMALS) {
      const rnd = mulberry32(def.id.length * 7919);
      const b = behaviorsFor(def);
      const kinds = new Set<string>();
      for (let n = 0; n < 500; n++) {
        const i = input(def, rnd);
        const plan: Plan = planNext(i);
        kinds.add(plan.kind);
        if (plan.kind === 'move') {
          expect(b.move, def.id).not.toBeNull();
          expect(blocked(plan.to, i.radius, i.obstacles, i.others, BOUNDS), `${def.id} ${JSON.stringify(plan.to)}`).toBe(false);
          if (plan.fast) expect(b.fast, def.id).not.toBeNull();
          if (plan.then) expect(Number.isFinite(plan.then.face)).toBe(true);
        } else if (plan.kind === 'act') {
          const allowed = [b.eat, ...b.shows.map((s) => s.clip)].filter(Boolean);
          expect(allowed, `${def.id} ${plan.clip}`).toContain(plan.clip);
          expect(plan.cycles).toBeGreaterThanOrEqual(1);
        } else {
          expect(plan.seconds).toBeGreaterThanOrEqual(2);
          expect(plan.seconds).toBeLessThanOrEqual(5);
        }
      }
      // over many rolls an animal rests, and also does whatever it is able to do
      expect(kinds.has('idle'), def.id).toBe(true);
      if (b.move) expect(kinds.has('move'), def.id).toBe(true);
      if (b.shows.length || b.eat) expect(kinds.has('act') || kinds.has('move'), def.id).toBe(true);
    }
  });

  test('an animal that eats walks to a feeding spot and stands beside it, facing it', () => {
    const lion = ANIMAL_BY_ID.lion;
    const rnd = mulberry32(42);
    let seen = 0;
    for (let n = 0; n < 400; n++) {
      const i = input(lion, rnd);
      const plan = planNext(i);
      if (plan.kind === 'move' && plan.then) {
        seen++;
        const gap = Math.hypot(plan.to.x - bucket.x, plan.to.z - bucket.z);
        expect(gap).toBeCloseTo(bucket.r + i.radius + 0.25, 5);
        expect(angleDelta(plan.then.face, headingTo(plan.to, bucket))).toBeCloseTo(0, 5);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  test('without a feeding spot it grazes where it stands', () => {
    const rnd = mulberry32(7);
    let grazed = 0;
    for (let n = 0; n < 400; n++) {
      const plan = planNext(input(ANIMAL_BY_ID.giraffe, rnd, { feedSpots: [] }));
      expect(plan.kind === 'move' && plan.then).toBeFalsy();
      if (plan.kind === 'act' && plan.clip === 'Giraffe_Eat') grazed++;
    }
    expect(grazed).toBeGreaterThan(10);
  });

  test('an animal that cannot move never travels; one that cannot eat never eats', () => {
    const still = { ...ANIMAL_BY_ID.lion, clips: ANIMAL_BY_ID.lion.clips.filter((c) => c.id === 'idle' || c.id === 'roar') };
    const rnd = mulberry32(3);
    for (let n = 0; n < 200; n++) expect(planNext(input(still, rnd)).kind).not.toBe('move');
    const seal = ANIMAL_BY_ID['harbor-seal'];
    for (let n = 0; n < 200; n++) {
      const p = planNext(input(seal, rnd));
      expect(p.kind === 'act' && p.label === 'Eating').toBe(false);
    }
  });
});

describe('pickWaypoint', () => {
  test('stays inside the fence, away from props and neighbours', () => {
    const rnd = mulberry32(99);
    for (let n = 0; n < 1000; n++) {
      const i = input(ANIMAL_BY_ID.elephant, rnd, { radius: 1.1 });
      const p = pickWaypoint(i);
      if (!p) continue;
      expect(Math.abs(p.x)).toBeLessThanOrEqual(BOUNDS - 1.1);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(BOUNDS - 1.1);
      expect(Math.hypot(p.x - rock.x, p.z - rock.z)).toBeGreaterThanOrEqual(rock.r + 1.1);
    }
  });

  test('gives up (null) when there is nowhere to go', () => {
    const wall: Circle[] = [{ x: 0, z: 0, r: 50 }];
    expect(pickWaypoint({ ...input(ANIMAL_BY_ID.lion, mulberry32(1)), obstacles: wall })).toBeNull();
  });
});

describe('resolveCollisions', () => {
  test('pushes a body out of a prop and keeps it inside the fence', () => {
    const out = resolveCollisions({ x: 0.2, z: 0.1 }, 0.5, [rock], [], BOUNDS);
    expect(Math.hypot(out.x, out.z)).toBeGreaterThanOrEqual(rock.r + 0.5 - 1e-9);
    const edge = resolveCollisions({ x: 99, z: -99 }, 0.5, [], [], BOUNDS);
    expect(edge).toEqual({ x: BOUNDS - 0.5, z: -(BOUNDS - 0.5) });
  });

  test('neighbours are pushed apart gently, not teleported', () => {
    const friend: Circle = { x: 2, z: 0, r: 0.8 };
    const out = resolveCollisions({ x: 1.5, z: 0 }, 0.6, [], [friend], BOUNDS);
    expect(out.x).toBeLessThan(1.5 + 0.35); // moved only half of the overlap
    expect(out.x).toBeLessThan(1.5); // …and away from the friend
  });

  test('an animal standing exactly on a prop centre does not produce NaN', () => {
    const out = resolveCollisions({ x: 0, z: 0 }, 0.5, [rock], [], BOUNDS);
    expect(Number.isFinite(out.x) && Number.isFinite(out.z)).toBe(true);
  });
});

describe('geometry helpers', () => {
  test('angleDelta takes the short way round', () => {
    expect(angleDelta(0.1, -0.1)).toBeCloseTo(-0.2);
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(Math.abs(angleDelta(0, Math.PI))).toBeCloseTo(Math.PI);
  });

  test('headingTo uses the models’ +Z-forward convention', () => {
    expect(headingTo({ x: 0, z: 0 }, { x: 0, z: 5 })).toBeCloseTo(0); // south
    expect(headingTo({ x: 0, z: 0 }, { x: 5, z: 0 })).toBeCloseTo(Math.PI / 2); // east
  });

  test('standPointFor sits on the animal’s own side of the spot', () => {
    const p = standPointFor({ x: 0, z: 0, r: 1 }, { x: 10, z: 0 }, 0.5);
    expect(p).toEqual({ x: 1.75, z: 0 });
  });

  test('a long bench becomes a chain of circles along its length, turning with it', () => {
    const along = propCircles({ x: 0, z: 0 }, { x: 1.84, z: 0.78 }, 0, 1);
    expect(along.length).toBe(2);
    expect(along.every((c) => Math.abs(c.z) < 1e-9)).toBe(true);
    const turned = propCircles({ x: 0, z: 0 }, { x: 1.84, z: 0.78 }, Math.PI / 2, 1);
    expect(turned.every((c) => Math.abs(c.x) < 1e-9)).toBe(true);
    expect(Math.max(...turned.map((c) => Math.abs(c.z)))).toBeGreaterThan(0.5);
    // a roundish prop is a single circle at its centre
    expect(propCircles({ x: 3, z: 4 }, { x: 1, z: 1 }, 1.2, 1)).toEqual([{ x: 3, z: 4, r: 0.46 }]);
  });
});

describe('layout config', () => {
  test('everything is inside the fence and every habitat has a home inside the walkable area', () => {
    for (const p of ZOO_SCENERY) { expect(Math.abs(p.x), p.model).toBeLessThan(ZOO_HALF); expect(Math.abs(p.z), p.model).toBeLessThan(ZOO_HALF); }
    for (const p of ZOO_DECOR_PLOTS) { expect(Math.abs(p.x)).toBeLessThan(ZOO_HALF); expect(Math.abs(p.z)).toBeLessThan(ZOO_HALF); }
    for (const h of new Set(ANIMALS.map((a) => a.habitat))) {
      const home = ZOO_HOMES[h];
      expect(home, h).toBeDefined();
      expect(Math.abs(home.x)).toBeLessThan(BOUNDS);
      expect(Math.abs(home.z)).toBeLessThan(BOUNDS);
    }
  });

  test('every decoration pack, however many are owned, lands inside the fence and faces its plot centre', () => {
    DECOR_PACKS.forEach((pack, i) => {
      const plot = ZOO_DECOR_PLOTS[Math.min(i, ZOO_DECOR_PLOTS.length - 1)];
      for (const piece of placePack(pack, plot)) {
        expect(Math.abs(piece.x), pack.id).toBeLessThan(ZOO_HALF);
        expect(Math.abs(piece.z), pack.id).toBeLessThan(ZOO_HALF);
      }
    });
    const turned = placePack({ id: 't', name: 't', description: '', pieces: [{ model: 'm.glb', angle: 0, radius: 2 }] }, { x: 0, z: 0 })[0];
    const r = (turned.rotation * Math.PI) / 180;
    // the model's forward (sin, cos) should point back at the plot centre, i.e. in −x
    expect(Math.sin(r)).toBeCloseTo(-1);
    expect(Math.cos(r)).toBeCloseTo(0);
  });

  test('feeding spots are recognised by model name', () => {
    for (const yes of ['ZOO_Habitat_HayRack_2x1.glb', 'ZOO_Keeper_HayBales_2x1.glb', 'ZOO_Keeper_FeedBucket_1x1.glb', 'ZOO_Habitat_FeedingPole_1x1.glb']) expect(isFeedModel(yes), yes).toBe(true);
    for (const no of ['ZOO_Amenity_Bench_2x1.glb', 'ZOO_Plant_Acacia_5x5.glb', 'ZOO_Sign_SpeciesSign_1x1.glb']) expect(isFeedModel(no), no).toBe(false);
    expect(ZOO_SCENERY.some((p) => isFeedModel(p.model))).toBe(true); // a starter zoo always has somewhere to eat
  });
});
