import { Coins, Gift, Info, Landmark, ShieldCheck, FlaskConical } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DEMO_NOTICE, GAME_COIN_NOTICE, MONTHLY_POOL_NOTICE, PURCHASE_NOTICE, REWARD_AVAILABILITY_NOTICE, REWARD_NOTICE } from '@/config/notices';

// The wording lives in src/config/notices.ts and can only be rendered verbatim through this component.
const KINDS = {
  reward: { title: 'Reward notice', text: REWARD_NOTICE, icon: Gift, cls: 'bg-lilac-50 text-lilac-600 ring-lilac-300/60 [&_p]:text-ink-soft' },
  coins: { title: 'Game Coins', text: GAME_COIN_NOTICE, icon: Coins, cls: 'bg-sun-50 text-sun-700 ring-sun-300/70 [&_p]:text-ink-soft' },
  purchase: { title: 'About purchases', text: PURCHASE_NOTICE, icon: ShieldCheck, cls: 'bg-sky-50 text-sky-700 ring-sky-200 [&_p]:text-ink-soft' },
  pool: { title: 'Monthly reward pool', text: MONTHLY_POOL_NOTICE, icon: Landmark, cls: 'bg-leaf-50 text-leaf-700 ring-leaf-200 [&_p]:text-ink-soft' },
  availability: { title: 'Reward availability', text: REWARD_AVAILABILITY_NOTICE, icon: Info, cls: 'bg-slate-50 text-slate-600 ring-slate-200 [&_p]:text-ink-soft' },
  demo: { title: 'Demo mode', text: DEMO_NOTICE, icon: FlaskConical, cls: 'bg-amber-50 text-amber-800 ring-amber-300/70 [&_p]:text-amber-900' },
} as const;

export type NoticeKind = keyof typeof KINDS;

export function Notice({ kind, className, extra }: { kind: NoticeKind; className?: string; extra?: ReactNode }) {
  const k = KINDS[kind];
  const Icon = k.icon;
  return (
    <aside className={cn('flex gap-3 rounded-2xl p-4 text-sm ring-1', k.cls, className)} aria-label={k.title}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-bold">{k.title}</p>
        <p className="leading-relaxed">{k.text}</p>
        {extra}
      </div>
    </aside>
  );
}
