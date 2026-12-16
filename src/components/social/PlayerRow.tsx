import { Link } from 'react-router-dom';
import { PawPrint } from 'lucide-react';
import { Avatar } from '@/components/layout/Avatar';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { FriendButton } from './FriendButton';
import type { PlayerSummary } from '@/types';

/** One player in a list: avatar, name and basics on the left, actions on their own line on a phone. */
export function PlayerRow({ p }: { p: PlayerSummary }) {
  const href = p.isMe ? '/profile' : `/players/${p.playerId}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-ink/8 sm:p-4">
      <Link to={href} className="flex min-w-0 flex-1 basis-56 items-center gap-3.5 rounded-xl" aria-label={p.isMe ? `${p.displayName} (you)` : `Visit ${p.displayName}'s profile`}>
        <Avatar animalId={p.avatarAnimalId} name={p.displayName} size={52} plus={p.plus} />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display font-semibold">
            <span className="truncate">{p.displayName}</span>
            {p.isMe && <Badge tone="leaf">You</Badge>}
            {p.plus && <Badge tone="lilac">Plus</Badge>}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-mute">
            <span className="truncate">{p.title} · Level {p.level}</span>
            <span className="inline-flex shrink-0 items-center gap-1"><PawPrint className="h-3 w-3" aria-hidden="true" />{p.animalsOwned}</span>
          </span>
        </span>
      </Link>
      <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2.5 sm:w-auto">
        {p.isMe ? (
          <LinkButton to="/profile" size="sm" variant="outline">Edit profile</LinkButton>
        ) : (
          <>
            <LinkButton to={href} size="sm" variant="soft">Visit profile</LinkButton>
            <FriendButton playerId={p.playerId} name={p.displayName} isFriend={p.isFriend} />
          </>
        )}
      </div>
    </li>
  );
}
