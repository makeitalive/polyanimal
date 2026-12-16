// Tapping a quest takes the player to the place where they can make progress on it.
import { describe, expect, test } from 'vitest';
import { QUESTS } from '@/config/quests';
import { PLUS_DESTINATION, questDestination } from '@/lib/quests';
import type { QuestMetric } from '@/types';

const ALL_METRICS: QuestMetric[] = [
  'checkin', 'checkin_days', 'care_feed', 'care_play', 'care_groom', 'care_any', 'care_days',
  'explore', 'animals_owned', 'rare_owned', 'max_animal_level', 'player_level',
];

const VALID = /^\/(play\?tab=(daily|care|explore|quests)|collection|shop|membership)$/;

describe('questDestination', () => {
  test('every quest metric has a destination that is a real page', () => {
    for (const m of ALL_METRICS) {
      const d = questDestination(m);
      expect(d.to, m).toMatch(VALID);
      expect(d.label.length, m).toBeGreaterThan(0);
    }
  });

  test('every quest in the config leads somewhere', () => {
    for (const q of QUESTS) expect(questDestination(q.metric), q.id).toBeDefined();
  });

  test('sends players to the right activity', () => {
    expect(questDestination('care_feed').to).toBe('/play?tab=care');
    expect(questDestination('care_any').to).toBe('/play?tab=care');
    expect(questDestination('explore').to).toBe('/play?tab=explore');
    expect(questDestination('checkin').to).toBe('/play?tab=daily');
    expect(questDestination('animals_owned').to).toBe('/collection');
  });

  test('locked Explorer Plus quests lead to the membership page', () => {
    expect(PLUS_DESTINATION.to).toBe('/membership');
  });
});
