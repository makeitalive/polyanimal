// The UI is written once and runs against EITHER backend. This test runs the same actions through the demo backend and through
// the real Supabase adapter (real SQL, row-level security) and compares the SHAPE of every result — keys and value types — so a
// field that exists on one side but not the other is caught here, not by a blank screen in the browser.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDemoApi, setDemoLatencyScale } from '@/api/demo/adapter';
import { resetState } from '@/api/demo/state';
import '@/api/demo/seed';
import { createGameApi } from '@/api/supabase/gameApi';
import { STARTER_ANIMAL_IDS } from '@/config/animals';
import type { GameApi } from '@/api/types';
import { createDb, makeAdmin, newUser, type Db } from './harness';
import { createPgliteTransport, type PgliteTransport } from './pgliteTransport';

setDemoLatencyScale(0);

let db: Db;
let t: PgliteTransport;
let real: GameApi;
const demo = createDemoApi();
let n = 0;
const key = () => `shape-key-${++n}-${Math.random().toString(36).slice(2, 8)}`;
const sql = async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows as any[];

const diffs: string[] = [];
/** How many leaf values were really compared per call — guards against a comparison that silently compares nothing. */
const compared = new Map<string, number>();
const kindOf = (v: unknown) => (v === null || v === undefined ? 'nullish' : Array.isArray(v) ? 'array' : typeof v);

/** Optional fields: the demo only sets them once something has happened, the database always returns them. */
const OPTIONAL_KEYS = ['verificationRequested'];

function compare(label: string, demoValue: any, realValue: any, path = '') {
  const a = kindOf(demoValue);
  const b = kindOf(realValue);
  if (a === 'nullish' || b === 'nullish') return;
  if (a !== 'object' && a !== 'array') compared.set(label, (compared.get(label) ?? 0) + 1);
  if (a !== b) {
    diffs.push(`${label}${path}: demo is ${a}, supabase is ${b}`);
    return;
  }
  if (a === 'array') {
    if (demoValue.length && realValue.length) compare(label, demoValue[0], realValue[0], `${path}[0]`);
    return;
  }
  if (a === 'object') {
    for (const k of Object.keys(demoValue)) {
      if (demoValue[k] === undefined) continue;
      if (!(k in realValue)) diffs.push(`${label}${path}.${k}: missing in supabase result`);
      else compare(label, demoValue[k], realValue[k], `${path}.${k}`);
    }
    for (const k of Object.keys(realValue)) {
      if (realValue[k] === undefined) continue;
      if (!(k in demoValue) && !OPTIONAL_KEYS.includes(k)) diffs.push(`${label}${path}.${k}: extra in supabase result`);
    }
  }
}

/** Labels where fewer than 4 values were compared (usually: one side returned nothing, so the check proved little). */
const thin = (labels: string[]) => labels.filter((l) => (compared.get(l) ?? 0) < 4);

beforeAll(async () => {
  db = await createDb({ seed: true });
  t = createPgliteTransport(db);
  real = createGameApi(t, { catalogTtlMs: 0 });
  resetState();
});
afterAll(async () => {
  await db.close();
});

