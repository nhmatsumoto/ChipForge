import { useEffect, useReducer, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Doc } from './engine/types';
import { reducer, initialState } from './store';
import { step, emptySim, type SimState } from './engine/sim';
import { CHALLENGES, challengeDoc, runTest, newId, type TestResult } from './engine/challenges';
import { DEFAULT_CODE } from './engine/parts';
import { Board } from './board/Board';
import { TopBar } from './panels/TopBar';
import { Toolbox } from './panels/Toolbox';
import { Inspector } from './panels/Inspector';
import { MissionPanel, WinDialog, MissionMap } from './panels/Missions';
import { Button, Dialog, Speech, Kbd } from './design/ui';
import { loadWorkshop, save, type Mode } from './saves';
import { sfx, setMuted } from './sfx';

/** a small demo board for free mode */
function demoDoc(): Doc {
  const sw = newId(), sw2 = newId(), g = newId(), led = newId(), clk = newId(), mcu = newId();
  const leds = [0, 1, 2, 3].map(() => newId());
  return {
    parts: [
      { id: sw, kind: 'switch', x: 6, y: 6, rot: 0, props: { on: true, label: 'A' } },
      { id: sw2, kind: 'switch', x: 6, y: 11, rot: 0, props: { on: false, label: 'B' } },
      { id: g, kind: 'or', x: 14, y: 7, rot: 0, props: {} },
      { id: led, kind: 'led', x: 23, y: 8, rot: 0, props: { color: 'yellow' } },
      { id: clk, kind: 'clock', x: 6, y: 22, rot: 0, props: { period: 3 } },
      { id: mcu, kind: 'mcu', x: 16, y: 20, rot: 0, props: { bits: 8, code: DEFAULT_CODE } },
      ...leds.map((id, i) => ({ id, kind: 'led' as const, x: 28, y: 20 + i * 1 + i, rot: 0 as const, props: { color: ['red', 'green', 'blue', 'pink'][i] } })),
    ],
    wires: [
      { id: newId('w'), a: { part: sw, pin: 'Y' }, b: { part: g, pin: 'A' }, via: [] },
      { id: newId('w'), a: { part: sw2, pin: 'Y' }, b: { part: g, pin: 'B' }, via: [] },
      { id: newId('w'), a: { part: g, pin: 'Y' }, b: { part: led, pin: 'A' }, via: [] },
      { id: newId('w'), a: { part: clk, pin: 'Y' }, b: { part: mcu, pin: 'I0' }, via: [] },
      ...leds.map((id, i) => ({ id: newId('w'), a: { part: mcu, pin: `O${i}` }, b: { part: id, pin: 'A' }, via: [] })),
    ],
  };
}

