import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Crown, PawPrint, Sparkles, Star } from 'lucide-react';
import { rarityRank } from '@/config/rarity';
import { collectionScoreOf } from '@/lib/progress';
import { formatDate } from '@/lib/format';
import { useGameQuery } from '@/hooks/useGame';
import { useAnimalMap } from '@/hooks/useAnimals';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';
import { RarityBadge } from '@/components/animals/AnimalBits';
import { StatTile } from '@/components/game/StatTile';
import { Avatar } from '@/components/layout/Avatar';
import { FriendButton } from '@/components/social/FriendButton';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/Progress';
import { EmptyState, ErrorState, PageLoading } from '@/components/ui/States';
import { ApiError } from '@/types';

/** Another player's public page: who they are and which animals they have collected. */
export default function PlayerProfile() {
  const { id = '' } = useParams();
  const q = useGameQuery('getPublicProfile', [id]);
  const catalogue = useGameQuery('listCollection');
  const animals = useAnimalMap();

  const back = <Link to="/players" className="mb-4 inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-bold text-leaf-700 hover:underline"><ArrowLeft className="h-4 w-4" />Find players</Link>;

  if (q.isLoading) return <div>{back}<PageLoading rows={1} /></div>;
  if (q.isError || !q.data) {
    const missing = q.error instanceof ApiError && q.error.code === 'not_found';
    return (
      <div>{back}
        {missing
          ? <EmptyState title="Player not found" body="They may have changed their name, or the account is no longer available." action={<LinkButton to="/players" variant="outline" size="sm">Search players</LinkButton>} />
          : <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      </div>
    );
  }

  const p = q.data;
  const owned = p.collection.map((c) => ({ ...c, def: animals[c.animalId] })).filter((c) => c.def)
    .sort((a, b) => Number(b.animalId === p.featuredAnimalId) - Number(a.animalId === p.featuredAnimalId) || rarityRank(b.def.rarity) - rarityRank(a.def.rarity) || b.level - a.level);
  const total = (catalogue.data ?? []).filter((e) => e.def.active).length || owned.length || 1;
  const score = collectionScoreOf(owned.map((c) => c.def));

  return (
    <div className="space-y-5">
      {back}

      <Card className="relative overflow-hidden">
        <PolyBackdrop theme={p.plus ? 'plus-twilight' : 'meadow'} seed={`profile-${p.playerId}`} cols={12} rows={5} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-white/92 via-white/75 to-white/20" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 p-5 sm:p-6">
          <Avatar animalId={p.avatarAnimalId} name={p.displayName} size={96} plus={p.plus} className="ring-4 ring-white" />
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="break-words font-display text-3xl font-bold leading-tight">{p.displayName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="lilac">{p.title}</Badge>
              <Badge tone="leaf">Level {p.level}</Badge>
              {p.plus && <Badge tone="lilac" icon={<Crown className="h-3 w-3" />}>Explorer Plus</Badge>}
              {p.isMe && <Badge tone="sun">This is you</Badge>}
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            {p.isMe ? <LinkButton to="/profile" variant="outline">Edit my profile</LinkButton> : <FriendButton playerId={p.playerId} name={p.displayName} isFriend={p.isFriend} size="md" />}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile icon={<PawPrint className="h-5 w-5" />} label="Animals" value={<>{owned.length}<span className="text-base font-semibold text-ink-mute"> / {total}</span></>} sub="collected" />
        <StatTile icon={<Star className="h-5 w-5" />} label="Collection score" value={score} sub="A display number, not a cash value" tone="sun" />
        <StatTile icon={<CalendarDays className="h-5 w-5" />} label="Playing since" value={<span className="text-xl">{formatDate(p.memberSince)}</span>} tone="lilac" />
      </div>

      <Card>
        <CardHeader title={p.isMe ? 'Your collection, as others see it' : `${p.displayName}’s collection`} icon={<Sparkles className="h-5 w-5" />} subtitle={`${owned.length} of ${total} animals`} />
        <CardBody className="space-y-4">
          <ProgressBar value={owned.length / total} label="Collection progress" className="h-3" />
          {owned.length === 0 ? (
            <EmptyState icon={<PawPrint className="h-7 w-7" />} title="No animals yet" body="Once they collect an animal, it appears here." className="py-8" />
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {owned.map((c) => (
                <li key={c.animalId} data-rarity={c.def.rarity} className="flex flex-col rounded-2xl bg-(--rar-soft)/60 p-3 ring-1 ring-(--rar)/25">
                  <div className="relative mx-auto w-full max-w-40">
                    <AnimalImage def={c.def} />
                    {c.animalId === p.featuredAnimalId && <span className="absolute left-0 top-0 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold text-sun-700 shadow-sm ring-1 ring-sun-200"><Star className="h-3 w-3 fill-sun-400 text-sun-400" aria-hidden="true" />Favourite</span>}
                  </div>
                  <p className="mt-2 truncate text-center font-display font-semibold">{c.def.name}</p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1"><RarityBadge rarity={c.def.rarity} /><span className="text-xs font-bold text-ink-mute">Level {c.level}</span></div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
