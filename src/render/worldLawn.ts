import * as THREE from 'three';
import type { WorldVoice } from '../audio/worldSound';
import { HALF_L, HALF_W } from '../sim/constants';
import { DRAGON_GREEN, dragonBody, dragonWing } from './dragon';
import type { VoxelGrid } from './voxel';
import { hash2 } from './worldKit';
import type { TimeOfDay } from './world';

/**
 * THE LAWN OF A WORLD (render/worlds.ts): what tells you where you are while the ball is in play, when the lens sees
 * grass and little else. The lawn's own material does all of it, so it costs no draw and no triangle:
 *
 * - its turf: craters pressed into the moon's, light through water, icing swirls, a trail of huge footprints, a castle's
 *   heraldry mown in, circuits with light running along them;
 * - who goes over: a whale's shadow, a flying reptile's, a dragon's going round, headlights sweeping across.
 *
 * Football first. The turf only ever darkens the grass (TURF_DIM at most, on the screen), a shadow darkens it no more
 * than SHADE_DIM, and under a shadow the turf's own marks fade, so the two never add up. Light is a change of hue as
 * bright as the grass was, never a brighter one: ball, shirts, lines and rings keep all the contrast they had.
 */
export const TURF_DIM = 0.115;
export const SHADE_DIM = 0.115;
/** How bright a linear colour is. */
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** A hue as the shader wants it: linear, scaled so that it is exactly as bright as 1. */
export function dye(hex: number): THREE.Vector3 {
  const c = new THREE.Color().setHex(hex);
  const l = Math.max(1e-3, c.r * LUMA[0] + c.g * LUMA[1] + c.b * LUMA[2]);
  return new THREE.Vector3(c.r / l, c.g / l, c.b / l);
}

// ------------------------------------------------------------------ silhouettes

/** A silhouette in cells, nose along +x: what is solid, and two lamps' light on the grass. */
export class Mask {
  readonly px: Uint8Array;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint8Array(w * h * 3); }

  put(x: number, y: number, ch = 0, v = 255): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3 + ch;
    this.px[i] = Math.max(this.px[i], v);
  }
  cut(x: number, y: number): void { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[(y * this.w + x) * 3] = 0; }
  has(x: number, y: number, ch = 0): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.px[(y * this.w + x) * 3 + ch] > 0; }

  ball(cx: number, cy: number, rx: number, ry = rx, ch = 0, v = 255): this {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.put(x, y, ch, v);
    return this;
  }
  limb(ax: number, ay: number, bx: number, by: number, r0: number, r1 = r0): this {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) + 1;
    for (let i = 0; i <= n; i++) { const t = i / n, r = Math.max(0.55, r0 + (r1 - r0) * t); this.ball(ax + (bx - ax) * t, ay + (by - ay) * t, r); }
    return this;
  }
  rect(x0: number, y0: number, w: number, h: number, ch = 0, v = 255): this {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.put(x0 + x, y0 + y, ch, v);
    return this;
  }
  /** A filled shape between two edges, column by column. */
  span(x0: number, x1: number, lo: (t: number) => number, hi: (t: number) => number): this {
    for (let x = x0; x < x1; x++) { const t = (x + 0.5 - x0) / (x1 - x0); for (let y = Math.ceil(lo(t)); y < hi(t); y++) this.put(x, y); }
    return this;
  }
  /** What a voxel sculpture looks like from straight above, its own corner at (x0, y0). */
  over(g: VoxelGrid, x0: number, y0: number, flip = false): this {
    for (let x = 0; x < g.nx; x++) for (let z = 0; z < g.nz; z++) for (let y = 0; y < g.ny; y++) if (g.filled(x, y, z)) { this.put(x0 + x, y0 + (flip ? g.nz - 1 - z : z)); break; }
    return this;
  }
}

/** How one of them goes over: straight across, round and round, floating by, or a long neck leaning in from the far side. */
type Path = 'cross' | 'circle' | 'drift' | 'peek';

export interface Caster {
  art: () => Mask;
  /** Metres a cell, how fast (m/s), and how long the sky is empty between one and the next (s). */
  cell: number;
  path: Path;
  speed: number;
  gap: number;
  /** The first one comes this long after kick-off (s). */
  first: number;
  /** Wings: how far they close (0..1) and how many beats a second. */
  flap?: readonly [number, number];
  /** Its tail swings this far (m), this many times a second. */
  tail?: readonly [number, number];
  /** It turns slowly as it goes (radians a second). */
  turn?: number;
  sound?: WorldVoice;
}

export interface LawnSpec {
  a: Caster;
  b: Caster;
  /** What is drawn into the turf: three pictures (r, g, b), each 0..1, that repeat every `every` metres. */
  every: number;
  turf(put: (x: number, y: number, r: number, g: number, b: number) => void, n: number): void;
  /** The two lamps' hues (the silhouettes' second and third channel), and up to three hues for its own shader. */
  lamps: readonly [number, number];
  hues: readonly [number, number, number];
  /**
   * Its own few lines of shader: `p` the place on the pitch (m), `m` the turf's pictures there, `c` the grass's colour, to
   * be changed only by lwDye(c, hue, how much); `over` who is overhead (r the shadow); `dim` 0..1, how much of TURF_DIM lies there.
   */
  glsl: string;
}

const TILE = 256;
const ATLAS = 256;

/** Smallest distance from (x, y) to (cx, cy) on a tile `n` across that repeats. */
const wrap = (d: number, n: number) => d - Math.round(d / n) * n;

// ------------------------------------------------------------------ the six

