import { Check, UserPlus } from 'lucide-react';
import { api } from '@/api';
import { useKeyedMutation } from '@/hooks/useGame';
import { Button } from '@/components/ui/Button';

/** Add / remove a friend. One-way, instant, and the server treats a repeat tap as a no-op. */
export function FriendButton({ playerId, name, isFriend, size = 'sm' }: { playerId: string; name: string; isFriend: boolean; size?: 'sm' | 'md' }) {
  const toggle = useKeyedMutation(
    () => (isFriend ? api.removeFriend(playerId) : api.addFriend(playerId)),
    { success: () => (isFriend ? `Removed ${name} from your friends.` : `Added ${name} as a friend.`) },
  );
  return (
    <Button
      size={size}
      variant={isFriend ? 'outline' : 'primary'}
      loading={toggle.isPending}
      icon={isFriend ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
      aria-pressed={isFriend}
      aria-label={isFriend ? `${name} is your friend. Tap to remove.` : `Add ${name} as a friend`}
      onClick={() => toggle.mutate()}
    >
      {isFriend ? 'Friends' : 'Add friend'}
    </Button>
  );
}
