import { useEffect, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Search, Users, X } from 'lucide-react';
import { SOCIAL } from '@/config/game';
import { useGameQuery } from '@/hooks/useGame';
import { PlayerRow } from '@/components/social/PlayerRow';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const ListSkeleton = () => <div className="space-y-3" aria-hidden="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[4.5rem] rounded-2xl" />)}</div>;

export default function Players() {
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const tooShort = query.length > 0 && query.length < SOCIAL.searchMinChars;
  const searching = query.length >= SOCIAL.searchMinChars;

  const results = useGameQuery('searchPlayers', [searching ? query : ''], { placeholderData: keepPreviousData, enabled: !tooShort });
  const friends = useGameQuery('listFriends');

  return (
    <div className="space-y-5">
      <PageHeader title="Find players" subtitle="Look up another keeper by name, visit their profile to see the animals they’ve collected, and add them as a friend." />

      <Card>
        <CardBody className="space-y-2">
          <label htmlFor="player-search" className="block text-sm font-bold text-ink-soft">Search by display name</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-mute" aria-hidden="true" />
            <Input id="player-search" type="search" inputMode="search" autoComplete="off" enterKeyHint="search" placeholder="e.g. Mango" value={text} maxLength={SOCIAL.searchMaxChars}
              onChange={(e) => setText(e.target.value)} className="pl-11 pr-11" aria-describedby="player-search-hint" />
            {text && (
              <button type="button" aria-label="Clear search" onClick={() => setText('')} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink-mute hover:bg-leaf-100">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <p id="player-search-hint" className="text-xs text-ink-mute">
            {tooShort ? `Type at least ${SOCIAL.searchMinChars} characters.` : 'You’ll only ever see a player’s name, picture, title, level and collection — nothing about their coins or rewards.'}
          </p>
        </CardBody>
      </Card>

      <section aria-labelledby="results-title">
        <h2 id="results-title" className="mb-3 font-display text-xl font-semibold">{searching ? `Results for “${query}”` : 'Players to meet'}</h2>
        {tooShort ? null : results.isLoading ? <ListSkeleton /> : results.isError ? <ErrorState error={results.error} onRetry={() => results.refetch()} /> : results.data!.length === 0 ? (
          <EmptyState icon={<Search className="h-7 w-7" />} title="No players found" body="Check the spelling, or try a shorter part of the name." />
        ) : (
          <ul className="space-y-3" aria-live="polite">{results.data!.map((p) => <PlayerRow key={p.playerId} p={p} />)}</ul>
        )}
      </section>

      <Card>
        <CardHeader title="My friends" icon={<Users className="h-5 w-5" />} subtitle="Friends are a quick way back to someone’s profile. It’s one-way — no messages, no trading." />
        <CardBody>
          {friends.isLoading ? <ListSkeleton /> : friends.isError ? <ErrorState error={friends.error} onRetry={() => friends.refetch()} /> : friends.data!.length === 0 ? (
            <EmptyState icon={<Users className="h-7 w-7" />} title="No friends yet" body="Search for a keeper above, or tap a player on the leaderboard, then choose Add friend." className="py-8" />
          ) : (
            <ul className="space-y-3">{friends.data!.map((p) => <PlayerRow key={p.playerId} p={p} />)}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
