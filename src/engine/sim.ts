import type { Doc, Part } from './types';
import { partDef, mcuPinCount, SEG_PINS } from './parts';
import { compileCached, runProgram, type McuState } from './script';

/*
 * Switch-level simulator — the model real chip simulators (IRSIM, Logisim's
 * "transistor" mode) use for digital circuits:
 *
 *   level    0 · 1 · Z (floating: nothing drives the wire) · X (unknown / short)
 *   strength STRONG (outputs, VCC, GND, closed contacts) > WEAK (through a resistor)
 *
 * Closed contacts (switches, buttons, conducting transistors) merge wires into
 * one electrical node. Each node takes the value of its strong drivers; if two
 * strong drivers disagree it is a SHORT (X). Without strong drivers, values leak
 * in weakly through resistors (pull-up / pull-down); with none at all the node
 * FLOATS (Z) — and a gate reading a floating input outputs garbage (X), just
 * like a real CMOS chip.
 */

export type Lvl = 0 | 1 | 2 | 3;
export const Z: Lvl = 2;
export const X: Lvl = 3;
const NONE = 0, WEAK = 1, STRONG = 2;

export interface PartRuntime {
  clk?: boolean; cnt?: number;            // clock
  q?: boolean; lastC?: boolean;           // dff / jk / counter edge memory
  n?: number;                             // counter
  mcu?: McuState; err?: string;           // mcu
  on?: boolean;                           // transistor conducting · buzzer sounding · led lit
  burnt?: boolean; gen?: number;          // ledr
  seg?: number;                           // 7-seg lit mask
}

export interface SimState {
  tick: number;
  rt: Record<string, PartRuntime>;
  pin: Record<string, boolean>;  // pin is at logic 1 ("part.pin")
  lvl: Record<string, Lvl>;      // full level at every pin
  netOf: Record<string, number>;
  net: boolean[];                // net is at 1
  netLvl: Lvl[];
  strength: number[];            // 0 none · 1 weak · 2 strong
  conflict: boolean[];           // short circuit on this net
  unstable: boolean;             // combinational loop never settled (oscillates)
}

export const emptySim = (): SimState => ({ tick: 0, rt: {}, pin: {}, lvl: {}, netOf: {}, net: [], netLvl: [], strength: [], conflict: [], unstable: false });
export const key = (part: string, pin: string) => `${part}.${pin}`;
export const lvlName = (l: Lvl | undefined) => (l === 0 ? '0' : l === 1 ? '1' : l === X ? 'X' : 'Z');

/** union-find over wires → net index per pin */
export function buildNets(doc: Doc) {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let p = parent.get(k) ?? k;
    if (p !== k) { p = find(p); parent.set(k, p); }
    return p;
  };
  for (const part of doc.parts) for (const pin of partDef(part).pins) parent.set(key(part.id, pin.id), key(part.id, pin.id));
  for (const w of doc.wires) {
    const a = find(key(w.a.part, w.a.pin)), b = find(key(w.b.part, w.b.pin));
    if (a !== b) parent.set(a, b);
  }
  const ids = new Map<string, number>();
  const netOf: Record<string, number> = {};
  for (const k of parent.keys()) {
    const root = find(k);
    if (!ids.has(root)) ids.set(root, ids.size);
    netOf[k] = ids.get(root)!;
  }
  return { netOf, count: ids.size };
}

// ---- 4-valued gate logic ----
const NOT = (a: Lvl): Lvl => (a === 0 ? 1 : a === 1 ? 0 : X);
const AND = (a: Lvl, b: Lvl): Lvl => (a === 0 || b === 0 ? 0 : a === 1 && b === 1 ? 1 : X);
const OR = (a: Lvl, b: Lvl): Lvl => (a === 1 || b === 1 ? 1 : a === 0 && b === 0 ? 0 : X);
const XOR = (a: Lvl, b: Lvl): Lvl => (a > 1 || b > 1 ? X : ((a ^ b) as Lvl));
const GATES: Record<string, (a: Lvl, b: Lvl) => Lvl> = {
  and: AND, or: OR, xor: XOR,
  nand: (a, b) => NOT(AND(a, b)), nor: (a, b) => NOT(OR(a, b)),
};
const COMB = new Set(['and', 'or', 'xor', 'nand', 'nor', 'not', 'buf3']);

