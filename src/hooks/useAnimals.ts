import { useMemo } from 'react';
import { useGameQuery } from './useGame';
import { ANIMAL_BY_ID } from '@/config/animals';
import type { AnimalDef } from '@/types';

/** id → animal definition. Uses the live catalogue (incl. admin edits) and falls back to the config file. */
export function useAnimalMap(): Record<string, AnimalDef> {
  const { data } = useGameQuery('listCollection', [], { staleTime: 30_000 });
  return useMemo(() => {
    const map: Record<string, AnimalDef> = { ...ANIMAL_BY_ID };
    data?.forEach((e) => { map[e.def.id] = e.def; });
    return map;
  }, [data]);
}