/** The whale from above: a great blunt body, its flippers out, its fluke behind. */
function whaleMask(): Mask {
  const m = new Mask(60, 32);
  const C = 16;
  m.span(9, 58, (t) => C - 7.4 * Math.sin(Math.min(1, t * 1.18 + 0.03) * Math.PI * 0.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.74) / 0.27) ** 2.6)), (t) => C + 7.4 * Math.sin(Math.min(1, t * 1.18 + 0.03) * Math.PI * 0.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.74) / 0.27) ** 2.6)));
  for (const s of [-1, 1]) {
    // Long flippers, swept back, and the two lobes of the fluke with a notch between them.
    m.limb(42, C + s * 6, 32, C + s * 14.6, 2.6, 1);
    m.limb(10, C + s * 0.6, 2.6, C + s * 9.4, 2.6, 0.9);
  }
  return m;
}
/** A manta, wide as a house, and a few small fish keeping up with it. */
function mantaMask(): Mask {
  const m = new Mask(46, 38);
  const C = 19;
  for (let y = 0; y < 38; y++) {
    const d = Math.abs(y + 0.5 - C) / 18;
    const lead = 36 - d * d * 12 - d * 4;
    const back = 20 + (1 - Math.abs(d - 0.32)) * 1.5 - (d < 0.3 ? (0.3 - d) * 16 : 0) - d * 1.5 + d * d * 3;
    for (let x = Math.floor(back); x < lead; x++) m.put(x, y);
  }
  for (const s of [-1, 1]) m.limb(35, C + s * 2.6, 40, C + s * 2.9, 1.3, 0.8);
  m.limb(18, C, 2, C, 0.9, 0.55);
  for (const [x, y] of [[8, 6], [12, 9], [5, 11], [9, 31], [13, 28], [4, 27]] as const) { m.ball(x + 0.5, y + 0.5, 2, 1); m.put(x - 2, y - 1); m.put(x - 2, y + 1); }
  return m;
}
/** A rocket ship lying along its way: round nose, swept fins, its flame's light behind it. */
function shipMask(): Mask {
  const m = new Mask(58, 34);
  const C = 17;
  m.span(16, 54, (t) => C - (t < 0.5 ? 4.6 : 4.6 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))), (t) => C + (t < 0.5 ? 4.6 : 4.6 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))));
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) m.rect(10 + i - 0, s > 0 ? C + 4 : C - 4 - Math.min(11, 13 - i), 9, Math.min(11, 13 - i));
  // (Portholes the light comes through.)
  for (const x of [27, 33, 39]) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) m.cut(x + a, C - 1 + b);
  for (let x = 0; x < 15; x++) for (let y = 0; y < 34; y++) { const w = 2 + (15 - x) * 0.45; const d = Math.abs(y + 0.5 - C) / w; if (d < 1) m.put(x, y, 1, Math.round(255 * (1 - d) * (x / 15))); }
  return m;
}
/** Somebody in a space suit, arms and legs out, floating. */
function astroMask(): Mask {
  const m = new Mask(34, 34);
  m.ball(26, 17, 6.2);
  m.rect(9, 11, 13, 12);
  m.rect(10, 8, 9, 18);
  for (const s of [-1, 1]) {
    const y = 17 + s * 3.4;
    m.limb(18, 17 + s * 6, 22 + s, 17 + s * 14, 2.4, 2.1);
    m.limb(10, y, 2.4, y + s * 5, 2.7, 2.5);
  }
  return m;
}
/** A cloud that is a bear: round ears, round tummy, waving. */
function bearMask(): Mask {
  const m = new Mask(40, 40);
  // (Head towards the far side as it drifts: it reads the right way up.)
  m.ball(20, 11.5, 9, 8);
  for (const s of [-1, 1]) { m.ball(20 + s * 7.6, 4.6, 3.7); m.ball(20 + s * 7, 34, 4.6, 4.2); }
  m.ball(20, 25, 9.4, 9.6);
  m.limb(12, 21, 5.2, 27, 3.2, 3.4);
  m.limb(28, 20, 35.4, 13.6, 3.2, 3.4);
  // Eyes, a snout.
  for (const s of [-1, 1]) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) m.cut(20 + s * 4 - 1 + a, 9 + b);
  for (const [x, y] of [[18, 14], [19, 14], [20, 14], [21, 14], [19, 15], [20, 15]] as const) m.cut(x, y);
  return m;
}
/** A lollipop, its swirl let through. */
function lollyMask(): Mask {
  const m = new Mask(34, 48);
  const C = 17;
  m.rect(16, 30, 3, 17);
  m.ball(C, C, 15.6);
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) {
    const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
    if (d > 13 || d < 1.6) continue;
    const a = Math.atan2(y + 0.5 - C, x + 0.5 - C) / (Math.PI * 2);
    const q = (((d / 6.4 - a) % 1) + 1) % 1;
    if (q < 0.26) m.cut(x, y);
  }
  return m;
}
/** A flying reptile: long wings, a crest behind the beak. */
function pteroMask(): Mask {
  const m = new Mask(34, 60);
  const C = 30;
  m.limb(12, C, 20, C, 2.6, 2.2);
  m.limb(20, C, 26, C, 1.7, 1.7);
  m.limb(26, C, 33, C, 1.8, 0.6);
  m.limb(26, C, 20, C + 3.4, 1.2, 0.6);
  m.limb(12, C, 5, C - 1.6, 1, 0.6); m.limb(12, C, 5, C + 1.6, 1, 0.6);
  for (let y = 0; y < 60; y++) {
    const d = Math.abs(y + 0.5 - C) / 29.5;
    const lead = 22 + (d < 0.36 ? d * 9 : 3.2 - (d - 0.36) * 20);
    const back = d < 0.36 ? 11.5 + d * 5 : 13.3 + (d - 0.36) * -9 + (d - 0.36) ** 2 * 6;
    for (let x = Math.floor(back); x < lead; x++) m.put(x, y);
  }
  return m;
}
/** A long neck and its little head, leaning in: the near end (left) is outside the pitch. */
function neckMask(): Mask {
  const m = new Mask(60, 20);
  for (let i = 0; i <= 60; i++) { const t = i / 60; m.ball(-2 + t * 50, 10 + Math.sin(t * 2.6) * 1.6, 5 - t * 3, 5 - t * 3); }
  m.ball(51, 10.6, 5.2, 3.5);
  m.limb(53, 10.6, 58, 10.6, 2.8, 2.2);
  m.put(50, 6); m.put(50, 15);
  return m;
}
/** Castle Kingdom's own dragon, wings out. */
function dragonMask(): Mask {
  const m = new Mask(56, 62);
  m.over(dragonBody(DRAGON_GREEN), 0, 24);
  const w = dragonWing(DRAGON_GREEN);
  m.over(w, 21, 34);
  m.over(w, 21, 34 - 7 - w.nz + 1, true);
  // (Broader wings than it has in the air: from under it the light comes round them.)
  for (const s of [-1, 1]) m.limb(33, 30.5 + s * 4, 25, 30.5 + s * 29, 2.4, 0.8);
  return m;
}
/** A hawk, broad wings with fingers, a fan of a tail. */
function hawkMask(): Mask {
  const m = new Mask(24, 44);
  const C = 22;
  m.limb(8, C, 17, C, 2.2, 1.8);
  m.limb(17, C, 21, C, 1.5, 0.7);
  for (let x = 1; x < 8; x++) for (let y = Math.floor(C - 4.5 + x * 0.45); y < C + 4.5 - x * 0.45; y++) m.put(x, y);
  for (let y = 0; y < 44; y++) {
    const d = Math.abs(y + 0.5 - C) / 21.5;
    const lead = 16.5 + d * 4 - d * d * 6;
    const back = 8.5 + d * d * 2.5 + (d > 0.72 && Math.floor(y / 1.5) % 2 ? 3 : 0);
    for (let x = Math.floor(back); x < lead; x++) m.put(x, y);
  }
  return m;
}
/** A flying car: its body's shadow, its headlights thrown out in front, the glow under its tail. */
function carMask(): Mask {
  const m = new Mask(64, 26);
  const C = 13;
  m.rect(13, C - 4, 16, 8); m.rect(11, C - 3, 20, 6); m.rect(15, C - 5, 5, 10); m.rect(25, C - 5, 4, 10);
  for (let x = 31; x < 64; x++) for (let y = 0; y < 26; y++) {
    const t = (x - 31) / 33;
    let v = 0;
    for (const s of [-1, 1]) { const d = Math.abs(y + 0.5 - (C + s * (2.6 + t * 3.4))) / (1.6 + t * 6); if (d < 1) v = Math.max(v, (1 - d * d) * (1 - t) ** 0.7); }
    if (v > 0) m.put(x, y, 1, Math.round(v * 255));
  }
  for (let x = 0; x < 12; x++) for (let y = 0; y < 26; y++) { const d = Math.abs(y + 0.5 - C) / (3 + (12 - x) * 0.3); if (d < 1) m.put(x, y, 2, Math.round(255 * (1 - d) * (x / 12))); }
  return m;
}

