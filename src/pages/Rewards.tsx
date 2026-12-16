import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, CalendarRange, Gift, Landmark, ListChecks, ShieldAlert, Target, X } from 'lucide-react';
import { api } from '@/api';
import { formatDate, formatDateTime, formatPeriod, formatPeso } from '@/lib/format';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { EarningsEstimate } from '@/components/game/EarningsEstimate';
import { Peso } from '@/components/game/Money';
import { Badge, DemoTag, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { ProgressBar } from '@/components/ui/Progress';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';
import type { ClaimStatus, PayoutStatus, PoolStatus, PublicPool, RewardClaim } from '@/types';

const POOL_STATUS: Record<PublicPool['status'], { label: string; tone: Tone }> = {
  none: { label: 'No pool yet', tone: 'gray' },
  draft: { label: 'Being prepared', tone: 'gray' },
  approved: { label: 'Approved · awaiting funding', tone: 'sun' },
  funded: { label: 'Funded', tone: 'leaf' },
  allocated: { label: 'Shares calculated', tone: 'leaf' },
  closed: { label: 'Closed', tone: 'gray' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};
const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: Tone }> = {
  submitted: { label: 'Under review', tone: 'sun' },
  approved: { label: 'Approved', tone: 'leaf' },
  rejected: { label: 'Not approved', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
  paid: { label: 'Paid', tone: 'leaf' },
};
const PAYOUT_TEXT: Record<PayoutStatus, string> = {
  not_started: 'Payout not started',
  awaiting_payout_integration: 'Nothing has been paid — payout processing is not switched on yet',
  paid: 'Paid',
  failed: 'Payout failed',
};

function PoolFigure({ pool }: { pool: PublicPool }) {
  const s = POOL_STATUS[pool.status];
  const funded = pool.fundedCentavos > 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={s.tone}>{s.label}</Badge>{pool.isDemo && <DemoTag />}</div>
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">Funded reward pool</p>
        <Peso centavos={pool.fundedCentavos} className="font-display text-4xl font-bold" />
      </div>
      {!funded && <p className="rounded-xl bg-slate-50 p-3 text-sm text-ink-soft ring-1 ring-slate-200">There is no funded pool for this period, so no cash rewards are available from it. Nothing is promised, and your Game Coins and collection are unaffected.</p>}
      <p className="flex items-center gap-2 text-sm text-ink-soft"><CalendarRange className="h-4 w-4" />Distribution period: {formatDate(pool.periodStart)} – {formatDate(pool.periodEnd)}</p>
      {pool.eligiblePlayers != null && <p className="text-sm text-ink-soft">{pool.eligiblePlayers} players met the participation minimum.</p>}
    </div>
  );
}

function ClaimForm({ available, minClaim, verified, requested, payoutsEnabled }: { available: number; minClaim: number; verified: boolean; requested: boolean; payoutsEnabled: boolean }) {
  const [text, setText] = useState('');
  const centavos = Math.round(parseFloat(text || '0') * 100);
  const err = text === '' ? null : !Number.isFinite(centavos) || centavos <= 0 ? 'Enter an amount in pesos.' : centavos < minClaim ? `The minimum claim is ${formatPeso(minClaim)}.` : centavos > available ? `You only have ${formatPeso(available)} available.` : null;
  const verify = useKeyedMutation(() => api.requestVerification(), { success: 'Verification requested. An admin will review it.' });
  const submit = useKeyedMutation((c: number, key) => api.submitRewardClaim(c, key), { success: 'Claim submitted for review.', onSuccess: () => setText('') });

  if (!verified) {
    return (
      <div className="space-y-3">
        <p className="flex items-start gap-2 text-sm text-ink-soft"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sun-600" />Claims need a verified account. {requested ? 'Your verification request is waiting for review.' : 'Ask for verification and an admin will review your account.'}</p>
        <Button variant="outline" disabled={requested} loading={verify.isPending} icon={<BadgeCheck className="h-4 w-4" />} onClick={() => verify.mutate()}>{requested ? 'Verification requested' : 'Request verification'}</Button>
      </div>
    );
  }
  if (available < minClaim) {
    return <p className="text-sm text-ink-soft">You can submit a claim once your available Reward Balance reaches {formatPeso(minClaim)}.</p>;
  }
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!err && centavos) submit.mutate(centavos); }}>
      <Field label="Amount to claim (₱)" error={err} hint={`Available: ${formatPeso(available)} · minimum ${formatPeso(minClaim)}`}>
        {(id) => <Input id={id} inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, ''))} aria-invalid={!!err} />}
      </Field>
      <Button type="submit" loading={submit.isPending} disabled={!text || !!err}>Submit claim for review</Button>
      {!payoutsEnabled && <p className="text-xs text-ink-mute">Payout processing isn’t switched on yet. An approved claim is recorded, but nothing is paid out until payouts are enabled after the required reviews.</p>}
    </form>
  );
}

