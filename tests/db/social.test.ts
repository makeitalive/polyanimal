// Player search, friends and public profiles — against the REAL SQL (migration 0006) in an in-process Postgres.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { STARTER_ANIMAL_IDS } from '@/config/animals';
import { asRole, createDb, failure, makeAdmin, newUser, rpc, type Db } from './harness';

let db: Db;
let alice: string, bob: string, carol: string, boss: string;
let n = 0;
const key = () => `social-key-${++n}-${Math.random().toString(36).slice(2, 8)}`;
const sql = async <T = any>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;

const SUMMARY_KEYS = ['animalsOwned', 'avatarAnimalId', 'displayName', 'isFriend', 'isMe', 'level', 'playerId', 'plus', 'title'];
const PROFILE_KEYS = [...SUMMARY_KEYS, 'collection', 'featuredAnimalId', 'memberSince'].sort();

beforeAll(async () => {
  db = await createDb({ seed: true });
  alice = await newUser(db, 'Alice Maple');
  bob = await newUser(db, 'Bobby Maple');
  carol = await newUser(db, 'Carol Fern');
  boss = await newUser(db, 'The Boss');
  await makeAdmin(db, boss);
  await rpc(db, bob, 'rpc_choose_starter', STARTER_ANIMAL_IDS[0], key());
});
afterAll(async () => {
  await db.close();
});

describe('rpc_search_players', () => {
  test('finds names containing the text, ignoring case; prefix matches first', async () => {
    const r = await rpc(db, carol, 'rpc_search_players', 'MAPLE');
    expect(r.map((p: any) => p.displayName).sort()).toEqual(['Alice Maple', 'Bobby Maple']);
    const prefix = await rpc(db, carol, 'rpc_search_players', 'bob');
    expect(prefix.map((p: any) => p.displayName)).toEqual(['Bobby Maple']);
    // "ma" appears inside both names but starts neither, so they come back alphabetically
    const contains = await rpc(db, alice, 'rpc_search_players', 'ma');
    expect(contains.map((p: any) => p.displayName)).toEqual(['Alice Maple', 'Bobby Maple']); // neither starts with "ma": alphabetical
    // …whereas a name that STARTS with the text wins over one that only contains it
    await newUser(db, 'Scarlet Ray');
    expect((await rpc(db, bob, 'rpc_search_players', 'ca')).map((p: any) => p.displayName)).toEqual(['Carol Fern', 'Scarlet Ray']);
  });

  test('returns only public fields — and never admins', async () => {
    const r = await rpc(db, alice, 'rpc_search_players', '');
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(Object.keys(p).sort()).toEqual(SUMMARY_KEYS);
    expect(r.map((p: any) => p.displayName)).not.toContain('The Boss');
    expect(r.map((p: any) => p.displayName)).not.toContain('Alice Maple'); // "players to meet" leaves the searcher out
    expect((await rpc(db, alice, 'rpc_search_players', 'boss'))).toEqual([]);
  });

  test('wildcards in the text are plain characters', async () => {
    expect(await rpc(db, alice, 'rpc_search_players', '%%')).toEqual([]);
    expect(await rpc(db, alice, 'rpc_search_players', '__')).toEqual([]);
    expect(await rpc(db, alice, 'rpc_search_players', "x'); drop table --")).toEqual([]);
    expect(Number((await sql(`select count(*)::int as n from public.profiles`))[0].n)).toBeGreaterThan(3);
  });

  test('needs 2–24 characters (or nothing), and a signed-in, active player', async () => {
    expect((await failure(rpc(db, alice, 'rpc_search_players', 'a'))).code).toBe('validation');
    expect((await failure(rpc(db, alice, 'rpc_search_players', 'x'.repeat(25)))).code).toBe('validation');
    expect((await failure(rpc(db, null, 'rpc_search_players', 'maple'))).code).toBe('not_signed_in');
  });

  test('the list is capped at 20', async () => {
    for (let i = 0; i < 22; i++) await newUser(db, `Crowd ${String(i).padStart(2, '0')}`);
    expect((await rpc(db, alice, 'rpc_search_players', 'crowd')).length).toBe(20);
    expect((await rpc(db, alice, 'rpc_search_players', '')).length).toBe(20);
  });

  test('suspended players disappear', async () => {
    const ghost = await newUser(db, 'Zed Ghost');
    expect((await rpc(db, alice, 'rpc_search_players', 'zed')).length).toBe(1);
    await rpc(db, boss, 'rpc_admin_set_player_status', ghost, 'suspended', 'Testing suspension');
    expect(await rpc(db, alice, 'rpc_search_players', 'zed')).toEqual([]);
    expect((await failure(rpc(db, alice, 'rpc_get_public_profile', ghost))).code).toBe('not_found');
    expect((await failure(rpc(db, alice, 'rpc_add_friend', ghost))).code).toBe('not_found');
    expect((await failure(rpc(db, ghost, 'rpc_search_players', 'maple'))).code).toBe('suspended');
  });
});