/** To the middle of the cell it is in: the turf's pictures are as blocky as everything else here. */
const cellOf = (v: number, s: number) => (Math.floor(v / s) + 0.5) * s;
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const step01 = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** A three-toed footprint pressed in, about (0, 0), toes along +x: 0..1 at (x, y) in metres. */
function dinoPrint(x: number, y: number): number {
  let v = 0;
  const oval = (cx: number, cy: number, rx: number, ry: number, a: number) => {
    const dx = x - cx, dy = y - cy, c = Math.cos(a), s = Math.sin(a);
    const d = Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry);
    v = Math.max(v, 1 - step01(0.82, 1.04, d));
  };
  oval(-0.78, 0, 0.64, 0.6, 0);
  oval(0.5, 0, 1.1, 0.32, 0);
  // Two toes either side, and a claw mark off the end of each.
  for (const q of [-1, 1]) { oval(0.12, q * 0.72, 0.98, 0.3, q * 0.66); oval(1.16, q * 1.56, 0.24, 0.16, q * 0.66); }
  oval(1.96, 0, 0.26, 0.17, 0);
  return v;
}

export const LAWNS: { readonly [world: string]: LawnSpec } = {
  worldmoon: {
    a: { art: shipMask, cell: 0.5, path: 'cross', speed: 8.4, gap: 6, first: 3, sound: 'ship' },
    b: { art: astroMask, cell: 0.34, path: 'cross', speed: 3.4, gap: 7, first: 11, turn: 0.32, sound: 'radio' },
    every: 44,
    // Craters: r the bowl, darkest under the wall that is towards the sun, g the rim that catches it, b dust here and there.
    turf(put, n) {
      const k = n / 44;
      const C = [[8, 9, 5], [27, 6, 3], [36, 19, 5.8], [17, 25, 3.6], [5, 34, 2.7], [28, 36, 4.4], [40, 38, 2.4], [20, 14, 1.7], [12, 40, 2], [31, 27, 1.5], [2, 21, 1.8], [22, 32, 1.4], [38, 4, 1.4], [15, 3, 1.2]] as const;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const mx = cellOf((x + 0.5) / k, 0.5), my = cellOf((y + 0.5) / k, 0.5);
        let r = 0, g = 0;
        for (const [cx, cy, cr] of C) {
          const dx = wrap(mx - cx, 44) / cr, dy = wrap(my - cy, 44) / cr;
          const d = Math.hypot(dx, dy) + (hash2(mx * 2, my * 2, 5) - 0.5) * 0.12;
          if (d > 1.3) continue;
          // (The sun is over the lens's left shoulder: the near left wall is the dark one, the far right rim the bright one.)
          const lean = (-dx + dy) * 0.707;
          if (d < 0.8) r = Math.max(r, d > 0.52 ? sat(0.42 + lean * 0.95) : 0.52 + lean * 0.3);
          else if (d < 1.14) g = Math.max(g, sat(0.72 - lean * 0.5));
        }
        put(x, y, r, g, hash2(Math.floor(mx / 1.5), Math.floor(my / 1.5), 6) > 0.8 ? 1 : 0);
      }
    },
    lamps: [0xff8a3a, 0x7fe8ff],
    hues: [0xd4cdc4, 0x5f9cff, 0x8c94a8],
    // Dust on everything, bluer towards the far side where Earth hangs over the stand.
    glsl: `
  c = lwDye(c, uLwH0, 0.52 + 0.2 * m.g);
  c = lwDye(c, uLwH2, 0.55 * m.r);
  c = lwDye(c, uLwH1, 0.24 * smoothstep(20.0, -34.0, p.y));
  dim = clamp(0.36 + 0.1 * m.b + 0.62 * m.r - 0.72 * m.g, 0.0, 0.9);`,
  },
  worldreef: {
    a: { art: whaleMask, cell: 0.56, path: 'cross', speed: 5.4, gap: 5, first: 3, tail: [1.6, 0.42], sound: 'whale' },
    b: { art: mantaMask, cell: 0.36, path: 'cross', speed: 6.6, gap: 8, first: 14, flap: [0.34, 0.5], tail: [0.8, 0.5], sound: 'manta' },
    every: 15,
    // Light through water: bright walls between cells (r), their hearts (g).
    turf(put, n) {
      const G = 7;
      const px: number[] = [], py: number[] = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { px.push((i + 0.12 + hash2(i, j, 61) * 0.76) / G); py.push((j + 0.12 + hash2(i, j, 62) * 0.76) / G); }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n;
        const i0 = Math.floor(u * G), j0 = Math.floor(v * G);
        let f1 = 9, f2 = 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const q = (((j0 + b) % G) + G) % G * G + ((((i0 + a) % G) + G) % G);
          const d = Math.hypot(wrap(u - px[q], 1), wrap(v - py[q], 1)) * G;
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
        put(x, y, 1 - step01(0.03, 0.34, f2 - f1), sat(f1), 0);
      }
    },
    lamps: [0x9ff6ff, 0x9ff6ff],
    hues: [0x8ffff0, 0x1f8fd0, 0x58d8ff],
    // The net of light is two that slide over one another: where both are bright it is.
    glsl: `
  vec2 pw = p + vec2(sin(p.y * 0.21 + uLwT * 0.5), cos(p.x * 0.19 + uLwT * 0.43)) * 0.8;
  float q1 = texture2D(uLwTile, pw * 0.0667 + vec2(uLwT * 0.021, uLwT * 0.013)).r;
  float q2 = texture2D(uLwTile, pw.yx * 0.049 - vec2(uLwT * 0.017, uLwT * 0.024)).r;
  float net = smoothstep(0.12, 0.8, q1 * 0.62 + q2 * 0.62);
  net *= 1.0 - over.r;
  c = lwDye(c, uLwH1, 0.3 * (1.0 - net));
  c = lwDye(c, uLwH0, 0.34 * net);
  dim = 0.56 * (1.0 - net);`,
  },
  worldcandy: {
    a: { art: bearMask, cell: 0.66, path: 'drift', speed: 2.6, gap: 4, first: 2, sound: 'cloud' },
    b: { art: lollyMask, cell: 0.4, path: 'drift', speed: 3.4, gap: 6, first: 12, sound: 'cloud' },
    every: 36,
    // Two great swirls mown in (r), hundreds and thousands lying about (g), which colour each is (b).
    turf(put, n) {
      const k = n / 36;
      const S = [[9.5, 9.5, 8.2, 1], [27.5, 27, 8.2, -1], [27.8, 8.6, 4.4, -1], [8.8, 27.2, 4.4, 1]] as const;
      const R = new Float32Array(n * n), Gm = new Float32Array(n * n), B = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [cx, cy, cr, w] of S) {
        const dx = wrap(cellOf((x + 0.5) / k, 0.375) - cx, 36), dy = wrap(cellOf((y + 0.5) / k, 0.375) - cy, 36);
        const d = Math.hypot(dx, dy);
        if (d > cr) continue;
        const a = (Math.atan2(dy, dx) / (Math.PI * 2)) * w;
        const q = Math.abs(((((d / (cr * 0.42) - a * 2) % 1) + 1) % 1) - 0.5) * 2;
        R[y * n + x] = d > cr - 0.45 ? 1 : 0.18 + step01(0.36, 0.62, q) * 0.82;
      }
      for (let i = 0; i < 150; i++) {
        const cx = hash2(i, 1, 71) * 36, cy = hash2(i, 2, 72) * 36, a = hash2(i, 3, 73) * Math.PI, col = 0.1 + 0.8 * hash2(i, 4, 74);
        for (let t = -0.3; t <= 0.3; t += 0.06) for (const o of [-0.07, 0.07]) {
          const x = Math.floor((cx + Math.cos(a) * t - Math.sin(a) * o) * k + n) % n, y = Math.floor((cy + Math.sin(a) * t + Math.cos(a) * o) * k + n) % n;
          Gm[y * n + x] = 1; B[y * n + x] = col;
        }
      }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) put(x, y, R[y * n + x], Gm[y * n + x], B[y * n + x]);
    },
    lamps: [0xffffff, 0xffffff],
    hues: [0x74f0b4, 0xff7cc8, 0xffd24a],
    glsl: `
  c = lwDye(c, uLwH0, 0.5);
  c = lwDye(c, uLwH1, 0.48 * m.r);
  dim = 0.14 + 0.34 * m.r;`,
  },
  worlddino: {
    a: { art: pteroMask, cell: 0.36, path: 'cross', speed: 8, gap: 5, first: 3, flap: [0.42, 0.55], sound: 'wings' },
    b: { art: neckMask, cell: 0.46, path: 'peek', speed: 1, gap: 7, first: 12, sound: 'longneck' },
    every: 40,
    // Somebody very big walked this way (r), and the shade of ferns (g).
    turf(put, n) {
      const k = n / 40;
      const P: [number, number, number][] = [];
      // (Up the pitch at a slant, left, right, left: it joins itself where the picture repeats.)
      for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6; P.push([t * 40, 20 + (t - 0.5) * 40 + (i % 2 ? 2 : -2), Math.PI / 4 + (i % 2 ? 0.16 : -0.16)]); }
      const F: [number, number, number, number][] = [];
      for (let i = 0; i < 11; i++) F.push([hash2(i, 1, 81) * 40, hash2(i, 2, 82) * 40, hash2(i, 3, 83) * 6.283, 2.6 + hash2(i, 4, 84) * 2.4]);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const mx = cellOf((x + 0.5) / k, 0.3125), my = cellOf((y + 0.5) / k, 0.3125);
        let r = 0, g = 0;
        for (const [cx, cy, a] of P) {
          const dx = wrap(mx - cx, 40), dy = wrap(my - cy, 40);
          if (Math.abs(dx) > 3.4 || Math.abs(dy) > 3.4) continue;
          const c = Math.cos(a), s = Math.sin(a);
          r = Math.max(r, dinoPrint((dx * c + dy * s) / 1.4, (-dx * s + dy * c) / 1.4));
        }
        for (const [cx, cy, a, l] of F) {
          const dx = wrap(mx - cx, 40), dy = wrap(my - cy, 40);
          const c = Math.cos(a), s = Math.sin(a);
          const u = (dx * c + dy * s) / l, v = Math.abs(-dx * s + dy * c) / l;
          if (u < -0.5 || u > 1 || v > 0.42) continue;
          // (A frond: a spine with leaflets either side, slanting forward.)
          const w = 0.4 * Math.sin(sat((u + 0.5) / 1.5) * Math.PI) ** 0.7;
          const leaf = (((u - v * 0.7) * 9) % 1 + 1) % 1;
          if (v < 0.03 || (v < w && leaf < 0.6)) g = 1;
        }
        put(x, y, r, g, 0);
      }
    },
    lamps: [0xff9a3a, 0xff9a3a],
    hues: [0x8a8440, 0x3f8a3a, 0xffb060],
    glsl: `
  vec2 fp = p + vec2(sin(uLwT * 0.7 + p.y * 0.2), cos(uLwT * 0.6 + p.x * 0.2)) * 0.28;
  float leaf = texture2D(uLwTile, fp / 40.0 + vec2(0.31, 0.12)).g;
  float edge = max(smoothstep(14.0, 31.0, abs(p.y)), smoothstep(26.0, 48.0, abs(p.x)));
  leaf *= 0.55 + 0.45 * edge;
  c = lwDye(c, uLwH0, 0.7 * m.r);
  c = lwDye(c, uLwH1, 0.35 * leaf);
  dim = max(m.r, 0.72 * leaf);`,
  },
  worldcastle: {
    a: { art: dragonMask, cell: 0.42, path: 'circle', speed: 8, gap: 6, first: 3, flap: [0.4, 0.62], tail: [1.2, 0.4], sound: 'dragonpass' },
    b: { art: hawkMask, cell: 0.24, path: 'cross', speed: 9, gap: 9, first: 17, flap: [0.3, 1.2], sound: 'hawk' },
    every: 24,
    // Heraldry mown in: lozenges (r alternate ones, b the lines between), a crown in every other (g).
    turf(put, n) {
      const k = n / 24;
      const crown = (x: number, y: number): boolean => {
        // (4 m wide and 5 up and down the pitch, since the lens sees it lying down; its points towards the far side.)
        if (Math.abs(x) > 2.06) return false;
        if (y > 1.5 && y < 2.4) return true;
        if (y >= 1.12) return false;
        // (Four points along its top.)
        return y > 0.1 - Math.abs((((x + 2.06) / 1.374) % 1) - 0.5) * 4.8;
      };
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const mx = cellOf((x + 0.5) / k, 0.375), my = cellOf((y + 0.5) / k, 0.375);
        const u = mx / 12 + my / 12, v = mx / 12 - my / 12;
        const alt = (Math.floor(u) + Math.floor(v)) & 1;
        const e = Math.min(Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v))) * 12 / Math.SQRT2;
        const cx = Math.round((mx - 6) / 12) * 12 + 6, cy = Math.round(my / 12) * 12;
        const g = crown(mx - cx, wrap(my - cy, 24));
        put(x, y, alt ? 1 : 0, g ? 1 : 0, e < 0.3 ? 1 : 0);
      }
    },
    lamps: [0xff8a2a, 0xffc24a],
    hues: [0xc6ee52, 0x4f8a3a, 0xff9a3a],
    // Torches round the edge, brighter to the eye at night.
    glsl: `
  c = lwDye(c, uLwH0, 0.62 * m.g);
  c = lwDye(c, uLwH1, 0.22 * m.r);
  float edge = max(smoothstep(19.0, 32.0, abs(p.y)), smoothstep(36.0, 50.0, abs(p.x)));
  float lick = 0.72 + 0.28 * sin(uLwT * 5.0 + p.x * 0.6) * sin(uLwT * 3.7 + p.x * 0.23 + p.y);
  c = lwDye(c, uLwH2, (0.14 + 0.34 * uLwN) * edge * lick);
  dim = max(0.32 * m.r, max(0.9 * m.g, 0.56 * m.b));`,
  },
  worldneon: {
    a: { art: carMask, cell: 0.36, path: 'cross', speed: 17, gap: 3.2, first: 2, sound: 'car' },
    b: { art: carMask, cell: 0.36, path: 'cross', speed: 13, gap: 4.6, first: 5, sound: 'car' },
    every: 24,
    // Circuits: r the tracks, g how far along its track a place is (the light runs down it), b a node at each end.
    turf(put, n) {
      const k = n / 24;
      const R = new Float32Array(n * n), G = new Float32Array(n * n), B = new Float32Array(n * n);
      const dot = (x: number, y: number, a: Float32Array, v: number) => { a[(((y % n) + n) % n) * n + (((x % n) + n) % n)] = v; };
      const track = (pts: readonly (readonly [number, number])[]) => {
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        let at = 0;
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
          const l = Math.hypot(bx - ax, by - ay);
          for (let t = 0; t <= l; t += 0.04) {
            const x = Math.round((ax + ((bx - ax) * t) / l) * k), y = Math.round((ay + ((by - ay) * t) / l) * k);
            for (let q = -1; q <= 1; q++) for (let w = -1; w <= 1; w++) { dot(x + q, y + w, R, 1); dot(x + q, y + w, G, (at + t) / len); }
          }
          at += l;
        }
        for (const [cx, cy] of [pts[0], pts[pts.length - 1]]) for (let q = -5; q <= 5; q++) for (let w = -5; w <= 5; w++) { const d = Math.hypot(q, w); if (d < 5.2 && d > 2.4) { dot(Math.round(cx * k) + q, Math.round(cy * k) + w, B, 1); dot(Math.round(cx * k) + q, Math.round(cy * k) + w, R, 1); } }
      };
      track([[1, 3], [9, 3], [12, 6], [19, 6]]);
      track([[3, 9], [7, 9], [10, 12], [10, 18]]);
      track([[22, 10], [16, 10], [13, 13], [13, 22]]);
      track([[1, 14], [5, 14], [7, 16], [7, 23]]);
      track([[17, 14], [21, 14], [23, 16], [23, 21]]);
      track([[16, 21], [19, 21], [21, 19]]);
      track([[13, 1], [17, 1], [19, 3], [23, 3]]);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) put(x, y, R[y * n + x], G[y * n + x], B[y * n + x]);
    },
    lamps: [0x46f0ff, 0xff4fd8],
    hues: [0x46e8ff, 0xff5fd0, 0x9a7af0],
    glsl: `
  float run = fract(m.g * 0.9 - uLwT * 0.24 + floor(p.x / 24.0) * 0.37 + floor(p.y / 24.0) * 0.61);
  float spark = smoothstep(0.62, 0.98, run);
  vec3 hue = mix(uLwH0, uLwH1, smoothstep(-22.0, 22.0, p.x + sin(uLwT * 0.21) * 26.0));
  c = lwDye(c, uLwH2, 0.1 + 0.06 * uLwN);
  c = lwDye(c, hue, m.r * (0.46 + 0.4 * spark + 0.14 * uLwN));
  dim = 0.24 + 0.32 * m.r * (1.0 - spark);`,
  },
};

