/**
 * The band for the GOAL SONGS (audio/songScores.ts is the sheet music, audio/goalSongs.ts puts it on in a match).
 *
 * A song is played once, off to one side, into a buffer (OfflineAudioContext: the browser does it on its own audio
 * thread while the match loads), and a goal then only plays that buffer: one voice, whatever the arrangement. So it
 * can have a whole orchestra in it, with a room and a proper mix, and still cost a phone nothing in the middle of a
 * goal. No recordings: every instrument here is made of oscillators, plucked strings worked out by hand, and noise.
 *
 * Phones first. A phone's speaker has nothing under about 150 Hz, so every bass is played with the overtones the ear
 * hears it by (saturation, an octave on top), the kicks have a knock, and nothing is left shouting at 3 kHz.
 */
import type { GoalSongId } from './goalSongs';
import { scoreOf, STEPS_BAR, type Inst, type Note } from './songScores';

/** One song in one buffer, and where its parts are in it (seconds). */
export interface RenderedSong {
  id: GoalSongId;
  buffer: AudioBuffer;
  /** A beat, and a sixteenth. */
  beat: number;
  step: number;
  /** The pickup starts at `from`, the hook at `hook`; the tape turns back from `loopTo` to `loopFrom` (four bars). */
  from: number;
  hook: number;
  loopFrom: number;
  loopTo: number;
  /** The last word: where it is, and how long until it has rung out. */
  endFrom: number;
  endLen: number;
}

/** Silence at the front (s), a compressor's look ahead (s: the sound comes out this late), and how long the last chord may ring. */
const LEAD = 0.012;
const LOOK = 0.006;
const RING_S = 0.95;
/** Between the loop's end and the last word on the tape (s). */
const GAP_S = 0.9;

/** Made as loud as each other (tests and the measuring page hold these; -15 dBFS over the loop, peaks under -1.5). */
export const SONG_LEVEL: { readonly [k in GoalSongId]: number } = {
  songtrumpet: 0.555, songchip: 0.535, songsamba: 0.585, songrock: 0.465, songdisco: 0.545, songdrop: 0.58,
};

/** Each instrument in the mix: how loud at velocity 1, where it stands (-1..1), how much room is on it. */
interface Seat { level: number; pan?: number; wet?: number }
export const VOICE_LEVEL: { readonly [k in Inst]: Seat } = {
  trumpet: { level: 0.16, wet: 0.3 }, bone: { level: 0.19, pan: -0.25, wet: 0.2 }, tuba: { level: 0.27, pan: 0.1, wet: 0.05 }, horn: { level: 0.135, pan: 0.35, wet: 0.2 },
  pulse: { level: 0.34, wet: 0.12 }, pulse2: { level: 0.32, pan: 0.45, wet: 0.15 }, arp: { level: 0.35, pan: -0.45, wet: 0.1 }, tri: { level: 0.26 },
  cavaco: { level: 0.8, pan: -0.2, wet: 0.12 }, flute: { level: 0.34, pan: 0.15, wet: 0.3 }, sbass: { level: 0.15 },
  leadgtr: { level: 0.12, wet: 0.28 }, power: { level: 0.25, wet: 0.08 }, rbass: { level: 0.155 },
  strings: { level: 0.135, wet: 0.34 }, stab: { level: 0.13, pan: 0.25, wet: 0.25 }, clav: { level: 0.23, pan: -0.4, wet: 0.08 }, dbass: { level: 0.16 },
  super: { level: 0.155, wet: 0.24 }, pad: { level: 0.05, wet: 0.2 }, reese: { level: 0.15 },
  whistle: { level: 0.28, pan: 0.5, wet: 0.35 }, riser: { level: 0.2, wet: 0.3 }, pew: { level: 0.55, pan: 0.4, wet: 0.35 }, blip: { level: 0.5, pan: -0.3, wet: 0.25 },
  kick: { level: 0.75 }, bigkick: { level: 0.53 }, snare: { level: 0.3, wet: 0.2 }, march: { level: 0.65, pan: 0.15, wet: 0.15 }, bigsnare: { level: 0.36, wet: 0.3 },
  clap: { level: 0.6, wet: 0.22 }, hat: { level: 0.45, pan: 0.25 }, openhat: { level: 0.48, pan: 0.25 }, crash: { level: 0.19, wet: 0.2 },
  tom: { level: 0.42, wet: 0.2 }, timp: { level: 0.55, pan: -0.2, wet: 0.3 }, cymbal: { level: 0.5, pan: 0.3, wet: 0.2 },
  chipkick: { level: 0.31 }, chipsnare: { level: 0.31 }, chiphat: { level: 0.3, pan: 0.2 },
  surdo: { level: 0.5, pan: -0.15, wet: 0.15 }, surdolo: { level: 0.42, wet: 0.15 }, tamborim: { level: 0.6, pan: 0.45, wet: 0.12 }, agogo: { level: 0.45, pan: -0.5, wet: 0.2 },
  shaker: { level: 0.32, pan: 0.3 }, caixa: { level: 0.6, pan: 0.2, wet: 0.12 }, boom: { level: 0.4, wet: 0.3 },
};

