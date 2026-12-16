import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDb, type Db } from './harness';

let db: Db;
beforeAll(async () => {
  db = await createDb();
});
afterAll(async () => {
  await db.close();
});

test('all migrations apply', async () => {
  const r = await db.query<{ n: string }>(
    `select count(*)::text as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname like 'rpc\\_%'`,
  );
  expect(Number(r.rows[0].n)).toBeGreaterThan(30);
});
