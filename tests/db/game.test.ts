// Database-level tests for the player game: ledger integrity, idempotency, daily caps, quests, shop, privileges.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ANIMALS, STARTER_ANIMAL_IDS } from '@/config/animals';
import { PRODUCTS } from '@/config/products';
import { QUEST_BY_ID } from '@/config/quests';
import { DESTINATIONS } from '@/config/game';
import {
  asRole, coins, createDb, failure, makeAdmin, newUser, rpc, setNow, type Db,
} from './harness';

let db: Db;
let admin: string;
let n = 0;
const key = () => `test-key-${++n}-${Math.random().toString(36).slice(2, 8)}`;
const sql = async <T = any>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;
const pointsOn = async (uid: string, day: string) =>
  Number((await sql<{ p: string }>(`select coalesce(sum(points),0)::text as p from public.activity_events where player_id = $1 and day = $2::date`, [uid, day]))[0].p);

beforeAll(async () => {
  db = await createDb({ seed: true });
  admin = await newUser(db, 'Boss');
  await makeAdmin(db, admin);
});
afterAll(async () => {
  await db.close();
});

describe('new players', () => {
  test('signing up creates a PLAYER profile with the 100-coin welcome gift', async () => {
    const id = await newUser(db, 'Alice');
    const [p] = await sql(`select role, status, verified, display_name from public.profiles where id = $1`, [id]);
    expect(p).toMatchObject({ role: 'player', status: 'active', verified: false, display_name: 'Alice' });
    expect(await coins(db, id)).toBe(100);
    const [e] = await sql(`select tx_ref, balance_after, kind from public.ledger_entries where player_id = $1`, [id]);
    expect(e.tx_ref).toMatch(/^GC-20261210-\d{6}$/);
    expect(Number(e.balance_after)).toBe(100);
    expect(e.kind).toBe('welcome_bonus');
  });

  test('sign-up metadata can never make someone an admin', async () => {
    const r = await sql<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ('sneaky@example.test', '{"display_name":"Sneaky","role":"admin"}') returning id`);
    const [p] = await sql(`select role from public.profiles where id = $1`, [r[0].id]);
    expect(p.role).toBe('player');
  });

  test('OAuth sign-ups (Google) get their real name; e-mail sign-ups and bad names behave as before', async () => {
    const name = async (meta: object) => {
      const r = await sql<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`, [`o${Math.random()}@example.test`, JSON.stringify(meta)]);
      const [p] = await sql<{ display_name: string; role: string }>(`select display_name, role from public.profiles where id = $1`, [r[0].id]);
      return p;
    };
    expect((await name({ full_name: 'Maya Cruz' })).display_name).toBe('Maya Cruz');           // Google
    expect((await name({ name: '  Jun Reyes  ' })).display_name).toBe('Jun Reyes');            // trimmed
    expect((await name({ display_name: 'Sunny', full_name: 'Someone Else' })).display_name).toBe('Sunny'); // the form's choice wins
    expect((await name({ full_name: 'A very long full name that goes past twenty-four' })).display_name).toHaveLength(24);
    expect((await name({ full_name: 'X' })).display_name).toMatch(/^Keeper [0-9a-f]{4}$/);   // too short → generated
    expect((await name({})).display_name).toMatch(/^Keeper [0-9a-f]{4}$/);
    expect((await name({ full_name: 'Eve', role: 'admin' })).role).toBe('player');             // metadata never grants a role
  });

  test('a starter can be chosen once, and replaying the same key never repeats it', async () => {
    const id = await newUser(db, 'Starter Sam');
    const k = key();
    const first = await rpc(db, id, 'rpc_choose_starter', STARTER_ANIMAL_IDS[0], k);
    const again = await rpc(db, id, 'rpc_choose_starter', STARTER_ANIMAL_IDS[0], k);
    expect(again).toEqual(first);
    const e = await failure(rpc(db, id, 'rpc_choose_starter', STARTER_ANIMAL_IDS[1], key()));
    expect(e.code).toBe('conflict');
    const e2 = await failure(rpc(db, await newUser(db, 'Not Starter'), 'rpc_choose_starter', ANIMALS.find((a) => !a.acquisition.starter)!.id, key()));
    expect(e2.code).toBe('validation');
    expect(Number((await sql(`select count(*)::int as c from public.owned_animals where player_id = $1`, [id]))[0].c)).toBe(1);
  });
});

