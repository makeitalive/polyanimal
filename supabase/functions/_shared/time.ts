// Game-day and reward-period helpers.
//
// Everything that is "per day", "per week" or "per month" in Poly Animal World is measured in
// Philippine Standard Time (UTC+8, no daylight saving) so a day rolls over at local midnight for
// the launch market. Pure functions only — no DOM or Deno APIs — so the browser demo and the
// Edge Functions share them.

export const GAME_TZ_OFFSET_MIN = 8 * 60;
const MIN = 60_000;
const DAY = 86_400_000;

/** Shift a UTC timestamp so that its UTC fields read as game-local time. */
function local(ms: number): Date {
  return new Date(ms + GAME_TZ_OFFSET_MIN * MIN);
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** 'YYYY-MM-DD' of the game-local calendar day containing `ms`. */
export function dayKey(ms: number): string {
  const d = local(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 'YYYY-MM' of the game-local month containing `ms` (the reward period). */
export function periodKey(ms: number): string {
  return dayKey(ms).slice(0, 7);
}

/** UTC timestamp of local midnight at the start of `day` ('YYYY-MM-DD'). */
export function dayStartMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - GAME_TZ_OFFSET_MIN * MIN;
}

export function addDays(day: string, n: number): string {
  return dayKey(dayStartMs(day) + n * DAY + 12 * 60 * MIN);
}

/** Monday ('YYYY-MM-DD') of the game-local ISO week containing `ms`. */
export function weekKey(ms: number): string {
  const day = dayKey(ms);
  const dow = local(ms).getUTCDay(); // 0 = Sunday
  const sinceMonday = (dow + 6) % 7;
  return addDays(day, -sinceMonday);
}

/** [start, end) of a 'YYYY-MM' period as UTC milliseconds. */
export function periodBounds(period: string): { startMs: number; endMs: number } {
  const [y, m] = period.split('-').map(Number);
  const startMs = Date.UTC(y, m - 1, 1) - GAME_TZ_OFFSET_MIN * MIN;
  const endMs = Date.UTC(y, m, 1) - GAME_TZ_OFFSET_MIN * MIN;
  return { startMs, endMs };
}

export function nextPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
}

export function prevPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
}

export function isPeriodKey(v: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

/** True once the whole period has ended (so its points are final). */
export function hasPeriodEnded(period: string, nowMs: number): boolean {
  return nowMs >= periodBounds(period).endMs;
}

/** Whole days between two day keys (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((dayStartMs(b) - dayStartMs(a)) / DAY);
}