const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Noise that is the same every time (so a loop's seam meets itself). */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

// ------------------------------------------------------------------ drums and strings, worked out sample by sample

type Fill = (d: Float32Array, sr: number) => void;

/** A drum skin: a tone falling from f0 to f1, its knock an octave and a bit above, a click of the stick, all pushed a little. */
const skin = (f0: number, f1: number, fall: number, ring: number, knock: number, click: number, push: number): Fill => (d, sr) => {
  const r = dice(7);
  let p = 0, q = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / fall);
    p += f / sr;
    q += (f * 2.4) / sr;
    const a = Math.min(1, t / 0.0015) * Math.exp(-t / ring);
    const s = Math.sin(p * 2 * Math.PI) * a + Math.sin(q * 2 * Math.PI) * knock * Math.exp(-t / (ring * 0.28)) + r() * click * Math.exp(-t / 0.004);
    d[i] = Math.tanh(s * push) / Math.tanh(push);
  }
};

/** Noise through a simple band: `lo` and `hi` are one pole filters (Hz). */
function band(sr: number, lo: number, hi: number): (x: number) => number {
  const kl = 1 - Math.exp((-2 * Math.PI * hi) / sr);
  const kh = 1 - Math.exp((-2 * Math.PI * lo) / sr);
  let a = 0, a2 = 0, b = 0;
  return (x) => {
    a += kl * (x - a);
    a2 += kl * (a - a2);
    b += kh * (a2 - b);
    return a2 - b;
  };
}

/** A snare: two notes of the drum, the wires, and (`room`) the hall shut off behind it. */
const snareDrum = (tone: number, wires: number, ring: number, lo: number, hi: number, room = 0): Fill => (d, sr) => {
  const r = dice(21);
  const f = band(sr, lo, hi);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = f(r());
    const body = Math.sin(2 * Math.PI * (190 * t + 5 * (1 - Math.exp(-t / 0.02)))) + 0.6 * Math.sin(2 * Math.PI * 331 * t);
    const gate = room && t < 0.2 ? room * (1 - t / 0.2) ** 0.4 : 0;
    d[i] = Math.tanh(1.6 * (body * tone * Math.exp(-t / 0.055) + n * (wires * Math.exp(-t / ring) + gate) * 2.2)) * 0.85;
  }
};

/** Hands: three or four of them not quite together, then the room. */
const hands: Fill = (d, sr) => {
  const r = dice(33);
  const f = band(sr, 750, 3400);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let e = 0;
    for (const at of [0, 0.011, 0.021]) if (t >= at) e = Math.max(e, Math.exp(-(t - at) / 0.0045));
    if (t >= 0.03) e = Math.max(e, 0.85 * Math.exp(-(t - 0.03) / 0.075));
    d[i] = Math.tanh(f(r()) * e * 4.2) * 0.8;
  }
};

/** Something metal, hissing: a hat, a cymbal, a shaker. `rise` a soft start (a shaker swings). */
const hiss = (lo: number, hi: number, ring: number, rise = 0.0006, body = 0): Fill => (d, sr) => {
  const r = dice(45);
  const f = band(sr, lo, hi);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const e = t < rise ? t / rise : Math.exp(-(t - rise) / ring);
    let m = 0;
    if (body) for (const [k, q] of [1, 1.483, 1.932, 2.546].entries()) m += Math.sin(2 * Math.PI * 3170 * q * t + k) * 0.25;
    d[i] = (f(r()) * 2 + m * body * Math.exp(-t / (ring * 0.6))) * e;
  }
};

/** Struck metal or wood with a note: its overtones, each ringing for its own time. */
const struck = (parts: readonly (readonly [number, number, number])[], click: number): Fill => (d, sr) => {
  const r = dice(57);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let s = r() * click * Math.exp(-t / 0.003);
    for (const [f, a, ring] of parts) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t / ring);
    d[i] = s * Math.min(1, t / 0.0007);
  }
};

