import { COSMETIC_BY_ID, DECOR_BY_ID } from '@/config/cosmetics';
import { useAnimalMap } from '@/hooks/useAnimals';
import { AnimalImage, ModelImage } from '@/components/animals/AnimalImage';
import { CosmeticSwatch } from './CosmeticSwatch';
import type { Grant } from '@/types';
import { cn } from '@/lib/cn';

export function useGrantInfo() {
  const animals = useAnimalMap();
  return (g: Grant) => {
    if (g.kind === 'animal') return { name: animals[g.id]?.name ?? g.id, kind: 'Animal' };
    if (g.kind === 'cosmetic') return { name: COSMETIC_BY_ID[g.id]?.name ?? g.id, kind: COSMETIC_BY_ID[g.id]?.slot ?? 'Cosmetic' };
    return { name: DECOR_BY_ID[g.id]?.name ?? g.id, kind: 'Habitat pack' };
  };
}

/** Visual for one item inside a product: animal picture, cosmetic swatch, or habitat prop. */
export function GrantThumb({ grant, className }: { grant: Grant; className?: string }) {
  const animals = useAnimalMap();
  if (grant.kind === 'animal') {
    const def = animals[grant.id];
    return <div className={cn('rounded-2xl bg-leaf-50 p-1', className)}>{def ? <AnimalImage def={def} /> : null}</div>;
  }
  if (grant.kind === 'cosmetic') {
    const c = COSMETIC_BY_ID[grant.id];
    return c ? <CosmeticSwatch cosmetic={c} className={className} /> : null;
  }
  const pack = DECOR_BY_ID[grant.id];
  const piece = pack?.pieces[0];
  return <div className={cn('rounded-2xl bg-leaf-50 p-1', className)}>{piece ? <ModelImage model={piece.model} alt={pack.name} /> : null}</div>;
}