describe('ledger integrity', () => {
  let alice: string;
  beforeAll(async () => {
    alice = await newUser(db, 'Ledger Lena');
  });

  test('ledger rows can never be updated, deleted or truncated — even by a superuser', async () => {
    expect((await failure(db.query(`update public.ledger_entries set amount = 999999 where player_id = $1`, [alice]))).message).toMatch(/append-only/);
    expect((await failure(db.query(`delete from public.ledger_entries where player_id = $1`, [alice]))).message).toMatch(/append-only/);
    expect((await failure(db.query(`truncate public.ledger_entries`))).message).toMatch(/append-only|foreign key/); // blocked either way
    expect(await coins(db, alice)).toBe(100);
  });

  test('the audit log is append-only too', async () => {
    await sql(`select public._audit('test', 'x', 'y', 'z')`);
    expect((await failure(db.query(`update public.audit_log set detail = 'edited'`))).message).toMatch(/append-only/);
    expect((await failure(db.query(`delete from public.audit_log`))).message).toMatch(/append-only/);
  });

  test('a balance can never go below zero', async () => {
    const e = await failure(rpc(db, admin, 'rpc_admin_adjust_coins', alice, -5000, 'Trying to overdraw the account', key()));
    expect(e.code).toBe('not_enough_coins');
    expect(await coins(db, alice)).toBe(100);
  });

  test('admin adjustments are idempotent, audited and need a clear reason', async () => {
    const k = key();
    const one = await rpc(db, admin, 'rpc_admin_adjust_coins', alice, 250, 'Goodwill gift after an outage', k);
    const two = await rpc(db, admin, 'rpc_admin_adjust_coins', alice, 250, 'Goodwill gift after an outage', k);
    expect(two.id).toBe(one.id);
    expect(await coins(db, alice)).toBe(350);
    expect(one.createdBy).toBe(`admin:${admin}`);
    expect((await failure(rpc(db, admin, 'rpc_admin_adjust_coins', alice, 10, 'meh', key()))).code).toBe('validation');
    expect((await sql(`select count(*)::int as c from public.audit_log where action = 'coins.adjust' and target = $1`, [one.txRef]))[0].c).toBe(1);
  });

  test('a reversal is a NEW linked entry; the original stays and shows as reversed', async () => {
    const orig = await rpc(db, admin, 'rpc_admin_adjust_coins', alice, 500, 'Bonus that was posted by mistake', key());
    const before = await coins(db, alice);
    const k = key();
    const rev = await rpc(db, admin, 'rpc_admin_reverse_entry', orig.id, 'Posted by mistake, undoing it', k);
    expect(rev.amount).toBe(-500);
    expect(rev.reversesId).toBe(orig.id);
    expect(await coins(db, alice)).toBe(before - 500);
    expect((await rpc(db, admin, 'rpc_admin_reverse_entry', orig.id, 'Posted by mistake, undoing it', k)).id).toBe(rev.id); // replay
    expect((await failure(rpc(db, admin, 'rpc_admin_reverse_entry', orig.id, 'Trying to reverse it twice over', key()))).code).toBe('conflict');
    expect((await failure(rpc(db, admin, 'rpc_admin_reverse_entry', rev.id, 'Trying to reverse the reversal', key()))).code).toBe('conflict');
    const list = await rpc(db, admin, 'rpc_admin_list_ledger', 'coins', alice, null, 50);
    expect(list.find((x: any) => x.id === orig.id).effectiveStatus).toBe('reversed');
    expect(Number((await sql(`select count(*)::int as c from public.ledger_entries where id = $1`, [orig.id]))[0].c)).toBe(1);
  });

  test('the database refuses a reversal that does not exactly cancel the original', async () => {
    const [orig] = await sql(`select id from public.ledger_entries where player_id = $1 limit 1`, [alice]);
    const e = await failure(db.query(
      `insert into public.ledger_entries (wallet, player_id, amount, kind, reason, reverses_id) values ('coins', $1, -7, 'reversal', 'wrong amount', $2)`,
      [alice, orig.id],
    ));
    expect(e.message).toMatch(/exactly cancel/);
  });

  test('players cannot reverse or adjust anything (admins only)', async () => {
    expect((await failure(rpc(db, alice, 'rpc_admin_adjust_coins', alice, 5000, 'Giving myself some coins', key()))).code).toBe('forbidden');
    expect((await failure(rpc(db, alice, 'rpc_admin_list_players', null))).code).toBe('forbidden');
  });

  test('every ledger reference is unique and every balance_after matches the running total', async () => {
    const rows = await sql(`select tx_ref, wallet, player_id, amount, balance_after from public.ledger_entries order by seq`);
    expect(new Set(rows.map((r) => r.tx_ref)).size).toBe(rows.length);
    const running = new Map<string, number>();
    for (const r of rows) {
      const k = `${r.player_id}:${r.wallet}`;
      running.set(k, (running.get(k) ?? 0) + Number(r.amount));
      expect(Number(r.balance_after), r.tx_ref).toBe(running.get(k));
    }
  });
});

