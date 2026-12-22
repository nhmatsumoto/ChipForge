// Tiny square-wave chiptune blips via WebAudio.
let ctx: AudioContext | null = null;
let muted = false;
export const setMuted = (m: boolean) => { muted = m; };

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.06) {
  if (muted) return;
  ctx ??= new AudioContext();
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const seq = (notes: number[], step = 0.07, type?: OscillatorType) => notes.forEach((f, i) => tone(f, i * step, step * 1.4, type));

export const sfx = {
  place: () => seq([523, 784], 0.05),
  wire: () => seq([659, 988], 0.04),
  erase: () => seq([392, 196], 0.06, 'triangle'),
  toggle: () => tone(880, 0, 0.05),
  click: () => tone(1200, 0, 0.03, 'triangle', 0.04),
  error: () => seq([220, 185], 0.12, 'sawtooth'),
  win: () => seq([523, 659, 784, 1047, 784, 1047], 0.09),
  star: () => seq([1319, 1568], 0.06),
};
