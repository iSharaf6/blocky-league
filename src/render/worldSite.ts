import type * as THREE from 'three';
import type { Rng } from '../core/rng';
import { HALF_L, HALF_W } from '../sim/constants';
import type { SkyMood, TimeOfDay } from './world';
import type { Burst, MoteSpec, Shape, WorldClock } from './worldKit';
import type { WeatherKind } from '../sim/weather';
import type { DecorAnchors } from './stadiumStyle';

/**
 * Where a WORLD may build (render/worlds.ts): the ground as it stands, whatever its size. The park pitch has no stands,
 * so a world comes right up behind the fans at the fence; a full bowl leaves it the sky over the roof, the eaves, the
 * strip behind the boards and all there is outside.
 */
export interface Side {
  /** Half its length along the pitch (m), its highest row or wall, its back wall, and its roof's front edge if it has one. */
  span: number;
  top: number;
  back: number;
  eaves: { y: number; at: number } | null;
}

export interface Site {
  level: number;
  far: Side | null;
  near: Side | null;
  left: Side | null;
  right: Side | null;
  /** Nothing of the ground's stands within `r` of here. */
  clear(x: number, z: number, r: number): boolean;
  /** Under the match lens, or just behind it: nothing over about 7 m stands here. */
  low(x: number, z: number): boolean;
  /** Points along the front edge of every roof (just under it, facing the pitch). */
  eaves(gap: number, fn: (x: number, y: number, z: number, rotY: number, i: number) => void): void;
  /** Points in the strip between the boards and the stands (never behind a goal's mouth). */
  verge(gap: number, fn: (x: number, z: number, rotY: number, i: number) => void): void;
  /** Rows of places on every side with no stand, a few metres behind the fans (`low`: under the match lens, keep it under 5 m). */
  belt(gap: number, rows: number, fn: (x: number, z: number, low: boolean, row: number) => void): void;
  /** `n` places in the rectangle, `gap` metres apart at least, clear of everything. */
  scatter(n: number, box: readonly [number, number, number, number], gap: number, fn: (x: number, z: number, i: number) => void): void;
}

export const BOARD_FAR = HALF_W + 3.2;
export const BOARD_END = HALF_L + 4.6;

export function siteOf(a: DecorAnchors, rng: Rng): Site {
  const { stepD, stepH, standZ } = a;
  const standX = a.standX ?? HALF_L + 6.2;
  const dome = a.level >= 5;
  const side = (s: { t1: number; t2: number; span: number } | null | undefined, roofed: boolean, front: number): Side | null => {
    if (!s) return null;
    const last = s.t2 > 0 ? 0.9 + s.t1 * stepH + 2.4 + (s.t2 - 1) * stepH * 1.25 : 0.9 + (s.t1 - 1) * stepH;
    const deep = s.t2 > 0 ? s.t1 * stepD + 1.7 + s.t2 * stepD * 1.05 + 0.6 : s.t1 * stepD + 0.65;
    const roof = last + 4;
    return { span: s.span, top: roofed ? roof + (dome ? 3.2 : 0.3) : last + 1.2, back: front + deep + (roofed ? 1.2 : 0), eaves: roofed ? { y: roof - 1, at: front - 0.9 } : null };
  };
  const far = side(a.far, true, standZ);
  const near = side(a.near, false, standZ);
  const left = side(a.left, !!a.left && a.left.t2 > 0, standX);
  const right = side(a.right, !!a.right && a.right.t2 > 0, standX);
  const fx = BOARD_END + 4.6, fz = BOARD_FAR + 4.4;
  const clear = (x: number, z: number, r: number): boolean => {
    const ax = Math.abs(x) - r, az = Math.abs(z) - r;
    if (ax < fx && az < fz) return false;
    if (dome && ax < 80 && z - r < 50 && z + r > -68) return false;
    if (far && ax < far.span + 2 && z + r > -(far.back + 2) && z < 0) return false;
    if (near && ax < near.span + 2 && z - r < near.back + 2 && z > 0) return false;
    if (left && az < left.span + 2 && x + r > -(left.back + 2) && x < 0) return false;
    if (right && az < right.span + 2 && x - r < right.back + 2 && x > 0) return false;
    // (The four masts, or the lamps a small ground stands round its touchlines at night.)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (Math.hypot(x - sx * (HALF_L + 13), z - sz * (HALF_W + 16)) < r + 2.4) return false;
    if (a.level < 3) for (const sz of [-1, 1]) for (const lx of [-38, 0, 38]) if (Math.hypot(x - lx, z - sz * (HALF_W + 7.2)) < r + 2.6) return false;
    for (const q of a.zones ?? []) if (Math.abs(x - q.x) < q.hx + 2 + r && Math.abs(z - q.z) < q.hz + 2 + r) return false;
    return true;
  };
  return {
    level: a.level, far, near, left, right, clear,
    low: (x, z) => z > 0 && z < 104 && Math.abs(x) < 78,
    eaves(gap, fn) {
      let i = 0;
      const run = (s: Side | null, put: (t: number, y: number, at: number) => void) => {
        if (!s?.eaves) return;
        const n = Math.max(1, Math.round((s.span * 2) / gap));
        for (let k = 0; k <= n; k++) put(-s.span + (k * s.span * 2) / n, s.eaves.y, s.eaves.at);
      };
      run(far, (t, y, at) => fn(t, y, -at + 0.3, 0, i++));
      run(left, (t, y, at) => fn(-at + 0.3, y, t, Math.PI / 2, i++));
      run(right, (t, y, at) => fn(at - 0.3, y, t, -Math.PI / 2, i++));
    },
    verge(gap, fn) {
      let i = 0;
      if (far && a.level >= 1) for (let x = -Math.min(far.span, HALF_L + 1); x <= Math.min(far.span, HALF_L + 1); x += gap * (0.8 + rng.next() * 0.4)) fn(x, -(BOARD_FAR + 1.15), 0, i++);
      for (const [s, sx] of [[left, -1], [right, 1]] as const) {
        if (!s) continue;
        for (const sz of [-1, 1]) for (let z = 15; z < HALF_W; z += gap * (0.8 + rng.next() * 0.4)) fn(sx * (BOARD_END + 0.85), sz * z, sx < 0 ? Math.PI / 2 : -Math.PI / 2, i++);
      }
    },
    belt(gap, rows, fn) {
      const run = (alongX: boolean, from: number, to: number, at: number, dir: number, low: boolean) => {
        // (One row is plenty where the lens stands over it.)
        for (let r = 0; r < (low ? 1 : rows); r++) for (let t = from + rng.next() * gap; t < to; t += gap * (0.75 + rng.next() * 0.5)) {
          const d = dir * (at + r * gap * 0.95 + rng.next() * 1.4);
          const x = alongX ? t : d, z = alongX ? d : t;
          if (clear(x, z, 0.8)) fn(x, z, low, r);
        }
      };
      const L = BOARD_FAR + 7, E = BOARD_END + 7;
      if (!far) run(true, -E, E, L, -1, false);
      else if (far.span < HALF_L) for (const s of [-1, 1]) run(true, s < 0 ? -E : far.span + 3, s < 0 ? -far.span - 3 : E, L, -1, false);
      if (!near) run(true, -E, E, L, 1, true);
      else if (near.span < HALF_L) for (const s of [-1, 1]) run(true, s < 0 ? -E : near.span + 3, s < 0 ? -near.span - 3 : E, L, 1, true);
      if (!left) run(false, -L, L, E, -1, false);
      if (!right) run(false, -L, L, E, 1, false);
    },
    scatter(n, box, gap, fn) {
      const at: number[] = [];
      let k = 0;
      for (let t = 0; t < n * 14 && k < n; t++) {
        const x = box[0] + rng.next() * (box[1] - box[0]);
        const z = box[2] + rng.next() * (box[3] - box[2]);
        if (!clear(x, z, gap * 0.5)) continue;
        let ok = true;
        for (let i = 0; i < at.length && ok; i += 2) if (Math.hypot(at[i] - x, at[i + 1] - z) < gap) ok = false;
        if (!ok) continue;
        at.push(x, z);
        fn(x, z, k++);
      }
    },
  };
}

