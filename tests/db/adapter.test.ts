// End-to-end test of the REAL Supabase adapter (src/api/supabase/gameApi.ts) against the REAL SQL migrations, running as the
// `authenticated` role with row-level security — everything except the network hop to a hosted Supabase project.
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { STARTER_ANIMAL_IDS, ANIMALS } from '@/config/animals';
import { PRODUCTS } from '@/config/products';
import { createGameApi } from '@/api/supabase/gameApi';
import { ApiError } from '@/types';
import type { GameApi } from '@/api/types';
import { createDb, makeAdmin, newUser, verify, type Db } from './harness';
import { createPgliteTransport, type PgliteTransport } from './pgliteTransport';

let db: Db;
let t: PgliteTransport;
let api: GameApi;
let adminId: string;
let n = 0;
const key = () => `adapter-key-${++n}-${Math.random().toString(36).slice(2, 8)}`;
const sql = async <T = any>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;

const fails = async (p: Promise<unknown>, code: string) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe(code);
    return e as ApiError;
  }
  throw new Error(`expected the call to fail with ${code}`);
};

beforeAll(async () => {
  // keep the browser clock and the database test clock on the same day
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T04:00:00Z'));
  db = await createDb({ seed: true });
  t = createPgliteTransport(db);
  api = createGameApi(t, { catalogTtlMs: 0 });
  adminId = await newUser(db, 'Boss');
  await makeAdmin(db, adminId);
});
afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

const signIn = (id: string | null) => t.signInAs(id);

describe('session', () => {
  test('signed out → no session; backend info is fail-closed and says payments/payouts are off', async () => {
    signIn(null);
    expect(await api.getSession()).toBeNull();
    expect(await api.getBackendInfo()).toEqual({ mode: 'supabase', paymentsEnabled: false, demoCheckout: false, payoutsEnabled: false });
    await fails(api.getDashboard(), 'not_signed_in');
  });

  test('sign up creates a player with the welcome gift; sign in / out round-trips; demo helpers are unsupported', async () => {
    const s = await api.signUp('maya@example.test', 'correct-horse-battery', 'Maya');
    expect(s).toMatchObject({ displayName: 'Maya', role: 'player', mode: 'supabase', email: 'maya@example.test' });
    expect((await api.getWallet()).coins).toBe(100);
    await api.signOut();
    expect(await api.getSession()).toBeNull();
    expect((await api.signInWithPassword('MAYA@example.test', 'correct-horse-battery')).displayName).toBe('Maya');
    await fails(api.signInWithPassword('nobody@example.test', 'x'), 'validation');
    await fails(api.signInDemo('player'), 'unsupported');
    await fails(api.demoAdvance('next-day'), 'unsupported');
    await fails(api.demoReset(), 'unsupported');
  });
});

