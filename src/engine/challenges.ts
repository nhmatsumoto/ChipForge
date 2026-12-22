import type { Doc, Kind, Part } from './types';
import { run, key, Z, X, type Lvl } from './sim';

export interface Challenge {
  id: string;
  world: string;
  title: string;
  story: string;
  hint: string;
  inputs: string[];   // switch labels
  outputs: string[];  // led labels
  allowed: Kind[];
  par: number;        // extra parts for 3 stars
  test: { kind: 'truth'; fn: (i: boolean[]) => boolean[] } | { kind: 'blink'; min: number };
  extra?: Part[];
}

const LOGIC: Kind[] = ['and', 'or', 'xor', 'nand', 'nor', 'not'];

export const CHALLENGES: Challenge[] = [
  { id: '1-1', world: 'W1', title: 'Primeira Luz',
    story: 'Bem-vindo à oficina! Todo circuito começa com energia. Leve o ALTO da fonte até o LED.',
    hint: 'Coloque uma Fonte VCC e ligue o pino dela ao pino do LED Y com um fio.',
    inputs: [], outputs: ['Y'], allowed: ['vcc'], par: 1,
    test: { kind: 'truth', fn: () => [true] } },
  { id: '1-2', world: 'W1', title: 'Liga-Desliga',
    story: 'Um LED que fica sempre aceso gasta energia. Faça a chave A controlar o LED Y.',
    hint: 'Basta um fio da chave até o LED.',
    inputs: ['A'], outputs: ['Y'], allowed: [], par: 0,
    test: { kind: 'truth', fn: ([a]) => [a] } },
  { id: '1-3', world: 'W1', title: 'Do Contra',
    story: 'O LED Y deve acender quando A estiver DESLIGADA.',
    hint: 'Um inversor (NOT) troca 0 por 1.',
    inputs: ['A'], outputs: ['Y'], allowed: ['not'], par: 1,
    test: { kind: 'truth', fn: ([a]) => [!a] } },
  { id: '1-4', world: 'W1', title: 'Duas Chaves',
    story: 'O cofre só abre se A E B estiverem ligadas.',
    hint: 'Porta AND.',
    inputs: ['A', 'B'], outputs: ['Y'], allowed: ['and', 'or', 'not'], par: 1,
    test: { kind: 'truth', fn: ([a, b]) => [a && b] } },
  { id: '2-1', world: 'W2', title: 'XOR Artesanal',
    story: 'O estoque de XOR acabou! Monte um OU-exclusivo só com AND, OR e NOT.',
    hint: '(A e não B) ou (não A e B). Dá pra fazer com menos: (A ou B) e não (A e B).',
    inputs: ['A', 'B'], outputs: ['Y'], allowed: ['and', 'or', 'not'], par: 4,
    test: { kind: 'truth', fn: ([a, b]) => [a !== b] } },
  { id: '2-2', world: 'W2', title: 'Meio Somador',
    story: 'Some dois bits! S é a soma, C é o "vai-um".',
    hint: 'S = A XOR B, C = A AND B.',
    inputs: ['A', 'B'], outputs: ['S', 'C'], allowed: LOGIC, par: 2,
    test: { kind: 'truth', fn: ([a, b]) => [a !== b, a && b] } },
  { id: '2-3', world: 'W2', title: 'Só NAND',
    story: 'Engenheiros dizem que NAND faz tudo. Prove: monte um OR usando só NAND.',
    hint: 'A OU B = NAND(NAND(A,A), NAND(B,B)).',
    inputs: ['A', 'B'], outputs: ['Y'], allowed: ['nand'], par: 3,
    test: { kind: 'truth', fn: ([a, b]) => [a || b] } },
  { id: '2-4', world: 'W2', title: 'Pisca-Pisca',
    story: 'Faça o LED Y piscar sozinho, sem ninguém tocar em nada.',
    hint: 'Um Clock ligado no LED resolve.',
    inputs: [], outputs: ['Y'], allowed: ['clock', 'not', 'dff', 'vcc'], par: 1,
    test: { kind: 'blink', min: 4 } },
  { id: '3-1', world: 'W3', title: 'Maioria',
    story: 'Três jurados votam com as chaves A, B e C. Y acende se pelo menos dois votarem SIM. Programe o MCU!',
    hint: 'No MCU: OUT0 = (IN0 & IN1) | (IN0 & IN2) | (IN1 & IN2)',
    inputs: ['A', 'B', 'C'], outputs: ['Y'], allowed: ['mcu'], par: 1,
    test: { kind: 'truth', fn: ([a, b, c]) => [+a + +b + +c >= 2] } },
  { id: '3-2', world: 'W3', title: 'Decodificador',
    story: 'Converta o número binário (B A) em uma de quatro luzes: Y0..Y3. Só uma acende por vez.',
    hint: 'No MCU: OUT = 1 << IN  (lembre de ligar só IN0 e IN1)',
    inputs: ['A', 'B'], outputs: ['Y0', 'Y1', 'Y2', 'Y3'], allowed: ['mcu', ...LOGIC], par: 1,
    test: { kind: 'truth', fn: ([a, b]) => { const n = +a + 2 * +b; return [0, 1, 2, 3].map((i) => i === n); } } },
];

