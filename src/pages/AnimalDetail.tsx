import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Crown, Heart, Lightbulb, Lock, Palette, Rotate3d, Scissors, Sparkles, Star, Utensils, Gamepad2 } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { formatPeso } from '@/lib/format';
import { COSMETICS, COSMETIC_BY_ID, DECOR_PACKS, DEFAULT_DISPLAY } from '@/config/cosmetics';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimalStage } from '@/components/animals/AnimalStage';
import { AnimalViewer } from '@/components/animals/AnimalViewer';
import { RarityBadge, StatBars } from '@/components/animals/AnimalBits';
import { Coins } from '@/components/game/Money';
import { CosmeticSwatch } from '@/components/game/CosmeticSwatch';
import { PurchaseDialog } from '@/components/game/PurchaseDialog';
import { useFx } from '@/components/game/RewardFx';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Notice';
import { ProgressBar } from '@/components/ui/Progress';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import type { AnimalDisplay, CareType, CosmeticSlot } from '@/types';
import { GrantThumb } from '@/components/game/GrantPreview';

const CARE: { type: CareType; label: string; icon: typeof Heart; verb: string }[] = [
  { type: 'feed', label: 'Feed', icon: Utensils, verb: 'Fed' },
  { type: 'play', label: 'Play', icon: Gamepad2, verb: 'Played' },
  { type: 'groom', label: 'Groom', icon: Scissors, verb: 'Groomed' },
];

const SLOT_LABEL: Record<CosmeticSlot | 'decor', string> = { backdrop: 'Backdrop', frame: 'Frame', pedestal: 'Pedestal', effect: 'Effect', decor: 'Habitat' };

