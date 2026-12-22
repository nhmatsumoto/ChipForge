// BitScript: a tiny line-based language for the programmable MCU.
//   R0 = R0 + 1
//   OUT1 = IN0 & IN1
//   IF TICK % 8 == 0 THEN OUT = ~OUT ELSE R1 = 0
import type { Bits } from './types';

type Expr =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'un'; op: string; a: Expr }
  | { t: 'bin'; op: string; a: Expr; b: Expr };

type Stmt =
  | { t: 'set'; name: string; e: Expr }
  | { t: 'if'; c: Expr; then: Stmt; else?: Stmt };

export interface Program { stmts: Stmt[]; bits: Bits; pins: number }
export interface CompileError { line: number; msg: string }
export interface McuState { r: number[]; out: number; tick: number }

const OPS = ['<<', '>>', '<=', '>=', '==', '!=', '&&', '||'];
const SINGLE = '+-*/%&|^!~<>()=';
const KEYWORDS = new Set(['IF', 'THEN', 'ELSE']);

function tokenize(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const two = src.slice(i, i + 2);
    if (OPS.includes(two)) { out.push(two); i += 2; continue; }
    if (SINGLE.includes(c)) { out.push(c); i++; continue; }
    const m = /^(0x[0-9a-f]+|0b[01]+|\d+|[a-z_][a-z0-9_]*)/i.exec(src.slice(i));
    if (!m) throw new Error(`caractere inesperado "${c}"`);
    out.push(m[1].toUpperCase().replace(/^0X/, '0x').replace(/^0B/, '0b'));
    i += m[1].length;
  }
  return out;
}

const PREC: [string[], number][] = [
  [['||'], 1], [['&&'], 2], [['|'], 3], [['^'], 4], [['&'], 5],
  [['==', '!='], 6], [['<', '>', '<=', '>='], 7], [['<<', '>>'], 8],
  [['+', '-'], 9], [['*', '/', '%'], 10],
];
const precOf = (op: string) => PREC.find(([ops]) => ops.includes(op))?.[1] ?? -1;

class Parser {
  i = 0;
  constructor(private toks: string[], private pins: number) {}
  peek() { return this.toks[this.i]; }
  next() { return this.toks[this.i++]; }
  expect(t: string) {
    const got = this.next();
    if (got !== t) throw new Error(`esperava "${t}" mas achei "${got ?? 'fim da linha'}"`);
  }

  checkVar(name: string, write: boolean) {
    const m = /^(IN|OUT|R)(\d*)$/.exec(name);
    if (name === 'TICK') { if (write) throw new Error('TICK é somente leitura'); return; }
    if (!m) throw new Error(`variável desconhecida "${name}"`);
    const [, base, idx] = m;
    if (base === 'IN' && write) throw new Error('IN é somente leitura');
    if (base === 'R' && idx === '') throw new Error('use R0..R7');
    if (idx !== '') {
      const n = Number(idx);
      const max = base === 'R' ? 8 : this.pins;
      if (n >= max) throw new Error(`${base}${n} não existe (máx ${base}${max - 1})`);
    }
  }

  stmt(): Stmt {
    if (this.peek() === 'IF') {
      this.next();
      const c = this.expr(0);
      this.expect('THEN');
      const then = this.stmt();
      let els: Stmt | undefined;
      if (this.peek() === 'ELSE') { this.next(); els = this.stmt(); }
      return { t: 'if', c, then, else: els };
    }
    const name = this.next();
    if (!name || !/^[A-Z_]/.test(name) || KEYWORDS.has(name)) throw new Error(`comando inválido perto de "${name ?? ''}"`);
    this.checkVar(name, true);
    this.expect('=');
    return { t: 'set', name, e: this.expr(0) };
  }

  expr(minPrec: number): Expr {
    let a = this.unary();
    for (;;) {
      const op = this.peek();
      const p = op ? precOf(op) : -1;
      if (p < 0 || p < minPrec) return a;
      this.next();
      const b = this.expr(p + 1);
      a = { t: 'bin', op, a, b };
    }
  }