test('player-facing results have the same shape on both backends', async () => {
  // demo: the seeded player; real: a fresh signed-up player who then does the same things
  await demo.signInDemo('player');
  await real.signUp('shape@example.test', 'correct-horse-battery', 'Shaper');
  const me = t.currentUser()!;
  const starter = STARTER_ANIMAL_IDS[0];
  const dOwned = (await demo.listCollection()).find((e) => e.owned)!;
  await real.chooseStarter(starter, key());

  compare('getProfile', await demo.getProfile(), await real.getProfile());
  compare('getDashboard', await demo.getDashboard(), await real.getDashboard());
  compare('listCollection', await demo.listCollection(), await real.listCollection());
  compare('getAnimal', await demo.getAnimal(dOwned.def.id), await real.getAnimal(starter));
  compare('getActivityStatus', await demo.getActivityStatus(), await real.getActivityStatus());

  // activities (the demo player may already have done today's; fall back to a fresh demo player)
  await demo.signInDemo('new');
  const dStarter = (await demo.listCollection()).find((e) => e.def.acquisition.starter)!.def.id;
  await demo.chooseStarter(dStarter, key());
  compare('dailyCheckIn', await demo.dailyCheckIn(key()), await real.dailyCheckIn(key()));
  compare('careForAnimal', await demo.careForAnimal(dStarter, 'feed', key()), await real.careForAnimal(starter, 'feed', key()));
  compare('explore', await demo.explore('misty-forest', dStarter, key()), await real.explore('misty-forest', starter, key()));
  compare('getActivityStatus(after)', await demo.getActivityStatus(), await real.getActivityStatus());
  compare('listQuests', await demo.listQuests(), await real.listQuests());
  compare('getDashboard(after)', await demo.getDashboard(), await real.getDashboard());

  const [dq, rq] = [(await demo.listQuests()).quests.find((q) => q.status === 'claimable'), (await real.listQuests()).quests.find((q) => q.status === 'claimable')];
  if (dq && rq) compare('claimQuest', await demo.claimQuest(dq.instanceKey, key()), await real.claimQuest(rq.instanceKey, key()));

  compare('listProducts', await demo.listProducts(), await real.listProducts());
  compare('getMembership', await demo.getMembership(), await real.getMembership());
  compare('getInventory', await demo.getInventory(), await real.getInventory());
  compare('getWallet', await demo.getWallet(), await real.getWallet());
  compare('listLedger', await demo.listLedger('coins', 5), await real.listLedger('coins', 5));
  compare('getRewards', await demo.getRewards(), await real.getRewards());
  compare('getLeaderboard', await demo.getLeaderboard(), await real.getLeaderboard());

  // a coin purchase, and Plus-only insights
  const dProduct = (await demo.listProducts()).find((p) => p.coinPrice !== null && p.coinPrice <= 100 && !p.fullyOwned && p.grants.every((g) => g.kind !== 'animal'));
  const rProduct = (await real.listProducts()).find((p) => p.coinPrice !== null && !p.fullyOwned && p.grants.every((g) => g.kind !== 'animal'));
  if (dProduct && rProduct) {
    const funder = await newUser(db, 'Funder');
    await makeAdmin(db, funder);
    t.signInAs(funder);
    await real.adminAdjustCoins(me, 5000, 'Funds for the shape test', key());
    t.signInAs(me);
    compare('purchaseWithCoins', await demo.purchaseWithCoins(dProduct.id, key()), await real.purchaseWithCoins(rProduct.id, key()));
  }
  await sql(`insert into public.memberships (player_id, active, started_at, renews_at) values ($1, true, now(), '2099-01-01')`, [me]);
  const dm = await demo.subscribeMembership(key());
  expect(dm.active).toBe(true);
  compare('getInsights', await demo.getInsights(), await real.getInsights());
  compare('getMembership(active)', await demo.getMembership(), await real.getMembership());
  // other players: give the real side someone to find (with an animal), then compare both backends
  const friendId = await newUser(db, 'Friendly');
  t.signInAs(friendId);
  await real.chooseStarter(starter, key());
  t.signInAs(me);
  const dOther = (await demo.searchPlayers('mango'))[0];
  expect(dOther.displayName).toBe('MangoBreeze');
  compare('searchPlayers', await demo.searchPlayers(''), await real.searchPlayers(''));
  compare('searchPlayers(text)', await demo.searchPlayers('mango'), await real.searchPlayers('friend'));
  await demo.addFriend(dOther.playerId);
  await real.addFriend(friendId);
  compare('listFriends', await demo.listFriends(), await real.listFriends());
  compare('getPublicProfile', await demo.getPublicProfile(dOther.playerId), await real.getPublicProfile(friendId));
  await demo.removeFriend(dOther.playerId);
  await real.removeFriend(friendId);

  expect(diffs, diffs.join('\n')).toEqual([]);
  expect(thin(['getProfile', 'getDashboard', 'searchPlayers', 'searchPlayers(text)', 'listFriends', 'getPublicProfile', 'listCollection', 'getAnimal', 'dailyCheckIn', 'careForAnimal', 'explore', 'listQuests', 'listProducts', 'getWallet', 'listLedger', 'getRewards', 'getLeaderboard', 'getInsights', 'getMembership(active)'])).toEqual([]);
});

