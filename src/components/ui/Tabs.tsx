import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<T extends string> { id: T; label: ReactNode; badge?: ReactNode }

/** Segmented control. Scrolls sideways on small screens instead of wrapping. */
export function Tabs<T extends string>({ items, value, onChange, className, label = 'Sections' }: { items: TabItem<T>[]; value: T; onChange: (v: T) => void; className?: string; label?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cn('scrollbar-none flex gap-1.5 overflow-x-auto rounded-2xl bg-leaf-100/70 p-1.5', className)}>
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={cn(
            'flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-4 font-display text-[0.95rem] font-semibold transition',
            value === it.id ? 'bg-white text-leaf-800 shadow-sm' : 'text-ink-soft hover:bg-white/60',
          )}
        >
          {it.label}
          {it.badge}
        </button>
      ))}
    </div>
  );
}

export function Chip({ active, onClick, children, className }: { active?: boolean; onClick?: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn('min-h-9 shrink-0 rounded-full border-2 px-3.5 text-sm font-bold transition', active ? 'border-leaf-500 bg-leaf-500 text-white' : 'border-leaf-200 bg-white text-ink-soft hover:border-leaf-400', className)}
    >
      {children}
    </button>
  );
}
