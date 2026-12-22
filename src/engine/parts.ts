import type { Kind, Part, PinDef, Rot, Bits } from './types';

export interface PartDef {
  kind: Kind;
  name: string;
  short: string;
  group: 'Fontes' | 'Discretos' | 'Lógica' | 'Memória' | 'Saídas' | 'Chips';
  blurb: string;
  w: number;
  h: number;
  pins: PinDef[];
}

const gate2 = (kind: Kind, name: string, short: string, blurb: string): PartDef => ({
  kind, name, short, group: 'Lógica', blurb, w: 4, h: 4,
  pins: [
    { id: 'A', x: 0, y: 1, dir: 'in' },
    { id: 'B', x: 0, y: 3, dir: 'in' },
    { id: 'Y', x: 4, y: 2, dir: 'out' },
  ],
});

export const mcuPinCount = (bits: Bits) => (bits === 8 ? 4 : bits === 16 ? 6 : 8);

export const DEFAULT_CODE = `; BitScript — roda 1x por tick
; IN0..INn  OUT0..OUTn  R0..R7  TICK
IF TICK % 4 == 0 THEN R0 = R0 + 1
OUT = R0
`;

const two = (kind: Kind, name: string, short: string, blurb: string, a = '1', b = '2'): PartDef => ({
  kind, name, short, group: 'Discretos', blurb, w: 4, h: 2,
  pins: [{ id: a, x: 0, y: 1, dir: 'io' }, { id: b, x: 4, y: 1, dir: 'io' }],
});
const fet = (kind: Kind, name: string, short: string, blurb: string, top: string, bottom: string): PartDef => ({
  kind, name, short, group: 'Discretos', blurb, w: 3, h: 4,
  pins: [{ id: 'G', x: 0, y: 2, dir: 'in' }, { id: top, x: 2, y: 0, dir: 'io' }, { id: bottom, x: 2, y: 4, dir: 'io' }],
});
const src1 = (kind: Kind, name: string, short: string, blurb: string): PartDef => ({
  kind, name, short, group: 'Fontes', blurb, w: 3, h: 2, pins: [{ id: 'Y', x: 3, y: 1, dir: 'out' }],
});

