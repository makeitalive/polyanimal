/** ₱ amounts are stored as integer centavos. */
export function formatPeso(centavos: number, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const sign = centavos < 0 ? '-' : opts.sign && centavos > 0 ? '+' : '';
  const abs = Math.abs(centavos);
  const pesos = abs / 100;
  const whole = Number.isInteger(pesos) && opts.compact;
  const text = pesos.toLocaleString('en-PH', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${sign}₱${text}`;
}

export function formatCoins(n: number, opts: { sign?: boolean } = {}): string {
  const sign = n < 0 ? '-' : opts.sign && n > 0 ? '+' : '';
  return `${sign}${Math.abs(n).toLocaleString('en-PH')}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-PH');
}

const GAME_TZ = 'Asia/Manila';

export function formatDate(iso: string | number | Date, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  return new Date(iso).toLocaleDateString('en-PH', { timeZone: GAME_TZ, ...opts });
}

export function formatDateTime(iso: string | number | Date): string {
  return new Date(iso).toLocaleString('en-PH', { timeZone: GAME_TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function timeUntil(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
}

export function titleCase(s: string): string {
  return s.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