describe('a new player’s first day', () => {
  const starter = STARTER_ANIMAL_IDS[0];

  test('collection starts empty; choosing a starter is idempotent and sets the featured animal', async () => {
    const before = await api.listCollection();
    expect(before).toHaveLength(ANIMALS.length);
    expect(before.every((e) => e.owned === null)).toBe(true);
    expect(before.find((e) => e.def.id === ANIMALS.find((a) => a.acquisition.minPlayerLevel > 1)!.id)!.unlocked).toBe(false);

    const k = key();
    const entry = await api.chooseStarter(starter, k);
    expect(entry.owned).toMatchObject({ level: 1, xp: 0, source: 'starter' });
    await api.chooseStarter(starter, k); // replay: fine
    await fails(api.chooseStarter(STARTER_ANIMAL_IDS[1], key()), 'conflict');
    const profile = await api.getProfile();
    expect(profile.featuredAnimalId).toBe(starter);
  });

  test('check-in, care and exploration reward through the server; replays and repeats never double-pay', async () => {
    const k = key();
    const a = await api.dailyCheckIn(k);
    expect(a).toMatchObject({ coins: 15, points: 10, replayed: false, streak: 1 });
    expect((await api.dailyCheckIn(k)).replayed).toBe(true);
    await fails(api.dailyCheckIn(key()), 'already_done');

    expect(await api.careForAnimal(starter, 'feed', key())).toMatchObject({ coins: 5, points: 4 });
    await fails(api.careForAnimal(starter, 'feed', key()), 'already_done');
    const ex = await api.explore('misty-forest', starter, key());
    expect(ex.points).toBe(8);
    expect(ex.coins).toBeGreaterThan(30);

    const status = await api.getActivityStatus();
    expect(status).toMatchObject({ checkedIn: true, streak: 1, pointsToday: 22, pointsCap: 40, care: { [starter]: { feed: true } }, explore: { 'misty-forest': true } });
    expect((await api.getWallet()).coins).toBe(100 + 15 + 5 + ex.coins);
  });

  test('quests list with their definitions; a completed quest can be claimed once', async () => {
    const { quests, season } = await api.listQuests();
    expect(season?.id).toBe('winter-lights');
    expect(quests.filter((q) => q.def.cadence === 'daily')).toHaveLength(3);
    expect(quests[0].def.title).toBeTruthy();
    const claimable = quests.find((q) => q.status === 'claimable');
    if (claimable) {
      const r = await api.claimQuest(claimable.instanceKey, key());
      expect(r.coins).toBe(claimable.def.rewardCoins);
      await fails(api.claimQuest(claimable.instanceKey, key()), 'already_done');
    }
    expect(quests.filter((q) => q.def.cadence === 'plus').every((q) => q.status === 'locked')).toBe(true);
  });

  test('the dashboard assembles from the server: level, coins, ₱0 reward display, featured animal, quests, leaderboard', async () => {
    const d = await api.getDashboard();
    expect(d.profile.displayName).toBe('Maya');
    expect(d.level.level).toBe(1);
    expect(d.coins).toBeGreaterThan(100);
    expect(d.reward).toMatchObject({ availableCentavos: 0, poolFundedCentavos: 0, poolStatus: 'none', period: '2026-12', minPoints: 150, isDemo: false });
    expect(d.animalsOwned).toBe(1);
    expect(d.animalsTotal).toBe(ANIMALS.length);
    expect(d.featured?.def.id).toBe(starter);
    expect(d.recent.length).toBeGreaterThan(0);
    expect(d.recent[0].id).toMatch(/^evt_\d+$/);
    expect(d.quests.every((q) => q.def.cadence !== 'milestone' && q.status !== 'locked')).toBe(true);
    expect(d.leaderboard.find((r) => r.isMe)).toBeTruthy();
    expect(d.membership.active).toBe(false);
    expect(d.collectionScore).toBeGreaterThan(0);
  });

  test('wallet and ledger: newest first, references present, nothing in the reward wallet', async () => {
    const ledger = await api.listLedger('coins', 10);
    expect(ledger[0].createdAt >= ledger[ledger.length - 1].createdAt).toBe(true);
    expect(ledger.every((e) => /^GC-\d{8}-\d{6}$/.test(e.txRef) && typeof e.amount === 'number')).toBe(true);
    expect(ledger.map((e) => e.balanceAfter)[0]).toBe((await api.getWallet()).coins);
    expect(await api.listLedger('reward')).toEqual([]);
    const rw = await api.getRewards();
    expect(rw.currentPool).toMatchObject({ status: 'none', fundedCentavos: 0 });
    expect(rw.meetsMinPoints).toBe(false);
  });

  test('profile edits: validated names, owned avatar only, titles', async () => {
    await fails(api.updateProfile({ displayName: '!' }), 'validation');
    await fails(api.updateProfile({ avatarAnimalId: ANIMALS.find((a) => a.id !== starter)!.id }), 'forbidden');
    await fails(api.updateProfile({ title: 'Trail Blazer' }), 'forbidden'); // Plus title
    const p = await api.updateProfile({ displayName: 'Maya K', title: 'Zoo Explorer' });
    expect(p).toMatchObject({ displayName: 'Maya K', title: 'Zoo Explorer' });
  });
});

