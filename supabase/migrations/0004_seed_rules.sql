-- Game rules. These mirror src/config/game.ts and src/config/quests.ts; tests/db/rules-parity.test.ts
-- fails if the two ever drift. The RPCs read these rows — never hard-coded numbers.

insert into public.game_rules (key, value) values
  ('checkin_base_coins', 15), ('checkin_streak_step_coins', 5), ('checkin_max_streak_steps', 6), ('checkin_xp', 10), ('checkin_points', 10),
  ('care_coins', 5), ('care_xp', 8), ('care_points', 4),
  ('care_animal_xp_feed', 12), ('care_animal_xp_play', 15), ('care_animal_xp_groom', 10),
  ('explore_xp', 20), ('explore_animal_xp', 25), ('explore_points', 8), ('explore_stat_coin_factor', 2),
  ('daily_activity_point_cap', 40),
  ('player_max_level', 50), ('animal_max_level', 10), ('player_xp_factor', 60), ('animal_xp_factor', 20),
  ('daily_quest_count', 3),
  ('pool_cap_bps', 2000), ('min_points_for_reward', 150), ('max_share_bps', 2000), ('min_claim_centavos', 5000),
  ('plus_period_days', 30), ('welcome_coins', 100);

insert into public.destinations (id, stat, base_coins) values
  ('sunny-savanna', 'agility', 30), ('misty-forest', 'curiosity', 30), ('frosty-shore', 'vitality', 30), ('lily-lagoon', 'charm', 30);

insert into public.seasons (id, name, description, starts_at, ends_at) values
  ('winter-lights', 'Winter Lights Festival', 'The zoo is strung with lanterns. Take lantern walks and keep everyone cosy to earn festival rewards.',
   '2026-12-01T00:00:00+08:00', '2027-01-06T23:59:59+08:00');
