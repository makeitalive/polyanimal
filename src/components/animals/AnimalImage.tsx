import { cn } from '@/lib/cn';
import type { AnimalDef } from '@/types';
import { useAnimalPicture, useModelPicture } from '@/hooks/useAnimalPicture';
import { AnimalPlaceholder } from './AnimalPlaceholder';

interface Props {
  def: Pick<AnimalDef, 'name' | 'model' | 'image'> | null | undefined;
  className?: string;
  /** Extra classes for the <img> (never use these to stretch it). */
  imgClassName?: string;
}

/** The animal's picture in a fixed square box. object-contain ⇒ aspect ratio is always preserved. */
export function AnimalImage({ def, className, imgClassName }: Props) {
  const pic = useAnimalPicture(def);
  return (
    <div className={cn('relative aspect-square w-full', className)}>
      {pic.status === 'loading' && <div className="skeleton absolute inset-[12%] rounded-full opacity-70" aria-hidden="true" />}
      {pic.status === 'missing' && <AnimalPlaceholder />}
      {pic.status === 'ready' && pic.src && (
        <img
          src={pic.src}
          alt={def?.name ?? 'Animal'}
          draggable={false}
          onError={pic.markMissing}
          className={cn('h-full w-full select-none object-contain animate-pop', imgClassName)}
        />
      )}
    </div>
  );
}

/** Same behaviour for any model (e.g. habitat props in the marketplace). */
export function ModelImage({ model, alt, className }: { model: string; alt: string; className?: string }) {
  const pic = useModelPicture(model);
  return (
    <div className={cn('relative aspect-square w-full', className)}>
      {pic.status === 'loading' && <div className="skeleton absolute inset-[15%] rounded-2xl opacity-70" aria-hidden="true" />}
      {pic.status === 'missing' && <AnimalPlaceholder label="Preview unavailable" />}
      {pic.status === 'ready' && pic.src && <img src={pic.src} alt={alt} draggable={false} onError={pic.markMissing} className="h-full w-full select-none object-contain animate-pop" />}
    </div>
  );
}
