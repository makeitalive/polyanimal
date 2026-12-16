import { lazy, Suspense, useCallback, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import type { ZooCanvasProps } from './ZooCanvas';

// three.js is heavy, so the live zoo is loaded on demand.
const Canvas = lazy(() => import('./ZooCanvas'));

type Props = Omit<ZooCanvasProps, 'onLoaded'> & {
  /** Shown instead of the 3-D view if WebGL or a model is unavailable. */
  fallback: ReactNode;
  /** Called once the zoo is on screen (so the page can hold back other heavy work until then). */
  onReady?: () => void;
};

/** The 3-D zoo: drag to look around, pinch or scroll to zoom, tap an animal. */
export function ZooView({ fallback, onReady, ...props }: Props) {
  const [loaded, setLoaded] = useState(false);
  const onLoaded = useCallback(() => { setLoaded(true); onReady?.(); }, [onReady]);
  return (
    <div className="relative h-full w-full">
      {!loaded && (
        <div className="absolute inset-0 grid place-items-center" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-3 text-ink-mute">
            <div className="skeleton h-24 w-24 rounded-full opacity-70" aria-hidden="true" />
            <span className="font-display text-base font-semibold">Setting up the zoo…</span>
          </div>
        </div>
      )}
      <ErrorBoundary fallback={fallback} onError={() => onReady?.()}>
        <Suspense fallback={null}>
          <div className={cn('h-full w-full transition-opacity duration-700', loaded ? 'opacity-100' : 'opacity-0')}>
            <Canvas {...props} onLoaded={onLoaded} />
          </div>
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
