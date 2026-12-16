// ═════════════════════════════════════════════════════════════════════════════════════════════
//  ANIMAL CATALOG — the single source of truth for every animal in the game.
// ═════════════════════════════════════════════════════════════════════════════════════════════
//
//  HOW TO ADD A NEW ANIMAL
//    1. Drop the .glb into  public/models/animals/   (or set `image` to a 2-D picture instead).
//    2. Add ONE entry to ANIMALS below. Nothing else in the app hard-codes asset paths.
//    3. (Optional) add a peso product for it in  src/config/products.ts.
//
//  `model` is a path relative to /public. Set it to `null` (or point it at a missing file) and the
//  app shows a clean placeholder instead of breaking — it never invents replacement artwork.
//
//  The `clips` names must match the animation names stored inside the .glb file.
//  Rarity affects presentation and the display-only "Collection Score" — never a financial return.

import type { AnimalClip, AnimalDef } from '@/types';

const MODEL_DIR = 'models/animals/';

/** Builds clip entries using the pack's `<Species>_<Clip>` naming convention. */
function clips(prefix: string, names: string[]): AnimalClip[] {
  return names.map((n) => ({ id: n.toLowerCase(), name: `${prefix}_${n}`, label: n.replace(/([a-z])([A-Z])/g, '$1 $2') }));
}

