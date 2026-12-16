// Runs the REAL SQL migrations in an in-process Postgres (PGlite) so the database rules are tested for real:
// append-only ledger, idempotency, daily caps, pool lifecycle, claim guards, row-level security.
//
// Supabase pieces that PGlite lacks are stubbed here (auth schema, auth.uid(), the three API roles).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf8');

export const MIGRATIONS = ['0001_schema', '0002_ledger_integrity', '0003_rls', '0004_seed_rules', '0005_functions', '0006_social', '0007_perf', '0008_oauth_names'].map((n) => `supabase/migrations/${n}.sql`);

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  -- Supabase grants new public objects to these roles by default; mimic it so the revokes in 0005 are really tested.
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Db = PGlite;
export const DEFAULT_NOW = '2026-12-10T04:00:00Z'; // 12:00 in Manila

export async function createDb(opts: { seed?: boolean } = {}): Promise<Db> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  for (const m of MIGRATIONS) await db.exec(read(m));
  if (opts.seed) await db.exec(read('supabase/seed.sql'));
  await db.exec(`update public.platform_flags set bool_value = true where key = 'allow_test_clock'`);
  await setNow(db, DEFAULT_NOW);
  return db;
}

export const setNow = (db: Db, iso: string) => db.query(`select set_config('app.now', $1, false)`, [iso]);
export const setUser = (db: Db, uid: string | null) => db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);

export async function newUser(db: Db, name: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [`${name.toLowerCase().replace(/\W+/g, '')}@example.test`, JSON.stringify({ display_name: name })],
  );
  return r.rows[0].id;
}
export const makeAdmin = (db: Db, id: string) => db.query(`update public.profiles set role = 'admin' where id = $1`, [id]);
export const verify = (db: Db, id: string) => db.query(`update public.profiles set verified = true where id = $1`, [id]);

export class RpcError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** Calls public.<fn>(args) as `uid` (like supabase.rpc) and maps the error hint to an API code. */
export async function rpc<T = any>(db: Db, uid: string | null, fn: string, ...args: unknown[]): Promise<T> {
  await setUser(db, uid);
  const params = args.map((_, i) => `$${i + 1}`).join(', ');
  const sql = `select public.${fn}(${params}) as r`;
  try {
    const res = await db.query<{ r: T }>(sql, args.map((a) => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a)) as unknown[]);
    return res.rows[0].r;
  } catch (e: any) {
    throw new RpcError(e.hint ?? e.code ?? 'error', e.message);
  }
}

/** Runs SQL as a restricted API role (what a browser holding the anon key / a player JWT can do). */
export async function asRole<T>(db: Db, role: 'anon' | 'authenticated' | 'service_role', uid: string | null, fn: () => Promise<T>): Promise<T> {
  await setUser(db, uid);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

export async function coins(db: Db, uid: string): Promise<number> {
  const r = await db.query<{ b: string }>(`select public._ledger_balance($1, 'coins') as b`, [uid]);
  return Number(r.rows[0].b);
}
export async function rewardBal(db: Db, uid: string): Promise<number> {
  const r = await db.query<{ b: string }>(`select public._ledger_balance($1, 'reward') as b`, [uid]);
  return Number(r.rows[0].b);
}

/** Expect a promise to fail; returns the error so callers can assert on code / message. */
export async function failure(p: Promise<unknown>): Promise<any> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('Expected the call to fail, but it succeeded.');
}
