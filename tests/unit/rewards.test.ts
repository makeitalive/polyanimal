import { describe, expect, it } from 'vitest';
import {
  checkAllocate, checkApprove, checkFund, computeAllocations, displayedPoolCentavos,
  summarizeFinance, MAX_SHARE_BPS, MIN_POINTS_FOR_REWARD, type FinanceRecordLike, type PoolLike,
} from '@shared/rewards.ts';

const rec = (kind: FinanceRecordLike['kind'], amount: number, extra: Partial<FinanceRecordLike> = {}): FinanceRecordLike => ({
  kind, amountCentavos: amount, period: '2026-11', status: 'collected', isDemo: false, ...extra,
});

describe('summarizeFinance', () => {
  it('uses collected revenue minus refunds, taxes, fees and direct costs, capped at 20 %', () => {
    const s = summarizeFinance([
      rec('revenue', 1_000_000), rec('refund', 50_000), rec('tax', 120_000),
      rec('processing_fee', 30_000), rec('direct_cost', 100_000), rec('operating_expense', 400_000),
    ], '2026-11');
    expect(s.eligibleNetRevenue).toBe(700_000); // operating expenses are reported, not deducted
    expect(s.maxPool).toBe(140_000); // 20 %
    expect(s.operatingExpenses).toBe(400_000);
  });

  it('ignores pending, void, other-period and (by default) demo records', () => {
    const s = summarizeFinance([
      rec('revenue', 500_000),
      rec('revenue', 900_000, { status: 'pending' }),
      rec('revenue', 900_000, { status: 'void' }),
      rec('revenue', 900_000, { period: '2026-10' }),
      rec('revenue', 900_000, { isDemo: true }),
    ], '2026-11');
    expect(s.grossRevenue).toBe(500_000);
    expect(s.pendingRevenue).toBe(900_000);
    expect(s.maxPool).toBe(100_000);
  });

  it('includes demo records only when explicitly asked (demo backend)', () => {
    const s = summarizeFinance([rec('revenue', 100_000, { isDemo: true })], '2026-11', { includeDemo: true });
    expect(s.grossRevenue).toBe(100_000);
  });

  it('never goes negative — deductions larger than revenue give a zero pool', () => {
    const s = summarizeFinance([rec('revenue', 100), rec('tax', 500)], '2026-11');
    expect(s.eligibleNetRevenue).toBe(0);
    expect(s.maxPool).toBe(0);
  });

  it('rejects a cap above 20 % and non-integer money', () => {
    expect(() => summarizeFinance([], '2026-11', { includeDemo: false, capBps: 2001 })).toThrow();
    expect(() => summarizeFinance([rec('revenue', 10.5)], '2026-11')).toThrow();
    expect(() => summarizeFinance([], '2026-13')).toThrow();
  });
});

describe('pool lifecycle', () => {
  const pool = (over: Partial<PoolLike> = {}): PoolLike => ({
    period: '2026-11', status: 'draft', maxPoolCentavos: 140_000, approvedCentavos: 0, fundedCentavos: 0, allocatedCentavos: 0, ...over,
  });
  const afterNov = Date.UTC(2026, 11, 2);

  it('cannot approve more than the 20 % cap', () => {
    expect(checkApprove(pool(), 140_001, 140_000).ok).toBe(false);
    expect(checkApprove(pool(), 140_000, 140_000).ok).toBe(true);
  });
  it('cannot fund before approval, or beyond the approved amount', () => {
    expect(checkFund(pool(), 1000).ok).toBe(false);
    expect(checkFund(pool({ status: 'approved', approvedCentavos: 100_000 }), 100_001).ok).toBe(false);
    expect(checkFund(pool({ status: 'approved', approvedCentavos: 100_000 }), 100_000).ok).toBe(true);
  });
  it('cannot allocate an unfunded pool or before the period ends', () => {
    expect(checkAllocate(pool({ status: 'approved', approvedCentavos: 1 }), afterNov).ok).toBe(false);
    expect(checkAllocate(pool({ status: 'funded', fundedCentavos: 100 }), Date.UTC(2026, 10, 20)).ok).toBe(false);
    expect(checkAllocate(pool({ status: 'funded', fundedCentavos: 100 }), afterNov).ok).toBe(true);
  });
  it('displays zero when nothing is funded', () => {
    expect(displayedPoolCentavos(null)).toBe(0);
    expect(displayedPoolCentavos(pool({ status: 'approved', approvedCentavos: 99_999 }))).toBe(0);
    expect(displayedPoolCentavos(pool({ status: 'draft' }))).toBe(0);
    expect(displayedPoolCentavos(pool({ status: 'funded', fundedCentavos: 5000 }))).toBe(5000);
  });
});

