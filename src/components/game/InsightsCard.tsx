import { BarChart3 } from 'lucide-react';
import { formatDate, titleCase } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { BarChart } from '@/components/ui/BarChart';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ErrorState, Skeleton } from '@/components/ui/States';

/** Explorer Plus "detailed stats": the last 14 days of the player's own activity. Display only. */
export function InsightsCard() {
  const q = useGameQuery('getInsights', [], { staleTime: 5 * 60_000 });
  return (
    <Card>
      <CardHeader title="Your last 14 days" icon={<BarChart3 className="h-5 w-5" />} subtitle="Detailed gameplay stats · Explorer Plus" />
      <CardBody className="space-y-5">
        {q.isLoading ? <Skeleton className="h-44 rounded-2xl" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (() => {
          const d = q.data!;
          return (
            <>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[['Activity points', d.totals.points], ['Game Coins earned', d.totals.coins], ['Actions', d.totals.actions], ['Active days', d.totals.activeDays]].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-leaf-50 p-3"><dt className="text-xs font-bold text-ink-mute">{k}</dt><dd className="font-display text-2xl font-bold tabular-nums">{(v as number).toLocaleString('en-PH')}</dd></div>
                ))}
              </dl>
              <div>
                <h3 className="mb-1 font-display font-semibold">Activity points per day</h3>
                <BarChart title="Activity points per day, last 14 days" valueLabel="points"
                  data={d.days.map((x) => ({ label: formatDate(x.day, { month: 'short', day: 'numeric' }), value: x.points, detail: formatDate(x.day, { weekday: 'short', month: 'short', day: 'numeric' }) }))} />
              </div>
              {d.byKind.length > 0 && (
                <div>
                  <h3 className="mb-2 font-display font-semibold">What you did</h3>
                  <ul className="flex flex-wrap gap-2">{d.byKind.map((k) => <li key={k.kind} className="rounded-full bg-lilac-50 px-3 py-1 text-sm font-bold text-lilac-600">{titleCase(k.kind.replace(/_/g, ' '))} · {k.count}</li>)}</ul>
                </div>
              )}
            </>
          );
        })()}
      </CardBody>
    </Card>
  );
}