export const ANIMALS: AnimalDef[] = [
  {
    id: 'flamingo',
    name: 'Flamingo',
    species: 'Greater Flamingo',
    title: 'Pink Pose Master',
    rarity: 'common',
    habitat: 'wetland',
    description:
      'A rosy wader that loves an audience. Flamingo balances on one leg, flaps for attention and always finds the shallowest, sunniest spot in the lagoon.',
    funFact: "A flamingo's pink colour comes from pigments in the food it eats.",
    model: `${MODEL_DIR}ZOO_Animal_Flamingo_1x1.glb`,
    clips: clips('Flamingo', ['Idle', 'Walk', 'Peck', 'Flap', 'Display']),
    careClips: { feed: 'peck', play: 'display', groom: 'flap' },
    baseStats: { vitality: 3, agility: 5, charm: 7, curiosity: 4 },
    growth: { vitality: 0.3, agility: 0.5, charm: 0.6, curiosity: 0.4 },
    acquisition: { coinPrice: 300, minPlayerLevel: 1, starter: true },
    active: true,
  },
  {
    id: 'harbor-seal',
    name: 'Harbor Seal',
    species: 'Harbor Seal',
    title: 'Splashy Sunbather',
    rarity: 'common',
    habitat: 'polar',
    description:
      'Round, curious and always ready for a belly-slide. Harbor Seal scoots across the rocks, dives for fun and greets every visitor with a whiskery grin.',
    funFact: 'Harbor seals can hold their breath for many minutes on a single dive.',
    model: `${MODEL_DIR}ZOO_Animal_HarborSeal_1x2.glb`,
    clips: clips('HarborSeal', ['Idle', 'Scoot', 'Swim']),
    careClips: { feed: 'scoot', play: 'swim', groom: 'idle' },
    baseStats: { vitality: 5, agility: 5, charm: 6, curiosity: 3 },
    growth: { vitality: 0.4, agility: 0.4, charm: 0.5, curiosity: 0.3 },
    acquisition: { coinPrice: 300, minPlayerLevel: 1, starter: true },
    active: true,
  },
  {
    id: 'emperor-penguin',
    name: 'Emperor Penguin',
    species: 'Emperor Penguin',
    title: 'Dapper Waddler',
    rarity: 'common',
    habitat: 'polar',
    description:
      'Always dressed for dinner. Emperor Penguin waddles with great dignity, slides on its tummy when nobody is watching and adores a cold, crisp morning.',
    funFact: 'Emperor penguins huddle together in big groups to share warmth.',
    model: `${MODEL_DIR}ZOO_Animal_EmperorPenguin_1x1.glb`,
    clips: clips('EmperorPenguin', ['Idle', 'Waddle', 'Swim', 'Slide']),
    careClips: { feed: 'waddle', play: 'slide', groom: 'swim' },
    baseStats: { vitality: 5, agility: 4, charm: 6, curiosity: 5 },
    growth: { vitality: 0.4, agility: 0.4, charm: 0.5, curiosity: 0.4 },
    acquisition: { coinPrice: 300, minPlayerLevel: 1, starter: true },
    active: true,
  },
  {
    id: 'crocodile',
    name: 'Crocodile',
    species: 'Nile Crocodile',
    title: 'Riverbank Grump',
    rarity: 'uncommon',
    habitat: 'wetland',
    description:
      'Looks grumpy, secretly a softie. Crocodile lounges at the water’s edge, crawls with surprising speed and clacks its jaws when it is happy.',
    funFact: "Crocodiles can't stick out their tongues.",
    model: `${MODEL_DIR}ZOO_Animal_Crocodile_1x4.glb`,
    clips: clips('Crocodile', ['Idle', 'Crawl', 'Snap']),
    careClips: { feed: 'snap', play: 'crawl', groom: 'idle' },
    baseStats: { vitality: 8, agility: 5, charm: 3, curiosity: 5 },
    growth: { vitality: 0.6, agility: 0.5, charm: 0.3, curiosity: 0.5 },
    acquisition: { coinPrice: 800, minPlayerLevel: 2 },
    active: true,
  },
  {
    id: 'giraffe',
    name: 'Giraffe',
    species: 'Masai Giraffe',
    title: 'Treetop Browser',
    rarity: 'uncommon',
    habitat: 'savanna',
    description:
      'Tall, gentle and endlessly nosy. Giraffe peeks over every fence, nibbles the highest leaves and strolls the savanna as if it owns the horizon.',
    funFact: "A giraffe's tongue can be around 45 cm long.",
    model: `${MODEL_DIR}ZOO_Animal_Giraffe_1x3.glb`,
    clips: clips('Giraffe', ['Idle', 'Walk', 'Eat', 'Browse']),
    careClips: { feed: 'eat', play: 'browse', groom: 'walk' },
    baseStats: { vitality: 6, agility: 7, charm: 6, curiosity: 6 },
    growth: { vitality: 0.5, agility: 0.6, charm: 0.5, curiosity: 0.5 },
    acquisition: { coinPrice: 800, minPlayerLevel: 2 },
    active: true,
  },
  {
    id: 'gorilla',
    name: 'Gorilla',
    species: 'Western Gorilla',
    title: 'Gentle Giant',
    rarity: 'rare',
    habitat: 'forest',
    description:
      'Strong, thoughtful and a little bit of a show-off. Gorilla thumps its chest to say hello, tidies its leafy nest and keeps a watchful eye on its friends.',
    funFact: 'Gorillas build a fresh sleeping nest of leaves almost every night.',
    model: `${MODEL_DIR}ZOO_Animal_Gorilla_1x2.glb`,
    clips: clips('Gorilla', ['Idle', 'Walk', 'Eat', 'ChestBeat']),
    careClips: { feed: 'eat', play: 'chestbeat', groom: 'walk' },
    baseStats: { vitality: 9, agility: 6, charm: 5, curiosity: 7 },
    growth: { vitality: 0.7, agility: 0.5, charm: 0.4, curiosity: 0.7 },
    acquisition: { coinPrice: 2000, minPlayerLevel: 4 },
    active: true,
  },
  {
    id: 'giant-panda',
    name: 'Giant Panda',
    species: 'Giant Panda',
    title: 'Bamboo Daydreamer',
    rarity: 'epic',
    habitat: 'forest',
    description:
      'Fluffy, sleepy and impossibly charming. Giant Panda munches bamboo with total focus, shakes its head at silly jokes and collects hugs from everyone.',
    funFact: 'Giant pandas can spend up to 14 hours a day eating bamboo.',
    model: `${MODEL_DIR}ZOO_Animal_GiantPanda_1x2.glb`,
    clips: clips('GiantPanda', ['Idle', 'Walk', 'Eat', 'HeadShake']),
    careClips: { feed: 'eat', play: 'headshake', groom: 'walk' },
    baseStats: { vitality: 7, agility: 4, charm: 10, curiosity: 5 },
    growth: { vitality: 0.6, agility: 0.4, charm: 0.9, curiosity: 0.5 },
    acquisition: { coinPrice: 4000, minPlayerLevel: 6 },
    active: true,
  },
  {
    id: 'elephant',
    name: 'Elephant',
    species: 'African Elephant',
    title: 'Wise Wanderer',
    rarity: 'epic',
    habitat: 'savanna',
    description:
      'Big-hearted and never forgets a friend. Elephant swings its trunk to greet the morning, stomps through the savanna dust and shares every snack.',
    funFact: "An elephant's trunk has no bones — it is all muscle.",
    model: `${MODEL_DIR}ZOO_Animal_Elephant_3x3.glb`,
    clips: clips('Elephant', ['Idle', 'Walk', 'Eat', 'TrunkSwing']),
    careClips: { feed: 'eat', play: 'trunkswing', groom: 'walk' },
    baseStats: { vitality: 10, agility: 3, charm: 7, curiosity: 6 },
    growth: { vitality: 0.9, agility: 0.3, charm: 0.6, curiosity: 0.6 },
    acquisition: { coinPrice: 4000, minPlayerLevel: 6 },
    active: true,
  },
  {
    id: 'lion',
    name: 'Lion',
    species: 'African Lion',
    title: 'King of the Savanna',
    rarity: 'legendary',
    habitat: 'savanna',
    description:
      'Golden, proud and a natural leader. Lion surveys the plains from the tallest rock, lets out a mighty roar at sunrise and guards the whole zoo with a warm heart.',
    funFact: 'Lions are the only big cats that live in social groups called prides.',
    model: `${MODEL_DIR}ZOO_Animal_Lion_1x3.glb`,
    clips: clips('Lion', ['Idle', 'Walk', 'Eat', 'Roar']),
    careClips: { feed: 'eat', play: 'roar', groom: 'walk' },
    baseStats: { vitality: 8, agility: 8, charm: 9, curiosity: 5 },
    growth: { vitality: 0.8, agility: 0.7, charm: 0.8, curiosity: 0.5 },
    acquisition: { coinPrice: 7000, minPlayerLevel: 8 },
    active: true,
  },
];

export const ANIMAL_BY_ID: Record<string, AnimalDef> = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));
export const STARTER_ANIMAL_IDS = ANIMALS.filter((a) => a.acquisition.starter).map((a) => a.id);
