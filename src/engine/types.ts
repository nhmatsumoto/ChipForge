export type Bits = 8 | 16 | 32;

export type Kind =
  | 'vcc' | 'gnd' | 'switch' | 'button' | 'clock'
  | 'resistor' | 'spst' | 'push' | 'diode' | 'ledr' | 'nmos' | 'pmos'
  | 'and' | 'or' | 'xor' | 'nand' | 'nor' | 'not' | 'buf3'
  | 'dff' | 'jkff' | 'cnt4'
  | 'led' | 'seg7' | 'hex' | 'buzzer' | 'mcu';

export type Rot = 0 | 90 | 180 | 270;

export interface PartProps {
  label?: string;
  on?: boolean;        // switch, spst
  pressed?: boolean;   // button, push
  ohms?: number;       // resistor
  gen?: number;        // ledr: bumped when a burnt LED is replaced
  period?: number;     // clock: ticks per half cycle
  color?: string;      // led
  bits?: Bits;          // mcu word size
  code?: string;       // mcu program
}

export interface Part {
  id: string;
  kind: Kind;
  x: number; // grid units
  y: number;
  rot: Rot;
  props: PartProps;
  locked?: boolean; // fixed by a mission
}

export interface PinRef { part: string; pin: string }

export interface Wire {
  id: string;
  a: PinRef;
  b: PinRef;
  via: { x: number; y: number }[]; // bend points, grid units (manual wires)
  manual?: boolean;                  // true once the user reshaped it; else auto-routed (A*)
  tap?: { wire: string; x: number; y: number }; // T-junction: ends on another wire (b = that wire's net)
}

export interface Doc { parts: Part[]; wires: Wire[] }

/** in: high-impedance input · out: driven output · io: passive terminal (conducts both ways) */
export type PinDir = 'in' | 'out' | 'io';
export interface PinDef { id: string; x: number; y: number; dir: PinDir }

export type Tool =
  | { t: 'select' }
  | { t: 'erase' }
  | { t: 'place'; kind: Kind };

export const G = 20; // px per grid unit
export const MAT_W = 48;
export const MAT_H = 30;