const PARS = `
varying vec2 vLw;
uniform sampler2D uLwCast;
uniform sampler2D uLwTile;
uniform vec4 uLwA;
uniform vec4 uLwA2;
uniform vec4 uLwB;
uniform vec4 uLwB2;
uniform vec3 uLwL0;
uniform vec3 uLwL1;
uniform vec3 uLwH0;
uniform vec3 uLwH1;
uniform vec3 uLwH2;
uniform vec3 uLwInk;
uniform float uLwT;
uniform float uLwN;
/* (How bright it looks once it is on the screen: near enough, a square root stands for the screen's own curve.) */
float lwSeen(vec3 c) { return dot(sqrt(max(c, vec3(0.0))), vec3(0.299, 0.587, 0.114)); }
vec3 lwDye(vec3 c, vec3 d, float k) { return mix(c, d * dot(c, vec3(${LUMA.join(', ')})), clamp(k, 0.0, 1.0)); }
vec3 lwOver(vec4 a, vec4 s, float lane) {
  if (s.z <= 0.0) return vec3(0.0);
  vec2 q = vLw - a.xy;
  vec2 l = vec2(q.x * a.z + q.y * a.w, -q.x * a.w + q.y * a.z);
  float k = clamp(0.4 - l.x * s.x, 0.0, 1.0);
  l.y += s.w * k * k;
  vec2 u = l * s.xy + 0.5;
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec3(0.0);
  return texture2D(uLwCast, vec2(u.x, (u.y + lane) * 0.5)).rgb * s.z;
}
`;

