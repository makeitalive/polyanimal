import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { COSMETIC_BY_ID, DEFAULT_DISPLAY } from '@/config/cosmetics';
import { HABITAT_BACKDROP, PolyBackdrop } from './PolyBackdrop';
import type { AnimalDef, AnimalDisplay } from '@/types';

interface Props {
  def: Pick<AnimalDef, 'id' | 'habitat' | 'rarity'>;
  display?: AnimalDisplay | null;
  /** Unowned animals use a calmer habitat backdrop and a dashed frame. */
  owned?: boolean;
  children?: ReactNode;
  className?: string;
  innerClassName?: string;
  rounded?: string;
}

/**
 * The "photo frame" for an animal: low-poly backdrop + cosmetic frame + rarity glow.
 * The animal picture itself is only ever placed on top — never filtered, tinted or stretched.
 */
export function AnimalStage({ def, display, owned = true, children, className, innerClassName, rounded = 'rounded-[1.6rem]' }: Props) {
  const d = display ?? DEFAULT_DISPLAY;
  const backdrop = owned ? d.backdrop : HABITAT_BACKDROP[def.habitat];
  const frame = COSMETIC_BY_ID[d.frame] ?? COSMETIC_BY_ID.wood;
  const [c0, c1] = [frame.colors[0], frame.colors[1] ?? frame.colors[0]];
  const shiny = d.frame === 'gold-leaf' || d.frame === 'plus-explorer';

  return (
    <div
      data-rarity={def.rarity}
      className={cn('relative p-[5px] shadow-[0_0_0_1px_rgb(27_58_43/0.05)]', rounded, def.rarity === 'legendary' && owned && 'shadow-[0_0_22px_var(--rar-glow)]', def.rarity === 'epic' && owned && 'shadow-[0_0_16px_var(--rar-glow)]', className)}
      style={{ background: owned ? `linear-gradient(135deg, ${c0}, ${c1})` : 'repeating-linear-gradient(135deg, #cfe3d6 0 8px, #e4f0e8 8px 16px)' }}
    >
      <div className={cn('relative isolate overflow-hidden bg-white', rounded === 'rounded-[1.6rem]' ? 'rounded-[1.3rem]' : rounded, innerClassName)}>
        <PolyBackdrop theme={backdrop} seed={`${def.id}:${backdrop}`} className="absolute inset-0 -z-10 h-full w-full" />
        {children}
        {shiny && owned && <div className="legendary-sheen pointer-events-none absolute inset-0" aria-hidden="true" />}
      </div>
    </div>
  );
}
