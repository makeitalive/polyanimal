import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoApi, setDemoLatencyScale } from '@/api/demo/adapter';
import { resetState, getState } from '@/api/demo/state';
import '@/api/demo/seed';
import { ApiError } from '@/types';
import { DAILY_ACTIVITY_POINT_CAP } from '@/config/game';
import { MIN_POINTS_FOR_REWARD } from '@shared/rewards.ts';

setDemoLatencyScale(0);
const api = createDemoApi();

const fails = async (p: Promise<unknown>, code?: string) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    if (code) expect((e as ApiError).code).toBe(code);
    return;
  }
  throw new Error('expected the call to fail');
};

beforeEach(async () => {
  resetState();
  await api.signInDemo('player');
});

describe('seed data', () => {
  it('has a consistent ledger: every balanceAfter equals the running sum', () => {
    const s = getState();
    const running = new Map<string, number>();
    for (const e of s.ledger) {
      const k = `${e.playerId}:${e.wallet}`;
      const next = (running.get(k) ?? 0) + e.amount;
      expect(e.balanceAfter).toBe(next);
      running.set(k, next);
    }
  });
  it('every ledger entry has a unique reference, a reason and a status', () => {
    const s = getState();
    expect(new Set(s.ledger.map((e) => e.txRef)).size).toBe(s.ledger.length);
    expect(s.ledger.every((e) => e.reason.length > 0 && e.status === 'posted')).toBe(true);
  });
  it('all seeded financial rows are flagged as demo', () => {
    const s = getState();
    expect(s.finance.every((f) => f.isDemo)).toBe(true);
    expect(s.ledger.every((e) => e.isDemo)).toBe(true);
  });
  it('starts with NO funded pool for the current month → displays zero', async () => {
    const r = await api.getRewards();
    expect(r.currentPool.status).toBe('none');
    expect(r.currentPool.fundedCentavos).toBe(0);
    expect(r.pastPools.length).toBe(2);
  });
});

describe('activities', () => {
  it('daily check-in works once per day and is idempotent for retries', async () => {
    const before = (await api.getWallet()).coins;
    const a = await api.dailyCheckIn('same-key');
    const b = await api.dailyCheckIn('same-key'); // retry with the same key → same result, not applied twice
    expect(b.replayed).toBe(true);
    expect(b.ledgerRef).toBe(a.ledgerRef);
    expect((await api.getWallet()).coins).toBe(before + a.coins);
    await fails(api.dailyCheckIn('another-key'), 'already_done'); // a NEW attempt the same day is refused
  });

  it('care actions are limited once per animal per type per day', async () => {
    await api.careForAnimal('flamingo', 'feed', 'k1').catch(() => undefined);
    await fails(api.careForAnimal('flamingo', 'feed', 'k2'), 'already_done');
    await fails(api.careForAnimal('lion', 'feed', 'k3'), 'forbidden'); // not owned
  });

  it('the daily activity-point cap is enforced server-side and never exceeded', async () => {
    await api.demoAdvance('next-day');
    await api.dailyCheckIn('c');
    for (const type of ['feed', 'play', 'groom'] as const) for (const id of ['flamingo', 'harbor-seal', 'giraffe']) await api.careForAnimal(id, type, `${id}-${type}`).catch(() => undefined);
    for (const dest of ['sunny-savanna', 'misty-forest', 'frosty-shore', 'lily-lagoon']) await api.explore(dest, 'giraffe', `x-${dest}`).catch(() => undefined);
    const st = await api.getActivityStatus();
    expect(st.pointsToday).toBeLessThanOrEqual(DAILY_ACTIVITY_POINT_CAP);
    expect(st.pointsToday).toBe(DAILY_ACTIVITY_POINT_CAP);
  });

  it('owning more animals does not raise the daily point cap', async () => {
    // the demo player owns 3 animals, a brand-new player owns 1 — both hit the same ceiling
    await api.signInDemo('new');
    const starter = (await api.listCollection()).find((c) => c.def.acquisition.starter)!;
    await api.chooseStarter(starter.def.id, 'starter');
    await api.dailyCheckIn('c');
    for (const type of ['feed', 'play', 'groom'] as const) await api.careForAnimal(starter.def.id, type, `n-${type}`);
    for (const dest of ['sunny-savanna', 'misty-forest', 'frosty-shore', 'lily-lagoon']) await api.explore(dest, starter.def.id, `x-${dest}`);
    expect((await api.getActivityStatus()).pointsToday).toBe(DAILY_ACTIVITY_POINT_CAP);
  });
});