/** One of them on its way: where from, which way, how far along; negative `t` is the wait for the next. */
interface Flight { t: number; n: number; x: number; z: number; a: number; len: number }

const v4 = () => ({ value: new THREE.Vector4() });

/** How far to either side of where the lens looks a crossing starts and ends (m): out of the picture. */
const REACH = 48;

export class WorldLawn {
  private readonly cast: THREE.DataTexture;
  private readonly tile: THREE.DataTexture;
  private readonly u = {
    uLwCast: { value: null as THREE.Texture | null }, uLwTile: { value: null as THREE.Texture | null },
    uLwA: v4(), uLwA2: v4(), uLwB: v4(), uLwB2: v4(),
    uLwL0: { value: new THREE.Vector3() }, uLwL1: { value: new THREE.Vector3() },
    uLwH0: { value: new THREE.Vector3() }, uLwH1: { value: new THREE.Vector3() }, uLwH2: { value: new THREE.Vector3() },
    // (A shadow on grass is bluer than the grass: the same darkness reads as more of a shadow.)
    uLwInk: { value: new THREE.Vector3(0.84, 1, 1.2) }, uLwT: { value: 0 }, uLwN: { value: 0 },
  };
  private readonly size: readonly [number, number][];
  private readonly go: readonly [Flight, Flight];
  /** One of them has just come into the picture. */
  onPass: ((s: WorldVoice) => void) | null = null;

