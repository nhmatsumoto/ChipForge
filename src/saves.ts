import { CHALLENGES } from './engine/challenges';
import { PALETTE } from './engine/parts';
import type { Doc } from './engine/types';

export type Mode = 'sandbox' | 'mission';
const prefix = 'chipforge.v1.';

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) ?? 'null');
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readDoc(slot: string): Doc | undefined {
  const doc: Doc = read('doc.' + slot);
  if (!Array.isArray(doc?.parts) || !Array.isArray(doc.wires)) return;
  if (!doc.parts.every(p => p && typeof p.id === 'string' && PALETTE.includes(p.kind)
    && Number.isFinite(p.x) && Number.isFinite(p.y) && [0, 90, 180, 270].includes(p.rot)
    && p.props && typeof p.props === 'object')) return;
  if (!doc.wires.every(w => w && typeof w.id === 'string' && w.a && w.b
    && typeof w.a.pin === 'string' && typeof w.b.pin === 'string' && Array.isArray(w.via)
    && w.via.every(v => v && Number.isFinite(v.x) && Number.isFinite(v.y)))) return;
  return doc;
}

export function loadWorkshop() {
  const session = read('session');
  const chId = CHALLENGES.find(c => c.id === session?.chId)?.id ?? CHALLENGES[0].id;
  const mode: Mode = session?.mode === 'mission' ? 'mission' : 'sandbox';
  const docs: Record<string, Doc | undefined> = {};
  const progress: Record<string, number> = {};
  docs.sandbox = readDoc('sandbox');
  for (const c of CHALLENGES) {
    docs[c.id] = readDoc(c.id);
    const stars = read('stars.' + c.id);
    if ([1, 2, 3].includes(stars)) progress[c.id] = stars;
  }
  return { mode, chId, docs, progress };
}
