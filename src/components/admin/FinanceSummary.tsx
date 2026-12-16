import { formatPeso } from '@/lib/format';
import type { FinanceSummaryDTO } from '@/types';

/**
 * How eligible net revenue is derived. Only revenue that has actually been collected ("settled")
 * counts; pending revenue is shown separately and never feeds the pool maximum.
 */
export function FinanceSummary({ f, capPct = 20 }: { f: FinanceSummaryDTO; capPct?: number }) {
  const rows: { label: string; value: number; sign: '+' | '−' | '='; strong?: boolean; note?: string }[] = [
    { label: 'Collected revenue', value: f.grossRevenue, sign: '+' },
    { label: 'Refunds', value: f.refunds, sign: '−' },
    { label: 'Taxes', value: f.taxes, sign: '−' },
    { label: 'Payment processing fees', value: f.processingFees, sign: '−' },
    { label: 'Directly attributable costs', value: f.directCosts, sign: '−' },
    { label: 'Eligible net revenue', value: f.eligibleNetRevenue, sign: '=', strong: true },
    { label: `Maximum pool (${capPct}%)`, value: f.maxPool, sign: '=', strong: true, note: 'An upper limit, not a promise. The pool must still be approved and funded.' },
  ];
  return (
    <div>
      <dl className="divide-y divide-ink/8 text-sm">
        {rows.map((r) => (
          <div key={r.label} className={`flex items-baseline justify-between gap-4 py-2 ${r.strong ? 'font-display font-bold' : ''}`}>
            <dt className="text-ink-soft"><span className="mr-2 inline-block w-3 text-center text-ink-mute">{r.sign}</span>{r.label}{r.note && <span className="block pl-5 text-xs font-normal text-ink-mute">{r.note}</span>}</dt>
            <dd className="tabular-nums">{formatPeso(r.value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ink-mute">
        Pending revenue (not counted yet): <strong>{formatPeso(f.pendingRevenue)}</strong> · Operating expenses (recorded, not deducted): <strong>{formatPeso(f.operatingExpenses)}</strong> · {f.recordsCounted} records counted
      </p>
    </div>
  );
}