  constructor(readonly id: string, private readonly spec: LawnSpec, lawn: THREE.MeshLambertMaterial | null) {
    const atlas = new Uint8Array(ATLAS * ATLAS * 4);
    this.size = [spec.a, spec.b].map((c, lane) => {
      const m = c.art();
      // (Each cell as many whole pixels as fit, so a voxel creature's shadow is a voxel shadow, its edge a hair soft.)
      const k = Math.min(Math.floor(ATLAS / (m.w + 1)), Math.floor(ATLAS / 2 / (m.h + 1)));
      const ox = Math.floor((ATLAS - m.w * k) / 2), oy = Math.floor((ATLAS / 2 - m.h * k) / 2) + (lane * ATLAS) / 2;
      for (let y = 0; y < m.h * k; y++) for (let x = 0; x < m.w * k; x++) {
        const s = (Math.floor(y / k) * m.w + Math.floor(x / k)) * 3, d = ((oy + y) * ATLAS + ox + x) * 4;
        for (let e = 0; e < 3; e++) atlas[d + e] = m.px[s + e];
        atlas[d + 3] = 255;
      }
      return [(ATLAS / k) * c.cell, (ATLAS / 2 / k) * c.cell] as [number, number];
    });
    this.cast = new THREE.DataTexture(atlas, ATLAS, ATLAS, THREE.RGBAFormat);
    this.cast.magFilter = this.cast.minFilter = THREE.LinearFilter;
    this.cast.needsUpdate = true;
    const px = new Uint8Array(TILE * TILE * 4);
    spec.turf((x, y, r, g, b) => {
      const o = (y * TILE + x) * 4;
      px[o] = sat(r) * 255; px[o + 1] = sat(g) * 255; px[o + 2] = sat(b) * 255; px[o + 3] = 255;
    }, TILE);
    this.tile = new THREE.DataTexture(px, TILE, TILE, THREE.RGBAFormat);
    this.tile.wrapS = this.tile.wrapT = THREE.RepeatWrapping;
    this.tile.magFilter = THREE.LinearFilter;
    this.tile.minFilter = THREE.LinearMipmapLinearFilter;
    this.tile.generateMipmaps = true;
    this.tile.anisotropy = 4;
    this.tile.needsUpdate = true;
    const u = this.u;
    u.uLwCast.value = this.cast;
    u.uLwTile.value = this.tile;
    u.uLwL0.value.copy(dye(spec.lamps[0]));
    u.uLwL1.value.copy(dye(spec.lamps[1]));
    u.uLwH0.value.copy(dye(spec.hues[0]));
    u.uLwH1.value.copy(dye(spec.hues[1]));
    u.uLwH2.value.copy(dye(spec.hues[2]));
    this.go = [{ t: -spec.a.first, n: 0, x: 0, z: 0, a: 0, len: 1 }, { t: -spec.b.first, n: 0, x: 0, z: 0, a: 0, len: 1 }];
    if (lawn) this.wear(lawn);
  }

