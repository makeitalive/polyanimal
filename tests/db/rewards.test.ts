// Database-level tests for the revenue-funded monthly reward pool: finance records → 20% cap → approval → funding
// → allocation by verified points → claims. Runs the real SQL in PGlite and checks it against the shared TypeScript maths.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { computeAllocations, summarizeFinance, type FinanceRecordLike } from '@shared/rewards.ts';
import {
  asRole, createDb, failure, makeAdmin, newUser, rewardBal, rpc, setNow, verify, type Db,
} from './harness';

let db: Db;
let admin: string;
let n = 0;
const key = () => `rw-key-${++n}-${Math.random().toString(36).slice(2, 8)}`;
const sql = async <T = any>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;

/** Seed verified-activity points directly (the game rules that earn them are tested in game.test.ts). */
async function givePoints(uid: string, period: string, points: number) {
  await sql(
    `insert into public.activity_events (player_id, kind, title, points, at, day, period) values ($1, 'seed', 'test points', $2, $3::timestamptz, $4::date, $5)`,
    [uid, points, `${period}-15T04:00:00Z`, `${period}-15`, period],
  );
}

const names = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] as const;
const players: Record<string, string> = {};
let p7: string; // 149 points: just under the minimum
let suspended: string; // lots of points but not in good standing
let spender: string; // pays for everything, plays very little
let adminPlayer: string; // admin accounts never share in the pool

const FUNDED = 100_000;

beforeAll(async () => {
  db = await createDb({ seed: true });
  admin = await newUser(db, 'Boss');
  await makeAdmin(db, admin);
  for (const nm of names) players[nm] = await newUser(db, nm);
  p7 = await newUser(db, 'p7');
  suspended = await newUser(db, 'Suspended');
  spender = await newUser(db, 'Spender');
  adminPlayer = admin;

  await givePoints(players.p1, '2026-11', 300);
  for (const nm of names.slice(1)) await givePoints(players[nm], '2026-11', 150);
  await givePoints(p7, '2026-11', 149);
  await givePoints(suspended, '2026-11', 500);
  await sql(`update public.profiles set status = 'suspended' where id = $1`, [suspended]);
  await givePoints(spender, '2026-11', 10);
  await givePoints(adminPlayer, '2026-11', 500);
  // the spender has lots of coins and is a Plus member — neither can earn a share
  await sql(`update public.profiles set xp = 100000, level = 50 where id = $1`, [spender]);
  await rpc(db, admin, 'rpc_admin_adjust_coins', spender, 50000, 'Test funds for the big spender', key());
  await sql(`insert into public.memberships (player_id, active, started_at, renews_at) values ($1, true, '2026-11-01', '2027-01-01')`, [spender]);
});
afterAll(async () => {
  await db.close();
});

