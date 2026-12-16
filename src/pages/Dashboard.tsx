import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Compass, Flame, Gift, Heart, HelpCircle, PartyPopper, PawPrint, Star, Trees, Trophy } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { formatPeso, timeAgo, timeUntil } from '@/lib/format';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { useIntroModal } from '@/hooks/useIntro';
import { COSMETIC_BY_ID } from '@/config/cosmetics';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { AnimalStage } from '@/components/animals/AnimalStage';
import { RarityBadge } from '@/components/animals/AnimalBits';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';
import { HowItWorksModal } from '@/components/game/HowItWorksModal';
import { Coins } from '@/components/game/Money';
import { QuestRow } from '@/components/game/QuestRow';
import { useFx } from '@/components/game/RewardFx';
import { StatTile } from '@/components/game/StatTile';
import { Avatar } from '@/components/layout/Avatar';
import { Badge, DemoTag } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ProgressBar, Ring } from '@/components/ui/Progress';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';
import type { CollectionEntry } from '@/types';
import { CoinIcon } from '@/components/game/Money';

function StarterPicker() {
  const fx = useFx();
  const coll = useGameQuery('listCollection');
  const [picked, setPicked] = useState<string | null>(null);
  const choose = useKeyedMutation((id: string, key) => api.chooseStarter(id, key), {
    success: (e) => `${e.def.name} joined your zoo!`,
    onSuccess: () => fx.confetti(),
  });
  const starters = (coll.data ?? []).filter((e) => e.def.acquisition.starter);
  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden">
        <PolyBackdrop theme="meadow" seed="starter" className="absolute inset-0 h-full w-full" />
        <CardBody className="relative text-center">
          <PartyPopper className="mx-auto h-8 w-8 text-sun-600" aria-hidden="true" />
          <h1 className="mt-2 font-display text-3xl font-bold">Welcome to the zoo!</h1>
          <p className="mx-auto mt-1 max-w-md text-ink-soft">Choose your first animal friend. You can collect all of them over time by playing — no purchase needed.</p>
        </CardBody>
      </Card>
      {coll.isLoading && <PageLoading rows={1} />}
      {coll.isError && <ErrorState error={coll.error} onRetry={() => coll.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-3">
        {starters.map((e) => (
          <button key={e.def.id} type="button" onClick={() => setPicked(e.def.id)} aria-pressed={picked === e.def.id} data-rarity={e.def.rarity}
            className={cn('rounded-card bg-white p-3 text-left shadow-card transition hover:-translate-y-1', picked === e.def.id && 'ring-4 ring-leaf-400')}>
            <AnimalStage def={e.def} owned><div className="p-3"><AnimalImage def={e.def} /></div></AnimalStage>
            <div className="px-1 pb-1 pt-3">
              <h3 className="font-display text-xl font-semibold">{e.def.name}</h3>
              <p className="text-sm text-ink-soft">{e.def.title}</p>
            </div>
          </button>
        ))}
      </div>
      <Button size="lg" block disabled={!picked} loading={choose.isPending} onClick={() => picked && choose.mutate(picked)}>
        {picked ? `Choose ${starters.find((s) => s.def.id === picked)?.def.name}` : 'Pick an animal'}
      </Button>
    </div>
  );
}

function DailyCard({ d, onCheckIn, checking }: { d: NonNullable<ReturnType<typeof useGameQuery<'getDashboard'>>['data']>; onCheckIn: () => void; checking: boolean }) {
  const a = d.activity;
  const owned = d.animalsOwned;
  const careDone = Object.values(a.care).reduce((n, c) => n + Object.values(c).filter(Boolean).length, 0);
  const exploreDone = Object.values(a.explore).filter(Boolean).length;
  return (
    <Card>
      <CardHeader title="Today's activity" icon={<CalendarCheck className="h-5 w-5" />} subtitle="Resets every day at midnight (Manila time)" />
      <CardBody className="space-y-4">
        <div className="flex items-center gap-4">
          <Ring value={a.pointsToday / a.pointsCap} size={92} stroke={9} color="var(--color-leaf-400)">
            <div className="text-center leading-none"><span className="font-display text-2xl font-bold">{a.pointsToday}</span><span className="block text-[0.65rem] font-bold text-ink-mute">of {a.pointsCap} pts</span></div>
          </Ring>
          <div className="text-sm text-ink-soft">
            <p className="font-bold text-ink">Activity points today</p>
            <p>Verified points from daily play. The daily limit is the same for everyone, however many animals you own.</p>
          </div>
        </div>
        {a.checkedIn ? (
          <div className="flex items-center gap-3 rounded-2xl bg-leaf-50 p-3 text-leaf-800 ring-1 ring-leaf-200">
            <Flame className="h-6 w-6 shrink-0 text-coral-500" />
            <p className="text-sm font-bold">Checked in · {a.streak}-day streak. Tomorrow: +{a.nextCheckInCoins} coins</p>
          </div>
        ) : (
          <Button block variant="sun" size="lg" loading={checking} icon={<CalendarCheck className="h-5 w-5" />} onClick={onCheckIn}>
            <span>Check in</span> <Coins amount={a.nextCheckInCoins} sign iconClassName="h-4 w-4" />
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2.5 text-sm">
          <Link to="/play?tab=care" className="flex items-center justify-between gap-2 rounded-xl bg-leaf-50 px-3.5 py-3 font-bold text-leaf-800 hover:bg-leaf-100">
            <span className="flex items-center gap-2"><Heart className="h-4 w-4" />Care</span><span className="tabular-nums">{careDone}/{owned * 3}</span>
          </Link>
          <Link to="/play?tab=explore" className="flex items-center justify-between gap-2 rounded-xl bg-sky-50 px-3.5 py-3 font-bold text-sky-800 hover:bg-sky-100">
            <span className="flex items-center gap-2"><Compass className="h-4 w-4" />Explore</span><span className="tabular-nums">{exploreDone}/4</span>
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

function FeaturedCard({ entry }: { entry: CollectionEntry }) {
  const { def, owned } = entry;
  return (
    <Card data-rarity={def.rarity}>
      <CardHeader title="Featured animal" icon={<Star className="h-5 w-5" />} action={<RarityBadge rarity={def.rarity} />} />
      <CardBody className="space-y-3">
        <Link to={`/collection/${def.id}`} className="block">
          <AnimalStage def={def} display={owned?.display} owned>
            <div className="px-6 pb-2 pt-4"><AnimalImage def={def} className="animate-float" /></div>
          </AnimalStage>
        </Link>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl font-semibold leading-tight">{def.name}</h3>
            <p className="text-sm text-ink-soft">{def.title} · Level {owned?.level}</p>
          </div>
          <LinkButton to={`/collection/${def.id}`} size="sm" variant="soft" icon={<PawPrint className="h-4 w-4" />}>Visit</LinkButton>
        </div>
      </CardBody>
    </Card>
  );
}

export default function Dashboard() {
  const intro = useIntroModal();
  return (
    <>
      <DashboardContent onHowItWorks={intro.show} />
      <HowItWorksModal open={intro.open} onClose={intro.close} dontShow={{ value: intro.dontShow, onChange: intro.setDontShow }} />
    </>
  );
}

function DashboardContent({ onHowItWorks }: { onHowItWorks: () => void }) {
  const q = useGameQuery('getDashboard');
  const fx = useFx();
  const checkIn = useKeyedMutation((_: void, key) => api.dailyCheckIn(key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r) });
  const claim = useKeyedMutation((k: string, key) => api.claimQuest(k, key), { success: (r) => r.message, onSuccess: (r) => fx.celebrate(r, { confetti: true }) });

  if (q.isLoading) return <PageLoading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (d.animalsOwned === 0) return <StarterPicker />;

  const { profile, level } = d;
  const reward = d.reward;
  const poolText = reward.poolFundedCentavos > 0 ? `This month's pool: ${formatPeso(reward.poolFundedCentavos)}` : 'No funded pool this month yet';
  const itemName = (id?: string) => (id ? COSMETIC_BY_ID[id]?.name : undefined);

  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden">
        <PolyBackdrop theme="meadow" seed="dash-hero" cols={12} rows={5} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-white/92 via-white/70 to-white/10" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-4 p-5 sm:p-6">
          <Avatar animalId={profile.avatarAnimalId} name={profile.displayName} size={76} plus={profile.plus} className="ring-4 ring-white" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-leaf-800">Welcome back</p>
            <h1 className="truncate font-display text-3xl font-bold leading-tight">{profile.displayName}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <Badge tone="lilac">{profile.title}</Badge>
              {profile.streak > 0 && <Badge tone="coral" icon={<Flame className="h-3.5 w-3.5" />}>{profile.streak}-day streak</Badge>}
              {d.membership.active && <Badge tone="sun">Explorer Plus</Badge>}
            </div>
            <LinkButton to="/zoo" size="sm" variant="soft" className="mt-3" icon={<Trees className="h-4 w-4" />}>Visit my zoo</LinkButton>
          </div>
          <div className="w-full sm:w-64">
            <div className="mb-1 flex items-baseline justify-between text-sm font-bold"><span>Level {level.level}</span><span className="text-ink-mute tabular-nums">{level.xpForNext ? `${level.xpIntoLevel} / ${level.xpForNext} XP` : 'Max level'}</span></div>
            <ProgressBar value={level.pct} tone="lilac" label="Experience to next level" />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile tone="sun" icon={<CoinIcon className="h-6 w-6" />} label="Game Coins" value={d.coins.toLocaleString('en-PH')} sub="Earned in play · no cash value" to="/wallet" />
        <StatTile tone="leaf" icon={<PawPrint className="h-5 w-5" />} label="Animals" value={<>{d.animalsOwned}<span className="text-lg text-ink-mute"> / {d.animalsTotal}</span></>} sub={`Collection score ${d.collectionScore}`} to="/collection" />
        <StatTile tone="lilac" icon={<Star className="h-5 w-5" />} label="Activity points" value={reward.pointsThisPeriod} sub={reward.pointsThisPeriod >= reward.minPoints ? 'Minimum for rewards reached' : `${reward.minPoints - reward.pointsThisPeriod} to reach the minimum`} to="/rewards" />
        <StatTile tone="coral" icon={<Gift className="h-5 w-5" />} label={<span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">Reward Balance <DemoTag /></span>}
          value={formatPeso(reward.availableCentavos)} sub={<>{poolText}. Variable, not guaranteed.</>} to="/rewards" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <DailyCard d={d} onCheckIn={() => checkIn.mutate()} checking={checkIn.isPending} />

          {d.season && (
            <Link to="/play?tab=quests" className="relative block overflow-hidden rounded-card shadow-card">
              <PolyBackdrop theme="festive-lights" seed="season" cols={14} rows={4} className="absolute inset-0 h-full w-full" />
              <div className="relative flex items-center justify-between gap-3 p-5 text-white">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-widest text-sun-300">Seasonal event · ends in {timeUntil(d.season.endsAt)}</p>
                  <h2 className="font-display text-2xl font-bold">{d.season.name}</h2>
                  <p className="max-w-md text-sm text-white/85">{d.season.description}</p>
                </div>
                <ArrowRight className="h-6 w-6 shrink-0" aria-hidden="true" />
              </div>
            </Link>
          )}

          <Card>
            <CardHeader title="Quests" icon={<Trophy className="h-5 w-5" />} action={<LinkButton to="/play?tab=quests" size="sm" variant="ghost">All quests</LinkButton>} />
            <CardBody>
              {d.quests.length === 0 ? (
                <EmptyState title="No quests right now" body="Check back tomorrow for a fresh set." />
              ) : (
                <ul className="space-y-2.5">
                  {[...d.quests].sort((x, y) => Number(y.status === 'claimable') - Number(x.status === 'claimable') || Number(x.status === 'claimed') - Number(y.status === 'claimed')).slice(0, 5).map((qv) => (
                    <QuestRow key={qv.instanceKey} quest={qv} compact itemName={itemName(qv.def.rewardItem?.id)} onClaim={(k) => claim.mutate(k)} claiming={claim.isPending && claim.variables === qv.instanceKey} />
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          {d.featured && <FeaturedCard entry={d.featured} />}

          <Card>
            <CardHeader title="Monthly leaderboard" icon={<Trophy className="h-5 w-5" />} subtitle="By verified activity points" action={<LinkButton to="/leaderboard" size="sm" variant="ghost">See all</LinkButton>} />
            <CardBody className="pt-3">
              <ol className="space-y-1.5">
                {d.leaderboard.map((r) => (
                  <li key={r.playerId} className={cn('flex items-center gap-3 rounded-xl px-2.5 py-2', r.isMe && 'bg-leaf-100 ring-1 ring-leaf-300')}>
                    <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-sm font-bold', r.rank === 1 ? 'bg-sun-400 text-ink' : r.rank <= 3 ? 'bg-sun-100 text-sun-700' : 'bg-slate-100 text-slate-600')}>{r.rank}</span>
                    <Avatar animalId={r.avatarAnimalId} name={r.displayName} size={32} plus={r.plus} />
                    <span className="min-w-0 flex-1 truncate font-bold">{r.displayName}{r.isMe && <span className="ml-1 text-xs font-semibold text-leaf-700">(you)</span>}</span>
                    <span className="font-display font-semibold tabular-nums">{r.points}</span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Recent activity" icon={<Heart className="h-5 w-5" />} />
            <CardBody className="pt-3">
              {d.recent.length === 0 ? (
                <EmptyState title="Nothing yet" body="Check in or care for an animal to get started." />
              ) : (
                <ul className="divide-y divide-ink/6">
                  {d.recent.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0"><p className="truncate font-bold">{r.title}</p><p className="text-xs text-ink-mute">{timeAgo(r.at)}</p></div>
                      <div className="flex shrink-0 items-center gap-2 text-xs font-bold">
                        {r.coins !== 0 && <Coins amount={r.coins} sign className="text-sm" iconClassName="h-4 w-4" />}
                        {r.xp > 0 && <span className="rounded-full bg-lilac-100 px-2 py-0.5 text-lilac-600">{r.xp} XP</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-1 text-center text-xs text-ink-mute">
        <span>Rewards are variable and not guaranteed.</span>
        <button type="button" onClick={onHowItWorks} className="inline-flex items-center gap-1 font-bold text-leaf-700 underline"><HelpCircle className="h-3.5 w-3.5" />How coins and rewards work</button>
        <Link to="/rewards" className="font-bold text-leaf-700 underline">Monthly rewards</Link>
      </p>
    </div>
  );
}
