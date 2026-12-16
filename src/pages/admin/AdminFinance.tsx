import { useMemo, useState } from 'react';
import { Ban, CheckCheck, Plus, Receipt } from 'lucide-react';
import { prevPeriod } from '@shared/time.ts';
import { api } from '@/api';
import { formatDateTime, formatPeriod, formatPeso, titleCase } from '@/lib/format';
import { parsePesos } from '@/lib/money';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { FinanceSummary } from '@/components/admin/FinanceSummary';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { StatTile } from '@/components/game/StatTile';
import { Badge, DemoTag, type Tone } from '@/components/ui/Badge';
import { BarChart } from '@/components/ui/BarChart';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import { Users, Coins as CoinsIcon, ShoppingBag, Crown } from 'lucide-react';
import type { FinanceKind, FinanceRecord, FinanceStatus } from '@/types';

const KINDS: { id: FinanceKind; label: string; note: string }[] = [
  { id: 'revenue', label: 'Revenue', note: 'Money actually received from purchases and memberships' },
  { id: 'refund', label: 'Refund', note: 'Returned to a customer — reduces eligible revenue' },
  { id: 'tax', label: 'Tax', note: 'Taxes due on the revenue' },
  { id: 'processing_fee', label: 'Payment processing fee', note: 'Charged by the payment provider' },
  { id: 'direct_cost', label: 'Directly attributable cost', note: 'A cost directly caused by that revenue' },
  { id: 'operating_expense', label: 'Operating expense', note: 'Recorded for reporting; not deducted from the pool base' },
];
const STATUS_TONE: Record<FinanceStatus, Tone> = { collected: 'leaf', pending: 'sun', void: 'gray' };

export default function AdminFinance() {
  const overview = useGameQuery('adminOverview');
  const current = overview.data?.currentPeriod;
  const periods = useMemo(() => { if (!current) return []; const out = [current]; for (let i = 0; i < 5; i++) out.push(prevPeriod(out[out.length - 1])); return out; }, [current]);
  const [picked, setPicked] = useState<string | null>(null);
  const period = picked ?? current ?? '';
  const [tab, setTab] = useState<'records' | 'report'>('records');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Period" className="!w-auto" value={period} onChange={(e) => setPicked(e.target.value)}>{periods.map((p) => <option key={p} value={p}>{formatPeriod(p)}</option>)}</Select>
        <Tabs<'records' | 'report'> label="Finance view" value={tab} onChange={setTab} items={[{ id: 'records', label: 'Records' }, { id: 'report', label: 'Monthly report' }]} />
      </div>
      {!period ? <Skeleton className="h-48 rounded-card" /> : tab === 'records' ? <Records period={period} /> : <Report period={period} />}
    </div>
  );
}