  /** The ground's own lawn material, with this in it as well (before it is first drawn: once a match, never during one). */
  private wear(lawn: THREE.MeshLambertMaterial): void {
    const was = lawn.onBeforeCompile;
    const key = lawn.customProgramCacheKey.bind(lawn);
    lawn.onBeforeCompile = (sh, r) => {
      was.call(lawn, sh, r);
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLw;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vLw = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>${PARS}`)
        .replace('#include <alphamap_fragment>', `{
  vec3 c = diffuseColor.rgb;
  vec2 p = vLw;
  vec4 m = texture2D(uLwTile, p / ${this.spec.every.toFixed(1)});
  vec3 over = max(lwOver(uLwA, uLwA2, 0.0), lwOver(uLwB, uLwB2, 1.0));
  float dim = 0.0;
  ${this.spec.glsl}
  c = lwDye(c, uLwL0, over.g * 0.62);
  c = lwDye(c, uLwL1, over.b * 0.6);
  c *= mix(vec3(1.0), uLwInk, over.r);
  // Whatever colour it has come to, it is as bright on the screen as the grass was, less what is allowed: never brighter.
  float was = lwSeen(diffuseColor.rgb) * (1.0 - ${TURF_DIM} * clamp(dim, 0.0, 1.0) * (1.0 - over.r)) * (1.0 - ${SHADE_DIM} * over.r);
  float now = was / max(0.001, lwSeen(c));
  diffuseColor.rgb = c * now * now;
}
#include <alphamap_fragment>`);
    };
    lawn.customProgramCacheKey = () => `${key()}-${this.id}`;
    lawn.needsUpdate = true;
  }