export function App() {
  const [saved] = useState(loadWorkshop);
  const drafts = useRef(saved.docs);
  const startSlot = saved.mode === 'mission' ? saved.chId : 'sandbox';
  const [state, dispatch] = useReducer(reducer, initialState, (s) => ({ ...s, doc: saved.docs[startSlot] ?? (saved.mode === 'sandbox' ? demoDoc() : challengeDoc(CHALLENGES.find(c => c.id === saved.chId)!)) }));
  const [sim, setSim] = useState<SimState>(emptySim);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(8);
  const [mode, setMode] = useState<Mode>(saved.mode);
  const [chId, setChId] = useState(saved.chId);
  const [progress, setProgress] = useState(saved.progress);
  const [result, setResult] = useState<TestResult | null>(null);
  const [win, setWin] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [help, setHelp] = useState(!saved.docs[startSlot]);
  const [muted, setMute] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const slot = mode === 'mission' ? chId : 'sandbox';
  useEffect(() => {
    drafts.current[slot] = state.doc;
    const docSaved = save('doc.' + slot, state.doc);
    const sessionSaved = save('session', { mode, chId });
    setStorageError(!docSaved || !sessionSaved);
    setResult(null);
    setWin(false);
  }, [slot, state.doc, mode, chId]);
  const docRef = useRef(state.doc);
  docRef.current = state.doc;

  const ch = CHALLENGES.find((c) => c.id === chId)!;

  // simulation loop
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setSim((s) => step(docRef.current, s, true)), 1000 / speed);
    return () => clearInterval(id);
  }, [playing, speed]);
  useEffect(() => { setSim((s) => step(state.doc, s, false)); }, [state.doc]);
  useEffect(() => { setMuted(muted); }, [muted]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); return; }
      if (k === '1') dispatch({ type: 'tool', tool: { t: 'select' } });
      else if (k === '2') dispatch({ type: 'tool', tool: { t: 'erase' } });
      else if (k === 'r') dispatch({ type: 'rotate' });
      else if (k === 'p') setPlaying((p) => !p);
      else if (k === 'delete' || k === 'backspace') dispatch({ type: 'delete' });
      else if (k === 'escape') dispatch({ type: 'tool', tool: { t: 'select' } });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadChallenge = (id: string, reset = false) => {
    const c = CHALLENGES.find((x) => x.id === id)!;
    setChId(id);
    setResult(null);
    dispatch({ type: 'load', doc: (!reset && drafts.current[id]) || challengeDoc(c) });
    setSim(emptySim());
  };

  const switchMode = (m: 'sandbox' | 'mission') => {
    if (m === mode) return;
    sfx.click();
    if (m === 'mission') { loadChallenge(chId); }
    else { dispatch({ type: 'load', doc: drafts.current.sandbox ?? demoDoc() }); setSim(emptySim()); }
    setMode(m);
  };

  const test = () => {
    const r = runTest(ch, state.doc);
    setResult(r);
    if (r.ok) {
      sfx.win();
      if (!save('stars.' + ch.id, Math.max(progress[ch.id] ?? 0, r.stars))) setStorageError(true);
      setProgress((p) => ({ ...p, [ch.id]: Math.max(p[ch.id] ?? 0, r.stars) }));
      setWin(true);
    } else sfx.error();
  };

  const idx = CHALLENGES.indexOf(ch);
  const totalStars = Object.values(progress).reduce((a, b) => a + b, 0);

  return (
    <div className="app">
      <div className="sky" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <motion.div key={i} className="cloud" style={{ top: `${8 + i * 17}%` }}
            initial={{ x: `${-20 + i * 30}vw` }} animate={{ x: '110vw' }}
            transition={{ duration: 60 + i * 15, repeat: Infinity, ease: 'linear', delay: -i * 10 }} />
        ))}
      </div>

      <TopBar mode={mode} onMode={switchMode}
        stars={totalStars} maxStars={CHALLENGES.length * 3} muted={muted} onMute={() => setMute(!muted)}
        onHelp={() => setHelp(true)} />

      {storageError && <p role="status" className="err">Não foi possível salvar no navegador.</p>}
      <main className="main">
        <Toolbox tool={state.tool} dispatch={dispatch} allowed={mode === 'mission' ? ch.allowed : undefined} />

        <section className="stage">
          <Board failedPins={mode === 'mission' ? result?.failedPins : undefined} state={state} dispatch={dispatch} sim={sim} />
          <div className="simbar px-panel">
            <Button size="icon" variant={playing ? 'accent' : 'ok'} onClick={() => setPlaying(!playing)} title="Play/Pause (P)">{playing ? '❚❚' : '▶'}</Button>
            <Button size="icon" disabled={playing} onClick={() => setSim((s) => step(state.doc, s, true))} title="Avançar 1 tick">⏭</Button>
            <Button size="icon" onClick={() => setSim(step(state.doc, emptySim(), false))} title="Reiniciar simulação">⟲</Button>
            <label className="speed">VEL
              <input type="range" min={1} max={30} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
            </label>
            <span className="tick">TICK {String(sim.tick).padStart(5, '0')}</span>
            <span className={`status ${playing ? 'status--on' : ''}`}>{playing ? '● RODANDO' : '■ PAUSADO'}</span>
            <span className="spacer" />
            <span className="dim">{state.doc.parts.length} peças · {state.doc.wires.length} fios</span>
            <Button size="icon" disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })} title="Desfazer">↶</Button>
            <Button size="icon" disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })} title="Refazer">↷</Button>
            <Button size="sm" variant="accent" disabled={!state.doc.wires.length} onClick={() => { dispatch({ type: 'reroute' }); sfx.star(); }} title="Recalcula a rota ótima de todos os fios">⚡ Otimizar fios</Button>
            <Button size="sm" onClick={() => { dispatch({ type: 'clear' }); sfx.erase(); }}>Limpar</Button>
          </div>
        </section>

        <aside className="side">
          {mode === 'mission' && (
            <MissionPanel ch={ch} result={result} onTest={test} onReset={() => loadChallenge(ch.id, true)} onMap={() => setMapOpen(true)} />
          )}
          <Inspector state={state} sim={sim} dispatch={dispatch} />
        </aside>
      </main>

      <div className="ground" aria-hidden />

      <WinDialog open={win} result={result} hasNext={idx < CHALLENGES.length - 1}
        onStay={() => setWin(false)} onNext={() => { setWin(false); loadChallenge(CHALLENGES[idx + 1].id); }} />
      <MissionMap open={mapOpen} onClose={() => setMapOpen(false)} progress={progress} onPick={(id) => { setMapOpen(false); loadChallenge(id); }} />
      <Dialog open={help} onClose={() => setHelp(false)}>
        <h2 className="px-panel__title">Como jogar</h2>
        <Speech>
          Oi, eu sou o <b>Bitto</b>! Esta é a sua losa de corte. Pegue uma peça na caixa à esquerda e clique na losa para colocar (o cursor volta ao ponteiro; segure <b>Shift</b> para colocar várias).
          Para ligar: <b>um clique num pino</b> conecta ao pino compatível mais próximo (passe o mouse para ver a prévia),
          ou <b>arraste</b> de um pino até outro. Solte uma peça com os pinos <b>encostados</b> em outra e elas se conectam sozinhas.
          <b>Arraste qualquer trecho de um fio</b> para remodelar o caminho; duplo clique o re-rota. Chaves e botões são clicáveis.
          O <b>MCU</b> é programável em BitScript: selecione-o e escreva o código no Inspetor.
        </Speech>
        <ul className="keys" style={{ marginTop: 16 }}>
          <li><Kbd>1</Kbd> mover · <Kbd>2</Kbd> apagar (clique num pino apaga os fios dele)</li>
          <li><Kbd>R</Kbd> girar · <Kbd>Del</Kbd> apagar · <Kbd>P</Kbd> play/pause</li>
          <li><Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd> desfazer · <Kbd>Esc</Kbd> cancelar</li>
          <li>Roda do mouse = zoom · <Kbd>Espaço</Kbd>/botão direito + arrastar = mover a vista</li>
          <li>Fios se roteiam sozinhos desviando das peças · solte um arraste <b>sobre um fio</b> para criar uma junção · <b>⚡ Otimizar</b> refaz todas as rotas.</li>
        </ul>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button onClick={() => setHelp(false)}>Modo livre</Button>
          <Button variant="primary" onClick={() => { setHelp(false); switchMode('mission'); }}>▶ Começar missões</Button>
        </div>
      </Dialog>
    </div>
  );
}