describe('daily activities', () => {
  let p: string;
  const animal = STARTER_ANIMAL_IDS[0];
  beforeAll(async () => {
    await setNow(db, '2026-12-11T04:00:00Z');
    p = await newUser(db, 'Daily Dana');
    await rpc(db, p, 'rpc_choose_starter', animal, key());
  });

  test('check-in pays once a day; a streak raises the coins; missing a day resets it', async () => {
    const k = key();
    const d1 = await rpc(db, p, 'rpc_daily_check_in', k);
    expect(d1).toMatchObject({ coins: 15, points: 10, streak: 1, replayed: false });
    const replay = await rpc(db, p, 'rpc_daily_check_in', k);
    expect(replay.replayed).toBe(true);
    expect(await coins(db, p)).toBe(115);
    expect((await failure(rpc(db, p, 'rpc_daily_check_in', key()))).code).toBe('already_done');
    expect(await coins(db, p)).toBe(115);

    await setNow(db, '2026-12-12T04:00:00Z');
    expect(await rpc(db, p, 'rpc_daily_check_in', key())).toMatchObject({ coins: 20, streak: 2 });
    await setNow(db, '2026-12-15T04:00:00Z'); // two days missed
    expect(await rpc(db, p, 'rpc_daily_check_in', key())).toMatchObject({ coins: 15, streak: 1 });
  });

  test('the Manila day boundary is respected (UTC 15:59 and 16:00 are different Manila days)', async () => {
    const q = await newUser(db, 'Midnight Mia');
    await setNow(db, '2026-12-20T15:59:00Z'); // 23:59 Manila, 20 Dec
    await rpc(db, q, 'rpc_daily_check_in', key());
    expect((await failure(rpc(db, q, 'rpc_daily_check_in', key()))).code).toBe('already_done');
    await setNow(db, '2026-12-20T16:00:00Z'); // 00:00 Manila, 21 Dec
    expect(await rpc(db, q, 'rpc_daily_check_in', key())).toMatchObject({ streak: 2 });
  });

  test('care: once per animal per type per day, and only for animals you own', async () => {
    const r = await newUser(db, 'Care Cara');
    await setNow(db, '2026-12-22T04:00:00Z');
    await rpc(db, r, 'rpc_choose_starter', animal, key());
    const fed = await rpc(db, r, 'rpc_care', animal, 'feed', key());
    expect(fed).toMatchObject({ coins: 5, points: 4 });
    expect((await failure(rpc(db, r, 'rpc_care', animal, 'feed', key()))).code).toBe('already_done');
    expect((await failure(rpc(db, r, 'rpc_care', ANIMALS.find((a) => a.id !== animal)!.id, 'feed', key()))).code).toBe('forbidden');
    expect((await failure(rpc(db, r, 'rpc_care', animal, 'tickle', key()))).code).toBe('validation');
  });

  test('the database itself blocks duplicate check-ins, care and exploration (even bypassing the functions)', async () => {
    const day = '2026-12-22';
    const [{ id }] = await sql<{ id: string }>(`select id from public.profiles where display_name = 'Care Cara'`);
    const dup = (kind: string, sub: string | null, animalId: string | null) =>
      db.query(`insert into public.activity_events (player_id, kind, sub, animal_id, title, points, at, day, period) values ($1, $2, $3, $4, 'dup', 4, now(), $5::date, '2026-12')`, [id, kind, sub, animalId, day]);
    expect((await failure(dup('care', 'feed', animal))).message).toMatch(/duplicate key/);
    await sql(`insert into public.activity_events (player_id, kind, sub, title, points, at, day, period) values ($1, 'explore', 'misty-forest', 'x', 8, now(), $2::date, '2026-12')`, [id, day]);
    expect((await failure(dup('explore', 'misty-forest', null))).message).toMatch(/duplicate key/);
  });

  test('daily cap: repeatable activities add at most 40 points a day — coins and XP still flow', async () => {
    const s = await newUser(db, 'Capped Cal');
    await setNow(db, '2026-12-23T04:00:00Z');
    await rpc(db, s, 'rpc_choose_starter', animal, key());
    const results = [
      await rpc(db, s, 'rpc_daily_check_in', key()),
      await rpc(db, s, 'rpc_care', animal, 'feed', key()),
      await rpc(db, s, 'rpc_care', animal, 'play', key()),
      await rpc(db, s, 'rpc_care', animal, 'groom', key()),
    ];
    for (const d of DESTINATIONS) results.push(await rpc(db, s, 'rpc_explore', d.id, animal, key()));
    const total = results.reduce((t, x) => t + x.points, 0);
    expect(total).toBe(40);
    expect(results.at(-1)).toMatchObject({ points: 0, pointsCapped: true });
    expect(results.at(-1).coins).toBeGreaterThan(0);
    expect(await pointsOn(s, '2026-12-23')).toBe(40);
    const status = await rpc(db, s, 'rpc_activity_status');
    expect(status).toMatchObject({ pointsToday: 40, pointsCap: 40, checkedIn: true });
  });

  test('owning more animals never raises the cap or the points per action', async () => {
    const rich = await newUser(db, 'Rich Rae');
    await setNow(db, '2026-12-24T04:00:00Z');
    await rpc(db, rich, 'rpc_choose_starter', animal, key());
    await sql(`update public.profiles set xp = 100000, level = 50 where id = $1`, [rich]);
    await rpc(db, admin, 'rpc_admin_adjust_coins', rich, 50000, 'Test funds for buying animals', key());
    for (const a of ANIMALS.filter((x) => x.id !== animal)) await rpc(db, rich, 'rpc_acquire_animal', a.id, key());
    let pts = 0;
    for (const a of ANIMALS) for (const t of ['feed', 'play', 'groom']) pts += (await rpc(db, rich, 'rpc_care', a.id, t, key())).points;
    expect(pts).toBe(40);
  });
});