// ------------------------------------------------------------------ what a world is

type Rgb = readonly [number, number, number];

/** A world at one time of day: its sky, and how bright its land, its lights and the ground's own things are in it. */
export interface WorldMood extends SkyMood {
  /** The land and all on it, and whatever shines (multipliers). */
  land: Rgb;
  glow: number;
  /** The sky's own things: its clouds darken with the day (left out: as they are). */
  heaven?: Rgb;
  /** The lawn, its lines, the stands and the fans, over their own colours at this time of day. */
  lawn: Rgb;
  line?: Rgb;
  stand?: Rgb;
}

/** Your club, for everything a world paints in its colours (never blue and red together: core/noStripeClash.ts). */
export interface WorldClub {
  shirt: number;
  shirt2: number;
  /** The crest as pixels, 26 x 30 hex colours, -1 clear (core/crest.ts). */
  crest: Int32Array;
}

/** The meshes a world is gathered into. */
export interface WorldParts {
  /** The land and all that stands still. */
  still: Shape;
  /** All that moves (render/worldKit.ts MO). */
  live: Shape;
  /** All that shines, moving or not. */
  glow: Shape;
  /** The sky's own things, clear of the haze. */
  sky: Shape;
  /** Light you see through, added to what is behind it. */
  beam: Shape;
}

export interface WorldShot { px: number; py: number; pz: number; tx: number; ty: number; tz: number; fov: number }

export interface WorldBuild {
  parts: WorldParts;
  site: Site;
  club: WorldClub;
  rng: Rng;
  clock: WorldClock;
  anchors: DecorAnchors;
  /** A mesh of the world's own (a whale, a rocket), drawn from the first frame and freed with it. */
  own<T extends THREE.Object3D>(o: T): T;
  free(x: { dispose(): void }): void;
  burst(b: Burst): Burst;
}

/** What a world does while the match is on: once a frame, and when you score at the goal at x `gx`. */
export interface WorldLife {
  update?(dt: number, t: number, party: number): void;
  goal?(gx: number): void;
  mood?(tod: TimeOfDay, glow: number): void;
}

/** What the ground has to say for itself (audio/sfx.ts groundSound): a world's answer to a goal, a walkout coming over. */
export type GroundSound = 'rocket' | 'whale' | 'cake' | 'volcano' | 'dragon' | 'fireworks' | 'jets' | 'fire' | 'land' | 'whoosh';

export interface WorldDef {
  sound: GroundSound;
  moods: { readonly [k in TimeOfDay]: WorldMood };
  motes: MoteSpec;
  /** The weather it lets in (the match's own is what is played in either way). */
  weather(kind: WeatherKind): WeatherKind;
  /** No stars over this one at night (left out: the ground's own shine). */
  starless?: boolean;
  build(w: WorldBuild): WorldLife;
  /** The opening shot, from outside, and the one its answer to your goal is watched from (s: into the shot). */
  arrive: WorldShot;
  goalShot(gx: number, s: number, out: WorldShot): void;
}