test('admin-facing results have the same shape on both backends', async () => {
  diffs.length = 0;
  await demo.signInDemo('admin');
  const adminId = await newUser(db, 'Boss');
  await makeAdmin(db, adminId);
  t.signInAs(adminId);

  // give the real side something to show: finance → pool → points → allocation → a claim
  const [player] = await sql(`select id from public.profiles where display_name = 'Shaper'`);
  await real.adminAddFinanceRecord({ kind: 'revenue', period: '2026-11', amountCentavos: 400_000, status: 'collected', description: 'Store sales', reference: 'INV-9' });
  await real.adminProposePool('2026-11');
  await real.adminApprovePool('2026-11', 60_000);
  await real.adminFundPool('2026-11', 60_000, 'BANK-REF-1');
  await sql(`insert into public.activity_events (player_id, kind, title, points, at, day, period) values ($1, 'seed', 'x', 300, '2026-11-15T04:00:00Z', '2026-11-15', '2026-11')`, [player.id]);
  await sql(`select set_config('app.now', '2026-12-10T04:00:00Z', false)`);
  await real.adminRunAllocation('2026-11', key());
  await real.adminSetPlayerVerified(player.id, true, 'Verified for the shape test');
  t.signInAs(player.id);
  await real.submitRewardClaim(6_000, key());
  t.signInAs(adminId);

  compare('adminOverview', await demo.adminOverview(), await real.adminOverview());
  compare('adminListPlayers', await demo.adminListPlayers(), await real.adminListPlayers());
  compare('adminListAnimals', await demo.adminListAnimals(), await real.adminListAnimals());
  compare('adminListProducts', await demo.adminListProducts(), await real.adminListProducts());
  compare('adminListQuestDefs', await demo.adminListQuestDefs(), await real.adminListQuestDefs());
  compare('adminListLedger', await demo.adminListLedger({ limit: 20 }), await real.adminListLedger({ limit: 20 }));
  compare('adminListFinance', await demo.adminListFinance(), await real.adminListFinance());
  const dPools = await demo.adminListPools();
  const rPools = await real.adminListPools();
  compare('adminListPools', dPools, rPools);
  const dAllocPool = dPools.find((p) => p.status === 'allocated' || p.status === 'closed');
  if (dAllocPool) compare('adminListAllocations', await demo.adminListAllocations(dAllocPool.period), await real.adminListAllocations('2026-11'));
  compare('adminListClaims', await demo.adminListClaims(), await real.adminListClaims());
  compare('adminListMemberships', await demo.adminListMemberships(), await real.adminListMemberships());
  compare('adminListAudit', await demo.adminListAudit(), await real.adminListAudit());
  compare('adminMonthlyReport', await demo.adminMonthlyReport(dAllocPool?.period ?? '2026-11'), await real.adminMonthlyReport('2026-11'));
  expect(diffs, diffs.join('\n')).toEqual([]);
  expect(thin(['adminOverview', 'adminListPlayers', 'adminListAnimals', 'adminListProducts', 'adminListQuestDefs', 'adminListLedger', 'adminListFinance', 'adminListPools', 'adminListAllocations', 'adminListClaims', 'adminListMemberships', 'adminListAudit', 'adminMonthlyReport'])).toEqual([]);
});
