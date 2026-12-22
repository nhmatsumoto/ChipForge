import { useState, type Dispatch } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { Part, Bits } from '../engine/types';
import { partDef, LED_COLORS, mcuPinCount } from '../engine/parts';
import { compileCached } from '../engine/script';
import type { SimState } from '../engine/sim';
import type { Action, State } from '../store';
import { Panel, Button, Badge, Kbd, Bitto } from '../design/ui';

const hex = (v: number, bits: Bits) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(bits / 4, '0');
const bin = (v: number, n: number) => (v >>> 0).toString(2).padStart(n, '0');

const SNIPPETS: { name: string; code: string }[] = [
  { name: 'Contador', code: '; conta em binário\nIF TICK % 4 == 0 THEN R0 = R0 + 1\nOUT = R0\n' },
  { name: 'Portas', code: '; cada saída é uma porta\nOUT0 = IN0 & IN1\nOUT1 = IN0 | IN1\nOUT2 = IN0 ^ IN1\nOUT3 = !IN0\n' },
  { name: 'Knight Rider', code: '; luz que vai e volta\nIF TICK % 3 == 0 THEN R0 = R0 + 1\nR1 = R0 % 6\nIF R1 < 4 THEN OUT = 1 << R1 ELSE OUT = 1 << (6 - R1)\n' },
  { name: 'Decoder', code: '; 2 bits -> 1 de 4 luzes\nOUT = 1 << (IN & 3)\n' },
];

