import { memo, type PointerEvent as RPE } from 'react';
import type { Part } from '../engine/types';
import { G } from '../engine/types';
import { partDef, rotTransform, LED_COLORS, mcuPinCount, SEG_PINS } from '../engine/parts';
import type { PartRuntime } from '../engine/sim';

const INK = 'var(--ink)';
const BODY = 'var(--part-body)';
const TXT = 'var(--part-text)';
const HI = 'var(--wire-hi)';

const SEG: Record<string, string> = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc',
  8: 'abcdefg', 9: 'abcdfg', 10: 'abcefg', 11: 'cdefg', 12: 'adef', 13: 'bcdeg', 14: 'adefg', 15: 'aefg',
};
const SEG_GEOM: Record<string, [number, number, number, number]> = {
  a: [6, 0, 20, 5], d: [6, 50, 20, 5], g: [6, 25, 20, 5],
  f: [0, 4, 5, 22], b: [27, 4, 5, 22], e: [0, 29, 5, 22], c: [27, 29, 5, 22],
};

interface Props {
  part: Part;
  rt?: PartRuntime;
  pinVal: (pin: string) => boolean;
  selected?: boolean;
  ghost?: boolean;
  onBodyDown?: (e: RPE) => void;
  onActuate?: (down: boolean) => void;
}

// resistor colour code: 1st digit, 2nd digit, multiplier
const BAND = ['#111', '#7a4a1e', '#d22', '#f80', '#ee0', '#2a2', '#24d', '#a3c', '#888', '#fff'];
function bands(ohms: number) {
  const e = Math.max(0, Math.floor(Math.log10(ohms)) - 1);
  const two = Math.round(ohms / 10 ** e);
  return [Math.floor(two / 10), two % 10, e].map((d) => BAND[d]);
}

const pix = (x: number, y: number, t: string, size = 7, anchor: 'start' | 'middle' | 'end' = 'middle', fill = TXT) =>
  <text x={x} y={y} textAnchor={anchor} fontSize={size} fill={fill} fontFamily="var(--font-pixel)" pointerEvents="none">{t}</text>;

const leg = (x1: number, y1: number, x2: number, y2: number, on: boolean) =>
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? HI : INK} strokeWidth={3} strokeLinecap="square" />;