export const SEG_PINS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const STATIC: Record<Exclude<Kind, 'mcu'>, PartDef> = {
  vcc: { kind: 'vcc', name: 'Fonte VCC', short: 'VCC', group: 'Fontes', blurb: 'Trilho positivo: sempre 1, com força total.', w: 2, h: 2,
    pins: [{ id: 'Y', x: 2, y: 1, dir: 'out' }] },
  gnd: { kind: 'gnd', name: 'Terra GND', short: 'GND', group: 'Fontes', blurb: 'Trilho negativo (0 V): sempre 0, com força total.', w: 2, h: 2,
    pins: [{ id: 'Y', x: 1, y: 0, dir: 'out' }] },
  switch: src1('switch', 'Chave Lógica', 'SW', 'Módulo que entrega 0 ou 1 (já tem pull-down). Clique para alternar.'),
  button: src1('button', 'Botão Lógico', 'BTN', 'Módulo: 1 só enquanto pressionado, 0 solto.'),
  clock: src1('clock', 'Clock', 'CLK', 'Oscilador: alterna 0/1 sozinho no ritmo do período.'),

  resistor: two('resistor', 'Resistor', 'RES', 'Liga dois pontos com força FRACA: serve de pull-up/pull-down e limita a corrente do LED.'),
  spst: two('spst', 'Interruptor', 'INT', 'Contato real: fechado liga os dois terminais, aberto deixa o fio FLUTUANDO. Clique para alternar.'),
  push: two('push', 'Botão Tátil', 'TÁTIL', 'Contato momentâneo: conecta os terminais só enquanto pressionado.'),
  diode: two('diode', 'Diodo', 'DIODO', 'Conduz só de A (ânodo) para K (cátodo): deixa passar 1 para frente e 0 para trás.', 'A', 'K'),
  ledr: { ...two('ledr', 'LED', 'LED', 'Diodo emissor de luz: acende com A=1 e K=0. Sem resistor ele QUEIMA!', 'A', 'K'), group: 'Discretos' },
  nmos: fet('nmos', 'Transistor N (MOSFET)', 'NMOS', 'Chave eletrônica: G=1 liga D↔S. Use embaixo, puxando para o GND.', 'D', 'S'),
  pmos: fet('pmos', 'Transistor P (MOSFET)', 'PMOS', 'Chave eletrônica: G=0 liga S↔D. Use em cima, puxando para o VCC.', 'S', 'D'),

  and: gate2('and', 'Porta AND', 'AND', 'Y = A e B'),
  or: gate2('or', 'Porta OR', 'OR', 'Y = A ou B'),
  xor: gate2('xor', 'Porta XOR', 'XOR', 'Y = A diferente de B'),
  nand: gate2('nand', 'Porta NAND', 'NAND', 'Y = não (A e B)'),
  nor: gate2('nor', 'Porta NOR', 'NOR', 'Y = não (A ou B)'),
  not: { kind: 'not', name: 'Inversor', short: 'NOT', group: 'Lógica', blurb: 'Y = não A', w: 3, h: 2,
    pins: [{ id: 'A', x: 0, y: 1, dir: 'in' }, { id: 'Y', x: 3, y: 1, dir: 'out' }] },
  buf3: { kind: 'buf3', name: 'Buffer Tri-state', short: '3-ST', group: 'Lógica', blurb: 'EN=1: Y copia A. EN=0: Y se desliga (Z) e solta o fio — várias saídas podem dividir um barramento.', w: 4, h: 4,
    pins: [{ id: 'A', x: 0, y: 2, dir: 'in' }, { id: 'EN', x: 2, y: 4, dir: 'in' }, { id: 'Y', x: 4, y: 2, dir: 'out' }] },

  dff: { kind: 'dff', name: 'Flip-Flop D', short: 'DFF', group: 'Memória', blurb: 'Guarda D na borda de subida do CLK.', w: 4, h: 4,
    pins: [
      { id: 'D', x: 0, y: 1, dir: 'in' }, { id: 'C', x: 0, y: 3, dir: 'in' },
      { id: 'Q', x: 4, y: 1, dir: 'out' }, { id: 'NQ', x: 4, y: 3, dir: 'out' },
    ] },
  jkff: { kind: 'jkff', name: 'Flip-Flop JK', short: 'JK', group: 'Memória', blurb: 'Na subida do CLK: J=1 liga, K=1 desliga, J=K=1 inverte, J=K=0 mantém.', w: 4, h: 6,
    pins: [
      { id: 'J', x: 0, y: 1, dir: 'in' }, { id: 'C', x: 0, y: 3, dir: 'in' }, { id: 'K', x: 0, y: 5, dir: 'in' },
      { id: 'Q', x: 4, y: 1, dir: 'out' }, { id: 'NQ', x: 4, y: 5, dir: 'out' },
    ] },
  cnt4: { kind: 'cnt4', name: 'Contador 4 bits', short: 'CNT', group: 'Memória', blurb: 'Soma 1 a cada subida do CLK (0→15→0). CLR=1 zera na hora. CO=1 quando chega em 15.', w: 5, h: 6,
    pins: [
      { id: 'C', x: 0, y: 1, dir: 'in' }, { id: 'R', x: 0, y: 4, dir: 'in' },
      ...[0, 1, 2, 3].map((i) => ({ id: `Q${i}`, x: 5, y: i + 1, dir: 'out' as const })),
      { id: 'CO', x: 5, y: 5, dir: 'out' },
    ] },

  led: { kind: 'led', name: 'LED Módulo', short: 'LEDM', group: 'Saídas', blurb: 'LED com resistor e GND embutidos: acende quando a entrada é 1.', w: 2, h: 2,
    pins: [{ id: 'A', x: 0, y: 1, dir: 'in' }] },
  seg7: { kind: 'seg7', name: 'Display 7 Segmentos', short: '7SEG', group: 'Saídas', blurb: 'Catodo comum: o segmento acende com o pino em 1 e COM ligado ao GND.', w: 4, h: 9,
    pins: [...SEG_PINS.map((id, i) => ({ id, x: 0, y: i + 1, dir: 'in' as const })), { id: 'COM', x: 0, y: 8, dir: 'in' }] },
  hex: { kind: 'hex', name: 'Display Hex', short: 'HEX', group: 'Saídas', blurb: 'Módulo com decodificador: mostra D3..D0 como 0-F.', w: 4, h: 5,
    pins: [0, 1, 2, 3].map((i) => ({ id: `D${i}`, x: 0, y: i + 1, dir: 'in' as const })) },
  buzzer: { kind: 'buzzer', name: 'Buzzer', short: 'BUZZ', group: 'Saídas', blurb: 'Buzzer ativo: apita com + em 1 e − em 0.', w: 3, h: 3,
    pins: [{ id: 'P', x: 0, y: 1, dir: 'in' }, { id: 'N', x: 0, y: 2, dir: 'in' }] },
};

