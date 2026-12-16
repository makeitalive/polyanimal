import { Link } from 'react-router-dom';
import { Check, Lock, Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { CollectionEntry } from '@/types';
import { Coins } from '@/components/game/Money';
import { AnimalImage } from './AnimalImage';
import { AnimalStage } from './AnimalStage';
import { RarityBadge } from './AnimalBits';

export function AnimalCard({ entry, featured, className }: { entry: CollectionEntry; featured?: boolean; className?: string }) {
  const { def, owned } = entry;
  return (
    <Link
      to={`/collection/${def.id}`}
      data-rarity={def.rarity}
      className={cn('group block rounded-card bg-white p-2.5 shadow-card transition duration-200 hover:-translate-y-1 hover:shadow-pop focus-visible:-translate-y-1', className)}
      aria-label={`${def.name}, ${def.rarity}, ${owned ? `level ${owned.level}` : 'not collected'}`}
    >
      <AnimalStage def={def} display={owned?.display} owned={!!owned} rounded="rounded-[1.4rem]">
        <div className="p-3 pb-2">
          <AnimalImage def={def} className="transition-transform duration-300 group-hover:scale-[1.04]" />
        </div>
        <div className="absolute left-2 top-2"><RarityBadge rarity={def.rarity} /></div>
        {owned ? (
          <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-0.5 font-display text-xs font-bold text-leaf-800 shadow-sm">Lv {owned.level}</span>
        ) : (
          <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-ink-mute shadow-sm" title="Not collected yet">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
        {featured && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-sun-400 px-2 py-0.5 text-[0.7rem] font-extrabold text-ink shadow-sm">
            <Star className="h-3 w-3 fill-current" aria-hidden="true" /> Featured
          </span>
        )}
      </AnimalStage>
      <div className="px-1.5 pb-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-semibold leading-tight">{def.name}</h3>
            <p className="truncate text-xs font-semibold text-ink-mute">{def.title}</p>
          </div>
          {owned && <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-leaf-100 text-leaf-600" title="Collected"><Check className="h-4 w-4" /></span>}
        </div>
        {!owned && (
          <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-ink-soft">
            <Coins amount={def.acquisition.coinPrice} iconClassName="h-4 w-4" className="text-sm" />
            {!entry.unlocked && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Level {def.acquisition.minPlayerLevel}</span>}
          </div>
        )}
      </div>
    </Link>
  );
}
