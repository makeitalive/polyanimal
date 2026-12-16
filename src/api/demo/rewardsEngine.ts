// Reward pool, claims, finance and admin helpers for the demo backend.
// The maths is imported from @shared/rewards (the exact module the Edge Functions use).

import {
  MAX_SHARE_BPS, MIN_CLAIM_CENTAVOS, MIN_POINTS_FOR_REWARD, REWARD_POOL_CAP_BPS, checkAllocate, checkApprove, checkFund,
  computeAllocations, displayedPoolCentavos, summarizeFinance, type FinanceSummary, type PoolLike,
} from '@shared/rewards.ts';
import { periodBounds, periodKey } from '@shared/time.ts';
import { ApiError } from '@/types';
import type {
  AdminOverview, AdminPool, FinanceKind, FinanceRecord, FinanceStatus, LeaderboardRow, MonthlyReport, PoolFormula, PublicPool,
  RewardClaim, RewardsOverview,
} from '@/types';
import { FEATURE_FLAGS } from '@/config/game';
import type { DemoState, PoolRow } from './state';
import {
  audit, balanceOf, getActivePlayer, getPlayer, nowIso, nowMs, ownedOf, pointsInPeriod, postLedger, membershipOf, periodBoundsIso, isPlus,
} from './engine';

export const FORMULA: PoolFormula = { capBps: REWARD_POOL_CAP_BPS, minPoints: MIN_POINTS_FOR_REWARD, maxShareBps: MAX_SHARE_BPS };
export const currentPeriod = (s: DemoState) => periodKey(nowMs(s));

// ═══════════════════════════════ finance ═══════════════════════════════
export function financeSummary(s: DemoState, period: string): FinanceSummary {
  // The demo backend only ever holds demo records, so they are counted here. A production backend
  // calls summarizeFinance with includeDemo:false.
  return summarizeFinance(s.finance, period, { includeDemo: true });
}

export function addFinance(
  s: DemoState, adminId: string,
  input: { kind: FinanceKind; period: string; amountCentavos: number; status: FinanceStatus; description: string; reference: string },
): FinanceRecord {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period)) throw new ApiError('validation', 'Period must look like 2026-12.');
  if (!Number.isSafeInteger(input.amountCentavos) || input.amountCentavos <= 0) throw new ApiError('validation', 'Amount must be a positive whole number of centavos.');
  if (!['revenue', 'refund', 'tax', 'processing_fee', 'direct_cost', 'operating_expense'].includes(input.kind)) throw new ApiError('validation', 'Unknown record type.');
  if (!['collected', 'pending'].includes(input.status)) throw new ApiError('validation', 'New records must be collected or pending.');
  if (!input.description.trim()) throw new ApiError('validation', 'Add a short description.');
  const pool = s.pools.find((p) => p.period === input.period);
  if (pool && ['funded', 'allocated', 'closed'].includes(pool.status)) {
    throw new ApiError('conflict', `The ${input.period} reward pool is already ${pool.status}; its financial records are locked.`);
  }
  s.counters.finance += 1;
  const rec: FinanceRecord = {
    id: `fin_${String(s.counters.finance).padStart(5, '0')}`, ...input, description: input.description.trim(), reference: input.reference.trim(),
    recordedBy: adminId, createdAt: nowIso(s), isDemo: true, voidedReason: null,
  };
  s.finance.push(rec);
  audit(s, adminId, 'finance.add', rec.id, `${rec.kind} ${rec.amountCentavos} centavos for ${rec.period} (${rec.status})`);
  return rec;
}

export function settleFinance(s: DemoState, adminId: string, id: string): FinanceRecord {
  const r = s.finance.find((x) => x.id === id);
  if (!r) throw new ApiError('not_found', 'Record not found.');
  if (r.status !== 'pending') throw new ApiError('validation', 'Only pending records can be marked collected.');
  const pool = s.pools.find((p) => p.period === r.period);
  if (pool && ['funded', 'allocated', 'closed'].includes(pool.status)) throw new ApiError('conflict', 'This period is locked.');
  r.status = 'collected';
  audit(s, adminId, 'finance.settle', id, 'Marked as collected');
  return r;
}