export default function AnimalDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const fx = useFx();
  const toast = useToast();
  const q = useGameQuery('getAnimal', [id]);
  const inv = useGameQuery('getInventory');
  const status = useGameQuery('getActivityStatus');
  const profile = useGameQuery('getProfile');
  const products = useGameQuery('listProducts');
  const wallet = useGameQuery('getWallet');

  const [clipId, setClipId] = useState('idle');
  const [slot, setSlot] = useState<CosmeticSlot | 'decor'>('backdrop');
  const [override, setOverride] = useState<Partial<AnimalDisplay>>({});
  const [confirmCoins, setConfirmCoins] = useState(false);
  const [pesoOpen, setPesoOpen] = useState(false);
  const clipTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => { setClipId('idle'); setOverride({}); }, [id]);
  useEffect(() => () => clearTimeout(clipTimer.current), []);
  useEffect(() => { setOverride({}); }, [q.data?.owned?.display]);

  const care = useKeyedMutation((type: CareType, key) => api.careForAnimal(id, type, key), {
    success: (r) => r.message,
    onSuccess: (r, type) => {
      fx.celebrate(r);
      const wanted = q.data?.def.careClips[type];
      if (wanted) {
        setClipId(wanted);
        clearTimeout(clipTimer.current);
        clipTimer.current = setTimeout(() => setClipId('idle'), 3200);
      }
    },
  });
  const collect = useKeyedMutation((_: void, key) => api.acquireAnimalWithCoins(id, key), {
    success: (e) => `${e.def.name} joined your collection!`,
    onSuccess: () => { fx.confetti(); setConfirmCoins(false); },
    onError: () => setConfirmCoins(false),
  });
  const customize = useMutation({
    mutationFn: (patch: Partial<AnimalDisplay>) => api.setAnimalDisplay(id, patch),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e: Error) => { setOverride({}); toast.error(e.message); },
  });
  const feature = useKeyedMutation((_: void) => api.setFeaturedAnimal(id), { success: 'Set as your featured animal' });
  const avatar = useKeyedMutation((_: void) => api.updateProfile({ avatarAnimalId: id }), { success: 'Profile picture updated' });

  if (q.isLoading) return <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="aspect-[4/3] rounded-card" /><Skeleton className="h-96 rounded-card" /></div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} title="We couldn't find that animal" />;
  const e = q.data!;
  const { def, owned } = e;
  const display: AnimalDisplay = { ...(owned?.display ?? DEFAULT_DISPLAY), ...override };
  const plus = profile.data?.plus ?? false;
  const ownedCos = new Set(inv.data?.cosmetics ?? []);
  const ownedDecor = new Set(inv.data?.decor ?? []);
  const careDone = status.data?.care[id] ?? {};
  const peso = products.data?.find((p) => p.id === e.pesoProductId) ?? null;
  const coins = wallet.data?.coins ?? 0;
  const need = def.acquisition.coinPrice - coins;

  const setDisplay = (patch: Partial<AnimalDisplay>) => {
    setOverride((o) => ({ ...o, ...patch }));
    customize.mutate(patch);
  };
  const canUse = (cid: string) => { const c = COSMETIC_BY_ID[cid]; return !!c && (c.free || ownedCos.has(cid) || (c.plusOnly && plus)); };

  const cosmeticOptions = COSMETICS.filter((c) => c.slot === slot);

  return (
    <div className="space-y-5" data-rarity={def.rarity}>
      <Link to="/collection" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-leaf-700"><ArrowLeft className="h-4 w-4" />Collection</Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-2.5">
            <AnimalStage def={def} display={display} owned={!!owned} innerClassName="aspect-[4/3] sm:aspect-[16/12]" rounded="rounded-[1.4rem]">
              <div className="absolute inset-0"><AnimalViewer def={def} display={display} clipId={clipId} /></div>
              <div className="absolute left-3 top-3"><RarityBadge rarity={def.rarity} /></div>
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-xs font-bold text-ink-soft backdrop-blur"><Rotate3d className="h-3.5 w-3.5" />Drag to look around</span>
              {!owned && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-xs font-extrabold text-ink-soft"><Lock className="h-3.5 w-3.5" />Not collected yet</span>}
            </AnimalStage>
            <div className="scrollbar-none flex gap-2 overflow-x-auto px-1.5 pb-1 pt-3" role="group" aria-label="Animations">
              {def.clips.map((c) => (
                <button key={c.id} type="button" onClick={() => setClipId(c.id)} aria-pressed={clipId === c.id}
                  className={cn('min-h-9 shrink-0 rounded-full px-4 text-sm font-bold transition', clipId === c.id ? 'bg-leaf-500 text-white' : 'bg-leaf-100 text-leaf-800 hover:bg-leaf-200')}>{c.label}</button>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="font-display text-4xl font-bold leading-tight">{def.name}</h1>
                  <p className="font-semibold text-ink-soft">{def.title} · <span className="text-ink-mute">{def.species}</span></p>
                </div>
                <div className="flex flex-wrap gap-1.5"><Badge tone="sky" className="capitalize">{def.habitat}</Badge>{owned && <Badge tone="leaf" icon={<Check className="h-3 w-3" />}>Collected</Badge>}</div>
              </div>
              <p className="text-ink-soft">{def.description}</p>
              <p className="flex gap-2 rounded-2xl bg-sun-50 p-3 text-sm text-ink-soft"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-sun-600" /><span><strong className="text-ink">Did you know?</strong> {def.funFact}</span></p>
              {owned && (
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between"><p className="font-display text-lg font-semibold">Level {owned.level}</p><p className="text-sm font-bold tabular-nums text-ink-mute">{e.xpForNext ? `${e.xpIntoLevel} / ${e.xpForNext} XP` : 'Max level'}</p></div>
                  <ProgressBar value={e.xpForNext ? e.xpIntoLevel / e.xpForNext : 1} tone="lilac" label="Animal experience" />
                </div>
              )}
              <div><h2 className="mb-2.5 font-display text-lg font-semibold">Stats{owned ? '' : ' (level 1)'}</h2><StatBars stats={e.stats} /></div>
            </CardBody>
          </Card>

          {owned ? (
            <>
              <Card>
                <CardHeader title={`Care for ${def.name}`} icon={<Heart className="h-5 w-5" />} subtitle="Once a day each. Earns Game Coins and XP." />
                <CardBody className="grid grid-cols-3 gap-2.5">
                  {CARE.map((c) => {
                    const done = !!careDone[c.type];
                    return (
                      <Button key={c.type} variant={done ? 'soft' : 'primary'} disabled={done} loading={care.isPending && care.variables === c.type} onClick={() => care.mutate(c.type)} className="h-auto flex-col gap-1 py-3" aria-label={done ? `${c.label}: done today` : c.label}>
                        {done ? <Check className="h-6 w-6" /> : <c.icon className="h-6 w-6" />}<span className="text-sm">{done ? 'Done' : c.label}</span>
                      </Button>
                    );
                  })}
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Customise display" icon={<Palette className="h-5 w-5" />} subtitle="Changes how this animal is shown. The animal itself is never altered." />
                <CardBody className="space-y-4">
                  <Tabs<CosmeticSlot | 'decor'> label="Customisation" value={slot} onChange={setSlot} items={(['backdrop', 'frame', 'pedestal', 'effect', 'decor'] as const).map((s) => ({ id: s, label: SLOT_LABEL[s] }))} />
                  {slot !== 'decor' ? (
                    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                      {slot === 'effect' && (
                        <li><button type="button" onClick={() => setDisplay({ effect: null })} aria-pressed={display.effect === null} className={cn('w-full rounded-2xl p-1.5 text-center ring-2 transition', display.effect === null ? 'ring-leaf-500' : 'ring-transparent hover:ring-leaf-200')}>
                          <div className="grid aspect-square place-items-center rounded-2xl bg-slate-100 text-sm font-bold text-ink-mute">None</div><p className="mt-1 text-xs font-bold">No effect</p></button></li>
                      )}
                      {cosmeticOptions.map((c) => {
                        const usable = canUse(c.id);
                        const current = display[slot as keyof AnimalDisplay] === c.id;
                        return (
                          <li key={c.id}>
                            <button type="button" disabled={!usable} onClick={() => setDisplay({ [slot]: c.id } as Partial<AnimalDisplay>)} aria-pressed={current} title={c.description}
                              className={cn('relative w-full rounded-2xl p-1.5 text-center ring-2 transition', current ? 'ring-leaf-500' : 'ring-transparent', usable ? 'hover:ring-leaf-200' : 'cursor-not-allowed')}>
                              <div className={cn('relative', !usable && 'opacity-60')}><CosmeticSwatch cosmetic={c} />
                                {!usable && <span className="absolute inset-0 grid place-items-center"><span className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-ink-soft shadow">{c.plusOnly ? <Crown className="h-4 w-4" /> : <Lock className="h-4 w-4" />}</span></span>}
                                {current && <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-leaf-500 text-white"><Check className="h-4 w-4" /></span>}
                              </div>
                              <p className="mt-1 truncate text-xs font-bold">{c.name}</p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <ul className="space-y-2.5">
                      {DECOR_PACKS.map((p) => {
                        const have = ownedDecor.has(p.id);
                        const on = display.decor.includes(p.id);
                        return (
                          <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-leaf-50/70 p-2.5">
                            <GrantThumb grant={{ kind: 'decor', id: p.id }} className="h-14 w-14 shrink-0" />
                            <div className="min-w-0 flex-1"><p className="truncate font-display font-semibold">{p.name}</p><p className="truncate text-xs text-ink-mute">{p.description}</p></div>
                            {have ? (
                              <Button size="sm" variant={on ? 'primary' : 'outline'} onClick={() => setDisplay({ decor: on ? display.decor.filter((x) => x !== p.id) : [...display.decor, p.id].slice(-2) })}>{on ? 'On' : 'Place'}</Button>
                            ) : (
                              <Link to="/shop?type=decor" className="inline-flex min-h-9 items-center gap-1 rounded-2xl bg-white px-3 text-sm font-bold text-ink-soft ring-1 ring-ink/10"><Lock className="h-3.5 w-3.5" />Shop</Link>
                            )}
                          </li>
                        );
                      })}
                      <li className="text-xs text-ink-mute">Up to two habitat packs can be placed around an animal.</li>
                    </ul>
                  )}
                  {!plus && slot !== 'decor' && cosmeticOptions.some((c) => c.plusOnly) && <p className="text-xs text-ink-mute"><Crown className="mr-1 inline h-3.5 w-3.5 text-lilac-500" />Items marked with a crown are included with the optional <Link to="/membership" className="font-bold text-leaf-700 underline">Explorer Plus</Link> membership.</p>}
                </CardBody>
              </Card>

              <div className="flex flex-wrap gap-2.5">
                <Button variant="soft" icon={<Star className="h-4 w-4" />} loading={feature.isPending} onClick={() => feature.mutate()}>Feature on my home page</Button>
                <Button variant="soft" icon={<Sparkles className="h-4 w-4" />} loading={avatar.isPending} onClick={() => avatar.mutate()}>Use as my profile picture</Button>
              </div>
            </>
          ) : (
            <Card>
              <CardHeader title={`Collect ${def.name}`} icon={<Sparkles className="h-5 w-5" />} subtitle="Play to earn Game Coins — everyone can collect every animal." />
              <CardBody className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl bg-sun-50 p-4">
                  <div><p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">Game Coins</p><Coins amount={def.acquisition.coinPrice} className="text-2xl" iconClassName="h-6 w-6" /></div>
                  <div className="text-right text-sm"><p className="text-ink-mute">You have</p><Coins amount={coins} className="text-lg" /></div>
                </div>
                {!e.unlocked && <p className="rounded-xl bg-slate-100 p-3 text-sm font-bold text-slate-700"><Lock className="mr-1 inline h-4 w-4" />Reach player level {def.acquisition.minPlayerLevel} to collect this animal with Game Coins. You are level {profile.data?.level ?? '…'}.</p>}
                {e.unlocked && need > 0 && <p className="text-sm font-semibold text-ink-soft">You need {need.toLocaleString('en-PH')} more Game Coins. <Link to="/play" className="font-bold text-leaf-700 underline">Earn some in Play</Link>.</p>}
                <Button block size="lg" variant="sun" disabled={!e.unlocked || need > 0} onClick={() => setConfirmCoins(true)}>Collect with Game Coins</Button>
                {peso && (
                  <div className="space-y-2 border-t border-ink/8 pt-4">
                    <p className="text-sm text-ink-soft"><strong>Optional:</strong> skip ahead and get {def.name} right now for {formatPeso(peso.pesoCentavos ?? 0)}. This is a digital item purchase only.</p>
                    <Button block variant="outline" onClick={() => setPesoOpen(true)}>Get now · {formatPeso(peso.pesoCentavos ?? 0)}</Button>
                    <Notice kind="purchase" />
                  </div>
                )}
              </CardBody>
            </Card>
          )}
          {!owned && !peso && <Notice kind="coins" />}
        </div>
      </div>

      <Modal open={confirmCoins} onClose={() => setConfirmCoins(false)} locked={collect.isPending} title={`Collect ${def.name}?`} size="sm"
        footer={<><Button variant="ghost" onClick={() => setConfirmCoins(false)} disabled={collect.isPending}>Not now</Button><Button variant="sun" loading={collect.isPending} onClick={() => collect.mutate()}>Spend <Coins amount={def.acquisition.coinPrice} iconClassName="h-4 w-4" /></Button></>}>
        <div className="space-y-3 text-sm text-ink-soft">
          <p>This will spend <strong><Coins amount={def.acquisition.coinPrice} className="text-sm" iconClassName="h-3.5 w-3.5" /></strong> Game Coins and add {def.name} to your collection.</p>
          <Notice kind="coins" />
        </div>
      </Modal>
      <PurchaseDialog product={pesoOpen ? peso : null} method="pesos" onClose={() => setPesoOpen(false)} />
      {!q.data && <EmptyState title="Animal not found" />}
    </div>
  );
}
