import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, Check, Compass, Crown, Flame, Gamepad2, Heart, Info, Scissors, Trophy, Utensils } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { timeUntil } from '@/lib/format';
import { ACTIVITY, DESTINATIONS, STAT_LABELS, checkInCoins } from '@/config/game';
import { COSMETIC_BY_ID } from '@/config/cosmetics';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { AnimalStage } from '@/components/animals/AnimalStage';
import { AnimalViewer } from '@/components/animals/AnimalViewer';
import { PolyBackdrop, HABITAT_BACKDROP } from '@/components/animals/PolyBackdrop';
import { Coins } from '@/components/game/Money';
import { QuestRow } from '@/components/game/QuestRow';
import { useFx } from '@/components/game/RewardFx';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Ring } from '@/components/ui/Progress';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import type { CareType, CollectionEntry, QuestCadence, QuestView } from '@/types';

type Tab = 'daily' | 'care' | 'explore' | 'quests';

function useOwned() {
  const q = useGameQuery('listCollection');
  return { ...q, owned: (q.data ?? []).filter((e) => e.owned) as (CollectionEntry & { owned: NonNullable<CollectionEntry['owned']> })[] };
}

function AnimalPicker({ owned, value, onChange }: { owned: CollectionEntry[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="scrollbar-none -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Choose an animal">
      {owned.map((e) => (
        <button key={e.def.id} type="button" role="radio" aria-checked={value === e.def.id} onClick={() => onChange(e.def.id)} data-rarity={e.def.rarity}
          className={cn('w-24 shrink-0 rounded-2xl bg-white p-1.5 text-center shadow-card ring-2 transition', value === e.def.id ? 'ring-leaf-500' : 'ring-transparent hover:ring-leaf-200')}>
          <AnimalStage def={e.def} display={e.owned?.display} rounded="rounded-xl" className="!p-[3px]"><div className="p-1"><AnimalImage def={e.def} /></div></AnimalStage>
          <p className="mt-1 truncate text-xs font-extrabold">{e.def.name}</p>
          <p className="text-[0.65rem] font-bold text-ink-mute">Lv {e.owned?.level}</p>
        </button>
      ))}
    </div>
  );
}

// ─────────────────────────────── Daily ───────────────────────────────
function DailyTab() {
  const status = useGameQuery('getActivityStatus');
  const fx = useFx();
  const checkIn = useKeyedMutation((_: void, key) => api.dailyCheckIn(key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r) });
  if (status.isLoading) return <PageLoading rows={1} />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => status.refetch()} />;
  const a = status.data!;
  const pos = a.streak === 0 ? 0 : ((a.streak - 1) % 7) + 1; // position in the 7-day row
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Daily check-in" icon={<CalendarCheck className="h-5 w-5" />} subtitle="Come back every day to build a streak." />
        <CardBody className="space-y-5">
          <ol className="grid grid-cols-7 gap-1.5" aria-label="Streak rewards">
            {Array.from({ length: 7 }, (_, i) => {
              const day = i + 1;
              const reached = day <= pos;
              const isNext = !a.checkedIn && day === pos + 1;
              return (
                <li key={day} className={cn('rounded-xl p-1.5 text-center ring-1', reached ? 'bg-sun-400 text-ink ring-sun-500' : isNext ? 'bg-sun-50 ring-sun-300' : 'bg-slate-50 ring-slate-200')}>
                  <p className="text-[0.6rem] font-extrabold uppercase text-ink-mute">Day {day}</p>
                  <p className="font-display text-sm font-bold">{checkInCoins(day)}</p>
                  {reached && <Check className="mx-auto h-3.5 w-3.5" />}
                </li>
              );
            })}
          </ol>
          {a.checkedIn ? (
            <div className="flex items-center gap-3 rounded-2xl bg-leaf-50 p-4 ring-1 ring-leaf-200"><Flame className="h-7 w-7 text-coral-500" /><div><p className="font-display text-lg font-semibold">You’re checked in!</p><p className="text-sm text-ink-soft">{a.streak}-day streak · tomorrow’s reward is {a.nextCheckInCoins} coins.</p></div></div>
          ) : (
            <Button block size="lg" variant="sun" loading={checkIn.isPending} icon={<CalendarCheck className="h-5 w-5" />} onClick={() => checkIn.mutate()}>Check in · <Coins amount={a.nextCheckInCoins} sign iconClassName="h-4 w-4" /></Button>
          )}
          <p className="text-xs text-ink-mute">Miss a day and the streak starts over — no penalty beyond that.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Activity points" icon={<Info className="h-5 w-5" />} subtitle="How today’s points work" />
        <CardBody className="space-y-4">
          <div className="flex items-center gap-4">
            <Ring value={a.pointsToday / a.pointsCap} size={96} stroke={10}><div className="text-center leading-none"><span className="font-display text-2xl font-bold">{a.pointsToday}</span><span className="block text-[0.65rem] font-bold text-ink-mute">of {a.pointsCap}</span></div></Ring>
            <p className="text-sm text-ink-soft">Check-ins, care and exploration earn verified activity points, up to <strong>{a.pointsCap} a day</strong>. The limit is the same for everyone.</p>
          </div>
          <ul className="space-y-1.5 text-sm">
            {[['Daily check-in', ACTIVITY.checkin.points], ['Care activity (each)', ACTIVITY.care.points], ['Exploration (each)', ACTIVITY.explore.points]].map(([label, pts]) => (
              <li key={label} className="flex justify-between rounded-xl bg-leaf-50 px-3 py-2"><span className="font-bold text-ink-soft">{label}</span><span className="font-display font-semibold">{pts} pts</span></li>
            ))}
          </ul>
          <p className="rounded-xl bg-lilac-50 p-3 text-sm text-ink-soft">Buying animals, cosmetics or a membership <strong>never</strong> adds points — only playing does.</p>
        </CardBody>
      </Card>
    </div>
  );
}