export function voidFinance(s: DemoState, adminId: string, id: string, reason: string): FinanceRecord {
  const r = s.finance.find((x) => x.id === id);
  if (!r) throw new ApiError('not_found', 'Record not found.');
  if (r.status === 'void') throw new ApiError('validation', 'Already void.');
  if (reason.trim().length < 5) throw new ApiError('validation', 'Please give a reason (5+ characters).');
  const pool = s.pools.find((p) => p.period === r.period);
  if (pool && ['funded', 'allocated', 'closed'].includes(pool.status)) throw new ApiError('conflict', 'This period is locked.');
  r.status = 'void';
  r.voidedReason = reason.trim();
  audit(s, adminId, 'finance.void', id, reason.trim());
  return r;
}

// ═══════════════════════════════ pools ═══════════════════════════════
const toLike = (r: PoolRow, allocated: number): PoolLike => ({
  period: r.period, status: r.status, maxPoolCentavos: r.maxPoolCentavos, approvedCentavos: r.approvedCentavos,
  fundedCentavos: r.fundedCentavos, allocatedCentavos: allocated,
});

export const poolRow = (s: DemoState, period: string) => s.pools.find((p) => p.period === period) ?? null;

/** Allocations whose ledger entry has not been reversed. */
export function allocatedTotal(s: DemoState, period: string): number {
  const reversed = new Set(s.ledger.filter((e) => e.reversesId).map((e) => e.reversesId));
  return s.allocations
    .filter((a) => a.period === period)
    .reduce((n, a) => {
      const entry = s.ledger.find((e) => e.txRef === a.ledgerRef);
      return n + (entry && !reversed.has(entry.id) ? a.amountCentavos : 0);
    }, 0);
}

export function adminPoolDto(s: DemoState, row: PoolRow): AdminPool {
  const allocated = allocatedTotal(s, row.period);
  const live = row.status === 'funded' || row.status === 'allocated' || row.status === 'closed';
  return {
    period: row.period, created: true, status: row.status, maxPoolCentavos: row.maxPoolCentavos, approvedCentavos: row.approvedCentavos,
    fundedCentavos: row.fundedCentavos, allocatedCentavos: allocated, unallocatedCentavos: live ? row.fundedCentavos - allocated : 0,
    approvedBy: row.approvedBy, approvedAt: row.approvedAt, fundedAt: row.fundedAt, fundingRef: row.fundingRef,
    allocatedAt: row.allocatedAt, eligiblePlayers: row.eligiblePlayers, totalPoints: row.totalPoints, formula: FORMULA, isDemo: true,
    finance: financeSummary(s, row.period),
  };
}

export function proposePool(s: DemoState, adminId: string, period: string): PoolRow {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new ApiError('validation', 'Period must look like 2026-12.');
  if (period > currentPeriod(s)) throw new ApiError('validation', 'You can’t create a pool for a future period.');
  const fin = financeSummary(s, period);
  let row = poolRow(s, period);
  if (row && row.status !== 'draft') throw new ApiError('conflict', `The ${period} pool is already ${row.status}.`);
  if (!row) {
    row = {
      period, status: 'draft', maxPoolCentavos: fin.maxPool, approvedCentavos: 0, fundedCentavos: 0, approvedBy: null, approvedAt: null,
      fundedAt: null, fundingRef: null, allocatedAt: null, eligiblePlayers: null, totalPoints: null,
    };
    s.pools.push(row);
  } else row.maxPoolCentavos = fin.maxPool;
  audit(s, adminId, 'pool.propose', period, `Eligible net revenue ${fin.eligibleNetRevenue} → maximum pool ${fin.maxPool} centavos (20% cap)`);
  return row;
}

export function approvePool(s: DemoState, adminId: string, period: string, amount: number): PoolRow {
  const row = poolRow(s, period);
  if (!row) throw new ApiError('not_found', 'Create the pool first.');
  const fin = financeSummary(s, period); // recompute: revenue records may have changed since the draft
  const chk = checkApprove(toLike(row, 0), amount, fin.maxPool);
  if (!chk.ok) throw new ApiError('validation', chk.reason);
  row.maxPoolCentavos = fin.maxPool;
  row.approvedCentavos = amount;
  row.status = 'approved';
  row.approvedBy = adminId;
  row.approvedAt = nowIso(s);
  audit(s, adminId, 'pool.approve', period, `Approved ${amount} centavos (max ${fin.maxPool})`);
  return row;
}

export function fundPool(s: DemoState, adminId: string, period: string, amount: number, ref: string): PoolRow {
  const row = poolRow(s, period);
  if (!row) throw new ApiError('not_found', 'Pool not found.');
  if (ref.trim().length < 3) throw new ApiError('validation', 'Enter the funding reference (e.g. transfer or ledger reference).');
  const chk = checkFund(toLike(row, 0), amount);
  if (!chk.ok) throw new ApiError('validation', chk.reason);
  row.fundedCentavos = amount;
  row.status = 'funded';
  row.fundedAt = nowIso(s);
  row.fundingRef = ref.trim();
  audit(s, adminId, 'pool.fund', period, `Funded ${amount} centavos, ref ${ref.trim()}`);
  return row;
}