describe('shop, membership and the “no payments yet” rule', () => {
  test('peso checkout and membership are refused by the database; nothing is granted or recorded', async () => {
    const product = PRODUCTS.find((x) => x.pesoCentavos !== null && x.type !== 'membership')!;
    const before = (await sql(`select (select count(*) from public.orders) o, (select count(*) from public.finance_records) f`))[0];
    await fails(api.purchaseWithPesos(product.id, key()), 'payments_disabled');
    await fails(api.subscribeMembership(key()), 'payments_disabled');
    expect((await sql(`select (select count(*) from public.orders) o, (select count(*) from public.finance_records) f`))[0]).toEqual(before);
    expect((await api.getMembership()).active).toBe(false);
    await fails(api.getInsights(), 'forbidden');
  });

  test('collecting with coins: balance checked on the server, ownership reflected in product views', async () => {
    const product = PRODUCTS.find((x) => x.coinPrice !== null && x.grants.length > 0 && x.grants.every((g) => g.kind !== 'animal'))!;
    const views = await api.listProducts();
    const before = views.find((v) => v.id === product.id)!;
    expect(before).toMatchObject({ ownedCount: expect.any(Number), totalCount: product.grants.length });
    await fails(api.purchaseWithCoins(product.id, key()), 'not_enough_coins');

    const me = t.currentUser()!;
    signIn(adminId);
    await api.adminAdjustCoins(me, 5000, 'Test funds for the shop test', key());
    signIn(me);
    const k = key();
    const first = await api.purchaseWithCoins(product.id, k);
    expect(first.granted.length).toBeGreaterThan(0);
    expect(await api.purchaseWithCoins(product.id, k)).toEqual(first);
    expect((await api.listProducts()).find((v) => v.id === product.id)!.fullyOwned).toBe(true);
    expect((await api.getInventory()).cosmetics.length + (await api.getInventory()).decor.length).toBeGreaterThan(0);
  });

  test('Explorer Plus (granted out-of-band for this test) unlocks insights that match the activity log', async () => {
    const me = t.currentUser()!;
    await sql(`insert into public.memberships (player_id, active, started_at, renews_at) values ($1, true, '2026-12-01', '2027-01-01')`, [me]);
    const m = await api.getMembership();
    expect(m).toMatchObject({ active: true, plan: 'explorer_plus', isDemo: false });
    const ins = await api.getInsights();
    expect(ins.days).toHaveLength(14);
    expect(ins.days.at(-1)!.day).toBe('2026-12-10');
    const [{ pts }] = await sql(`select coalesce(sum(points),0)::int as pts from public.activity_events where player_id = $1 and day = '2026-12-10'`, [me]);
    expect(ins.totals.points).toBe(pts); // 22 from play, plus any quest points claimed earlier
    expect(pts).toBeGreaterThanOrEqual(22);
    expect(ins.totals.activeDays).toBe(1);
    expect(ins.byKind.find((x) => x.kind === 'checkin')!.count).toBe(1);
    await api.cancelMembership();
    expect((await api.getMembership()).cancelAtPeriodEnd).toBe(true);
  });
});

