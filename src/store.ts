import type { Doc, Part, PinRef, Rot, Tool, Wire, PartProps } from './engine/types';
import { MAT_W, MAT_H } from './engine/types';
import { boxSize, partDef } from './engine/parts';

export interface State {
  doc: Doc;
  past: Doc[];
  future: Doc[];
  tool: Tool;
  selected: { type: 'part' | 'wire'; id: string } | null;
  ghostRot: Rot;
}

export type Action =
  | { type: 'tool'; tool: Tool }
  | { type: 'select'; sel: State['selected'] }
  | { type: 'snapshot' }
  | { type: 'add'; part: Part }
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'rotate' }
  | { type: 'props'; id: string; props: Partial<PartProps>; history?: boolean }
  | { type: 'wire'; a: PinRef; b: PinRef; via: Wire['via']; id: string; tap?: Wire['tap'] }
  | { type: 'reroute'; ids?: string[] }
  | { type: 'wires'; wires: Wire[]; history?: boolean }
  | { type: 'reshape'; id: string; via: Wire['via'] }
  | { type: 'delete'; sel?: State['selected'] }
  | { type: 'load'; doc: Doc }
  | { type: 'clear' }
  | { type: 'undo' }
  | { type: 'redo' };

export const initialState: State = {
  doc: { parts: [], wires: [] }, past: [], future: [],
  tool: { t: 'select' }, selected: null, ghostRot: 0,
};

const clamp = (p: Part, x: number, y: number) => {
  const b = boxSize(p);
  return { x: Math.max(0, Math.min(MAT_W - b.w, x)), y: Math.max(0, Math.min(MAT_H - b.h, y)) };
};

function commit(s: State, doc: Doc): State {
  return { ...s, doc, past: [...s.past.slice(-80), s.doc], future: [] };
}

const samePin = (x: PinRef, y: PinRef) => x.part === y.part && x.pin === y.pin;
const sameWire = (w: { a: PinRef; b: PinRef }, n: { a: PinRef; b: PinRef }) =>
  (samePin(w.a, n.a) && samePin(w.b, n.b)) || (samePin(w.a, n.b) && samePin(w.b, n.a));

/** T-junction wires die with the wire they hang on (recursively) */
function dropTaps(wires: Wire[]): Wire[] {
  let cur = wires;
  for (;;) {
    const ids = new Set(cur.map((w) => w.id));
    const next = cur.filter((w) => !w.tap || ids.has(w.tap.wire));
    if (next.length === cur.length) return cur;
    cur = next;
  }
}

const nextRot = (r: Rot) => ((r + 90) % 360) as Rot;

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'tool': return { ...s, tool: a.tool, selected: a.tool.t === 'select' ? s.selected : null };
    case 'select': return { ...s, selected: a.sel };
    case 'snapshot': return { ...s, past: [...s.past.slice(-80), s.doc], future: [] };
    case 'add': {
      const pos = clamp(a.part, a.part.x, a.part.y);
      return commit(s, { ...s.doc, parts: [...s.doc.parts, { ...a.part, ...pos }] });
    }
    case 'move': {
      const parts = s.doc.parts.map((p) => (p.id === a.id ? { ...p, ...clamp(p, a.x, a.y) } : p));
      return { ...s, doc: { ...s.doc, parts } };
    }
    case 'rotate': {
      if (s.tool.t === 'place') return { ...s, ghostRot: nextRot(s.ghostRot) };
      if (s.selected?.type !== 'part') return s;
      const parts = s.doc.parts.map((p) => {
        if (p.id !== s.selected!.id) return p;
        const r = { ...p, rot: nextRot(p.rot) };
        return { ...r, ...clamp(r, r.x, r.y) };
      });
      return commit(s, { ...s.doc, parts });
    }
    case 'props': {
      const parts = s.doc.parts.map((p) => (p.id === a.id ? { ...p, props: { ...p.props, ...a.props } } : p));
      const byId = new Map(parts.map((p) => [p.id, p]));
      const has = (r: PinRef) => { const p = byId.get(r.part); return !!p && partDef(p).pins.some((d) => d.id === r.pin); };
      const doc = { parts, wires: dropTaps(s.doc.wires.filter((w) => has(w.a) && has(w.b))) };
      return a.history ? commit(s, doc) : { ...s, doc };
    }
    case 'wire': {
      if (samePin(a.a, a.b) || s.doc.wires.some((w) => sameWire(w, a))) return s;
      return commit(s, { ...s.doc, wires: [...s.doc.wires, { id: a.id, a: a.a, b: a.b, via: a.via, ...(a.tap ? { tap: a.tap } : {}) }] });
    }
    case 'wires': {
      const fresh = a.wires.filter((n) => !s.doc.wires.some((w) => sameWire(w, n)));
      if (!fresh.length) return s;
      const doc = { ...s.doc, wires: [...s.doc.wires, ...fresh] };
      return a.history === false ? { ...s, doc } : commit(s, doc);
    }
    case 'reshape': {
      const wires = s.doc.wires.map((w) => (w.id === a.id ? { ...w, via: a.via, manual: true } : w));
      return { ...s, doc: { ...s.doc, wires } };
    }
    case 'reroute': {
      const wires = s.doc.wires.map((w) => (!a.ids || a.ids.includes(w.id) ? { ...w, via: [], manual: false } : w));
      return commit(s, { ...s.doc, wires });
    }
    case 'delete': {
      const sel = a.sel ?? s.selected;
      if (!sel) return s;
      if (sel.type === 'wire') {
        return { ...commit(s, { ...s.doc, wires: dropTaps(s.doc.wires.filter((w) => w.id !== sel.id)) }), selected: null };
      }
      const part = s.doc.parts.find((p) => p.id === sel.id);
      if (!part || part.locked) return s;
      return {
        ...commit(s, {
          parts: s.doc.parts.filter((p) => p.id !== sel.id),
          wires: dropTaps(s.doc.wires.filter((w) => w.a.part !== sel.id && w.b.part !== sel.id)),
        }),
        selected: null,
      };
    }
    case 'load': return { ...s, doc: a.doc, past: [], future: [], selected: null, tool: { t: 'select' } };
    case 'clear': return { ...commit(s, { parts: s.doc.parts.filter((p) => p.locked), wires: [] }), selected: null };
    case 'undo': {
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      return { ...s, doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], selected: null };
    }
    case 'redo': {
      const [next, ...rest] = s.future;
      if (!next) return s;
      return { ...s, doc: next, past: [...s.past, s.doc], future: rest, selected: null };
    }
  }
}
