import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronDown, FlaskConical, RotateCcw, Shield, User, UserPlus } from 'lucide-react';
import { api } from '@/api';
import { formatDate } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { useGameQuery } from '@/hooks/useGame';
import { useToast } from '@/components/ui/Toast';

/** Persistent reminder that everything is sample data, plus helpers to try time-based features. */
export function DemoBar() {
  const { session, setSession } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const now = useGameQuery('demoNow', [], { enabled: !!session });

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const run = async (label: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries();
      toast.info(label);
      after?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not do that.');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  const switchTo = (as: 'player' | 'admin' | 'new') => run(as === 'admin' ? 'Signed in as the demo admin' : as === 'new' ? 'Started as a brand-new player' : 'Signed in as the demo player', async () => {
    setSession(await api.signInDemo(as));
  }, () => nav(as === 'admin' ? '/admin' : '/'));

  const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-ink-soft hover:bg-leaf-100 disabled:opacity-50';

  return (
    // z-50: the open menu hangs below this bar, so the bar must stack above the sticky app header (z-40) or the header hides the menu's top items.
    <div className="relative z-50 border-b border-amber-300/60 bg-amber-100 text-amber-950" ref={ref}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5 text-xs sm:text-sm">
        <p className="flex min-w-0 items-center gap-2 font-semibold">
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate"><strong className="uppercase tracking-wider">Demo mode</strong> · sample data · no payments, no payouts</span>
        </p>
        <div className="flex shrink-0 items-center gap-3">
          {now.data && <span className="hidden items-center gap-1 font-semibold sm:flex"><CalendarClock className="h-4 w-4" />{formatDate(now.data, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>}
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-amber-950 px-3 font-bold text-amber-50">
            Demo tools <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {open && (
        <div className="absolute right-3 top-full z-50 mt-1 max-h-[calc(100dvh-4rem)] w-72 overflow-y-auto rounded-2xl bg-white p-2 text-ink shadow-pop animate-rise sm:right-[max(0.75rem,calc((100vw-80rem)/2+0.75rem))]">
          <p className="px-3 pb-1 pt-2 text-[0.7rem] font-extrabold uppercase tracking-wider text-ink-mute">Time travel (demo clock)</p>
          <button className={item} disabled={busy} onClick={() => run('Moved to the next day', () => api.demoAdvance('next-day'))}><CalendarClock className="h-4 w-4" />Skip to next day</button>
          <button className={item} disabled={busy} onClick={() => run('Moved to the start of next month', () => api.demoAdvance('next-month'))}><CalendarClock className="h-4 w-4" />Jump to next month</button>
          <p className="px-3 pb-1 pt-3 text-[0.7rem] font-extrabold uppercase tracking-wider text-ink-mute">Switch demo account</p>
          <button className={item} disabled={busy} onClick={() => switchTo('player')}><User className="h-4 w-4" />Demo player</button>
          <button className={item} disabled={busy} onClick={() => switchTo('new')}><UserPlus className="h-4 w-4" />Brand-new player</button>
          <button className={item} disabled={busy} onClick={() => switchTo('admin')}><Shield className="h-4 w-4" />Demo admin</button>
          <div className="my-1 border-t border-ink/8" />
          <button className={item} disabled={busy} onClick={() => run('Demo data reset', () => api.demoReset())}><RotateCcw className="h-4 w-4" />Reset all demo data</button>
        </div>
      )}
    </div>
  );
}
