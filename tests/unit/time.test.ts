import { describe, expect, it } from 'vitest';
import { addDays, dayKey, dayStartMs, hasPeriodEnded, nextPeriod, periodBounds, periodKey, prevPeriod, weekKey } from '@shared/time.ts';

describe('game time (Asia/Manila, UTC+8)', () => {
  it('rolls the day over at 16:00 UTC', () => {
    expect(dayKey(Date.UTC(2026, 11, 15, 15, 59))).toBe('2026-12-15');
    expect(dayKey(Date.UTC(2026, 11, 15, 16, 0))).toBe('2026-12-16');
  });
  it('period key follows local month', () => {
    expect(periodKey(Date.UTC(2026, 10, 30, 16, 0))).toBe('2026-12');
    expect(periodKey(Date.UTC(2026, 10, 30, 15, 59))).toBe('2026-11');
  });
  it('week starts on Monday', () => {
    // 2026-12-15 is a Tuesday → Monday is 2026-12-14
    expect(weekKey(dayStartMs('2026-12-15') + 1000)).toBe('2026-12-14');
    expect(weekKey(dayStartMs('2026-12-20') + 1000)).toBe('2026-12-14'); // Sunday
    expect(weekKey(dayStartMs('2026-12-21') + 1000)).toBe('2026-12-21');
  });
  it('addDays crosses month and year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('period helpers', () => {
    expect(nextPeriod('2026-12')).toBe('2027-01');
    expect(prevPeriod('2027-01')).toBe('2026-12');
    const { startMs, endMs } = periodBounds('2026-11');
    expect(dayKey(startMs)).toBe('2026-11-01');
    expect(dayKey(endMs)).toBe('2026-12-01');
    expect(hasPeriodEnded('2026-11', endMs - 1)).toBe(false);
    expect(hasPeriodEnded('2026-11', endMs)).toBe(true);
  });
});
