import { useState } from 'react';
import { BadgeCheck, Ban, Coins as CoinsIcon, RotateCcw, Search, UserCheck, Users } from 'lucide-react';
import { api } from '@/api';
import { formatPeso, timeAgo } from '@/lib/format';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { Avatar } from '@/components/layout/Avatar';
import { Badge, DemoTag } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import type { AdminPlayerRow } from '@/types';

type Action = { kind: 'suspend' | 'reactivate' | 'verify' | 'unverify' | 'coins'; player: AdminPlayerRow };

export default function AdminPlayers() {
  const [search, setSearch] = useState('');
  const q = useGameQuery('adminListPlayers', [search.trim() || undefined]);
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState('');

  const status = useKeyedMutation(({ id, s, reason }: { id: string; s: 'active' | 'suspended'; reason: string }) => api.adminSetPlayerStatus(id, s, reason), { success: 'Player updated.', onSuccess: () => setAction(null) });
  const verified = useKeyedMutation(({ id, v, reason }: { id: string; v: boolean; reason: string }) => api.adminSetPlayerVerified(id, v, reason), { success: 'Verification updated.', onSuccess: () => setAction(null) });
  const adjust = useKeyedMutation(({ id, n, reason }: { id: string; n: number; reason: string }, key) => api.adminAdjustCoins(id, n, reason, key), { success: 'Game Coins adjusted. A ledger entry was added.', onSuccess: () => { setAction(null); setAmount(''); } });

  const n = Number(amount);
  const amountErr = amount === '' ? null : !Number.isInteger(n) || n === 0 ? 'Enter a whole number, e.g. 250 or -100.' : Math.abs(n) > 100_000 ? 'That is too large for one adjustment.' : null;
  const pending = status.isPending || verified.isPending || adjust.isPending;

  const confirm = (reason: string) => {
    if (!action) return;
    const id = action.player.id;
    if (action.kind === 'suspend' || action.kind === 'reactivate') status.mutate({ id, s: action.kind === 'suspend' ? 'suspended' : 'active', reason });
    else if (action.kind === 'verify' || action.kind === 'unverify') verified.mutate({ id, v: action.kind === 'verify', reason });
    else if (!amountErr && n) adjust.mutate({ id, n, reason });
  };
  const TITLES: Record<Action['kind'], string> = { suspend: 'Suspend player', reactivate: 'Reactivate player', verify: 'Verify player', unverify: 'Remove verification', coins: 'Adjust Game Coins' };

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-mute" />
        <Input aria-label="Search players" className="!pl-11" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {q.isLoading ? <Skeleton className="h-64 rounded-card" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <EmptyState icon={<Users className="h-7 w-7" />} title="No players found" body={search ? 'Try a different name or email.' : 'Players appear here once they sign up.'} />
      ) : (
        <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
          {q.data.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <Avatar animalId={p.avatarAnimalId} name={p.displayName} size={44} plus={p.plus} />
              <div className="min-w-[10rem] flex-1">
                <p className="flex flex-wrap items-center gap-2 font-display font-semibold">{p.displayName}{p.isDemo && <DemoTag />}{p.status === 'suspended' && <Badge tone="red">Suspended</Badge>}{p.verified && <Badge tone="leaf" icon={<BadgeCheck className="h-3 w-3" />}>Verified</Badge>}{!p.verified && p.verificationRequested && <Badge tone="sun">Verification requested</Badge>}{p.plus && <Badge tone="lilac">Plus</Badge>}</p>
                <p className="truncate text-xs text-ink-mute">{p.email ?? 'no email'} · last active {p.lastActiveAt ? timeAgo(p.lastActiveAt) : 'never'}</p>
              </div>
              <dl className="grid grid-cols-4 gap-x-5 text-right text-sm">
                {[['Level', p.level], ['Coins', p.coins.toLocaleString('en-PH')], ['Points', p.pointsThisPeriod], ['Reward', formatPeso(p.rewardAvailableCentavos)]].map(([k, v]) => <div key={k as string}><dt className="text-[0.65rem] font-extrabold uppercase text-ink-mute">{k}</dt><dd className="font-display font-bold tabular-nums">{v}</dd></div>)}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" icon={<CoinsIcon className="h-4 w-4" />} onClick={() => setAction({ kind: 'coins', player: p })}>Coins</Button>
                <Button size="sm" variant="outline" icon={p.verified ? <RotateCcw className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />} onClick={() => setAction({ kind: p.verified ? 'unverify' : 'verify', player: p })}>{p.verified ? 'Unverify' : 'Verify'}</Button>
                <Button size="sm" variant={p.status === 'suspended' ? 'soft' : 'ghost'} icon={<Ban className="h-4 w-4" />} onClick={() => setAction({ kind: p.status === 'suspended' ? 'reactivate' : 'suspend', player: p })}>{p.status === 'suspended' ? 'Reactivate' : 'Suspend'}</Button>
              </div>
            </li>
          ))}
        </ul></Card>
      )}
      <ReasonDialog open={!!action} title={action ? `${TITLES[action.kind]} · ${action.player.displayName}` : ''} confirmLabel={action?.kind === 'coins' ? 'Post adjustment' : 'Confirm'} danger={action?.kind === 'suspend'} pending={pending}
        onClose={() => { setAction(null); setAmount(''); }} onConfirm={confirm}
        intro={action?.kind === 'coins' ? 'Adds a new entry to the Game Coin ledger. Existing entries are never edited. Use a negative number to remove coins.' : undefined}>
        {action?.kind === 'coins' && <Field label="Amount (Game Coins)" error={amountErr}>{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9-]/g, ''))} placeholder="e.g. 250 or -100" aria-invalid={!!amountErr} />}</Field>}
      </ReasonDialog>
    </div>
  );
}
