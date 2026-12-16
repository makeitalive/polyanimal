import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import { RARITY_BY_ID } from '@/config/rarity';
import { STAT_LABELS } from '@/config/game';
import { ProgressBar } from '@/components/ui/Progress';
import type { Rarity, Stats, StatKey } from '@/types';

export function RarityBadge({ rarity, className, showStars = true }: { rarity: Rarity; className?: string; showStars?: boolean }) {
  const r = RARITY_BY_ID[rarity];
  return (
    <span data-rarity={rarity} className={cn('inline-flex items-center gap-1 rounded-full bg-(--rar-soft) px-2.5 py-0.5 text-xs font-extrabold text-(--rar-ink) ring-1 ring-(--rar)/30', className)}>
      {showStars && <Star className="h-3 w-3 fill-(--rar) text-(--rar)" aria-hidden="true" />}
      {r.label}
    </span>
  );
}

const statTone: Record<StatKey, 'coral' | 'sky' | 'lilac' | 'sun'> = { vitality: 'coral', agility: 'sky', charm: 'lilac', curiosity: 'sun' };
const MAX_STAT = 20;

export function StatBars({ stats, className }: { stats: Stats; className?: string }) {
  return (
    <dl className={cn('space-y-2.5', className)}>
      {(Object.keys(STAT_LABELS) as StatKey[]).map((k) => (
        <div key={k} title={STAT_LABELS[k].hint}>
          <div className="mb-1 flex items-baseline justify-between text-sm">
            <dt className="font-bold text-ink-soft">{STAT_LABELS[k].label}</dt>
            <dd className="font-display font-semibold tabular-nums">{stats[k]}</dd>
          </div>
          <ProgressBar value={stats[k] / MAX_STAT} tone={statTone[k]} label={`${STAT_LABELS[k].label} ${stats[k]} of ${MAX_STAT}`} />
        </div>
      ))}
    </dl>
  );
}