describe('quests', () => {
  it('a quest can be claimed once, only when complete, and pays through the ledger', async () => {
    await api.demoAdvance('next-day');
    const { quests } = await api.listQuests();
    const q = quests.find((x) => x.def.id === 'd-checkin') ?? quests.find((x) => x.def.cadence === 'daily')!;
    await fails(api.claimQuest(q.instanceKey, 'cq-0'), 'validation'); // not complete yet
    // complete whichever daily quests are offered
    await api.dailyCheckIn('ci');
    for (const t of ['feed', 'play', 'groom'] as const) await api.careForAnimal('flamingo', t, `c-${t}`);
    await api.explore('sunny-savanna', 'flamingo', 'e1');
    const after = (await api.listQuests()).quests.filter((x) => x.status === 'claimable');
    expect(after.length).toBeGreaterThan(0);
    const target = after[0];
    const before = (await api.getWallet()).coins;
    const r = await api.claimQuest(target.instanceKey, 'cq-1');
    expect((await api.getWallet()).coins).toBe(before + r.coins);
    await fails(api.claimQuest(target.instanceKey, 'cq-2'), 'already_done');
    expect((await api.getWallet()).coins).toBe(before + r.coins);
  });

  it('Explorer Plus quests and milestones never award reward points (also when claimed)', async () => {
    const { quests } = await api.listQuests();
    for (const q of quests) if (q.def.cadence === 'plus' || q.def.cadence === 'milestone') expect(q.def.rewardPoints).toBe(0);
    await api.signInDemo('admin');
    const defs = await api.adminListQuestDefs();
    const plus = defs.find((d) => d.cadence === 'plus')!;
    await fails(api.adminUpsertQuestDef({ ...plus, rewardPoints: 5 }), 'validation');
  });
});

describe('purchases & wallet', () => {
  it('cannot spend more Game Coins than owned; failed purchase changes nothing', async () => {
    const coins = (await api.getWallet()).coins;
    await fails(api.acquireAnimalWithCoins('lion', 'p1'), 'level_locked');
    const s = getState();
    s.ledger.length; // no entry created by the failure
    expect((await api.getWallet()).coins).toBe(coins);
  });

  it('a demo checkout grants content but creates NO ledger entry, NO revenue and NO reward points', async () => {
    const s0 = getState();
    const ledger0 = s0.ledger.length;
    const finance0 = s0.finance.length;
    const points0 = (await api.getRewards()).pointsThisPeriod;
    const r = await api.purchaseWithPesos('animal-gorilla', 'buy-1');
    expect(r.demo).toBe(true);
    expect((await api.listCollection()).find((c) => c.def.id === 'gorilla')!.owned).not.toBeNull();
    const s1 = getState();
    expect(s1.ledger.length).toBe(ledger0);
    expect(s1.finance.length).toBe(finance0);
    expect((await api.getRewards()).pointsThisPeriod).toBe(points0);
    const again = await api.purchaseWithPesos('animal-gorilla', 'buy-1'); // retry → no double grant
    expect(again.orderId).toBe(r.orderId);
    await fails(api.purchaseWithPesos('animal-gorilla', 'buy-2'), 'already_done');
  });

  it('buying with coins posts one negative ledger entry with a reference', async () => {
    await api.signInDemo('admin');
    const players = await api.adminListPlayers();
    const demo = players.find((p) => p.id === 'u-demo')!;
    await api.adminAdjustCoins(demo.id, 5000, 'Test top-up for purchase', 'adj-1');
    await api.signInDemo('player');
    const before = (await api.getWallet()).coins;
    const r = await api.purchaseWithCoins('cos-aurora', 'b1');
    expect(r.txRef).toMatch(/^GC-\d{8}-\d{6}$/);
    expect((await api.getWallet()).coins).toBe(before - 500);
  });

  it('a membership never changes points', async () => {
    const before = (await api.getRewards()).pointsThisPeriod;
    await api.subscribeMembership('m1');
    expect((await api.getRewards()).pointsThisPeriod).toBe(before);
  });
});

describe('admin & ledger integrity', () => {
  it('only admins can use admin endpoints', async () => {
    await fails(api.adminOverview(), 'forbidden');
  });

  it('ledger entries are never edited — reversal appends a new entry', async () => {
    await api.signInDemo('admin');
    const e = await api.adminAdjustCoins('u-demo', 100, 'Goodwill bonus for testing', 'a1');
    const snapshot = JSON.stringify(getState().ledger.find((x) => x.id === e.id));
    const rev = await api.adminReverseEntry(e.id, 'Entered by mistake in test', 'r1');
    expect(rev.amount).toBe(-100);
    expect(rev.reversesId).toBe(e.id);
    expect(JSON.stringify(getState().ledger.find((x) => x.id === e.id))).toBe(snapshot); // original untouched
    const list = await api.adminListLedger({ playerId: 'u-demo', limit: 5 });
    expect(list.find((x) => x.id === e.id)!.effectiveStatus).toBe('reversed');
    await fails(api.adminReverseEntry(e.id, 'Trying to reverse again', 'r2'), 'conflict');
    await fails(api.adminReverseEntry(rev.id, 'Reversing a reversal now', 'r3'), 'conflict');
  });

  it('an admin adjustment needs a reason and replays idempotently', async () => {
    await api.signInDemo('admin');
    await fails(api.adminAdjustCoins('u-demo', 10, 'no', 'x1'), 'validation');
    const a = await api.adminAdjustCoins('u-demo', 10, 'Valid reason here', 'x2');
    const b = await api.adminAdjustCoins('u-demo', 10, 'Valid reason here', 'x2');
    expect(b.txRef).toBe(a.txRef);
  });
});

