// Orthogonal wire geometry: expand, simplify, auto-route and interactive reshape.
export type Pt = { x: number; y: number };

const eq = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;

/** insert elbows (horizontal first) so every segment is axis-aligned */
export function expand(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  pts.forEach((p, i) => {
    const prev = out[out.length - 1];
    if (i > 0 && prev.x !== p.x && prev.y !== p.y) out.push({ x: p.x, y: prev.y });
    out.push({ ...p });
  });
  return out;
}

/** drop duplicate and collinear interior points, keeping both ends */
export function simplify(pts: Pt[]): Pt[] {
  const d: Pt[] = [];
  for (const p of pts) if (!d.length || !eq(d[d.length - 1], p)) d.push(p);
  if (d.length < 3) return pts.length >= 2 && d.length < 2 ? [pts[0], pts[pts.length - 1]] : d;
  const out = [d[0]];
  for (let i = 1; i < d.length - 1; i++) {
    const a = out[out.length - 1], b = d[i], c = d[i + 1];
    if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) continue;
    out.push(b);
  }
  out.push(d[d.length - 1]);
  return out;
}

/** full on-screen path of a wire, in grid units */
export const wirePath = (a: Pt, via: Pt[], b: Pt) => simplify(expand([a, ...via, b]));

/** default Z-shaped route between two pins */
export function autoRoute(a: Pt, b: Pt): Pt[] {
  if (a.y === b.y || a.x === b.x) return [];
  const mx = Math.round((a.x + b.x) / 2);
  return [{ x: mx, y: a.y }, { x: mx, y: b.y }];
}

export interface ReshapeDrag { P: Pt[]; i: number; horiz: boolean; base: number }

/** begin dragging segment `seg` of the full path */
export function beginReshape(path: Pt[], seg: number): ReshapeDrag | null {
  let P = path.map((p) => ({ ...p }));
  let i = seg;
  const a = P[i], b = P[i + 1];
  if (!a || !b || eq(a, b)) return null;
  const horiz = a.y === b.y;
  // keep the pins anchored: grow a stub when the touched segment ends on a pin
  if (i === 0) { P = [{ ...P[0] }, ...P]; i = 1; }
  if (i + 1 === P.length - 1) P = [...P, { ...P[P.length - 1] }];
  return { P, i, horiz, base: horiz ? a.y : a.x };
}

/** new `via` list after moving the dragged segment by `delta` grid units */
export function applyReshape(d: ReshapeDrag, delta: number): Pt[] {
  const P = d.P.map((p) => ({ ...p }));
  const v = d.base + delta;
  if (d.horiz) { P[d.i].y = v; P[d.i + 1].y = v; } else { P[d.i].x = v; P[d.i + 1].x = v; }
  return simplify(P).slice(1, -1);
}
