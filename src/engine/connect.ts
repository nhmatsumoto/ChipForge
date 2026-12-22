import type { Doc, PinRef, PinDir } from './types';
import { partDef, pinPos } from './parts';

export interface PinInfo { ref: PinRef; x: number; y: number; dir: PinDir }

export function allPins(doc: Doc): PinInfo[] {
  return doc.parts.flatMap((p) => partDef(p).pins.map((d) => {
    const pos = pinPos(p, d.id);
    return { ref: { part: p.id, pin: d.id }, x: pos.x, y: pos.y, dir: d.dir };
  }));
}

const same = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
export const wired = (doc: Doc, r: PinRef) => doc.wires.some((w) => same(w.a, r) || same(w.b, r));
const linked = (doc: Doc, a: PinRef, b: PinRef) => doc.wires.some((w) => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a)));

/**
 * One-click / snap rules. Output→input: the input must still be free.
 * Passive terminals (resistor, contacts, transistor channel…) join anything,
 * since real nodes often meet several of them (e.g. switch + pull-down).
 * Output↔output and input↔input are left to explicit drags.
 */
function compatible(doc: Doc, a: PinInfo, b: PinInfo) {
  if (a.ref.part === b.ref.part || linked(doc, a.ref, b.ref)) return false;
  if (a.dir === 'io' || b.dir === 'io') return true;
  if (a.dir === b.dir) return false;
  const input = a.dir === 'in' ? a : b;
  return !wired(doc, input.ref);
}

/** best pin for one-click connect, or null */
export function quickTarget(doc: Doc, ref: PinRef): PinInfo | null {
  const pins = allPins(doc);
  const me = pins.find((p) => same(p.ref, ref));
  if (!me) return null;
  let best: PinInfo | null = null, bd = Infinity;
  for (const p of pins) {
    if (!compatible(doc, me, p)) continue;
    // prefer pins "in front" of us: outputs look right-ish, inputs look left-ish
    const dx = p.x - me.x, dy = p.y - me.y;
    const ahead = me.dir === 'out' ? dx > 0 : me.dir === 'in' ? dx < 0 : true;
    // prefer pins nobody uses yet
    const d = Math.hypot(dx, dy) * (ahead ? 1 : 1.8) * (wired(doc, p.ref) ? 1.6 : 1);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** pins of `partId` touching (≤1 unit) a compatible pin of another part */
export function snapPairs(doc: Doc, partId: string): [PinInfo, PinInfo][] {
  const pins = allPins(doc);
  const mine = pins.filter((p) => p.ref.part === partId);
  const used = new Set<string>();
  const out: [PinInfo, PinInfo][] = [];
  for (const m of mine) {
    for (const o of pins) {
      if (o.ref.part === partId) continue;
      const k = `${o.ref.part}.${o.ref.pin}`;
      if (used.has(k) || Math.abs(o.x - m.x) > 1 || Math.abs(o.y - m.y) > 1) continue;
      if (!compatible(doc, m, o)) continue;
      used.add(k);
      out.push([m, o]);
      break;
    }
  }
  return out;
}

export function nearestPin(doc: Doc, x: number, y: number, radius = 0.75): PinInfo | null {
  let best: PinInfo | null = null, bd = radius;
  for (const p of allPins(doc)) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bd) { bd = d; best = p; }
  }
  return best;
}
