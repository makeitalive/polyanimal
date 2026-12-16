import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { formatPeso } from '@/lib/format';
import { parsePesos } from '@/lib/money';
import { RARITIES } from '@/config/rarity';
import { COSMETICS, DECOR_PACKS } from '@/config/cosmetics';
import { STAT_LABELS } from '@/config/game';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { RarityBadge } from '@/components/animals/AnimalBits';
import { Coins } from '@/components/game/Money';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import type { AnimalDef, Grant, Habitat, ProductDef, ProductType, QuestCadence, QuestDef, QuestMetric, Rarity, StatKey, Stats } from '@/types';

type Tab = 'animals' | 'products' | 'quests';
const STAT_KEYS = Object.keys(STAT_LABELS) as StatKey[];
const HABITATS: Habitat[] = ['savanna', 'forest', 'polar', 'wetland'];
const PRODUCT_TYPES: ProductType[] = ['animal', 'bundle', 'cosmetic', 'cosmetic_bundle', 'decor'];
const CADENCES: QuestCadence[] = ['daily', 'weekly', 'seasonal', 'plus', 'milestone'];
const METRICS: QuestMetric[] = ['checkin', 'checkin_days', 'care_feed', 'care_play', 'care_groom', 'care_any', 'care_days', 'explore', 'animals_owned', 'rare_owned', 'max_animal_level', 'player_level'];
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export default function AdminCatalog() {
  const [tab, setTab] = useState<Tab>('animals');
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-ink-soft">Everything players see comes from this catalog. Changes apply to future play; items players already own are never taken away. Rarity affects presentation and a display-only collection score — never money.</p>
      <Tabs<Tab> label="Catalog" value={tab} onChange={setTab} items={[{ id: 'animals', label: 'Animals' }, { id: 'products', label: 'Marketplace products' }, { id: 'quests', label: 'Quests' }]} />
      {tab === 'animals' ? <Animals /> : tab === 'products' ? <Products /> : <Quests />}
    </div>
  );
}

// ───────────────────────────── Animals ─────────────────────────────
const blankAnimal = (): AnimalDef => ({
  id: '', name: '', species: '', title: '', rarity: 'common', habitat: 'savanna', description: '', funFact: '', model: null, clips: [], careClips: {},
  baseStats: { vitality: 5, agility: 5, charm: 5, curiosity: 5 }, growth: { vitality: 0.5, agility: 0.5, charm: 0.5, curiosity: 0.5 },
  acquisition: { coinPrice: 300, minPlayerLevel: 1 }, active: true,
});

