// What playing earns, and what Game Coins are for — worked out from the same config the game runs on
// (src/config), so the "How it works" table can never drift from the real rules.
//
// Deliberately absent: any conversion of Game Coins into money. Game Coins are not convertible and
// not withdrawable (see GAME_COIN_NOTICE); cash rewards come only from the funded monthly pool.

import { ACTIVITY, DAILY_ACTIVITY_POINT_CAP, DESTINATIONS, checkInCoins } from '@/config/game';
import { ANIMALS } from '@/config/animals';
import { PRODUCTS } from '@/config/products';
import { QUESTS } from '@/config/quests';
import { RARITIES } from '@/config/rarity';
import type { QuestCadence } from '@/types';
import { estimateShare, type ShareEstimate } from '@shared/rewards.ts';

export interface EarnRow { id: string; label: string; note: string; coins: string; xp: string; points: string }
export interface SpendRow { id: string; label: string; note: string; coins: string }

const fmt = (v: number) => v.toLocaleString('en-PH');
const span = (nums: number[], zero = '—') => {
  const lo = Math.min(...nums), hi = Math.max(...nums);
  if (hi === 0) return zero;
  return lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`;
};
const n = (v: number, zero = '—') => (v === 0 ? zero : fmt(v));

function questRow(cadence: QuestCadence, label: string, note: string): EarnRow | null {
  const list = QUESTS.filter((q) => q.active && q.cadence === cadence);
  if (!list.length) return null;
  return {
    id: `quest-${cadence}`, label, note,
    coins: span(list.map((q) => q.rewardCoins)),
    xp: span(list.map((q) => q.rewardXp)),
    points: span(list.map((q) => q.rewardPoints)),
  };
}

/** Everything you can earn by playing: Game Coins, XP and verified activity points. */
export function earningRows(): EarnRow[] {
  const streakMax = 1 + ACTIVITY.checkin.maxStreakSteps;
  const lowestExplore = Math.min(...DESTINATIONS.map((d) => d.baseCoins));
  const rows: (EarnRow | null)[] = [
    { id: 'checkin', label: 'Daily check-in', note: 'Once a day. More coins as your streak grows.', coins: span([checkInCoins(1), checkInCoins(streakMax)]), xp: n(ACTIVITY.checkin.xp), points: n(ACTIVITY.checkin.points) },
    { id: 'care', label: 'Care for an animal', note: 'Feed, play or groom — each once a day per animal.', coins: n(ACTIVITY.care.coins), xp: n(ACTIVITY.care.xp), points: n(ACTIVITY.care.points) },
    { id: 'explore', label: 'Exploration trip', note: 'Up to four trips a day. A matching stat earns more coins.', coins: `${lowestExplore}+`, xp: n(ACTIVITY.explore.xp), points: n(ACTIVITY.explore.points) },
    questRow('daily', 'Daily quests', 'Three fresh quests every day.'),
    questRow('weekly', 'Weekly challenges', 'Reset every Monday.'),
    questRow('seasonal', 'Seasonal event', 'Limited-time festival quests, with a keepsake item.'),
    questRow('milestone', 'Collection milestones', 'One-time rewards as your zoo grows.'),
  ];
  return rows.filter((r): r is EarnRow => r !== null);
}

export const DAILY_POINT_CAP = DAILY_ACTIVITY_POINT_CAP;

/** What Game Coins can be spent on, from the animal and product catalogues. */
export function spendRows(): SpendRow[] {
  const out: SpendRow[] = [];
  const starters = ANIMALS.filter((a) => a.active && a.acquisition.starter);
  if (starters.length) out.push({ id: 'starter', label: 'Your first animal', note: 'Pick one starter for free.', coins: 'Free' });
  for (const r of RARITIES) {
    const prices = ANIMALS.filter((a) => a.active && a.rarity === r.id).map((a) => a.acquisition.coinPrice);
    if (prices.length) out.push({ id: `animal-${r.id}`, label: `${r.label} animals`, note: `Unlock with Game Coins as you level up.`, coins: span(prices) });
  }
  for (const [type, label, note] of [
    ['cosmetic', 'Cosmetics', 'Backdrops, frames, pedestals and effects.'],
    ['decor', 'Habitat decorations', 'Props that appear in your zoo.'],
  ] as const) {
    const prices = PRODUCTS.filter((p) => p.active && p.type === type && p.coinPrice != null).map((p) => p.coinPrice as number);
    if (prices.length) out.push({ id: type, label, note, coins: span(prices) });
  }
  return out;
}

// ─────────────────────────── reward-share estimate (pesos come ONLY from the funded pool) ───────────────────────────

export { estimateShare };
export type { ShareEstimate };

/** Largest pool a "try it" box accepts (₱1,000,000.00), so typing can never overflow. */
export const MAX_EXAMPLE_POOL_CENTAVOS = 100_000_000;

/** "1,250.50" → 125050. Returns null for text that isn't an amount. Never returns a negative or unsafe number. */
export function pesosToCentavos(text: string): number | null {
  const clean = text.replace(/[,\s₱]/g, '');
  if (!/^\d*(\.\d{0,2})?$/.test(clean) || clean === '' || clean === '.') return null;
  const centavos = Math.round(parseFloat(clean) * 100);
  return Number.isSafeInteger(centavos) ? Math.min(centavos, MAX_EXAMPLE_POOL_CENTAVOS) : null;
}

export interface EstimateRow { points: number; estimate: ShareEstimate }

/** The same formula for several point totals, all against the same pool and the same field of other players. */
export function estimateTable(poolCentavos: number, othersEligiblePoints: number, pointLevels: readonly number[], opts?: { minPoints?: number; maxShareBps?: number }): EstimateRow[] {
  return pointLevels.map((points) => ({ points, estimate: estimateShare(poolCentavos, points, othersEligiblePoints, opts) }));
}
