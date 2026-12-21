/**
 * What a WORLD of the shop's sounds like under the crowd (render/worlds.ts), made from nothing: one short loop each, in
 * stereo, that nobody would call music. The sea breathing and bubbles going up; a base humming, a radio beep; a music
 * box somewhere; insects and a far bird; wind on flags; a city that never stops.
 *
 * The loops are made at half the usual rate (nothing in them is higher than a cricket) and join end to start exactly:
 * every tone in them fits a whole number of times, and everything short wraps round.
 */
export const BED_RATE = 22050;
export const BED_S = 9;
/** How loud every one of them is made (root mean square), and the most any sample of one may be. */
export const BED_RMS = 0.055;
export const BED_PEAK = 0.55;

/** Something of a world going by, or one of its locals having a moment (render/worldLawn.ts, render/worldPets.ts). */
export type WorldVoice =
  | 'whale' | 'manta' | 'ship' | 'radio' | 'cloud' | 'wings' | 'longneck' | 'dragonpass' | 'hawk' | 'car'
  | 'crab' | 'dino' | 'rover' | 'drone' | 'bear' | 'squire';

const TAU = Math.PI * 2;

/** The same numbers every time: a loop is worth listening to twice before it ships. */
function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

class Loop {
  readonly n = BED_RATE * BED_S;
  readonly ch: [Float32Array, Float32Array] = [new Float32Array(this.n), new Float32Array(this.n)];
  constructor(readonly rnd: () => number) {}

  /** Filtered noise that swells and falls `waves` times round the loop: a one pole low pass at `f`, less one at `f0`. */
  noise(level: number, f: number, f0: number, waves: number, deep: number): void {
    const a = 1 - Math.exp((-TAU * f) / BED_RATE), b = 1 - Math.exp((-TAU * f0) / BED_RATE);
    for (let c = 0; c < 2; c++) {
      const d = this.ch[c];
      const w = new Float32Array(this.n);
      for (let i = 0; i < this.n; i++) w[i] = this.rnd() * 2 - 1;
      let lo = 0, hi = 0;
      // (Twice round: the filters are then where they will be at the seam.)
      for (let k = 0; k < 2; k++) for (let i = 0; i < this.n; i++) {
        lo += a * (w[i] - lo);
        hi += b * (lo - hi);
        if (k) d[i] += (lo - hi) * level * (1 - deep * (0.5 + 0.5 * Math.sin((i / this.n) * TAU * waves + c * 1.1)));
      }
    }
  }

  /** A steady tone, as near `f` as fits the loop, its level beating `beats` times round. */
  hum(level: number, f: number, beats: number, deep = 0.4): void {
    const k = Math.round(f * BED_S);
    for (let c = 0; c < 2; c++) for (let i = 0; i < this.n; i++) this.ch[c][i] += Math.sin((i / this.n) * TAU * k + c * 0.5) * level * (1 - deep * (0.5 + 0.5 * Math.sin((i / this.n) * TAU * beats + c * 2)));
  }

  /** Something short at `t` s: `f` its waveform at u (0..1 through it) and s (seconds), `pan` -1..1. */
  at(t: number, dur: number, level: number, pan: number, f: (u: number, s: number) => number): void {
    const i0 = Math.floor(t * BED_RATE), m = Math.floor(dur * BED_RATE);
    const l = level * Math.sqrt(0.5 - pan * 0.45), r = level * Math.sqrt(0.5 + pan * 0.45);
    for (let i = 0; i < m; i++) {
      const v = f(i / m, i / BED_RATE);
      const j = (i0 + i) % this.n;
      this.ch[0][j] += v * l;
      this.ch[1][j] += v * r;
    }
  }

  /** A tone sliding from `f0` to `f1`, struck and dying away. */
  pluck(t: number, dur: number, level: number, pan: number, f0: number, f1 = f0, bell = 0): void {
    this.at(t, dur, level, pan, (u, s) => {
      const ph = TAU * (f0 * s + ((f1 - f0) * s * u) / 2);
      return Math.min(1, u * 30) * (1 - u) ** 2 * (Math.sin(ph) + bell * Math.sin(ph * 2.76) * (1 - u) ** 3);
    });
  }
}

