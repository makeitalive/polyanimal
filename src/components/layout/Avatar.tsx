import { Crown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAnimalMap } from '@/hooks/useAnimals';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';

interface AvatarProps {
  animalId: string | null | undefined;
  name: string;
  size?: number;
  /** Explorer Plus member: a violet border (and a small crown on larger avatars). */
  plus?: boolean;
  className?: string;
}

/** Player avatar: the chosen animal's picture on a low-poly disc (falls back to initials). */
export function Avatar({ animalId, name, size = 40, plus = false, className }: AvatarProps) {
  const map = useAnimalMap();
  const def = animalId ? map[animalId] : null;

  const picture = (
    <>
      <PolyBackdrop theme="meadow" seed={animalId ?? name} cols={4} rows={4} className="absolute inset-0 h-full w-full" />
      {def ? (
        <span className="relative block h-[88%] w-[88%]"><AnimalImage def={def} /></span>
      ) : (
        <span className="relative font-display font-bold text-leaf-800" style={{ fontSize: Math.max(11, size * 0.4) }}>{name.slice(0, 1).toUpperCase()}</span>
      )}
    </>
  );

  if (!plus) {
    return (
      <span className={cn('relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-leaf-100 ring-2 ring-white shadow-sm', className)} style={{ width: size, height: size }}>
        {picture}
      </span>
    );
  }

  // Violet border drawn inside the same box, so an avatar is the same size with or without it.
  const border = Math.max(3, Math.round(size / 12));
  const chip = Math.round(size * 0.34);
  return (
    <span className={cn('relative inline-block shrink-0 rounded-full shadow-sm', className)} style={{ width: size, height: size }} title="Explorer Plus member">
      <span aria-hidden="true" className="absolute inset-0 rounded-full bg-gradient-to-br from-lilac-300 via-lilac-500 to-lilac-600" />
      <span className="absolute grid place-items-center overflow-hidden rounded-full bg-leaf-100 ring-2 ring-white" style={{ inset: border }}>
        {picture}
      </span>
      {size >= 36 && (
        <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full bg-lilac-600 text-white ring-2 ring-white" style={{ width: chip, height: chip }}>
          <Crown style={{ width: chip * 0.58, height: chip * 0.58 }} />
        </span>
      )}
      <span className="sr-only">Explorer Plus member</span>
    </span>
  );
}
