import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-9 w-9', className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#2fa066" />
      <polygon points="32,10 52,26 44,50 20,50 12,26" fill="#ffc83d" />
      <polygon points="32,10 52,26 32,30" fill="#ffd75e" />
      <polygon points="12,26 32,30 20,50" fill="#f7b11a" />
      <polygon points="32,30 52,26 44,50" fill="#ff8f73" />
      <polygon points="32,30 44,50 20,50" fill="#ff7b5c" />
    </svg>
  );
}

export function Logo({ className, small }: { className?: string; small?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className={small ? 'h-8 w-8' : 'h-10 w-10'} />
      <span className={cn('font-display leading-none', small && 'hidden min-[460px]:block')}>
        <span className={cn('block font-bold text-ink', small ? 'text-lg' : 'text-xl')}>Poly Animal</span>
        <span className={cn('block font-semibold text-leaf-600', small ? 'text-sm' : 'text-base')}>World</span>
      </span>
    </span>
  );
}
