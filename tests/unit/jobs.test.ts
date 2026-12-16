import { describe, expect, test } from 'vitest';
import { constantTimeEqual, crossCheckMaxPool, dailyQuestDays, poolPeriodToDraft } from '@shared/jobs.ts';
import type { FinanceRecordLike } from '@shared/rewards.ts';

describe('scheduled job helpers', () => {
  test('daily quests are prepared for today and tomorrow in Manila time', () => {
    // 2026-12-31 17:00 UTC is already 2027-01-01 01:00 in Manila
    expect(dailyQuestDays(Date.parse('2026-12-31T17:00:00Z'))).toEqual(['2027-01-01', '2027-01-02']);
    expect(dailyQuestDays(Date.parse('2026-12-31T15:00:00Z'))).toEqual(['2026-12-31', '2027-01-01']);
  });

  test('the monthly job drafts the month that just ended, across a year boundary too', () => {
    expect(poolPeriodToDraft(Date.parse('2026-12-01T00:00:00+08:00'))).toBe('2026-11');
    expect(poolPeriodToDraft(Date.parse('2027-01-01T00:00:00+08:00'))).toBe('2026-12');
    expect(poolPeriodToDraft(Date.parse('2026-11-30T23:59:00+08:00'))).toBe('2026-10');
  });

  test('the cap cross-check agrees with the shared maths and flags a mismatch', () => {
    const recs: FinanceRecordLike[] = [
      { kind: 'revenue', period: '2026-11', amountCentavos: 1_000_000, status: 'collected', isDemo: false },
      { kind: 'refund', period: '2026-11', amountCentavos: 100_000, status: 'collected', isDemo: false },
      { kind: 'revenue', period: '2026-11', amountCentavos: 9_000_000, status: 'pending', isDemo: false },
      { kind: 'revenue', period: '2026-11', amountCentavos: 9_000_000, status: 'collected', isDemo: true },
    ];
    expect(crossCheckMaxPool(recs, '2026-11', 180_000)).toEqual({ ok: true });
    const bad = crossCheckMaxPool(recs, '2026-11', 999_999);
    expect(bad.ok).toBe(false);
  });

  test('the shared-secret check fails closed', () => {
    expect(constantTimeEqual('s3cret-value', 's3cret-value')).toBe(true);
    expect(constantTimeEqual('s3cret-value', 's3cret-valuf')).toBe(false);
    expect(constantTimeEqual('s3cret', 's3cret-longer')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(false); // an unset secret never matches an empty header
    expect(constantTimeEqual('anything', '')).toBe(false);
  });
});
