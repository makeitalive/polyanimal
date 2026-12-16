// Revenue-funded monthly reward pool — the single source of truth for the maths.
//
// Used by:
//   • the browser DEMO backend (src/api/demo)      — so the demo behaves exactly like production
//   • Supabase Edge Functions (monthly-pool, …)    — the trusted server-side calculation
//   • unit tests (tests/unit/rewards.test.ts)
//
// Rules this module enforces (see README → "Reward model"):
//   1. The pool is at most REWARD_POOL_CAP_BPS (20 %) of ELIGIBLE NET REVENUE.
//      Eligible net revenue = collected revenue − refunds − taxes − payment-processing fees
//      − directly attributable costs, for the period. Pending / void records never count.
//   2. A pool must be approved by an administrator, then FUNDED, before anything is allocated.
//   3. Allocations never exceed the funded amount (hard check + integer arithmetic, floor rounding).
//   4. The split is pro-rata to VERIFIED ACTIVITY POINTS. Spending money never changes points.
//   5. No funded pool ⇒ the displayed cash reward is exactly zero.
//
// All money is integer CENTAVOS (₱1.00 = 100). No floating point is used for money.

import { hasPeriodEnded, isPeriodKey } from './time.ts';

export const REWARD_POOL_CAP_BPS = 2000; // 20.00 % of eligible net revenue
export const MIN_POINTS_FOR_REWARD = 150; // verified activity points needed in the period
export const MAX_SHARE_BPS = 2000; // no single player may receive more than 20 % of a pool
export const MIN_CLAIM_CENTAVOS = 5000; // ₱50.00 minimum claim

export type FinanceKind =
  | 'revenue'
  | 'refund'
  | 'tax'
  | 'processing_fee'
  | 'direct_cost'
  | 'operating_expense';

export type FinanceStatus = 'collected' | 'pending' | 'void';

export interface FinanceRecordLike {
  kind: FinanceKind;
  amountCentavos: number; // always positive; the kind decides the sign
  period: string; // 'YYYY-MM'
  status: FinanceStatus;
  isDemo: boolean;
}

export interface FinanceSummary {
  period: string;
  grossRevenue: number;
  refunds: number;
  taxes: number;
  processingFees: number;
  directCosts: number;
  /** Tracked for the monthly report but NOT deducted from the pool base. */
  operatingExpenses: number;
  /** Revenue recorded but not yet collected — never counted. */
  pendingRevenue: number;
  eligibleNetRevenue: number;
  /** Largest pool the platform may approve for this period (≤ 20 % of eligible net revenue). */
  maxPool: number;
  recordsCounted: number;
}