function McuEditor({ part, sim, dispatch }: { part: Part; sim: SimState; dispatch: Dispatch<Action> }) {
  const bits = part.props.bits ?? 8;
  const n = mcuPinCount(bits);
  const code = part.props.code ?? '';
  const { errors } = compileCached(code, bits, n);
  const st = sim.rt[part.id]?.mcu;
  const [ref, setRef] = useState(false);
  const errLines = new Set(errors.map((e) => e.line));
  let input = 0;
  for (let i = 0; i < n; i++) if (sim.pin[`${part.id}.I${i}`]) input |= 1 << i;

  return (
    <div className="mcu">
      <div className="mcu__head">
        <Badge>BitScript · {bits}-bit</Badge>
        {errors.length ? <Badge tone="danger">{errors.length} erro(s)</Badge> : <Badge tone="ok">compilado ✓</Badge>}
      </div>
      <div className="code-wrap">
        <div className="gutter" aria-hidden>
          {code.split('\n').map((_, i) => <div key={i} className={errLines.has(i + 1) ? 'gutter--err' : ''}>{i + 1}</div>)}
        </div>
        <textarea className="px-code" spellCheck={false} wrap="off" value={code}
          onChange={(e) => dispatch({ type: 'props', id: part.id, props: { code: e.target.value } })}
          onFocus={() => dispatch({ type: 'snapshot' })}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault();
              const t = e.currentTarget, s = t.selectionStart;
              const v = code.slice(0, s) + '  ' + code.slice(t.selectionEnd);
              dispatch({ type: 'props', id: part.id, props: { code: v } });
              requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 2; });
            }
          }} />
      </div>
      <AnimatePresence>
        {errors.map((e) => (
          <motion.div key={`${e.line}${e.msg}`} className="err" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            L{e.line}: {e.msg}
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="snips">
        {SNIPPETS.map((s) => (
          <Button key={s.name} size="sm" onClick={() => dispatch({ type: 'props', id: part.id, props: { code: s.code }, history: true })}>{s.name}</Button>
        ))}
      </div>
      <div className="regs">
        <div><span>IN</span><code>{bin(input, n)}</code></div>
        <div><span>OUT</span><code>{bin(st?.out ?? 0, n)}</code></div>
        <div><span>TICK</span><code>{st?.tick ?? 0}</code></div>
        {(st?.r ?? Array(8).fill(0)).map((v, i) => (
          <div key={i}><span>R{i}</span><code>{hex(v, bits)}</code></div>
        ))}
      </div>
      <button className="linkish" onClick={() => setRef(!ref)}>{ref ? '▼' : '▶'} Referência BitScript</button>
      {ref && (
        <div className="ref">
          <p><b>Variáveis:</b> IN, IN0..IN{n - 1}, OUT, OUT0..OUT{n - 1}, R0..R7, TICK</p>
          <p><b>Comandos:</b> <code>X = expr</code> · <code>IF expr THEN cmd ELSE cmd</code></p>
          <p><b>Operadores:</b> + - * / % &amp; | ^ ~ ! &lt;&lt; &gt;&gt; == != &lt; &gt; &lt;= &gt;= &amp;&amp; ||</p>
          <p><b>Números:</b> 42, 0xFF, 0b1010 · comentários com ;</p>
          <p>O programa roda inteiro <b>uma vez por tick</b>. Registradores têm {bits} bits e dão a volta (overflow).</p>
        </div>
      )}
    </div>
  );
}

export function Inspector({ state, sim, dispatch }: { state: State; sim: SimState; dispatch: Dispatch<Action> }) {
  const sel = state.selected;
  if (!sel) {
    return (
      <Panel title="Inspetor">
        <div className="empty">
          <Bitto size={56} />
          <p>Selecione uma peça na losa para ver e editar.</p>
          <ul className="keys">
            <li><Kbd>R</Kbd> girar</li><li><Kbd>Del</Kbd> apagar</li><li><Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd> desfazer</li>
            <li><Kbd>Esc</Kbd> cancelar</li><li><Kbd>Espaço</Kbd>+arrastar: mover vista</li><li>Roda do mouse: zoom</li>
            <li>Clique num pino: liga ao mais próximo</li><li>Arraste pino→pino: fio manual</li><li>Arraste um fio: remodela</li>
          </ul>
        </div>
      </Panel>
    );
  }
  if (sel.type === 'wire') {
    return (
      <Panel title="Fio">
        <p className="dim">Um fio conecta pinos. Todos os pinos ligados formam uma <b>rede</b>.</p>
        {(() => { const w = state.doc.wires.find((x) => x.id === sel.id); return (
          <div className="row"><Badge tone={w?.manual ? undefined : 'ok'}>{w?.manual ? 'rota manual' : 'rota automática A*'}</Badge>{w?.tap && <Badge>junção</Badge>}</div>
        ); })()}
        <p className="dim">Rotas automáticas desviam das peças e de outros fios e se refazem quando você move as peças. <b>Arraste um trecho</b> para moldar à mão (vira rota manual). <b>Duplo clique</b> ou Re-rotear volta ao automático.</p>
        <div className="row">
          <Button size="sm" onClick={() => {
            const w = state.doc.wires.find((x) => x.id === sel.id);
            if (!w) return;
            dispatch({ type: 'reroute', ids: [w.id] });
          }}>⤳ Re-rotear</Button>
          <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'delete' })}>✖ Apagar fio</Button>
        </div>
      </Panel>
    );
  }
  const part = state.doc.parts.find((p) => p.id === sel.id);
  if (!part) return null;
  const d = partDef(part);
  const set = (props: Part['props'], history = true) => dispatch({ type: 'props', id: part.id, props, history });

  return (
    <Panel title={d.name} right={part.locked ? <Badge>fase</Badge> : undefined} className="inspector">
      <p className="dim">{d.blurb}</p>
      <div className="row">
        <Button size="sm" onClick={() => dispatch({ type: 'rotate' })}>⟳ Girar</Button>
        <Button size="sm" variant="primary" disabled={part.locked} onClick={() => dispatch({ type: 'delete' })}>✖ Apagar</Button>
      </div>
      {!part.locked && (
        <label className="field">Etiqueta
          <input className="px-input" maxLength={3} value={part.props.label ?? ''} onChange={(e) => set({ label: e.target.value.toUpperCase() }, false)} />
        </label>
      )}
      {part.kind === 'switch' && <Button variant={part.props.on ? 'ok' : 'default'} onClick={() => set({ on: !part.props.on }, false)}>{part.props.on ? 'LIGADA' : 'DESLIGADA'}</Button>}
      {part.kind === 'clock' && (
        <label className="field">Período: {part.props.period} ticks
          <input type="range" min={1} max={20} value={part.props.period ?? 4} onChange={(e) => set({ period: Number(e.target.value) }, false)} />
        </label>
      )}
      {part.kind === 'led' && (
        <div className="swatches">
          {Object.entries(LED_COLORS).map(([name, c]) => (
            <button key={name} className={`swatch ${part.props.color === name ? 'swatch--on' : ''}`} style={{ background: c }} onClick={() => set({ color: name })} aria-label={name} />
          ))}
        </div>
      )}
      {part.kind === 'mcu' && (
        <div className="field">Palavra do chip
          <div className="row" style={{ margin: 0 }}>
            {([8, 16, 32] as Bits[]).map((b) => (
              <Button key={b} size="sm" variant={(part.props.bits ?? 8) === b ? 'accent' : 'default'}
                onClick={() => set({ bits: b })}>{b}-bit · {mcuPinCount(b)}+{mcuPinCount(b)}</Button>
            ))}
          </div>
        </div>
      )}
      {part.kind === 'mcu' && <McuEditor part={part} sim={sim} dispatch={dispatch} />}
    </Panel>
  );
}
