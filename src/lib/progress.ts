// Pure presentation maths shared by the demo backend and the Supabase adapter, so both build identical
// level bars, stats and collection entries from the same inputs.

import type { AnimalDef, CollectionEntry, LevelInfo, OwnedAnimal, ProductDef, Stats } from '@/types';
import { ANIMAL_MAX_LEVEL, PLAYER_MAX_LEVEL, animalXpForLevel, levelFromXp, playerXpForLevel } from '@/config/game';
import { RARITY_BY_ID } from '@/config/rarity';

export function levelInfo(xp: number): LevelInfo {
  const level = levelFromXp(xp, playerXpForLevel, PLAYER_MAX_LEVEL);
  const base = playerXpForLevel(level);
  if (level >= PLAYER_MAX_LEVEL) return { level, xp, xpIntoLevel: xp - base, xpForNext: null, pct: 1 };
  const span = playerXpForLevel(level + 1) - base;
  return { level, xp, xpIntoLevel: xp - base, xpForNext: span, pct: (xp - base) / span };
}

export function statsAt(def: AnimalDef, level: number): Stats {
  const out = {} as Stats;
  (Object.keys(def.baseStats) as (keyof Stats)[]).forEach((k) => {
    out[k] = Math.round(def.baseStats[k] + def.growth[k] * (level - 1));
  });
  return out;
}

/** The peso product that sells exactly this animal, if any (a convenience shortcut, never required). */
export function pesoProductFor(def: AnimalDef, products: readonly ProductDef[]): ProductDef | undefined {
  return products.find((p) => p.active && p.type === 'animal' && p.grants.length === 1 && p.grants[0].id === def.id);
}

export function buildCollectionEntry(def: AnimalDef, owned: OwnedAnimal | null, playerLevel: number, products: readonly ProductDef[]): CollectionEntry {
  const level = owned?.level ?? 1;
  let xpIntoLevel = 0;
  let xpForNext: number | null = null;
  if (owned) {
    const base = animalXpForLevel(owned.level);
    xpIntoLevel = owned.xp - base;
    xpForNext = owned.level >= ANIMAL_MAX_LEVEL ? null : animalXpForLevel(owned.level + 1) - base;
  }
  const product = pesoProductFor(def, products);
  return {
    def,
    owned,
    stats: statsAt(def, level),
    xpIntoLevel,
    xpForNext,
    unlocked: playerLevel >= def.acquisition.minPlayerLevel,
    pesoProductId: product?.id ?? null,
    pesoCentavos: product?.pesoCentavos ?? null,
  };
}

/** Collection value shown on the dashboard — rarity decides presentation and score only, never a financial return. */
export function collectionScoreOf(defs: readonly AnimalDef[]): number {
  return defs.reduce((n, d) => n + RARITY_BY_ID[d.rarity].collectionScore, 0);
}