let uid = 0;
export const newId = (p = 'p') => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

export function challengeDoc(c: Challenge): Doc {
  const parts: Part[] = [];
  c.inputs.forEach((label, i) =>
    parts.push({ id: newId(), kind: 'switch', x: 5, y: 6 + i * 5, rot: 0, props: { label, on: false }, locked: true }));
  const ledColors = ['red', 'green', 'yellow', 'blue'];
  c.outputs.forEach((label, i) =>
    parts.push({ id: newId(), kind: 'led', x: 38, y: 6 + i * 5, rot: 0, props: { label, color: ledColors[i % 4] }, locked: true }));
  return { parts: [...parts, ...(c.extra ?? [])], wires: [] };
}

export interface TestRow { inputs: boolean[]; expected: boolean[]; got: Lvl[]; ok: boolean }
export interface TestResult { ok: boolean; rows: TestRow[]; stars: number; extraParts: number; note?: string; failedPins?: string[] }

export function runTest(c: Challenge, doc: Doc): TestResult {
  // only the mission's own locked parts count (a user LED labelled "Y" must not stand in)
  const find = (kind: Kind, label: string) => doc.parts.find((p) => p.locked && p.kind === kind && p.props.label === label);
  const SHORT = 'Curto-circuito: duas saídas estão brigando no mesmo fio (uma em 1, outra em 0).';
  const ins = c.inputs.map((l) => find('switch', l));
  const outs = c.outputs.map((l) => find('led', l));
  const extraParts = doc.parts.filter((p) => !p.locked).length;
  const stars = extraParts <= c.par ? 3 : extraParts <= c.par + 2 ? 2 : 1;
  const illegal = doc.parts.find((p) => !p.locked && !c.allowed.includes(p.kind));
  if (illegal) return { ok: false, rows: [], stars: 0, extraParts, note: `Peça proibida nesta fase: ${illegal.kind.toUpperCase()}` };
  if (ins.some((p) => !p) || outs.some((p) => !p)) return { ok: false, rows: [], stars: 0, extraParts, note: 'Peças da fase faltando.' };

  if (c.test.kind === 'blink') {
    let s = run(doc, 0);
    const output = key(outs[0]!.id, 'A');
    let flips = 0, last = s.lvl[output], short = s.conflict.some(Boolean);
    let invalid = last === Z || last === X ? last : undefined;
    for (let t = 0; t < 80; t++) {
      s = run(doc, 1, s);
      short ||= s.conflict.some(Boolean);
      const v = s.lvl[output];
      if (v === Z || v === X) invalid ??= v;
      if (last <= 1 && v <= 1 && v !== last) flips++;
      last = v;
    }
    const ok = flips >= c.test.min && !short && invalid === undefined;
    return { ok, rows: [], stars: ok ? stars : 0, extraParts, failedPins: invalid === undefined ? [] : [output], note: short ? SHORT : invalid === Z ? 'Y está sem sinal (Z).' : invalid === X ? 'Y tem valor indeterminado (X).' : `O LED trocou de estado ${flips}x em 80 ticks.` };
  }

  const rows: TestRow[] = [];
  const failedPins = new Set<string>();
  const n = c.inputs.length;
  let short = false;
  for (let m = 0; m < 1 << n; m++) {
    const inputs = c.inputs.map((_, i) => !!((m >> i) & 1));
    const d: Doc = { ...doc, parts: doc.parts.map((p) => {
      const i = ins.indexOf(p);
      return i >= 0 ? { ...p, props: { ...p.props, on: inputs[i] } } : p.kind === 'button' ? { ...p, props: { ...p.props, pressed: false } } : p;
    }) };
    const s = run(d, 6);
    const got = outs.map((o) => s.lvl[key(o!.id, 'A')]);
    const expected = c.test.fn(inputs);
    const rowShort = s.conflict.some(Boolean);
    short ||= rowShort;
    got.forEach((level, i) => {
      if (level !== Number(expected[i])) failedPins.add(key(outs[i]!.id, 'A'));
    });
    rows.push({ inputs, expected, got, ok: !rowShort && got.every((g, i) => g === Number(expected[i])) });
  }
  const ok = rows.every((r) => r.ok);
  return { ok, rows, failedPins: [...failedPins], stars: ok ? stars : 0, extraParts, note: short ? SHORT : undefined };
}