describe('rpc_get_public_profile', () => {
  test('shows the collection and nothing private', async () => {
    const p = await rpc(db, alice, 'rpc_get_public_profile', bob);
    expect(Object.keys(p).sort()).toEqual(PROFILE_KEYS);
    expect(p).toMatchObject({ displayName: 'Bobby Maple', isMe: false, isFriend: false, plus: false, animalsOwned: 1 });
    expect(p.collection).toEqual([{ animalId: STARTER_ANIMAL_IDS[0], level: 1 }]);
    const text = JSON.stringify(p).toLowerCase();
    for (const secret of ['email', 'balance', 'reward', 'verified', 'ledger', 'example.test']) expect(text.includes(secret), secret).toBe(false);
  });

  test('my own page is flagged isMe; admins and unknown ids are not found', async () => {
    expect((await rpc(db, bob, 'rpc_get_public_profile', bob)).isMe).toBe(true);
    expect((await failure(rpc(db, alice, 'rpc_get_public_profile', boss))).code).toBe('not_found');
    expect((await failure(rpc(db, alice, 'rpc_get_public_profile', '00000000-0000-0000-0000-000000000000'))).code).toBe('not_found');
  });

  test('Explorer Plus shows up as plus: true while the membership is active, and only then', async () => {
    expect((await rpc(db, alice, 'rpc_get_public_profile', carol)).plus).toBe(false);
    await db.query(`insert into public.memberships (player_id, active, started_at, renews_at) values ($1, true, now(), '2099-01-01')`, [carol]);
    expect((await rpc(db, alice, 'rpc_get_public_profile', carol)).plus).toBe(true);
    expect((await rpc(db, alice, 'rpc_search_players', 'carol'))[0].plus).toBe(true);
    await db.query(`update public.memberships set renews_at = '2020-01-01' where player_id = $1`, [carol]);
    expect((await rpc(db, alice, 'rpc_get_public_profile', carol)).plus).toBe(false);
  });
});

describe('friends', () => {
  test('add is idempotent and one-way; remove works', async () => {
    await rpc(db, alice, 'rpc_add_friend', bob);
    await rpc(db, alice, 'rpc_add_friend', bob);
    expect(Number((await sql(`select count(*)::int as n from public.friendships where player_id = $1`, [alice]))[0].n)).toBe(1);
    expect((await rpc(db, alice, 'rpc_list_friends')).map((f: any) => f.displayName)).toEqual(['Bobby Maple']);
    expect((await rpc(db, alice, 'rpc_get_public_profile', bob)).isFriend).toBe(true);
    expect((await rpc(db, alice, 'rpc_search_players', 'bob'))[0].isFriend).toBe(true);
    expect(await rpc(db, bob, 'rpc_list_friends')).toEqual([]); // bob did not gain a friend

    await rpc(db, alice, 'rpc_remove_friend', bob);
    await rpc(db, alice, 'rpc_remove_friend', bob);
    expect(await rpc(db, alice, 'rpc_list_friends')).toEqual([]);
  });

  test('refuses yourself, an admin, and a made-up id', async () => {
    expect((await failure(rpc(db, alice, 'rpc_add_friend', alice))).code).toBe('validation');
    expect((await failure(rpc(db, alice, 'rpc_add_friend', boss))).code).toBe('not_found');
    expect((await failure(rpc(db, alice, 'rpc_add_friend', '00000000-0000-0000-0000-000000000000'))).code).toBe('not_found');
  });

  test('stops at 100 friends', async () => {
    const fan = await newUser(db, 'Fan Club');
    const crowd = await sql<{ id: string }>(`select id from public.profiles where role = 'player' and id <> $1 limit 100`, [fan]);
    // fill it directly (bypassing the function) with exactly 100 rows, then check the function's limit
    const ids = crowd.map((r) => r.id);
    while (ids.length < 100) ids.push(await newUser(db, `Filler ${ids.length}`));
    for (const id of ids.slice(0, 100)) await db.query(`insert into public.friendships (player_id, friend_id) values ($1, $2) on conflict do nothing`, [fan, id]);
    const extra = await newUser(db, 'One Too Many');
    expect(Number((await sql(`select count(*)::int as n from public.friendships where player_id = $1`, [fan]))[0].n)).toBe(100);
    expect((await failure(rpc(db, fan, 'rpc_add_friend', extra))).code).toBe('validation');
    await db.query(`delete from public.friendships where player_id = $1 and friend_id = $2`, [fan, ids[0]]);
    await rpc(db, fan, 'rpc_add_friend', extra);
  });

  test('friendships follow their profiles: both sides are ON DELETE CASCADE foreign keys', async () => {
    // (a profile with ledger history can't be deleted at all, so this checks the constraint rather than deleting someone)
    const fks = await sql<{ conname: string; confdeltype: string }>(
      `select conname, confdeltype from pg_constraint where conrelid = 'public.friendships'::regclass and contype = 'f' order by conname`);
    expect(fks).toHaveLength(2);
    expect(fks.every((f) => f.confdeltype === 'c')).toBe(true);
    // …and nobody can befriend themselves even by writing the table directly
    await expect(db.query(`insert into public.friendships (player_id, friend_id) values ($1, $1)`, [alice])).rejects.toThrow(/check constraint/i);
  });
});