describe('finance → the 20% cap', () => {
  test('only admins can touch finance and pools', async () => {
    const p = players.p1;
    for (const [fn, args] of [
      ['rpc_admin_add_finance', ['revenue', '2026-11', 100, 'collected', 'x', '']],
      ['rpc_admin_propose_pool', ['2026-11']],
      ['rpc_admin_approve_pool', ['2026-11', 1]],
      ['rpc_admin_fund_pool', ['2026-11', 1, 'ref-123']],
      ['rpc_admin_run_allocation', ['2026-11', key()]],
      ['rpc_admin_list_claims', []],
      ['rpc_admin_overview', []],
    ] as [string, unknown[]][]) {
      expect((await failure(rpc(db, p, fn, ...args))).code, fn).toBe('forbidden');
    }
  });

  test('only COLLECTED revenue counts: pending, void and demo records are ignored; the pool is at most 20% of the net', async () => {
    const add = (kind: string, amount: number, status = 'collected', desc = kind) => rpc(db, admin, 'rpc_admin_add_finance', kind, '2026-11', amount, status, desc, 'ref');
    await add('revenue', 1_000_000, 'collected', 'Store sales');
    await add('revenue', 500_000, 'pending', 'Not yet received');
    await add('refund', 100_000);
    await add('processing_fee', 50_000);
    await add('tax', 50_000);
    await add('direct_cost', 100_000);
    await add('operating_expense', 200_000);
    const voided = await add('revenue', 900_000, 'collected', 'Entered twice');
    await rpc(db, admin, 'rpc_admin_void_finance', voided.id, 'Duplicate entry');
    await sql(`insert into public.finance_records (kind, period, amount_centavos, status, description, is_demo) values ('revenue', '2026-11', 5000000, 'collected', 'demo money', true)`);

    const fin = (await rpc(db, admin, 'rpc_admin_overview')).currentFinance; // current period (Dec) is empty
    expect(fin.maxPool).toBe(0);

    const pools = await rpc(db, admin, 'rpc_admin_list_pools');
    const nov = pools.find((x: any) => x.period === '2026-11');
    expect(nov.finance).toMatchObject({
      grossRevenue: 1_000_000, refunds: 100_000, taxes: 50_000, processingFees: 50_000, directCosts: 100_000, operatingExpenses: 200_000,
      pendingRevenue: 500_000, eligibleNetRevenue: 700_000, maxPool: 140_000,
    });
    expect(nov.created).toBe(false); // a preview only — nothing exists until an admin creates the draft

    // the SQL agrees with the shared TypeScript maths used by the demo backend and Edge Functions
    const recs = await sql(`select kind, period, amount_centavos::int as "amountCentavos", status, is_demo as "isDemo" from public.finance_records`);
    const ts = summarizeFinance(recs as FinanceRecordLike[], '2026-11', { includeDemo: false });
    expect(nov.finance).toMatchObject({ eligibleNetRevenue: ts.eligibleNetRevenue, maxPool: ts.maxPool, grossRevenue: ts.grossRevenue, pendingRevenue: ts.pendingRevenue });
  });

  test('records are never deleted or silently edited; voiding needs a reason', async () => {
    const [r] = await sql(`select id from public.finance_records where kind = 'tax' limit 1`);
    expect((await failure(db.query(`delete from public.finance_records where id = $1`, [r.id]))).message).toMatch(/never deleted/);
    expect((await failure(db.query(`update public.finance_records set amount_centavos = 1 where id = $1`, [r.id]))).message).toMatch(/Only a record's status can change/);
    expect((await failure(rpc(db, admin, 'rpc_admin_void_finance', r.id, 'no'))).code).toBe('validation');
  });
});

describe('pool lifecycle', () => {
  test('the pool cannot be created for a future period; the draft carries the cap', async () => {
    expect((await failure(rpc(db, admin, 'rpc_admin_propose_pool', '2027-03'))).code).toBe('validation');
    expect((await failure(rpc(db, admin, 'rpc_admin_propose_pool', 'nov-2026'))).code).toBe('validation');
    const pool = await rpc(db, admin, 'rpc_admin_propose_pool', '2026-11');
    expect(pool).toMatchObject({ status: 'draft', created: true, maxPoolCentavos: 140_000, approvedCentavos: 0, fundedCentavos: 0 });
  });

  test('approval can never exceed 20% of eligible net revenue', async () => {
    const e = await failure(rpc(db, admin, 'rpc_admin_approve_pool', '2026-11', 140_001));
    expect(e.code).toBe('validation');
    expect(e.message).toMatch(/20 %/);
    expect((await failure(db.query(`update public.reward_pools set status = 'approved', approved_centavos = 999999 where period = '2026-11'`))).message).toMatch(/pool_approved_within_cap/);
  });

  test('funding must come after approval and can never exceed it; players still see ₱0 until it is funded', async () => {
    expect((await failure(rpc(db, admin, 'rpc_admin_fund_pool', '2026-11', 1000, 'ref-xyz'))).code).toBe('validation'); // not approved yet
    await rpc(db, admin, 'rpc_admin_approve_pool', '2026-11', 120_000);
    const before = await rpc(db, players.p1, 'rpc_get_rewards_overview');
    expect(before.pastPools).toHaveLength(0);

    expect((await failure(rpc(db, admin, 'rpc_admin_fund_pool', '2026-11', 120_001, 'ref-xyz'))).code).toBe('validation');
    expect((await failure(rpc(db, admin, 'rpc_admin_fund_pool', '2026-11', 0, 'ref-xyz'))).code).toBe('validation');
    expect((await failure(rpc(db, admin, 'rpc_admin_fund_pool', '2026-11', 1000, ''))).code).toBe('validation'); // a funding reference is required
    // an approved pool is an intention, not money: nothing can be allocated from it
    expect((await failure(rpc(db, admin, 'rpc_admin_run_allocation', '2026-11', key()))).code).toBe('conflict');

    const funded = await rpc(db, admin, 'rpc_admin_fund_pool', '2026-11', FUNDED, 'BANK-TRANSFER-1138');
    expect(funded).toMatchObject({ status: 'funded', fundedCentavos: FUNDED, fundingRef: 'BANK-TRANSFER-1138' });
  });

  test('once funded, the money figures and the period’s finance records are frozen', async () => {
    expect((await failure(db.query(`update public.reward_pools set funded_centavos = 999999, approved_centavos = 999999 where period = '2026-11'`))).message).toMatch(/cannot be changed|pool_/);
    const add = await failure(rpc(db, admin, 'rpc_admin_add_finance', 'revenue', '2026-11', 999999, 'collected', 'Late revenue', ''));
    expect(add.code).toBe('conflict');
    const [r] = await sql(`select id from public.finance_records where period = '2026-11' and kind = 'refund'`);
    expect((await failure(rpc(db, admin, 'rpc_admin_void_finance', r.id, 'Trying to rewrite history'))).code).toBe('conflict');
    expect((await failure(db.query(`update public.finance_records set status = 'void', voided_reason = 'sneaky edit' where id = $1`, [r.id]))).message).toMatch(/locked/);
    expect((await failure(db.query(`delete from public.reward_pools where period = '2026-11'`))).message).toMatch(/append-only/);
    expect((await failure(rpc(db, admin, 'rpc_admin_cancel_pool', '2026-11', 'Changing my mind later'))).code).toBe('conflict');
  });

  test('a pool for a period that has not ended cannot be allocated (points are not final)', async () => {
    await rpc(db, admin, 'rpc_admin_add_finance', 'revenue', '2026-12', 100_000, 'collected', 'December sales so far', '');
    await rpc(db, admin, 'rpc_admin_propose_pool', '2026-12');
    await rpc(db, admin, 'rpc_admin_approve_pool', '2026-12', 20_000);
    const view = await rpc(db, players.p1, 'rpc_get_rewards_overview');
    expect(view.currentPool).toMatchObject({ period: '2026-12', status: 'approved', fundedCentavos: 0 }); // approved ≠ funded ≠ shown
    await rpc(db, admin, 'rpc_admin_fund_pool', '2026-12', 20_000, 'BANK-TRANSFER-1139');
    const e = await failure(rpc(db, admin, 'rpc_admin_run_allocation', '2026-12', key()));
    expect(e.code).toBe('conflict');
    expect(e.message).toMatch(/not ended/);
    expect((await rpc(db, players.p1, 'rpc_get_rewards_overview')).currentPool).toMatchObject({ status: 'funded', fundedCentavos: 20_000 });
  });
});

describe('allocation', () => {
  let alloc: any;
  const k = key();

  test('runs pro-rata by verified points, capped per player, never above the funded amount — and matches the shared TypeScript maths', async () => {
    const points = await sql<{ id: string; pts: string; status: string }>(
      `select p.id, coalesce(sum(e.points),0)::text as pts, p.status from public.profiles p left join public.activity_events e on e.player_id = p.id and e.period = '2026-11' where p.role = 'player' group by p.id`,
    );
    const expected = computeAllocations(FUNDED, points.map((r) => ({ playerId: r.id, points: Number(r.pts), inGoodStanding: r.status === 'active' })));

    alloc = await rpc(db, admin, 'rpc_admin_run_allocation', '2026-11', k);
    expect(alloc.status).toBe('allocated');
    expect(alloc.allocatedCentavos).toBe(expected.allocatedCentavos);
    expect(alloc.allocatedCentavos).toBeLessThanOrEqual(FUNDED);
    expect(alloc.unallocatedCentavos).toBe(FUNDED - expected.allocatedCentavos);
    expect(alloc.eligiblePlayers).toBe(6);
    expect(alloc.totalPoints).toBe(1050);

    const rows = await sql<{ player_id: string; amount_centavos: string; capped: boolean; points: string; share_bps: number }>(
      `select player_id, amount_centavos::text, capped, points::text, share_bps from public.reward_allocations where period = '2026-11'`,
    );
    expect(rows).toHaveLength(expected.lines.length);
    for (const line of expected.lines) {
      const row = rows.find((r) => r.player_id === line.playerId)!;
      expect(Number(row.amount_centavos)).toBe(line.amountCentavos);
      expect(row.capped).toBe(line.capped);
      expect(Number(row.points)).toBe(line.points);
      expect(row.share_bps).toBe(line.shareBps);
    }
    expect(rows.reduce((t, r) => t + Number(r.amount_centavos), 0)).toBeLessThanOrEqual(FUNDED);
    // p1 earned double the points but is held to the 20% per-player cap
    const p1 = rows.find((r) => r.player_id === players.p1)!;
    expect(Number(p1.amount_centavos)).toBe(20_000);
    expect(p1.capped).toBe(true);
  });

  test('paying more never helps: below-minimum, suspended, admin and big-spender accounts receive nothing', async () => {
    for (const id of [p7, suspended, spender, adminPlayer]) {
      expect(await rewardBal(db, id)).toBe(0);
      expect((await sql(`select count(*)::int as c from public.reward_allocations where player_id = $1`, [id]))[0].c).toBe(0);
    }
    for (const nm of names) expect(await rewardBal(db, players[nm])).toBeGreaterThan(0);
    // and the game rules give purchases / membership no way to add points
    expect((await sql(`select count(*)::int as c from public.activity_events where player_id = $1 and kind = 'purchase' and points <> 0`, [spender]))[0].c).toBe(0);
  });

  test('running it again — same key or a new one — never pays anyone twice', async () => {
    const total = async () => Number((await sql(`select coalesce(sum(amount),0)::text as t from public.ledger_entries where kind = 'reward_allocation'`))[0].t);
    const before = await total();
    expect(await rpc(db, admin, 'rpc_admin_run_allocation', '2026-11', k)).toEqual(alloc); // replay returns the stored result
    expect((await failure(rpc(db, admin, 'rpc_admin_run_allocation', '2026-11', key()))).code).toBe('conflict');
    expect(await total()).toBe(before);
  });

  test('allocations are append-only and unique per player per period, even for a direct database write', async () => {
    expect((await failure(db.query(`update public.reward_allocations set amount_centavos = amount_centavos + 1`))).message).toMatch(/append-only/);
    expect((await failure(db.query(`delete from public.reward_allocations`))).message).toMatch(/append-only/);
    const [a] = await sql(`select * from public.reward_allocations where player_id = $1`, [players.p2]);
    const [l] = await sql(`select id from public.ledger_entries where player_id = $1 and kind = 'reward_allocation'`, [players.p2]);
    const dup = await failure(db.query(
      `insert into public.reward_allocations (period, player_id, points, share_bps, amount_centavos, ledger_id) values ($1, $2, 1, 1, 1, $3)`, ['2026-11', a.player_id, l.id],
    ));
    expect(dup.message).toMatch(/duplicate key|funded pool|unique/);
  });

  test('the money in the players’ wallets adds up to what was allocated', async () => {
    const [r] = await sql(`select coalesce(sum(amount),0)::int as s from public.ledger_entries where wallet = 'reward'`);
    expect(r.s).toBe(alloc.allocatedCentavos);
  });
});

describe('reward claims (no payout processing)', () => {
  let p2claim: any;

  test('a claim needs a verified account, the ₱50 minimum, and enough Reward Balance', async () => {
    const p = players.p2;
    expect((await failure(rpc(db, p, 'rpc_submit_claim', 10_000, key()))).code).toBe('forbidden'); // unverified
    await verify(db, p);
    expect((await failure(rpc(db, p, 'rpc_submit_claim', 4_999, key()))).code).toBe('validation');
    expect((await failure(rpc(db, p, 'rpc_submit_claim', 999_999, key()))).code).toBe('validation');
  });

  test('submitting holds the amount; cancelling releases it; nothing is ever shown as paid', async () => {
    const p = players.p2;
    const bal = await rewardBal(db, p);
    const k = key();
    p2claim = await rpc(db, p, 'rpc_submit_claim', 10_000, k);
    expect(p2claim).toMatchObject({ status: 'submitted', payoutStatus: 'not_started', amountCentavos: 10_000 });
    expect(await rewardBal(db, p)).toBe(bal - 10_000);
    expect(await rpc(db, p, 'rpc_submit_claim', 10_000, k)).toEqual(p2claim); // replay: no second hold
    expect(await rewardBal(db, p)).toBe(bal - 10_000);
    expect((await failure(rpc(db, p, 'rpc_submit_claim', bal, key()))).code).toBe('validation'); // more than what's left

    const cancelled = await rpc(db, p, 'rpc_cancel_claim', p2claim.id);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.releaseRef).toMatch(/^RW-/);
    expect(await rewardBal(db, p)).toBe(bal);
    expect((await failure(rpc(db, p, 'rpc_cancel_claim', p2claim.id))).code).toBe('conflict');
    expect((await failure(rpc(db, players.p3, 'rpc_cancel_claim', p2claim.id))).code).toBe('not_found'); // someone else's claim
  });

  test('approval records the decision only: the payout stays "awaiting integration", and "paid" is impossible', async () => {
    const p = players.p2;
    p2claim = await rpc(db, p, 'rpc_submit_claim', 10_000, key());
    expect((await failure(rpc(db, p, 'rpc_admin_review_claim', p2claim.id, 'approve', ''))).code).toBe('forbidden'); // players can't review
    const approved = await rpc(db, admin, 'rpc_admin_review_claim', p2claim.id, 'approve', 'Looks good');
    expect(approved).toMatchObject({ status: 'approved', payoutStatus: 'awaiting_payout_integration' });
    expect((await failure(rpc(db, p, 'rpc_cancel_claim', p2claim.id))).code).toBe('conflict');

    for (const stmt of [
      `update public.reward_claims set status = 'paid', payout_status = 'paid' where id = '${p2claim.id}'`,
      `update public.reward_claims set payout_status = 'paid' where id = '${p2claim.id}'`,
    ]) expect((await failure(db.query(stmt))).message, stmt).toMatch(/Payout processing is not enabled/);
    expect((await failure(db.query(`update public.reward_claims set amount_centavos = 5000 where id = $1`, [p2claim.id]))).message).toMatch(/cannot change/);
    expect((await failure(db.query(`delete from public.reward_claims where id = $1`, [p2claim.id]))).message).toMatch(/cannot be deleted/);
    const [{ s }] = await sql(`select count(*)::int as s from public.reward_claims where status = 'paid' or payout_status = 'paid'`);
    expect(s).toBe(0);
  });

  test('rejecting needs a reason and returns the held amount to the player', async () => {
    const p = players.p3;
    await verify(db, p);
    const bal = await rewardBal(db, p);
    const c = await rpc(db, p, 'rpc_submit_claim', 5_000, key());
    expect(await rewardBal(db, p)).toBe(bal - 5_000);
    expect((await failure(rpc(db, admin, 'rpc_admin_review_claim', c.id, 'reject', ''))).code).toBe('validation');
    const rejected = await rpc(db, admin, 'rpc_admin_review_claim', c.id, 'reject', 'Could not verify the account details');
    expect(rejected).toMatchObject({ status: 'rejected', reviewNote: 'Could not verify the account details' });
    expect(await rewardBal(db, p)).toBe(bal);
    expect((await failure(rpc(db, admin, 'rpc_admin_review_claim', c.id, 'approve', ''))).code).toBe('conflict'); // already decided
  });

  test('approving an unverified player’s claim is refused', async () => {
    const p = players.p4;
    await verify(db, p);
    const c = await rpc(db, p, 'rpc_submit_claim', 5_000, key());
    await sql(`update public.profiles set verified = false where id = $1`, [p]);
    expect((await failure(rpc(db, admin, 'rpc_admin_review_claim', c.id, 'approve', ''))).code).toBe('validation');
  });

  test('holds can’t be reversed by hand, and an allocation can’t be reversed below what the player still holds', async () => {
    const [hold] = await sql(`select id from public.ledger_entries where kind = 'claim_hold' limit 1`);
    expect((await failure(rpc(db, admin, 'rpc_admin_reverse_entry', hold.id, 'Trying to release a hold by hand', key()))).code).toBe('conflict');
    const [p2alloc] = await sql(`select ledger_id from public.reward_allocations where player_id = $1`, [players.p2]);
    const e = await failure(rpc(db, admin, 'rpc_admin_reverse_entry', p2alloc.ledger_id, 'Reversing after the player claimed', key()));
    expect(['validation', 'not_enough_coins']).toContain(e.code); // would overdraw the Reward Balance
  });

  test('an unclaimed allocation can be reversed: the balance returns to zero and the pool total follows', async () => {
    const p = players.p5;
    const before = (await rpc(db, admin, 'rpc_admin_list_pools')).find((x: any) => x.period === '2026-11');
    const [a] = await sql(`select ledger_id, amount_centavos::int as amt from public.reward_allocations where player_id = $1`, [p]);
    const rev = await rpc(db, admin, 'rpc_admin_reverse_entry', a.ledger_id, 'Account flagged during review', key());
    expect(rev.amount).toBe(-a.amt);
    expect(await rewardBal(db, p)).toBe(0);
    const after = (await rpc(db, admin, 'rpc_admin_list_pools')).find((x: any) => x.period === '2026-11');
    expect(after.allocatedCentavos).toBe(before.allocatedCentavos - a.amt);
    expect(after.unallocatedCentavos).toBe(before.unallocatedCentavos + a.amt);
    expect((await sql(`select count(*)::int as c from public.reward_allocations where player_id = $1`, [p]))[0].c).toBe(1); // history kept
  });
});

