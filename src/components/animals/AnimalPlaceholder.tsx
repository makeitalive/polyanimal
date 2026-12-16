import { cn } from '@/lib/cn';

/** Clean stand-in shown when an animal's asset is missing. Deliberately NOT an animal drawing. */
export function AnimalPlaceholder({ className, label = 'Image coming soon' }: { className?: string; label?: string }) {
  return (
    <div className={cn('flex h-full w-full flex-col items-center justify-center gap-2 text-ink-mute', className)} role="img" aria-label={label}>
      <svg viewBox="0 0 64 64" className="h-1/2 w-1/2 max-h-24 max-w-24" aria-hidden="true">
        <polygon points="32,8 54,24 46,52 18,52 10,24" fill="#d8f3e1" stroke="#b2e6c6" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="32,8 54,24 32,30" fill="#e6f8ec" />
        <polygon points="10,24 32,30 18,52" fill="#c5ebd2" />
        <polygon points="32,30 54,24 46,52" fill="#b2e6c6" />
        <circle cx="32" cy="34" r="3.2" fill="#fff" opacity=".9" />
      </svg>
      <span className="text-xs font-semibold">{label}</span>
    </div>
  );
}