describe('the reward pool, end to end through the adapter', () => {
  let maya: string;
  beforeAll(() => {
    maya = t.currentUser()!;
  });

  test('admin builds a pool from finance records and the 20% cap holds', async () => {
    signIn(adminId);
    await api.adminAddFinanceRecord({ kind: 'revenue', period: '2026-11', amountCentavos: 500_000, status: 'collected', description: 'Store sales', reference: 'INV-1' });
    await api.adminAddFinanceRecord({ kind: 'processing_fee', period: '2026-11', amountCentavos: 50_000, status: 'collected', description: 'Fees', reference: '' });
    const listed = await api.adminListPools();
    const nov = listed.find((p) => p.period === '2026-11')!;
    expect(nov).toMatchObject({ created: false, maxPoolCentavos: 90_000 }); // 20% of (500,000 − 50,000)

    await api.adminProposePool('2026-11');
    await fails(api.adminApprovePool('2026-11', 90_001), 'validation');
    const approved = await api.adminApprovePool('2026-11', 80_000);
    expect(approved).toMatchObject({ status: 'approved', approvedCentavos: 80_000, fundedCentavos: 0 });
    const funded = await api.adminFundPool('2026-11', 50_000, 'BANK-REF-77');
    expect(funded).toMatchObject({ status: 'funded', fundedCentavos: 50_000 });
  });

  test('a player with enough verified points receives a share; purchases earned nothing', async () => {
    await sql(`insert into public.activity_events (player_id, kind, title, points, at, day, period) values ($1, 'seed', 'Nov points', 200, '2026-11-15T04:00:00Z', '2026-11-15', '2026-11')`, [maya]);
    signIn(adminId);
    const k = key();
    const done = await api.adminRunAllocation('2026-11', k);
    expect(done).toMatchObject({ status: 'allocated', eligiblePlayers: 1, allocatedCentavos: 10_000 }); // sole eligible player, held to the 20% cap
    expect(await api.adminRunAllocation('2026-11', k)).toEqual(done);
    await fails(api.adminRunAllocation('2026-11', key()), 'conflict');
    const allocs = await api.adminListAllocations('2026-11');
    expect(allocs).toHaveLength(1);
    expect(allocs[0]).toMatchObject({ playerId: maya, capped: true, amountCentavos: 10_000, playerName: 'Maya K' });

    signIn(maya);
    const rw = await api.getRewards();
    expect(rw.balance).toMatchObject({ availableCentavos: 10_000, heldCentavos: 0, lifetimeAllocatedCentavos: 10_000 });
    expect(rw.pastPools[0]).toMatchObject({ period: '2026-11', status: 'allocated', fundedCentavos: 50_000 });
    expect(rw.allocations[0].ledgerRef).toMatch(/^RW-/);
    expect((await api.listLedger('reward'))[0]).toMatchObject({ kind: 'reward_allocation', amount: 10_000 });
    expect((await api.getWallet()).reward.availableCentavos).toBe(10_000);
  });

  test('claims: verification required, hold and release, approval never means paid', async () => {
    signIn(maya);
    await fails(api.submitRewardClaim(5_000, key()), 'forbidden');
    expect((await api.requestVerification()).verificationRequested).toBe(true);
    signIn(adminId);
    await api.adminSetPlayerVerified(maya, true, 'Identity checked in test');
    signIn(maya);
    await fails(api.requestVerification(), 'already_done');
    await fails(api.submitRewardClaim(1_000, key()), 'validation');
    const claim = await api.submitRewardClaim(6_000, key());
    expect(claim).toMatchObject({ status: 'submitted', payoutStatus: 'not_started', amountCentavos: 6_000 });
    expect((await api.getWallet()).reward).toMatchObject({ availableCentavos: 4_000, heldCentavos: 6_000 });
    const cancelled = await api.cancelRewardClaim(claim.id);
    expect(cancelled.status).toBe('cancelled');
    expect((await api.getWallet()).reward.availableCentavos).toBe(10_000);

    const again = await api.submitRewardClaim(6_000, key());
    signIn(adminId);
    expect((await api.adminListClaims()).some((c) => c.id === again.id && c.playerName === 'Maya K')).toBe(true);
    const approved = await api.adminReviewClaim(again.id, 'approve', 'Checks out');
    expect(approved).toMatchObject({ status: 'approved', payoutStatus: 'awaiting_payout_integration' });
    expect(['paid']).not.toContain(approved.status);
    expect((await sql(`select count(*)::int as c from public.reward_claims where status = 'paid' or payout_status = 'paid'`))[0].c).toBe(0);
  });

  test('non-admins are refused by the database on every admin call', async () => {
    signIn(maya);
    await fails(api.adminOverview(), 'forbidden');
    await fails(api.adminListPlayers(), 'forbidden');
    await fails(api.adminListPools(), 'forbidden');
    await fails(api.adminApprovePool('2026-11', 1), 'forbidden');
    await fails(api.adminListAudit(), 'forbidden');
    await fails(api.adminAdjustCoins(maya, 99999, 'Giving myself coins please', key()), 'forbidden');
    await fails(api.adminUpsertAnimal(ANIMALS[0]), 'forbidden');
    // and the tables themselves are closed to a signed-in player
    expect(await api.adminListFinance().then(() => 'ok', (e: ApiError) => e.code)).toBe('forbidden');
  });
});