function Body({ part, rt, pinVal, onActuate }: Props) {
  const d = partDef(part);
  const W = d.w * G, H = d.h * G;
  const actuator = (down: boolean) => (e: RPE) => { e.stopPropagation(); onActuate?.(down); };

  switch (part.kind) {
    case 'and': case 'nand': case 'or': case 'nor': case 'xor': {
      const isAnd = part.kind === 'and' || part.kind === 'nand';
      const bubble = part.kind === 'nand' || part.kind === 'nor';
      const out = pinVal('Y');
      return (
        <g>
          {leg(0, 20, isAnd ? 14 : 20, 20, pinVal('A'))}
          {leg(0, 60, isAnd ? 14 : 20, 60, pinVal('B'))}
          {leg(bubble ? 78 : 70, 40, 80, 40, out)}
          {isAnd
            ? <path d="M14,10 H40 A30,30 0 0 1 40,70 H14 Z" fill={BODY} stroke={INK} strokeWidth={3} />
            : <path d="M12,10 Q30,40 12,70 Q50,70 70,40 Q50,10 12,10 Z" fill={BODY} stroke={INK} strokeWidth={3} />}
          {part.kind === 'xor' && <path d="M5,10 Q23,40 5,70" fill="none" stroke={INK} strokeWidth={3} />}
          {bubble && <circle cx={74} cy={40} r={4} fill={BODY} stroke={INK} strokeWidth={2.5} />}
          <text x={isAnd ? 36 : 38} y={44} textAnchor="middle" fontSize={9} fill={TXT} fontFamily="var(--font-pixel)">{d.short}</text>
        </g>
      );
    }
    case 'not':
      return (
        <g>
          {leg(0, 20, 12, 20, pinVal('A'))}
          {leg(50, 20, 60, 20, pinVal('Y'))}
          <path d="M12,6 L42,20 L12,34 Z" fill={BODY} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <circle cx={46} cy={20} r={4} fill={BODY} stroke={INK} strokeWidth={2.5} />
        </g>
      );
    case 'vcc':
      return (
        <g>
          {leg(30, 20, 40, 20, true)}
          <rect x={4} y={6} width={26} height={28} rx={3} fill="var(--primary)" stroke={INK} strokeWidth={3} />
          <rect x={10} y={2} width={14} height={5} fill={INK} />
          <text x={17} y={26} textAnchor="middle" fontSize={14} fill="#fff" fontFamily="var(--font-pixel)">+</text>
        </g>
      );
    case 'switch': {
      const on = !!part.props.on;
      return (
        <g>
          {leg(48, 20, 60, 20, on)}
          <rect x={2} y={4} width={48} height={32} rx={4} fill={BODY} stroke={INK} strokeWidth={3} />
          <g onPointerDown={actuator(true)} style={{ cursor: 'pointer' }}>
            <rect x={8} y={12} width={36} height={16} rx={8} fill={on ? 'var(--ok)' : '#555'} stroke={INK} strokeWidth={2} />
            <rect x={on ? 28 : 10} y={10} width={14} height={20} rx={3} fill="var(--paper-2)" stroke={INK} strokeWidth={2.5}
              style={{ transition: 'x var(--dur) var(--ease-pop)' }} />
          </g>
        </g>
      );
    }
    case 'button': {
      const on = !!part.props.pressed;
      return (
        <g>
          {leg(48, 20, 60, 20, on)}
          <rect x={2} y={4} width={48} height={32} rx={4} fill={BODY} stroke={INK} strokeWidth={3} />
          <g onPointerDown={actuator(true)} onPointerUp={actuator(false)} onPointerLeave={() => on && onActuate?.(false)} style={{ cursor: 'pointer' }}>
            <circle cx={26} cy={22} r={11} fill={INK} />
            <circle cx={26} cy={on ? 22 : 19} r={11} fill="var(--primary)" stroke={INK} strokeWidth={2.5} />
          </g>
        </g>
      );
    }
    case 'clock': {
      const on = !!rt?.clk;
      return (
        <g>
          {leg(48, 20, 60, 20, on)}
          <rect x={2} y={4} width={48} height={32} rx={4} fill={BODY} stroke={INK} strokeWidth={3} />
          <polyline points="8,26 14,26 14,14 22,14 22,26 30,26 30,14 38,14 38,26 44,26" fill="none" stroke={on ? HI : '#888'} strokeWidth={2.5} />
          <circle cx={44} cy={10} r={3} fill={on ? HI : '#444'} />
        </g>
      );
    }
    case 'led': {
      const on = pinVal('A');
      const c = LED_COLORS[part.props.color ?? 'red'] ?? LED_COLORS.red;
      return (
        <g>
          {leg(0, 20, 8, 20, on)}
          {on && <circle cx={22} cy={20} r={18} fill={c} opacity={0.35} style={{ filter: 'blur(4px)' }} />}
          <rect x={10} y={22} width={24} height={8} fill={INK} />
          <path d="M12,24 V16 A10,10 0 0 1 32,16 V24 Z" fill={on ? c : `color-mix(in srgb, ${c} 30%, #222)`} stroke={INK} strokeWidth={2.5} />
          {on && <rect x={16} y={10} width={4} height={6} fill="#fff" opacity={0.8} />}
        </g>
      );
    }
    case 'hex': {
      let v = 0;
      for (let i = 0; i < 4; i++) if (pinVal(`D${i}`)) v |= 1 << i;
      const lit = SEG[v];
      return (
        <g>
          {[0, 1, 2, 3].map((i) => <g key={i}>{leg(0, (i + 1) * G, 10, (i + 1) * G, pinVal(`D${i}`))}</g>)}
          <rect x={8} y={4} width={W - 12} height={H - 8} rx={4} fill="#111" stroke={INK} strokeWidth={3} />
          <g transform={`translate(${W / 2 - 14},${H / 2 - 30})`}>
            {Object.entries(SEG_GEOM).map(([s, [x, y, w, h]]) => (
              <rect key={s} x={x} y={y} width={w} height={h} rx={2} fill={lit.includes(s) ? '#ff4040' : '#3a1010'}
                style={lit.includes(s) ? { filter: 'drop-shadow(0 0 3px #ff4040)' } : undefined} />
            ))}
          </g>
        </g>
      );
    }
    case 'gnd':
      return (
        <g>
          {leg(20, 0, 20, 14, false)}
          <rect x={4} y={14} width={32} height={5} fill={INK} />
          <rect x={10} y={22} width={20} height={5} fill={INK} />
          <rect x={16} y={30} width={8} height={5} fill={INK} />
        </g>
      );
    case 'resistor': {
      const [c1, c2, c3] = bands(part.props.ohms ?? 1000);
      return (
        <g>
          {leg(0, 20, 18, 20, pinVal('1'))}{leg(62, 20, 80, 20, pinVal('2'))}
          <rect x={16} y={11} width={48} height={18} rx={8} fill="#e8cf9a" stroke={INK} strokeWidth={2.5} />
          <rect x={24} y={12} width={5} height={16} fill={c1} />
          <rect x={33} y={12} width={5} height={16} fill={c2} />
          <rect x={42} y={12} width={5} height={16} fill={c3} />
          <rect x={53} y={12} width={4} height={16} fill="#c9a43a" />
        </g>
      );
    }
    case 'spst': {
      const on = !!part.props.on;
      return (
        <g>
          {leg(0, 20, 18, 20, pinVal('1'))}{leg(62, 20, 80, 20, pinVal('2'))}
          <rect x={10} y={4} width={60} height={32} rx={4} fill={BODY} stroke={INK} strokeWidth={2.5} opacity={0.9} />
          <g onPointerDown={actuator(true)} style={{ cursor: 'pointer' }}>
            <rect x={10} y={4} width={60} height={32} fill="transparent" />
            <circle cx={22} cy={24} r={4} fill={INK} />
            <circle cx={58} cy={24} r={4} fill={on ? 'var(--ok)' : INK} />
            <line x1={22} y1={24} x2={on ? 58 : 52} y2={on ? 24 : 8} stroke={on ? HI : 'var(--paper-2)'} strokeWidth={4} strokeLinecap="round"
              style={{ transition: 'all var(--dur) var(--ease-pop)' }} />
          </g>
        </g>
      );
    }
    case 'push': {
      const on = !!part.props.pressed;
      return (
        <g>
          {leg(0, 20, 18, 20, pinVal('1'))}{leg(62, 20, 80, 20, pinVal('2'))}
          <rect x={14} y={14} width={52} height={22} rx={3} fill="#2b2b2b" stroke={INK} strokeWidth={2.5} />
          <g onPointerDown={actuator(true)} onPointerUp={actuator(false)} onPointerLeave={() => on && onActuate?.(false)} style={{ cursor: 'pointer' }}>
            <rect x={14} y={0} width={52} height={36} fill="transparent" />
            <rect x={24} y={on ? 18 : 12} width={32} height={8} rx={2} fill={on ? HI : 'var(--paper-2)'} stroke={INK} strokeWidth={2} />
            <rect x={32} y={on ? 8 : 2} width={16} height={10} rx={3} fill="var(--primary)" stroke={INK} strokeWidth={2} />
          </g>
          <circle cx={22} cy={30} r={2.5} fill={pinVal('1') ? HI : '#999'} /><circle cx={58} cy={30} r={2.5} fill={pinVal('2') ? HI : '#999'} />
        </g>
      );
    }
    case 'diode':
      return (
        <g>
          {leg(0, 20, 26, 20, pinVal('A'))}{leg(52, 20, 80, 20, pinVal('K'))}
          <path d="M26,8 L50,20 L26,32 Z" fill={BODY} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <rect x={50} y={7} width={4} height={26} fill={INK} />
          {pix(8, 10, 'A', 6)}{pix(72, 10, 'K', 6)}
        </g>
      );
    case 'ledr': {
      const on = !!rt?.on, burnt = !!rt?.burnt;
      const c = LED_COLORS[part.props.color ?? 'red'] ?? LED_COLORS.red;
      return (
        <g>
          {leg(0, 20, 26, 20, pinVal('A'))}{leg(54, 20, 80, 20, pinVal('K'))}
          {on && <circle cx={40} cy={18} r={22} fill={c} opacity={0.4} style={{ filter: 'blur(5px)' }} />}
          <rect x={25} y={24} width={30} height={7} fill={INK} />
          <path d="M28,26 V16 A12,12 0 0 1 52,16 V26 Z" stroke={INK} strokeWidth={2.5}
            fill={burnt ? '#2a2420' : on ? c : `color-mix(in srgb, ${c} 30%, #222)`} />
          {on && <rect x={33} y={9} width={4} height={7} fill="#fff" opacity={0.8} />}
          {burnt && (
            <g className="smoke">
              <path d="M34,12 L40,20 L45,13" fill="none" stroke="#000" strokeWidth={1.5} />
              <circle cx={40} cy={2} r={5} fill="#777" opacity={0.6} /><circle cx={47} cy={-5} r={4} fill="#888" opacity={0.45} />
            </g>
          )}
          {pix(10, 12, '+', 8)}{pix(70, 12, '−', 8)}
        </g>
      );
    }
    case 'nmos': case 'pmos': {
      const P = part.kind === 'pmos', on = !!rt?.on;
      const ch = on ? 'var(--ok)' : '#777';
      const top = P ? 'S' : 'D', bot = P ? 'D' : 'S';
      return (
        <g>
          {leg(0, 40, P ? 8 : 16, 40, pinVal('G'))}
          {P && <circle cx={12} cy={40} r={4} fill={BODY} stroke={INK} strokeWidth={2} />}
          {leg(40, 0, 40, 24, pinVal(top))}{leg(40, 56, 40, 80, pinVal(bot))}
          <rect x={10} y={14} width={46} height={52} rx={4} fill={BODY} stroke={INK} strokeWidth={2.5} opacity={0.85} />
          <rect x={17} y={26} width={4} height={28} fill={INK} />
          <line x1={27} y1={22} x2={27} y2={58} stroke={ch} strokeWidth={4} strokeDasharray={on ? undefined : '6 4'} />
          <line x1={27} y1={24} x2={40} y2={24} stroke={on ? ch : INK} strokeWidth={3} />
          <line x1={27} y1={56} x2={40} y2={56} stroke={on ? ch : INK} strokeWidth={3} />
          {pix(50, 44, P ? 'P' : 'N', 9)}
          {pix(48, 12, top, 6, 'start')}{pix(48, 76, bot, 6, 'start')}{pix(4, 34, 'G', 6, 'start')}
        </g>
      );
    }
    case 'buf3': {
      const en = pinVal('EN');
      return (
        <g>
          {leg(0, 40, 16, 40, pinVal('A'))}{leg(58, 40, 80, 40, pinVal('Y'))}{leg(40, 54, 40, 80, en)}
          <path d="M16,16 L60,40 L16,64 Z" fill={BODY} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          {pix(30, 44, en ? 'ON' : 'Z', 7)}
          {pix(46, 74, 'EN', 6, 'end')}
        </g>
      );
    }
    case 'jkff':
      return (
        <g>
          {leg(0, 20, 10, 20, pinVal('J'))}{leg(0, 60, 10, 60, pinVal('C'))}{leg(0, 100, 10, 100, pinVal('K'))}
          {leg(70, 20, 80, 20, pinVal('Q'))}{leg(70, 100, 80, 100, pinVal('NQ'))}
          <rect x={10} y={4} width={60} height={112} rx={3} fill={BODY} stroke={INK} strokeWidth={3} />
          <path d="M10,52 L18,60 L10,68" fill="none" stroke={TXT} strokeWidth={2} />
          {pix(16, 24, 'J', 9, 'start')}{pix(16, 104, 'K', 9, 'start')}{pix(64, 24, 'Q', 9, 'end')}{pix(64, 104, 'Q̅', 9, 'end')}
          {pix(40, 64, 'JK', 8)}
        </g>
      );
    case 'cnt4': {
      const n = rt?.n ?? 0;
      return (
        <g>
          {leg(0, 20, 10, 20, pinVal('C'))}{leg(0, 80, 10, 80, pinVal('R'))}
          {[0, 1, 2, 3].map((i) => <g key={i}>{leg(90, (i + 1) * G, 100, (i + 1) * G, pinVal(`Q${i}`))}{pix(84, (i + 1) * G + 3, `Q${i}`, 6, 'end')}</g>)}
          {leg(90, 100, 100, 100, pinVal('CO'))}
          <rect x={10} y={4} width={80} height={112} rx={3} fill={BODY} stroke={INK} strokeWidth={3} />
          <path d="M10,12 L18,20 L10,28" fill="none" stroke={TXT} strokeWidth={2} />
          {pix(16, 84, 'CLR', 6, 'start')}{pix(84, 104, 'CO', 6, 'end')}
          <rect x={20} y={40} width={36} height={24} fill="#111" stroke={INK} strokeWidth={2} />
          {pix(38, 57, n.toString(16).toUpperCase().padStart(2, '0'), 10, 'middle', '#ff4040')}
        </g>
      );
    }
    case 'seg7': {
      const m = rt?.seg ?? 0;
      return (
        <g>
          {[...SEG_PINS, 'COM'].map((s, i) => (
            <g key={s}>{leg(0, (i + 1) * G, 10, (i + 1) * G, pinVal(s))}{pix(16, (i + 1) * G + 3, s === 'COM' ? 'C' : s, 6, 'start')}</g>
          ))}
          <rect x={10} y={4} width={W - 14} height={H - 8} rx={4} fill="#111" stroke={INK} strokeWidth={3} />
          <g transform={`translate(${W / 2 - 4},${H / 2 - 44}) scale(1.6)`}>
            {SEG_PINS.map((s, i) => {
              const [x, y, w, h] = SEG_GEOM[s];
              const lit = !!(m & (1 << i));
              return <rect key={s} x={x} y={y} width={w} height={h} rx={2} fill={lit ? '#ff4040' : '#3a1010'}
                style={lit ? { filter: 'drop-shadow(0 0 3px #ff4040)' } : undefined} />;
            })}
          </g>
        </g>
      );
    }
    case 'buzzer': {
      const on = !!rt?.on;
      return (
        <g>
          {leg(0, 20, 12, 20, pinVal('P'))}{leg(0, 40, 12, 40, pinVal('N'))}
          {pix(6, 14, '+', 7)}{pix(6, 54, '−', 7)}
          <circle cx={34} cy={30} r={20} fill="#1d1d1d" stroke={INK} strokeWidth={3} />
          <circle cx={34} cy={30} r={5} fill={on ? HI : '#444'} />
          {on && <g className="buzz" fill="none" stroke="var(--accent)" strokeWidth={2.5}>
            <path d="M50,14 A22,22 0 0 1 50,46" /><path d="M56,8 A30,30 0 0 1 56,52" />
          </g>}
        </g>
      );
    }
    case 'dff':
      return (
        <g>
          {leg(0, 20, 10, 20, pinVal('D'))}{leg(0, 60, 10, 60, pinVal('C'))}
          {leg(70, 20, 80, 20, pinVal('Q'))}{leg(70, 60, 80, 60, pinVal('NQ'))}
          <rect x={10} y={4} width={60} height={72} rx={3} fill={BODY} stroke={INK} strokeWidth={3} />
          <path d="M10,52 L18,60 L10,68" fill="none" stroke={TXT} strokeWidth={2} />
          {[['D', 16, 24], ['Q', 56, 24], ['Q̅', 56, 64]].map(([t, x, y]) =>
            <text key={t as string} x={x} y={y} fontSize={9} fill={TXT} fontFamily="var(--font-pixel)">{t}</text>)}
          <text x={40} y={44} textAnchor="middle" fontSize={7} fill={TXT} fontFamily="var(--font-pixel)" opacity={0.6}>DFF</text>
        </g>
      );
    case 'mcu': {
      const bits = part.props.bits ?? 8;
      const n = mcuPinCount(bits);
      const err = !!rt?.err;
      return (
        <g>
          {Array.from({ length: n }, (_, i) => (
            <g key={i}>
              {leg(0, (i + 1) * G, 14, (i + 1) * G, pinVal(`I${i}`))}
              {leg(W - 14, (i + 1) * G, W, (i + 1) * G, pinVal(`O${i}`))}
              <text x={18} y={(i + 1) * G + 3} fontSize={6} fill={TXT} fontFamily="var(--font-pixel)" opacity={0.7}>I{i}</text>
              <text x={W - 18} y={(i + 1) * G + 3} fontSize={6} fill={TXT} textAnchor="end" fontFamily="var(--font-pixel)" opacity={0.7}>O{i}</text>
            </g>
          ))}
          <rect x={14} y={4} width={W - 28} height={H - 8} rx={3} fill={BODY} stroke={INK} strokeWidth={3} />
          <path d={`M${W / 2 - 7},4 A7,7 0 0 0 ${W / 2 + 7},4`} fill="var(--pcb)" stroke={INK} strokeWidth={2} />
          <text x={W / 2} y={H / 2 - 2} textAnchor="middle" fontSize={9} fill={TXT} fontFamily="var(--font-pixel)">MCU</text>
          <text x={W / 2} y={H / 2 + 12} textAnchor="middle" fontSize={8} fill="var(--accent)" fontFamily="var(--font-pixel)">{bits}b</text>
          <circle cx={W / 2} cy={H - 14} r={3} fill={err ? 'var(--danger)' : 'var(--ok)'} />
        </g>
      );
    }
  }
}

