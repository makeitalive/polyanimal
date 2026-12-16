// The SQL rules (game_rules, destinations, seasons, level maths) must match the TypeScript config the demo backend
// and the UI use. If someone changes one side and not the other, this test fails.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { REWARD_POOL_CAP_BPS, MIN_POINTS_FOR_REWARD, MAX_SHARE_BPS, MIN_CLAIM_CENTAVOS } from '@shared/rewards.ts';
import {
  ACTIVITY, ANIMAL_MAX_LEVEL, DAILY_ACTIVITY_POINT_CAP, DESTINATIONS, PLAYER_MAX_LEVEL, animalXpForLevel, levelFromXp, playerXpForLevel,
} from '@/config/game';
import { EXPLORER_PLUS } from '@/config/products';
import { DAILY_QUEST_COUNT, SEASONS } from '@/config/quests';
import { createDb, type Db } from './harness';

let db: Db;
beforeAll(async () => {
  db = await createDb({ seed: true });
});
afterAll(async () => {
  await db.close();
});

test('game_rules mirror src/config', async () => {
  const rows = (await db.query<{ key: string; value: string }>(`select key, value::text from public.game_rules`)).rows;
  const sqlRules = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  const expected: Record<string, number> = {
    checkin_base_coins: ACTIVITY.checkin.baseCoins,
    checkin_streak_step_coins: ACTIVITY.checkin.streakStepCoins,
    checkin_max_streak_steps: ACTIVITY.checkin.maxStreakSteps,
    checkin_xp: ACTIVITY.checkin.xp,
    checkin_points: ACTIVITY.checkin.points,
    care_coins: ACTIVITY.care.coins,
    care_xp: ACTIVITY.care.xp,
    care_points: ACTIVITY.care.points,
    care_animal_xp_feed: ACTIVITY.care.animalXp.feed,
    care_animal_xp_play: ACTIVITY.care.animalXp.play,
    care_animal_xp_groom: ACTIVITY.care.animalXp.groom,
    explore_xp: ACTIVITY.explore.xp,
    explore_animal_xp: ACTIVITY.explore.animalXp,
    explore_points: ACTIVITY.explore.points,
    explore_stat_coin_factor: ACTIVITY.explore.statCoinFactor,
    daily_activity_point_cap: DAILY_ACTIVITY_POINT_CAP,
    player_max_level: PLAYER_MAX_LEVEL,
    animal_max_level: ANIMAL_MAX_LEVEL,
    player_xp_factor: playerXpForLevel(2) / 2, // 60·L·(L−1)
    animal_xp_factor: animalXpForLevel(2) / 2,
    daily_quest_count: DAILY_QUEST_COUNT,
    pool_cap_bps: REWARD_POOL_CAP_BPS,
    min_points_for_reward: MIN_POINTS_FOR_REWARD,
    max_share_bps: MAX_SHARE_BPS,
    min_claim_centavos: MIN_CLAIM_CENTAVOS,
    plus_period_days: EXPLORER_PLUS.periodDays,
    welcome_coins: 100,
  };
  expect(sqlRules).toEqual(expected);
});

test('the pool cap can never be configured above 20%', async () => {
  await db.query(`update public.game_rules set value = 5000 where key = 'pool_cap_bps'`);
  const r = await db.query<{ f: any }>(`select public._finance_summary('2026-11') as f`);
  expect(r.rows[0].f.maxPool).toBe(0); // no records yet
  await db.query(`insert into public.finance_records (kind, period, amount_centavos, status, description) values ('revenue', '2026-11', 100000, 'collected', 'x')`);
  const capped = await db.query<{ f: any }>(`select public._finance_summary('2026-11') as f`);
  expect(capped.rows[0].f.maxPool).toBe(20_000); // 20% of 100,000 even though the rule row says 50%
  await db.query(`update public.game_rules set value = 2000 where key = 'pool_cap_bps'`);
});

test('destinations and seasons mirror src/config', async () => {
  const d = (await db.query<{ id: string; stat: string; base_coins: number }>(`select id, stat, base_coins from public.destinations order by id`)).rows;
  expect(d).toEqual(DESTINATIONS.map((x) => ({ id: x.id, stat: x.stat, base_coins: x.baseCoins })).sort((a, b) => (a.id < b.id ? -1 : 1)));
  const s = (await db.query<{ id: string; name: string; starts_at: string; ends_at: string }>(`select id, name, starts_at::text, ends_at::text from public.seasons order by id`)).rows;
  expect(s.map((x) => [x.id, x.name, new Date(x.starts_at).getTime(), new Date(x.ends_at).getTime()])).toEqual(
    SEASONS.map((x) => [x.id, x.name, new Date(x.startsAt).getTime(), new Date(x.endsAt).getTime()]),
  );
});

test('player and animal level maths agree for every XP value that matters', async () => {
  const check = async (fn: string, xpFor: (l: number) => number, max: number) => {
    const probes = new Set<number>([0, 1]);
    for (let l = 2; l <= max + 1; l += 1) [xpFor(l) - 1, xpFor(l), xpFor(l) + 1].forEach((v) => probes.add(Math.max(0, v)));
    probes.add(xpFor(max) * 3);
    for (const xp of probes) {
      const r = await db.query<{ l: number }>(`select public.${fn}($1::bigint) as l`, [xp]);
      expect(r.rows[0].l, `${fn}(${xp})`).toBe(levelFromXp(xp, xpFor, max));
    }
  };
  await check('_player_level', playerXpForLevel, PLAYER_MAX_LEVEL);
  await check('_animal_level', animalXpForLevel, ANIMAL_MAX_LEVEL);
});

test('check-in coins agree with the config formula for every streak length', async () => {
  for (let streak = 1; streak <= 12; streak += 1) {
    const r = await db.query<{ c: number }>(`select public._checkin_coins($1) as c`, [streak]);
    const cfg = ACTIVITY.checkin.baseCoins + ACTIVITY.checkin.streakStepCoins * Math.min(Math.max(streak - 1, 0), ACTIVITY.checkin.maxStreakSteps);
    expect(r.rows[0].c, `streak ${streak}`).toBe(cfg);
  }
});
