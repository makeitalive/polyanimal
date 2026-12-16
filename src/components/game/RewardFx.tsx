import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PawPrint, Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ANIMAL_BY_ID } from '@/config/animals';
import type { ActivityResult, CollectionEntry } from '@/types';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { CoinIcon } from './Money';

interface Chip { id: number; text: string; tone: 'sun' | 'lilac' | 'leaf' | 'gray' | 'coral'; delay: number }
interface Fx {
  celebrate: (r: Pick<ActivityResult, 'coins' | 'xp' | 'points' | 'animalXp' | 'pointsCapped' | 'playerLevelUp' | 'animalLevelUp'>, opts?: { confetti?: boolean }) => void;
  confetti: () => void;
}

const Ctx = createContext<Fx | null>(null);
const COLORS = ['#ffc83d', '#ff7b5c', '#4fbb80', '#8f7df2', '#5cc8f0', '#ffd75e'];

function ConfettiBurst({ burst }: { burst: number }) {
  const pieces = useMemo(() => Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.5;
    const d = 110 + Math.random() * 190;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 60, rot: (Math.random() - 0.5) * 720, color: COLORS[i % COLORS.length], size: 9 + Math.random() * 11, delay: Math.random() * 0.12 };
  }), [burst]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!burst) return null;
  return (
    <div key={burst} className="pointer-events-none fixed inset-0 z-[65] grid place-items-center" aria-hidden="true">
      <div className="relative h-0 w-0">
        {pieces.map((p, i) => (
          <span key={i} className="absolute left-0 top-0 animate-confetti" style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`, width: p.size, height: p.size, background: p.color, clipPath: 'polygon(50% 0, 0 100%, 100% 100%)', animationDelay: `${p.delay}s` } as React.CSSProperties} />
        ))}
      </div>
    </div>
  );
}

export function RewardFxProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [chips, setChips] = useState<Chip[]>([]);
  const [burst, setBurst] = useState(0);
  const [levelUp, setLevelUp] = useState<{ from: number; to: number } | null>(null);
  const [animalUp, setAnimalUp] = useState<{ animalId: string; from: number; to: number } | null>(null);
  const seq = useRef(0);

  const confetti = useCallback(() => setBurst((b) => b + 1), []);

  const celebrate = useCallback<Fx['celebrate']>((r, opts) => {
    const next: Omit<Chip, 'id' | 'delay'>[] = [];
    if (r.coins > 0) next.push({ text: `+${r.coins} Game Coins`, tone: 'sun' });
    if (r.xp > 0) next.push({ text: `+${r.xp} XP`, tone: 'lilac' });
    if (r.animalXp > 0) next.push({ text: `+${r.animalXp} animal XP`, tone: 'coral' });
    if (r.points > 0) next.push({ text: `+${r.points} activity pts`, tone: 'leaf' });
    if (r.pointsCapped) next.push({ text: 'Daily point limit reached', tone: 'gray' });
    const made = next.map((c, i) => ({ ...c, id: ++seq.current, delay: i * 0.12 }));
    setChips((x) => [...x, ...made]);
    setTimeout(() => setChips((x) => x.filter((c) => !made.some((m) => m.id === c.id))), 2300);
    if (opts?.confetti || r.playerLevelUp || r.animalLevelUp) setBurst((b) => b + 1);
    if (r.playerLevelUp) setLevelUp(r.playerLevelUp);
    else if (r.animalLevelUp) setAnimalUp(r.animalLevelUp);
  }, []);

  const value = useMemo(() => ({ celebrate, confetti }), [celebrate, confetti]);
  const animalName = animalUp
    ? (qc.getQueryData<CollectionEntry[]>(['listCollection'])?.find((e) => e.def.id === animalUp.animalId)?.def.name ?? ANIMAL_BY_ID[animalUp.animalId]?.name ?? 'Your animal')
    : '';

  return (
    <Ctx.Provider value={value}>
      {children}
      {createPortal(
        <>
          <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[66] flex flex-col items-center gap-2 lg:bottom-16" aria-live="polite">
            {chips.map((c) => (
              <span key={c.id} style={{ animationDelay: `${c.delay}s` }} className={cn('animate-chip-up inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-display text-base font-bold opacity-0 shadow-pop',
                c.tone === 'sun' && 'bg-sun-400 text-ink', c.tone === 'lilac' && 'bg-lilac-500 text-white', c.tone === 'leaf' && 'bg-leaf-500 text-white', c.tone === 'coral' && 'bg-coral-500 text-white', c.tone === 'gray' && 'bg-slate-700 text-white')}>
                {c.tone === 'sun' && <CoinIcon className="h-4 w-4" />}{c.text}
              </span>
            ))}
          </div>
          <ConfettiBurst burst={burst} />
        </>,
        document.body,
      )}
      <Modal open={!!levelUp} onClose={() => setLevelUp(null)} title="Level up!" size="sm" footer={<Button onClick={() => setLevelUp(null)} variant="sun" block>Awesome!</Button>}>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="grid h-24 w-24 animate-pop place-items-center rounded-full bg-sun-400 shadow-[0_0_0_8px_rgb(255_200_61/0.3)] animate-ring">
            <span className="font-display text-4xl font-bold text-ink">{levelUp?.to}</span>
          </div>
          <p className="font-display text-xl font-semibold">You reached level {levelUp?.to}</p>
          <p className="text-sm text-ink-soft">New animals may now be unlocked in the collection. Keep exploring and caring for your animals!</p>
        </div>
      </Modal>
      <Modal open={!!animalUp} onClose={() => setAnimalUp(null)} title="Your animal grew!" size="sm" footer={<Button onClick={() => setAnimalUp(null)} block>Great</Button>}>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <span className="grid h-20 w-20 animate-pop place-items-center rounded-full bg-leaf-100 text-leaf-600"><PawPrint className="h-9 w-9" /></span>
          <p className="font-display text-xl font-semibold">{animalName} is now level {animalUp?.to}</p>
          <p className="flex items-center gap-1.5 text-sm text-ink-soft"><Sparkles className="h-4 w-4 text-sun-500" /> Its stats just went up.</p>
        </div>
      </Modal>
    </Ctx.Provider>
  );
}

export function useFx(): Fx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFx must be used inside <RewardFxProvider>');
  return v;
}
