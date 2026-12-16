import type { QuestDef, SeasonInfo } from '@/types';

// Quest definitions. Design rules (enforced by tests/unit/config.test.ts):
//   • Every quest that awards reward points (rewardPoints > 0) is completable with ONE animal —
//     buying more animals never gives you more points.
//   • Explorer Plus quests and collection milestones award ZERO reward points.

export const SEASONS: SeasonInfo[] = [
  {
    id: 'winter-lights',
    name: 'Winter Lights Festival',
    description: 'The zoo is strung with lanterns. Take lantern walks and keep everyone cosy to earn festival rewards.',
    startsAt: '2026-12-01T00:00:00+08:00',
    endsAt: '2027-01-06T23:59:59+08:00',
  },
];

export const QUESTS: QuestDef[] = [
  // Daily rotation — three are picked each day ----------------------------------------------
  { id: 'd-checkin', cadence: 'daily', title: 'Morning Greeting', description: 'Check in at the zoo gate.', metric: 'checkin', target: 1, rewardCoins: 20, rewardXp: 10, rewardPoints: 5, active: true },
  { id: 'd-feed', cadence: 'daily', title: 'Snack Time', description: 'Feed any animal.', metric: 'care_feed', target: 1, rewardCoins: 25, rewardXp: 15, rewardPoints: 5, active: true },
  { id: 'd-play', cadence: 'daily', title: 'Playtime', description: 'Play with any animal.', metric: 'care_play', target: 1, rewardCoins: 25, rewardXp: 15, rewardPoints: 5, active: true },
  { id: 'd-groom', cadence: 'daily', title: 'Spa Day', description: 'Groom any animal.', metric: 'care_groom', target: 1, rewardCoins: 25, rewardXp: 15, rewardPoints: 5, active: true },
  { id: 'd-explore', cadence: 'daily', title: 'Trailblazer', description: 'Complete one exploration.', metric: 'explore', target: 1, rewardCoins: 30, rewardXp: 20, rewardPoints: 5, active: true },
  { id: 'd-care3', cadence: 'daily', title: 'Caring Hands', description: 'Do three care activities.', metric: 'care_any', target: 3, rewardCoins: 40, rewardXp: 25, rewardPoints: 8, active: true },

  // Weekly challenges ----------------------------------------------------------------------
  { id: 'w-care-days', cadence: 'weekly', title: 'Caring Week', description: 'Care for your animals on 5 different days this week.', metric: 'care_days', target: 5, rewardCoins: 150, rewardXp: 60, rewardPoints: 15, active: true },
  { id: 'w-explore', cadence: 'weekly', title: "Explorer's Week", description: 'Complete 7 explorations this week.', metric: 'explore', target: 7, rewardCoins: 150, rewardXp: 60, rewardPoints: 12, active: true },
  { id: 'w-streak', cadence: 'weekly', title: 'Streak Keeper', description: 'Check in on 5 different days this week.', metric: 'checkin_days', target: 5, rewardCoins: 120, rewardXp: 50, rewardPoints: 10, active: true },

  // Seasonal event -------------------------------------------------------------------------
  { id: 's-lantern', cadence: 'seasonal', seasonId: 'winter-lights', title: 'Lantern Walk', description: 'Complete 5 explorations during the festival.', metric: 'explore', target: 5, rewardCoins: 120, rewardXp: 50, rewardPoints: 10, rewardItem: { kind: 'cosmetic', id: 'snow' }, active: true },
  { id: 's-cozy', cadence: 'seasonal', seasonId: 'winter-lights', title: 'Cozy Care', description: 'Do 10 care activities during the festival.', metric: 'care_any', target: 10, rewardCoins: 150, rewardXp: 60, rewardPoints: 10, rewardItem: { kind: 'cosmetic', id: 'festive-lights' }, active: true },

  // Explorer Plus extras (coins + XP only, no reward points) ----------------------------------
  { id: 'p-journal', cadence: 'plus', title: "Explorer's Journal", description: 'Complete two explorations today.', metric: 'explore', target: 2, rewardCoins: 45, rewardXp: 40, rewardPoints: 0, active: true },
  { id: 'p-picnic', cadence: 'plus', title: 'Picnic Basket', description: 'Do four care activities today.', metric: 'care_any', target: 4, rewardCoins: 45, rewardXp: 40, rewardPoints: 0, active: true },

  // Collection milestones (one-time, zero reward points) --------------------------------------
  { id: 'm-herd3', cadence: 'milestone', title: 'Growing Herd', description: 'Collect 3 animals.', metric: 'animals_owned', target: 3, rewardCoins: 100, rewardXp: 50, rewardPoints: 0, active: true },
  { id: 'm-herd5', cadence: 'milestone', title: 'Safari Party', description: 'Collect 5 animals.', metric: 'animals_owned', target: 5, rewardCoins: 250, rewardXp: 120, rewardPoints: 0, active: true },
  { id: 'm-all', cadence: 'milestone', title: 'Complete Collection', description: 'Collect all 9 animals.', metric: 'animals_owned', target: 9, rewardCoins: 500, rewardXp: 300, rewardPoints: 0, rewardItem: { kind: 'cosmetic', id: 'gold-leaf' }, active: true },
  { id: 'm-rare', cadence: 'milestone', title: 'Rare Find', description: 'Collect a Rare or better animal.', metric: 'rare_owned', target: 1, rewardCoins: 100, rewardXp: 60, rewardPoints: 0, active: true },
  { id: 'm-loved', cadence: 'milestone', title: 'Well Loved', description: 'Raise any animal to level 5.', metric: 'max_animal_level', target: 5, rewardCoins: 150, rewardXp: 80, rewardPoints: 0, active: true },
  { id: 'm-level5', cadence: 'milestone', title: 'Seasoned Explorer', description: 'Reach player level 5.', metric: 'player_level', target: 5, rewardCoins: 200, rewardXp: 0, rewardPoints: 0, active: true },
];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
export const DAILY_QUEST_COUNT = 3;
