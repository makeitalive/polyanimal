import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} aria-hidden="true" />;

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-card border-2 border-dashed border-leaf-200 bg-white/70 px-6 py-10 text-center', className)}>
      <span className="grid h-14 w-14 place-items-center rounded-full bg-leaf-100 text-leaf-600">{icon ?? <Inbox className="h-7 w-7" />}</span>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {body && <p className="max-w-md text-sm text-ink-soft">{body}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, className, title = 'Something went wrong' }: { error: unknown; onRetry?: () => void; className?: string; title?: string }) {
  const message = error instanceof Error ? error.message : 'Please try again.';
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 rounded-card bg-red-50 px-6 py-8 text-center ring-1 ring-red-200', className)}>
      <span className="grid h-12 w-12 place-items-center rounded-full bg-red-100 text-red-600"><AlertTriangle className="h-6 w-6" /></span>
      <h3 className="font-display text-lg font-semibold text-red-800">{title}</h3>
      <p className="max-w-md text-sm text-red-700">{message}</p>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-ink-mute', className)}>
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PageLoading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <Skeleton className="h-28 w-full rounded-card" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-card" />)}
      </div>
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-40 w-full rounded-card" />)}
    </div>
  );
}