  setTimeOfDay(t: TimeOfDay): void { this.u.uLwN.value = t === 'night' ? 1 : t === 'sunset' ? 0.5 : 0; }

  /** One frame: `x`, `z` where the lens looks. */
  update(dt: number, x: number, z: number): void {
    const u = this.u;
    u.uLwT.value += dt;
    this.fly(0, this.spec.a, dt, x, z, u.uLwA.value, u.uLwA2.value);
    this.fly(1, this.spec.b, dt, x, z, u.uLwB.value, u.uLwB2.value);
  }

  /** Is either of them over the lawn now (0..1)? For the tests, and for whoever films it. */
  get over(): number { return Math.max(this.u.uLwA2.value.z, this.u.uLwB2.value.z); }

  private fly(i: 0 | 1, c: Caster, dt: number, x: number, z: number, at: THREE.Vector4, how: THREE.Vector4): void {
    const f = this.go[i];
    const was = f.t;
    f.t += dt;
    if (f.t < 0) { how.z = 0; return; }
    if (was < 0) {
      this.launch(f, c, i, x, z);
      if (c.sound) this.onPass?.(c.sound);
    }
    if (f.t >= f.len) {
      f.t = -c.gap;
      how.z = 0;
      return;
    }
    const k = f.t / f.len;
    let px = 0, pz = 0, a = f.a;
    let on = 1;
    if (c.path === 'circle') {
      // In from outside, round and round over the play (it follows, unhurried), and away again.
      f.x += (x - f.x) * Math.min(1, dt * 0.35);
      f.z += (z * 0.6 - f.z) * Math.min(1, dt * 0.35);
      const far = Math.max(0, Math.abs(k - 0.5) * 2 - 0.5) * 2;
      const r = 12.5 + far * far * 44;
      const w = f.a + (f.t * c.speed) / 13.5;
      px = f.x + Math.cos(w) * r * 1.25; pz = f.z + Math.sin(w) * r * 0.8;
      a = Math.atan2(Math.cos(w) * 0.8, -Math.sin(w) * 1.25);
      on = Math.min(1, (1 - far) * 4);
    } else if (c.path === 'peek') {
      // Over the far touchline: a neck comes in, looks about, and goes.
      const out = Math.min(1, Math.min(k, 1 - k) * 4.2);
      const e = out * out * (3 - 2 * out);
      // (It swings from the shoulders, which stay outside.)
      a = Math.PI / 2 + Math.sin(f.t * 0.75) * 0.3;
      px = f.x + Math.cos(a) * 13;
      pz = -HALF_W - 6 - (1 - e) * 28 + Math.sin(a) * 13;
      on = Math.min(1, e * 3);
    } else {
      // (The play moves on: its way slides along with it, unhurried, so it still goes over where people are looking.)
      const slide = Math.min(1, dt * 0.45);
      f.x += (x - f.x) * slide;
      f.z += (Math.max(-15, Math.min(15, z)) - f.z) * slide;
      const s = -REACH + k * REACH * 2;
      px = f.x + Math.cos(f.a) * s; pz = f.z + Math.sin(f.a) * s;
      if (c.path === 'drift') a = f.n % 2 ? 0.14 : -0.1;
      else if (c.turn) a += f.t * c.turn;
      on = Math.min(1, Math.min(k, 1 - k) * 9);
    }
    const flap = c.flap ? 1 - c.flap[0] * (0.5 + 0.5 * Math.sin(this.u.uLwT.value * c.flap[1] * Math.PI * 2)) : 1;
    at.set(px, pz, Math.cos(a), Math.sin(a));
    how.set(1 / this.size[i][0], 1 / (this.size[i][1] * flap), on, c.tail ? c.tail[0] * Math.sin(this.u.uLwT.value * c.tail[1] * Math.PI * 2) : 0);
  }

  /** The next one's way: through where the lens looks now, so that whoever is watching sees it. */
  private launch(f: Flight, c: Caster, i: number, x: number, z: number): void {
    f.n++;
    const r = (k: number) => hash2(f.n * 3 + i, k, 91);
    const lx = Math.max(-HALF_L + 12, Math.min(HALF_L - 12, x));
    f.x = lx + (r(1) - 0.5) * 12;
    f.z = Math.max(-16, Math.min(16, z)) + (r(2) - 0.5) * 12;
    if (c.path === 'peek') { f.len = 13; f.a = 0; return; }
    if (c.path === 'circle') { f.len = 19; f.a = r(3) * Math.PI * 2; return; }
    f.len = (REACH * 2) / c.speed;
    // (Along the pitch or nearly, one way and then the other: the picture is wide.)
    const way = (f.n + i) % 2 ? 0 : Math.PI;
    f.a = c.path === 'drift' ? (i ? Math.PI : 0) + (r(4) - 0.5) * 0.3 : way + (r(4) - 0.5) * 0.7;
  }

  dispose(): void {
    this.cast.dispose();
    this.tile.dispose();
  }
}
