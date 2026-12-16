import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Gift, Info, Landmark, ReceiptText } from 'lucide-react';
import { useGameQuery } from '@/hooks/useGame';
import { Coins, Peso } from '@/components/game/Money';
import { LedgerTable } from '@/components/game/LedgerTable';
import { DemoTag } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, PageLoading, Skeleton } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import type { WalletKind } from '@/types';

function LedgerSection({ wallet }: { wallet: WalletKind }) {
  const q = useGameQuery('listLedger', [wallet, 200]);
  const [shown, setShown] = useState(20);
  if (q.isLoading) return <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.length) {
    return <EmptyState icon={<ReceiptText className="h-7 w-7" />} title={wallet === 'coins' ? 'No Game Coin activity yet' : 'No reward activity yet'}
      body={wallet === 'coins' ? 'Check in or care for an animal to earn your first Game Coins.' : 'Reward Balance changes appear here only when a funded monthly reward pool is allocated to you.'}
      action={wallet === 'coins' ? <LinkButton to="/play">Start playing</LinkButton> : <LinkButton to="/rewards" variant="outline">How rewards work</LinkButton>} />;
  }
  return (
    <>
      <LedgerTable entries={q.data.slice(0, shown)} />
      {shown < q.data.length && <Button variant="outline" block className="mt-3" onClick={() => setShown((n) => n + 30)}>Show more ({q.data.length - shown} older)</Button>}
    </>
  );
}

export default function Wallet() {
  const q = useGameQuery('getWallet');
  const [tab, setTab] = useState<WalletKind>('coins');
  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const w = q.data!;

  return (
    <div className="space-y-5">
      <PageHeader title="Wallet" subtitle="Two separate balances. Game Coins are for playing; the Reward Balance only ever holds cash rewards from a funded monthly pool." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="bg-gradient-to-br from-sun-50 to-white">
          <CardHeader title="Game Coins" icon={<Landmark className="h-5 w-5" />} subtitle="In-game currency · no cash value" />
          <CardBody className="space-y-4">
            <Coins amount={w.coins} className="font-display text-4xl font-bold" iconClassName="h-9 w-9" />
            <dl className="grid grid-cols-3 gap-2 text-sm">
              {[['Earned today', w.coinsEarnedToday], ['Earned in total', w.coinsLifetimeEarned], ['Spent in total', w.coinsLifetimeSpent]].map(([k, v]) => (
                <div key={k as string} className="rounded-xl bg-white p-2.5 ring-1 ring-sun-200"><dt className="text-[0.7rem] font-bold text-ink-mute">{k}</dt><dd className="font-display font-bold tabular-nums">{(v as number).toLocaleString('en-PH')}</dd></div>
              ))}
            </dl>
            <Notice kind="coins" />
          </CardBody>
        </Card>

        <Card className="bg-gradient-to-br from-lilac-50 to-white">
          <CardHeader title="Reward Balance" icon={<Gift className="h-5 w-5" />} subtitle="Cash rewards from the funded monthly pool" action={w.isDemo ? <DemoTag /> : undefined} />
          <CardBody className="space-y-4">
            <Peso centavos={w.reward.availableCentavos} className="font-display text-4xl font-bold" />
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl bg-white p-2.5 ring-1 ring-lilac-100"><dt className="text-[0.7rem] font-bold text-ink-mute">On hold for claims</dt><dd className="font-display font-bold tabular-nums"><Peso centavos={w.reward.heldCentavos} /></dd></div>
              <div className="rounded-xl bg-white p-2.5 ring-1 ring-lilac-100"><dt className="text-[0.7rem] font-bold text-ink-mute">Allocated in total</dt><dd className="font-display font-bold tabular-nums"><Peso centavos={w.reward.lifetimeAllocatedCentavos} /></dd></div>
            </dl>
            {w.reward.availableCentavos === 0 && w.reward.heldCentavos === 0 && (
              <p className="flex gap-2 rounded-xl bg-white p-3 text-sm text-ink-soft ring-1 ring-lilac-100"><Info className="mt-0.5 h-4 w-4 shrink-0 text-lilac-500" />Nothing here yet — and that’s normal. A reward only appears after a monthly pool has been funded and your verified activity earns a share.</p>
            )}
            <Notice kind="reward" />
            <Link to="/rewards" className="inline-block text-sm font-bold text-leaf-700 underline">See this month’s pool and how shares are worked out</Link>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Transaction history" icon={<ReceiptText className="h-5 w-5" />} subtitle="Every change has a reference, a time and a reason. Entries are never edited — corrections are added as new linked entries." />
        <CardBody className="space-y-4">
          <Tabs<WalletKind> label="Which balance" value={tab} onChange={setTab} items={[{ id: 'coins', label: 'Game Coins' }, { id: 'reward', label: 'Reward Balance' }]} />
          <LedgerSection key={tab} wallet={tab} />
        </CardBody>
      </Card>
      <Notice kind="availability" />
    </div>
  );
}
