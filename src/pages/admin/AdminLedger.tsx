import { useMemo, useState } from 'react';
import { ReceiptText, Search, Undo2 } from 'lucide-react';
import { api } from '@/api';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { formatLedgerAmount, LedgerTable } from '@/components/game/LedgerTable';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import type { LedgerEntry, WalletKind } from '@/types';

export default function AdminLedger() {
  const [wallet, setWallet] = useState<WalletKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(100);
  const q = useGameQuery('adminListLedger', [{ wallet, search: search.trim() || undefined, limit }]);
  const players = useGameQuery('adminListPlayers');
  const names = useMemo(() => new Map((players.data ?? []).map((p) => [p.id, p.displayName])), [players.data]);
  const [target, setTarget] = useState<LedgerEntry | null>(null);
  const reverse = useKeyedMutation(({ id, reason }: { id: string; reason: string }, key) => api.adminReverseEntry(id, reason, key), { success: 'Reversal posted. The original entry is unchanged.', onSuccess: () => setTarget(null) });

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-ink-soft">The ledger is append-only: entries can’t be edited or deleted. To correct a mistake, post a <strong>reversal</strong> — a new entry that points at the original and cancels it out.</p>
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-mute" />
          <Input aria-label="Search the ledger" className="!pl-11" placeholder="Search reference or reason" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select aria-label="Wallet" className="!w-auto" value={wallet} onChange={(e) => setWallet(e.target.value as WalletKind | 'all')}>
          <option value="all">All wallets</option><option value="coins">Game Coins</option><option value="reward">Reward Balance</option>
        </Select>
      </div>
      <Card><CardBody className="!p-3 sm:!p-5">
        {q.isLoading ? <Skeleton className="h-64 rounded-xl" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
          <EmptyState icon={<ReceiptText className="h-7 w-7" />} title="No matching entries" body="Change the search or wallet filter." />
        ) : (
          <>
            <LedgerTable entries={q.data} showPlayer={(e) => <span>{names.get(e.playerId) ?? e.playerId}<span className="block text-[0.7rem] text-ink-mute">by {e.createdBy}</span></span>}
              action={(e) => e.effectiveStatus === 'posted' && !e.reversesId ? <Button size="sm" variant="ghost" icon={<Undo2 className="h-4 w-4" />} onClick={() => setTarget(e)}>Reverse</Button> : null} />
            {q.data.length >= limit && <Button variant="outline" block className="mt-3" onClick={() => setLimit((n) => n + 100)}>Load more</Button>}
          </>
        )}
      </CardBody></Card>
      <ReasonDialog open={!!target} title="Reverse this entry" confirmLabel="Post reversal" danger pending={reverse.isPending} onClose={() => setTarget(null)} onConfirm={(reason) => target && reverse.mutate({ id: target.id, reason })}
        intro={target && <>This posts a new entry that cancels <strong className="font-mono">{target.txRef}</strong> ({formatLedgerAmount(target)}: {target.reason}). The original stays in the ledger, marked as reversed.</>} />
    </div>
  );
}
