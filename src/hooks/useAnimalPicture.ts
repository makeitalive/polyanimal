import { useEffect, useState } from 'react';
import type { AnimalDef } from '@/types';
import { assetUrl } from '@/lib/assets';
import { getModelThumbnail } from '@/three/thumbnails';

export type PictureStatus = 'loading' | 'ready' | 'missing';

/**
 * Resolves the picture for an animal from the central config, in this order:
 *   1. def.image  — an optional 2-D picture, shown as-is
 *   2. def.model  — the 3-D model, rendered once to a square picture
 *   3. nothing    — the caller shows the clean placeholder
 */
export function useModelPicture(model: string | null | undefined, image?: string) {
  const [state, setState] = useState<{ src: string | null; status: PictureStatus }>(() =>
    image ? { src: assetUrl(image), status: 'ready' } : model ? { src: null, status: 'loading' } : { src: null, status: 'missing' },
  );
  useEffect(() => {
    let alive = true;
    if (image) {
      setState({ src: assetUrl(image), status: 'ready' });
    } else if (model) {
      setState((s) => (s.src ? s : { src: null, status: 'loading' }));
      getModelThumbnail(assetUrl(model)).then(
        (src) => alive && setState({ src, status: 'ready' }),
        () => alive && setState({ src: null, status: 'missing' }),
      );
    } else {
      setState({ src: null, status: 'missing' });
    }
    return () => { alive = false; };
  }, [model, image]);
  return { ...state, markMissing: () => setState({ src: null, status: 'missing' }) };
}

export function useAnimalPicture(def: Pick<AnimalDef, 'model' | 'image'> | null | undefined) {
  return useModelPicture(def?.model, def?.image);
}
