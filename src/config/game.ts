import type { DestinationDef } from '@/types';

// ═══════════════════════════════════════════════════════════════════════════════════════════
//  GAME RULES. The demo backend reads these; supabase/migrations/0004_seed_rules.sql mirrors them
//  (tests/db/rules-parity.test.ts fails if the two ever drift).
// ═══════════════════════════════════════════════════════════════════════════════════════════

export const ACTIVITY = {
  checkin: { baseCoins: 15, streakStepCoins: 5, maxStreakSteps: 6, xp: 10, points: 10 },
  care: {
    coins: 5,
    xp: 8,
    points: 4,
    animalXp: { feed: 12, play: 15, groom: 10 } as const,
  },
  explore: { xp: 20, animalXp: 25, points: 8, statCoinFactor: 2 },
} as const;

/**
 * Maximum verified activity points that repeatable activities (check-in, care, exploration) can
 * add per day. Quests are one-time per window so they are bounded by their own definitions.
 * The same cap applies to everyone — owning more animals never raises it.
 */
export const DAILY_ACTIVITY_POINT_CAP = 40;

export const PLAYER_MAX_LEVEL = 50;
export const ANIMAL_MAX_LEVEL = 10;

/** Cumulative XP required to BE at `level`. */
export const playerXpForLevel = (level: number) => 60 * level * (level - 1);
export const animalXpForLevel = (level: number) => 20 * level * (level - 1);

export function levelFromXp(xp: number, xpFor: (l: number) => number, max: number): number {
  let level = 1;
  while (level < max && xp >= xpFor(level + 1)) level += 1;
  return level;
}

export function checkInCoins(streak: number): number {
  const { baseCoins, streakStepCoins, maxStreakSteps } = ACTIVITY.checkin;
  return baseCoins + streakStepCoins * Math.min(Math.max(streak - 1, 0), maxStreakSteps);
}

export const DESTINATIONS: DestinationDef[] = [
  { id: 'sunny-savanna', name: 'Sunny Savanna Trek', description: 'A bright run across the golden grass. Agile animals find more.', stat: 'agility', baseCoins: 30, habitat: 'savanna' },
  { id: 'misty-forest', name: 'Misty Forest Walk', description: 'Quiet paths and curious smells. Curious animals shine here.', stat: 'curiosity', baseCoins: 30, habitat: 'forest' },
  { id: 'frosty-shore', name: 'Frosty Shore Dive', description: 'Cold water and slippery rocks. Hardy animals do best.', stat: 'vitality', baseCoins: 30, habitat: 'polar' },
  { id: 'lily-lagoon', name: 'Lily Lagoon Showcase', description: 'Show off for the lily pads. Charming animals earn extra.', stat: 'charm', baseCoins: 30, habitat: 'wetland' },
];
export const DESTINATION_BY_ID: Record<string, DestinationDef> = Object.fromEntries(DESTINATIONS.map((d) => [d.id, d]));

/** Peso-priced checkout and cash payouts stay OFF until business/legal/compliance review is done. */
export const FEATURE_FLAGS = {
  paymentsEnabled: false,
  payoutsEnabled: false,
} as const;

export const STAT_LABELS = {
  vitality: { label: 'Vitality', hint: 'Stamina and toughness' },
  agility: { label: 'Agility', hint: 'Speed and balance' },
  charm: { label: 'Charm', hint: 'Cuteness and crowd appeal' },
  curiosity: { label: 'Curiosity', hint: 'Nose for adventure' },
} as const;

/** Finding other players. (The same limits are enforced in the database functions.) */
export const SOCIAL = {
  /** A search needs at least this many characters (an empty search lists players to meet). */
  searchMinChars: 2,
  searchMaxChars: 24,
  searchLimit: 20,
  maxFriends: 100,
} as const;