function ClaimRow({ c, onCancel, cancelling }: { c: RewardClaim; onCancel: (id: string) => void; cancelling: boolean }) {
  const s = CLAIM_STATUS[c.status];
  return (
    <li className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Peso centavos={c.amountCentavos} className="font-display text-lg font-bold" /><Badge tone={s.tone}>{s.label}</Badge>{c.isDemo && <DemoTag />}</div>
        {c.status === 'submitted' && <Button size="sm" variant="ghost" loading={cancelling} icon={<X className="h-4 w-4" />} onClick={() => onCancel(c.id)}>Cancel claim</Button>}
      </div>
      <p className="mt-1 text-xs text-ink-mute">Submitted {formatDateTime(c.submittedAt)} · ref <span className="font-mono">{c.holdRef}</span></p>
      {c.status === 'approved' && <p className="mt-1 text-sm font-semibold text-ink-soft">{PAYOUT_TEXT[c.payoutStatus]}</p>}
      {c.reviewNote && <p className="mt-1 text-sm text-ink-soft">Reviewer note: {c.reviewNote}</p>}
    </li>
  );
}

export default function Rewards() {
  const q = useGameQuery('getRewards');
  const profile = useGameQuery('getProfile');
  const cancel = useKeyedMutation((id: string) => api.cancelRewardClaim(id), { success: 'Claim cancelled. The amount is back in your balance.' });

  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  const pct = Math.min(1, r.pointsThisPeriod / r.minPoints);
  const pastWithPool = r.pastPools.filter((p) => p.status !== 'none');

  return (
    <div className="space-y-5">
      <PageHeader title="Monthly rewards" eyebrow={formatPeriod(r.currentPeriod)}
        subtitle="Cash rewards, when available, come from a monthly pool that is funded by real platform revenue and shared out by verified activity points. Rewards are variable and never guaranteed." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="This month’s pool" icon={<Landmark className="h-5 w-5" />} subtitle={formatPeriod(r.currentPeriod)} />
          <CardBody><PoolFigure pool={r.currentPool} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Your participation" icon={<Target className="h-5 w-5" />} subtitle="Verified activity points this month" />
          <CardBody className="space-y-3">
            <p className="font-display text-4xl font-bold tabular-nums">{r.pointsThisPeriod}<span className="ml-2 text-lg font-semibold text-ink-mute">/ {r.minPoints} to take part</span></p>
            <ProgressBar value={pct} tone={r.meetsMinPoints ? 'leaf' : 'sun'} label="Progress to the participation minimum" />
            <p className="text-sm text-ink-soft">{r.meetsMinPoints ? 'You’ve reached the participation minimum for this month. If a pool is funded, your points count toward your share.' : `Earn ${r.minPoints - r.pointsThisPeriod} more points by checking in, caring for animals, exploring and finishing quests.`}</p>
            <Link to="/play" className="inline-block text-sm font-bold text-leaf-700 underline">Go and play</Link>
          </CardBody>
        </Card>
      </div>

      <EarningsEstimate r={r} />

      <Card>
        <CardHeader title="How your share is worked out" icon={<ListChecks className="h-5 w-5" />} />
        <CardBody className="grid gap-5 md:grid-cols-2">
          <div className="space-y-3 text-sm text-ink-soft">
            <ol className="list-decimal space-y-2 pl-5">
              <li>An admin works out the month’s <strong>eligible net revenue</strong> — money actually collected, after refunds, taxes, payment fees and directly attributable costs.</li>
              <li>The pool can be <strong>at most {r.currentPool.formula.capBps / 100}%</strong> of that figure, must be approved, and is only shared out once it is <strong>funded</strong>. It can never be bigger than the funded amount.</li>
              <li>Players with at least <strong>{r.currentPool.formula.minPoints} verified activity points</strong> take part. Your share is <strong>your points ÷ everyone’s points</strong>, capped at {r.currentPool.formula.maxShareBps / 100}% of the pool per player.</li>
              <li>Anything left over stays unallocated. It is not redistributed or promised later.</li>
            </ol>
          </div>
          <div className="rounded-2xl bg-leaf-50 p-4 text-sm">
            <p className="mb-2 font-display font-semibold">What does <em>not</em> change your share</p>
            <ul className="list-disc space-y-1.5 pl-5 text-ink-soft">
              <li>Buying animals, cosmetics, habitat packs or any bundle</li>
              <li>Having Explorer Plus</li>
              <li>How many animals you own, or their rarity</li>
              <li>How many Game Coins you have</li>
            </ul>
            <p className="mt-3 font-bold text-ink">Only verified play counts, with the same daily limit for everyone.</p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Your Reward Balance" icon={<Gift className="h-5 w-5" />} subtitle="Only holds cash rewards allocated from a funded pool" />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
            <div><p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">Available</p><Peso centavos={r.balance.availableCentavos} className="font-display text-3xl font-bold" /></div>
            <div><p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">On hold for claims</p><Peso centavos={r.balance.heldCentavos} className="font-display text-xl font-bold" /></div>
            <div><p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">Allocated in total</p><Peso centavos={r.balance.lifetimeAllocatedCentavos} className="font-display text-xl font-bold" /></div>
          </div>
          <div id="claim" className="scroll-mt-24 border-t border-ink/8 pt-4">
            <h3 className="mb-2 font-display font-semibold">Claim a reward</h3>
            <ClaimForm available={r.balance.availableCentavos} minClaim={r.claimRules.minClaimCentavos} verified={r.claimRules.verified} requested={!!profile.data?.verificationRequested} payoutsEnabled={r.claimRules.payoutsEnabled} />
          </div>
          {r.claims.length > 0 && (
            <div className="border-t border-ink/8 pt-4">
              <h3 className="mb-2 font-display font-semibold">Your claims</h3>
              <ul className="space-y-2">{r.claims.map((c) => <ClaimRow key={c.id} c={c} onCancel={(id) => cancel.mutate(id)} cancelling={cancel.isPending && cancel.variables === c.id} />)}</ul>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your past allocations" icon={<ListChecks className="h-5 w-5" />} />
          <CardBody>
            {r.allocations.length === 0 ? <EmptyState title="No allocations yet" body="When a funded pool is shared out and you took part, your share shows up here." /> : (
              <ul className="divide-y divide-ink/8">
                {r.allocations.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div><p className="font-bold">{formatPeriod(a.period)}</p><p className="text-xs text-ink-mute">{a.points} points · {(a.shareBps / 100).toFixed(2)}% of the pool{a.capped ? ' (capped)' : ''}</p></div>
                    <Peso centavos={a.amountCentavos} className="font-display font-bold" />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Earlier pools" icon={<Landmark className="h-5 w-5" />} />
          <CardBody>
            {pastWithPool.length === 0 ? <EmptyState title="No earlier pools" body="Closed monthly pools are listed here for transparency." /> : (
              <ul className="divide-y divide-ink/8">
                {pastWithPool.map((p) => (
                  <li key={p.period} className="flex items-center justify-between gap-3 py-2.5">
                    <div><p className="font-bold">{formatPeriod(p.period)} {p.isDemo && <DemoTag />}</p><p className="text-xs text-ink-mute">{POOL_STATUS[p.status as PoolStatus].label}{p.eligiblePlayers != null ? ` · ${p.eligiblePlayers} players` : ''}</p></div>
                    <div className="text-right"><Peso centavos={p.fundedCentavos} className="font-display font-bold" /><p className="text-xs text-ink-mute">funded</p></div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-3"><Notice kind="reward" /><Notice kind="pool" /><Notice kind="availability" /></div>
    </div>
  );
}
