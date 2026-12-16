import { useEffect, useState } from 'react';
import { BadgeCheck, Crown, Eye, Lock, Save, ShieldCheck } from 'lucide-react';
import { api } from '@/api';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { FREE_PROFILE_TITLES, PLUS_PROFILE_TITLES } from '@/config/products';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { useAuth } from '@/hooks/useAuth';
import { InsightsCard } from '@/components/game/InsightsCard';
import { Avatar } from '@/components/layout/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorState, PageLoading } from '@/components/ui/States';
import { LinkButton } from '@/components/ui/Button';

export default function Profile() {
  const q = useGameQuery('getProfile');
  const collection = useGameQuery('listCollection');
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const p = q.data;
  useEffect(() => { if (p) { setName(p.displayName); setTitle(p.title); setAvatar(p.avatarAnimalId); } }, [p?.displayName, p?.title, p?.avatarAnimalId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useKeyedMutation(() => api.updateProfile({ displayName: name.trim(), title, avatarAnimalId: avatar }), { success: 'Profile saved.' });
  const verify = useKeyedMutation(() => api.requestVerification(), { success: 'Verification requested. An admin will review it.' });

  if (q.isLoading) return <PageLoading rows={2} />;
  if (q.isError || !p) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const owned = (collection.data ?? []).filter((e) => e.owned);
  const nameErr = name.trim().length < 2 ? 'Use at least 2 characters.' : name.trim().length > 24 ? 'Keep it to 24 characters or fewer.' : null;
  const dirty = name.trim() !== p.displayName || title !== p.title || avatar !== p.avatarAnimalId;
  const titles = [...FREE_PROFILE_TITLES, ...PLUS_PROFILE_TITLES];

  return (
    <div className="space-y-5">
      <PageHeader title="Profile" subtitle="How other players see you on the leaderboard and in player search."
        action={<LinkButton to={`/players/${p.id}`} variant="outline" size="sm" icon={<Eye className="h-4 w-4" />}>See my public page</LinkButton>} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Display" subtitle="Name, picture and title" />
          <CardBody className="space-y-5">
            <div className="flex items-center gap-4"><Avatar animalId={avatar} name={name || '?'} size={72} plus={p.plus} /><div className="min-w-0"><p className="truncate font-display text-xl font-semibold">{name || 'Your name'}</p><p className="text-sm text-ink-mute">{title}</p></div></div>
            <Field label="Display name" error={nameErr}>{(id) => <Input id={id} value={name} maxLength={24} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameErr} />}</Field>
            <div>
              <p className="mb-2 text-sm font-bold text-ink-soft">Profile picture</p>
              {owned.length === 0 ? <p className="text-sm text-ink-mute">Collect an animal to use it as your picture.</p> : (
                <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Profile picture">
                  {owned.map((e) => (
                    <button key={e.def.id} type="button" role="radio" aria-checked={avatar === e.def.id} aria-label={e.def.name} onClick={() => setAvatar(e.def.id)} className={cn('rounded-full p-1 ring-2 transition', avatar === e.def.id ? 'ring-leaf-500' : 'ring-transparent hover:ring-leaf-200')}><Avatar animalId={e.def.id} name={e.def.name} size={52} /></button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-2 text-sm font-bold text-ink-soft">Title</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Profile title">
                {titles.map((t) => {
                  const plusTitle = PLUS_PROFILE_TITLES.includes(t);
                  const locked = plusTitle && !p.plus;
                  return (
                    <button key={t} type="button" role="radio" aria-checked={title === t} disabled={locked} onClick={() => setTitle(t)}
                      className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60', title === t ? 'border-leaf-500 bg-leaf-500 text-white' : 'border-leaf-200 bg-white text-ink-soft hover:border-leaf-400')}>
                      {plusTitle && (locked ? <Lock className="h-3.5 w-3.5" /> : <Crown className="h-3.5 w-3.5" />)}{t}
                    </button>
                  );
                })}
              </div>
              {!p.plus && <p className="mt-2 text-xs text-ink-mute">Titles with a crown come with the optional Explorer Plus membership.</p>}
            </div>
            <Button loading={save.isPending} disabled={!dirty || !!nameErr} icon={<Save className="h-4 w-4" />} onClick={() => save.mutate()}>Save changes</Button>
          </CardBody>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Account" icon={<ShieldCheck className="h-5 w-5" />} />
            <CardBody className="space-y-3 text-sm">
              <dl className="space-y-2">
                <div className="flex justify-between gap-3"><dt className="text-ink-mute">Email</dt><dd className="truncate font-bold">{session?.email ?? 'Demo player'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-mute">Level</dt><dd className="font-bold">{p.level}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-mute">Playing since</dt><dd className="font-bold">{formatDate(p.createdAt)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-mute">Membership</dt><dd>{p.plus ? <Badge tone="lilac" icon={<Crown className="h-3 w-3" />}>Explorer Plus</Badge> : <span className="font-bold">Free</span>}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-ink-mute">Verification</dt><dd>{p.verified ? <Badge tone="leaf" icon={<BadgeCheck className="h-3 w-3" />}>Verified</Badge> : p.verificationRequested ? <Badge tone="sun">Requested</Badge> : <Badge tone="gray">Not verified</Badge>}</dd></div>
              </dl>
              {!p.verified && (
                <div className="border-t border-ink/8 pt-3">
                  <p className="mb-2 text-ink-soft">Verification is only needed if you want to claim a cash reward from a funded pool. It’s never needed to play.</p>
                  <Button variant="outline" size="sm" disabled={!!p.verificationRequested} loading={verify.isPending} onClick={() => verify.mutate()}>{p.verificationRequested ? 'Verification requested' : 'Request verification'}</Button>
                </div>
              )}
            </CardBody>
          </Card>
          {!p.plus && (
            <Card className="bg-gradient-to-br from-lilac-50 to-white"><CardBody className="space-y-2">
              <p className="flex items-center gap-2 font-display font-semibold"><Crown className="h-5 w-5 text-lilac-500" />Detailed stats come with Explorer Plus</p>
              <p className="text-sm text-ink-soft">See a 14-day view of your points, coins and actions. It’s optional and never changes reward shares.</p>
              <LinkButton to="/membership" variant="outline" size="sm">See what’s included</LinkButton>
            </CardBody></Card>
          )}
        </div>
      </div>
      {p.plus && <InsightsCard />}
    </div>
  );
}
