import { Link } from 'react-router-dom';
import { ChevronRight, Crown, Medal, Search, Trophy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatPeriod } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { Avatar } from '@/components/layout/Avatar';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';

const MEDAL = ['text-sun-600 bg-sun-100', 'text-slate-500 bg-slate-100', 'text-coral-600 bg-coral-100'];

export default function Leaderboard() {
  const q = useGameQuery('getLeaderboard', [], { staleTime: 60_000 });
  const rewards = useGameQuery('getRewards');
  if (q.isLoading) return <PageLoading rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  return (
    <div className="space-y-5">
      <PageHeader title="Monthly leaderboard" eyebrow={rewards.data ? formatPeriod(rewards.data.currentPeriod) : undefined}
        subtitle="Ranked by verified activity points earned this month. Points come from playing — never from purchases — and everyone has the same daily limit." />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-card">
        <p className="text-sm text-ink-soft">Tap a player to visit their profile and see their collection.</p>
        <LinkButton to="/players" size="sm" variant="outline" icon={<Search className="h-4 w-4" />}>Find players</LinkButton>
      </div>
      <Card>
        <CardBody className="!p-3 sm:!p-5">
          {rows.length === 0 ? <EmptyState icon={<Trophy className="h-7 w-7" />} title="Nobody on the board yet" body="Check in, care for an animal or finish a quest to get on the board." /> : (
            <ol className="space-y-2">
              {rows.map((r) => (
                <li key={r.playerId} aria-current={r.isMe ? 'true' : undefined}>
                  <Link to={r.isMe ? '/profile' : `/players/${r.playerId}`} aria-label={r.isMe ? `Rank ${r.rank}: you` : `Rank ${r.rank}: visit ${r.displayName}'s profile`}
                    className={cn('flex items-center gap-3 rounded-2xl p-3 ring-1 transition hover:shadow-card sm:gap-4', r.isMe ? 'bg-leaf-50 ring-leaf-300' : 'bg-white ring-ink/8 hover:ring-leaf-300')}>
                    <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full font-display text-lg font-bold', r.rank <= 3 ? MEDAL[r.rank - 1] : 'bg-slate-50 text-ink-mute')}>{r.rank <= 3 ? <Medal className="h-5 w-5" aria-label={`Rank ${r.rank}`} /> : r.rank}</span>
                    <Avatar animalId={r.avatarAnimalId} name={r.displayName} size={44} plus={r.plus} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display font-semibold"><span className="truncate">{r.displayName}</span>{r.isMe && <Badge tone="leaf">You</Badge>}{r.plus && <Badge tone="lilac">Plus</Badge>}</p>
                      <p className="truncate text-xs text-ink-mute">{r.title} · Level {r.level}</p>
                    </div>
                    <div className="text-right"><p className="font-display text-xl font-bold tabular-nums">{r.points}</p><p className="text-xs text-ink-mute">points</p></div>
                    <ChevronRight className="hidden h-5 w-5 shrink-0 text-ink-mute sm:block" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
      <p className="flex items-start gap-2 text-sm text-ink-mute"><Crown className="mt-0.5 h-4 w-4 shrink-0" />Your rank does not set a reward amount. If a monthly pool is funded, shares follow verified points and the published formula on the Rewards page.</p>
    </div>
  );
}
