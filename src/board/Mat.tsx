import { memo, type ReactElement } from 'react';
import { G, MAT_W, MAT_H } from '../engine/types';

export const RULER = 26; // px of frame margin that holds the rulers

/** grid + guides in world space; strokes don't scale, only spacing does */
export const MatGrid = memo(function MatGrid({ k }: { k: number }) {
  const W = MAT_W * G, H = MAT_H * G;
  const lines: ReactElement[] = [];
  const fine = k * G >= 14; // hide minor lines when they'd get too dense
  for (let i = 0; i <= MAT_W; i++) {
    const major = i % 5 === 0;
    if (!major && !fine) continue;
    lines.push(<line key={`x${i}`} x1={i * G} y1={0} x2={i * G} y2={H} stroke={major ? 'var(--mat-major)' : 'var(--mat-line)'}
      strokeWidth={major ? 1.4 : 1} opacity={major ? 0.6 : 0.55} vectorEffect="non-scaling-stroke" />);
  }
  for (let j = 0; j <= MAT_H; j++) {
    const major = j % 5 === 0;
    if (!major && !fine) continue;
    lines.push(<line key={`y${j}`} x1={0} y1={j * G} x2={W} y2={j * G} stroke={major ? 'var(--mat-major)' : 'var(--mat-line)'}
      strokeWidth={major ? 1.4 : 1} opacity={major ? 0.6 : 0.55} vectorEffect="non-scaling-stroke" />);
  }
  return (
    <g pointerEvents="none">
      <rect width={W} height={H} fill="var(--mat-bg)" />
      {lines}
      <g stroke="var(--mat-major)" strokeWidth={1} opacity={0.3} fill="none">
        <line x1={0} y1={H} x2={H} y2={0} vectorEffect="non-scaling-stroke" />
        <line x1={W} y1={H} x2={W - H} y2={0} vectorEffect="non-scaling-stroke" />
        <line x1={0} y1={0} x2={H} y2={H} strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
        <path d={`M${W - 10 * G},${H} A${10 * G},${10 * G} 0 0 1 ${W},${H - 10 * G}`} vectorEffect="non-scaling-stroke" />
        <path d={`M${W - 6 * G},${H} A${6 * G},${6 * G} 0 0 1 ${W},${H - 6 * G}`} vectorEffect="non-scaling-stroke" />
        <circle cx={10 * G} cy={10 * G} r={4 * G} strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
      </g>
    </g>
  );
});

/** fixed on-screen frame: border + rulers that renumber with zoom/pan */
export function MatFrame({ w, h, view }: { w: number; h: number; view: { x: number; y: number; k: number } }) {
  const M = RULER, step = view.k * G;
  const every = step >= 40 ? 1 : step >= 16 ? 5 : 10;
  const ticks: ReactElement[] = [];
  for (let i = 0; i <= MAT_W; i++) {
    const x = M + view.x + i * step;
    if (x < M - 1 || x > w - M + 1) continue;
    const big = i % 5 === 0;
    if (!big && step < 8) continue;
    ticks.push(<line key={`t${i}`} x1={x} y1={M - (big ? 12 : 6)} x2={x} y2={M} stroke="var(--mat-text)" strokeWidth={big ? 2 : 1} />);
    ticks.push(<line key={`b${i}`} x1={x} y1={h - M} x2={x} y2={h - M + (big ? 12 : 6)} stroke="var(--mat-text)" strokeWidth={big ? 2 : 1} />);
    if (i % every === 0) ticks.push(<text key={`n${i}`} x={x + 3} y={M - 14} fontSize={7} fill="var(--mat-text)" fontFamily="var(--font-pixel)">{i}</text>);
  }
  for (let j = 0; j <= MAT_H; j++) {
    const y = M + view.y + j * step;
    if (y < M - 1 || y > h - M + 1) continue;
    const big = j % 5 === 0;
    if (!big && step < 8) continue;
    ticks.push(<line key={`l${j}`} x1={M - (big ? 12 : 6)} y1={y} x2={M} y2={y} stroke="var(--mat-text)" strokeWidth={big ? 2 : 1} />);
    ticks.push(<line key={`r${j}`} x1={w - M} y1={y} x2={w - M + (big ? 12 : 6)} y2={y} stroke="var(--mat-text)" strokeWidth={big ? 2 : 1} />);
    if (j % every === 0 && j) ticks.push(<text key={`m${j}`} x={4} y={y + 3} fontSize={7} fill="var(--mat-text)" fontFamily="var(--font-pixel)">{j}</text>);
  }
  const zoom = Math.round(view.k * 100);
  return (
    <g pointerEvents="none">
      {/* frame band with a hole for the cutting area */}
      <path fillRule="evenodd" fill="color-mix(in srgb, var(--mat-bg) 80%, #000)"
        d={`M0,0 H${w} V${h} H0 Z M${M},${M} V${h - M} H${w - M} V${M} Z`} />
      <rect x={1.5} y={1.5} width={w - 3} height={h - 3} rx={12} fill="none" stroke="var(--ink)" strokeWidth={3} />
      <rect x={M} y={M} width={w - 2 * M} height={h - 2 * M} fill="none" stroke="var(--ink)" strokeWidth={2} />
      {ticks}
      <text x={w - M} y={h - 7} fontSize={7} textAnchor="end" fill="var(--mat-text)" opacity={0.8} fontFamily="var(--font-pixel)">
        CHIPFORGE SELF-HEALING MAT · 1u = {Math.round(step)}px · {zoom}%
      </text>
    </g>
  );
}
