import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  leaf: 'bg-leaf-100 text-leaf-800',
  sun: 'bg-sun-100 text-sun-700',
  coral: 'bg-coral-100 text-coral-600',
  lilac: 'bg-lilac-100 text-lilac-600',
  sky: 'bg-sky-100 text-sky-700',
  gray: 'bg-slate-100 text-slate-600',
  red: 'bg-red-100 text-red-700',
  demo: 'bg-amber-100 text-amber-800 ring-1 ring-amber-300/70',
} as const;

export type Tone = keyof typeof tones;

export function Badge({ tone = 'leaf', icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold', tones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** Marks sample data so it is never mistaken for a real financial record. */
export function DemoTag({ className }: { className?: string }) {
  return <Badge tone="demo" className={cn('uppercase tracking-wider', className)}>Demo</Badge>;
}
