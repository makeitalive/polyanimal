import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

export interface BarDatum {
  /** Short axis label, e.g. "Dec 3". */
  label: string;
  value: number;
  /** Optional longer text for the tooltip / table view. */
  detail?: string;
}

/**
 * Single-series column chart (SVG). Follows the dataviz mark specs: thin columns (≤ 24px) with a
 * 4px rounded top and a square baseline, hairline grid, one tooltip per column (hover AND
 * keyboard focus), a labelled peak, and a table view so nothing depends on hovering.
 * One series → no legend; the title says what is plotted.
 */
export function BarChart({
  data, title, valueLabel, format = (n) => n.toLocaleString('en-PH'), height = 180, className, color = 'var(--color-leaf-500)', categoryLabel = 'Day',
}: {
  data: BarDatum[];
  title: string;
  /** What the number means, e.g. "points". Used in the tooltip and table header. */
  valueLabel: string;
  format?: (n: number) => string;
  height?: number;
  className?: string;
  color?: string;
  categoryLabel?: string;
}) {
  const uid = useId();
  const [active, setActive] = useState<number | null>(null);
  // Measure the container so the SVG is drawn 1:1 in CSS pixels — text stays a readable size at any width.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padL = 36, padR = 8, padT = 22, padB = 26;
  const innerW = W - padL - padR;
  const innerH = height - padT - padB;
  const max = Math.max(1, ...data.map((d) => d.value));
  // round the top of the scale to a clean number
  const mag = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / mag) * mag;
  const ticks = [0, top / 2, top];
  const band = innerW / Math.max(1, data.length);
  const barW = Math.min(24, band * 0.62);
  const peak = data.reduce((p, d, i) => (d.value > (data[p]?.value ?? -1) ? i : p), 0);
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const every = data.length > 10 ? Math.ceil(data.length / 7) : 1;

  const a = active != null ? data[active] : null;
  const ax = active != null ? padL + band * active + band / 2 : 0;

  return (
    <figure ref={box} className={cn('relative', className)}>
      <figcaption className="sr-only">{title}</figcaption>
      <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} role="img" aria-labelledby={`${uid}-t`} className="block overflow-visible">
        <title id={`${uid}-t`}>{`${title}. Peak ${data[peak] ? `${format(data[peak].value)} ${valueLabel} on ${data[peak].label}` : 'none'}.`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="rgb(27 58 43 / 0.09)" strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="fill-ink-mute" fontSize={11} fontWeight={700}>{format(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 2 : 0, innerH - (y(d.value) - padT));
          const x = padL + band * i + (band - barW) / 2;
          const r = Math.min(4, h / 2, barW / 2);
          const yy = padT + innerH - h;
          const path = h > 0 ? `M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${yy + h} Z` : '';
          return (
            <g key={`${d.label}-${i}`} tabIndex={0} role="img" aria-label={`${d.label}: ${format(d.value)} ${valueLabel}`}
              onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} className="outline-none [&:focus-visible_.hit]:stroke-leaf-500 cursor-default">
              <rect className="hit fill-transparent" x={padL + band * i} y={padT} width={band} height={innerH + padB} rx={6} strokeWidth={2} fill="transparent" />
              {path && <path d={path} fill={color} opacity={active == null || active === i ? 1 : 0.55} style={{ transition: 'opacity .12s' }} />}
              {i % every === 0 && <text x={padL + band * i + band / 2} y={height - 8} textAnchor="middle" className="fill-ink-mute" fontSize={11} fontWeight={700}>{d.label}</text>}
            </g>
          );
        })}
        {data[peak] && data[peak].value > 0 && active == null && (
          <text x={padL + band * peak + band / 2} y={y(data[peak].value) - 6} textAnchor="middle" className="fill-ink" fontSize={12} fontWeight={800}>{format(data[peak].value)}</text>
        )}
      </svg>
      {a && (
        <div role="status" className="pointer-events-none absolute z-10 rounded-xl bg-ink px-3 py-2 text-xs text-white shadow-pop"
          style={{ left: `${(ax / W) * 100}%`, top: 0, transform: `translate(${ax / W > 0.8 ? '-85%' : ax / W < 0.2 ? '-15%' : '-50%'}, -10%)` }}>
          <p className="font-display text-base font-bold leading-none">{format(a.value)} <span className="text-xs font-semibold opacity-80">{valueLabel}</span></p>
          <p className="mt-1 opacity-80">{a.detail ?? a.label}</p>
        </div>
      )}
      <details className="mt-2 text-xs text-ink-mute">
        <summary className="inline-flex min-h-8 cursor-pointer items-center font-bold underline-offset-2 hover:underline">View as table</summary>
        <table className="mt-1 w-full max-w-sm text-left">
          <thead><tr><th className="py-1 pr-4 font-bold">{categoryLabel}</th><th className="py-1 font-bold capitalize">{valueLabel}</th></tr></thead>
          <tbody>{data.map((d, i) => <tr key={`${d.label}-${i}`} className="border-t border-ink/8"><td className="py-1 pr-4">{d.detail ?? d.label}</td><td className="py-1 tabular-nums">{format(d.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