describe('what players see', () => {
  test('rewards overview: formula, balances, own allocations and claims only', async () => {
    const v = await rpc(db, players.p2, 'rpc_get_rewards_overview');
    expect(v.currentPeriod).toBe('2026-12');
    expect(v.minPoints).toBe(150);
    expect(v.claimRules).toMatchObject({ minClaimCentavos: 5000, verified: true, payoutsEnabled: false });
    expect(v.currentPool.formula).toEqual({ capBps: 2000, minPoints: 150, maxShareBps: 2000 });
    expect(v.pastPools.map((x: any) => x.period)).toEqual(['2026-11']);
    expect(v.pastPools[0]).toMatchObject({ status: 'allocated', fundedCentavos: FUNDED, eligiblePlayers: 6 });
    expect(v.allocations).toHaveLength(1);
    expect(v.allocations[0].playerId).toBe(players.p2);
    expect(v.claims.every((c: any) => c.playerId === players.p2)).toBe(true);
    expect(v.balance.heldCentavos).toBe(10_000);
    const other = await rpc(db, players.p6, 'rpc_get_rewards_overview');
    expect(other.claims).toEqual([]);
  });

  test('a period with no pool shows exactly zero', async () => {
    await setNow(db, '2027-01-05T04:00:00Z'); // January: nothing created
    const v = await rpc(db, players.p1, 'rpc_get_rewards_overview');
    expect(v.currentPool).toMatchObject({ period: '2027-01', status: 'none', fundedCentavos: 0, allocatedCentavos: 0 });
    await setNow(db, '2026-12-10T04:00:00Z');
  });

  test('the leaderboard ranks this month’s verified points, active players only', async () => {
    await givePoints(players.p1, '2026-12', 30);
    await givePoints(players.p2, '2026-12', 50);
    await givePoints(players.p3, '2026-12', 50);
    await givePoints(suspended, '2026-12', 999);
    const board = await rpc(db, players.p1, 'rpc_get_leaderboard');
    expect(board.map((r: any) => r.points)).toEqual([50, 50, 30]);
    expect(board[0].rank).toBe(1);
    expect(board.every((r: any) => r.playerId !== suspended)).toBe(true);
    expect(board.find((r: any) => r.isMe).playerId).toBe(players.p1);
    expect(board[2]).toMatchObject({ playerId: players.p1, isMe: true });
  });
});

