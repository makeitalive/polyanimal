import type { QuestMetric } from '@/types';

export interface QuestDestination {
  /** In-app route that lets the player make progress on this quest. */
  to: string;
  /** Short verb for the button, e.g. "Care" or "Explore". */
  label: string;
}

/**
 * Where to send a player who taps a quest. Keyed by what the quest measures, so a new quest in
 * src/config/quests.ts needs no extra wiring. (tests/unit/quests.test.ts checks every metric is covered.)
 */
const DESTINATIONS: Record<QuestMetric, QuestDestination> = {
  checkin: { to: '/play?tab=daily', label: 'Check in' },
  checkin_days: { to: '/play?tab=daily', label: 'Check in' },
  care_feed: { to: '/play?tab=care', label: 'Care' },
  care_play: { to: '/play?tab=care', label: 'Care' },
  care_groom: { to: '/play?tab=care', label: 'Care' },
  care_any: { to: '/play?tab=care', label: 'Care' },
  care_days: { to: '/play?tab=care', label: 'Care' },
  explore: { to: '/play?tab=explore', label: 'Explore' },
  animals_owned: { to: '/collection', label: 'Collect' },
  rare_owned: { to: '/collection', label: 'Collect' },
  max_animal_level: { to: '/play?tab=care', label: 'Care' },
  player_level: { to: '/play?tab=daily', label: 'Play' },
};

export function questDestination(metric: QuestMetric): QuestDestination {
  return DESTINATIONS[metric];
}

/** Locked quests (Explorer Plus extras) lead to the membership page instead. */
export const PLUS_DESTINATION: QuestDestination = { to: '/membership', label: 'Unlock' };
