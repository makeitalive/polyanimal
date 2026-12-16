import type { CosmeticDef, CosmeticSlot, DecorPackDef } from '@/types';

// Cosmetics change how an animal is DISPLAYED (backdrop, frame, pedestal, effects, habitat props).
// They never recolour, stretch or otherwise alter the animal model itself.

export const COSMETICS: CosmeticDef[] = [
  // Backdrops ------------------------------------------------------------------------------
  { id: 'meadow', slot: 'backdrop', name: 'Sunny Meadow', description: 'The classic green-hills backdrop.', colors: ['#bfe8c9', '#8fd3a8', '#fff3c4', '#a6dcef'], free: true },
  { id: 'sunset-ridge', slot: 'backdrop', name: 'Sunset Ridge', description: 'Warm peach and rose hills at golden hour.', colors: ['#ffd9a8', '#ffb38a', '#ff8f73', '#c9a2f0'] },
  { id: 'glacier', slot: 'backdrop', name: 'Glacier Bay', description: 'Cool icy blues and crisp white peaks.', colors: ['#e3f5ff', '#b9e3f7', '#8bc9ea', '#d7d9ff'] },
  { id: 'jungle-canopy', slot: 'backdrop', name: 'Jungle Canopy', description: 'Deep leafy greens with dappled light.', colors: ['#a5e0a0', '#5fbf7a', '#2f9a62', '#d8f08a'] },
  { id: 'savanna-gold', slot: 'backdrop', name: 'Savanna Gold', description: 'Dry grass, amber dust and a big sky.', colors: ['#ffe8a8', '#ffd16b', '#f0b24a', '#ffc9a0'] },
  { id: 'aurora', slot: 'backdrop', name: 'Aurora Night', description: 'Soft violet sky with shimmering green ribbons.', colors: ['#3b3f7a', '#5a56b8', '#4fc9a4', '#8f7df2'] },
  { id: 'festive-lights', slot: 'backdrop', name: 'Festival Lights', description: 'A cosy winter-lights backdrop. Earned during the Winter Lights Festival.', colors: ['#2b3a6b', '#e85d75', '#ffd75e', '#4fb8a0'] },
  { id: 'plus-twilight', slot: 'backdrop', name: 'Explorer Twilight', description: 'A calm dusk backdrop for Explorer Plus members.', colors: ['#ffd1e8', '#d3b8ff', '#9fb6ff', '#ffe7a8'], plusOnly: true },

  // Frames ---------------------------------------------------------------------------------
  { id: 'wood', slot: 'frame', name: 'Plain Wood', description: 'Simple and friendly.', colors: ['#c89b6b', '#a97b4d'], free: true },
  { id: 'mint-ring', slot: 'frame', name: 'Mint Ring', description: 'A fresh mint-green outline.', colors: ['#6fd9ae', '#2fa066'] },
  { id: 'gold-leaf', slot: 'frame', name: 'Gold Leaf', description: 'A shiny golden border.', colors: ['#ffd75e', '#f0a81a'] },
  { id: 'crystal', slot: 'frame', name: 'Crystal Edge', description: 'Icy faceted edges.', colors: ['#aee6ff', '#7bb8ff'] },
  { id: 'plus-explorer', slot: 'frame', name: 'Explorer Badge', description: 'An exclusive frame for Explorer Plus members.', colors: ['#ff8f73', '#ffc83d'], plusOnly: true },

  // Pedestals ------------------------------------------------------------------------------
  { id: 'stone', slot: 'pedestal', name: 'Stone Disc', description: 'A tidy grey display disc.', colors: ['#cfd6d2', '#aab4ae'], free: true },
  { id: 'mossy', slot: 'pedestal', name: 'Mossy Rock', description: 'Green moss over warm stone.', colors: ['#8fd3a8', '#6fb48a'] },
  { id: 'ice', slot: 'pedestal', name: 'Ice Floe', description: 'A chilly block of ice.', colors: ['#dff3ff', '#b7dff5'] },
  { id: 'log', slot: 'pedestal', name: 'Log Slice', description: 'A cosy slice of tree trunk.', colors: ['#d6a56f', '#b9854f'] },

  // Effects --------------------------------------------------------------------------------
  { id: 'sparkles', slot: 'effect', name: 'Sparkles', description: 'Twinkling golden sparkles.', colors: ['#ffd75e', '#fff3c4'] },
  { id: 'leaves', slot: 'effect', name: 'Drifting Leaves', description: 'Soft green leaves on the breeze.', colors: ['#6fd9ae', '#a5e0a0'] },
  { id: 'petals', slot: 'effect', name: 'Blossom Petals', description: 'Pink petals floating by.', colors: ['#ffb8d0', '#ff8fb3'] },
  { id: 'snow', slot: 'effect', name: 'Gentle Snow', description: 'Falling snowflakes. Earned during the Winter Lights Festival.', colors: ['#ffffff', '#d7f0ff'] },
  { id: 'plus-fireflies', slot: 'effect', name: 'Fireflies', description: 'Glowing fireflies for Explorer Plus members.', colors: ['#d9ff7a', '#fff3a0'], plusOnly: true },
];

