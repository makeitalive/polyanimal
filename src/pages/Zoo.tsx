import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, PawPrint, RotateCcw, Sparkles, Trees, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DECOR_PACKS } from '@/config/cosmetics';
import { useGameQuery } from '@/hooks/useGame';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { RarityBadge } from '@/components/animals/AnimalBits';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';
import { ZooView } from '@/components/zoo/ZooView';
import { LinkButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';
import type { CollectionEntry } from '@/types';

const SKY = ['#b4def8', '#d3edfc', '#eef8ff', '#c6e5fa'];
const HIDDEN_KEY = 'paw-zoo-hidden-packs';

/** Which decoration packs the player has switched off in their zoo. A view preference, kept on this device. */
function useHiddenPacks(): [string[], (id: string) => void] {
  const [hidden, setHidden] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[]; } catch { return []; }
  });
  const toggle = useCallback((id: string) => {
    setHidden((h) => {
      const next = h.includes(id) ? h.filter((x) => x !== id) : [...h, id];
      try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(next)); } catch { /* private mode: the choice just won't persist */ }
      return next;
    });
  }, []);
  return [hidden, toggle];
}

const Thumb = () => <span className="skeleton block h-full w-full rounded-full opacity-70" aria-hidden="true" />;

type Owned = CollectionEntry & { owned: NonNullable<CollectionEntry['owned']> };