export function runAllocation(s: DemoState, adminId: string, period: string): PoolRow {
  const row = poolRow(s, period);
  if (!row) throw new ApiError('not_found', 'Pool not found.');
  const chk = checkAllocate(toLike(row, 0), nowMs(s));
  if (!chk.ok) throw new ApiError('conflict', chk.reason);
  const rows = s.players
    .filter((p) => p.role === 'player')
    .map((p) => ({ playerId: p.id, points: pointsInPeriod(s, p.id, period), inGoodStanding: p.status === 'active' }));
  const result = computeAllocations(row.fundedCentavos, rows);
  if (result.allocatedCentavos > row.fundedCentavos) throw new ApiError('conflict', 'Allocation would exceed the funded amount.');
  for (const line of result.lines) {
    const entry = postLedger(s, {
      playerId: line.playerId, wallet: 'reward', amount: line.amountCentavos, kind: 'reward_allocation',
      reason: `Monthly reward pool ${period} — ${line.points} verified activity points`, createdBy: `admin:${adminId}`,
      idemKey: `alloc:${period}`,
    });
    s.counters.alloc += 1;
    s.allocations.push({
      id: `alc_${String(s.counters.alloc).padStart(5, '0')}`, period, playerId: line.playerId, points: line.points, shareBps: line.shareBps,
      amountCentavos: line.amountCentavos, capped: line.capped, ledgerRef: entry.txRef, createdAt: nowIso(s),
    });
  }
  row.status = 'allocated';
  row.allocatedAt = nowIso(s);
  row.eligiblePlayers = result.eligiblePlayers;
  row.totalPoints = result.totalEligiblePoints;
  audit(s, adminId, 'pool.allocate', period, `Allocated ${result.allocatedCentavos} of ${row.fundedCentavos} centavos to ${result.lines.length} players (unallocated ${result.unallocatedCentavos})`);
  return row;
}

export function closePool(s: DemoState, adminId: string, period: string): PoolRow {
  const row = poolRow(s, period);
  if (!row || row.status !== 'allocated') throw new ApiError('conflict', 'Only an allocated pool can be closed.');
  row.status = 'closed';
  audit(s, adminId, 'pool.close', period, 'Pool closed');
  return row;
}

export function cancelPool(s: DemoState, adminId: string, period: string, reason: string): PoolRow {
  const row = poolRow(s, period);
  if (!row || (row.status !== 'draft' && row.status !== 'approved')) throw new ApiError('conflict', 'Only a draft or approved (unfunded) pool can be cancelled.');
  if (reason.trim().length < 5) throw new ApiError('validation', 'Please give a reason.');
  row.status = 'cancelled';
  audit(s, adminId, 'pool.cancel', period, reason.trim());
  return row;
}

// ═══════════════════════════════ player views ═══════════════════════════════
export function publicPool(s: DemoState, period: string): PublicPool {
  const row = poolRow(s, period);
  const b = periodBoundsIso(period);
  const released = !!row && (row.status === 'allocated' || row.status === 'closed');
  return {
    period,
    status: row ? row.status : 'none',
    fundedCentavos: displayedPoolCentavos(row),
    allocatedCentavos: released ? allocatedTotal(s, period) : 0,
    eligiblePlayers: released ? row!.eligiblePlayers : null,
    periodStart: b.start,
    periodEnd: b.end,
    formula: FORMULA,
    isDemo: true,
  };
}

export function heldRewardCentavos(s: DemoState, playerId: string): number {
  return s.claims.filter((c) => c.playerId === playerId && (c.status === 'submitted' || c.status === 'approved')).reduce((n, c) => n + c.amountCentavos, 0);
}

export function rewardBalance(s: DemoState, playerId: string) {
  const lifetime = s.ledger.filter((e) => e.playerId === playerId && e.kind === 'reward_allocation').reduce((n, e) => n + e.amount, 0);
  return { availableCentavos: balanceOf(s, playerId, 'reward'), heldCentavos: heldRewardCentavos(s, playerId), lifetimeAllocatedCentavos: lifetime };
}