export function assertCentavos(n: number, label = 'amount'): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${label} must be a non-negative integer number of centavos`);
}

export function summarizeFinance(
  records: readonly FinanceRecordLike[],
  period: string,
  opts: { includeDemo: boolean; capBps?: number } = { includeDemo: false },
): FinanceSummary {
  if (!isPeriodKey(period)) throw new Error(`Invalid period "${period}"`);
  const capBps = opts.capBps ?? REWARD_POOL_CAP_BPS;
  if (capBps < 0 || capBps > REWARD_POOL_CAP_BPS) throw new Error('Pool cap may not exceed 20 % of eligible net revenue');

  const s: FinanceSummary = {
    period,
    grossRevenue: 0,
    refunds: 0,
    taxes: 0,
    processingFees: 0,
    directCosts: 0,
    operatingExpenses: 0,
    pendingRevenue: 0,
    eligibleNetRevenue: 0,
    maxPool: 0,
    recordsCounted: 0,
  };

  for (const r of records) {
    if (r.period !== period) continue;
    if (r.isDemo && !opts.includeDemo) continue;
    if (r.status === 'void') continue;
    assertCentavos(r.amountCentavos, `${r.kind} record`);
    if (r.status === 'pending') {
      if (r.kind === 'revenue') s.pendingRevenue += r.amountCentavos;
      continue; // only COLLECTED (realised) records count
    }
    s.recordsCounted += 1;
    switch (r.kind) {
      case 'revenue': s.grossRevenue += r.amountCentavos; break;
      case 'refund': s.refunds += r.amountCentavos; break;
      case 'tax': s.taxes += r.amountCentavos; break;
      case 'processing_fee': s.processingFees += r.amountCentavos; break;
      case 'direct_cost': s.directCosts += r.amountCentavos; break;
      case 'operating_expense': s.operatingExpenses += r.amountCentavos; break;
    }
  }

  const net = s.grossRevenue - s.refunds - s.taxes - s.processingFees - s.directCosts;
  s.eligibleNetRevenue = Math.max(0, net);
  s.maxPool = Number((BigInt(s.eligibleNetRevenue) * BigInt(capBps)) / 10000n);
  return s;
}

// ---------------------------------------------------------------------------------------------
// Pool lifecycle
// ---------------------------------------------------------------------------------------------

export type PoolStatus = 'draft' | 'approved' | 'funded' | 'allocated' | 'closed' | 'cancelled';

export interface PoolLike {
  period: string;
  status: PoolStatus;
  maxPoolCentavos: number; // snapshot of the cap when last proposed
  approvedCentavos: number;
  fundedCentavos: number;
  allocatedCentavos: number;
}

export type PoolCheck = { ok: true } | { ok: false; reason: string };
const ok: PoolCheck = { ok: true };
const no = (reason: string): PoolCheck => ({ ok: false, reason });

export function checkApprove(pool: PoolLike, amount: number, currentMaxPool: number): PoolCheck {
  if (pool.status !== 'draft') return no(`Only a draft pool can be approved (this one is ${pool.status}).`);
  if (!Number.isSafeInteger(amount) || amount < 0) return no('Approved amount must be a non-negative whole number of centavos.');
  if (amount > currentMaxPool) return no('Approved amount cannot exceed 20 % of eligible net revenue for the period.');
  return ok;
}

export function checkFund(pool: PoolLike, amount: number): PoolCheck {
  if (pool.status !== 'approved') return no(`Only an approved pool can be funded (this one is ${pool.status}).`);
  if (!Number.isSafeInteger(amount) || amount <= 0) return no('Funded amount must be greater than zero.');
  if (amount > pool.approvedCentavos) return no('Funded amount cannot exceed the approved amount.');
  return ok;
}

export function checkAllocate(pool: PoolLike, nowMs: number): PoolCheck {
  if (pool.status !== 'funded') return no('Rewards can only be allocated from a pool that has been funded.');
  if (pool.fundedCentavos <= 0) return no('The funded amount is zero — nothing to allocate.');
  if (!hasPeriodEnded(pool.period, nowMs)) return no('The distribution period has not ended yet; points are not final.');
  return ok;
}

/** What players may be shown as "cash rewards pool": zero unless money is actually funded. */
export function displayedPoolCentavos(pool: Pick<PoolLike, 'status' | 'fundedCentavos'> | null | undefined): number {
  if (!pool) return 0;
  return pool.status === 'funded' || pool.status === 'allocated' || pool.status === 'closed' ? pool.fundedCentavos : 0;
}

// ---------------------------------------------------------------------------------------------
// Allocation
// ---------------------------------------------------------------------------------------------

export interface PointsRow {
  playerId: string;
  /** Verified activity points earned in the period (never influenced by purchases). */
  points: number;
  /** Account in good standing (not suspended / flagged). */
  inGoodStanding: boolean;
}

export interface AllocationLine {
  playerId: string;
  points: number;
  /** Share of total eligible points, in basis points (informational). */
  shareBps: number;
  amountCentavos: number;
  /** True when the per-player share cap reduced this line. */
  capped: boolean;
}

export interface AllocationResult {
  lines: AllocationLine[];
  fundedCentavos: number;
  allocatedCentavos: number;
  unallocatedCentavos: number;
  eligiblePlayers: number;
  totalEligiblePoints: number;
  minPoints: number;
  maxShareBps: number;
}

export function computeAllocations(
  fundedCentavos: number,
  rows: readonly PointsRow[],
  opts: { minPoints?: number; maxShareBps?: number } = {},
): AllocationResult {
  assertCentavos(fundedCentavos, 'funded amount');
  const minPoints = opts.minPoints ?? MIN_POINTS_FOR_REWARD;
  const maxShareBps = opts.maxShareBps ?? MAX_SHARE_BPS;

  const eligible = rows
    .filter((r) => r.inGoodStanding && r.points >= minPoints && r.points > 0)
    .slice()
    .sort((a, b) => (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));

  const totalPoints = eligible.reduce((n, r) => n + r.points, 0);
  const perPlayerCap = Number((BigInt(fundedCentavos) * BigInt(maxShareBps)) / 10000n);

  const lines: AllocationLine[] = [];
  let allocated = 0;
  if (totalPoints > 0 && fundedCentavos > 0) {
    for (const r of eligible) {
      const raw = Number((BigInt(fundedCentavos) * BigInt(r.points)) / BigInt(totalPoints)); // floor
      const amount = Math.min(raw, perPlayerCap);
      if (amount <= 0) continue;
      lines.push({
        playerId: r.playerId,
        points: r.points,
        shareBps: Number((BigInt(r.points) * 10000n) / BigInt(totalPoints)),
        amountCentavos: amount,
        capped: amount < raw,
      });
      allocated += amount;
    }
  }

  // Defence in depth: floor rounding makes this impossible, but the invariant is cheap to assert.
  if (allocated > fundedCentavos) throw new Error('Invariant violated: allocations exceed the funded amount');

  return {
    lines,
    fundedCentavos,
    allocatedCentavos: allocated,
    unallocatedCentavos: fundedCentavos - allocated,
    eligiblePlayers: eligible.length,
    totalEligiblePoints: totalPoints,
    minPoints,
    maxShareBps,
  };
}

// ---------------------------------------------------------------------------------------------
// Estimate (display only)
// ---------------------------------------------------------------------------------------------

export interface ShareEstimate {
  /** Funded pool the estimate is based on (0 when nothing is funded). */
  poolCentavos: number;
  myPoints: number;
  /** Reaches the participation minimum, so the points count at all. */
  eligible: boolean;
  /** Everyone's counted points, including these ones when eligible. */
  totalEligiblePoints: number;
  shareBps: number;
  /** What the same maths as computeAllocations() would pay if the period ended with these points. */
  estimatedCentavos: number;
  /** The per-player cap reduced the amount. */
  capped: boolean;
}

/**
 * "If the month ended now with these points, what would my share be?" — the very same rules as
 * computeAllocations() (floor rounding, minimum points, per-player cap), for ONE player against the
 * totals of everyone else. It is an estimate only: other players keep earning points, and the amount
 * actually credited is always calculated by the server when a funded pool is allocated.
 */
export function estimateShare(
  poolCentavos: number,
  myPoints: number,
  othersEligiblePoints: number,
  opts: { minPoints?: number; maxShareBps?: number } = {},
): ShareEstimate {
  assertCentavos(poolCentavos, 'pool amount');
  const minPoints = opts.minPoints ?? MIN_POINTS_FOR_REWARD;
  const maxShareBps = opts.maxShareBps ?? MAX_SHARE_BPS;
  const points = Math.max(0, Math.floor(myPoints));
  const others = Math.max(0, Math.floor(othersEligiblePoints));
  const eligible = points >= minPoints && points > 0;
  const total = others + (eligible ? points : 0);
  const base = { poolCentavos, myPoints: points, eligible, totalEligiblePoints: total };
  if (!eligible || total === 0) return { ...base, shareBps: 0, estimatedCentavos: 0, capped: false };
  const shareBps = Number((BigInt(points) * 10000n) / BigInt(total)); // a share of the points exists even while no pool is funded
  if (poolCentavos <= 0) return { ...base, shareBps, estimatedCentavos: 0, capped: false };
  const raw = Number((BigInt(poolCentavos) * BigInt(points)) / BigInt(total));
  const cap = Number((BigInt(poolCentavos) * BigInt(maxShareBps)) / 10000n);
  const amount = Math.min(raw, cap);
  return { ...base, shareBps, estimatedCentavos: amount, capped: amount < raw };
}
