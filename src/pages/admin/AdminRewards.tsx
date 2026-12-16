import { useState } from 'react';
import { Ban, BadgeCheck, CheckCircle2, ChevronDown, Gift, HandCoins, Landmark, Lock, PlayCircle, Plus, XCircle } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { formatDateTime, formatPeriod, formatPeso } from '@/lib/format';
import { parsePesos } from '@/lib/money';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { FinanceSummary } from '@/components/admin/FinanceSummary';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { Peso } from '@/components/game/Money';
import { Badge, DemoTag, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Notice';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import type { AdminPool, PoolStatus, RewardClaim } from '@/types';

const STATUS: Record<PoolStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'gray' }, approved: { label: 'Approved · awaiting funding', tone: 'sun' }, funded: { label: 'Funded', tone: 'leaf' },
  allocated: { label: 'Allocated', tone: 'leaf' }, closed: { label: 'Closed', tone: 'gray' }, cancelled: { label: 'Cancelled', tone: 'red' },
};
const STEPS: PoolStatus[] = ['draft', 'approved', 'funded', 'allocated', 'closed'];

function Stepper({ status }: { status: PoolStatus }) {
  const at = STEPS.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-xs font-bold" aria-label="Pool progress">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={cn('rounded-full px-2.5 py-1 capitalize', status === 'cancelled' ? 'bg-slate-100 text-ink-mute' : i < at ? 'bg-leaf-100 text-leaf-800' : i === at ? 'bg-ink text-white' : 'bg-slate-100 text-ink-mute')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

type Step = { kind: 'approve' | 'fund' | 'cancel' | 'allocate' | 'close'; pool: AdminPool };

function PoolCard({ pool, onStep, onCreate, creating, defaultOpen }: { pool: AdminPool; onStep: (s: Step) => void; onCreate: (period: string) => void; creating: boolean; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const alloc = useGameQuery('adminListAllocations', [pool.period], { enabled: open && (pool.status === 'allocated' || pool.status === 'closed') });
  const st = pool.created ? STATUS[pool.status] : { label: 'Not created yet', tone: 'gray' as Tone };
  return (
    <Card>
      <CardHeader title={formatPeriod(pool.period)} icon={<Landmark className="h-5 w-5" />}
        subtitle={<span className="mt-0.5 flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge>{pool.isDemo && <DemoTag />}</span>}
        action={<Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)} icon={<ChevronDown className={cn('h-4 w-4 transition', open && 'rotate-180')} />}>{open ? 'Hide' : 'Details'}</Button>} />
      <CardBody className="space-y-4">
        {pool.created ? <Stepper status={pool.status} /> : <p className="text-sm text-ink-soft">No pool exists for this period, so players see ₱0.00. The figures below are a preview of what the revenue records allow.</p>}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Maximum (20%)', pool.maxPoolCentavos], ['Approved', pool.approvedCentavos], ['Funded', pool.fundedCentavos], ['Allocated', pool.allocatedCentavos]].map(([k, v]) => (
            <div key={k as string} className="rounded-2xl bg-leaf-50 p-3"><dt className="text-xs font-bold text-ink-mute">{k}</dt><dd className="font-display text-lg font-bold tabular-nums">{formatPeso(v as number)}</dd></div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          {!pool.created && <Button icon={<Plus className="h-4 w-4" />} loading={creating} onClick={() => onCreate(pool.period)}>Create draft pool</Button>}
          {pool.created && pool.status === 'draft' && <Button icon={<BadgeCheck className="h-4 w-4" />} onClick={() => onStep({ kind: 'approve', pool })}>Approve amount</Button>}
          {pool.created && pool.status === 'approved' && <Button icon={<HandCoins className="h-4 w-4" />} onClick={() => onStep({ kind: 'fund', pool })}>Record funding</Button>}
          {pool.created && pool.status === 'funded' && <Button icon={<PlayCircle className="h-4 w-4" />} onClick={() => onStep({ kind: 'allocate', pool })}>Calculate shares</Button>}
          {pool.created && pool.status === 'allocated' && <Button variant="outline" icon={<Lock className="h-4 w-4" />} onClick={() => onStep({ kind: 'close', pool })}>Close pool</Button>}
          {pool.created && (pool.status === 'draft' || pool.status === 'approved' || pool.status === 'funded') && <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => onStep({ kind: 'cancel', pool })}>Cancel pool</Button>}
        </div>
        {open && (
          <div className="space-y-4 border-t border-ink/8 pt-4">
            <div><h3 className="mb-2 font-display font-semibold">Revenue behind this pool</h3><FinanceSummary f={pool.finance} /></div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {[['Approved by', pool.approvedBy ? `${pool.approvedBy} · ${pool.approvedAt ? formatDateTime(pool.approvedAt) : ''}` : '—'], ['Funding reference', pool.fundingRef ?? '—'], ['Funded at', pool.fundedAt ? formatDateTime(pool.fundedAt) : '—'], ['Allocated at', pool.allocatedAt ? formatDateTime(pool.allocatedAt) : '—'], ['Eligible players', pool.eligiblePlayers ?? '—'], ['Total points', pool.totalPoints ?? '—'], ['Unallocated remainder', formatPeso(pool.unallocatedCentavos)]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between gap-3 border-b border-ink/5 py-1"><dt className="text-ink-mute">{k}</dt><dd className="truncate text-right font-bold">{v}</dd></div>
              ))}
            </dl>
            <p className="text-xs text-ink-mute">Formula: share = player points ÷ total eligible points · minimum {pool.formula.minPoints} points · at most {pool.formula.maxShareBps / 100}% of the pool per player · total can never exceed the funded amount.</p>
            {(pool.status === 'allocated' || pool.status === 'closed') && (
              <div>
                <h3 className="mb-2 font-display font-semibold">Allocations</h3>
                {alloc.isLoading ? <Skeleton className="h-24 rounded-xl" /> : !alloc.data?.length ? <p className="text-sm text-ink-mute">No allocations.</p> : (
                  <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                    <thead className="text-xs font-extrabold uppercase text-ink-mute"><tr><th className="py-1.5 pr-3">Player</th><th className="py-1.5 pr-3 text-right">Points</th><th className="py-1.5 pr-3 text-right">Share</th><th className="py-1.5 pr-3 text-right">Amount</th><th className="py-1.5">Ledger ref</th></tr></thead>
                    <tbody className="divide-y divide-ink/8">{alloc.data.map((a) => (
                      <tr key={a.id}><td className="py-1.5 pr-3 font-bold">{a.playerName ?? a.playerId}{a.capped && <Badge tone="sun" className="ml-2">capped</Badge>}</td><td className="py-1.5 pr-3 text-right tabular-nums">{a.points}</td><td className="py-1.5 pr-3 text-right tabular-nums">{(a.shareBps / 100).toFixed(2)}%</td><td className="py-1.5 pr-3 text-right font-display font-bold tabular-nums">{formatPeso(a.amountCentavos)}</td><td className="py-1.5 font-mono text-xs">{a.ledgerRef}</td></tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ClaimsSection() {
  const q = useGameQuery('adminListClaims');
  const [review, setReview] = useState<{ claim: RewardClaim; decision: 'approve' | 'reject' } | null>(null);
  const run = useKeyedMutation(({ id, decision, note }: { id: string; decision: 'approve' | 'reject'; note: string }) => api.adminReviewClaim(id, decision, note), { success: 'Claim reviewed.', onSuccess: () => setReview(null) });
  const info = useGameQuery('getBackendInfo');
  return (
    <Card>
      <CardHeader title="Reward claims" icon={<Gift className="h-5 w-5" />} subtitle="Players ask to release part of their Reward Balance. Approving records the decision only." />
      <CardBody className="space-y-3">
        {!info.data?.payoutsEnabled && <p className="flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-ink-soft ring-1 ring-slate-200"><Lock className="mt-0.5 h-4 w-4 shrink-0" /><span>Payout processing is switched off. An approved claim becomes <strong>awaiting payout integration</strong>; nothing is sent and nothing can be marked paid until payouts are enabled after the business, legal and compliance review.</span></p>}
        {q.isLoading ? <Skeleton className="h-24 rounded-xl" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No claims yet" body="Claims from players appear here for review." /> : (
          <ul className="space-y-2.5">
            {q.data.map((c) => (
              <li key={c.id} className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-bold">{c.playerName ?? c.playerId}</span><Peso centavos={c.amountCentavos} className="font-display font-bold" /><Badge tone={c.status === 'approved' ? 'leaf' : c.status === 'submitted' ? 'sun' : c.status === 'rejected' ? 'red' : 'gray'}>{c.status}</Badge>{c.status === 'approved' && <Badge tone="gray">payout: {c.payoutStatus.replace(/_/g, ' ')}</Badge>}{c.isDemo && <DemoTag />}</div>
                  {c.status === 'submitted' && <div className="flex gap-2"><Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setReview({ claim: c, decision: 'approve' })}>Approve</Button><Button size="sm" variant="outline" icon={<XCircle className="h-4 w-4" />} onClick={() => setReview({ claim: c, decision: 'reject' })}>Reject</Button></div>}
                  {c.status === 'approved' && <Button size="sm" variant="outline" disabled title="Payout processing is not enabled" icon={<Lock className="h-4 w-4" />}>Mark paid</Button>}
                </div>
                <p className="mt-1 text-xs text-ink-mute">Submitted {formatDateTime(c.submittedAt)} · hold <span className="font-mono">{c.holdRef}</span>{c.releaseRef && <> · release <span className="font-mono">{c.releaseRef}</span></>}{c.reviewNote && <> · note: {c.reviewNote}</>}</p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      <ReasonDialog open={!!review} title={review?.decision === 'approve' ? 'Approve claim' : 'Reject claim'} confirmLabel={review?.decision === 'approve' ? 'Approve' : 'Reject'} danger={review?.decision === 'reject'} pending={run.isPending} minLength={3}
        onClose={() => setReview(null)} onConfirm={(note) => review && run.mutate({ id: review.claim.id, decision: review.decision, note })}
        intro={review && <>{review.claim.playerName ?? review.claim.playerId} · {formatPeso(review.claim.amountCentavos)}. {review.decision === 'approve' ? 'The claim is recorded as approved, awaiting payout integration. No money moves.' : 'The held amount returns to the player’s Reward Balance.'}</>} />
    </Card>
  );
}

export default function AdminRewards() {
  const pools = useGameQuery('adminListPools');
  const overview = useGameQuery('adminOverview');
  const [step, setStep] = useState<Step | null>(null);
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');

  const propose = useKeyedMutation((period: string) => api.adminProposePool(period), { success: 'Draft pool created.' });
  const approve = useKeyedMutation(({ period, c }: { period: string; c: number }) => api.adminApprovePool(period, c), { success: 'Pool approved. It is not funded yet.', onSuccess: () => setStep(null) });
  const fund = useKeyedMutation(({ period, c, r }: { period: string; c: number; r: string }) => api.adminFundPool(period, c, r), { success: 'Funding recorded.', onSuccess: () => setStep(null) });
  const allocate = useKeyedMutation((period: string, key) => api.adminRunAllocation(period, key), { success: 'Shares calculated and posted to player balances.', onSuccess: () => setStep(null) });
  const close = useKeyedMutation((period: string) => api.adminClosePool(period), { success: 'Pool closed.', onSuccess: () => setStep(null) });
  const cancel = useKeyedMutation(({ period, reason }: { period: string; reason: string }) => api.adminCancelPool(period, reason), { success: 'Pool cancelled.', onSuccess: () => setStep(null) });

  const period = overview.data?.currentPeriod;
  const cents = parsePesos(amount);
  const open = (s: Step) => { setStep(s); setAmount(s.kind === 'approve' ? (s.pool.maxPoolCentavos / 100).toFixed(2) : s.kind === 'fund' ? (s.pool.approvedCentavos / 100).toFixed(2) : ''); setRef(''); };
  const amountErr = amount === '' ? null : cents == null ? 'Enter a peso amount, e.g. 1500.00' : step?.kind === 'approve' && cents > step.pool.maxPoolCentavos ? `Cannot exceed ${formatPeso(step.pool.maxPoolCentavos)} (20% of eligible net revenue).` : step?.kind === 'fund' && cents > step.pool.approvedCentavos ? `Cannot exceed the approved ${formatPeso(step.pool.approvedCentavos)}.` : null;

  return (
    <div className="space-y-5">
      <Notice kind="pool" />
      <p className="max-w-3xl text-sm text-ink-soft">Lifecycle: <strong>draft → approved → funded → allocated → closed</strong>. A pool is never bigger than 20% of eligible net revenue, is only shared out after it is funded, and total allocations can never exceed the funded amount. Pools are shared by verified activity points; purchases and memberships never add points.</p>

      {pools.isLoading ? <Skeleton className="h-56 rounded-card" /> : pools.isError ? <ErrorState error={pools.error} onRetry={() => pools.refetch()} /> : (
        <div className="space-y-4">{pools.data!.map((p) => <PoolCard key={p.period} pool={p} onStep={open} onCreate={(per) => propose.mutate(per)} creating={propose.isPending && propose.variables === p.period} defaultOpen={p.period === period} />)}</div>
      )}

      <ClaimsSection />

      <Modal open={step?.kind === 'approve' || step?.kind === 'fund'} onClose={() => setStep(null)} locked={approve.isPending || fund.isPending}
        title={step?.kind === 'approve' ? `Approve pool · ${step ? formatPeriod(step.pool.period) : ''}` : `Record funding · ${step ? formatPeriod(step.pool.period) : ''}`}
        footer={<><Button variant="ghost" onClick={() => setStep(null)}>Cancel</Button><Button loading={approve.isPending || fund.isPending} disabled={cents == null || cents <= 0 && step?.kind === 'fund' || !!amountErr || (step?.kind === 'fund' && ref.trim().length < 3)}
          onClick={() => { if (!step || cents == null) return; if (step.kind === 'approve') approve.mutate({ period: step.pool.period, c: cents }); else fund.mutate({ period: step.pool.period, c: cents, r: ref.trim() }); }}>{step?.kind === 'approve' ? 'Approve' : 'Record funding'}</Button></>}>
        <div className="space-y-4 text-sm text-ink-soft">
          {step?.kind === 'approve' ? <p>Choose how much of the maximum to put into the pool. Approving does <strong>not</strong> move money and is not visible to players as a reward.</p> : <p>Record that this amount has been set aside in the rewards account. This records the funding; it does not move money. Players only see the pool once it is funded.</p>}
          <Field label="Amount (₱)" error={amountErr} hint={step?.kind === 'approve' ? `Maximum ${formatPeso(step.pool.maxPoolCentavos)}` : step ? `Approved ${formatPeso(step.pool.approvedCentavos)}` : undefined}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} aria-invalid={!!amountErr} />}</Field>
          {step?.kind === 'fund' && <Field label="Funding reference" hint="Bank transfer, ledger or voucher reference for the funds set aside.">{(id) => <Input id={id} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. TRANSFER-2026-12-001" />}</Field>}
        </div>
      </Modal>

      <Modal open={step?.kind === 'allocate'} onClose={() => setStep(null)} locked={allocate.isPending} title={`Calculate shares · ${step ? formatPeriod(step.pool.period) : ''}`}
        footer={<><Button variant="ghost" onClick={() => setStep(null)} disabled={allocate.isPending}>Cancel</Button><Button loading={allocate.isPending} onClick={() => step && allocate.mutate(step.pool.period)}>Calculate and post shares</Button></>}>
        <div className="space-y-3 text-sm text-ink-soft">
          <p>This runs the published formula on verified activity points and posts each share to the player’s Reward Balance. It can only run <strong>once</strong>, only on a <strong>funded</strong> pool, and only after the period has ended. Running it again returns the same result.</p>
          <p>Allocated total can never exceed {step ? formatPeso(step.pool.fundedCentavos) : 'the funded amount'}.</p>
        </div>
      </Modal>
      <Modal open={step?.kind === 'close'} onClose={() => setStep(null)} locked={close.isPending} title="Close pool"
        footer={<><Button variant="ghost" onClick={() => setStep(null)}>Cancel</Button><Button loading={close.isPending} onClick={() => step && close.mutate(step.pool.period)}>Close pool</Button></>}>
        <p className="text-sm text-ink-soft">Closing finishes the period. Player balances are unchanged. Any remainder stays unallocated.</p>
      </Modal>
      <ReasonDialog open={step?.kind === 'cancel'} title="Cancel pool" confirmLabel="Cancel pool" danger pending={cancel.isPending} onClose={() => setStep(null)} onConfirm={(reason) => step && cancel.mutate({ period: step.pool.period, reason })}
        intro="Players will see ₱0.00 for this period. A pool that has already been allocated cannot be cancelled." />
    </div>
  );
}