export function rewardsOverview(s: DemoState, playerId: string): RewardsOverview {
  const period = currentPeriod(s);
  const player = getPlayer(s, playerId);
  const points = pointsInPeriod(s, playerId, period);
  const pastPools = s.pools
    .filter((p) => p.period < period && (p.status === 'allocated' || p.status === 'closed'))
    .sort((a, b) => (a.period < b.period ? 1 : -1))
    .map((p) => publicPool(s, p.period));
  const names = new Map(s.players.map((p) => [p.id, p.displayName]));
  return {
    currentPeriod: period,
    currentPool: publicPool(s, period),
    pastPools,
    pointsThisPeriod: points,
    minPoints: FORMULA.minPoints,
    meetsMinPoints: points >= FORMULA.minPoints,
    balance: rewardBalance(s, playerId),
    allocations: s.allocations.filter((a) => a.playerId === playerId).sort((a, b) => (a.period < b.period ? 1 : -1)),
    claims: s.claims.filter((c) => c.playerId === playerId).sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).map((c) => ({ ...c, playerName: names.get(c.playerId) })),
    claimRules: { minClaimCentavos: MIN_CLAIM_CENTAVOS, verified: player.verified, payoutsEnabled: FEATURE_FLAGS.payoutsEnabled },
    peers: peerTotals(s, playerId, period),
  };
}

/** Totals for everyone else who meets the participation minimum — aggregate only, no names. */
export function peerTotals(s: DemoState, playerId: string, period: string): { eligiblePlayers: number; eligiblePoints: number } {
  let eligiblePlayers = 0;
  let eligiblePoints = 0;
  for (const p of s.players) {
    if (p.id === playerId || p.role !== 'player' || p.status !== 'active') continue;
    const pts = pointsInPeriod(s, p.id, period);
    if (pts >= FORMULA.minPoints && pts > 0) { eligiblePlayers += 1; eligiblePoints += pts; }
  }
  return { eligiblePlayers, eligiblePoints };
}

// ═══════════════════════════════ claims ═══════════════════════════════
export function submitClaim(s: DemoState, playerId: string, amount: number): RewardClaim {
  const player = getActivePlayer(s, playerId);
  if (!player.verified) throw new ApiError('forbidden', 'Account verification is required before a reward can be claimed.');
  if (!Number.isSafeInteger(amount) || amount < MIN_CLAIM_CENTAVOS) throw new ApiError('validation', 'The minimum claim is ₱50.00.');
  const available = balanceOf(s, playerId, 'reward');
  if (amount > available) throw new ApiError('validation', 'That is more than your available Reward Balance.');
  s.counters.claim += 1;
  const id = `clm_${String(s.counters.claim).padStart(5, '0')}`;
  const hold = postLedger(s, { playerId, wallet: 'reward', amount: -amount, kind: 'claim_hold', reason: `Held for reward claim ${id}`, createdBy: 'player' });
  const claim: RewardClaim = {
    id, playerId, amountCentavos: amount, status: 'submitted', payoutStatus: 'not_started', submittedAt: nowIso(s), reviewedAt: null,
    reviewNote: null, holdRef: hold.txRef, releaseRef: null, isDemo: true,
  };
  s.claims.push(claim);
  return claim;
}

function releaseHold(s: DemoState, claim: RewardClaim, who: string, why: string) {
  const hold = s.ledger.find((e) => e.txRef === claim.holdRef)!;
  const rel = postLedger(s, {
    playerId: claim.playerId, wallet: 'reward', amount: claim.amountCentavos, kind: 'claim_release', reason: `${why} (claim ${claim.id})`,
    createdBy: who, reversesId: hold.id, idemKey: `release:${claim.id}`,
  });
  claim.releaseRef = rel.txRef;
}

export function cancelClaim(s: DemoState, playerId: string, claimId: string): RewardClaim {
  const c = s.claims.find((x) => x.id === claimId && x.playerId === playerId);
  if (!c) throw new ApiError('not_found', 'Claim not found.');
  if (c.status !== 'submitted') throw new ApiError('conflict', 'Only a claim that is still awaiting review can be cancelled.');
  releaseHold(s, c, 'player', 'Claim cancelled by player');
  c.status = 'cancelled';
  c.reviewedAt = nowIso(s);
  return c;
}

