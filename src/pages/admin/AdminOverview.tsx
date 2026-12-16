import { Link } from 'react-router-dom';
import { Activity, Coins as CoinsIcon, Crown, Gift, Receipt, Users } from 'lucide-react';
import { formatPeriod } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { FinanceSummary } from '@/components/admin/FinanceSummary';
import { StatTile } from '@/components/game/StatTile';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { LinkButton } from '@/components/ui/Button';
import { ErrorState, PageLoading } from '@/components/ui/States';
import { formatPeso } from '@/lib/format';

export default function AdminOverview() {
  const q = useGameQuery('adminOverview');
  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={<Users className="h-5 w-5" />} label="Players" value={o.players} sub={`${o.activePlayers7d} active in 7 days`} to="/admin/players" />
        <StatTile tone="sun" icon={<CoinsIcon className="h-5 w-5" />} label="Game Coins in circulation" value={o.coinsInCirculation.toLocaleString('en-PH')} sub={`${o.coinTransactions.toLocaleString('en-PH')} transactions`} to="/admin/ledger" />
        <StatTile tone="lilac" icon={<Crown className="h-5 w-5" />} label="Explorer Plus members" value={o.plusMembers} to="/admin/memberships" />
        <StatTile tone="leaf" icon={<Gift className="h-5 w-5" />} label="Open reward pools" value={o.rewardPoolOpen} sub={formatPeriod(o.currentPeriod)} to="/admin/rewards" />
        <StatTile tone="coral" icon={<Receipt className="h-5 w-5" />} label="Claims awaiting review" value={o.claimsAwaitingReview} to="/admin/rewards" />
        <StatTile tone="leaf" icon={<Activity className="h-5 w-5" />} label="Max pool this month" value={formatPeso(o.currentFinance.maxPool)} sub="20% of eligible net revenue" to="/admin/finance" />
      </div>
      <Card>
        <CardHeader title={`Finance · ${formatPeriod(o.currentPeriod)}`} icon={<Receipt className="h-5 w-5" />} subtitle="Only collected revenue counts toward the reward pool"
          action={<LinkButton to="/admin/finance" variant="outline" size="sm">Open finance</LinkButton>} />
        <CardBody><FinanceSummary f={o.currentFinance} /></CardBody>
      </Card>
      <p className="text-sm text-ink-mute">Reward pools are approved and funded by an admin before any share is calculated. See <Link to="/admin/rewards" className="font-bold text-leaf-700 underline">Reward pools</Link>.</p>
    </div>
  );
}