export const COSMETIC_BY_ID: Record<string, CosmeticDef> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
export const cosmeticsForSlot = (slot: CosmeticSlot) => COSMETICS.filter((c) => c.slot === slot);

export const DEFAULT_DISPLAY = { backdrop: 'meadow', frame: 'wood', pedestal: 'stone', effect: null as string | null, decor: [] as string[] };

// Habitat decoration packs ---------------------------------------------------------------------
// These re-use props from the same low-poly pack as the animals. They are placed around the
// animal in the 3-D viewer; sizes are scaled uniformly (never stretched) to suit each animal.
const D = 'models/decor/';

export const DECOR_PACKS: DecorPackDef[] = [
  {
    id: 'savanna-shade',
    name: 'Savanna Shade Pack',
    description: 'An acacia tree, a rock pile and tufts of dry grass.',
    pieces: [
      { model: `${D}ZOO_Plant_Acacia_5x5.glb`, angle: 245, radius: 2.3 },
      { model: `${D}ZOO_Terrain_RockPile_2x2.glb`, angle: 330, radius: 1.8 },
      { model: `${D}ZOO_Plant_GrassClump_1x1.glb`, angle: 195, radius: 1.5, scale: 1.4 },
      { model: `${D}ZOO_Plant_GrassClump_1x1.glb`, angle: 25, radius: 1.6, scale: 1.2, rotation: 40 },
    ],
  },
  {
    id: 'tropical-oasis',
    name: 'Tropical Oasis Pack',
    description: 'A palm tree and leafy bushes around a cool pond.',
    pieces: [
      { model: `${D}ZOO_Plant_PalmTree_4x5.glb`, angle: 235, radius: 2.2 },
      { model: `${D}ZOO_Plant_BushRound_2x2.glb`, angle: 315, radius: 1.8 },
      { model: `${D}ZOO_Plant_BushRound_2x2.glb`, angle: 180, radius: 1.7, scale: 0.8, rotation: 70 },
      { model: `${D}ZOO_Pool_Centre_4x4.glb`, angle: 20, radius: 2.5, scale: 0.55 },
    ],
  },
  {
    id: 'keepers-corner',
    name: "Keeper's Corner Pack",
    description: 'A hay rack, hay bales, a feed bucket and a species sign.',
    pieces: [
      { model: `${D}ZOO_Habitat_HayRack_2x1.glb`, angle: 215, radius: 1.9 },
      { model: `${D}ZOO_Keeper_HayBales_2x1.glb`, angle: 320, radius: 1.8 },
      { model: `${D}ZOO_Keeper_FeedBucket_1x1.glb`, angle: 35, radius: 1.5 },
      { model: `${D}ZOO_Sign_SpeciesSign_1x1.glb`, angle: 150, radius: 1.7 },
    ],
  },
  {
    id: 'play-and-climb',
    name: 'Play & Climb Pack',
    description: 'Climbing logs, a scratching post and a feeding pole for enrichment.',
    pieces: [
      { model: `${D}ZOO_Habitat_ClimbingLogs_4x4.glb`, angle: 250, radius: 2.2, scale: 0.8 },
      { model: `${D}ZOO_Habitat_ScratchingPost_1x1.glb`, angle: 325, radius: 1.7 },
      { model: `${D}ZOO_Habitat_FeedingPole_1x1.glb`, angle: 195, radius: 1.7 },
    ],
  },
  {
    id: 'grand-promenade',
    name: 'Grand Promenade Pack',
    description: 'Lamp posts, a bench and a signpost to make a cosy plaza.',
    pieces: [
      { model: `${D}ZOO_Amenity_LampPost_1x1.glb`, angle: 205, radius: 1.9 },
      { model: `${D}ZOO_Amenity_LampPost_1x1.glb`, angle: 335, radius: 1.9 },
      { model: `${D}ZOO_Amenity_Bench_2x1.glb`, angle: 270, radius: 2.1 },
      { model: `${D}ZOO_Sign_DirectionSignpost_1x1.glb`, angle: 30, radius: 1.8 },
    ],
  },
];

export const DECOR_BY_ID: Record<string, DecorPackDef> = Object.fromEntries(DECOR_PACKS.map((d) => [d.id, d]));