export function mcuError(p: Part): string | undefined {
  const bits = p.props.bits ?? 8;
  const r = compileCached(p.props.code ?? '', bits, mcuPinCount(bits));
  return r.errors.length ? r.errors.map((e) => `L${e.line}: ${e.msg}`).join('\n') : undefined;
}

class UF {
  p: Int32Array;
  constructor(n: number) { this.p = new Int32Array(n).map((_, i) => i); }
  find(i: number): number { while (this.p[i] !== i) { this.p[i] = this.p[this.p[i]]; i = this.p[i]; } return i; }
  union(a: number, b: number) { a = this.find(a); b = this.find(b); if (a !== b) this.p[a] = b; }
}

/**
 * Advance the circuit. With advance=false only re-settles the electrical state
 * (used when the user edits things while paused).
 */
export function step(doc: Doc, prev: SimState, advance = true): SimState {
  const { netOf, count } = buildNets(doc);
  const rt: Record<string, PartRuntime> = {};
  const prevL = (p: Part, pin: string): Lvl => prev.lvl[key(p.id, pin)] ?? Z;

  // ---------- 1. clocked parts, using last settled values ----------
  for (const p of doc.parts) {
    const old = prev.rt[p.id] ?? {};
    const edge = () => { const c = prevL(p, 'C') === 1; return { rise: advance && c && !old.lastC, lastC: advance ? c : old.lastC }; };
    if (p.kind === 'clock') {
      let { clk = false, cnt = 0 } = old;
      if (advance) { cnt++; if (cnt >= Math.max(1, p.props.period ?? 4)) { cnt = 0; clk = !clk; } }
      rt[p.id] = { clk, cnt };
    } else if (p.kind === 'dff') {
      const { rise, lastC } = edge();
      rt[p.id] = { q: rise ? prevL(p, 'D') === 1 : !!old.q, lastC };
    } else if (p.kind === 'jkff') {
      const { rise, lastC } = edge();
      let q = !!old.q;
      if (rise) {
        const j = prevL(p, 'J') === 1, k = prevL(p, 'K') === 1;
        q = j && k ? !q : j ? true : k ? false : q;
      }
      rt[p.id] = { q, lastC };
    } else if (p.kind === 'cnt4') {
      const { rise, lastC } = edge();
      let n = old.n ?? 0;
      if (prevL(p, 'R') === 1) n = 0;
      else if (rise) n = (n + 1) & 15;
      rt[p.id] = { n, lastC };
    } else if (p.kind === 'mcu') {
      const bits = p.props.bits ?? 8;
      const n = mcuPinCount(bits);
      let mcu: McuState = old.mcu ?? { r: Array(8).fill(0), out: 0, tick: 0 };
      const { prog, errors } = compileCached(p.props.code ?? '', bits, n);
      if (advance && prog) {
        let input = 0;
        for (let i = 0; i < n; i++) if (prevL(p, `I${i}`) === 1) input |= 1 << i;
        mcu = runProgram(prog, input, mcu);
      }
      rt[p.id] = { mcu, err: errors.length ? errors[0].msg : undefined };
    } else if (p.kind === 'ledr') {
      // a burnt LED stays burnt until it is replaced (props.gen bumped)
      const gen = p.props.gen ?? 0;
      rt[p.id] = { gen, burnt: old.gen === gen && !!old.burnt };
    } else rt[p.id] = {};
  }

  // ---------- 2. fixed drivers ----------
  const drv: Record<string, Lvl> = {};
  const b = (v: boolean | undefined): Lvl => (v ? 1 : 0);
  for (const p of doc.parts) {
    const r = rt[p.id];
    const K = (pin: string) => key(p.id, pin);
    switch (p.kind) {
      case 'vcc': drv[K('Y')] = 1; break;
      case 'gnd': drv[K('Y')] = 0; break;
      case 'switch': drv[K('Y')] = b(p.props.on); break;
      case 'button': drv[K('Y')] = b(p.props.pressed); break;
      case 'clock': drv[K('Y')] = b(r.clk); break;
      case 'dff': case 'jkff': drv[K('Q')] = b(r.q); drv[K('NQ')] = b(!r.q); break;
      case 'cnt4':
        for (let i = 0; i < 4; i++) drv[K(`Q${i}`)] = b(((r.n ?? 0) >> i) & 1 ? true : false);
        drv[K('CO')] = b(r.n === 15);
        break;
      case 'mcu': {
        const n = mcuPinCount(p.props.bits ?? 8);
        for (let i = 0; i < n; i++) drv[K(`O${i}`)] = b(!!((r.mcu!.out >> i) & 1));
        break;
      }
    }
  }

  // ---------- 3. settle the electrical network ----------
  const comb = doc.parts.filter((p) => COMB.has(p.kind));
  const contacts = doc.parts.filter((p) => (p.kind === 'spst' && p.props.on) || (p.kind === 'push' && p.props.pressed));
  const fets = doc.parts.filter((p) => p.kind === 'nmos' || p.kind === 'pmos');
  const resistors = doc.parts.filter((p) => p.kind === 'resistor');
  const diodes = doc.parts.filter((p) => p.kind === 'diode');
  const outKeys = doc.parts.flatMap((p) => partDef(p).pins.filter((d) => d.dir === 'out').map((d) => key(p.id, d.id)));
  const N = (p: Part, pin: string) => netOf[key(p.id, pin)];

  // start from last step's levels: latches built from gates keep their memory
  let cur: Lvl[] = Array(count).fill(Z);
  let str: number[] = Array(count).fill(NONE);
  for (const k in netOf) { const l = prev.lvl[k]; if (l !== undefined) cur[netOf[k]] = l; }
  for (let i = 0; i < count; i++) str[i] = prev.strength[i] ?? NONE;

  let uf = new UF(count);
  let shortRoot = new Uint8Array(count);
  let settled = false;
  let prevCur = cur;

  const relax = () => {
    const L = (p: Part, pin: string) => cur[N(p, pin)];
    for (const g of comb) {
      const y = g.kind === 'not' ? NOT(L(g, 'A'))
        : g.kind === 'buf3' ? (L(g, 'EN') === 1 ? (L(g, 'A') > 1 ? X : L(g, 'A')) : L(g, 'EN') === 0 ? Z : X)
        : GATES[g.kind](L(g, 'A'), L(g, 'B'));
      drv[key(g.id, 'Y')] = y;
    }
    // electrical nodes: wires joined by closed contacts / conducting transistors
    uf = new UF(count);
    for (const c of contacts) uf.union(N(c, '1'), N(c, '2'));
    for (const f of fets) {
      const g = L(f, 'G');
      if (f.kind === 'nmos' ? g === 1 : g === 0) uf.union(N(f, 'D'), N(f, 'S'));
    }
    // strong drivers per node
    const has = new Uint8Array(count); // bit0: 0 · bit1: 1 · bit2: X
    const mark = (net: number, v: Lvl) => { const r = uf.find(net); has[r] |= v === 0 ? 1 : v === 1 ? 2 : v === X ? 4 : 0; };
    for (const k of outKeys) { const v = drv[k]; if (v !== undefined && v !== Z) mark(netOf[k], v); }
    for (const d of diodes) {
      const a = N(d, 'A'), k = N(d, 'K');
      if (cur[a] === 1 && str[a] === STRONG) mark(k, 1);
      if (cur[k] === 0 && str[k] === STRONG) mark(a, 0);
    }
    shortRoot = new Uint8Array(count);
    const strong: (Lvl | -1)[] = Array(count).fill(-1);
    for (let r = 0; r < count; r++) {
      const h = has[r];
      if (!h) continue;
      if ((h & 3) === 3) { strong[r] = X; shortRoot[r] = 1; } else strong[r] = h & 4 ? X : h & 2 ? 1 : 0;
    }
    // weak values leak through resistors (both ways) and diodes (1 forward, 0 backward)
    const adj: [number, number, Lvl | -1][][] = Array.from({ length: count }, () => []);
    for (const rz of resistors) {
      const a = uf.find(N(rz, '1')), c = uf.find(N(rz, '2'));
      adj[a].push([c, 0, -1]); adj[c].push([a, 0, -1]);
    }
    for (const d of diodes) {
      const a = uf.find(N(d, 'A')), k = uf.find(N(d, 'K'));
      adj[a].push([k, 0, 1]); adj[k].push([a, 0, 0]);
    }
    const reach = [new Uint8Array(count), new Uint8Array(count)];
    for (const v of [0, 1] as const) {
      const q: number[] = [];
      for (let r = 0; r < count; r++) if (strong[r] === v || strong[r] === X) q.push(r);
      while (q.length) {
        const r = q.pop()!;
        for (const [to, , only] of adj[r]) {
          if (only !== -1 && only !== v) continue;
          if (strong[to] !== -1 || reach[v][to]) continue;
          reach[v][to] = 1;
          q.push(to);
        }
      }
    }
    const next: Lvl[] = Array(count);
    const nstr: number[] = Array(count);
    for (let i = 0; i < count; i++) {
      const r = uf.find(i);
      if (strong[r] !== -1) { next[i] = strong[r] as Lvl; nstr[i] = STRONG; continue; }
      const w0 = reach[0][r], w1 = reach[1][r];
      next[i] = w0 && w1 ? X : w1 ? 1 : w0 ? 0 : Z;
      nstr[i] = w0 || w1 ? WEAK : NONE;
    }
    return { next, nstr };
  };

  for (let iter = 0; iter < 80; iter++) {
    const { next, nstr } = relax();
    const same = next.every((v, i) => v === cur[i]) && nstr.every((v, i) => v === str[i]);
    prevCur = cur;
    cur = next; str = nstr;
    if (same) { settled = true; break; }
  }
  if (!settled) {
    // a loop that never settles (e.g. a NOT feeding itself) is oscillating: unknown
    cur = cur.map((v, i) => (v === prevCur[i] ? v : X));
  }
  const conflict = cur.map((_, i) => !!shortRoot[uf.find(i)]);

  // ---------- 4. read pins & output devices ----------
  const lvl: Record<string, Lvl> = {};
  const pin: Record<string, boolean> = {};
  for (const k in netOf) { const l = cur[netOf[k]]; lvl[k] = l; pin[k] = l === 1; }
  const at = (p: Part, pn: string) => cur[N(p, pn)];
  const sAt = (p: Part, pn: string) => str[N(p, pn)];
  for (const p of doc.parts) {
    const r = rt[p.id];
    switch (p.kind) {
      case 'ledr': {
        const fwd = at(p, 'A') === 1 && at(p, 'K') === 0;
        // forward-biased straight across strong rails: no resistor limits the current
        if (fwd && sAt(p, 'A') === STRONG && sAt(p, 'K') === STRONG) r.burnt = true;
        r.on = fwd && !r.burnt;
        break;
      }
      case 'led': r.on = at(p, 'A') === 1; break;
      case 'buzzer': r.on = at(p, 'P') === 1 && at(p, 'N') === 0; break;
      case 'seg7': {
        let m = 0;
        if (at(p, 'COM') === 0) SEG_PINS.forEach((s, i) => { if (at(p, s) === 1) m |= 1 << i; });
        r.seg = m;
        break;
      }
      case 'nmos': r.on = at(p, 'G') === 1; break;
      case 'pmos': r.on = at(p, 'G') === 0; break;
    }
  }

  return {
    tick: prev.tick + (advance ? 1 : 0), rt, pin, lvl, netOf,
    net: cur.map((v) => v === 1), netLvl: cur, strength: str, conflict, unstable: !settled,
  };
}

export function run(doc: Doc, ticks: number, from = emptySim()) {
  let s = step(doc, from, false);
  for (let i = 0; i < ticks; i++) s = step(doc, s, true);
  return s;
}