function Records({ period }: { period: string }) {
  const q = useGameQuery('adminListFinance', [period]);
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<FinanceRecord | null>(null);
  const [f, setF] = useState({ kind: 'revenue' as FinanceKind, amount: '', status: 'collected' as FinanceStatus, description: '', reference: '' });
  const cents = parsePesos(f.amount);
  const valid = cents != null && cents > 0 && f.description.trim().length >= 3 && f.reference.trim().length >= 2;

  const add = useKeyedMutation(() => api.adminAddFinanceRecord({ kind: f.kind, period, amountCentavos: cents ?? 0, status: f.status, description: f.description.trim(), reference: f.reference.trim() }), {
    success: 'Record added.', onSuccess: () => { setAdding(false); setF({ kind: 'revenue', amount: '', status: 'collected', description: '', reference: '' }); },
  });
  const settle = useKeyedMutation((id: string) => api.adminSettleFinanceRecord(id), { success: 'Marked as collected.' });
  const voidIt = useKeyedMutation(({ id, reason }: { id: string; reason: string }) => api.adminVoidFinanceRecord(id, reason), { success: 'Record voided. It stays visible for audit.', onSuccess: () => setVoiding(null) });

  return (
    <div className="space-y-4">
      <PeriodSummary period={period} />
      <Card>
        <CardHeader title={`Records · ${formatPeriod(period)}`} icon={<Receipt className="h-5 w-5" />} subtitle="Records are never deleted. A wrong entry is voided with a reason. Once the period’s pool is funded, records are locked."
          action={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add record</Button>} />
        <CardBody>
          {q.isLoading ? <Skeleton className="h-40 rounded-xl" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No records for this month" body="Add collected revenue and the matching refunds, taxes, fees and costs." /> : (
            <ul className="divide-y divide-ink/8">
              {q.data.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-[12rem] flex-1">
                    <p className={`font-bold ${r.status === 'void' ? 'text-ink-mute line-through' : ''}`}>{r.description}</p>
                    <p className="text-xs text-ink-mute">{titleCase(r.kind)} · ref <span className="font-mono">{r.reference}</span> · {formatDateTime(r.createdAt)} · {r.recordedBy}{r.voidedReason ? ` · voided: ${r.voidedReason}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-2"><Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>{r.isDemo && <DemoTag />}</div>
                  <span className={`w-28 text-right font-display font-bold tabular-nums ${r.status === 'void' ? 'text-ink-mute line-through' : ''}`}>{formatPeso(r.amountCentavos)}</span>
                  <div className="flex gap-1.5">
                    {r.status === 'pending' && <Button size="sm" variant="outline" icon={<CheckCheck className="h-4 w-4" />} loading={settle.isPending && settle.variables === r.id} onClick={() => settle.mutate(r.id)}>Mark collected</Button>}
                    {r.status !== 'void' && <Button size="sm" variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => setVoiding(r)}>Void</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Modal open={adding} onClose={() => setAdding(false)} locked={add.isPending} title={`Add record · ${formatPeriod(period)}`}
        footer={<><Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={!valid} loading={add.isPending} onClick={() => add.mutate()}>Add record</Button></>}>
        <div className="space-y-4">
          <Field label="Type" hint={KINDS.find((k) => k.id === f.kind)?.note}>{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as FinanceKind })}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select>}</Field>
          <Field label="Amount (₱)" error={f.amount && cents == null ? 'Enter a peso amount, e.g. 4250.00' : null}>{(id) => <Input id={id} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.,]/g, '') })} />}</Field>
          <Field label="Status" hint="Only “collected” money counts toward the reward pool.">{(id) => <Select id={id} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as FinanceStatus })}><option value="collected">Collected</option><option value="pending">Pending</option></Select>}</Field>
          <Field label="Description">{(id) => <Input id={id} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Marketplace settlements, week 2" />}</Field>
          <Field label="Reference" hint="Settlement, invoice or bank reference.">{(id) => <Input id={id} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="e.g. STL-2026-12-02" />}</Field>
        </div>
      </Modal>
      <ReasonDialog open={!!voiding} title="Void record" confirmLabel="Void record" danger pending={voidIt.isPending} onClose={() => setVoiding(null)} onConfirm={(reason) => voiding && voidIt.mutate({ id: voiding.id, reason })}
        intro={voiding && <>Voids “{voiding.description}” ({formatPeso(voiding.amountCentavos)}). The row stays in the records, marked void, so the history is intact.</>} />
    </div>
  );
}

function PeriodSummary({ period }: { period: string }) {
  const report = useGameQuery('adminMonthlyReport', [period]);
  if (!report.data) return null;
  return (
    <Card><CardHeader title="Where this period stands" subtitle="Calculated from the records below" /><CardBody><FinanceSummary f={report.data.finance} /></CardBody></Card>
  );
}

function Report({ period }: { period: string }) {
  const q = useGameQuery('adminMonthlyReport', [period]);
  if (q.isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2"><h2 className="font-display text-xl font-semibold">{formatPeriod(r.period)}</h2>{r.isDemo && <DemoTag />}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={<Users className="h-5 w-5" />} label="Active players" value={r.activePlayers} sub={`${r.newPlayers} new`} />
        <StatTile tone="sun" icon={<CoinsIcon className="h-5 w-5" />} label="Coins issued" value={r.coinsIssued.toLocaleString('en-PH')} sub={`${r.coinsSpent.toLocaleString('en-PH')} spent`} />
        <StatTile tone="coral" icon={<ShoppingBag className="h-5 w-5" />} label="Purchases" value={r.purchases.count} />
        <StatTile tone="lilac" icon={<Crown className="h-5 w-5" />} label="Plus members" value={r.plusMembers} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><CardHeader title="Eligible net revenue" icon={<Receipt className="h-5 w-5" />} /><CardBody><FinanceSummary f={r.finance} /></CardBody></Card>
        <Card>
          <CardHeader title="Purchases by type" subtitle="Optional digital content purchased this month" />
          <CardBody>
            {r.purchases.byType.length === 0 ? <p className="text-sm text-ink-mute">No purchases recorded this month.</p> : (
              <BarChart title="Purchases by type" valueLabel="purchases" categoryLabel="Type" height={200} data={r.purchases.byType.map((t) => ({ label: titleCase(t.type), value: t.count }))} />
            )}
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title="Reward pool" subtitle="From the pool record for this month" />
        <CardBody>
          {!r.pool ? <p className="text-sm text-ink-soft">No pool exists for this month. Players see ₱0.00.</p> : (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[['Status', titleCase(r.pool.status)], ['Maximum (20%)', formatPeso(r.pool.maxPoolCentavos)], ['Funded', formatPeso(r.pool.fundedCentavos)], ['Allocated', formatPeso(r.pool.allocatedCentavos)], ['Unallocated', formatPeso(r.pool.unallocatedCentavos)]].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-leaf-50 p-3"><dt className="text-xs font-bold text-ink-mute">{k}</dt><dd className="font-display font-bold tabular-nums">{v}</dd></div>
              ))}
            </dl>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