/** The cartridge's noise channel: a value held for a few samples, stepped down in volume. */
const crunch = (hold0: number, hold1: number, ring: number, tone = 0): Fill => (d, sr) => {
  const r = dice(69);
  let v = 0, left = 0, p = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    if (left-- <= 0) {
      v = r() > 0 ? 1 : -1;
      left = Math.round((hold0 + (hold1 - hold0) * Math.min(1, t / 0.12)) * (sr / 48000));
    }
    p += (tone * Math.exp(-t / 0.03) + 60) / sr;
    const sq = tone ? (p % 1 < 0.5 ? 1 : -1) * Math.exp(-t / 0.05) : 0;
    d[i] = (tone ? sq * 0.9 + v * 0.25 * Math.exp(-t / 0.012) : v) * Math.round(15 * Math.exp(-t / ring)) / 15 * 0.8;
  }
};

/** Each drum: how long it is (s), how to make it, and the MIDI note it is made at (null: it has no pitch). */
const DRUMS: { readonly [k in Inst]?: readonly [number, Fill, number | null] } = {
  kick: [0.3, skin(210, 58, 0.03, 0.12, 0.35, 0.3, 1.7), null],
  bigkick: [0.36, skin(330, 54, 0.036, 0.14, 0.4, 0.35, 2.4), null],
  snare: [0.2, snareDrum(0.5, 0.9, 0.07, 1100, 7500), null],
  march: [0.16, snareDrum(0.35, 1, 0.045, 1500, 8000), null],
  bigsnare: [0.4, snareDrum(1, 0.9, 0.09, 700, 6500, 0.5), null],
  caixa: [0.12, snareDrum(0.25, 1, 0.032, 1700, 8000), null],
  clap: [0.32, hands, null],
  hat: [0.07, hiss(6500, 12000, 0.018, 0.0006, 0.3), null],
  openhat: [0.26, hiss(5800, 12000, 0.075, 0.001, 0.35), null],
  shaker: [0.1, hiss(4800, 10000, 0.022, 0.014), null],
  crash: [1.5, hiss(2600, 11000, 0.38, 0.001, 0.25), null],
  cymbal: [0.5, hiss(3000, 11000, 0.1, 0.001, 0.4), null],
  tom: [0.45, skin(300, 131, 0.04, 0.15, 0.4, 0.25, 1.6), 48],
  timp: [0.8, struck([[98, 1, 0.3], [147, 0.7, 0.24], [196, 0.5, 0.2], [294, 0.32, 0.12], [392, 0.2, 0.08]], 0.3), 43],
  chipkick: [0.16, crunch(6, 20, 0.05, 520), null],
  chipsnare: [0.17, crunch(5, 9, 0.055), null],
  chiphat: [0.05, crunch(1, 1, 0.014), null],
  surdo: [0.4, skin(170, 98, 0.03, 0.13, 0.55, 0.2, 1.6), null],
  surdolo: [0.6, skin(150, 74, 0.04, 0.2, 0.6, 0.25, 2), null],
  tamborim: [0.09, struck([[1180, 0.8, 0.018], [1890, 0.6, 0.013], [2760, 0.35, 0.008]], 0.6), null],
  agogo: [0.35, struck([[1047, 0.8, 0.09], [2470, 0.5, 0.06], [3960, 0.22, 0.03]], 0.15), 84],
  boom: [1.2, skin(190, 44, 0.09, 0.42, 0.25, 0.1, 2.6), null],
};

/**
 * A plucked string (Karplus and Strong's): a burst of noise going round a loop as long as the note, getting duller as
 * it goes. `bright` 0..1 the pick, `keep` how long it rings.
 */
function pluck(d: Float32Array, sr: number, f: number, bright: number, keep: number, seed: number, gain: number): void {
  const n = sr / f - 0.5;
  const size = Math.floor(n);
  const frac = n - size;
  const loop = new Float32Array(size + 1);
  const r = dice(seed);
  let lp = 0;
  for (let i = 0; i <= size; i++) loop[i] = lp += (bright * 0.85 + 0.15) * (r() - lp);
  let i0 = 0, last = 0;
  for (let i = 0; i < d.length; i++) {
    const i1 = i0 + 1 > size ? 0 : i0 + 1;
    const x = loop[i0] * (1 - frac) + loop[i1] * frac;
    d[i] += x * gain;
    loop[i0] = (x * 0.5 + last * 0.5) * keep;
    last = x;
    i0 = i1;
  }
}