export function partDef(p: Pick<Part, 'kind' | 'props'>): PartDef {
  if (p.kind !== 'mcu') return STATIC[p.kind];
  const bits = p.props.bits ?? 8;
  const n = mcuPinCount(bits);
  const pins: PinDef[] = [];
  for (let i = 0; i < n; i++) {
    pins.push({ id: `I${i}`, x: 0, y: i + 1, dir: 'in' });
    pins.push({ id: `O${i}`, x: 6, y: i + 1, dir: 'out' });
  }
  return { kind: 'mcu', name: `MCU ${bits}-bit`, short: 'MCU', group: 'Chips',
    blurb: 'Chip programável em BitScript.', w: 6, h: n + 1, pins };
}

export const PALETTE: Kind[] = [
  'vcc', 'gnd', 'switch', 'button', 'clock',
  'resistor', 'spst', 'push', 'diode', 'ledr', 'nmos', 'pmos',
  'and', 'or', 'xor', 'nand', 'nor', 'not', 'buf3',
  'dff', 'jkff', 'cnt4',
  'led', 'seg7', 'hex', 'buzzer',
  'mcu',
];

export const OHMS = [220, 1000, 10000] as const;
export const fmtOhms = (r: number) => (r >= 1000 ? `${r / 1000}kΩ` : `${r}Ω`);

export function defaultProps(kind: Kind) {
  switch (kind) {
    case 'switch': case 'spst': return { on: false };
    case 'button': case 'push': return { pressed: false };
    case 'resistor': return { ohms: 1000 };
    case 'ledr': return { color: 'red' };
    case 'clock': return { period: 4 };
    case 'led': return { color: 'red' };
    case 'mcu': return { bits: 8 as Bits, code: DEFAULT_CODE };
    default: return {};
  }
}

/** size of the part's box after rotation, grid units */
export function boxSize(p: Part) {
  const d = partDef(p);
  return p.rot === 90 || p.rot === 270 ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

export function rotatePoint(x: number, y: number, w: number, h: number, rot: Rot) {
  switch (rot) {
    case 90: return { x: h - y, y: x };
    case 180: return { x: w - x, y: h - y };
    case 270: return { x: y, y: w - x };
    default: return { x, y };
  }
}

/** absolute pin position in grid units */
export function pinPos(p: Part, pinId: string) {
  const d = partDef(p);
  const pin = d.pins.find((q) => q.id === pinId);
  if (!pin) return { x: p.x, y: p.y };
  const r = rotatePoint(pin.x, pin.y, d.w, d.h, p.rot);
  return { x: p.x + r.x, y: p.y + r.y };
}

export function rotTransform(w: number, h: number, rot: Rot, g: number) {
  switch (rot) {
    case 90: return `translate(${h * g},0) rotate(90)`;
    case 180: return `translate(${w * g},${h * g}) rotate(180)`;
    case 270: return `translate(0,${w * g}) rotate(270)`;
    default: return '';
  }
}

export const LED_COLORS: Record<string, string> = {
  red: '#ff3b3b', green: '#4dff6a', yellow: '#ffd23b', blue: '#3bb5ff', pink: '#ff5fd2',
};
