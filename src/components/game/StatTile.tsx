import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';

const tones = {
  sun: 'bg-sun-50 text-sun-700 ring-sun-200',
  leaf: 'bg-leaf-50 text-leaf-700 ring-leaf-200',
  lilac: 'bg-lilac-50 text-lilac-600 ring-lilac-100',
  coral: 'bg-coral-100/60 text-coral-600 ring-coral-100',
} as const;

export function StatTile({ icon, label, value, sub, tone = 'leaf', to, className }: { icon: ReactNode; label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: keyof typeof tones; to?: string; className?: string }) {
  const inner = (
    <>
      <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-2xl ring-1', tones[tone])}>{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-mute">{label}</p>
        <div className="font-display text-2xl font-bold leading-tight tabular-nums">{value}</div>
        {sub && <p className="mt-0.5 text-xs text-ink-mute">{sub}</p>}
      </div>
    </>
  );
  const cls = cn('flex items-start gap-3 rounded-card bg-white p-4 shadow-card', to && 'transition hover:-translate-y-0.5 hover:shadow-pop', className);
  return to ? <Link to={to} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