/** The room: a bright little hall, its tail gone in `s` seconds. */
function room(c: BaseAudioContext, s: number): AudioBuffer {
  const len = Math.round(c.sampleRate * s);
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    const r = dice(101 + ch);
    const f = band(c.sampleRate, 350, 5200);
    const pre = Math.round(c.sampleRate * 0.014);
    for (let i = pre; i < len; i++) d[i] = f(r()) * Math.exp((-5 * (i - pre)) / len);
  }
  return b;
}

function curve(push: number): Float32Array<ArrayBuffer> {
  const n = 1025;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * push) / Math.tanh(push);
  }
  return c;
}

// ------------------------------------------------------------------ the band

/** Plays notes on `c` into `out`, each at its own time. */
class Band {
  private readonly seats = new Map<Inst, AudioNode>();
  private readonly drums = new Map<Inst, AudioBuffer>();
  private readonly strung = new Map<string, AudioBuffer>();
  private readonly pulses = new Map<number, PeriodicWave>();
  private readonly hall: AudioNode;
  /** The Drop's pump: everything but the drums dips on each beat. */
  private readonly pumped: GainNode;
  private readonly hot = curve(9);

  constructor(private readonly c: BaseAudioContext, private readonly out: AudioNode, private readonly pump: boolean) {
    const conv = c.createConvolver();
    conv.buffer = room(c, 0.85);
    const g = c.createGain();
    g.gain.value = 0.85;
    conv.connect(g).connect(out);
    this.hall = conv;
    this.pumped = c.createGain();
    this.pumped.connect(out);
  }

  /** The kick at `t`: the pumped seats duck out of its way and breathe back in by the next beat. */
  duck(t: number, beat: number): void {
    const p = this.pumped.gain;
    p.setValueAtTime(0.22, t);
    p.setTargetAtTime(1, t + 0.03, beat * 0.19);
  }

  private seat(inst: Inst): AudioNode {
    const had = this.seats.get(inst);
    if (had) return had;
    const c = this.c;
    const s = VOICE_LEVEL[inst];
    const g = c.createGain();
    g.gain.value = s.level;
    let head: AudioNode = g;
    const eq = (type: BiquadFilterType, f: number, q: number, gain = 0): void => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      b.connect(head);
      head = b;
    };
    const shape = (push: number): void => {
      const w = c.createWaveShaper();
      w.curve = curve(push);
      w.connect(head);
      head = w;
    };
    // (Read from the bottom up: each one is put in front of the one before.)
    switch (inst) {
      case 'trumpet': eq('peaking', 1250, 0.9, 4); eq('peaking', 2700, 1.2, 2); eq('highpass', 220, 0.7); break;
      case 'bone': eq('peaking', 600, 0.9, 3); eq('highpass', 130, 0.7); break;
      case 'horn': eq('highpass', 260, 0.7); break;
      case 'strings': eq('peaking', 1800, 0.8, 2); eq('lowpass', 5600, 0.6); eq('highpass', 260, 0.7); break;
      case 'super': eq('lowpass', 8500, 0.6); eq('highpass', 240, 0.7); break;
      case 'pad': eq('highpass', 250, 0.7); break;
      case 'clav': eq('peaking', 1500, 1.4, 6); eq('highpass', 500, 0.8); break;
      case 'leadgtr': eq('lowpass', 4600, 0.8); eq('peaking', 1700, 1, 5); eq('highpass', 260, 0.7); break;
      case 'power': eq('lowpass', 4300, 0.8); eq('peaking', 2200, 1, 4); eq('peaking', 420, 1, -3); eq('highpass', 110, 0.8); break;
      case 'tuba': case 'sbass': case 'dbass': case 'rbass': case 'reese':
        eq('peaking', 700, 0.8, 4); eq('highpass', 85, 0.7); shape(inst === 'reese' ? 3.2 : 2.2); break;
      default: break;
    }
    let tail: AudioNode = g;
    if (s.pan) {
      const p = c.createStereoPanner();
      p.pan.value = s.pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(this.pump && (inst === 'super' || inst === 'pad' || inst === 'reese') ? this.pumped : this.out);
    if (s.wet) {
      const w = c.createGain();
      w.gain.value = s.wet;
      tail.connect(w).connect(this.hall);
    }
    this.seats.set(inst, head);
    return head;
  }

  /** Attack, a little decay to `hold`, and off at the end of the note. */
  private env(t: number, dur: number, v: number, a: number, hold = 0.85, r = 0.05): GainNode {
    const g = this.c.createGain();
    const p = g.gain;
    p.value = 0;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(v, t + a);
    const off = Math.max(t + a + 0.01, t + dur);
    p.linearRampToValueAtTime(v * hold, Math.min(off, t + a + 0.12));
    p.setValueAtTime(v * hold, off);
    p.linearRampToValueAtTime(0, off + r);
    return g;
  }

