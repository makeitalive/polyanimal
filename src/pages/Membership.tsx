import { useState } from 'react';
import { CalendarClock, Check, Crown, Heart, Palette, ShieldCheck, Sparkles, Star, Trophy, UserRound } from 'lucide-react';
import { api } from '@/api';
import { EXPLORER_PLUS } from '@/config/products';
import { formatDate, formatPeso } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { InsightsCard } from '@/components/game/InsightsCard';
import { Badge, DemoTag } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState, PageLoading } from '@/components/ui/States';
import { useFx } from '@/components/game/RewardFx';

const ICONS = [Trophy, Palette, UserRound, Star, Heart, Sparkles];

export default function Membership() {
  const q = useGameQuery('getMembership');
  const { info } = useAuth();
  const fx = useFx();
  const [confirm, setConfirm] = useState<'subscribe' | 'cancel' | null>(null);
  const subscribe = useKeyedMutation((_: void, key) => api.subscribeMembership(key), {
    success: 'Explorer Plus is active — welcome aboard!', onSuccess: () => { setConfirm(null); fx.confetti(); },
  });
  const cancel = useKeyedMutation(() => api.cancelMembership(), {
    success: 'Your membership will not renew. Extras stay until the end of the period.', onSuccess: () => setConfirm(null),
  });

  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data!;
  const canSubscribe = !!(info?.demoCheckout || info?.paymentsEnabled);

  return (
    <div className="space-y-5">
      <PageHeader title="Explorer Plus" eyebrow="Optional membership"
        subtitle="Extra quests, exclusive cosmetics and a few conveniences. It’s a nicer way to play — it never changes what you can earn from the reward pool." />

      <Card className="overflow-hidden">
        <div className="relative bg-gradient-to-br from-lilac-100 via-white to-sun-100 p-5 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <span className="mb-1 grid h-16 w-16 shrink-0 place-items-center rounded-3xl bg-lilac-500 text-white shadow-[0_4px_0_var(--color-lilac-600)]"><Crown className="h-8 w-8" /></span>
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-2xl font-bold">Explorer Plus {m.isDemo && <DemoTag />}</h2>
                <p className="font-display text-lg"><span className="font-bold">{formatPeso(EXPLORER_PLUS.pricePerMonthCentavos)}</span> <span className="text-ink-soft">/ month · cancel anytime</span></p>
              </div>
            </div>
            {m.active ? (
              <div className="flex flex-col items-start gap-3 pb-1 sm:items-end">
                <Badge tone="leaf" icon={<Check className="h-3.5 w-3.5" />}>Active</Badge>
                <p className="flex items-center gap-1.5 text-sm text-ink-soft"><CalendarClock className="h-4 w-4" aria-hidden="true" />{m.cancelAtPeriodEnd ? 'Ends' : 'Renews'} {m.renewsAt ? formatDate(m.renewsAt) : '—'}</p>
                {m.cancelAtPeriodEnd ? <p className="text-sm font-bold text-ink-soft">Won’t renew</p> : <Button variant="outline" size="sm" className="mb-1" onClick={() => setConfirm('cancel')}>Cancel renewal</Button>}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 pb-1 sm:items-end">
                <Button size="lg" variant="lilac" icon={<Crown className="h-5 w-5" />} disabled={!canSubscribe} onClick={() => setConfirm('subscribe')}>Get Explorer Plus</Button>
                {!canSubscribe && <p className="text-sm font-semibold text-ink-soft">Membership checkout isn’t switched on yet.</p>}
              </div>
            )}
          </div>
        </div>
      </Card>

      <section aria-labelledby="benefits">
        <h2 id="benefits" className="mb-3 font-display text-xl font-semibold">What’s included</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXPLORER_PLUS.benefits.map((b, i) => {
            const Icon = ICONS[i % ICONS.length];
            return (
              <Card key={b.title}><CardBody className="flex gap-3 !p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-lilac-100 text-lilac-600"><Icon className="h-5 w-5" /></span>
                <div><h3 className="font-display font-semibold">{b.title}</h3><p className="text-sm text-ink-soft">{b.body}</p></div>
              </CardBody></Card>
            );
          })}
        </div>
      </section>

      <Notice kind="purchase" extra={<p className="flex items-start gap-1.5 pt-1 font-bold text-ink"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />{EXPLORER_PLUS.fairPlayNote}</p>} />

      {m.active && <InsightsCard />}

      <Modal open={confirm === 'subscribe'} onClose={() => setConfirm(null)} locked={subscribe.isPending} title="Start Explorer Plus"
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)} disabled={subscribe.isPending}>Not now</Button><Button variant="lilac" loading={subscribe.isPending} onClick={() => subscribe.mutate()}>{info?.demoCheckout ? `Demo checkout · ${formatPeso(EXPLORER_PLUS.pricePerMonthCentavos)}` : `Pay ${formatPeso(EXPLORER_PLUS.pricePerMonthCentavos)}`}</Button></>}>
        <div className="space-y-3 text-sm text-ink-soft">
          <p><strong className="text-ink">{formatPeso(EXPLORER_PLUS.pricePerMonthCentavos)} per month</strong> for {EXPLORER_PLUS.periodDays} days at a time. You can cancel renewal whenever you like.</p>
          {info?.demoCheckout && <p className="rounded-xl bg-amber-50 p-3 font-semibold text-amber-900 ring-1 ring-amber-300/70">Demo checkout: no payment is taken and no real order is created.</p>}
          <Notice kind="purchase" />
        </div>
      </Modal>
      <Modal open={confirm === 'cancel'} onClose={() => setConfirm(null)} locked={cancel.isPending} title="Cancel renewal?"
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Keep it</Button><Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel renewal</Button></>}>
        <p className="text-sm text-ink-soft">You’ll keep your Explorer Plus extras until {m.renewsAt ? formatDate(m.renewsAt) : 'the end of the period'}. Your animals, coins and activity points are never affected.</p>
      </Modal>
    </div>
  );
}
