import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { Challenge, TestResult } from '../engine/challenges';
import { CHALLENGES } from '../engine/challenges';
import { lvlName, X, Z } from '../engine/sim';
import { partDef } from '../engine/parts';
import { Panel, Button, Badge, Stars, Speech, Bitto, Dialog } from '../design/ui';

const b = (v: boolean) => (v ? '1' : '0');

export function MissionPanel({ ch, result, onTest, onReset, onMap }: {
  ch: Challenge; result: TestResult | null; onTest: () => void; onReset: () => void; onMap: () => void;
}) {
  const [hint, setHint] = useState(false);
  const rows = ch.test.kind === 'truth'
    ? Array.from({ length: 1 << ch.inputs.length }, (_, m) => {
        const ins = ch.inputs.map((_, i) => !!((m >> i) & 1));
        return { ins, exp: (ch.test as Extract<Challenge['test'], { kind: 'truth' }>).fn(ins) };
      })
    : [];

  return (
    <Panel title={`Fase ${ch.id} · ${ch.title}`} right={<Badge>{ch.world}</Badge>} className="mission">
      <Speech>{ch.story}</Speech>

      <div className="mission__meta">
        <div><span className="dim">Peças liberadas:</span>
          <div className="chips">{ch.allowed.length ? ch.allowed.map((k) => <Badge key={k}>{partDef({ kind: k, props: {} }).short}</Badge>) : <Badge>só fios</Badge>}</div>
        </div>
        <div><span className="dim">Meta ★★★:</span> até {ch.par} peça(s) extra</div>
      </div>

      {ch.test.kind === 'truth' && (
        <table className="truth">
          <thead>
            <tr>{ch.inputs.map((i) => <th key={i}>{i}</th>)}<th className="sep" />{ch.outputs.map((o) => <th key={o}>{o}</th>)}{result && <th>✓</th>}</tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const got = result?.rows[idx];
              return (
                <motion.tr key={idx} initial={false} animate={got ? { backgroundColor: got.ok ? 'rgba(60,200,90,.25)' : 'rgba(230,50,50,.25)' } : { backgroundColor: 'rgba(0,0,0,0)' }}
                  transition={{ delay: idx * 0.08 }}>
                  {r.ins.map((v, i) => <td key={i}>{b(v)}</td>)}
                  <td className="sep" />
                  {r.exp.map((v, i) => (
                    <td key={i} className={got && got.got[i] !== Number(v) ? 'bad' : ''}>{b(v)}{got && got.got[i] !== Number(v) && <small> ({lvlName(got.got[i])}{got.got[i] === Z ? ' · sem sinal' : got.got[i] === X ? ' · indeterminado' : ''})</small>}</td>
                  ))}
                  {result && <td>{got ? (got.ok ? '✔' : '✘') : ''}</td>}
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      )}
      {ch.test.kind === 'blink' && <p className="dim">O LED Y precisa trocar de estado pelo menos {ch.test.min} vezes sozinho.</p>}

      <AnimatePresence>
        {result?.note && <motion.p className={result.ok ? 'ok-note' : 'err'} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{result.note}</motion.p>}
      </AnimatePresence>

      <div className="row">
        <Button variant="ok" onClick={onTest}>▶ Testar</Button>
        <Button size="sm" onClick={() => setHint(!hint)}>💡 Dica</Button>
        <Button size="sm" onClick={onReset}>↺</Button>
        <Button size="sm" onClick={onMap}>Mapa</Button>
      </div>
      <AnimatePresence>
        {hint && <motion.p className="hint" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>{ch.hint}</motion.p>}
      </AnimatePresence>
    </Panel>
  );
}

export function WinDialog({ open, result, onNext, onStay, hasNext }: { open: boolean; result: TestResult | null; onNext: () => void; onStay: () => void; hasNext: boolean }) {
  return (
    <Dialog open={open} onClose={onStay}>
      <div className="win">
        <Bitto size={96} mood="happy" />
        <motion.h2 initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ duration: 0.5 }}>FASE COMPLETA!</motion.h2>
        <Stars n={result?.stars ?? 0} size={48} animate />
        <p className="dim">Você usou {result?.extraParts} peça(s) extra.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Button onClick={onStay}>Ficar aqui</Button>
          {hasNext && <Button variant="primary" onClick={onNext}>Próxima fase ▶</Button>}
        </div>
      </div>
    </Dialog>
  );
}

export function MissionMap({ open, onClose, progress, onPick }: { open: boolean; onClose: () => void; progress: Record<string, number>; onPick: (id: string) => void }) {
  const worlds = [...new Set(CHALLENGES.map((c) => c.world))];
  const names: Record<string, string> = { W1: 'Mundo 1 · Primeiros Circuitos', W2: 'Mundo 2 · Portas e Tempo', W3: 'Mundo 3 · Programação' };
  return (
    <Dialog open={open} onClose={onClose}>
      <h2 className="px-panel__title">Mapa de Fases</h2>
      {worlds.map((w) => (
        <div key={w} className="world">
          <h3 className="group-title">{names[w]}</h3>
          <div className="world__path">
            {CHALLENGES.filter((c) => c.world === w).map((c) => {
              const idx = CHALLENGES.indexOf(c);
              const unlocked = idx === 0 || progress[CHALLENGES[idx - 1].id] !== undefined;
              return (
                <motion.button key={c.id} className={`node ${progress[c.id] ? 'node--done' : ''}`} disabled={!unlocked}
                  whileHover={unlocked ? { y: -6 } : undefined} onClick={() => onPick(c.id)}>
                  <span className="node__id">{unlocked ? c.id : '🔒'}</span>
                  <span className="node__title">{c.title}</span>
                  <Stars n={progress[c.id] ?? 0} size={12} />
                </motion.button>
              );
            })}
          </div>
        </div>
      ))}
    </Dialog>
  );
}
