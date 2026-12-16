import { Crown } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { Badge, DemoTag } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';

export default function AdminMemberships() {
  const q = useGameQuery('adminListMemberships');
  if (q.isLoading) return <Skeleton className="h-48 rounded-card" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  if (!rows.length) return <EmptyState icon={<Crown className="h-7 w-7" />} title="No memberships yet" body="Explorer Plus members appear here." />;
  const active = rows.filter((r) => r.active).length;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft"><strong>{active}</strong> active of {rows.length} total. Membership revenue is recorded in Finance like any other revenue; it never adds reward points.</p>
      <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
        {rows.map((m) => (
          <li key={m.playerId} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-2"><span className="font-display font-semibold">{m.displayName}</span>{m.isDemo && <DemoTag />}</div>
            <div className="flex flex-wrap items-center gap-3 text-sm text-ink-soft">
              <Badge tone={m.active ? 'lilac' : 'gray'}>{m.active ? (m.cancelAtPeriodEnd ? 'Ending' : 'Active') : 'Inactive'}</Badge>
              <span>Since {m.startedAt ? formatDate(m.startedAt) : '—'}</span>
              <span>{m.cancelAtPeriodEnd ? 'Ends' : 'Renews'} {m.renewsAt ? formatDate(m.renewsAt) : '—'}</span>
            </div>
          </li>
        ))}
      </ul></Card>
    </div>
  );
}