// ─────────────────────────────── Care ───────────────────────────────
const CARE: { type: CareType; label: string; icon: typeof Heart; note: string }[] = [
  { type: 'feed', label: 'Feed', icon: Utensils, note: `+${ACTIVITY.care.animalXp.feed} animal XP` },
  { type: 'play', label: 'Play', icon: Gamepad2, note: `+${ACTIVITY.care.animalXp.play} animal XP` },
  { type: 'groom', label: 'Groom', icon: Scissors, note: `+${ACTIVITY.care.animalXp.groom} animal XP` },
];

function CareTab() {
  const { owned, isLoading, isError, error, refetch } = useOwned();
  const status = useGameQuery('getActivityStatus');
  const profile = useGameQuery('getProfile');
  const fx = useFx();
  const [sel, setSel] = useState('');
  const [clip, setClip] = useState('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (!sel && owned.length) setSel(owned[0].def.id); }, [owned, sel]);

  const care = useKeyedMutation((type: CareType, key) => api.careForAnimal(sel, type, key), {
    success: (r) => r.message,
    onSuccess: (r, type) => {
      fx.celebrate(r);
      const w = owned.find((o) => o.def.id === sel)?.def.careClips[type];
      if (w) { setClip(w); clearTimeout(timer.current); timer.current = setTimeout(() => setClip('idle'), 3200); }
    },
  });
  const all = useKeyedMutation((_: void, key) => api.careForAll(key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r) });

  if (isLoading) return <PageLoading rows={1} />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!owned.length) return <EmptyState icon={<Heart className="h-7 w-7" />} title="No animals to care for yet" body="Choose a starter animal on the home page first." action={<LinkButton to="/">Go home</LinkButton>} />;
  const cur = owned.find((o) => o.def.id === sel) ?? owned[0];
  const done = status.data?.care[cur.def.id] ?? {};
  const plus = profile.data?.plus;

  return (
    <div className="space-y-4">
      <AnimalPicker owned={owned} value={cur.def.id} onChange={(id) => { setSel(id); setClip('idle'); }} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="p-2.5">
          <AnimalStage def={cur.def} display={cur.owned.display} innerClassName="aspect-[4/3]" rounded="rounded-[1.4rem]">
            <div className="absolute inset-0"><AnimalViewer def={cur.def} display={cur.owned.display} clipId={clip} autoRotate={false} /></div>
          </AnimalStage>
        </Card>
        <Card>
          <CardHeader title={cur.def.name} icon={<Heart className="h-5 w-5" />} subtitle={`Level ${cur.owned.level} · each care activity once a day`} />
          <CardBody className="space-y-3">
            {CARE.map((c) => {
              const d = !!done[c.type];
              return (
                <Button key={c.type} block size="lg" variant={d ? 'soft' : 'primary'} disabled={d} loading={care.isPending && care.variables === c.type} icon={d ? <Check className="h-5 w-5" /> : <c.icon className="h-5 w-5" />} onClick={() => care.mutate(c.type)}>
                  {d ? `${c.label} · done today` : <>{c.label}<span className="ml-1 text-sm font-semibold opacity-80">· {c.note}</span></>}
                </Button>
              );
            })}
            <div className="border-t border-ink/8 pt-3">
              {plus ? (
                <Button block variant="lilac" icon={<Crown className="h-4 w-4" />} loading={all.isPending} onClick={() => all.mutate()}>Care for everyone (Explorer Plus)</Button>
              ) : (
                <p className="text-sm text-ink-mute"><Crown className="mr-1 inline h-4 w-4 text-lilac-500" />Explorer Plus members get a one-tap “Care for everyone” convenience. <Link to="/membership" className="font-bold text-leaf-700 underline">Learn more</Link></p>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

// ─────────────────────────────── Explore ───────────────────────────────
function ExploreTab() {
  const { owned, isLoading, isError, error, refetch } = useOwned();
  const status = useGameQuery('getActivityStatus');
  const fx = useFx();
  const [sel, setSel] = useState('');
  useEffect(() => { if (!sel && owned.length) setSel(owned[0].def.id); }, [owned, sel]);
  const go = useKeyedMutation((destId: string, key) => api.explore(destId, sel, key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r) });

  if (isLoading) return <PageLoading rows={1} />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!owned.length) return <EmptyState icon={<Compass className="h-7 w-7" />} title="Nobody to send exploring" body="Collect your first animal to start exploring." action={<LinkButton to="/">Go home</LinkButton>} />;
  const cur = owned.find((o) => o.def.id === sel) ?? owned[0];

  return (
    <div className="space-y-4">
      <p className="text-ink-soft">Pick an explorer. Animals with a higher matching stat bring home more Game Coins — and every animal earns the same activity points.</p>
      <AnimalPicker owned={owned} value={cur.def.id} onChange={setSel} />
      <div className="grid gap-4 sm:grid-cols-2">
        {DESTINATIONS.map((d) => {
          const done = !!status.data?.explore[d.id];
          const stat = cur.stats[d.stat];
          const coins = d.baseCoins + Math.floor(stat * ACTIVITY.explore.statCoinFactor);
          return (
            <Card key={d.id} className="overflow-hidden">
              <div className="relative h-24">
                <PolyBackdrop theme={HABITAT_BACKDROP[d.habitat]} seed={d.id} cols={9} rows={4} className="absolute inset-0 h-full w-full" />
                <span className="absolute bottom-2 left-4 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-extrabold capitalize text-ink-soft">{d.habitat}</span>
              </div>
              <CardBody className="space-y-3 p-4">
                <div><h3 className="font-display text-xl font-semibold">{d.name}</h3><p className="text-sm text-ink-soft">{d.description}</p></div>
                <div className="flex items-center justify-between text-sm"><span className="font-bold text-ink-mute">Best stat: {STAT_LABELS[d.stat].label} ({stat})</span><Coins amount={coins} sign className="text-base" iconClassName="h-4 w-4" /></div>
                <Button block variant={done ? 'soft' : 'primary'} disabled={done} loading={go.isPending && go.variables === d.id} icon={done ? <Check className="h-4 w-4" /> : <Compass className="h-4 w-4" />} onClick={() => go.mutate(d.id)}>
                  {done ? 'Explored today' : `Send ${cur.def.name}`}
                </Button>
              </CardBody>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────── Quests ───────────────────────────────
const SECTIONS: { cadence: QuestCadence; title: string; blurb: string }[] = [
  { cadence: 'daily', title: 'Daily quests', blurb: 'Three fresh quests every day.' },
  { cadence: 'weekly', title: 'Weekly challenges', blurb: 'Reset every Monday.' },
  { cadence: 'seasonal', title: 'Seasonal event', blurb: 'Limited-time festival rewards.' },
  { cadence: 'plus', title: 'Explorer Plus extras', blurb: 'Coins and XP only — never reward points.' },
  { cadence: 'milestone', title: 'Collection milestones', blurb: 'One-time rewards as your zoo grows.' },
];

function QuestsTab() {
  const q = useGameQuery('listQuests');
  const fx = useFx();
  const claim = useKeyedMutation((k: string, key) => api.claimQuest(k, key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r, { confetti: true }) });
  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { quests, season } = q.data!;
  const by = (c: QuestCadence): QuestView[] => quests.filter((x) => x.def.cadence === c);
  return (
    <div className="space-y-5">
      {SECTIONS.map((s) => {
        const list = by(s.cadence);
        if (!list.length) return null;
        const ready = list.filter((x) => x.status === 'claimable').length;
        return (
          <Card key={s.cadence}>
            <CardHeader title={s.cadence === 'seasonal' && season ? season.name : s.title} icon={s.cadence === 'plus' ? <Crown className="h-5 w-5" /> : <Trophy className="h-5 w-5" />}
              subtitle={s.cadence === 'seasonal' && season ? `Ends in ${timeUntil(season.endsAt)}` : s.blurb}
              action={ready > 0 ? <span className="rounded-full bg-sun-400 px-3 py-1 font-display text-sm font-bold">{ready} ready</span> : undefined} />
            <CardBody>
              <ul className="space-y-2.5">
                {list.map((qv) => <QuestRow key={qv.instanceKey} quest={qv} itemName={qv.def.rewardItem ? COSMETIC_BY_ID[qv.def.rewardItem.id]?.name : undefined} onClaim={(k) => claim.mutate(k)} claiming={claim.isPending && claim.variables === qv.instanceKey} />)}
              </ul>
              {s.cadence === 'plus' && list.every((x) => x.status === 'locked') && (
                <p className="mt-3 text-sm text-ink-soft">Extra quests are included with the optional <Link to="/membership" className="font-bold text-leaf-700 underline">Explorer Plus</Link> membership.</p>
              )}
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}

export default function Play() {
  const [params, setParams] = useSearchParams();
  const tab = (['daily', 'care', 'explore', 'quests'].includes(params.get('tab') ?? '') ? params.get('tab') : 'daily') as Tab;
  return (
    <div className="space-y-5">
      <PageHeader title="Play" subtitle="Daily activities, care, exploration and quests. Everything you earn here is Game Coins, XP and verified activity points." />
      <Tabs<Tab> label="Play sections" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={[
        { id: 'daily', label: <><CalendarCheck className="h-4 w-4" />Daily</> }, { id: 'care', label: <><Heart className="h-4 w-4" />Care</> },
        { id: 'explore', label: <><Compass className="h-4 w-4" />Explore</> }, { id: 'quests', label: <><Trophy className="h-4 w-4" />Quests</> },
      ]} />
      <div key={tab} className="animate-rise">
        {tab === 'daily' && <DailyTab />}
        {tab === 'care' && <CareTab />}
        {tab === 'explore' && <ExploreTab />}
        {tab === 'quests' && <QuestsTab />}
      </div>
    </div>
  );
}
