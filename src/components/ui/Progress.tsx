import { cn } from '@/lib/cn';

const fills = {
  leaf: 'bg-leaf-400',
  sun: 'bg-sun-400',
  lilac: 'bg-lilac-500',
  coral: 'bg-coral-400',
  sky: 'bg-sky-400',
} as const;

export function ProgressBar({ value, tone = 'leaf', className, label }: { value: number; tone?: keyof typeof fills; className?: string; label?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className={cn('h-2.5 w-full overflow-hidden rounded-full bg-ink/8', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out', fills[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Circular progress with children in the centre. */
export function Ring({ value, size = 64, stroke = 7, color = 'var(--color-leaf-400)', track = 'rgb(27 58 43 / 0.09)', children, className }: {
  value: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode; className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <div className={cn('relative grid place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} className="transition-[stroke-dashoffset] duration-700 ease-out" />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}