export function reviewClaim(s: DemoState, adminId: string, claimId: string, decision: 'approve' | 'reject', note: string): RewardClaim {
  const c = s.claims.find((x) => x.id === claimId);
  if (!c) throw new ApiError('not_found', 'Claim not found.');
  if (c.status !== 'submitted') throw new ApiError('conflict', `This claim is already ${c.status}.`);
  const player = getPlayer(s, c.playerId);
  if (decision === 'approve') {
    if (!player.verified) throw new ApiError('validation', 'The player is not verified. Verify them first.');
    c.status = 'approved';
    // Payouts are NOT integrated. Approval records the decision only — no money moves, and the
    // claim is never shown as paid.
    c.payoutStatus = FEATURE_FLAGS.payoutsEnabled ? 'not_started' : 'awaiting_payout_integration';
  } else {
    if (note.trim().length < 5) throw new ApiError('validation', 'Please explain the rejection (5+ characters).');
    releaseHold(s, c, `admin:${adminId}`, 'Claim rejected');
    c.status = 'rejected';
  }
  c.reviewedAt = nowIso(s);
  c.reviewNote = note.trim() || null;
  audit(s, adminId, `claim.${decision}`, claimId, note.trim() || '—');
  return c;
}

// ═══════════════════════════════ leaderboard & reports ═══════════════════════════════
export function leaderboard(s: DemoState, viewerId: string, period = currentPeriod(s)): LeaderboardRow[] {
  const rows = s.players
    .filter((p) => p.role === 'player' && p.status === 'active')
    .map((p) => ({ p, points: pointsInPeriod(s, p.id, period) }))
    .filter((r) => r.points > 0 || r.p.id === viewerId)
    .sort((a, b) => b.points - a.points || (a.p.id < b.p.id ? -1 : 1));
  return rows.map((r, i) => ({
    rank: i + 1, playerId: r.p.id, displayName: r.p.displayName, avatarAnimalId: r.p.avatarAnimalId, title: r.p.title,
    level: r.p.level, points: r.points, isMe: r.p.id === viewerId, plus: isPlus(s, r.p.id),
  }));
}

export function adminOverview(s: DemoState): AdminOverview {
  const period = currentPeriod(s);
  const players = s.players.filter((p) => p.role === 'player');
  const weekAgo = nowMs(s) - 7 * 86_400_000;
  const coins = players.reduce((n, p) => n + balanceOf(s, p.id, 'coins'), 0);
  return {
    players: players.length,
    activePlayers7d: players.filter((p) => p.lastActiveAt && new Date(p.lastActiveAt).getTime() >= weekAgo).length,
    coinsInCirculation: coins,
    coinTransactions: s.ledger.filter((e) => e.wallet === 'coins').length,
    rewardPoolOpen: s.pools.filter((p) => p.status === 'draft' || p.status === 'approved' || p.status === 'funded').length,
    claimsAwaitingReview: s.claims.filter((c) => c.status === 'submitted').length,
    plusMembers: players.filter((p) => membershipOf(s, p.id).active).length,
    currentPeriod: period,
    currentFinance: financeSummary(s, period),
    isDemo: true,
  };
}

export function monthlyReport(s: DemoState, period: string): MonthlyReport {
  const b = periodBounds(period);
  const inPeriod = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= b.startMs && t < b.endMs;
  };
  const orders = s.orders.filter((o) => inPeriod(o.at));
  const byType = new Map<string, number>();
  for (const o of orders) {
    const type = o.productId.startsWith('animal:') ? 'animal (coins)' : o.productId.startsWith('membership:') ? 'membership' : (s.products.find((p) => p.id === o.productId)?.type ?? 'other');
    byType.set(type, (byType.get(type) ?? 0) + 1);
  }
  const coinEntries = s.ledger.filter((e) => e.wallet === 'coins' && inPeriod(e.createdAt));
  const row = poolRow(s, period);
  const activeIds = new Set(s.events.filter((e) => e.period === period && e.points > 0).map((e) => e.playerId));
  return {
    period,
    finance: financeSummary(s, period),
    pool: row ? adminPoolDto(s, row) : null,
    purchases: { count: orders.length, byType: [...byType].map(([type, count]) => ({ type, count })) },
    coinsIssued: coinEntries.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0),
    coinsSpent: -coinEntries.filter((e) => e.amount < 0).reduce((n, e) => n + e.amount, 0),
    newPlayers: s.players.filter((p) => p.role === 'player' && inPeriod(p.createdAt)).length,
    activePlayers: activeIds.size,
    plusMembers: s.players.filter((p) => p.role === 'player' && membershipOf(s, p.id).active).length,
    isDemo: true,
  };
}

export function ownedCount(s: DemoState, playerId: string) {
  return ownedOf(s, playerId).length;
}