describe('admin console data', () => {
  test('overview, players, ledger, finance and monthly report', async () => {
    signIn(adminId);
    const o = await api.adminOverview();
    expect(o).toMatchObject({ isDemo: false, currentPeriod: '2026-12' });
    expect(o.players).toBeGreaterThanOrEqual(1);
    const players = await api.adminListPlayers('maya');
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ email: 'maya@example.test', displayName: 'Maya K', plus: true });
    expect(players[0].rewardAvailableCentavos).toBe(4_000);

    const ledger = await api.adminListLedger({ wallet: 'reward', limit: 20 });
    expect(ledger.every((e) => e.wallet === 'reward')).toBe(true);
    expect(ledger.length).toBeGreaterThan(0);
    expect(ledger.every((e) => e.playerId && e.txRef && e.reason)).toBe(true);
    const alloc = ledger.find((e) => e.kind === 'reward_allocation')!;
    const rev = await api.adminReverseEntry(alloc.id, 'Reversing in the adapter test run', key()).catch((e: ApiError) => e);
    expect(rev).toBeInstanceOf(ApiError); // Maya has a held claim, so reversing would overdraw her balance
    expect((rev as ApiError).code).toBe('validation');

    const fin = await api.adminListFinance('2026-11');
    expect(fin).toHaveLength(2);
    const added = await api.adminAddFinanceRecord({ kind: 'revenue', period: '2027-01', amountCentavos: 10_000, status: 'pending', description: 'Pending sale', reference: '' }).catch((e: ApiError) => e);
    expect(added).toMatchObject({ status: 'pending' });
    expect((await api.adminSettleFinanceRecord((added as any).id)).status).toBe('collected');
    expect((await api.adminVoidFinanceRecord((added as any).id, 'Entered in the wrong month')).status).toBe('void');

    const report = await api.adminMonthlyReport('2026-11');
    expect(report.finance.maxPool).toBe(90_000);
    expect(report.pool?.status).toBe('allocated');
    expect((await api.adminListMemberships()).some((m) => m.displayName === 'Maya K')).toBe(true);
  });

  test('catalogue editing: animals, products and quests are validated; plus quests can’t carry points', async () => {
    signIn(adminId);
    const animals = await api.adminListAnimals();
    expect(animals).toHaveLength(ANIMALS.length);
    const a = animals[0];
    await fails(api.adminUpsertAnimal({ ...a, acquisition: { ...a.acquisition, coinPrice: -5 } }), 'validation');
    const saved = await api.adminUpsertAnimal({ ...a, acquisition: { ...a.acquisition, coinPrice: a.acquisition.coinPrice + 10 } });
    expect(saved.acquisition.coinPrice).toBe(a.acquisition.coinPrice + 10);
    expect((await api.adminListAnimals())[0].acquisition.coinPrice).toBe(a.acquisition.coinPrice + 10);

    const products = await api.adminListProducts();
    const p = products.find((x) => x.coinPrice !== null && x.type !== 'membership')!;
    await fails(api.adminUpsertProduct({ ...p, grants: [{ kind: 'animal', id: 'no-such-animal' }] }), 'validation');
    await fails(api.adminUpsertProduct({ ...p, pesoCentavos: 500_000 }), 'validation');
    await api.adminUpsertProduct({ ...p, description: `${p.description} (edited)` });
    expect((await api.adminListProducts()).find((x) => x.id === p.id)!.description).toMatch(/edited/);

    const quests = await api.adminListQuestDefs();
    const plusQuest = quests.find((q) => q.cadence === 'plus')!;
    await fails(api.adminUpsertQuestDef({ ...plusQuest, rewardPoints: 5 }), 'validation');
    expect((await api.adminUpsertQuestDef({ ...plusQuest, rewardCoins: 50 })).rewardCoins).toBe(50);
  });

  test('the audit trail names who did what', async () => {
    signIn(adminId);
    const audit = await api.adminListAudit();
    expect(audit.length).toBeGreaterThan(8);
    const fund = audit.find((e) => e.action === 'pool.fund')!;
    expect(fund.actor).toBe('Boss'); // resolved from the admin's profile
    expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(['pool.propose', 'pool.approve', 'pool.allocate', 'claim.approve', 'player.verify', 'catalog.animal.update']));
  });
});

describe('error mapping', () => {
  test('a player cannot read other players’ rows through the adapter’s selects', async () => {
    const bob = await newUser(db, 'Bob');
    await verify(db, bob);
    signIn(bob);
    expect(await api.listLedger('coins')).toHaveLength(1); // only his own welcome gift
    expect((await api.getRewards()).claims).toEqual([]);
    expect((await api.getInventory()).cosmetics).toEqual([]);
    await fails(api.cancelRewardClaim('00000000-0000-0000-0000-000000000000'), 'not_found');
  });
});