describe('quests', () => {
  let p: string;
  const animal = STARTER_ANIMAL_IDS[0];
  beforeAll(async () => {
    await setNow(db, '2026-12-14T04:00:00Z');
    p = await newUser(db, 'Quest Quinn');
    await rpc(db, p, 'rpc_choose_starter', animal, key());
  });

  test('three daily quests run, Plus quests are locked for non-members', async () => {
    const { quests, season } = await rpc(db, p, 'rpc_list_quests');
    expect(quests.filter((q: any) => q.instanceKey.startsWith('d:'))).toHaveLength(3);
    expect(quests.filter((q: any) => q.instanceKey.startsWith('p:')).every((q: any) => q.status === 'locked')).toBe(true);
    expect(season.id).toBe('winter-lights');
    const plus = quests.find((q: any) => q.instanceKey.startsWith('p:'));
    expect((await failure(rpc(db, p, 'rpc_claim_quest', plus.instanceKey, key()))).code).toBe('forbidden');
  });

  test('a quest is claimable only when complete, and can be claimed exactly once', async () => {
    const before = (await rpc(db, p, 'rpc_list_quests')).quests as any[];
    const incomplete = before.find((q) => q.status === 'in_progress');
    expect((await failure(rpc(db, p, 'rpc_claim_quest', incomplete.instanceKey, key()))).code).toBe('validation');

    await rpc(db, p, 'rpc_daily_check_in', key());
    for (const t of ['feed', 'play', 'groom']) await rpc(db, p, 'rpc_care', animal, t, key());
    await rpc(db, p, 'rpc_explore', DESTINATIONS[0].id, animal, key());
    const after = (await rpc(db, p, 'rpc_list_quests')).quests as any[];
    const claimable = after.find((q) => q.status === 'claimable' && q.instanceKey.startsWith('d:'));
    expect(claimable).toBeTruthy();
    const def = QUEST_BY_ID[claimable.questId];
    const bal = await coins(db, p);
    const k = key();
    const got = await rpc(db, p, 'rpc_claim_quest', claimable.instanceKey, k);
    expect(got.coins).toBe(def.rewardCoins);
    expect(got.points).toBe(def.rewardPoints);
    expect(await coins(db, p)).toBe(bal + def.rewardCoins);
    expect((await rpc(db, p, 'rpc_claim_quest', claimable.instanceKey, k)).replayed).toBe(true);
    expect((await failure(rpc(db, p, 'rpc_claim_quest', claimable.instanceKey, key()))).code).toBe('already_done');
    expect(await coins(db, p)).toBe(bal + def.rewardCoins);
  });

  test('FAIR PLAY: the database rejects reward points on Plus quests and milestones', async () => {
    for (const cadence of ['plus', 'milestone']) {
      const e = await failure(db.query(
        `insert into public.quest_defs (id, cadence, title, metric, target, reward_points) values ($1, $2, 'Sneaky', 'explore', 1, 5)`, [`sneaky-${cadence}`, cadence],
      ));
      expect(e.message).toMatch(/quest_points_fair_play/);
    }
    const viaAdmin = await failure(rpc(db, admin, 'rpc_admin_upsert_quest', {
      id: 'plus-points', cadence: 'plus', title: 'Plus points', description: '', metric: 'explore', target: 1, rewardCoins: 1, rewardXp: 1, rewardPoints: 3, active: true,
    }));
    expect(viaAdmin.code).toBe('validation');
  });

  test('claiming milestones and Plus rewards never adds reward-pool points', async () => {
    const m = await newUser(db, 'Milestone Moe');
    await rpc(db, m, 'rpc_choose_starter', animal, key());
    await sql(`update public.profiles set xp = 100000, level = 50 where id = $1`, [m]);
    await rpc(db, admin, 'rpc_admin_adjust_coins', m, 50000, 'Test funds for milestone check', key());
    for (const a of ANIMALS.filter((x) => x.id !== animal)) await rpc(db, m, 'rpc_acquire_animal', a.id, key());
    const quests = (await rpc(db, m, 'rpc_list_quests')).quests as any[];
    let claimed = 0;
    for (const q of quests.filter((x) => x.instanceKey.startsWith('m:') && x.status === 'claimable')) {
      const r = await rpc(db, m, 'rpc_claim_quest', q.instanceKey, key());
      expect(r.points, q.questId).toBe(0);
      claimed += 1;
    }
    expect(claimed).toBeGreaterThan(2);
  });
});