  /**
   * An oscillator from `t`: `cents` out of tune, started `early` before it is let through (so a stack of them is
   * already out of step), an octave or two up by `k`.
   */
  private osc(type: OscillatorType | PeriodicWave, t: number, stop: number, f: number, cents: number, to: AudioNode, early = 0): OscillatorNode {
    const o = this.c.createOscillator();
    if (type instanceof PeriodicWave) o.setPeriodicWave(type);
    else o.type = type;
    o.frequency.value = f;
    o.detune.value = cents;
    o.connect(to);
    o.start(Math.max(0, t - early));
    o.stop(stop);
    return o;
  }

  private low(type: BiquadFilterType, f: number, q: number): BiquadFilterNode {
    const b = this.c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  /** A pulse wave of a duty cycle (the arcade's voices). */
  private pulseWave(duty: number): PeriodicWave {
    let w = this.pulses.get(duty);
    if (!w) {
      const n = 40;
      const re = new Float32Array(n);
      const im = new Float32Array(n);
      for (let i = 1; i < n; i++) re[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
      this.pulses.set(duty, (w = this.c.createPeriodicWave(re, im, { disableNormalization: true })));
    }
    return w;
  }

  /** A wobble on some oscillators' pitch, coming in once the note has been held a moment. */
  private vibrato(t: number, stop: number, rate: number, cents: number, wait: number, to: readonly OscillatorNode[]): void {
    const g = this.c.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t + wait);
    g.gain.linearRampToValueAtTime(cents, t + wait + 0.12);
    const o = this.osc('sine', t, stop, rate, 0, g);
    void o;
    for (const x of to) g.connect(x.detune);
  }

  private play(b: AudioBuffer, t: number, v: number, rate: number, to: AudioNode, stop = 0): GainNode {
    const s = this.c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.c.createGain();
    g.gain.value = v;
    s.connect(g).connect(to);
    s.start(t);
    if (stop) {
      g.gain.setValueAtTime(v, stop);
      g.gain.linearRampToValueAtTime(0, stop + 0.035);
      s.stop(stop + 0.04);
    }
    return g;
  }

  private tape(secs: number, ch: number, fill: (d: Float32Array, ch: number) => void): AudioBuffer {
    const b = this.c.createBuffer(ch, Math.max(1, Math.round(secs * this.c.sampleRate)), this.c.sampleRate);
    for (let i = 0; i < ch; i++) fill(b.getChannelData(i), i);
    return b;
  }

  /** One note at `t` for `dur` seconds. */
  note(n: Note, t: number, dur: number): void {
    const { inst, v } = n;
    const c = this.c;
    const to = this.seat(inst);
    const f = hz(n.midi);
    const kit = DRUMS[inst];
    if (kit) {
      let b = this.drums.get(inst);
      if (!b) this.drums.set(inst, (b = this.tape(kit[0], 1, (d) => kit[1](d, c.sampleRate))));
      this.play(b, t, v, kit[2] === null ? 1 : hz(n.midi) / hz(kit[2]), to);
      return;
    }
    const end = t + dur;
    switch (inst) {
      case 'trumpet':
      case 'bone':
      case 'horn': {
        const a = inst === 'horn' ? 0.012 : 0.02;
        const g = this.env(t, dur, v, a, 0.78, 0.055);
        const lp = this.low('lowpass', 600, 1.1);
        const top = Math.min(9000, f * (inst === 'trumpet' ? 9 : 7) * (0.6 + 0.4 * v) + 900);
        lp.frequency.setValueAtTime(f * 1.6, t);
        lp.frequency.exponentialRampToValueAtTime(top, t + 0.05);
        lp.frequency.exponentialRampToValueAtTime(top * 0.62, t + 0.05 + Math.max(0.05, Math.min(0.3, dur * 0.7)));
        lp.connect(g).connect(to);
        const os = [-8, 7, 1].slice(0, inst === 'horn' ? 2 : 3).map((k, i) => this.osc('sawtooth', t, end + 0.08, f, k, lp, i * 0.0013));
        for (const o of os) {
          // (The lip finds the note.)
          o.frequency.setValueAtTime(f * 0.965, t);
          o.frequency.exponentialRampToValueAtTime(f, t + 0.045);
        }
        if (dur > 0.4) this.vibrato(t, end + 0.08, 5.6, 14, 0.18, os);
        break;
      }
      case 'stab': {
        const g = this.env(t, dur, v, 0.01, 0.7, 0.06);
        const lp = this.low('lowpass', 900, 1.2);
        lp.frequency.setValueAtTime(900, t);
        lp.frequency.exponentialRampToValueAtTime(5200, t + 0.035);
        lp.frequency.exponentialRampToValueAtTime(2000, t + 0.05 + Math.min(0.25, dur));
        lp.connect(g).connect(to);
        this.osc('sawtooth', t, end + 0.08, f, -7, lp);
        this.osc('sawtooth', t, end + 0.08, f, 7, lp, 0.0011);
        break;
      }
      case 'tuba':
      case 'sbass':
      case 'dbass':
      case 'rbass': {
        const soft = inst === 'tuba';
        const g = this.env(t, dur, v, soft ? 0.018 : 0.006, inst === 'dbass' ? 0.6 : 0.8, 0.04);
        const lp = this.low('lowpass', 900, inst === 'dbass' ? 3 : 1);
        const open = inst === 'dbass' ? 2400 : soft ? 1000 : 1700;
        lp.frequency.setValueAtTime(open, t);
        lp.frequency.exponentialRampToValueAtTime(open * 0.45, t + Math.min(0.22, dur + 0.02));
        lp.connect(g).connect(to);
        this.osc('sawtooth', t, end + 0.06, f, 0, lp);
        const up = c.createGain();
        up.gain.value = 0.5;
        up.connect(lp);
        this.osc('square', t, end + 0.06, f * 2, 3, up);
        const sub = c.createGain();
        sub.gain.value = 0.25;
        sub.connect(g);
        this.osc('sine', t, end + 0.06, f, 0, sub);
        break;
      }
      case 'reese': {
        const g = this.env(t, dur, v, 0.006, 0.9, 0.03);
        const lp = this.low('lowpass', 1500, 2);
        lp.frequency.setValueAtTime(2600, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + Math.max(0.06, dur));
        lp.connect(g).connect(to);
        for (const [k, cents] of [[1, -16], [1, 15], [2, -7]] as const) this.osc('sawtooth', t, end + 0.05, f * k, cents, lp, k * 0.0017 + (cents > 0 ? 0.0009 : 0));
        break;
      }
      case 'tri': {
        const g = this.env(t, dur, v, 0.003, 1, 0.012);
        g.connect(to);
        this.osc('triangle', t, end + 0.03, f, 0, g);
        const buzz = c.createGain();
        buzz.gain.value = 0.7;
        buzz.connect(g);
        this.osc(this.pulseWave(0.25), t, end + 0.03, f, 0, buzz);
        break;
      }
      case 'pulse':
      case 'pulse2':
      case 'arp': {
        const g = this.env(t, dur, v, 0.003, inst === 'arp' ? 0.35 : 0.72, 0.015);
        g.connect(to);
        const o = this.osc(this.pulseWave(inst === 'pulse' ? 0.25 : inst === 'arp' ? 0.125 : 0.5), t, end + 0.03, f, 0, g);
        if (inst === 'pulse') {
          // (Two of them a hair apart: one machine never sounded this big.)
          const twin = this.osc(this.pulseWave(0.5), t, end + 0.03, f, 9, g, 0.0008);
          if (dur > 0.3) this.vibrato(t, end + 0.03, 6.5, 22, 0.14, [o, twin]);
        }
        break;
      }
      case 'blip': {
        const g = this.env(t, dur, v, 0.002, 0.4, 0.05);
        g.connect(to);
        this.osc(this.pulseWave(0.5), t, end + 0.06, f, 0, g);
        break;
      }
      case 'cavaco': {
        const key = `c${n.midi}`;
        let b = this.strung.get(key);
        if (!b) this.strung.set(key, (b = this.tape(0.7, 1, (d) => { pluck(d, c.sampleRate, f, 0.95, 0.9955, n.midi, 0.9); pluck(d, c.sampleRate, f * 1.004, 0.85, 0.995, n.midi + 200, 0.6); })));
        this.play(b, t, v, 1, to, end + 0.09);
        break;
      }
      case 'flute': {
        const g = this.env(t, dur, v, 0.018, 0.85, 0.05);
        g.connect(to);
        const a = this.osc('triangle', t, end + 0.07, f, 0, g);
        const half = c.createGain();
        half.gain.value = 0.32;
        half.connect(g);
        const b = this.osc(this.pulseWave(0.25), t, end + 0.07, f, 5, half);
        if (dur > 0.28) this.vibrato(t, end + 0.07, 5.8, 16, 0.12, [a, b]);
        break;
      }
      case 'strings': {
        const quick = dur < 0.18;
        const g = this.env(t, dur, v, quick ? 0.012 : 0.03, 0.92, quick ? 0.05 : 0.08);
        g.connect(to);
        const os = [-11, -4, 4, 12].map((k, i) => this.osc('sawtooth', t, end + 0.1, f, k, g, i * 0.0019));
        if (dur > 0.3) this.vibrato(t, end + 0.1, 5.9, 12, 0.1, os);
        break;
      }
      case 'clav': {
        const g = this.env(t, dur, v, 0.002, 0.3, 0.02);
        const lp = this.low('lowpass', 3500, 4);
        lp.frequency.setValueAtTime(4200, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + 0.09);
        lp.connect(g).connect(to);
        this.osc(this.pulseWave(0.25), t, end + 0.03, f, 0, lp);
        break;
      }
      case 'super': {
        const g = this.env(t, dur, v, 0.007, 0.8, 0.045);
        const lp = this.low('lowpass', 9000, 0.8);
        lp.frequency.setValueAtTime(10500, t);
        lp.frequency.exponentialRampToValueAtTime(3600, t + Math.max(0.08, Math.min(0.24, dur)));
        lp.connect(g).connect(to);
        [-17, -8, 0, 9, 18].forEach((k, i) => this.osc('sawtooth', t, end + 0.06, f, k, lp, 0.0007 + i * 0.0031));
        break;
      }
      case 'pad': {
        const g = this.env(t, dur, v, 0.03, 1, 0.12);
        const lp = this.low('lowpass', 2400, 0.7);
        lp.connect(g).connect(to);
        this.osc('sawtooth', t, end + 0.14, f, -9, lp, 0.001);
        this.osc('sawtooth', t, end + 0.14, f, 9, lp, 0.0033);
        break;
      }
      case 'leadgtr': {
        // (The string into the amp, flat out; how hard it was struck is set after it.)
        const pre = this.env(t, dur, 1, 0.004, 0.75, 0.04);
        const lp = this.low('lowpass', 2300, 0.9);
        const amp = c.createWaveShaper();
        amp.curve = this.hot;
        const g = c.createGain();
        g.gain.value = v;
        lp.connect(pre).connect(amp).connect(g).connect(to);
        const os = [this.osc('sawtooth', t, end + 0.06, f, -4, lp), this.osc('sawtooth', t, end + 0.06, f, 5, lp, 0.0011)];
        for (const o of os) {
          o.frequency.setValueAtTime(f * (dur > 0.5 ? 0.943 : 0.985), t);
          o.frequency.exponentialRampToValueAtTime(f, t + (dur > 0.5 ? 0.075 : 0.03));
        }
        if (dur > 0.4) this.vibrato(t, end + 0.06, 5.9, 26, 0.2, os);
        break;
      }
      case 'power': {
        // (Two guitars, one in each ear, a root, a fifth and an octave through the same amp.)
        const key = `p${n.midi}`;
        let b = this.strung.get(key);
        if (!b) {
          this.strung.set(key, (b = this.tape(1.6, 2, (d, ch) => {
            for (const [i, k] of [0, 7, 12].entries()) pluck(d, c.sampleRate, hz(n.midi + k) * (ch ? 1.0025 : 0.9985), 0.7, 0.9985, n.midi * 10 + i + ch * 50, 0.5);
            const w = 11;
            for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * w) * 0.8;
          })));
        }
        this.play(b, t, v, 1, to, end);
        break;
      }
      case 'whistle': {
        const g = this.env(t, dur, v, 0.008, 0.9, 0.02);
        g.connect(to);
        const o = this.osc('triangle', t, end + 0.04, f * 2, 0, g);
        const two = this.osc('sine', t, end + 0.04, f * 2.98, 0, g);
        this.vibrato(t, end + 0.04, 31, 55, 0, [o, two]);
        break;
      }
      case 'pew': {
        const g = this.env(t, dur, v, 0.002, 0.25, 0.08);
        g.connect(to);
        const o = this.osc('triangle', t, end + 0.1, f, 0, g);
        o.frequency.setValueAtTime(f * 4, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.5, end + 0.08);
        break;
      }
      case 'riser': {
        const g = c.createGain();
        g.gain.value = 0;
        g.gain.setValueAtTime(0.02 * v, t);
        g.gain.exponentialRampToValueAtTime(v, end);
        g.gain.linearRampToValueAtTime(0, end + 0.02);
        g.connect(to);
        const s = c.createBufferSource();
        s.buffer = this.tape(1, 1, (d) => { const r = dice(5); for (let i = 0; i < d.length; i++) d[i] = r() * 0.5; });
        s.loop = true;
        const bp = this.low('bandpass', 400, 1.4);
        bp.frequency.setValueAtTime(400, t);
        bp.frequency.exponentialRampToValueAtTime(6200, end);
        s.connect(bp).connect(g);
        s.start(t);
        s.stop(end + 0.03);
        break;
      }
      default: break;
    }
  }
}

