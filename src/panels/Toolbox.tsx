import { motion } from 'motion/react';
import type { Dispatch } from 'react';
import type { Kind, Tool, Part } from '../engine/types';
import { G } from '../engine/types';
import { PALETTE, partDef, defaultProps } from '../engine/parts';
import { PartView } from '../board/PartView';
import type { Action } from '../store';
import { Panel, Kbd } from '../design/ui';
import { ToolboxCatalog } from './Catalog';
import { sfx } from '../sfx';

function Thumb({ kind }: { kind: Kind }) {
  const p: Part = { id: 't', kind, x: 0, y: 0, rot: 0, props: defaultProps(kind) };
  const d = partDef(p);
  const pad = 10;
  return (
    <svg viewBox={`${-pad} ${-pad} ${d.w * G + pad * 2} ${d.h * G + pad * 2}`} width="100%" height="40" style={{ pointerEvents: 'none' }}>
      <PartView part={p} pinVal={() => kind === 'vcc'} />
    </svg>
  );
}

const TOOLS: { tool: Tool; icon: string; label: string; k: string }[] = [
  { tool: { t: 'select' }, icon: '➤', label: 'Mover', k: '1' },
  { tool: { t: 'erase' }, icon: '✖', label: 'Apagar', k: '2' },
];

export function Toolbox({ tool, dispatch, allowed }: { tool: Tool; dispatch: Dispatch<Action>; allowed?: Kind[] }) {
  const groups = [...new Set(PALETTE.map((k) => partDef({ kind: k, props: {} }).group))];
  return (
    <Panel title="Ferramentas" className="toolbox">
      <div className="tool-row tool-row--2">
        {TOOLS.map((t) => (
          <button key={t.label} className={`tool ${tool.t === t.tool.t ? 'tool--on' : ''}`} onClick={() => { dispatch({ type: 'tool', tool: t.tool }); sfx.click(); }} title={`${t.label} (${t.k})`}>
            <span className="tool__icon">{t.icon}</span>
            <span>{t.label}</span>
            <Kbd>{t.k}</Kbd>
          </button>
        ))}
      </div>
      <p className="wire-tip">▣ Peças: escolha uma e clique no quadro (<b>Shift</b>+clique coloca várias).<br />〰 Fios: <b>clique</b> num pino para ligar ao mais próximo, ou <b>arraste</b> de um pino a outro.</p>
      <div className="parts-scroll toolbox-palette" aria-label="Peças da simulação" role="region">
        {groups.map((g) => (
          <div key={g}>
            <h3 className="group-title">{g}</h3>
            <div className="part-grid">
              {PALETTE.filter((k) => partDef({ kind: k, props: {} }).group === g).map((k) => {
                const d = partDef({ kind: k, props: {} });
                const locked = allowed && !allowed.includes(k);
                const on = tool.t === 'place' && tool.kind === k;
                return (
                  <motion.button key={k} className={`tile ${on ? 'tile--on' : ''} ${locked ? 'tile--locked' : ''}`} disabled={locked}
                    title={`${d.name} — ${d.blurb}`}
                    whileHover={locked ? undefined : { y: -4 }} whileTap={locked ? undefined : { y: 2, scale: 0.96 }}
                    onClick={() => { dispatch({ type: 'tool', tool: { t: 'place', kind: k } }); sfx.click(); }}>
                    <Thumb kind={k} />
                    <span className="tile__name">{d.short}</span>
                    {locked && <span className="tile__lock">🔒</span>}
                  </motion.button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ToolboxCatalog />
    </Panel>
  );
}
