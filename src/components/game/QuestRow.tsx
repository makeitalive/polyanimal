import { Link } from 'react-router-dom';
import { ArrowRight, Check, Crown, Gift, Lock } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { QuestView } from '@/types';
import { timeUntil } from '@/lib/format';
import { PLUS_DESTINATION, questDestination } from '@/lib/quests';
import { buttonClass, Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/Progress';
import { CoinIcon } from './Money';

export function RewardChips({ coins, xp, points, item, className }: { coins: number; xp: number; points: number; item?: string; className?: string }) {
  return (
    <span className={cn('flex flex-wrap items-center gap-1.5 text-xs font-bold', className)}>
      {coins > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-sun-100 px-2 py-0.5 text-sun-700"><CoinIcon className="h-3.5 w-3.5" />{coins}</span>}
      {xp > 0 && <span className="rounded-full bg-lilac-100 px-2 py-0.5 text-lilac-600">{xp} XP</span>}
      {points > 0 && <span className="rounded-full bg-leaf-100 px-2 py-0.5 text-leaf-700">{points} pts</span>}
      {item && <span className="inline-flex items-center gap-1 rounded-full bg-coral-100 px-2 py-0.5 text-coral-600"><Gift className="h-3 w-3" />{item}</span>}
    </span>
  );
}

interface Props {
  quest: QuestView;
  onClaim?: (instanceKey: string) => void;
  claiming?: boolean;
  itemName?: string;
  compact?: boolean;
}

/**
 * One quest. Tapping anywhere on an unfinished quest takes the player to the place where they can
 * progress it: an invisible link covers the card, and the visible "Go" button (the keyboard and
 * screen-reader target) sits above it. Claimable quests have no link, so claiming never navigates.
 */
export function QuestRow({ quest, onClaim, claiming, itemName, compact }: Props) {
  const { def, status } = quest;
  const done = status === 'claimed';
  const dest = status === 'locked' ? PLUS_DESTINATION : questDestination(def.metric);
  const goes = status === 'in_progress' || status === 'locked';
  return (
    <li className={cn('relative flex flex-col gap-3 rounded-2xl p-3.5 ring-1 transition sm:flex-row sm:items-center',
      done ? 'bg-leaf-50/70 ring-leaf-100' : status === 'claimable' ? 'bg-sun-50 ring-sun-300' : status === 'locked' ? 'bg-slate-50 ring-slate-200' : 'bg-white ring-ink/8',
      goes && 'hover:-translate-y-px hover:ring-leaf-300 hover:shadow-card')}>
      {goes && <Link to={dest.to} tabIndex={-1} aria-hidden="true" className="absolute inset-0 rounded-2xl" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className={cn('truncate font-display text-base font-semibold', done && 'text-ink-mute line-through decoration-leaf-400/70')}>{def.title}</h3>
          {def.cadence === 'plus' && <span className="inline-flex items-center gap-1 rounded-full bg-lilac-100 px-2 py-0.5 text-[0.65rem] font-extrabold uppercase text-lilac-600"><Crown className="h-3 w-3" />Plus</span>}
          {quest.endsAt && !done && !compact && <span className="ml-auto shrink-0 text-xs font-semibold text-ink-mute">ends in {timeUntil(quest.endsAt)}</span>}
        </div>
        {!compact && <p className="text-sm text-ink-soft">{def.description}</p>}
        {status !== 'locked' && (
          <div className="mt-2 flex items-center gap-3">
            <ProgressBar value={quest.progress / quest.target} tone={status === 'claimable' || done ? 'leaf' : 'sun'} className="max-w-48 flex-1" label={`${def.title} progress`} />
            <span className="text-xs font-bold tabular-nums text-ink-mute">{quest.progress}/{quest.target}</span>
          </div>
        )}
        <RewardChips coins={def.rewardCoins} xp={def.rewardXp} points={def.rewardPoints} item={itemName} className="mt-2" />
      </div>
      <div className="shrink-0 sm:w-32">
        {status === 'claimable' && <Button variant="sun" size="sm" block loading={claiming} onClick={() => onClaim?.(quest.instanceKey)}>Claim</Button>}
        {done && <span className="inline-flex items-center gap-1 text-sm font-bold text-leaf-700"><Check className="h-4 w-4" />Claimed</span>}
        {goes && (
          <Link to={dest.to} aria-label={status === 'locked' ? `Explorer Plus — ${def.title}` : `Go: ${dest.label} — ${def.title}`}
            className={buttonClass(status === 'locked' ? 'outline' : 'primary', 'sm', true)}>
            {status === 'locked' ? <><Lock className="h-4 w-4" />Explorer Plus</> : <>Go: {dest.label}<ArrowRight className="h-4 w-4" /></>}
          </Link>
        )}
      </div>
    </li>
  );
}
