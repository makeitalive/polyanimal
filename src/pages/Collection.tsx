import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PawPrint, Search, SlidersHorizontal } from 'lucide-react';
import { RARITIES, rarityRank } from '@/config/rarity';
import { RARITY_BY_ID } from '@/config/rarity';
import { useGameQuery } from '@/hooks/useGame';
import { AnimalCard } from '@/components/animals/AnimalCard';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { ProgressBar } from '@/components/ui/Progress';
import { PageHeader } from '@/components/ui/PageHeader';
import { Chip, Tabs } from '@/components/ui/Tabs';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import type { Habitat, Rarity } from '@/types';

type Show = 'all' | 'owned' | 'missing';
type Sort = 'rarity' | 'name' | 'level' | 'price';

export default function Collection() {
  const q = useGameQuery('listCollection');
  const dash = useGameQuery('getDashboard');
  const [show, setShow] = useState<Show>('all');
  const [rarity, setRarity] = useState<Rarity | 'all'>('all');
  const [habitat, setHabitat] = useState<Habitat | 'all'>('all');
  const [sort, setSort] = useState<Sort>('rarity');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const list = (q.data ?? []).filter((e) => {
      if (show === 'owned' && !e.owned) return false;
      if (show === 'missing' && e.owned) return false;
      if (rarity !== 'all' && e.def.rarity !== rarity) return false;
      if (habitat !== 'all' && e.def.habitat !== habitat) return false;
      const s = search.trim().toLowerCase();
      return !s || e.def.name.toLowerCase().includes(s) || e.def.species.toLowerCase().includes(s) || e.def.title.toLowerCase().includes(s);
    });
    return list.sort((a, b) => {
      if (sort === 'name') return a.def.name.localeCompare(b.def.name);
      if (sort === 'level') return (b.owned?.level ?? 0) - (a.owned?.level ?? 0) || rarityRank(b.def.rarity) - rarityRank(a.def.rarity);
      if (sort === 'price') return a.def.acquisition.coinPrice - b.def.acquisition.coinPrice;
      return rarityRank(b.def.rarity) - rarityRank(a.def.rarity) || a.def.name.localeCompare(b.def.name);
    });
  }, [q.data, show, rarity, habitat, sort, search]);

  const owned = (q.data ?? []).filter((e) => e.owned);
  const total = (q.data ?? []).filter((e) => e.def.active).length || 1;
  const filtered = show !== 'all' || rarity !== 'all' || habitat !== 'all' || search.trim() !== '';
  const reset = () => { setShow('all'); setRarity('all'); setHabitat('all'); setSearch(''); };

  return (
    <div className="space-y-5">
      <PageHeader title="Collection" subtitle="Every animal in the zoo. Collect them by playing — optional purchases are a shortcut, never a requirement." />

      <Card>
        <CardBody className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between"><p className="font-display text-xl font-semibold">{owned.length} of {total} collected</p><p className="text-sm font-bold text-ink-mute">Collection score {dash.data?.collectionScore ?? '…'}</p></div>
            <ProgressBar value={owned.length / total} label="Collection progress" className="h-3.5" />
            <p className="mt-2 text-xs text-ink-mute">Collection score is a display number that celebrates your progress. It is not a cash value.</p>
          </div>
          <ul className="flex flex-wrap gap-1.5 sm:max-w-xs sm:justify-end" aria-label="Collected by rarity">
            {RARITIES.map((r) => {
              const have = owned.filter((e) => e.def.rarity === r.id).length;
              const all = (q.data ?? []).filter((e) => e.def.rarity === r.id).length;
              return <li key={r.id} data-rarity={r.id} className="rounded-full bg-(--rar-soft) px-2.5 py-1 text-xs font-extrabold text-(--rar-ink)">{r.label} {have}/{all}</li>;
            })}
          </ul>
        </CardBody>
      </Card>

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs<Show> label="Show" value={show} onChange={setShow} items={[{ id: 'all', label: 'All' }, { id: 'owned', label: 'Collected' }, { id: 'missing', label: 'Not yet' }]} />
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-mute" aria-hidden="true" />
            <Input aria-label="Search animals" placeholder="Search animals…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-ink-mute" aria-hidden="true" />
          <Chip active={rarity === 'all'} onClick={() => setRarity('all')}>All rarities</Chip>
          {RARITIES.map((r) => <Chip key={r.id} active={rarity === r.id} onClick={() => setRarity(r.id)}>{RARITY_BY_ID[r.id].label}</Chip>)}
          <div className="ml-auto flex gap-2">
            <Field label={<span className="sr-only">Habitat</span>} className="w-36">{(id) => (
              <Select id={id} value={habitat} onChange={(e) => setHabitat(e.target.value as Habitat | 'all')}>
                <option value="all">All habitats</option><option value="savanna">Savanna</option><option value="forest">Forest</option><option value="polar">Polar</option><option value="wetland">Wetland</option>
              </Select>)}
            </Field>
            <Field label={<span className="sr-only">Sort</span>} className="w-36">{(id) => (
              <Select id={id} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="rarity">Rarest first</option><option value="name">Name</option><option value="level">Highest level</option><option value="price">Lowest price</option>
              </Select>)}
            </Field>
          </div>
        </div>
      </div>

      {q.isLoading && <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-card" />)}</div>}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && rows.length === 0 && (
        <EmptyState icon={<PawPrint className="h-7 w-7" />} title={filtered ? 'No animals match these filters' : 'No animals yet'} body={filtered ? 'Try a different rarity, habitat or search.' : 'Pick a starter animal on the home page to begin your collection.'}
          action={filtered ? <Button variant="soft" onClick={reset}>Clear filters</Button> : <Link to="/" className="font-bold text-leaf-700 underline">Go home</Link>} />
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        {rows.map((e, i) => <div key={e.def.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}><AnimalCard entry={e} featured={dash.data?.profile.featuredAnimalId === e.def.id} /></div>)}
      </div>
    </div>
  );
}
