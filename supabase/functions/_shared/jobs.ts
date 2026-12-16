// Pure helpers for the scheduled Edge Functions (no Deno / Supabase imports, so they are unit-tested in Node).

import { summarizeFinance, type FinanceRecordLike } from './rewards.ts';
import { addDays, dayKey, periodKey, prevPeriod } from './time.ts';

/** Days whose daily-quest picks the job makes sure exist: today and tomorrow (Asia/Manila). */
export function dailyQuestDays(nowMs: number): string[] {
  const today = dayKey(nowMs);
  return [today, addDays(today, 1)];
}

/** The monthly job drafts the pool for the month that has just finished. */
export function poolPeriodToDraft(nowMs: number): string {
  return prevPeriod(periodKey(nowMs));
}

export type CrossCheck = { ok: true } | { ok: false; reason: string };

/**
 * Defence in depth: the database computes the maximum pool; the job recomputes it with the shared TypeScript
 * maths from the raw finance records and flags any disagreement for a human to look at. (Approval always
 * recomputes in the database, so a mismatch can never let a pool exceed 20% — this just makes drift visible.)
 */
export function crossCheckMaxPool(records: readonly FinanceRecordLike[], period: string, maxPoolFromDatabase: number): CrossCheck {
  const ts = summarizeFinance(records, period, { includeDemo: false });
  if (ts.maxPool !== maxPoolFromDatabase) {
    return { ok: false, reason: `Database says ${maxPoolFromDatabase} centavos, TypeScript says ${ts.maxPool} for ${period}.` };
  }
  return { ok: true };
}

/** Compares two secrets without leaking where they first differ. Empty secrets never match (fail closed). */
export function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