// ------------------------------------------------------------------ the recording

/** Can this browser make a goal song at all? (A very old one plays the ordinary goal music.) */
export const canRender = (): boolean => typeof OfflineAudioContext !== 'undefined';

/**
 * Record song `id` at `sampleRate`, `beat` seconds to the beat (its own tempo if not given: a celebration with a beat
 * of its own has the song play along to it). `test`: only some of the notes, or without the mixing desk
 * (how one instrument sits against the rest is measured with these).
 */
export async function renderSong(id: GoalSongId, sampleRate: number, beat?: number, test: { only?: (n: Note) => boolean; dry?: boolean } = {}): Promise<RenderedSong> {
  const score = scoreOf(id);
  // (A sixteenth is a whole number of samples, so the loop's seam falls on one.)
  const step = Math.round(((beat ?? 60 / score.bpm) / 4) * sampleRate) / sampleRate;
  const at = (part: number, s: number): number => part + s * step;
  const hook = at(LEAD, score.pickup.steps);
  const loopS = score.loop.steps * step;
  // (The tape turns back a beat into the second time round: what is still ringing there is what was ringing before.)
  const past = STEPS_BAR / 4;
  const endAt = Math.ceil((hook + loopS + past * step + GAP_S) * sampleRate) / sampleRate;
  const total = Math.ceil((endAt + score.end.steps * step + RING_S) * sampleRate);
  const c = new OfflineAudioContext(2, total, sampleRate);

  const mix = c.createGain();
  mix.gain.value = 0.5;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 58;
  hp.Q.value = 0.7;
  // (Less of what a phone can't play: it would only push the rest down.)
  const shelf = c.createBiquadFilter();
  shelf.type = 'lowshelf';
  shelf.frequency.value = 140;
  shelf.gain.value = -5;
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -15;
  glue.knee.value = 10;
  glue.ratio.value = 2.2;
  glue.attack.value = 0.008;
  glue.release.value = 0.14;
  const soft = c.createWaveShaper();
  soft.curve = curve(1.5);
  const out = c.createGain();
  out.gain.value = SONG_LEVEL[id];
  if (test.dry) mix.connect(hp).connect(c.destination);
  else mix.connect(hp).connect(shelf).connect(glue).connect(soft).connect(out).connect(c.destination);

  const pump = id === 'songdrop';
  const band = new Band(c, mix, pump);
  const put = (notes: readonly Note[], from: number, upTo = Infinity): void => {
    for (const n of notes) {
      if (n.at >= upTo || (test.only && !test.only(n))) continue;
      const t = at(from, n.at);
      // (The second time round is only there for the turn: nothing of it may still be sounding in the last word.)
      band.note(n, t, Math.min(n.len, upTo + 1 - n.at) * step);
      if (pump && n.inst === 'bigkick') band.duck(t, step * 4);
    }
  };
  put(score.pickup.notes, LEAD);
  put(score.loop.notes, hook);
  // (...and a sixteenth more, so what follows the turn is on the tape on both sides of it.)
  put(score.loop.notes, hook + loopS, past + 1);
  put(score.end.notes, endAt);
  const buffer = await c.startRendering();
  const d = [buffer.getChannelData(0), buffer.getChannelData(1)];
  // The last chord is let ring: held for a moment, then away to nothing, like a band taking its hands off.
  const chord = Math.round((endAt + score.shout.at * step + 0.3) * sampleRate);
  for (const x of d) for (let i = chord; i < total; i++) { const k = 1 - (i - chord) / (total - chord); x[i] *= k * k * (0.35 + 0.65 * k); }
  const from = Math.round((hook + past * step + LOOK) * sampleRate);
  const to = from + Math.round(loopS * sampleRate);
  // (The last moment before the turn becomes the moment before the place it turns back to: no click, whatever rings.)
  const blend = Math.round(0.03 * sampleRate);
  for (const x of d) for (let i = 1; i <= blend; i++) x[to - i] += (x[from - i] - x[to - i]) * (1 - i / (blend + 1));
  const loopFrom = from / sampleRate;
  return {
    id, buffer, beat: step * 4, step,
    from: LEAD + LOOK, hook: hook + LOOK, loopFrom, loopTo: to / sampleRate,
    endFrom: endAt + LOOK, endLen: score.end.steps * step + RING_S - LOOK,
  };
}