export const PartView = memo(function PartView(props: Props) {
  const { part, selected, ghost, onBodyDown } = props;
  const d = partDef(part);
  const rot = rotTransform(d.w, d.h, part.rot, G);
  const bw = (part.rot % 180 ? d.h : d.w) * G, bh = (part.rot % 180 ? d.w : d.h) * G;
  return (
    <g transform={`translate(${part.x * G},${part.y * G})`} opacity={ghost ? 0.55 : 1} className="part"
      style={{ cursor: ghost ? 'copy' : 'grab', pointerEvents: ghost ? 'none' : undefined }}>
      {selected && <rect x={-6} y={-6} width={bw + 12} height={bh + 12} rx={4} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 4" className="sel-ants" />}
      <g transform={rot} onPointerDown={onBodyDown} style={{ filter: 'drop-shadow(2px 3px 0 rgba(0,0,0,.35))' }}>
        <rect width={d.w * G} height={d.h * G} fill="transparent" />
        <Body {...props} />
      </g>
      {part.props.label && (
        <g transform={`translate(${bw / 2},-10)`} pointerEvents="none">
          <rect x={-12} y={-9} width={24} height={14} rx={2} fill="var(--accent)" stroke={INK} strokeWidth={2} />
          <text y={2} textAnchor="middle" fontSize={8} fontFamily="var(--font-pixel)" fill="var(--accent-ink)">{part.props.label}</text>
        </g>
      )}
      {part.locked && <text x={bw - 2} y={bh + 10} fontSize={9} textAnchor="end" pointerEvents="none">🔒</text>}
    </g>
  );
});
