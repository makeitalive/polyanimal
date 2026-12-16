import type { Rarity } from '@/types';

// Rarity controls PRESENTATION (colours, frame, glow) and a display-only "Collection Score".
// It is never a monetary value and never promises a financial return.

export interface RarityConfig {
  id: Rarity;
  label: string;
  order: number;
  /** Display-only score used for collection progress and the profile. */
  collectionScore: number;
  stars: number;
  blurb: string;
}

export const RARITIES: RarityConfig[] = [
  { id: 'common', label: 'Common', order: 1, collectionScore: 10, stars: 1, blurb: 'Friendly faces found all over the zoo.' },
  { id: 'uncommon', label: 'Uncommon', order: 2, collectionScore: 25, stars: 2, blurb: 'A little harder to spot.' },
  { id: 'rare', label: 'Rare', order: 3, collectionScore: 60, stars: 3, blurb: 'Only the keenest explorers meet these.' },
  { id: 'epic', label: 'Epic', order: 4, collectionScore: 120, stars: 4, blurb: 'Showstoppers with big personalities.' },
  { id: 'legendary', label: 'Legendary', order: 5, collectionScore: 250, stars: 5, blurb: 'The stuff of zoo legend.' },
];

export const RARITY_BY_ID: Record<Rarity, RarityConfig> = Object.fromEntries(RARITIES.map((r) => [r.id, r])) as Record<Rarity, RarityConfig>;

export const rarityRank = (r: Rarity) => RARITY_BY_ID[r].order;