describe('shop & collection', () => {
  let p: string;
  const animal = STARTER_ANIMAL_IDS[0];
  beforeAll(async () => {
    await setNow(db, '2026-12-16T04:00:00Z');
    p = await newUser(db, 'Shopper Shay');
    await rpc(db, p, 'rpc_choose_starter', animal, key());
  });

  test('peso checkout and membership are OFF: nothing is granted, charged or recorded', async () => {
    const product = PRODUCTS.find((x) => x.pesoCentavos !== null && x.type !== 'membership')!;
    const ordersBefore = (await sql(`select count(*)::int as c from public.orders`))[0].c;
    const ledgerBefore = (await sql(`select count(*)::int as c from public.ledger_entries`))[0].c;
    expect((await failure(rpc(db, p, 'rpc_purchase_with_pesos', product.id, key()))).code).toBe('payments_disabled');
    expect((await failure(rpc(db, p, 'rpc_subscribe_membership', key()))).code).toBe('payments_disabled');
    expect((await sql(`select count(*)::int as c from public.orders`))[0].c).toBe(ordersBefore);
    expect((await sql(`select count(*)::int as c from public.ledger_entries`))[0].c).toBe(ledgerBefore);
    expect((await sql(`select count(*)::int as c from public.finance_records`))[0].c).toBe(0);
    expect((await sql(`select bool_value from public.platform_flags where key = 'payments_enabled'`))[0].bool_value).toBe(false);
    expect((await sql(`select bool_value from public.platform_flags where key = 'payouts_enabled'`))[0].bool_value).toBe(false);
    expect((await sql(`select count(*)::int as c from public.memberships where player_id = $1`, [p]))[0].c).toBe(0);
  });

  test('collecting with Game Coins: level lock, balance check, one-time, idempotent, and it never adds points', async () => {
    const locked = ANIMALS.find((a) => a.acquisition.minPlayerLevel > 1)!;
    expect((await failure(rpc(db, p, 'rpc_acquire_animal', locked.id, key()))).code).toBe('level_locked');
    await sql(`update public.profiles set xp = 100000, level = 50 where id = $1`, [p]);
    expect((await failure(rpc(db, p, 'rpc_acquire_animal', locked.id, key()))).code).toBe('not_enough_coins');
    await rpc(db, admin, 'rpc_admin_adjust_coins', p, 20000, 'Test funds for the shop tests', key());

    const pointsBefore = Number((await sql(`select coalesce(sum(points),0)::int as s from public.activity_events where player_id = $1`, [p]))[0].s);
    const k = key();
    const bal = await coins(db, p);
    const tx = await rpc(db, p, 'rpc_acquire_animal', locked.id, k);
    expect(tx.txRef).toMatch(/^GC-/);
    expect(await coins(db, p)).toBe(bal - locked.acquisition.coinPrice);
    expect(await rpc(db, p, 'rpc_acquire_animal', locked.id, k)).toEqual(tx); // replay: no second charge
    expect(await coins(db, p)).toBe(bal - locked.acquisition.coinPrice);
    expect((await failure(rpc(db, p, 'rpc_acquire_animal', locked.id, key()))).code).toBe('already_done');
    const pointsAfter = Number((await sql(`select coalesce(sum(points),0)::int as s from public.activity_events where player_id = $1`, [p]))[0].s);
    expect(pointsAfter).toBe(pointsBefore);
  });

  test('coin products grant their items once and can be bought only while something is missing', async () => {
    const product = PRODUCTS.find((x) => x.coinPrice !== null && x.grants.every((g) => g.kind !== 'animal') && x.grants.length > 0)!;
    const k = key();
    const first = await rpc(db, p, 'rpc_purchase_with_coins', product.id, k);
    expect(first.granted.length).toBeGreaterThan(0);
    expect(await rpc(db, p, 'rpc_purchase_with_coins', product.id, k)).toEqual(first);
    expect((await failure(rpc(db, p, 'rpc_purchase_with_coins', product.id, key()))).code).toBe('already_done');
  });

  test('premium cosmetics need ownership or Explorer Plus', async () => {
    const plusOnly = (await sql<{ id: string; slot: string }>(`select id, slot from public.cosmetics where plus_only limit 1`))[0];
    const e = await failure(rpc(db, p, 'rpc_set_animal_display', animal, { [plusOnly.slot]: plusOnly.id }));
    expect(e.code).toBe('forbidden');
    const free = (await sql<{ id: string; slot: string }>(`select id, slot from public.cosmetics where free limit 1`))[0];
    await rpc(db, p, 'rpc_set_animal_display', animal, { [free.slot]: free.id });
  });

  test('a suspended account cannot play, and is told why', async () => {
    const s = await newUser(db, 'Suspended Sue');
    await rpc(db, s, 'rpc_choose_starter', animal, key());
    await rpc(db, admin, 'rpc_admin_set_player_status', s, 'suspended', 'Testing the suspension path');
    expect((await failure(rpc(db, s, 'rpc_daily_check_in', key()))).code).toBe('suspended');
    expect((await failure(rpc(db, admin, 'rpc_admin_set_player_status', admin, 'suspended', 'Locking myself out'))).code).toBe('forbidden');
  });
});

