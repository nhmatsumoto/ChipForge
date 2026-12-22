import { useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent as RPE } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { PinRef, Part, Wire } from '../engine/types';
import { G, MAT_W, MAT_H } from '../engine/types';
import { partDef, pinPos, defaultProps, boxSize } from '../engine/parts';
import { key, type SimState } from '../engine/sim';
import { newId } from '../engine/challenges';
import { beginReshape, applyReshape, type Pt, type ReshapeDrag } from '../engine/route';
import { routeAll, wireAt } from '../engine/router';
import { quickTarget, snapPairs, nearestPin, wired, type PinInfo } from '../engine/connect';
import type { Action, State } from '../store';
import { PartView } from './PartView';
import { MatGrid, MatFrame, RULER } from './Mat';
import { sfx } from '../sfx';

const pts = (p: Pt[]) => p.map((q) => `${q.x * G},${q.y * G}`).join(' ');
const pk = (r: PinRef) => `${r.part}.${r.pin}`;
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
type View = { x: number; y: number; k: number };

interface Props { failedPins?: string[]; state: State; dispatch: Dispatch<Action>; sim: SimState }

export function Board({ state, dispatch, sim, failedPins }: Props) {
  const { doc, tool, selected, ghostRot } = state;
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [mouse, setMouse] = useState<Pt>({ x: 0, y: 0 });
  const [hoverPin, setHoverPin] = useState<PinRef | null>(null);
  const [hoverWire, setHoverWire] = useState<string | null>(null);
  const [pops, setPops] = useState<{ id: string; x: number; y: number; color?: string }[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [link, setLink] = useState<{ from: PinRef; sx: number; sy: number; moved: boolean } | null>(null);
  const [reshaping, setReshaping] = useState<string | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const reshape = useRef<{ wire: string; d: ReshapeDrag; start: Pt; moved: boolean } | null>(null);
  const pan = useRef<{ sx: number; sy: number; vx: number; vy: number } | null>(null);
  const space = useRef(false);

  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const R = useMemo(() => routeAll(doc), [doc]);

  // ---------- fixed frame: the board never resizes, zoom only changes grid spacing ----------
  const iw = Math.max(50, size.w - 2 * RULER), ih = Math.max(50, size.h - 2 * RULER);
  const kMin = Math.max(iw / (MAT_W * G), ih / (MAT_H * G));
  const clampView = (v: View): View => {
    const k = Math.max(kMin, Math.min(kMin * 4, v.k));
    return { k, x: Math.min(0, Math.max(iw - MAT_W * G * k, v.x)), y: Math.min(0, Math.max(ih - MAT_H * G * k, v.y)) };
  };
  const sizeRef = useRef({ iw, ih, kMin });
  sizeRef.current = { iw, ih, kMin };

  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const ro = new ResizeObserver(() => { const r = svg.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); });
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  // keep the view valid when the frame size changes (first layout → fit)
  useEffect(() => { setView((v) => clampView(v.k === 1 && v.x === 0 ? { k: kMin, x: (iw - MAT_W * G * kMin) / 2, y: (ih - MAT_H * G * kMin) / 2 } : v)); }, [iw, ih]);

  useEffect(() => {
    const svg = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const cx = e.clientX - r.left - RULER, cy = e.clientY - r.top - RULER;
      setView((v) => {
        const { iw, ih, kMin } = sizeRef.current;
        const k = Math.max(kMin, Math.min(kMin * 4, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        const n = { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
        return { k, x: Math.min(0, Math.max(iw - MAT_W * G * k, n.x)), y: Math.min(0, Math.max(ih - MAT_H * G * k, n.y)) };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['TEXTAREA', 'INPUT'].includes((e.target as HTMLElement).tagName)) space.current = true;
      if (e.key === 'Escape') setLink(null);
    };
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false; };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => { svg.removeEventListener('wheel', onWheel); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, []);

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - RULER - view.x) / view.k / G, y: (e.clientY - r.top - RULER - view.y) / view.k / G };
  };

  const pop = (x: number, y: number, color?: string) => {
    const id = newId('fx');
    setPops((p) => [...p, { id, x, y, color }]);
    setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), 500);
  };

  const connect = (from: PinRef, b: PinInfo) => {
    dispatch({ type: 'wire', a: from, b: b.ref, via: [], id: newId('w') });
    pop(b.x, b.y, 'var(--ok)');
    sfx.wire();
  };
  const capture = (e: RPE) => svgRef.current!.setPointerCapture(e.pointerId);

  const ghostPart: Part | null = tool.t === 'place'
    ? (() => {
        const base = { id: 'ghost', kind: tool.kind, rot: ghostRot, props: defaultProps(tool.kind), x: 0, y: 0 } as Part;
        const b = boxSize(base);
        return { ...base, x: Math.round(mouse.x - b.w / 2), y: Math.round(mouse.y - b.h / 2) };
      })()
    : null;

  const snapWires = (pairs: [PinInfo, PinInfo][]) => {
    if (!pairs.length) return;
    dispatch({ type: 'wires', history: false, wires: pairs.map(([m, o]) => ({ id: newId('w'), a: m.ref, b: o.ref, via: [] })) });
    pairs.forEach(([, o]) => pop(o.x, o.y, 'var(--ok)'));
    sfx.wire();
  };

  // ---------- link target: a pin, or a point on a wire (T-junction) ----------
  const fromInfo = link ? (() => { const p = byId.get(link.from.part); return p ? { ...pinPos(p, link.from.pin), dir: partDef(p).pins.find((d) => d.id === link.from.pin)!.dir } : null; })() : null;
  const pinTarget = link?.moved ? nearestPin(doc, mouse.x, mouse.y) : null;
  const validPin = pinTarget && link && pinTarget.ref.part !== link.from.part ? pinTarget : null;
  const tapTarget = (() => {
    if (!link?.moved || validPin || !fromInfo) return null;
    if (fromInfo.dir === 'in' && wired(doc, link.from)) return null; // inputs take one driver
    const hit = wireAt(R, mouse);
    if (!hit || R.netOfWire.get(hit.wire) === R.netOfPin(link.from)) return null;
    return hit;
  })();

  // ---------- pointer handlers ----------
  const onBgDown = (e: RPE<SVGSVGElement>) => {
    if (e.button === 1 || e.button === 2 || space.current) {
      pan.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      capture(e);
      return;
    }
    if (tool.t === 'place' && ghostPart) {
      const part = { ...ghostPart, id: newId() };
      dispatch({ type: 'add', part });
      sfx.place();
      const b = boxSize(ghostPart);
      pop(ghostPart.x + b.w / 2, ghostPart.y + b.h / 2);
      snapWires(snapPairs({ ...doc, parts: [...doc.parts, part] }, part.id));
      // back to the pointer with the new part selected; Shift keeps placing copies
      if (!e.shiftKey) {
        dispatch({ type: 'tool', tool: { t: 'select' } });
        dispatch({ type: 'select', sel: { type: 'part', id: part.id } });
      }
      return;
    }
    dispatch({ type: 'select', sel: null });
  };

  const onMove = (e: RPE<SVGSVGElement>) => {
    if (pan.current) {
      const p = pan.current;
      setView((v) => clampView({ ...v, x: p.vx + e.clientX - p.sx, y: p.vy + e.clientY - p.sy }));
      return;
    }
    const w = toWorld(e);
    setMouse(w);
    if (drag.current) {
      const d = drag.current;
      const part = byId.get(d.id);
      const nx = Math.round(w.x - d.dx), ny = Math.round(w.y - d.dy);
      if (part && (nx !== part.x || ny !== part.y)) {
        if (!d.moved) { dispatch({ type: 'snapshot' }); d.moved = true; setDragId(d.id); }
        dispatch({ type: 'move', id: d.id, x: nx, y: ny });
      }
    }
    if (link && !link.moved && Math.hypot(e.clientX - link.sx, e.clientY - link.sy) > 5) setLink({ ...link, moved: true });
    const r = reshape.current;
    if (r) {
      const delta = Math.round(r.d.horiz ? w.y - r.start.y : w.x - r.start.x);
      if (delta !== 0 && !r.moved) { dispatch({ type: 'snapshot' }); r.moved = true; setReshaping(r.wire); }
      if (r.moved) dispatch({ type: 'reshape', id: r.wire, via: applyReshape(r.d, delta) });
    }
  };

  const onUp = () => {
    pan.current = null;
    if (drag.current) {
      if (drag.current.moved) snapWires(snapPairs(doc, drag.current.id));
      drag.current = null;
      setDragId(null);
    }
    if (link && fromInfo) {
      if (link.moved) {
        if (validPin) connect(link.from, validPin);
        else if (tapTarget) {
          const host = doc.wires.find((x) => x.id === tapTarget.wire)!;
          dispatch({ type: 'wire', id: newId('w'), a: link.from, b: host.a, via: [], tap: { wire: host.id, ...tapTarget.at } });
          pop(tapTarget.at.x, tapTarget.at.y, 'var(--ok)');
          sfx.wire();
        }
      } else {
        const target = quickTarget(doc, link.from);
        if (target) connect(link.from, target);
        else { sfx.error(); pop(fromInfo.x, fromInfo.y, 'var(--danger)'); }
      }
    }
    setLink(null);
    if (reshape.current) {
      if (!reshape.current.moved) dispatch({ type: 'select', sel: { type: 'wire', id: reshape.current.wire } });
      reshape.current = null;
      setReshaping(null);
    }
  };

  const onPartDown = (p: Part) => (e: RPE) => {
    if (e.button !== 0 || space.current) return;
    e.stopPropagation();
    if (tool.t === 'erase') {
      if (p.locked) { sfx.error(); return; }
      dispatch({ type: 'delete', sel: { type: 'part', id: p.id } }); sfx.erase(); pop(p.x + 1, p.y + 1);
      return;
    }
    if (tool.t === 'place') return;
    dispatch({ type: 'select', sel: { type: 'part', id: p.id } });
    const w = toWorld(e);
    drag.current = { id: p.id, dx: w.x - p.x, dy: w.y - p.y, moved: false };
    capture(e);
  };

  const onPinDown = (ref: PinRef) => (e: RPE) => {
    if (e.button !== 0 || space.current || tool.t === 'place') return;
    e.stopPropagation();
    if (tool.t === 'erase') {
      const ws = doc.wires.filter((w) => sameRef(w.a, ref) || (sameRef(w.b, ref) && !w.tap));
      ws.forEach((w) => dispatch({ type: 'delete', sel: { type: 'wire', id: w.id } }));
      if (ws.length) sfx.erase();
      return;
    }
    setLink({ from: ref, sx: e.clientX, sy: e.clientY, moved: false });
    capture(e);
  };

  const onSegDown = (w: Wire, path: Pt[], seg: number) => (e: RPE) => {
    if (e.button !== 0 || space.current || tool.t === 'place') return;
    e.stopPropagation();
    if (tool.t === 'erase') { dispatch({ type: 'delete', sel: { type: 'wire', id: w.id } }); sfx.erase(); return; }
    const d = beginReshape(path, seg);
    if (!d) { dispatch({ type: 'select', sel: { type: 'wire', id: w.id } }); return; }
    reshape.current = { wire: w.id, d, start: toWorld(e), moved: false };
    capture(e);
  };

  const actuate = (p: Part) => (down: boolean) => {
    if (tool.t === 'erase' || tool.t === 'place') return;
    if (p.kind === 'switch' && down) { dispatch({ type: 'props', id: p.id, props: { on: !p.props.on } }); sfx.toggle(); }
    if (p.kind === 'button') { dispatch({ type: 'props', id: p.id, props: { pressed: down } }); if (down) sfx.toggle(); }
  };

  const netHigh = (net: number | undefined) => net !== undefined && !!sim.net[net];
  const netBad = (net: number | undefined) => net !== undefined && !!sim.conflict[net];
  const pinDir = (r: PinRef) => { const p = byId.get(r.part); return p ? partDef(p).pins.find((d) => d.id === r.pin)?.dir : undefined; };

  // ---------- previews ----------
  const busy = !!(drag.current || link || reshape.current);
  const quick = !busy && hoverPin && tool.t === 'select' ? quickTarget(doc, hoverPin) : null;
  const hoverInfo = hoverPin && byId.get(hoverPin.part) ? { ...pinPos(byId.get(hoverPin.part)!, hoverPin.pin), ref: hoverPin } : null;
  const snaps = dragId ? snapPairs(doc, dragId) : [];
  const previewPath = (a: Pt, b: Pt, from: PinRef) => R.route(a, b, R.netOfPin(from));

  const cursor = pan.current ? 'grabbing' : tool.t === 'place' ? 'copy' : tool.t === 'erase' ? 'not-allowed' : link?.moved ? 'crosshair' : 'default';

  return (
    <svg ref={svgRef} className="board" style={{ cursor }}
      onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp}
      onContextMenu={(e) => e.preventDefault()}>
      <defs>
        <clipPath id="mat-clip"><rect x={RULER} y={RULER} width={iw} height={ih} /></clipPath>
      </defs>
      <g clipPath="url(#mat-clip)">
        <g transform={`translate(${RULER + view.x},${RULER + view.y}) scale(${view.k})`}>
          <MatGrid k={view.k} />

          {/* wires */}
          <g className="wires">
            {doc.wires.map((w) => {
              const path = R.paths.get(w.id);
              if (!path) return null;
              const p = pts(path);
              const net = R.netOfWire.get(w.id);
              const hi = netHigh(net), bad = netBad(net);
              const sel = selected?.type === 'wire' && selected.id === w.id;
              const active = sel || hoverWire === w.id || reshaping === w.id;
              // current flows away from the driving output
              const forward = pinDir(w.a) === 'out' || (!w.tap && pinDir(w.b) !== 'out');
              const flow = pts(forward ? path : [...path].reverse());
              return (
                <g key={w.id} onPointerEnter={() => setHoverWire(w.id)} onPointerLeave={() => setHoverWire(null)}
                  onDoubleClick={(e) => { e.stopPropagation(); dispatch({ type: 'reroute', ids: [w.id] }); sfx.click(); }}>
                  <polyline points={p} fill="none" stroke="var(--ink)" strokeWidth={active ? 9 : 6} strokeLinejoin="round" strokeLinecap="round" />
                  <polyline points={p} fill="none" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round"
                    stroke={bad ? 'var(--wire-bad)' : hi ? 'var(--wire-hi)' : 'var(--wire-lo)'}
                    className={bad ? 'wire-bad' : ''} style={hi ? { filter: 'var(--glow)' } : undefined} />
                  {hi && !bad && <polyline points={flow} fill="none" className="current" pointerEvents="none" />}
                  {sel && <polyline points={p} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 6" className="sel-ants" pointerEvents="none" />}
                  {path.slice(0, -1).map((a, i) => {
                    const b = path[i + 1];
                    return (
                      <line key={i} x1={a.x * G} y1={a.y * G} x2={b.x * G} y2={b.y * G} stroke="transparent" strokeWidth={14}
                        style={{ cursor: tool.t === 'erase' ? 'not-allowed' : a.y === b.y ? 'ns-resize' : 'ew-resize' }}
                        onPointerDown={onSegDown(w, path, i)} />
                    );
                  })}
                  {active && tool.t === 'select' && path.slice(0, -1).map((a, i) => {
                    const b = path[i + 1];
                    if (a.x === b.x && a.y === b.y) return null;
                    const horiz = a.y === b.y;
                    const mx = ((a.x + b.x) / 2) * G, my = ((a.y + b.y) / 2) * G;
                    return (
                      <rect key={`g${i}`} x={mx - (horiz ? 8 : 4)} y={my - (horiz ? 4 : 8)} width={horiz ? 16 : 8} height={horiz ? 8 : 16} rx={2}
                        fill="var(--accent)" stroke="var(--ink)" strokeWidth={2} pointerEvents="none" className="grip" />
                    );
                  })}
                </g>
              );
            })}
            {/* solder dots where a net branches */}
            {R.junctions.map((j) => (
              <rect key={`${j.x},${j.y}`} x={j.x * G - 5} y={j.y * G - 5} width={10} height={10} rx={1}
                fill={netHigh(j.net) ? 'var(--wire-hi)' : 'var(--wire-lo)'} stroke="var(--ink)" strokeWidth={2} pointerEvents="none" />
            ))}
          </g>

          {doc.parts.map((p) => (
            <PartView key={p.id} part={p} rt={sim.rt[p.id]} pinVal={(pin) => !!sim.pin[key(p.id, pin)]}
              selected={selected?.type === 'part' && selected.id === p.id}
              onBodyDown={onPartDown(p)} onActuate={actuate(p)} />
          ))}

          {snaps.map(([m, o]) => (
            <g key={pk(m.ref) + pk(o.ref)} pointerEvents="none">
              <line x1={m.x * G} y1={m.y * G} x2={o.x * G} y2={o.y * G} stroke="var(--ok)" strokeWidth={4} />
              <circle cx={o.x * G} cy={o.y * G} r={10} fill="none" stroke="var(--ok)" strokeWidth={3} className="snap-ring" />
            </g>
          ))}

          {tool.t !== 'place' && doc.parts.map((p) => partDef(p).pins.map((pin) => {
            const pp = pinPos(p, pin.id);
            const ref = { part: p.id, pin: pin.id };
            const k = pk(ref);
            const hov = hoverPin ? sameRef(hoverPin, ref) : false;
            const isQuick = quick ? sameRef(quick.ref, ref) : false;
            const isTarget = validPin ? sameRef(validPin.ref, ref) : false;
            const big = hov || isQuick || isTarget;
            const on = !!sim.pin[k];
            const free = !wired(doc, ref);
            return (
              <g key={k} data-pin={k} transform={`translate(${pp.x * G},${pp.y * G})`} onPointerDown={onPinDown(ref)}
                onPointerEnter={() => setHoverPin(ref)} onPointerLeave={() => setHoverPin(null)} style={{ cursor: tool.t === 'erase' ? 'not-allowed' : 'pointer' }}>
                {failedPins?.includes(k) && <circle r={12} fill="none" stroke="var(--danger)" strokeWidth={3}><title>Saída incorreta no último teste</title></circle>}
                <circle r={10} fill="transparent" />
                {free && tool.t === 'select' && !busy && <circle r={7} fill="none" stroke={pin.dir === 'out' ? 'var(--accent)' : 'var(--paper)'} strokeWidth={1.5} opacity={0.6} className="pin-free" />}
                <rect x={big ? -6 : -4} y={big ? -6 : -4} width={big ? 12 : 8} height={big ? 12 : 8}
                  fill={isQuick || isTarget ? 'var(--ok)' : on ? 'var(--wire-hi)' : pin.dir === 'out' ? 'var(--accent)' : 'var(--paper)'}
                  stroke="var(--ink)" strokeWidth={2} style={{ transition: 'all var(--dur-fast)' }} />
              </g>
            );
          }))}

          {quick && hoverInfo && (
            <g pointerEvents="none">
              <polyline points={pts(previewPath(hoverInfo, quick, hoverInfo.ref))} fill="none" stroke="var(--ok)" strokeWidth={3} strokeDasharray="5 6" className="sel-ants" opacity={0.9} />
              <Tip x={hoverInfo.x} y={hoverInfo.y} text="CLIQUE: LIGAR · ARRASTE: ESCOLHER" />
            </g>
          )}
          {!quick && hoverInfo && !busy && tool.t === 'select' && <Tip x={hoverInfo.x} y={hoverInfo.y} text={`${hoverInfo.ref.pin} · ARRASTE ATÉ UM PINO OU FIO`} />}

          {link?.moved && fromInfo && (() => {
            const end = validPin ?? tapTarget?.at ?? { x: Math.round(mouse.x), y: Math.round(mouse.y) };
            const ok = !!(validPin || tapTarget);
            return (
              <g pointerEvents="none">
                <polyline points={pts(previewPath(fromInfo, end, link.from))} fill="none"
                  stroke={ok ? 'var(--ok)' : 'var(--accent)'} strokeWidth={3} strokeDasharray="6 5" className="sel-ants" />
                {tapTarget && (
                  <>
                    <circle cx={end.x * G} cy={end.y * G} r={9} fill="none" stroke="var(--ok)" strokeWidth={3} className="snap-ring" />
                    <Tip x={end.x} y={end.y} text="SOLTE: JUNÇÃO NO FIO" />
                  </>
                )}
              </g>
            );
          })()}

          {ghostPart && <PartView part={ghostPart} pinVal={() => false} ghost />}

          <AnimatePresence>
            {pops.map((p) => (
              <motion.g key={p.id} initial={{ opacity: 1, scale: 0.2 }} animate={{ opacity: 0, scale: 1.6 }} exit={{ opacity: 0 }}
                transition={{ duration: 0.45 }} style={{ originX: `${p.x * G}px`, originY: `${p.y * G}px` }} pointerEvents="none">
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                  <rect key={a} x={p.x * G + Math.cos((a * Math.PI) / 180) * 18 - 3} y={p.y * G + Math.sin((a * Math.PI) / 180) * 18 - 3}
                    width={6} height={6} fill={p.color ?? (a % 90 ? 'var(--accent)' : 'var(--primary)')} />
                ))}
              </motion.g>
            ))}
          </AnimatePresence>
        </g>
      </g>
      <MatFrame w={size.w} h={size.h} view={view} />
    </svg>
  );
}

function Tip({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.4 + 12;
  return (
    <g transform={`translate(${x * G},${y * G - 20})`} pointerEvents="none">
      <rect x={-w / 2} y={-10} width={w} height={15} fill="var(--ink)" rx={2} />
      <text textAnchor="middle" y={1} fontSize={7} fill="#fff" fontFamily="var(--font-pixel)">{text}</text>
    </g>
  );
}
