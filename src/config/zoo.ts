// ═════════════════════════════════════════════════════════════════════════════════════════════
//  THE 3-D ZOO — what the habitat looks like. Everything here is data: change a coordinate, add a
//  prop or a plot and the scene follows. All models are from the same low-poly pack as the animals
//  and are only ever scaled uniformly (never stretched or recoloured).
//
//  Coordinates are metres on the ground, centre of the zoo = (0, 0). +x is east (right of the
//  default camera), +z is south (towards the camera). Rotation is degrees about the vertical axis;
//  0 leaves a model facing south (+z).
// ═════════════════════════════════════════════════════════════════════════════════════════════

import type { Habitat } from '@/types';
import type { Placement } from '@/lib/zoo';

const W = 'models/world/';
const D = 'models/decor/';

export const ZOO_WORLD = {
  /** The ground is `tiles × tiles` square tiles of `tileSize` metres. */
  tiles: 4,
  tileSize: 4,
  /** Height of the pack's grass tile. The ground is lowered by this so the grass top sits at y = 0. */
  groundThickness: 0.48,
  models: {
    grass: `${W}ZOO_Ground_Grass_4x4.glb`,
    path: `${W}ZOO_Ground_PathStraight_4x4.glb`,
    fence: `${W}ZOO_Fence_ZooRailStraight_4x1.glb`,
    corner: `${W}ZOO_Fence_ZooRailCorner_1x1.glb`,
    gate: `${W}ZOO_Fence_WoodRailGate_4x1.glb`,
  },
  /** Column (x centre) of the visitor path, which runs from the gate through the zoo. */
  pathX: 2,
  /** The fence stands this far in from the edge of the ground, and animals stay inside it. */
  fenceInset: 0.35,
} as const;

/** Half the width of the ground (8 m for a 4 × 4 grid of 4 m tiles). */
export const ZOO_HALF = (ZOO_WORLD.tiles * ZOO_WORLD.tileSize) / 2;
/** Half-extent animals may roam in: inside the fence. */
export const ZOO_WALK_HALF = ZOO_HALF - ZOO_WORLD.fenceInset - 0.25;

/** Each habitat gets a corner of the zoo; animals spend most of their time near their own. */
export const ZOO_HOMES: Record<Habitat, { x: number; z: number }> = {
  savanna: { x: 5.2, z: -4.2 },
  forest: { x: -4.8, z: -4.2 },
  polar: { x: -4.8, z: 4.2 },
  wetland: { x: 5.2, z: 4.4 },
};

/** Scenery that is always there, so a one-animal zoo still feels like a zoo. */
export const ZOO_SCENERY: Placement[] = [
  // savanna corner
  { model: `${D}ZOO_Plant_Acacia_5x5.glb`, x: 6.0, z: -6.0, scale: 0.85, rotation: 20 },
  { model: `${D}ZOO_Terrain_RockPile_2x2.glb`, x: 3.0, z: -6.6, scale: 0.8, rotation: 0 },
  { model: `${D}ZOO_Habitat_HayRack_2x1.glb`, x: 7.1, z: -2.2, scale: 1, rotation: -90 },
  { model: `${D}ZOO_Plant_GrassClump_1x1.glb`, x: 4.4, z: -2.0, scale: 1.3, rotation: 0 },
  { model: `${D}ZOO_Plant_GrassClump_1x1.glb`, x: 6.5, z: -0.6, scale: 1.1, rotation: 70 },
  // forest corner
  { model: `${D}ZOO_Plant_BushRound_2x2.glb`, x: -6.6, z: -6.4, scale: 1.1, rotation: 0 },
  { model: `${D}ZOO_Plant_BushRound_2x2.glb`, x: -4.0, z: -6.9, scale: 0.9, rotation: 50 },
  { model: `${D}ZOO_Plant_BushRound_2x2.glb`, x: -7.0, z: -3.6, scale: 0.95, rotation: 120 },
  { model: `${D}ZOO_Keeper_FeedBucket_1x1.glb`, x: -6.7, z: -1.2, scale: 1, rotation: 90 },
  { model: `${D}ZOO_Plant_GrassClump_1x1.glb`, x: -3.2, z: -2.4, scale: 1.2, rotation: 30 },
  // polar corner (no ice in the pack, so rocks and a sign)
  { model: `${D}ZOO_Terrain_RockPile_2x2.glb`, x: -6.2, z: 6.0, scale: 1.0, rotation: 15 },
  { model: `${D}ZOO_Terrain_RockPile_2x2.glb`, x: -3.7, z: 6.9, scale: 0.7, rotation: 200 },
  { model: `${D}ZOO_Terrain_RockPile_2x2.glb`, x: -7.0, z: 3.0, scale: 0.6, rotation: 90 },
  { model: `${D}ZOO_Sign_SpeciesSign_1x1.glb`, x: -1.8, z: 6.9, scale: 1, rotation: 0 },
  // wetland corner
  { model: `${D}ZOO_Pool_Centre_4x4.glb`, x: 5.6, z: 5.2, scale: 1, rotation: 0 },
  { model: `${D}ZOO_Plant_PalmTree_4x5.glb`, x: 6.9, z: 1.7, scale: 0.8, rotation: 0 },
  { model: `${D}ZOO_Plant_BushRound_2x2.glb`, x: 4.6, z: 7.0, scale: 0.8, rotation: 20 },
  // by the gate
  { model: `${D}ZOO_Amenity_LampPost_1x1.glb`, x: 0.3, z: 7.0, scale: 1, rotation: 0 },
  { model: `${D}ZOO_Amenity_LampPost_1x1.glb`, x: 3.7, z: 7.0, scale: 1, rotation: 0 },
  { model: `${D}ZOO_Amenity_Bench_2x1.glb`, x: -0.2, z: 0.2, scale: 1, rotation: 90 },
];

/**
 * Where habitat decoration packs the player owns are set down. Pack n goes on plot n; if a future
 * pack has no plot left it is stacked on the last one rather than dropped.
 */
export const ZOO_DECOR_PLOTS: { x: number; z: number; rotation?: number }[] = [
  { x: -3.4, z: 0.2 },
  { x: 0.2, z: -4.6 },
  { x: 5.4, z: 0.9 },
  { x: -1.0, z: 3.8 },
  { x: -2.6, z: -3.4 },
];