function Animals() {
  const q = useGameQuery('adminListAnimals');
  const [edit, setEdit] = useState<{ def: AnimalDef; isNew: boolean } | null>(null);
  return (
    <>
      <div className="flex justify-end"><Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ def: blankAnimal(), isNew: true })}>Add animal</Button></div>
      {q.isLoading ? <Skeleton className="h-64 rounded-card" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No animals" /> : (
        <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
          {q.data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-4 p-3.5">
              <div className="w-16 shrink-0 rounded-2xl bg-leaf-50 p-1"><AnimalImage def={a} /></div>
              <div className="min-w-[10rem] flex-1">
                <p className="flex flex-wrap items-center gap-2 font-display font-semibold">{a.name}<RarityBadge rarity={a.rarity} />{!a.active && <Badge tone="gray">Hidden</Badge>}{!a.model && !a.image && <Badge tone="sun">Placeholder art</Badge>}</p>
                <p className="text-xs text-ink-mute">{a.id} · {a.habitat} · min level {a.acquisition.minPlayerLevel}</p>
              </div>
              <Coins amount={a.acquisition.coinPrice} iconClassName="h-4 w-4" />
              <Button size="sm" variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit({ def: structuredClone(a), isNew: false })}>Edit</Button>
            </li>
          ))}
        </ul></Card>
      )}
      {edit && <AnimalEditor key={edit.def.id || 'new'} {...edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function AnimalEditor({ def, isNew, onClose }: { def: AnimalDef; isNew: boolean; onClose: () => void }) {
  const [d, setD] = useState(def);
  const [price, setPrice] = useState(String(def.acquisition.coinPrice));
  const [minLevel, setMinLevel] = useState(String(def.acquisition.minPlayerLevel));
  const [base, setBase] = useState<Record<StatKey, string>>(() => Object.fromEntries(STAT_KEYS.map((k) => [k, String(def.baseStats[k])])) as Record<StatKey, string>);
  const [grow, setGrow] = useState<Record<StatKey, string>>(() => Object.fromEntries(STAT_KEYS.map((k) => [k, String(def.growth[k])])) as Record<StatKey, string>);
  const save = useKeyedMutation(() => {
    const toStats = (m: Record<StatKey, string>) => Object.fromEntries(STAT_KEYS.map((k) => [k, num(m[k])])) as Stats;
    return api.adminUpsertAnimal({ ...d, id: d.id.trim(), name: d.name.trim(), model: d.model?.trim() ? d.model.trim() : null, baseStats: toStats(base), growth: toStats(grow), acquisition: { ...d.acquisition, coinPrice: num(price), minPlayerLevel: num(minLevel) } });
  }, { success: 'Animal saved.', onSuccess: onClose });
  const set = <K extends keyof AnimalDef>(k: K, v: AnimalDef[K]) => setD((x) => ({ ...x, [k]: v }));
  const ready = /^[a-z0-9-]{2,40}$/.test(d.id.trim()) && d.name.trim().length >= 2;

  return (
    <Modal open onClose={onClose} locked={save.isPending} size="lg" title={isNew ? 'Add animal' : `Edit ${def.name}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!ready} loading={save.isPending} onClick={() => save.mutate()}>Save animal</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ID" hint={isNew ? 'Lowercase letters, numbers, dashes. Cannot change later.' : undefined}>{(id) => <Input id={id} value={d.id} disabled={!isNew} onChange={(e) => set('id', e.target.value.toLowerCase())} />}</Field>
        <Field label="Name">{(id) => <Input id={id} value={d.name} onChange={(e) => set('name', e.target.value)} />}</Field>
        <Field label="Species">{(id) => <Input id={id} value={d.species} onChange={(e) => set('species', e.target.value)} />}</Field>
        <Field label="Card tagline">{(id) => <Input id={id} value={d.title} onChange={(e) => set('title', e.target.value)} />}</Field>
        <Field label="Rarity">{(id) => <Select id={id} value={d.rarity} onChange={(e) => set('rarity', e.target.value as Rarity)}>{RARITIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>}</Field>
        <Field label="Habitat">{(id) => <Select id={id} value={d.habitat} onChange={(e) => set('habitat', e.target.value as Habitat)}>{HABITATS.map((h) => <option key={h} value={h}>{label(h)}</option>)}</Select>}</Field>
        <Field className="sm:col-span-2" label="Description">{(id) => <Textarea id={id} value={d.description} onChange={(e) => set('description', e.target.value)} />}</Field>
        <Field className="sm:col-span-2" label="Fun fact">{(id) => <Input id={id} value={d.funFact} onChange={(e) => set('funFact', e.target.value)} />}</Field>
        <Field className="sm:col-span-2" label="3D model path" hint="Path inside /public, e.g. models/animals/Lion.glb. Leave empty to show a clean placeholder until art is added.">{(id) => <Input id={id} value={d.model ?? ''} onChange={(e) => set('model', e.target.value)} placeholder="models/animals/Name.glb" />}</Field>
        <Field label="Game Coin price" hint="Whole coins. Everyone can earn these by playing.">{(id) => <Input id={id} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />}</Field>
        <Field label="Minimum player level">{(id) => <Input id={id} inputMode="numeric" value={minLevel} onChange={(e) => setMinLevel(e.target.value.replace(/\D/g, ''))} />}</Field>
        <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-sm font-bold text-ink-soft">Base stats (0–30) and growth per level (0–3)</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{STAT_KEYS.map((k) => (
            <div key={k} className="space-y-1.5 rounded-2xl bg-leaf-50 p-2.5"><p className="text-xs font-extrabold text-ink-mute">{STAT_LABELS[k].label}</p>
              <Input aria-label={`${STAT_LABELS[k].label} base`} inputMode="decimal" value={base[k]} onChange={(e) => setBase({ ...base, [k]: e.target.value.replace(/[^0-9.]/g, '') })} />
              <Input aria-label={`${STAT_LABELS[k].label} growth`} inputMode="decimal" value={grow[k]} onChange={(e) => setGrow({ ...grow, [k]: e.target.value.replace(/[^0-9.]/g, '') })} /></div>
          ))}</div>
        </fieldset>
        <div className="flex flex-wrap gap-6 sm:col-span-2">
          <Switch label="Offered as a free starter" checked={!!d.acquisition.starter} onChange={(v) => set('acquisition', { ...d.acquisition, starter: v })} />
          <Switch label="Visible to players" checked={d.active} onChange={(v) => set('active', v)} />
        </div>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Products ─────────────────────────────
const blankProduct = (n: number): ProductDef => ({ id: '', type: 'cosmetic', name: '', description: '', pesoCentavos: 3900, coinPrice: 350, grants: [], active: true, sortOrder: n });

function Products() {
  const q = useGameQuery('adminListProducts');
  const [edit, setEdit] = useState<{ def: ProductDef; isNew: boolean } | null>(null);
  return (
    <>
      <div className="flex justify-end"><Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ def: blankProduct((q.data?.length ?? 0) + 1), isNew: true })}>Add product</Button></div>
      {q.isLoading ? <Skeleton className="h-64 rounded-card" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No products" /> : (
        <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
          {q.data.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-4 p-3.5">
              <div className="min-w-[12rem] flex-1">
                <p className="flex flex-wrap items-center gap-2 font-display font-semibold">{p.name}<Badge tone="gray">{label(p.type)}</Badge>{!p.active && <Badge tone="gray">Hidden</Badge>}</p>
                <p className="text-xs text-ink-mute">{p.id} · {p.grants.length} item{p.grants.length === 1 ? '' : 's'}</p>
              </div>
              <div className="flex items-center gap-3 text-sm font-bold">{p.coinPrice != null && <Coins amount={p.coinPrice} iconClassName="h-4 w-4" />}{p.pesoCentavos != null && <span>{formatPeso(p.pesoCentavos)}</span>}</div>
              <Button size="sm" variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit({ def: structuredClone(p), isNew: false })}>Edit</Button>
            </li>
          ))}
        </ul></Card>
      )}
      {edit && <ProductEditor key={edit.def.id || 'new'} {...edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ProductEditor({ def, isNew, onClose }: { def: ProductDef; isNew: boolean; onClose: () => void }) {
  const animals = useGameQuery('adminListAnimals');
  const [d, setD] = useState(def);
  const [peso, setPeso] = useState(def.pesoCentavos == null ? '' : (def.pesoCentavos / 100).toFixed(2));
  const [coins, setCoins] = useState(def.coinPrice == null ? '' : String(def.coinPrice));
  const [gKind, setGKind] = useState<Grant['kind']>('cosmetic');
  const itemsFor = (k: Grant['kind']) => k === 'animal' ? (animals.data ?? []).map((a) => ({ id: a.id, name: a.name })) : k === 'cosmetic' ? COSMETICS.map((c) => ({ id: c.id, name: c.name })) : DECOR_PACKS.map((p) => ({ id: p.id, name: p.name }));
  const [gId, setGId] = useState('');
  const pesoCents = peso.trim() === '' ? null : parsePesos(peso);
  const pesoErr = peso.trim() !== '' && pesoCents == null ? 'Enter a peso amount, e.g. 49.00' : null;
  const save = useKeyedMutation(() => api.adminUpsertProduct({ ...d, id: d.id.trim(), name: d.name.trim(), pesoCentavos: pesoCents, coinPrice: coins.trim() === '' ? null : Number(coins) }), { success: 'Product saved.', onSuccess: onClose });
  const ready = /^[a-z0-9-]{2,60}$/.test(d.id.trim()) && d.name.trim().length >= 2 && !pesoErr && d.grants.length > 0 && (pesoCents != null || coins.trim() !== '');
  const addGrant = () => { const id = gId || itemsFor(gKind)[0]?.id; if (id && !d.grants.some((g) => g.kind === gKind && g.id === id)) setD({ ...d, grants: [...d.grants, { kind: gKind, id }] }); };
  const nameOf = (g: Grant) => itemsFor(g.kind).find((i) => i.id === g.id)?.name ?? g.id;

  return (
    <Modal open onClose={onClose} locked={save.isPending} size="lg" title={isNew ? 'Add product' : `Edit ${def.name}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!ready} loading={save.isPending} onClick={() => save.mutate()}>Save product</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ID">{(id) => <Input id={id} value={d.id} disabled={!isNew} onChange={(e) => setD({ ...d, id: e.target.value.toLowerCase() })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as ProductType })}>{PRODUCT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select>}</Field>
        <Field className="sm:col-span-2" label="Name">{(id) => <Input id={id} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}</Field>
        <Field className="sm:col-span-2" label="Description">{(id) => <Textarea id={id} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />}</Field>
        <Field label="Peso price (₱)" error={pesoErr} hint="Launch bands: cosmetic ₱29–49 · animal ₱79–99 · bundle ₱149–199 · habitat ₱49–99">{(id) => <Input id={id} inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="none" />}</Field>
        <Field label="Game Coin price" hint="Leave empty if not sold for coins.">{(id) => <Input id={id} inputMode="numeric" value={coins} onChange={(e) => setCoins(e.target.value.replace(/\D/g, ''))} placeholder="none" />}</Field>
        <Field label="Badge text (optional)">{(id) => <Input id={id} value={d.badge ?? ''} onChange={(e) => setD({ ...d, badge: e.target.value || undefined })} />}</Field>
        <div className="flex items-end"><Switch label="Visible to players" checked={d.active} onChange={(v) => setD({ ...d, active: v })} /></div>
        <fieldset className="space-y-2 sm:col-span-2"><legend className="mb-1 text-sm font-bold text-ink-soft">What the buyer receives</legend>
          {d.grants.length === 0 && <p className="text-sm text-ink-mute">Add at least one item.</p>}
          <ul className="flex flex-wrap gap-2">{d.grants.map((g, i) => (
            <li key={`${g.kind}-${g.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-leaf-100 py-1 pl-3 pr-1.5 text-sm font-bold text-leaf-800">{label(g.kind)}: {nameOf(g)}<button type="button" aria-label={`Remove ${nameOf(g)}`} className="grid h-6 w-6 place-items-center rounded-full hover:bg-leaf-200" onClick={() => setD({ ...d, grants: d.grants.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button></li>
          ))}</ul>
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Item kind" className="!w-auto" value={gKind} onChange={(e) => { setGKind(e.target.value as Grant['kind']); setGId(''); }}><option value="animal">Animal</option><option value="cosmetic">Cosmetic</option><option value="decor">Habitat pack</option></Select>
            <Select aria-label="Item" className="!w-auto min-w-[12rem]" value={gId || itemsFor(gKind)[0]?.id || ''} onChange={(e) => setGId(e.target.value)}>{itemsFor(gKind).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
            <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={addGrant}>Add item</Button>
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Quests ─────────────────────────────
const blankQuest = (): QuestDef => ({ id: '', cadence: 'daily', title: '', description: '', metric: 'care_any', target: 1, rewardCoins: 20, rewardXp: 10, rewardPoints: 5, active: true });

function Quests() {
  const q = useGameQuery('adminListQuestDefs');
  const [edit, setEdit] = useState<{ def: QuestDef; isNew: boolean } | null>(null);
  return (
    <>
      <div className="flex justify-end"><Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ def: blankQuest(), isNew: true })}>Add quest</Button></div>
      {q.isLoading ? <Skeleton className="h-64 rounded-card" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No quests" /> : (
        <Card className="overflow-hidden"><ul className="divide-y divide-ink/8">
          {q.data.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-4 p-3.5">
              <div className="min-w-[12rem] flex-1">
                <p className="flex flex-wrap items-center gap-2 font-display font-semibold">{x.title}<Badge tone={x.cadence === 'plus' ? 'lilac' : 'gray'}>{label(x.cadence)}</Badge>{!x.active && <Badge tone="gray">Off</Badge>}</p>
                <p className="text-xs text-ink-mute">{x.description} · target {x.target}</p>
              </div>
              <p className="text-sm font-bold text-ink-soft">{x.rewardCoins} coins · {x.rewardXp} XP · {x.rewardPoints} pts</p>
              <Button size="sm" variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit({ def: structuredClone(x), isNew: false })}>Edit</Button>
            </li>
          ))}
        </ul></Card>
      )}
      {edit && <QuestEditor key={edit.def.id || 'new'} {...edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function QuestEditor({ def, isNew, onClose }: { def: QuestDef; isNew: boolean; onClose: () => void }) {
  const [d, setD] = useState(def);
  const [t, setT] = useState({ target: String(def.target), coins: String(def.rewardCoins), xp: String(def.rewardXp), pts: String(def.rewardPoints) });
  const noPoints = d.cadence === 'plus' || d.cadence === 'milestone';
  const save = useKeyedMutation(() => api.adminUpsertQuestDef({ ...d, id: d.id.trim(), title: d.title.trim(), target: num(t.target), rewardCoins: num(t.coins), rewardXp: num(t.xp), rewardPoints: noPoints ? 0 : num(t.pts) }), { success: 'Quest saved.', onSuccess: onClose });
  const ready = /^[a-z0-9-]{2,40}$/.test(d.id.trim()) && d.title.trim().length >= 2;
  const digits = (k: keyof typeof t) => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, [k]: e.target.value.replace(/\D/g, '') });
  return (
    <Modal open onClose={onClose} locked={save.isPending} size="lg" title={isNew ? 'Add quest' : `Edit ${def.title}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!ready} loading={save.isPending} onClick={() => save.mutate()}>Save quest</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ID">{(id) => <Input id={id} value={d.id} disabled={!isNew} onChange={(e) => setD({ ...d, id: e.target.value.toLowerCase() })} />}</Field>
        <Field label="Cadence">{(id) => <Select id={id} value={d.cadence} onChange={(e) => setD({ ...d, cadence: e.target.value as QuestCadence })}>{CADENCES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select>}</Field>
        <Field className="sm:col-span-2" label="Title">{(id) => <Input id={id} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />}</Field>
        <Field className="sm:col-span-2" label="Description">{(id) => <Input id={id} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />}</Field>
        <Field label="What it measures">{(id) => <Select id={id} value={d.metric} onChange={(e) => setD({ ...d, metric: e.target.value as QuestMetric })}>{METRICS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select>}</Field>
        <Field label="Target (1–1000)">{(id) => <Input id={id} inputMode="numeric" value={t.target} onChange={digits('target')} />}</Field>
        <Field label="Game Coins (0–5000)">{(id) => <Input id={id} inputMode="numeric" value={t.coins} onChange={digits('coins')} />}</Field>
        <Field label="XP (0–5000)">{(id) => <Input id={id} inputMode="numeric" value={t.xp} onChange={digits('xp')} />}</Field>
        <Field className="sm:col-span-2" label="Activity points (0–25)" hint={noPoints ? 'Explorer Plus quests and milestones always award 0 points — membership and purchases must never raise a reward share.' : 'Counts toward the monthly reward pool, within the shared daily cap.'}>{(id) => <Input id={id} inputMode="numeric" disabled={noPoints} value={noPoints ? '0' : t.pts} onChange={digits('pts')} />}</Field>
        <div className={cn('sm:col-span-2')}><Switch label="Active" checked={d.active} onChange={(v) => setD({ ...d, active: v })} /></div>
      </div>
    </Modal>
  );
}
