// The "estimated reward" shown to players must be the very same maths the server uses to share out a funded pool.
import { describe, expect, it } from 'vitest';
import { MAX_SHARE_BPS, MIN_POINTS_FOR_REWARD, computeAllocations, estimateShare } from '@shared/rewards.ts';
import { MAX_EXAMPLE_POOL_CENTAVOS, estimateTable, pesosToCentavos } from '@/lib/earnings';
import { mulberry32 } from '@/lib/rng';

describe('estimateShare ⇄ computeAllocations', () => {
  it('gives exactly the amount the real allocation would give, across many random months', () => {
    const rnd = mulberry32(2026);
    for (let round = 0; round < 400; round++) {
      const pool = Math.floor(rnd() * 5_000_000);
      const others = Array.from({ length: Math.floor(rnd() * 25) }, (_, i) => ({ playerId: `p${String(i).padStart(3, '0')}`, points: Math.floor(rnd() * 1500), inGoodStanding: true }));
      const mine = Math.floor(rnd() * 1500);
      const real = computeAllocations(pool, [...others, { playerId: 'zz-me', points: mine, inGoodStanding: true }]);
      const line = real.lines.find((l) => l.playerId === 'zz-me');
      const peers = others.filter((o) => o.points >= MIN_POINTS_FOR_REWARD && o.points > 0).reduce((n, o) => n + o.points, 0);
      const est = estimateShare(pool, mine, peers);
      expect(est.estimatedCentavos, `round ${round}`).toBe(line?.amountCentavos ?? 0);
      expect(est.capped, `round ${round}`).toBe(line?.capped ?? false);
      if (line) expect(est.shareBps).toBe(line.shareBps);
      expect(est.totalEligiblePoints).toBe(real.totalEligiblePoints);
    }
  });

  it('is zero without a funded pool, but still reports the share of points', () => {
    const e = estimateShare(0, 600, 4000);
    expect(e).toMatchObject({ estimatedCentavos: 0, eligible: true, totalEligiblePoints: 4600, shareBps: 1304, capped: false });
  });

  it('is zero below the participation minimum, and those points do not count toward the total', () => {
    const e = estimateShare(100_000, MIN_POINTS_FOR_REWARD - 1, 3000);
    expect(e).toMatchObject({ estimatedCentavos: 0, eligible: false, totalEligiblePoints: 3000, shareBps: 0 });
    expect(estimateShare(100_000, MIN_POINTS_FOR_REWARD, 3000).eligible).toBe(true);
  });

  it('caps one player at 20% of the pool — even when they are the only one taking part', () => {
    const e = estimateShare(1_000_000, 500, 0);
    expect(e.shareBps).toBe(10_000);
    expect(e.estimatedCentavos).toBe(Math.floor((1_000_000 * MAX_SHARE_BPS) / 10_000));
    expect(e.capped).toBe(true);
  });

  it('rounds down to the centavo and never exceeds the pool', () => {
    const e = estimateShare(1001, 150, 150 * 6); // 1001 × 150/1050 = 143 (floor)
    expect(e.estimatedCentavos).toBe(143);
    expect(estimateShare(777, 400, 400).estimatedCentavos).toBeLessThanOrEqual(777);
  });

  it('copes with nonsense input instead of producing NaN', () => {
    expect(estimateShare(10_000, -5, -9).estimatedCentavos).toBe(0);
    expect(estimateShare(10_000, 200.9, 0.4).myPoints).toBe(200);
    expect(() => estimateShare(10.5, 200, 0)).toThrow(); // money is whole centavos
  });

  it('a bigger total of points never lowers the pay for more points (same pool, same field)', () => {
    const table = estimateTable(2_000_000, 8000, [150, 300, 450, 600, 900, 1200]);
    for (let i = 1; i < table.length; i++) expect(table[i].estimate.estimatedCentavos).toBeGreaterThanOrEqual(table[i - 1].estimate.estimatedCentavos);
  });
});

describe('pesosToCentavos (the "try it" box)', () => {
  it.each([
    ['5000', 500_000], ['1,250.50', 125_050], ['₱99', 9_900], ['.5', 50], ['0', 0], ['12.3', 1_230], [' 7 ', 700],
  ])('%s → %d', (text, centavos) => expect(pesosToCentavos(text)).toBe(centavos));

  it.each([[''], ['.'], ['abc'], ['1.234'], ['-5'], ['1e3'], ['5 000.0.0']])('rejects %j', (text) => expect(pesosToCentavos(text)).toBeNull());

  it('clamps huge amounts so typing can never overflow', () => {
    expect(pesosToCentavos('99999999999')).toBe(MAX_EXAMPLE_POOL_CENTAVOS);
  });
});
