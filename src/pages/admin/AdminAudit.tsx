import { useMemo, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { formatDateTime, titleCase } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';

export default function AdminAudit() {
  const q = useGameQuery('adminListAudit');
  const [search, setSearch] = useState('');
  const rows = useMemo(() => {
    const t = search.trim().toLowerCase();
    return (q.data ?? []).filter((r) => !t || `${r.actor} ${r.action} ${r.target} ${r.detail}`.toLowerCase().includes(t));
  }, [q.data, search]);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-ink-soft">Every admin action is recorded here with who did it, when, and why. The log is append-only.</p>
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-mute" />
        <Input aria-label="Search the audit log" className="!pl-11" placeholder="Search actions, targets, reasons" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {q.isLoading ? <Skeleton className="h-64 rounded-card" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !rows.length ? (
        <EmptyState icon={<ScrollText className="h-7 w-7" />} title="Nothing logged" body={search ? 'No entries match your search.' : 'Admin actions will appear here.'} />
      ) : (
        <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
          {rows.slice(0, 200).map((a) => (
            <li key={a.id} className="space-y-0.5 px-4 py-3">
              <p className="font-bold">{titleCase(a.action)} <span className="font-normal text-ink-soft">· {a.target}</span></p>
              {a.detail && <p className="text-sm text-ink-soft">{a.detail}</p>}
              <p className="text-xs text-ink-mute">{formatDateTime(a.at)} · {a.actor}</p>
            </li>
          ))}
        </ul></Card>
      )}
    </div>
  );
}