const BEDS: { readonly [world: string]: (L: Loop) => void } = {
  worldreef(L) {
    L.noise(1.5, 420, 60, 2, 0.75);
    L.hum(0.045, 48, 3);
    // Bubbles, in strings: each a quick chirp up.
    for (let k = 0; k < 7; k++) {
      const t0 = (k + L.rnd() * 0.7) * (BED_S / 7), pan = L.rnd() * 1.6 - 0.8, n = 3 + Math.floor(L.rnd() * 5);
      for (let i = 0; i < n; i++) { const f = 380 + L.rnd() * 520 + i * 40; L.pluck(t0 + i * (0.07 + L.rnd() * 0.05), 0.07, 0.17, pan, f, f * 1.9); }
    }
    // Far off, somebody singing.
    L.at(5.4, 2.1, 0.06, 0.5, (u, s) => Math.sin(Math.PI * u) * Math.sin(TAU * (170 * s + 26 * Math.sin(u * 5))));
  },
  worldmoon(L) {
    L.hum(0.13, 55, 2); L.hum(0.07, 82.5, 3); L.hum(0.035, 165, 5, 0.8);
    L.noise(0.34, 900, 300, 1, 0.8);
    // Ground control, twice: beep, a scratch of voice, beep.
    for (const [t, pan] of [[1.2, -0.5], [6.1, 0.55]] as const) {
      L.at(t, 0.16, 0.055, pan, (u, s) => Math.min(1, u * 20, (1 - u) * 20) * Math.sin(TAU * 1240 * s));
      for (let i = 0; i < 6; i++) { const f = 260 + L.rnd() * 240; L.at(t + 0.3 + i * 0.13, 0.1, 0.055, pan, (u, s) => Math.sin(Math.PI * u) * Math.sign(Math.sin(TAU * f * s)) * (0.55 + 0.45 * Math.sin(TAU * 34 * s))); }
      L.at(t + 1.16, 0.16, 0.05, pan, (u, s) => Math.min(1, u * 20, (1 - u) * 20) * Math.sin(TAU * 1180 * s));
    }
  },
  worldcandy(L) {
    L.noise(0.35, 700, 200, 2, 0.7);
    // A music box that has nearly run down: five notes of one friendly scale.
    const N = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const TUNE = [2, 3, 4, 3, 5, 4, 2, 1, 2, 3, 0, 1, 2, 4, 3, 0];
    TUNE.forEach((n, i) => L.pluck((i * BED_S) / 16 + (i % 2) * 0.04, 1.1, 0.16, Math.sin(i * 1.7) * 0.6, N[n], N[n], 0.35));
  },
  worlddino(L) {
    L.noise(0.55, 1500, 260, 3, 0.6);
    // Insects: two choirs, never quite together.
    for (const [f, rate, pan, l] of [[4300, 13, -0.7, 0.05], [5100, 17, 0.7, 0.036]] as const) {
      const k = Math.round(f * BED_S), r = Math.round(rate * BED_S);
      L.at(0, BED_S, l, pan, (u) => Math.max(0, Math.sin(u * TAU * r)) ** 2 * Math.sin(u * TAU * k) * (0.5 + 0.5 * Math.sin(u * TAU * 4 + pan)));
    }
    // A bird, two notes and a trill; a frog under it.
    for (const [t, f, pan] of [[0.8, 1500, 0.4], [4.4, 1260, -0.6], [7.2, 1720, 0.1]] as const) { L.pluck(t, 0.2, 0.09, pan, f, f * 1.25); L.pluck(t + 0.24, 0.32, 0.09, pan, f * 1.3, f * 0.9); for (let i = 0; i < 4; i++) L.pluck(t + 0.62 + i * 0.07, 0.06, 0.05, pan, f * 1.4, f * 1.5); }
    for (const t of [2.4, 2.75, 6]) L.at(t, 0.24, 0.12, -0.3, (u, s) => Math.sin(Math.PI * u) * Math.sin(TAU * 130 * s) * (0.5 + 0.5 * Math.sign(Math.sin(TAU * 27 * s))));
  },
  worldcastle(L) {
    L.noise(1.1, 620, 130, 2, 0.85);
    // Cloth snapping in the wind, a blackbird, one far bell.
    for (let i = 0; i < 13; i++) { const t = (i + L.rnd() * 0.8) * (BED_S / 13), p = L.rnd() * 1.6 - 0.8; let lp = 0; L.at(t, 0.13, 0.42 * (0.4 + L.rnd() * 0.6), p, (u) => { lp += 0.1 * (L.rnd() * 2 - 1 - lp); return lp * Math.sin(Math.PI * u); }); }
    for (const [t, pan] of [[1.9, 0.6], [6.6, -0.5]] as const) for (const [d, f, g] of [[0, 1900, 2350], [0.16, 2200, 1800], [0.34, 2500, 2700], [0.46, 2100, 1500]] as const) L.pluck(t + d, 0.15, 0.06, pan, f, g);
    L.pluck(4.2, 3.4, 0.16, -0.2, 233, 233, 0.6);
  },
  worldneon(L) {
    L.hum(0.07, 60, 2, 0.3); L.hum(0.04, 120, 5, 0.6); L.hum(0.018, 240, 9, 0.9);
    L.noise(0.9, 380, 70, 3, 0.6);
    // Somebody's window open: a bass line and a bit of arpeggio, a long way down.
    const A = [220, 277.18, 329.63, 440, 329.63, 277.18];
    for (let i = 0; i < 36; i++) L.pluck((i * BED_S) / 36, 0.2, 0.035, Math.sin(i * 0.7) * 0.7, A[i % 6] * (i % 18 > 11 ? 1.125 : 1), undefined, 0.2);
    for (let i = 0; i < 18; i++) L.pluck((i * BED_S) / 18, 0.3, 0.075, 0, i % 9 > 5 ? 61.7 : 55);
    // A car or two going over.
    for (const [t, d] of [[2.2, 1], [6.8, -1]] as const) { let lp = 0; L.at(t, 1.5, 0.5, 0, (u) => { lp += (0.05 + 0.1 * Math.sin(Math.PI * u)) * (L.rnd() * 2 - 1 - lp); return lp * Math.sin(Math.PI * u) ** 2 * (0.7 + 0.3 * d); }); }
  },
};

/** The two channels of `world`'s loop (null: it has none), at BED_RATE. */
export function worldBed(world: string): [Float32Array, Float32Array] | null {
  const make = BEDS[world];
  if (!make) return null;
  const L = new Loop(dice(world.length * 977 + world.charCodeAt(5) * 31 + world.charCodeAt(6)));
  make(L);
  // All as loud as one another.
  let sum = 0, peak = 0;
  for (const d of L.ch) for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
  const k = Math.min(BED_RMS / Math.sqrt(sum / (L.n * 2)), BED_PEAK / peak);
  for (const d of L.ch) for (let i = 0; i < d.length; i++) d[i] *= k;
  return L.ch;
}
