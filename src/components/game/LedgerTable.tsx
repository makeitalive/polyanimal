import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { formatCoins, formatDateTime, formatPeso, titleCase } from '@/lib/format';
import { Badge, DemoTag, type Tone } from '@/components/ui/Badge';
import type { LedgerEntry } from '@/types';

const STATUS: Record<LedgerEntry['effectiveStatus'], { tone: Tone; label: string }> = {
  posted: { tone: 'leaf', label: 'Posted' },
  pending: { tone: 'sun', label: 'Pending' },
  failed: { tone: 'red', label: 'Failed' },
  reversed: { tone: 'gray', label: 'Reversed' },
};

export const formatLedgerAmount = (e: Pick<LedgerEntry, 'wallet' | 'amount'>) =>
  e.wallet === 'coins' ? formatCoins(e.amount, { sign: true }) : formatPeso(e.amount, { sign: true });
const formatBalance = (e: Pick<LedgerEntry, 'wallet' | 'balanceAfter'>) => (e.wallet === 'coins' ? formatCoins(e.balanceAfter) : formatPeso(e.balanceAfter));

/**
 * Read-only view of ledger entries. Every row shows its transaction reference, time, reason and
 * status. Rows are never edited — a correction is a new, linked "reversal" row.
 */
export function LedgerTable({ entries, showPlayer, action, className }: { entries: LedgerEntry[]; showPlayer?: (e: LedgerEntry) => ReactNode; action?: (e: LedgerEntry) => ReactNode; className?: string }) {
  const amountCls = (e: LedgerEntry) => cn('font-display font-bold tabular-nums', e.effectiveStatus === 'reversed' && 'text-ink-mute line-through', e.amount < 0 && e.effectiveStatus !== 'reversed' && 'text-coral-600');
  return (
    <div className={className}>
      {/* phones: stacked rows */}
      <ul className="divide-y divide-ink/8 md:hidden">
        {entries.map((e) => (
          <li key={e.id} className="space-y-1 py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-bold leading-snug">{e.reason}</p>
              <span className={cn(amountCls(e), 'shrink-0')}>{formatLedgerAmount(e)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-mute">
              <span className="font-mono">{e.txRef}</span><span>·</span><span>{formatDateTime(e.createdAt)}</span>
              <Badge tone={STATUS[e.effectiveStatus].tone}>{STATUS[e.effectiveStatus].label}</Badge>
              {e.isDemo && <DemoTag />}
            </div>
            {showPlayer && <div className="text-xs text-ink-soft">{showPlayer(e)}</div>}
            {action && <div>{action(e)}</div>}
          </li>
        ))}
      </ul>
      {/* tablets and up: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">
            <tr>
              <th scope="col" className="py-2 pr-3">Reference</th><th scope="col" className="py-2 pr-3">When</th>
              {showPlayer && <th scope="col" className="py-2 pr-3">Player</th>}
              <th scope="col" className="py-2 pr-3">What happened</th><th scope="col" className="py-2 pr-3 text-right">Amount</th>
              <th scope="col" className="py-2 pr-3 text-right">Balance</th><th scope="col" className="py-2">Status</th>{action && <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/8">
            {entries.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-xs">{e.txRef}{e.isDemo && <> <DemoTag /></>}</td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-ink-mute">{formatDateTime(e.createdAt)}</td>
                {showPlayer && <td className="py-2.5 pr-3">{showPlayer(e)}</td>}
                <td className="py-2.5 pr-3"><p className="font-bold">{e.reason}</p><p className="text-xs text-ink-mute">{titleCase(e.kind)}{e.reversesId ? ' · reversal' : ''}</p></td>
                <td className={cn(amountCls(e), 'whitespace-nowrap py-2.5 pr-3 text-right')}>{formatLedgerAmount(e)}</td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-right tabular-nums text-ink-soft">{formatBalance(e)}</td>
                <td className="py-2.5"><Badge tone={STATUS[e.effectiveStatus].tone}>{STATUS[e.effectiveStatus].label}</Badge></td>
                {action && <td className="py-2.5 pl-3 text-right">{action(e)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
