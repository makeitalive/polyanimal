import { lazy, Suspense, useState } from 'react';
import { cn } from '@/lib/cn';
import type { AnimalDef, AnimalDisplay } from '@/types';
import { DEFAULT_DISPLAY } from '@/config/cosmetics';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AnimalPlaceholder } from './AnimalPlaceholder';
import { AnimalImage } from './AnimalImage';

// three.js is heavy, so the live viewer is loaded on demand — list pages only use thumbnails.
const Canvas = lazy(() => import('./AnimalViewerCanvas'));

interface Props {
  def: AnimalDef;
  display?: AnimalDisplay;
  /** Which of def.clips to play (by clip id, e.g. 'idle', 'roar'). */
  clipId?: string;
  autoRotate?: boolean;
  className?: string;
}

/** Interactive 3-D view of one animal: drag to orbit, pinch/scroll to zoom. */
export function AnimalViewer({ def, display = DEFAULT_DISPLAY, clipId = 'idle', autoRotate = true, className }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [touched, setTouched] = useState(false);

  if (!def.model) return <FlatFallback def={def} className={className} />;

  return (
    <div className={cn('relative h-full w-full', className)}>
      {!loaded && <div className="skeleton absolute inset-[18%] rounded-full opacity-60" aria-hidden="true" />}
      <ErrorBoundary resetKey={def.id} fallback={<FlatFallback def={def} />}>
        <Suspense fallback={null}>
          <div className={cn('h-full w-full transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0')}>
            <Canvas def={def} display={display} clipId={clipId} autoRotate={autoRotate && !touched} onLoaded={() => setLoaded(true)} onInteract={() => setTouched(true)} />
          </div>
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

/** If WebGL or the model is unavailable: the rendered picture, or the clean placeholder. */
function FlatFallback({ def, className }: { def: AnimalDef; className?: string }) {
  return (
    <div className={cn('flex h-full w-full items-center justify-center', className)}>
      <div className="aspect-square h-full max-h-full max-w-full">{def.model || def.image ? <AnimalImage def={def} /> : <AnimalPlaceholder />}</div>
    </div>
  );
}