describe('who can call what (privileges & row-level security)', () => {
  let alice: string;
  let bob: string;
  beforeAll(async () => {
    alice = await newUser(db, 'Privacy Pia');
    bob = await newUser(db, 'Privacy Ben');
  });

  test('players can read only their own ledger rows', async () => {
    const rows = await asRole(db, 'authenticated', alice, () => sql(`select distinct player_id from public.ledger_entries`));
    expect(rows).toEqual([{ player_id: alice }]);
    const others = await asRole(db, 'authenticated', alice, () => sql(`select count(*)::int as c from public.profiles where id <> $1`, [alice]));
    expect(others[0].c).toBe(0);
  });

  test('players cannot write any table directly', async () => {
    const attempts = [
      `insert into public.ledger_entries (wallet, player_id, amount, kind, reason) values ('coins', '${alice}', 1000000, 'cheat', 'cheat')`,
      `update public.profiles set role = 'admin' where id = '${alice}'`,
      `update public.profiles set verified = true where id = '${alice}'`,
      `insert into public.reward_pools (period) values ('2026-10')`,
      `update public.game_rules set value = 9999 where key = 'daily_activity_point_cap'`,
      `insert into public.finance_records (kind, period, amount_centavos, status, description) values ('revenue', '2026-10', 1, 'collected', 'x')`,
      `delete from public.audit_log`,
    ];
    for (const a of attempts) {
      const e = await failure(asRole(db, 'authenticated', alice, () => db.query(a)));
      expect(e.message, a).toMatch(/permission denied/);
    }
    expect(await coins(db, alice)).toBe(100);
  });

  test('the anonymous role can do nothing at all', async () => {
    expect((await failure(asRole(db, 'anon', null, () => db.query(`select * from public.profiles`)))).message).toMatch(/permission denied/);
    expect((await failure(asRole(db, 'anon', null, () => db.query(`select public.rpc_get_wallet()`)))).message).toMatch(/permission denied/);
  });

  test('internal helpers and scheduled jobs are not callable by players', async () => {
    for (const call of [
      `select public._post_ledger('${alice}', 'coins', 999999, 'cheat', 'cheat')`,
      `select public.job_create_draft_pool('2026-11')`,
      `select public.ensure_daily_quests(current_date)`,
      `select public._apply_reward('${alice}', 'checkin', null, 't', null, 999, 1, 0, 1, false, 'x', 'x', null, 'm')`,
    ]) {
      const e = await failure(asRole(db, 'authenticated', alice, () => db.query(call)));
      expect(e.message, call).toMatch(/permission denied/);
    }
  });

  test('a player never sees another player’s claims, allocations or wallet through the RPCs', async () => {
    const w = await rpc(db, bob, 'rpc_get_wallet');
    expect(w.coins).toBe(100);
    expect(w.reward.availableCentavos).toBe(0);
    const aliceRpc = await asRole(db, 'authenticated', alice, async () => (await db.query(`select public.rpc_get_wallet() as r`)).rows[0] as any);
    expect(aliceRpc.r.coins).toBe(100);
  });

  test('every rpc_* function is security definer with a pinned search_path, and nothing is open to anon', async () => {
    const rows = await sql(
      `select proname, prosecdef, proconfig::text as cfg, has_function_privilege('anon', oid, 'execute') as anon_ok, has_function_privilege('authenticated', oid, 'execute') as auth_ok
         from pg_proc where pronamespace = 'public'::regnamespace and proname like 'rpc\\_%'`,
    );
    expect(rows.length).toBeGreaterThan(40);
    for (const r of rows) {
      expect(r.prosecdef, r.proname).toBe(true);
      expect(r.cfg, r.proname).toMatch(/search_path/);
      expect(r.anon_ok, r.proname).toBe(false);
      expect(r.auth_ok, r.proname).toBe(true);
    }
  });

  test('row-level security is enabled on every table', async () => {
    const rows = await sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    expect(rows).toEqual([]);
  });
});
