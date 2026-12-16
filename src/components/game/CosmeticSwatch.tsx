import { cn } from '@/lib/cn';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';
import type { CosmeticDef } from '@/types';

/** Small preview of a cosmetic (backdrop / frame / pedestal / effect). Display-only. */
export function CosmeticSwatch({ cosmetic, className }: { cosmetic: CosmeticDef; className?: string }) {
  const [c0, c1 = c0] = cosmetic.colors;
  return (
    <div className={cn('relative aspect-square overflow-hidden rounded-2xl bg-white ring-1 ring-ink/8', className)} aria-hidden="true">
      {cosmetic.slot === 'backdrop' && <PolyBackdrop theme={cosmetic.id} cols={5} rows={5} className="absolute inset-0 h-full w-full" />}
      {cosmetic.slot === 'frame' && (
        <div className="absolute inset-0 grid place-items-center bg-leaf-50 p-2">
          <div className="h-full w-full rounded-xl p-[5px]" style={{ background: `linear-gradient(135deg, ${c0}, ${c1})` }}><div className="h-full w-full rounded-lg bg-white" /></div>
        </div>
      )}
      {cosmetic.slot === 'pedestal' && (
        <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full bg-leaf-50">
          <polygon points="8,22 32,22 36,28 4,28" fill={c0} />
          <polygon points="4,28 36,28 34,33 6,33" fill={c1} />
        </svg>
      )}
      {cosmetic.slot === 'effect' && (
        <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full bg-slate-700">
          {[[10, 12, 2.4], [28, 9, 1.8], [20, 22, 3], [8, 29, 1.6], [31, 28, 2.4], [16, 6, 1.4]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={cosmetic.colors[i % cosmetic.colors.length]} />)}
        </svg>
      )}
    </div>
  );
}
