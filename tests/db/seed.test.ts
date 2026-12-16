import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { ANIMALS } from '@/config/animals';
import { COSMETICS, DECOR_PACKS } from '@/config/cosmetics';
import { PRODUCTS } from '@/config/products';
import { QUESTS } from '@/config/quests';
import { createDb, type Db } from './harness';
import { buildSeedSql } from './seedSql';

const seedPath = fileURLToPath(new URL('../../supabase/seed.sql', import.meta.url));

const fresh = buildSeedSql();
if (process.env.UPDATE_SEED) writeFileSync(seedPath, fresh, 'utf8'); // refresh BEFORE the database tests load it

test('supabase/seed.sql is generated from src/config (run UPDATE_SEED=1 npm run test:db to refresh)', () => {
  expect(readFileSync(seedPath, 'utf8')).toBe(fresh);
});

let db: Db;
beforeAll(async () => {
  db = await createDb({ seed: true });
});
afterAll(async () => {
  await db.close();
});

test('the seed loads and every catalogue row lands', async () => {
  const count = async (t: string) => Number((await db.query<{ n: string }>(`select count(*)::text as n from public.${t}`)).rows[0].n);
  expect(await count('animals')).toBe(ANIMALS.length);
  expect(await count('products')).toBe(PRODUCTS.length);
  expect(await count('quest_defs')).toBe(QUESTS.length);
  expect(await count('cosmetics')).toBe(COSMETICS.length);
  expect(await count('decor_packs')).toBe(DECOR_PACKS.length);
});

test('seeding twice changes nothing (admin edits are never overwritten)', async () => {
  await db.query(`update public.animals set coin_price = 777 where id = $1`, [ANIMALS[0].id]);
  await db.exec(readFileSync(seedPath, 'utf8'));
  const r = await db.query<{ coin_price: number }>(`select coin_price from public.animals where id = $1`, [ANIMALS[0].id]);
  expect(r.rows[0].coin_price).toBe(777);
});

test('seeded quests respect the fair-play rule: membership quests and milestones carry no reward points', () => {
  for (const q of QUESTS) if (q.cadence === 'plus' || q.cadence === 'milestone') expect(q.rewardPoints, q.id).toBe(0);
});