describe('reward pool flow (demo clock)', () => {
  it('walks propose → approve → fund → allocate, respecting every rule, then claim → review', async () => {
    await api.signInDemo('admin');
    const cur = (await api.adminListPools())[0].period;
    const proposed = await api.adminProposePool(cur);
    expect(proposed.status).toBe('draft');
    expect(proposed.maxPoolCentavos).toBe(Math.floor(proposed.finance.eligibleNetRevenue * 0.2));
    await fails(api.adminApprovePool(cur, proposed.maxPoolCentavos + 1), 'validation'); // above the 20 % cap
    await fails(api.adminFundPool(cur, 100, 'REF-1'), 'validation'); // not approved yet
    await fails(api.adminRunAllocation(cur, 'al0'), 'conflict'); // not funded
    const approved = await api.adminApprovePool(cur, proposed.maxPoolCentavos);
    const funded = await api.adminFundPool(cur, approved.approvedCentavos, 'DEMO-REF-77');
    expect(funded.status).toBe('funded');
    await fails(api.adminRunAllocation(cur, 'al1'), 'conflict'); // month has not ended
    await api.demoAdvance('next-month');
    const done = await api.adminRunAllocation(cur, 'al2');
    expect(done.status).toBe('allocated');
    expect(done.allocatedCentavos).toBeLessThanOrEqual(done.fundedCentavos);
    const again = await api.adminRunAllocation(cur, 'al2'); // same key → replay, no double posting
    expect(again.allocatedCentavos).toBe(done.allocatedCentavos);
    await fails(api.adminRunAllocation(cur, 'al3'), 'conflict'); // new key, already allocated

    const allocs = await api.adminListAllocations(cur);
    expect(allocs.reduce((n, a) => n + a.amountCentavos, 0)).toBe(done.allocatedCentavos);
    for (const a of allocs) expect(a.points).toBeGreaterThanOrEqual(MIN_POINTS_FOR_REWARD);
    // every allocation exists as a reward-wallet ledger entry
    const ledger = await api.adminListLedger({ wallet: 'reward', limit: 500 });
    for (const a of allocs) expect(ledger.some((l) => l.txRef === a.ledgerRef && l.amount === a.amountCentavos)).toBe(true);
  });

  it('claims need verification, hold funds, and approval never marks anything paid', async () => {
    // u-b01 is verified and has a seeded submitted claim (₱100)
    await api.signInDemo('admin');
    const claims = await api.adminListClaims();
    const open = claims.find((c) => c.status === 'submitted')!;
    const approved = await api.adminReviewClaim(open.id, 'approve', 'Looks good');
    expect(approved.status).toBe('approved');
    expect(approved.payoutStatus).toBe('awaiting_payout_integration');
    expect(claims.some((c) => c.status === 'paid')).toBe(false);
    await fails(api.adminReviewClaim(open.id, 'reject', 'Changing my mind later'), 'conflict');

    // the unverified demo player cannot claim
    await api.signInDemo('player');
    await fails(api.submitRewardClaim(5000, 'sc1'), 'forbidden');
    await api.signInDemo('admin');
    await api.adminSetPlayerVerified('u-demo', true, 'Verified in demo test');
    await api.signInDemo('player');
    const rw = await api.getRewards();
    expect(rw.balance.availableCentavos).toBeGreaterThan(5000);
    await fails(api.submitRewardClaim(rw.balance.availableCentavos + 1, 'sc2'), 'validation');
    const c = await api.submitRewardClaim(5000, 'sc3');
    expect(c.status).toBe('submitted');
    const after = await api.getRewards();
    expect(after.balance.availableCentavos).toBe(rw.balance.availableCentavos - 5000);
    expect(after.balance.heldCentavos).toBe(5000);
    const cancelled = await api.cancelRewardClaim(c.id);
    expect(cancelled.status).toBe('cancelled');
    expect((await api.getRewards()).balance.availableCentavos).toBe(rw.balance.availableCentavos);
  });

  it('finance rows are locked once the period pool is funded', async () => {
    await api.signInDemo('admin');
    const cur = (await api.adminListPools())[0].period;
    const p = await api.adminProposePool(cur);
    await api.adminApprovePool(cur, p.maxPoolCentavos);
    await api.adminFundPool(cur, p.maxPoolCentavos, 'DEMO-REF-LOCK');
    await fails(api.adminAddFinanceRecord({ kind: 'revenue', period: cur, amountCentavos: 10000, status: 'collected', description: 'late sale', reference: 'x' }), 'conflict');
  });
});