describe('computeAllocations', () => {
  const players = (pts: number[], good = true) => pts.map((points, i) => ({ playerId: `p${i + 1}`, points, inGoodStanding: good }));

  it('splits pro-rata to verified points and never exceeds the funded amount', () => {
    const r = computeAllocations(1_000_001, players([200, 300, 500]), { maxShareBps: 10000 });
    // 1,000,001 × 200/1000 = 200,000.2 → floor; the stray centavo stays unallocated, never over-paid.
    expect(r.lines.map((l) => l.amountCentavos)).toEqual([200_000, 300_000, 500_000]);
    expect(r.allocatedCentavos).toBe(1_000_000);
    expect(r.unallocatedCentavos).toBe(1);
  });

  it('excludes players below the minimum, suspended players, and zero-point players', () => {
    const r = computeAllocations(100_000, [
      { playerId: 'a', points: MIN_POINTS_FOR_REWARD - 1, inGoodStanding: true },
      { playerId: 'b', points: 1000, inGoodStanding: false },
      { playerId: 'c', points: 0, inGoodStanding: true },
      { playerId: 'd', points: MIN_POINTS_FOR_REWARD, inGoodStanding: true },
    ], { maxShareBps: 10000 });
    expect(r.lines.map((l) => l.playerId)).toEqual(['d']);
    expect(r.eligiblePlayers).toBe(1);
  });

  it('caps one player at the maximum share and leaves the rest unallocated (not redistributed)', () => {
    const r = computeAllocations(100_000, players([1000, 200, 200, 200, 200]));
    const top = r.lines.find((l) => l.playerId === 'p1')!;
    expect(top.amountCentavos).toBe(100_000 * MAX_SHARE_BPS / 10000);
    expect(top.capped).toBe(true);
    expect(r.allocatedCentavos).toBeLessThanOrEqual(100_000);
    expect(r.unallocatedCentavos).toBe(100_000 - r.allocatedCentavos);
  });

  it('returns nothing for a zero pool or nobody eligible', () => {
    expect(computeAllocations(0, players([500, 500])).lines).toEqual([]);
    expect(computeAllocations(10_000, players([10, 20])).lines).toEqual([]);
    expect(computeAllocations(10_000, players([10, 20])).unallocatedCentavos).toBe(10_000);
  });

  it('is deterministic regardless of input order', () => {
    const a = computeAllocations(777_777, players([150, 410, 260, 999]), { maxShareBps: 10000 });
    const b = computeAllocations(777_777, players([150, 410, 260, 999]).reverse(), { maxShareBps: 10000 });
    expect(a.lines).toEqual(b.lines);
  });

  it('property: for many random pools the total never exceeds funding', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let i = 0; i < 300; i++) {
      const n = 1 + Math.floor(rnd() * 40);
      const pts = Array.from({ length: n }, () => Math.floor(rnd() * 2000));
      const funded = Math.floor(rnd() * 50_000_000);
      const r = computeAllocations(funded, players(pts), { maxShareBps: rnd() > 0.5 ? 10000 : 2000 });
      expect(r.allocatedCentavos).toBeLessThanOrEqual(funded);
      expect(r.lines.every((l) => Number.isInteger(l.amountCentavos) && l.amountCentavos > 0)).toBe(true);
    }
  });
});