  unary(): Expr {
    const t = this.next();
    if (t === undefined) throw new Error('expressão incompleta');
    if (t === '!' || t === '~' || t === '-') return { t: 'un', op: t, a: this.unary() };
    if (t === '(') { const e = this.expr(0); this.expect(')'); return e; }
    if (/^(0x|0b|\d)/.test(t)) return { t: 'num', v: Number(t) };
    if (/^[A-Z_]/.test(t) && !KEYWORDS.has(t)) { this.checkVar(t, false); return { t: 'var', name: t }; }
    throw new Error(`token inesperado "${t}"`);
  }
}

export function compile(code: string, bits: Bits, pins: number): { prog?: Program; errors: CompileError[] } {
  const stmts: Stmt[] = [];
  const errors: CompileError[] = [];
  code.split('\n').forEach((raw, idx) => {
    const line = raw.replace(/(;|\/\/).*$/, '').trim();
    if (!line) return;
    try {
      const p = new Parser(tokenize(line), pins);
      const s = p.stmt();
      if (p.peek() !== undefined) throw new Error(`sobrou "${p.peek()}" no fim da linha`);
      stmts.push(s);
    } catch (e) {
      errors.push({ line: idx + 1, msg: (e as Error).message });
    }
  });
  return errors.length ? { errors } : { prog: { stmts, bits, pins }, errors };
}

const cache = new Map<string, ReturnType<typeof compile>>();
export function compileCached(code: string, bits: Bits, pins: number) {
  const key = `${bits}|${pins}|${code}`;
  let r = cache.get(key);
  if (!r) { r = compile(code, bits, pins); cache.set(key, r); if (cache.size > 200) cache.clear(); }
  return r;
}

export function runProgram(prog: Program, input: number, st: McuState): McuState {
  const mask = prog.bits === 32 ? 0xffffffff : (1 << prog.bits) - 1;
  const pinMask = (1 << prog.pins) - 1;
  const m = (v: number) => (v & mask) >>> 0;
  const r = st.r.slice();
  let out = st.out;

  const read = (name: string): number => {
    if (name === 'TICK') return m(st.tick);
    if (name === 'IN') return input;
    if (name === 'OUT') return out;
    if (name.startsWith('IN')) return (input >> Number(name.slice(2))) & 1;
    if (name.startsWith('OUT')) return (out >> Number(name.slice(3))) & 1;
    return r[Number(name.slice(1))];
  };

  const ev = (e: Expr): number => {
    switch (e.t) {
      case 'num': return m(e.v);
      case 'var': return read(e.name);
      case 'un': {
        const a = ev(e.a);
        return e.op === '!' ? (a ? 0 : 1) : e.op === '~' ? m(~a) : m(-a);
      }
      case 'bin': {
        const a = ev(e.a), b = ev(e.b);
        switch (e.op) {
          case '+': return m(a + b);
          case '-': return m(a - b);
          case '*': return m(Math.imul(a, b));
          case '/': return b ? m(Math.floor(a / b)) : 0;
          case '%': return b ? m(a % b) : 0;
          case '&': return m(a & b);
          case '|': return m(a | b);
          case '^': return m(a ^ b);
          case '<<': return m(a << (b & 31));
          case '>>': return m(a >>> (b & 31));
          case '==': return +(a === b);
          case '!=': return +(a !== b);
          case '<': return +(a < b);
          case '>': return +(a > b);
          case '<=': return +(a <= b);
          case '>=': return +(a >= b);
          case '&&': return +(!!a && !!b);
          case '||': return +(!!a || !!b);
        }
      }
    }
    return 0;
  };

  const exec = (s: Stmt) => {
    if (s.t === 'if') { if (ev(s.c)) exec(s.then); else if (s.else) exec(s.else); return; }
    const v = ev(s.e);
    if (s.name === 'OUT') out = v & pinMask;
    else if (s.name.startsWith('OUT')) {
      const bit = 1 << Number(s.name.slice(3));
      out = v ? out | bit : out & ~bit;
    } else r[Number(s.name.slice(1))] = v;
  };

  prog.stmts.forEach(exec);
  return { r, out: out & pinMask, tick: st.tick + 1 };
}
