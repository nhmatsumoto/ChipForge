// A* orthogonal wire router on the mat grid.
//  - part bodies and foreign pins are obstacles
//  - cost = length + bend penalty + crossing penalty + heavy penalty for
//    running along / turning on a wire of another net (would look connected)
//  - wires of the same net may share track cheaply (they merge into a bus)
// Wires are routed shortest-first so long wires adapt around short ones.
import type { Doc, Wire, PinRef } from './types';
import { MAT_W, MAT_H } from './types';
import { partDef, pinPos, boxSize } from './parts';
import { buildNets, key } from './sim';
import { wirePath, autoRoute, simplify, type Pt } from './route';

const W1 = MAT_W + 1, H1 = MAT_H + 1, N = W1 * H1;
const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1]; // right, left, down, up
const COST = { step: 1, shared: 0.6, bend: 3, cross: 2, foreign: 40 };

const id = (x: number, y: number) => y * W1 + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= MAT_W && y <= MAT_H;

class Heap {
  f: number[] = []; s: number[] = [];
  get size() { return this.f.length; }
  push(f: number, s: number) {
    const a = this.f, b = this.s;
    let i = a.length; a.push(f); b.push(s);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= a[i]) break;
      [a[p], a[i]] = [a[i], a[p]]; [b[p], b[i]] = [b[i], b[p]]; i = p;
    }
  }
  pop(): number {
    const a = this.f, b = this.s, top = b[0];
    const lf = a.pop()!, ls = b.pop()!;
    if (a.length) {
      a[0] = lf; b[0] = ls;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l] < a[m]) m = l;
        if (r < a.length && a[r] < a[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [b[m], b[i]] = [b[i], b[m]]; i = m;
      }
    }
    return top;
  }
}

/** closest grid point on an orthogonal path */
export function projectOnPath(path: Pt[], p: Pt): Pt {
  let best = path[0], bd = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const q = {
      x: Math.round(Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), p.x))),
      y: Math.round(Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), p.y))),
    };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

export interface RouteResult {
  paths: Map<string, Pt[]>;
  junctions: (Pt & { net: number })[];
  netOfWire: Map<string, number>;
  netOfPin: (r: PinRef) => number;
  /** route a prospective wire against the current layout (for previews) */
  route: (a: Pt, b: Pt, net: number) => Pt[];
}

