import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatCoins, formatPeso } from '@/lib/format';

/** Low-poly Game Coin. Not a currency symbol for real money. */
export function CoinIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('h-5 w-5 shrink-0', className)} aria-hidden="true">
      <polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8" fill="#ffc83d" stroke="#d98f0a" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points="8,2 16,2 12,12" fill="#ffe595" />
      <polygon points="16,2 22,8 12,12" fill="#ffd75e" />
      <polygon points="2,8 8,2 12,12" fill="#ffd75e" />
      <polygon points="12,12 22,16 16,22" fill="#f7b11a" />
      <polygon points="12,12 8,22 2,16" fill="#f0a410" />
      <polygon points="12,7 13.5,10.5 17,11 14.3,13.4 15,17 12,15.2 9,17 9.7,13.4 7,11 10.5,10.5" fill="#fff6d6" opacity=".95" />
    </svg>
  );
}

export function Coins({ amount, sign, className, iconClassName }: { amount: number; sign?: boolean; className?: string; iconClassName?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 font-display font-semibold tabular-nums', className)}>
      <CoinIcon className={iconClassName} />
      {formatCoins(amount, { sign })}
    </span>
  );
}

export const Peso = ({ centavos, className, compact }: { centavos: number; className?: string; compact?: boolean }) => (
  <span className={cn('font-display font-semibold tabular-nums', className)}>{formatPeso(centavos, { compact })}</span>
);

/** Counts smoothly up/down to `value`. */
export function useAnimatedNumber(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    if (a === value) return;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(a + (value - a) * eased);
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, ms]);
  return shown;
}

export function AnimatedCoins({ amount, className }: { amount: number; className?: string }) {
  const n = useAnimatedNumber(amount);
  return <Coins amount={n} className={className} />;
}