/** Shown instead of the 3-D view when the device can't draw it. */
function StillResidents({ owned }: { owned: Owned[] }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto p-5 text-center">
      <p className="max-w-sm text-sm font-semibold text-ink-soft">The live 3-D zoo isn’t available on this device, but your animals are all here.</p>
      <ul className="grid w-full max-w-xl grid-cols-3 gap-3 sm:grid-cols-5">
        {owned.map((e) => (
          <li key={e.def.id} className="rounded-2xl bg-white/90 p-2 shadow-card">
            <AnimalImage def={e.def} />
            <p className="truncate text-xs font-extrabold">{e.def.name}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Zoo() {
  const coll = useGameQuery('listCollection');
  const inv = useGameQuery('getInventory');
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, string>>({});
  const [resetKey, setResetKey] = useState(0);
  // The list thumbnails are drawn by a second WebGL renderer. Hold them back until the zoo itself is up
  // so the two don't fight for a phone's graphics chip while the scene is loading.
  const [sceneReady, setSceneReady] = useState(false);
  const onReady = useCallback(() => setSceneReady(true), []);
  const [hidden, toggleHidden] = useHiddenPacks();
  const onStatus = useCallback((id: string, label: string) => setStatus((s) => (s[id] === label ? s : { ...s, [id]: label })), []);

  const entries = coll.data;
  const owned = useMemo(() => (entries ?? []).filter((e): e is Owned => !!e.owned), [entries]);
  const missing = (entries?.length ?? 0) - owned.length;
  const animals = useMemo(() => owned.filter((e) => e.def.model).map((e) => ({ def: e.def, level: e.owned.level })), [owned]);
  const ownedPacks = inv.data?.decor;
  const packs = useMemo(() => DECOR_PACKS.filter((p) => ownedPacks?.includes(p.id) && !hidden.includes(p.id)), [ownedPacks, hidden]);

  if (coll.isLoading || inv.isLoading) return <PageLoading rows={1} />;
  if (coll.isError) return <ErrorState error={coll.error} onRetry={() => coll.refetch()} />;
  if (inv.isError) return <ErrorState error={inv.error} onRetry={() => inv.refetch()} />;

  if (owned.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader title="My Zoo" subtitle="Every animal you collect comes to live here." />
        <EmptyState icon={<Trees className="h-7 w-7" />} title="Your zoo is empty" body="Choose your first animal on the home page and it will move in right away."
          action={<LinkButton to="/">Choose an animal</LinkButton>} />
      </div>
    );
  }

  const sel = owned.find((e) => e.def.id === selected) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Zoo"
        subtitle={`${owned.length} ${owned.length === 1 ? 'animal lives' : 'animals live'} here. Drag to look around, pinch or scroll to zoom, and tap an animal to say hello.`}
        action={<LinkButton to="/shop" variant="soft" size="sm" icon={<Sparkles className="h-4 w-4" />}>Decorations</LinkButton>}
      />

      <Card className="relative overflow-hidden">
        <div className="relative h-[min(70dvh,720px)] min-h-[26rem] w-full">
          <PolyBackdrop colors={SKY} seed="zoo-sky" cols={12} rows={8} className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-0">
            <ZooView
              animals={animals}
              packs={packs}
              selectedId={selected}
              onSelect={setSelected}
              onStatus={onStatus}
              resetSignal={resetKey}
              onReady={onReady}
              fallback={<StillResidents owned={owned} />}
            />
          </div>

          <button type="button" onClick={() => setResetKey((k) => k + 1)} aria-label="Reset view"
            className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-ink-soft shadow-card backdrop-blur transition hover:bg-white">
            <RotateCcw className="h-5 w-5" />
          </button>

          {sel && (
            <div className="absolute inset-x-3 bottom-3 animate-rise rounded-2xl bg-white/95 p-3 shadow-pop backdrop-blur sm:right-auto sm:w-80" role="region" aria-label={`${sel.def.name} details`} data-rarity={sel.def.rarity}>
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0">{sceneReady ? <AnimalImage def={sel.def} /> : <Thumb />}</div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-lg font-semibold leading-tight">{sel.def.name}</h2>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-ink-mute">
                    <span>Level {sel.owned.level}</span><RarityBadge rarity={sel.def.rarity} />
                  </div>
                  <p className="text-sm font-semibold text-leaf-700" aria-live="polite">{status[sel.def.id] ?? '…'}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center self-start rounded-full text-ink-mute hover:bg-leaf-100"><X className="h-5 w-5" /></button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <LinkButton to={`/collection/${sel.def.id}`} size="sm" variant="soft" icon={<PawPrint className="h-4 w-4" />}>Visit</LinkButton>
                <LinkButton to="/play?tab=care" size="sm" icon={<Check className="h-4 w-4" />}>Care for</LinkButton>
              </div>
            </div>
          )}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Residents" icon={<PawPrint className="h-5 w-5" />} subtitle="Tap one to find it in the zoo" />
          <CardBody className="pt-3">
            <ul className="space-y-1.5">
              {owned.map((e) => (
                <li key={e.def.id}>
                  <button type="button" aria-pressed={selected === e.def.id} onClick={() => setSelected(e.def.id)} data-rarity={e.def.rarity}
                    className={cn('flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left ring-1 transition', selected === e.def.id ? 'bg-leaf-100 ring-leaf-300' : 'bg-white ring-ink/6 hover:bg-leaf-50')}>
                    <span className="h-11 w-11 shrink-0">{sceneReady ? <AnimalImage def={e.def} /> : <Thumb />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display font-semibold leading-tight">{e.def.name}</span>
                      <span className="block truncate text-xs font-bold text-ink-mute">Level {e.owned.level}{e.def.model ? ` · ${status[e.def.id] ?? 'Arriving…'}` : ' · resting indoors'}</span>
                    </span>
                    <RarityBadge rarity={e.def.rarity} showStars={false} />
                  </button>
                </li>
              ))}
            </ul>
            {missing > 0 && (
              <p className="mt-3 rounded-xl bg-leaf-50 px-3 py-2.5 text-sm text-ink-soft">
                {missing} more {missing === 1 ? 'animal is' : 'animals are'} waiting to move in. <Link to="/collection" className="font-bold text-leaf-700 underline">See the collection</Link>
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Habitat decorations" icon={<Trees className="h-5 w-5" />} subtitle="Packs you own appear in the zoo" />
          <CardBody className="pt-3">
            <ul className="space-y-1.5">
              {DECOR_PACKS.map((p) => {
                const has = !!ownedPacks?.includes(p.id);
                const on = has && !hidden.includes(p.id);
                return (
                  <li key={p.id} className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5 ring-1', has ? 'bg-white ring-ink/6' : 'bg-slate-50 ring-slate-200')}>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate font-display font-semibold leading-tight', !has && 'text-ink-mute')}>{p.name}</span>
                      <span className="block text-xs text-ink-mute">{p.description}</span>
                    </span>
                    {has ? (
                      <button type="button" role="switch" aria-checked={on} aria-label={`Show ${p.name}`} onClick={() => toggleHidden(p.id)}
                        className={cn('relative h-7 w-12 shrink-0 rounded-full transition', on ? 'bg-leaf-500' : 'bg-slate-300')}>
                        <span className={cn('absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform', on && 'translate-x-5')} />
                      </button>
                    ) : (
                      <Link to="/shop" className="shrink-0 text-sm font-bold text-leaf-700 underline">In the Shop</Link>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-ink-mute">Decorating is just for fun. It doesn’t change your activity points or rewards.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
