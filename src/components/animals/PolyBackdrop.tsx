import { memo, useMemo } from 'react';
import { mulberry32, hashString } from '@/lib/rng';
import { COSMETIC_BY_ID } from '@/config/cosmetics';
import type { Habitat } from '@/types';

// Procedural low-poly scenery: a jittered triangle mesh coloured along a gradient. Used behind the
// animals (and as hero art). It is background art only — animal models are never altered.

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const shade = (c: string, amt: number) => mix(c, amt >= 0 ? '#ffffff' : '#000000', Math.abs(amt));

export const HABITAT_BACKDROP: Record<Habitat, string> = { savanna: 'savanna-gold', forest: 'jungle-canopy', polar: 'glacier', wetland: 'meadow' };

interface Tri { pts: string; fill: string }

function build(colors: string[], seed: number, cols: number, rows: number): Tri[] {
  const rnd = mulberry32(seed);
  const [c0, c1, c2, c3] = colors;
  const grid: [number, number][][] = [];
  for (let r = 0; r <= rows; r++) {
    const row: [number, number][] = [];
    for (let c = 0; c <= cols; c++) {
      const edgeX = c === 0 || c === cols, edgeY = r === 0 || r === rows;
      const jx = edgeX ? 0 : (rnd() - 0.5) * (100 / cols) * 0.8;
      const jy = edgeY ? 0 : (rnd() - 0.5) * (100 / rows) * 0.8;
      row.push([(c / cols) * 100 + jx, (r / rows) * 100 + jy]);
    }
    grid.push(row);
  }
  const color = (y: number) => {
    const t = Math.min(1, Math.max(0, y / 100 + (rnd() - 0.5) * 0.14));
    const base = t < 0.55 ? mix(c0, c1, t / 0.55) : mix(c1, c2, (t - 0.55) / 0.45);
    const accent = rnd() < 0.07 && t > 0.35;
    return shade(accent ? c3 : base, (rnd() - 0.5) * 0.13);
  };
  const tris: Tri[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c], e = grid[r + 1][c + 1];
      const flip = rnd() > 0.5;
      const t1 = flip ? [a, b, d] : [a, b, e];
      const t2 = flip ? [b, e, d] : [a, e, d];
      for (const t of [t1, t2]) {
        const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        tris.push({ pts: t.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' '), fill: color(cy) });
      }
    }
  }
  return tris;
}

interface Props {
  /** A backdrop cosmetic id (e.g. 'meadow'). */
  theme?: string;
  colors?: string[];
  seed?: string;
  cols?: number;
  rows?: number;
  className?: string;
}

export const PolyBackdrop = memo(function PolyBackdrop({ theme = 'meadow', colors, seed, cols = 8, rows = 6, className }: Props) {
  const palette = colors ?? COSMETIC_BY_ID[theme]?.colors ?? COSMETIC_BY_ID.meadow.colors;
  const tris = useMemo(() => build(palette, hashString(seed ?? theme), cols, rows), [palette.join(), seed, theme, cols, rows]);
  return (
    <svg className={className} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {tris.map((t, i) => (
        <polygon key={i} points={t.pts} fill={t.fill} stroke={t.fill} strokeWidth="0.25" strokeLinejoin="round" />
      ))}
    </svg>
  );
});