describe('closing, cancelling and the scheduled job', () => {
  test('a pool can be closed only after allocation, and then nothing changes', async () => {
    expect((await failure(rpc(db, admin, 'rpc_admin_close_pool', '2026-12'))).code).toBe('conflict'); // still funded, not allocated
    const closed = await rpc(db, admin, 'rpc_admin_close_pool', '2026-11');
    expect(closed.status).toBe('closed');
    expect((await failure(db.query(`update public.reward_pools set status = 'funded' where period = '2026-11'`))).message).toMatch(/Illegal pool transition|cannot be changed/);
    expect((await failure(rpc(db, admin, 'rpc_admin_run_allocation', '2026-11', key()))).code).toBe('conflict');
  });

  test('only a draft or approved pool can be cancelled, and the reason is required', async () => {
    await rpc(db, admin, 'rpc_admin_propose_pool', '2026-10');
    expect((await failure(rpc(db, admin, 'rpc_admin_cancel_pool', '2026-10', 'no'))).code).toBe('validation');
    const cancelled = await rpc(db, admin, 'rpc_admin_cancel_pool', '2026-10', 'No eligible revenue that month');
    expect(cancelled.status).toBe('cancelled');
    expect((await failure(rpc(db, admin, 'rpc_admin_approve_pool', '2026-10', 0))).code).toBe('validation');
  });

  test('the monthly job (service role) creates a DRAFT only — it never approves or funds', async () => {
    const e = await failure(asRole(db, 'authenticated', admin, () => db.query(`select public.job_create_draft_pool('2026-09')`)));
    expect(e.message).toMatch(/permission denied/);
    const r = await asRole(db, 'service_role', null, async () => (await db.query<{ r: any }>(`select public.job_create_draft_pool('2026-09') as r`)).rows[0].r);
    expect(r).toMatchObject({ status: 'draft', approvedCentavos: 0, fundedCentavos: 0 });
    // calling it again, or on a pool that is further along, changes nothing
    const again = await asRole(db, 'service_role', null, async () => (await db.query<{ r: any }>(`select public.job_create_draft_pool('2026-12') as r`)).rows[0].r);
    expect(again).toMatchObject({ status: 'funded', fundedCentavos: 20_000 });
    const [a] = await sql(`select actor from public.audit_log where action = 'pool.propose' and target = '2026-09'`);
    expect(a.actor).toBe('system:monthly-pool-job');
  });

  test('the audit trail records each admin step, with who did it', async () => {
    const audit = await rpc(db, admin, 'rpc_admin_list_audit');
    const actions = new Set(audit.map((x: any) => x.action));
    for (const a of ['pool.propose', 'pool.approve', 'pool.fund', 'pool.allocate', 'pool.close', 'pool.cancel', 'claim.approve', 'claim.reject', 'finance.add', 'finance.void', 'ledger.reverse']) {
      expect(actions.has(a), a).toBe(true);
    }
    expect(audit.find((x: any) => x.action === 'pool.fund').actor).toBe(admin);
  });

  test('the monthly report and overview add up', async () => {
    const report = await rpc(db, admin, 'rpc_admin_monthly_report', '2026-11');
    expect(report.finance.maxPool).toBe(140_000);
    expect(report.pool).toMatchObject({ status: 'closed', fundedCentavos: FUNDED });
    expect(report.activePlayers).toBeGreaterThanOrEqual(6);
    const overview = await rpc(db, admin, 'rpc_admin_overview');
    expect(overview.claimsAwaitingReview).toBeGreaterThanOrEqual(0);
    expect(overview.players).toBeGreaterThan(8);
    expect(overview.isDemo).toBe(false);
  });
});