describe('privileges', () => {
  test('anon cannot call any of the social functions; signed-in players can', async () => {
    for (const [fn, arg] of [['rpc_search_players', 'maple'], ['rpc_get_public_profile', bob], ['rpc_list_friends', undefined], ['rpc_add_friend', bob], ['rpc_remove_friend', bob]] as const) {
      const call = (role: 'anon' | 'authenticated') => asRole(db, role, alice, () => (arg === undefined ? db.query(`select public.${fn}()`) : db.query(`select public.${fn}($1)`, [arg])));
      await expect(call('anon'), fn).rejects.toThrow(/permission denied/i);
      await expect(call('authenticated'), fn).resolves.toBeDefined();
    }
    await rpc(db, alice, 'rpc_remove_friend', bob);
  });

  test('the internal helper is not callable by players', async () => {
    await expect(asRole(db, 'authenticated', alice, () => db.query(`select public._public_summary($1, $2)`, [alice, bob]))).rejects.toThrow(/permission denied/i);
  });

  test('the friendships table cannot be read or written directly through the API — only through the functions', async () => {
    await rpc(db, alice, 'rpc_add_friend', bob);
    await expect(asRole(db, 'authenticated', alice, () => db.query(`select * from public.friendships`))).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', alice, () => db.query(`insert into public.friendships (player_id, friend_id) values ($1, $2)`, [alice, carol]))).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', alice, () => db.query(`delete from public.friendships`))).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'anon', null, () => db.query(`select * from public.friendships`))).rejects.toThrow(/permission denied/i);
    await rpc(db, alice, 'rpc_remove_friend', bob);
  });
});

describe('leaderboard and rewards overview additions', () => {
  test('the leaderboard flags Explorer Plus members', async () => {
    await db.query(`insert into public.activity_events (player_id, kind, title, points, at, day, period) values ($1, 'seed', 'x', 40, now(), '2026-12-10', '2026-12'), ($2, 'seed', 'x', 30, now(), '2026-12-10', '2026-12')`, [alice, carol]);
    await db.query(`update public.memberships set renews_at = '2099-01-01' where player_id = $1`, [carol]);
    const rows = await rpc(db, alice, 'rpc_get_leaderboard');
    expect(rows.find((r: any) => r.playerId === carol).plus).toBe(true);
    expect(rows.find((r: any) => r.playerId === alice).plus).toBe(false);
    expect(rows.every((r: any) => typeof r.plus === 'boolean')).toBe(true);
  });

  test('rewards overview totals cover everyone else who qualifies, and nobody else', async () => {
    await db.query(`insert into public.activity_events (player_id, kind, title, points, at, day, period) values ($1, 'seed', 'x', 400, now(), '2026-12-09', '2026-12'), ($2, 'seed', 'x', 160, now(), '2026-12-09', '2026-12'), ($3, 'seed', 'x', 149, now(), '2026-12-09', '2026-12')`, [alice, bob, carol]);
    // alice 440 (qualifies), bob 160 (qualifies), carol 30 + 149 = 179 (qualifies)
    const forAlice = await rpc(db, alice, 'rpc_get_rewards_overview');
    expect(forAlice.peers).toEqual({ eligiblePlayers: 2, eligiblePoints: 160 + 179 });
    const forBob = await rpc(db, bob, 'rpc_get_rewards_overview');
    expect(forBob.peers).toEqual({ eligiblePlayers: 2, eligiblePoints: 440 + 179 });
    expect(Object.keys(forAlice.peers).sort()).toEqual(['eligiblePlayers', 'eligiblePoints']);
  });
});