export function routeAll(doc: Doc): RouteResult {
  const { netOf } = buildNets(doc);
  const netOfPin = (r: PinRef) => netOf[key(r.part, r.pin)] ?? -1;
  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const wById = new Map(doc.wires.map((w) => [w.id, w]));

  // ---- obstacles: part boxes (incl. edges) and every pin ----
  const blocked = new Uint8Array(N);
  for (const p of doc.parts) {
    const b = boxSize(p);
    for (let y = p.y; y <= p.y + b.h; y++) for (let x = p.x; x <= p.x + b.w; x++) if (inside(x, y)) blocked[id(x, y)] = 1;
    for (const d of partDef(p).pins) { const q = pinPos(p, d.id); if (inside(q.x, q.y)) blocked[id(q.x, q.y)] = 2; }
  }

  // ---- occupancy by net: horizontal track, vertical track, corners ----
  const occH = new Int32Array(N).fill(-1), occV = new Int32Array(N).fill(-1), occC = new Int32Array(N).fill(-1);
  const mark = (arr: Int32Array, i: number, net: number) => { arr[i] = arr[i] === -1 || arr[i] === net ? net : -2; };
  const foreign = (v: number, net: number) => v !== -1 && v !== net;

  const occupy = (path: Pt[], net: number) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const horiz = a.y === b.y;
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
      for (let k = 0; k <= n; k++) {
        const x = a.x + sx * k, y = a.y + sy * k;
        if (inside(x, y)) mark(horiz ? occH : occV, id(x, y), net);
      }
      if (i > 0 && inside(a.x, a.y)) mark(occC, id(a.x, a.y), net);
    }
  };

  // ---- A* over (cell, heading) ----
  const S = N * 5;
  const g = new Float64Array(S), parent = new Int32Array(S), closed = new Uint8Array(S);
  const astar = (a: Pt, b: Pt, net: number): Pt[] | null => {
    if (!inside(a.x, a.y) || !inside(b.x, b.y)) return null;
    g.fill(Infinity); closed.fill(0);
    const start = id(a.x, a.y), goal = id(b.x, b.y);
    const heap = new Heap();
    const s0 = start * 5 + 4;
    g[s0] = 0; parent[s0] = -1; heap.push(0, s0);
    const h = (c: number) => (Math.abs((c % W1) - b.x) + Math.abs(Math.floor(c / W1) - b.y)) * COST.shared;
    let budget = 60000;
    while (heap.size && budget-- > 0) {
      const s = heap.pop();
      if (closed[s]) continue;
      closed[s] = 1;
      const c = Math.floor(s / 5), dir = s % 5;
      if (c === goal) {
        const cells: Pt[] = [];
        for (let t = s; t !== -1; t = parent[t]) { const cc = Math.floor(t / 5); cells.push({ x: cc % W1, y: Math.floor(cc / W1) }); }
        return simplify(cells.reverse());
      }
      const cx = c % W1, cy = Math.floor(c / W1);
      for (let d = 0; d < 4; d++) {
        if (dir !== 4 && (d ^ 1) === dir) continue; // no U-turn in place
        const nx = cx + DX[d], ny = cy + DY[d];
        if (!inside(nx, ny)) continue;
        const v = id(nx, ny);
        if (blocked[v] && v !== goal) continue;
        const horiz = d < 2;
        const same = horiz ? occH[v] : occV[v], other = horiz ? occV[v] : occH[v];
        let cost = same === net ? COST.shared : COST.step;
        if (foreign(same, net)) cost += COST.foreign;
        else if (foreign(other, net)) cost += foreign(occC[v], net) ? COST.foreign : COST.cross;
        if (dir !== 4 && dir !== d) {
          cost += COST.bend;
          if (foreign(occH[c], net) || foreign(occV[c], net)) cost += COST.foreign; // turning on a foreign wire
        }
        const ns = v * 5 + d, ng = g[s] + cost;
        if (ng < g[ns]) { g[ns] = ng; parent[ns] = s; heap.push(ng + h(v), ns); }
      }
    }
    return null;
  };
  const route = (a: Pt, b: Pt, net: number) => astar(a, b, net) ?? wirePath(a, autoRoute(a, b), b);

  // ---- route every wire ----
  const paths = new Map<string, Pt[]>();
  const netOfWire = new Map<string, number>();
  const ends = (w: Wire): [Pt, Pt] | null => {
    const pa = byId.get(w.a.part), pb = byId.get(w.b.part);
    if (!pa || !pb) return null;
    const a = pinPos(pa, w.a.pin);
    if (!w.tap) return [a, pinPos(pb, w.b.pin)];
    const host = paths.get(w.tap.wire);
    return [a, host ? projectOnPath(host, w.tap) : { x: w.tap.x, y: w.tap.y }];
  };
  const depth = (w: Wire, seen = 0): number => (w.tap && seen < 20 && wById.get(w.tap.wire) ? 1 + depth(wById.get(w.tap.wire)!, seen + 1) : 0);
  const order = [...doc.wires].sort((x, y) => {
    const dx = depth(x) - depth(y);
    if (dx) return dx;
    if (!!x.manual !== !!y.manual) return x.manual ? -1 : 1; // fixed wires first
    const ex = ends(x), ey = ends(y);
    const len = (e: [Pt, Pt] | null) => (e ? Math.abs(e[0].x - e[1].x) + Math.abs(e[0].y - e[1].y) : 0);
    return len(ex) - len(ey);
  });
  for (const w of order) {
    const e = ends(w);
    if (!e) continue;
    const net = netOfPin(w.a);
    netOfWire.set(w.id, net);
    const path = w.manual ? wirePath(e[0], w.via, e[1]) : route(e[0], e[1], net);
    paths.set(w.id, path);
    occupy(path, net);
  }

  // ---- junction dots: grid points where ≥3 unit edges of one net meet ----
  const edges = new Map<number, Set<string>>();
  for (const [wid, path] of paths) {
    const net = netOfWire.get(wid)!;
    let set = edges.get(net);
    if (!set) edges.set(net, (set = new Set()));
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
      for (let k = 0; k < n; k++) {
        const x1 = a.x + sx * k, y1 = a.y + sy * k, x2 = x1 + sx, y2 = y1 + sy;
        set.add(x1 < x2 || y1 < y2 ? `${x1},${y1},${x2},${y2}` : `${x2},${y2},${x1},${y1}`);
      }
    }
  }
  const junctions: (Pt & { net: number })[] = [];
  for (const [net, set] of edges) {
    const deg = new Map<string, number>();
    for (const e of set) {
      const [x1, y1, x2, y2] = e.split(',');
      for (const k of [`${x1},${y1}`, `${x2},${y2}`]) deg.set(k, (deg.get(k) ?? 0) + 1);
    }
    for (const [k, n] of deg) if (n >= 3) { const [x, y] = k.split(',').map(Number); junctions.push({ x, y, net }); }
  }

  return { paths, junctions, netOfWire, netOfPin, route };
}

/** nearest point on any routed wire within `radius` grid units */
export function wireAt(r: RouteResult, p: Pt, radius = 0.6): { wire: string; at: Pt } | null {
  let best: { wire: string; at: Pt } | null = null, bd = radius;
  for (const [wire, path] of r.paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const qx = Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), p.x));
      const qy = Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), p.y));
      const d = Math.hypot(qx - p.x, qy - p.y);
      if (d <= bd) { bd = d; best = { wire, at: { x: Math.round(qx), y: Math.round(qy) } }; }
    }
  }
  return best;
}
