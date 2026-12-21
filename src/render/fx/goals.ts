import { DIE, EMIT, F, FX_DIRT, FX_FIRE, FX_SMOKE, FX_SNOW, FxKit, pick, rand as r, type Show, type ShowFn } from './kit';
import { SH } from './shapes';

/**
 * GOAL EXPLOSIONS: each one its own little show, not a palette. A script runs every frame of its show with the
 * seconds before (a) and after (b) the frame, spawning props through the kit (render/fx/kit.ts) in the goal's
 * frame: u out of the goal towards the pitch (the goal line at u = 0, the net behind it), w across the mouth
 * (posts at +-3.8), y up (the bar at 2.6), all in real metres (the shop's little goal runs them at k = 0.36).
 *
 * Big set pieces stand in the u-y plane, side on to the broadcast gantry, so they read on a phone in the
 * second or two the wide shot holds after a goal (game/matchSession.ts GOAL_FX_WIDE_S). That shot shows about
 * 6 m above the goal line on a landscape phone (the HUD has the top), so each show's big moment happens below
 * ~5.5 m, out over the box, a little towards the lens (Show.cw); only rockets, rain and meteors come from higher.
 * Kid-safe throughout: cartoon bangs, nothing scary.
 */

export interface GoalShowDef {
  /** Seconds the script runs (its particles may linger a little past it). */
  dur: number;
  /** A characteristic moment, for the shop tile's still. */
  still: number;
  /** The shop stage's scale for a show that spreads wide or high (default ui/shopStage.ts STAGE_K). */
  stageK?: number;
  run: ShowFn;
}

const hit = (a: number, b: number, t: number): boolean => a < t && t <= b;
const pc = (s: Show, i: number): number => s.pal[((i % s.pal.length) + s.pal.length) % s.pal.length];
const TAU = Math.PI * 2;
const GRASS = [0x8fcb4c, 0x7dbb3f, 0xa8dc62, 0x6fa838] as const;
const DUST = [0xe9dfc4, 0xd9cfb2, 0xf2ead6] as const;
const ICE = [0xd6f3ff, 0xa8e4ff, 0xeaf8ff] as const;
const GOLD = [0xffd23a, 0xfff0b0, 0xffb300, 0xffffff] as const;
const WATER = [0x2f7be8, 0x5cc8f5, 0xa8e4ff, 0xffffff] as const;
const AUTUMN = [0xe8661a, 0xc7970f, 0xd8241a, 0x8a5a36, 0xffb35c] as const;
const SPARK = [0xffffff, 0xfff0b0, 0xffd23a, 0xff9a1f] as const;
// (Beat tables: module constants, so a script never allocates an array in the frame loop.)
const SIDES = [-1, 1] as const;
const CANNON_AT = [0.14, 0.52, 0.9] as const;
const POPCORN_CUES = [0.1, 0.45, 0.8] as const;
const COIN_CUES = [0, 0.3, 0.6, 0.9] as const;
const WHACKS = [0.35, 0.65] as const;
const JETS = [-3.6, -1.8, 0, 1.8, 3.6] as const;
const JET_CUES = [0, 0.9, 1.5] as const;
const ROCKETS: readonly (readonly [number, number, number])[] = [
  [0, -2, DIE.firework], [0.22, 2.4, DIE.ringwork], [0.45, -0.4, DIE.firework], [0.75, 3.2, DIE.willow], [1.05, -3, DIE.ringwork], [1.3, 0.8, DIE.firework],
];

/** Confetti flakes: flat, fluttering, tumbling. */
function flake(K: FxKit, u: number, y: number, w: number, vu: number, vy: number, vw: number, col: number, life = 2.4): void {
  const p = K.add(SH.cube, u, y, w, vu, vy, vw, 0.3, life, col);
  p.sy = 0.12; p.sz = 0.7;
  p.g = 7; p.drag = 1.4; p.term = 2.2; p.f |= F.SWAY; p.sw = 4;
  FxKit.tumble(p, 9);
}

/** A soft puff (dust, smoke, foam). */
function puff(K: FxKit, u: number, y: number, w: number, vu: number, vy: number, vw: number, size: number, life: number, col: number): void {
  const p = K.add(SH.blob, u, y, w, vu, vy, vw, size, life, col);
  p.f |= F.PUFF;
  p.drag = 2.2;
}

/** A flash of light: brief, and smaller than it sounds (additive light on a night sky reads big). */
function flash(K: FxKit, u: number, y: number, w: number, size: number, col = 0xffffff, life = 0.14): void {
  K.add(SH.glow, u, y, w, 0, 0, 0, size * 0.6, Math.min(life, 0.16), col);
}

/** A ring of dust rolling out over the grass from (u, w). */
function dustRing(K: FxKit, u: number, w: number, n: number, speed: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    puff(K, u + Math.cos(a), 0.4, w + Math.sin(a), Math.cos(a) * speed * r(0.8, 1.2), r(0.3, 1.5), Math.sin(a) * speed * r(0.8, 1.2), r(0.6, 1), r(0.7, 1), DUST[i % 3]);
  }
}

/** Sparks out of a point in every direction. */
function sparkBall(K: FxKit, u: number, y: number, w: number, n: number, speed: number, cols: readonly number[]): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, e = r(-0.4, 1.3), v = speed * r(0.5, 1);
    const p = K.add(SH.cube, u, y, w, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v, r(0.1, 0.18), r(0.3, 0.6), cols[i % cols.length]);
    p.g = 8; p.drag = 1.5; p.f |= F.TWINK;
  }
}

/** A fire bit rising and going to smoke. */
function fireBit(K: FxKit, u: number, y: number, w: number, vu: number, vy: number, vw: number, size: number, life: number): void {
  const p = K.add(SH.cube, u, y, w, vu, vy, vw, size, life, FX_FIRE[0]);
  p.f |= F.PUFF | F.AGE;
  p.pal = FX_FIRE;
  p.g = 6;
  p.drag = 1.3;
  FxKit.tumble(p, 4);
}

/** A firework rocket from (u, w) behind the goal: it climbs on a spark trail and bursts `die` way at ~`h` m. */
function rocket(K: FxKit, s: Show, u: number, w: number, die: number, h = 10, pal: readonly number[] = s.pal): void {
  const vy = r(17, 19);
  const g = 12;
  // Burst a little before the top of the climb, where it is still rising.
  const t = Math.min(vy / g - 0.15, Math.max(0.5, (vy - Math.sqrt(Math.max(0, vy * vy - 2 * g * h))) / g));
  const p = K.add(SH.rocket, u, 0.6, w, r(6, 10), vy, r(-1.5, 1.5), 0.9, t, 0xffffff);
  p.g = g; p.f |= F.AIM; p.emit = EMIT.sparks; p.er = 45; p.pal = pal; p.die = die;
  puff(K, u, 0.3, w, 0, 0.5, 0, 0.7, 0.5, 0xd6dde6);
  K.cue('whoosh');
}

/** Snow drifting down over the box. */
function snowfall(K: FxKit, n: number, h = 9): void {
  for (let i = 0; i < n; i++) {
    const p = K.add(SH.flake, r(-2, 9), r(h - 1, h + 1), r(-7, 7), r(-0.5, 0.5), -r(0.5, 1), r(-0.5, 0.5), r(0.3, 0.45), r(1.8, 2.4), FX_SNOW[i % 3]);
    p.f |= F.FACE | F.SWAY; p.sw = 1.5; p.g = 1; p.term = 1.3; p.wz = r(-2, 2);
  }
}

/** A jagged lightning bolt from the sky to (u, 0, w), `big` 1 for the main strike. */
function bolt(K: FxKit, s: Show, u: number, w: number, big: number): void {
  const top = 14;
  let pu = u + r(-1.5, 1.5), py = top, pw = w + r(-0.6, 0.6);
  const n = 8;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const nu = i === n ? u : u + (pu - u) * 0.3 + r(-1.3, 1.3) * (1 - k);
    const ny = top * (1 - k);
    const nw = i === n ? w : w + r(-0.5, 0.5) * (1 - k);
    K.beamTo(pu, py, pw, nu, ny, nw, 0.4 * big + 0.12, 0.3, 0xffffff);
    K.beamTo(pu, py, pw, nu, ny, nw, 1.1 * big + 0.3, 0.22, pc(s, 0));
    // A fork or two off the upper half.
    if ((i === 2 || i === 4) && big > 0.6) {
      let bu = nu, by = ny, bww = nw;
      const side = Math.random() < 0.5 ? -1 : 1;
      for (let j = 0; j < 3; j++) {
        const cu = bu + side * r(0.8, 1.6), cy = by - r(1, 1.8), cw = bww + r(-0.4, 0.4);
        K.beamTo(bu, by, bww, cu, cy, cw, 0.18, 0.22, 0xffffff);
        bu = cu; by = cy; bww = cw;
      }
    }
    pu = nu; py = ny; pw = nw;
  }
  // The strike: a flash, a scorch mark, a ring of light, sparks, dust and smoke.
  flash(K, u, 1.2, w, 6 * big + 2, 0xffffff, 0.22);
  const scorch = K.add(SH.disc, u, 0, w, 0, 0, 0, 3.6 * big + 1, 2.2, 0x2a2a30);
  scorch.f |= F.FLAT | F.POP | F.KEEP; scorch.y = 0.03 * s.k;
  const ring = K.add(SH.ring, u, 0.05, w, 0, 0, 0, 1.5, 0.5, pc(s, 1));
  ring.f |= F.FLAT; ring.gs = 22 * big * s.k;
  sparkBall(K, u, 0.4, w, Math.round(36 * big), 10, [0xffffff, pc(s, 0), pc(s, 1)]);
  for (let i = 0; i < 4; i++) puff(K, u + r(-1, 1), 0.5, w + r(-1, 1), r(-2, 2), r(1, 3), r(-2, 2), r(0.6, 1), r(0.7, 1), FX_SMOKE[i % 3]);
  K.cue('crack');
}

// ------------------------------------------------------------------ Club Pass award shows' tables and helpers

/**
 * A whisker of growth for a prop that hands over to its next pose (a domino standing, then toppling, then
 * lying; a saucer hovering, then zipping off): with any growth it goes the instant its time is up rather than
 * shrinking away first (FxKit.draw), so the next one takes over in the same frame without a blink.
 */
const HOLD = 1e-4;

/** UFO ABDUCTION: where the saucer hovers (u, y), when it zips off, and its getaway (speed along u, up, lift). */
const UFO_U = 1.4, UFO_Y = 4.3, UFO_GO = 1.95, UFO_ZU = 9, UFO_ZY = 5, UFO_ZG = 26;
const UFO_SPIN = 2.6;

/** DOMINO RUN: how many, how tall, when the ball tips the first, the beat between them, a topple (it rides on the next one down, so a topple outlasts the beat) and the end. */
const DOM_N = 11, DOM_H = 2, DOM_T0 = 0.55, DOM_STEP = 0.1, DOM_FALL = 0.34, DOM_END = 2.95;
/** The run: a wave out of the goal mouth over the box (u, w, then its unit heading du, dw), lens on +w. */
const DOM = new Float32Array(DOM_N * 4);
/** A toppled domino's lean (rad from upright): resting on the next one's back, its thickness across the gap. */
const DOM_LEAN = layDominoes();

function layDominoes(): number {
  const steps = 1600;
  const at = (i: number, out: Float32Array, o: number): void => {
    const u = 1 + (8 * i) / steps;
    const ph = ((u - 1) * Math.PI) / 8;
    const du = 1, dw = 2.4 * (Math.PI / 8) * Math.cos(ph), l = Math.hypot(du, dw);
    out[o] = u; out[o + 1] = 2.4 * Math.sin(ph); out[o + 2] = du / l; out[o + 3] = dw / l;
  };
  const a = new Float32Array(4), b = new Float32Array(4);
  let len = 0;
  for (let i = 1; i <= steps; i++) {
    at(i - 1, a, 0); at(i, b, 0);
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const gap = len / (DOM_N - 1);
  let run = 0, k = 0;
  for (let i = 0; i <= steps && k < DOM_N; i++) {
    if (i > 0) {
      at(i - 1, a, 0); at(i, b, 0);
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    if (run >= k * gap - 1e-6 || i === steps) at(i, DOM, 4 * k++);
  }
  return Math.acos(Math.min(1, (DOM_H * 2) / 11 / gap));
}

/** JACK IN THE BOX: the box's stripes, bottom to top (palette slots: no blue in them). */
const JACK_STRIPES = [3, 1, 0, 1] as const;

/** PAPER PLANES: the volleys out of the net. */
const PLANE_VOLLEYS = [0, 0.3, 0.6] as const;

/** BEANSTALK: stalk segments. */
const STALK_N = 16;

/**
 * WHALE BREACH: the leap, from under the grass behind the goal (where the boards leave room) over the bar into
 * the box: start, landing u, the depth it rises from and dives back to, flight time, gravity. The nose meets
 * the grass again at WH_IN.
 */
const WH_U0 = -3.4, WH_U1 = 5, WH_Y0 = -2.2, WH_T = 2.25, WH_G = 10, WH_IN = 1.78;
const WH_VU = (WH_U1 - WH_U0) / WH_T, WH_VY = (WH_G * WH_T) / 2;

/** GHOST PARADE: how many. */
const GHOST_N = 10;

/** A pool of water on the grass at (u, w) for `life` s (WHALE BREACH). */
function pond(K: FxKit, u: number, w: number, life: number): void {
  const p = K.add(SH.disc, u, 0.03, w, 0, 0, 0, 3.4, life, WATER[0]);
  p.f |= F.FLAT | F.POP | F.KEEP;
  const rim = K.add(SH.ring, u, 0.04, w, 0, 0, 0, 3.6, life, WATER[2]);
  rim.f |= F.FLAT | F.POP | F.KEEP;
}

/** Water bursting up out of a pool at (u, w): rings rolling out, drops falling back, foam. */
function splash(K: FxKit, s: Show, u: number, w: number, big: number): void {
  for (let i = 0; i < 2; i++) {
    const p = K.add(SH.ring, u, 0.06, w, 0, 0, 0, 2.4, 0.7 + i * 0.2, i ? WATER[2] : 0xffffff);
    p.f |= F.FLAT; p.gs = (12 - i * 4) * big * s.k; p.delay = i * 0.12;
  }
  for (let i = 0; i < 28 * big; i++) {
    const ang = Math.random() * TAU, v = r(1, 4) * big;
    const p = K.add(SH.blob, u + Math.cos(ang) * 0.8, 0.3, w + Math.sin(ang) * 0.8, Math.cos(ang) * v, r(4, 8) * big, Math.sin(ang) * v, r(0.3, 0.55), r(1, 1.6), WATER[i % 4]);
    p.g = 14; p.b = 0; p.f |= F.LAND;
  }
  for (let i = 0; i < 8; i++) puff(K, u + r(-1, 1), 0.4, w + r(-1, 1), r(-1.5, 1.5), r(1, 2.5), r(-1.5, 1.5), r(0.8, 1.2), r(0.6, 0.9), i % 2 ? 0xffffff : WATER[3]);
}

/** 0 to 1 as `t` goes from `a` to `b`, easing in and out. */
const ease = (a: number, b: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** The same, shooting a little past 1 and settling back (something heavy bursting up). */
const burst = (a: number, b: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
};

/**
 * T REX: its beats: up out of the ground (REX_UP), the head back, the ROAR, the jaws snapping shut, a foot stamping
 * down (REX_STAMP), and back under (REX_DOWN). One voxel of it is REX_V m; it stands REX_U behind the goal, where the
 * net and the boards leave it room, its heading turned a little to the lens.
 */
const REX_V = 0.3, REX_U = -3.7, REX_UP = 0.4, REX_ROAR = 0.62, REX_SHUT = 1.34, REX_LIFT = 1.36, REX_STAMP = 1.58, REX_DOWN = 1.95, REX_END = 2.4;
/** Where the creature being posed stands and which way it faces (scratch: limb()). */
const RIG = { u: 0, w: 0, du: 1, dw: 0 };

/**
 * One part of the creature at RIG: its joint `f` m ahead of where it stands, `y` up and `side` across, pitched
 * `pitch` (nose down) and turned `yaw` off its heading. `size` as the shape is built (its longest side).
 */
function limb(K: FxKit, shape: (typeof SH)[keyof typeof SH], f: number, y: number, side: number, pitch: number, size: number, yaw = 0): void {
  const p = K.pose(shape, RIG.u + RIG.du * f - RIG.dw * side, y, RIG.w + RIG.dw * f + RIG.du * side, size);
  K.aim(p, RIG.du, 0, RIG.dw);
  p.rx = pitch;
  p.ry += yaw;
}

/** The T REX at `t` s into its show: every joint, posed. Where its mouth is, and which way it points, goes into REX_MOUTH. */
const REX_MOUTH = { u: 0, y: 0, w: 0, du: 1, dy: 0, dw: 0 };
function poseRex(K: FxKit, t: number): void {
  const V = REX_V;
  // Up from under the ground, and down again.
  const root = -8.6 * (1 - burst(0.02, REX_UP, t)) - 9 * ease(REX_DOWN, REX_END, t);
  const roar = ease(REX_ROAR - 0.04, REX_ROAR + 0.08, t) * (1 - ease(REX_SHUT - 0.12, REX_SHUT, t));
  const back = ease(REX_UP, REX_ROAR - 0.04, t) * (1 - ease(REX_ROAR - 0.04, REX_ROAR + 0.1, t));
  const stamp = ease(REX_LIFT, REX_STAMP - 0.06, t) * (1 - ease(REX_STAMP - 0.06, REX_STAMP, t));
  const thud = t > REX_STAMP ? Math.exp(-(t - REX_STAMP) * 9) : 0;
  const shake = roar * Math.sin(t * 71);
  // The body leans back for a breath, then into the roar.
  const lean = 0.04 - 0.26 * back + 0.12 * roar - 0.16 * stamp + 0.14 * thud + shake * 0.015;
  const hipY = root + 8.2 * V - 0.25 * thud;
  const c = Math.cos(lean), sn = Math.sin(lean);
  limb(K, SH.rexbody, 0, hipY, 0, lean, 18 * V);
  limb(K, SH.rextail, -3.4 * V * c - 1.2 * V * sn, hipY - 1.2 * V * c + 3.4 * V * sn, 0, lean * 0.4 + 0.08, 18 * V, Math.sin(t * 4.2) * 0.3 + shake * 0.03);
  // Legs: planted, the one by the lens lifting for the stamp.
  limb(K, SH.rexleg, 0, root + 9 * V, 3.3 * V, 0, 11 * V);
  limb(K, SH.rexleg, 0.5 * V, root + 9 * V + stamp * 1.6, -3.3 * V, -0.5 * stamp, 11 * V);
  // The head on its neck: thrown back for the breath, out and up for the roar, shaking.
  const nf = 4.6 * V, ny = 11 * V;
  const hf = nf * c + ny * sn + roar * 0.35, hy = hipY + ny * c - nf * sn;
  const nod = 0.1 - 0.45 * back - 0.4 * roar + 0.25 * thud + shake * 0.035;
  const turn = shake * 0.05 + Math.sin(t * 2.3) * 0.08 * (1 - roar);
  limb(K, SH.rexhead, hf, hy, 0, nod, 14 * V, turn);
  // The jaw hangs off the back of the skull (1 cell ahead of the neck joint, 3 below it).
  const jf = 0.4 * V, jy = -3 * V;
  const cn = Math.cos(nod), sd = Math.sin(nod);
  limb(K, SH.rexjaw, hf + jf * cn + jy * sd, hy + jy * cn - jf * sd, 0, nod + 0.06 + roar * (0.95 + shake * 0.06) + back * 0.12, 12 * V, turn);
  const m = 9 * V;
  REX_MOUTH.u = RIG.u + RIG.du * (hf + m * cn); REX_MOUTH.w = RIG.w + RIG.dw * (hf + m * cn); REX_MOUTH.y = hy - m * sd - 3.5 * V;
  REX_MOUTH.du = RIG.du * cn; REX_MOUTH.dw = RIG.dw * cn; REX_MOUTH.dy = -sd - 0.2;
}

/** Earth and turf thrown up from (u, w). */
function turf(K: FxKit, u: number, w: number, n: number, up: number, out: number): void {
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * TAU, v = out * r(0.3, 1);
    const p = K.add(SH.cube, u + Math.cos(ang) * 0.8, 0.1, w + Math.sin(ang) * 0.8, Math.cos(ang) * v, up * r(0.55, 1), Math.sin(ang) * v, r(0.22, 0.5), r(1, 1.5), i % 3 ? FX_DIRT[i % 3] : GRASS[i % 4]);
    p.g = 14; p.b = 0.25;
    FxKit.tumble(p, 9);
  }
}

/**
 * KRAKEN: its arms: where each comes up (u, w for a lens on +w), its heading (du, dw), how long (m), how thick, when it
 * bursts out, and whether it goes for the goal (1) or waves about (0: armAt() says where those stand).
 */
const ARMS = new Float32Array([
  2.3, -2.7, -1, 0.05, 1, 1.05, 0.06, 1,
  2.7, 0.1, -1, -0.05, 1.08, 1.15, 0, 1,
  2.3, 2.8, -1, -0.1, 1, 1.05, 0.12, 1,
  0.3, 5.4, -0.12, -1, 0.95, 1, 0.2, 1,
  0.3, -5.4, -0.12, 1, 0.95, 1, 0.16, 1,
  0, 0, 0.8, -0.6, 0.86, 0.9, 0.24, 0,
  0, 0, 0.9, 0.44, 0.66, 0.78, 0.3, 0,
]);
const ARM_N = 7, ARM_SEG = 13;
/** An arm's poses: its angle off the upright (towards its heading) at its foot, a third, two thirds up and its tip. */
const ARM_UP = [0.05, -0.22, 0.12, -2.5] as const;
const ARM_BACK = [-0.05, -0.5, -0.7, -2.2] as const;
const ARM_GRIP = [0.04, 0.92, 2.05, 2.9] as const;
/** The kraken's beats: arms drawn back, over the bar, the slam, letting go, gone. */
const KR_BACK = 0.78, KR_OVER = 1, KR_SLAM = 1.2, KR_SINK = 2.1, KR_END = 2.75;

/** Where its head comes up. */
const KR_U = 5;
const headW = (s: Show): number => s.cw * (s.endOn ? 0.8 : 1.9);
/**
 * Where arm `i` comes up (u, w). The two that wave stand beside its head as the lens sees it, clear of its face: both
 * out on the pitch side, or one each side when the lens looks down the pitch at the goal.
 */
const ARM_AT = { u: 0, w: 0 };
function armAt(s: Show, i: number): void {
  if (i < 5) {
    ARM_AT.u = ARMS[i * 8];
    ARM_AT.w = ARMS[i * 8 + 1] * s.cw;
    return;
  }
  const c = Math.abs(s.lw), a = -s.lu * s.cw;
  const side = i === 6 && s.endOn ? -2.9 : 2.8, near = i === 5 ? -1.6 : s.endOn ? -0.6 : 0.8;
  ARM_AT.u = KR_U + c * side + s.lu * near;
  ARM_AT.w = headW(s) + a * side + s.lw * near;
}

/** Arm `i` of the KRAKEN, `t` s in: a chain of lengths, each leaning on from the one below. */
function poseArm(K: FxKit, s: Show, i: number, t: number): void {
  const o = i * 8;
  const grab = ARMS[o + 7] > 0;
  const from = ARMS[o + 6];
  if (t < from) return;
  armAt(s, i);
  let u = ARM_AT.u, w = ARM_AT.w;
  const du = ARMS[o + 2], dw = ARMS[o + 3] * s.cw, long = ARMS[o + 4], thick = ARMS[o + 5];
  const up = burst(from, from + 0.42, t);
  const back = grab ? ease(KR_BACK - 0.22, KR_BACK, t) : 0;
  const grip = grab ? ease(KR_OVER - 0.12, KR_SLAM, t + (i % 3) * 0.03) : 0;
  const sink = ease(KR_SINK, KR_END, t);
  // (Gripping, it heaves: three pulls down on the goal.)
  const heave = grip * Math.max(0, Math.sin((t - KR_SLAM) * 10)) * 0.16 * (1 - sink);
  let y = -7.6 * long * (1 - up) - 6 * sink - heave * 0.6;
  for (let j = 0; j < ARM_SEG; j++) {
    const h = j / (ARM_SEG - 1);
    const x = Math.min(2.999, h * 3), q = Math.floor(x), f0 = x - q, f = f0 * f0 * (3 - 2 * f0);
    const a0 = ARM_UP[q] + (ARM_UP[q + 1] - ARM_UP[q]) * f;
    const a1 = ARM_BACK[q] + (ARM_BACK[q + 1] - ARM_BACK[q]) * f;
    const a2 = ARM_GRIP[q] + (ARM_GRIP[q + 1] - ARM_GRIP[q]) * f;
    const calm = a0 + (a1 - a0) * back;
    const th = calm + (a2 - calm) * grip + heave * h + Math.sin(t * 5.5 - h * 4.5 + i * 1.7) * 0.24 * h * (1 - grip * 0.75);
    const ds = 0.78 * long * (1 - 0.62 * h);
    const sn = Math.sin(th), c = Math.cos(th);
    const mu = u + du * sn * ds * 0.5, my = y + c * ds * 0.5, mw = w + dw * sn * ds * 0.5;
    if (my > -0.6) {
      const size = 1.3 * thick * (1 - 0.68 * h);
      const p = K.pose(SH.tentacle, mu, my, mw, size);
      K.aim(p, du, 0, dw);
      p.rx = th;
      p.sy = (ds * 1.3) / (size * (5 / 6));
    }
    u += du * sn * ds; y += c * ds; w += dw * sn * ds;
  }
}

/** Drops flung off something wet at (u, y, w). */
function spray(K: FxKit, u: number, y: number, w: number, n: number, out: number, up: number): void {
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * TAU, v = out * r(0.3, 1);
    const p = K.add(SH.blob, u, y, w, Math.cos(ang) * v, up * r(0.4, 1), Math.sin(ang) * v, r(0.22, 0.42), r(0.7, 1.1), WATER[i % 4]);
    p.g = 14; p.b = 0; p.f |= F.LAND;
  }
}

/** CANDY RAIN: when the globe goes, and the giant lollipops that drop out of the sky and stick in the grass (u, w, size, when they land). */
const GUM_POP = 0.78;
const LOLLIES = [
  [4.2, 2.6, 2.9, 1.2], [6.2, -0.8, 2.6, 1.34], [3.6, -2.6, 2.3, 1.5], [8.1, 1.8, 2.7, 1.62], [5.8, -4, 2.2, 1.8], [7.4, 4.2, 2.3, 1.95],
] as const;
const CHUTE_CUES = [0.24, 0.42] as const;

// ------------------------------------------------------------------ the shows

export const GOAL_SHOWS: { readonly [id: string]: GoalShowDef } = {
  /** SHOCKWAVE: a ring of force rolls out over the grass, dust and turf thrown up behind it. */
  shockwave: {
    dur: 1.6, still: 0.32, run(K, s, a, b) {
      const w = s.bw * 0.5;
      const wave = (big: number) => {
        for (let i = 0; i < 2; i++) {
          const p = K.add(SH.ring, 1, 0.05, w, 0, 0, 0, 2, 0.75 + i * 0.15, i ? pc(s, 0) : 0xffffff);
          p.f |= F.FLAT; p.gs = (34 - i * 10) * big * s.k; p.delay = i * 0.1;
        }
        const v = K.add(SH.ring, 1, 2, w, 0, 0, 0, 1.5, 0.45, pc(s, 1));
        v.f |= F.FACE; v.gs = 30 * big * s.k;
        dustRing(K, 1, w, Math.round(34 * big), 16 * big);
        for (let i = 0; i < 30 * big; i++) {
          const ang = Math.random() * TAU, sp = r(3, 8);
          const p = K.add(SH.cube, 1 + Math.cos(ang) * 2, 0.2, w + Math.sin(ang) * 2, Math.cos(ang) * sp, r(5, 10), Math.sin(ang) * sp, r(0.18, 0.3), r(0.9, 1.3), GRASS[i % 4]);
          p.g = 14; p.b = 0.3;
          FxKit.tumble(p, 10);
        }
        flash(K, 1, 1, w, 4 * big, pc(s, 0));
        K.cue('boom');
      };
      if (hit(a, b, 0)) wave(1);
      if (hit(a, b, 0.42)) wave(0.6);
    },
  },

  /** BALLOON PARTY: a bunch of voxel balloons let go from the goal mouth; a few pop on the way up. */
  balloons: {
    dur: 3.2, still: 1.1, run(K, s, a, b) {
      if (!hit(a, b, 0)) return;
      for (let i = 0; i < 22; i++) {
        const big = i < 3;
        const p = K.add(SH.balloon, r(-0.5, 1.5), big ? 1.6 : r(0.5, 2.2), big ? (i - 1) * 1.6 : r(-3.4, 3.4), r(0.3, 1.6), r(1, 2.5), r(-0.6, 0.6),
          big ? 2.2 : r(1, 1.3), big ? 3.2 : r(1.3, 3.2), pc(s, i));
        p.g = -1.7; p.drag = 0.6; p.f |= F.POP | F.SWAY | F.WOB; p.sw = 1.5; p.wob = 0.25; p.die = DIE.pop;
        p.delay = i * 0.025; p.ry = r(0, TAU); p.wy = r(-0.8, 0.8);
      }
      for (let i = 0; i < 40; i++) flake(K, r(-0.5, 1), r(0.5, 2.4), r(-3.6, 3.6), r(2, 6), r(4, 9), r(-3, 3), pc(s, i + 1));
      K.cue('pop');
    },
  },

  /** CONFETTI CANNONS: two cannons pop up by the posts and blast three rounds of confetti and streamers. */
  confetti: {
    dur: 2.8, still: 0.62, run(K, s, a, b) {
      if (hit(a, b, 0)) {
        for (const sd of SIDES) {
          const c = K.add(SH.cannon, 0.9, 0.7, sd * 4.6, 0, 0, 0, 1.6, 2.6, 0xffffff);
          c.f |= F.POP | F.KEEP;
          K.aim(c, 0.55, 0.8, -sd * 0.28);
        }
      }
      for (const t of CANNON_AT) {
        if (!hit(a, b, t)) continue;
        for (const sd of SIDES) {
          const du = 0.55, dy = 0.8, dw = -sd * 0.28;
          const mu = 0.9 + du * 1.1, my = 0.7 + dy * 1.1, mw = sd * 4.6 + dw * 1.1;
          for (let i = 0; i < 46; i++) {
            const v = r(11, 19);
            flake(K, mu, my, mw, du * v + r(-2.5, 2.5), dy * v + r(-2.5, 2.5), dw * v + r(-2.5, 2.5), pc(s, i), r(2, 2.8));
          }
          for (let i = 0; i < 5; i++) {
            const v = r(10, 15);
            const p = K.add(SH.cube, mu, my, mw, du * v + r(-2, 2), dy * v, dw * v + r(-2, 2), 0.5, r(2, 2.6), pc(s, i + 2));
            p.sx = 0.16; p.sy = 0.05; p.sz = 2.6;
            p.g = 6; p.drag = 1.2; p.term = 2.6; p.f |= F.SWAY; p.sw = 3;
            p.wx = r(4, 8); p.wy = r(-3, 3);
          }
          for (let i = 0; i < 4; i++) puff(K, mu, my, mw, du * 3 + r(-1, 1), dy * 3, dw * 3 + r(-1, 1), r(0.6, 0.9), 0.5, 0xf4f4ea);
        }
        K.cue('pop');
      }
    },
  },

  /** POPCORN: a striped bucket pops up in the goal mouth and the kernels go off, bouncing all over the box. */
  popcorn: {
    dur: 2.9, still: 0.95, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        const bucket = K.add(SH.bucket, 0.9, 0, s.bw * 0.3, 0, 0, 0, 2.6, 2.8, 0xffffff);
        bucket.f |= F.POP | F.KEEP | F.WOB; bucket.wob = 0.07;
      }
      for (const t of POPCORN_CUES) if (hit(a, b, t)) K.cue('pop');
      const rate = b < 1.6 ? 120 * Math.sin((b / 1.6) * Math.PI) : 0;
      const n = K.rate(s, 0, rate, dt);
      for (let i = 0; i < n; i++) {
        const top = Math.random() < 0.55;
        const u = top ? 0.9 + r(-0.5, 0.5) : r(-1.6, 0);
        const y = top ? 2.5 : r(0.4, 2.4);
        const w = top ? s.bw * 0.3 + r(-0.6, 0.6) : r(-3.6, 3.6);
        const p = K.add(SH.kernel, u, y, w, r(1, 6), r(6, 11), r(-3.5, 3.5), r(0.42, 0.6), r(2, 2.8), 0xffffff);
        p.g = 14; p.b = 0.45; p.f |= F.POP;
        FxKit.tumble(p, 9);
        if (Math.random() < 0.5) puff(K, u, y, w, 0, 0.6, 0, 0.4, 0.25, 0xffffff);
      }
    },
  },

  /** GOLD RUSH: a geyser of spinning gold coins out of the net, raining down and clinking over the box. */
  gold: {
    dur: 2.6, still: 0.75, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        flash(K, 0.5, 1.2, 0, 5, 0xffd23a, 0.25);
        for (let i = 0; i < 30; i++) {
          const ang = Math.random() * TAU, v = r(4, 9);
          const p = K.add(SH.sparkle, 0.5, 1.2, 0, Math.cos(ang) * v, r(2, 8), Math.sin(ang) * v, r(0.35, 0.55), r(0.5, 0.9), 0xfff0b0);
          p.f |= F.FACE | F.TWINK; p.drag = 2;
        }
      }
      for (const t of COIN_CUES) if (hit(a, b, t)) K.cue('coin');
      const n = K.rate(s, 0, b < 1.1 ? 85 : 0, dt);
      for (let i = 0; i < n; i++) {
        const p = K.add(SH.coin, r(-0.5, 0.8), r(0.3, 1.2), r(-3, 3), r(1, 6), r(9, 15), r(-4, 4), r(0.5, 0.65), r(2.2, 2.9), 0xffffff);
        p.g = 14; p.b = 0.35; p.wy = r(8, 14) * (Math.random() < 0.5 ? -1 : 1); p.wx = r(-2, 2); p.rx = r(0, TAU);
        if (Math.random() < 0.12) { p.emit = EMIT.glint; p.er = 4; p.pal = GOLD; }
      }
    },
  },

  /** FROSTBITE: the goal mouth freezes into a wall of ice, icicles on the bar, then it all shatters. */
  ice: {
    dur: 2.6, still: 0.7, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        for (let c = 0; c < 9; c++) for (let row = 0; row < 3; row++) {
          const d = c * 0.03 + row * 0.04;
          const p = K.add(SH.cube, 0.25, 0.43 + row * 0.86, -3.44 + c * 0.86, 0, 0, 0, 0.84, 1.05 - d, ICE[(c + row) % 3]);
          p.f |= F.POP | F.KEEP; p.delay = d; p.die = DIE.shatter;
          p.ry = r(-0.08, 0.08);
        }
        for (let c = 0; c < 9; c++) {
          const p = K.add(SH.shard, 0.25, 2.2, -3.44 + c * 0.86, 0, 0, 0, r(0.8, 1.2), 1.05, 0xeaf8ff);
          p.rx = Math.PI; p.f |= F.POP | F.KEEP; p.delay = 0.3 + c * 0.02; p.die = DIE.shatter;
        }
        for (let i = 0; i < 18; i++) puff(K, r(-0.5, 1.5), 0.3, r(-4, 4), r(0, 2), r(0.2, 0.8), r(-1, 1), r(0.8, 1.2), r(0.9, 1.2), 0xeaf6ff);
        K.cue('whoosh');
      }
      if (hit(a, b, 1.06)) {
        flash(K, 0.6, 1.3, 0, 6, 0xeaf8ff, 0.2);
        for (let i = 0; i < 40; i++) {
          const p = K.add(SH.flake, r(0, 1), r(0.5, 2.5), r(-3.8, 3.8), r(1, 6), r(1, 5), r(-3, 3), r(0.3, 0.45), r(1.4, 2), FX_SNOW[i % 3]);
          p.f |= F.FACE | F.SWAY; p.sw = 2; p.g = 3; p.drag = 1.5; p.term = 1.4; p.wz = r(-3, 3);
        }
        K.cue('crack');
      }
      if (b > 1.1) snowfall(K, K.rate(s, 0, 30, dt), 8);
    },
  },

  /** PINATA: a paper star swings over the goal, takes two whacks and bursts into sweets. */
  pinata: {
    dur: 2.6, still: 0.5, run(K, s, a, b, dt) {
      const u = 3, y = 4.3, w0 = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const p = K.add(SH.pinata, u, y, w0, 0, 0, 0, 2.6, 0.95, 0xffffff);
        p.f |= F.FACE | F.POP | F.KEEP | F.WOB; p.wob = 0.35; p.die = DIE.candy; p.pal = s.pal;
        const str = K.add(SH.cube, u, y + 4.6, w0, 0, 0, 0, 0.07, 0.95, 0xf4f4ea);
        str.sy = 100; str.f |= F.KEEP;
      }
      for (const t of WHACKS) {
        if (!hit(a, b, t)) continue;
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * TAU;
          const p = K.add(SH.star, u, y, w0, Math.cos(ang) * 5, Math.sin(ang) * 5, 0, 0.45, 0.35, 0xffffff);
          p.f |= F.FACE; p.drag = 3;
        }
        K.cue('pop');
      }
      if (hit(a, b, 0.95)) flash(K, u, y, w0, 4, pc(s, 0));
      if (b > 1 && b < 2) {
        const n = K.rate(s, 0, 24, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.candy, r(-1, 5), r(10, 12), r(-5, 5), 0, -2, 0, 0.5, 2, pc(s, i + (b * 10 | 0)));
          p.g = 10; p.b = 0.4;
          FxKit.tumble(p, 6);
        }
      }
    },
  },

  /** INFERNO: stage pyro, flame jets along the goal line going off in waves. */
  fire: {
    dur: 2.4, still: 0.42, run(K, s, a, b, dt) {
      const jets = JETS;
      if (hit(a, b, 0)) {
        for (const w of jets) {
          const n = K.add(SH.cube, 0.6, 0.15, w, 0, 0, 0, 0.6, 2.3, 0x3a3a42);
          n.sy = 0.5; n.f |= F.POP | F.KEEP;
        }
      }
      for (const t of JET_CUES) if (hit(a, b, t)) K.cue('whoosh');
      for (let j = 0; j < jets.length; j++) {
        const lag = Math.abs(j - 2) * 0.12;
        const on = (b > lag && b < lag + 0.4) || (b > 0.9 && b < 1.35) || (b > 1.5 && b < 1.8);
        const n = K.rate(s, j, on ? 95 : 0, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.cube, 0.6 + r(-0.12, 0.12), 0.3, jets[j] + r(-0.12, 0.12), r(-0.5, 0.5), r(16, 21), r(-0.5, 0.5), r(0.3, 0.48), r(0.45, 0.62), FX_FIRE[0]);
          p.f |= F.AGE; p.pal = FX_FIRE; p.g = 12; p.drag = 0.8;
          FxKit.tumble(p, 5);
        }
      }
      if (b > 0.3) {
        const n = K.rate(s, 6, b < 2.2 ? 22 : 0, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.cube, r(0, 2), r(0.5, 4), r(-4, 4), r(-0.5, 0.5), r(1, 3), r(-0.5, 0.5), r(0.08, 0.14), r(0.8, 1.3), pick(FX_FIRE));
          p.g = -0.6; p.f |= F.TWINK | F.SWAY; p.sw = 2;
        }
      }
      if (hit(a, b, 1.9)) for (let i = 0; i < 10; i++) puff(K, r(0, 1.5), r(4, 7), r(-4, 4), 0, r(0.5, 1.2), 0, r(1.4, 2), 1.2, FX_SMOKE[i % 3]);
    },
  },

  /** RAINBOW: a voxel rainbow arches out of the goal over the box, cloud to cloud, then dissolves into sparkles. */
  rainbow: {
    dur: 3, still: 1.15, stageK: 0.24, run(K, s, a, b) {
      if (!hit(a, b, 0)) return;
      // Side on to the lens: out of the goal over the box from the gantry; across the mouth seen end on.
      const cu = s.endOn ? 1.5 : 6, R = 5.6, cw = s.endOn ? 0 : s.cw * 1.5;
      const at = (along: number, y: number, off: number, out: [number, number, number]): [number, number, number] => {
        out[0] = s.endOn ? cu + off : cu + along;
        out[1] = y;
        out[2] = s.endOn ? cw + along : cw + off;
        return out;
      };
      const q: [number, number, number] = [0, 0, 0];
      for (let band = 0; band < 6; band++) {
        const rr = R - band * 0.5;
        const n = Math.ceil((Math.PI * rr) / 0.46);
        for (let i = 0; i <= n; i++) {
          const th = Math.PI * (1 - i / n);
          const from = i / n;
          const delay = from * 0.6 + band * 0.02;
          const die = 1.9 + from * 0.5;
          at(Math.cos(th) * rr, Math.sin(th) * rr + 0.3, 0, q);
          const p = K.add(SH.cube, q[0], q[1], q[2], 0, 0, 0, 0.56, die - delay, pc(s, band));
          p.f |= F.POP; p.delay = delay;
          if (i % 4 === 0) p.die = DIE.sparkle;
        }
      }
      for (const e of [-1, 1]) {
        at(e * (R - 1.2), 1, 0, q);
        const c = K.add(SH.cloud, q[0], q[1], q[2], 0, 0, 0, 3.4, 2.5, 0xffffff);
        c.f |= F.POP | F.KEEP; c.delay = e > 0 ? 0.55 : 0;
        if (s.endOn) c.ry = Math.PI / 2;
      }
      for (let i = 0; i < 24; i++) {
        const th = Math.random() * Math.PI, rr = r(3.2, 6.2);
        at(Math.cos(th) * rr, Math.sin(th) * rr + 0.3, r(-0.5, 0.5), q);
        const p = K.add(SH.sparkle, q[0], q[1], q[2], 0, 0.3, 0, r(0.35, 0.55), r(1, 1.8), 0xffffff);
        p.f |= F.FACE | F.TWINK; p.delay = r(0.2, 1);
      }
      K.cue('whoosh');
    },
  },

  /** DISCO: a mirror ball drops over the box, lasers sweep and the grass lights up as a dance floor. */
  neon: {
    dur: 3, still: 1.25, stageK: 0.3, run(K, s, a, b) {
      const u = 4, y = 5.2, w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const m = K.add(SH.mirror, u, y, w, 0, 0, 0, 1.7, 2.9, 0xffffff);
        m.f |= F.POP | F.KEEP; m.wy = 2.4; m.emit = EMIT.glint; m.er = 14; m.pal = s.pal;
        const str = K.add(SH.cube, u, y + 4.5, w, 0, 0, 0, 0.06, 2.9, 0xc9d1dc);
        str.sy = 125; str.f |= F.KEEP;
        // The dance floor: tiles flashing through the palette.
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
          const t = K.add(SH.cube, 1 + i * 1.55, 0.03, w - 2.4 + j * 1.6, 0, 0, 0, 1.45, 2.7 - (i + j) * 0.03, pc(s, i + j));
          t.sy = 0.04; t.f |= F.POP | F.KEEP | F.FLICK; t.pal = s.pal; t.delay = (i + j) * 0.03; t.seed = i * 3 + j * 5;
        }
        K.cue('whoosh');
      }
      if (hit(a, b, 0.22)) {
        for (let i = 0; i < 8; i++) {
          const p = K.add(SH.beam, u, y, w, 0, 0, 0, 0.14, 2.6, pc(s, i));
          p.sz = 16 / 0.14; p.rx = r(0.35, 0.95); p.ry = (i / 8) * TAU; p.wy = i % 2 ? 1.5 : -1.2;
          p.f |= F.KEEP | F.LEN | F.POP;
        }
      }
      for (let k = 0; k < 6; k++) if (hit(a, b, 0.25 + k * 0.42)) flash(K, u, y, w, 2, pc(s, k), 0.14);
    },
  },

  /** FIREWORKS: rockets launch from behind the goal, trailing sparks, and burst in the sky: spheres, rings and a golden willow. */
  fireworks: {
    dur: 3, still: 1.4, stageK: 0.28, run(K, s, a, b, dt) {
      for (const [t, w, die] of ROCKETS) if (hit(a, b, t)) rocket(K, s, r(-1.2, 0.3), w + s.cw * 1.5 + r(-0.5, 0.5), die, r(4.8, 6.5));
      // Gold fountains at the posts.
      for (const sd of SIDES) {
        const n = K.rate(s, sd > 0 ? 0 : 1, b < 1.5 ? 45 : 0, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.cube, 0.2, 0.3, sd * 3.8, r(-1, 2), r(8, 12), r(-1.2, 1.2), r(0.1, 0.16), r(0.6, 0.9), pick(SPARK));
          p.g = 12; p.f |= F.AIM | F.TWINK; p.st = 0.05;
        }
      }
    },
  },

  /** VOLCANO: a volcano bursts up out of the box and erupts, lava raining down and smoking where it lands. */
  volcano: {
    dur: 3, still: 1.05, run(K, s, a, b, dt) {
      const u = 3.6, w = s.cw * 1.5, top = 2.7;
      if (hit(a, b, 0)) {
        const v = K.add(SH.volcano, u, 0, w, 0, 0, 0, 4.4, 2.9, 0xffffff);
        v.f |= F.POP | F.KEEP;
        dustRing(K, u, w, 18, 6);
      }
      if (hit(a, b, 0.25)) {
        flash(K, u, top + 1, w, 4, 0xff9a1f, 0.25);
        K.cue('boom');
      }
      if (b > 0.25 && b < 1.6) {
        const n = K.rate(s, 0, 42, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.lava, u + r(-0.4, 0.4), top, w + r(-0.4, 0.4), r(-4.5, 4.5), r(10, 16), r(-4.5, 4.5), r(0.6, 0.95), r(2, 2.6), 0xffffff);
          p.g = 14; p.b = 0; p.emit = EMIT.smoke; p.er = 5;
          FxKit.tumble(p, 5);
        }
        const f = K.rate(s, 1, 70, dt);
        for (let i = 0; i < f; i++) fireBit(K, u + r(-0.4, 0.4), top, w + r(-0.4, 0.4), r(-1.5, 1.5), r(6, 11), r(-1.5, 1.5), r(0.5, 0.8), r(0.5, 0.75));
      }
      if (b > 0.3 && b < 2.5) {
        const n = K.rate(s, 2, 8, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.blob, u + r(-0.5, 0.5), top + 0.5, w + r(-0.5, 0.5), r(-0.6, 0.6), r(2, 3.5), r(-0.6, 0.6), r(0.9, 1.4), r(1.2, 1.6), FX_SMOKE[i % 3]);
          p.f |= F.PUFF; p.drag = 0.6;
        }
      }
    },
  },

  /** THUNDERSTRUCK: storm clouds roll over, lightning strikes the goal mouth three times, the bar crackles. */
  lightning: {
    dur: 2.6, still: 0.3, run(K, s, a, b, dt) {
      const w = s.bw;
      if (hit(a, b, 0)) {
        for (let i = 0; i < 4; i++) {
          const c = K.add(SH.cloud, r(-1, 5), r(13.5, 15), w + r(-3, 3), r(-0.3, 0.3), 0, 0, r(4.5, 6), 2.4, 0x8a93a3);
          c.f |= F.POP | F.KEEP;
        }
      }
      if (hit(a, b, 0.18)) bolt(K, s, 0.7, w, 1);
      if (hit(a, b, 0.7)) bolt(K, s, 4.2, w + 2.4, 0.6);
      if (hit(a, b, 1.15)) bolt(K, s, 2.2, w - 2.6, 0.6);
      if (b > 0.2 && b < 1.5) {
        const n = K.rate(s, 0, 20, dt);
        for (let i = 0; i < n; i++) {
          const cw = r(-3.6, 3.6);
          K.beamTo(0, 2.6, cw, r(-0.3, 0.3), 2.6 + r(-0.5, 0.5), cw + r(-0.9, 0.9), 0.12, 0.08, i % 2 ? 0xffffff : pc(s, 0));
        }
      }
    },
  },

  /** BLACK HOLE: a vortex opens over the box and swallows stars and turf, collapses, then bursts out. */
  galaxy: {
    dur: 3, still: 1.0, run(K, s, a, b, dt) {
      const u = 4, y = 3.6, w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const core = K.add(SH.blob, u, y, w, 0, 0, 0, 0.6, 1.45, 0x0c0818);
        core.gs = 1.4 * s.k; core.f |= F.POP | F.KEEP;
        const rim = K.add(SH.ring, u, y, w, 0, 0, 0, 1, 1.45, pc(s, 0));
        rim.gs = 1.8 * s.k; rim.f |= F.FACE | F.TWINK; rim.wz = 3;
        // (A second rim, turning the other way: the core stays black, nothing glows over it.)
        const rim2 = K.add(SH.ring, u, y, w, 0, 0, 0, 1.4, 1.45, pc(s, 2));
        rim2.gs = 2.2 * s.k; rim2.f |= F.FACE; rim2.wz = -2;
        K.cue('whoosh');
      }
      if (b < 0.95) {
        const n = K.rate(s, 0, 120, dt);
        for (let i = 0; i < n; i++) {
          const star = Math.random() < 0.4;
          const p = K.add(star ? SH.star : SH.cube, u, y, w, 0, 0, 0, star ? r(0.35, 0.5) : r(0.2, 0.35), 3, pc(s, i));
          const rr = r(4.5, 7.5);
          K.orbit(p, 1, rr, r(1.6, 2.6), -rr / Math.max(0.35, 1.42 - b));
          if (star) p.f |= F.FACE | F.TWINK;
          else FxKit.tumble(p, 6);
        }
        // Turf and dust pulled up off the grass.
        const g = K.rate(s, 1, 28, dt);
        for (let i = 0; i < g; i++) {
          const gu = u + r(-5, 5), gw = w + r(-3, 3);
          const p = K.add(SH.cube, gu, 0.1, gw, (u - gu) * 1.5, (y - 0.1) * 1.5, (w - gw) * 1.5, r(0.15, 0.25), 0.62, GRASS[i % 4]);
          FxKit.tumble(p, 10);
        }
      }
      if (hit(a, b, 1.48)) {
        flash(K, u, y, w, 11, 0xffffff, 0.28);
        const rings: readonly [number, number, number][] = [[32, 0.6, 0xffffff], [24, 0.7, pc(s, 0)], [16, 0.85, pc(s, 2)]];
        for (const [gs, life, col] of rings) {
          const p = K.add(SH.ring, u, y, w, 0, 0, 0, 1.5, life, col);
          p.f |= F.FACE; p.gs = gs * s.k;
        }
        for (let i = 0; i < 120; i++) {
          const star = i % 3 === 0;
          const ang = Math.random() * TAU, e = r(-1.2, 1.2), v = r(9, 18);
          const p = K.add(star ? SH.star : SH.cube, u, y, w, Math.cos(ang) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(ang) * Math.cos(e) * v, star ? r(0.4, 0.6) : r(0.2, 0.35), r(1.1, 1.6), pc(s, i));
          p.drag = 1.6; p.g = 1; p.f |= F.TWINK;
          if (star) p.f |= F.FACE;
        }
        K.cue('boom');
      }
    },
  },

  /** METEOR STRIKE: a flaming rock streaks down out of the sky and craters the goal mouth. */
  meteor: {
    dur: 3, still: 0.5, run(K, s, a, b, dt) {
      const T = 0.55;
      const su = 17, sy = 24, sw = s.bw + 4, tu = 1.2, ty = 0.8, tw = s.bw;
      if (hit(a, b, 0)) {
        const mark = K.add(SH.ring, tu, 0, tw, 0, 0, 0, 3, T, pc(s, 0));
        mark.f |= F.FLAT | F.TWINK; mark.y = 0.04 * s.k;
        const rock = K.add(SH.rock, su, sy, sw, (tu - su) / T, (ty - sy) / T, (tw - sw) / T, 2.8, T, 0xffffff);
        rock.die = DIE.impact; rock.pal = s.pal;
        FxKit.tumble(rock, 6);
        K.cue('whoosh');
      }
      if (b < T) {
        const k = b / T;
        const mu = su + (tu - su) * k, my = sy + (ty - sy) * k, mw = sw + (tw - sw) * k;
        const n = K.rate(s, 0, 150, dt);
        for (let i = 0; i < n; i++) fireBit(K, mu + r(-0.8, 0.8), my + r(-0.8, 0.8), mw + r(-0.8, 0.8), r(-2, 2), r(-1, 2), r(-2, 2), r(1, 1.7), r(0.35, 0.6));
        const m = K.rate(s, 1, 30, dt);
        for (let i = 0; i < m; i++) puff(K, mu, my, mw, 0, 0.5, 0, r(1.2, 1.8), r(0.8, 1.1), FX_SMOKE[i % 3]);
      }
      if (b > T + 0.05 && b < 2.7) {
        const n = K.rate(s, 2, 10, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.blob, tu + r(-1, 1), 1, tw + r(-1, 1), r(-0.5, 0.5), r(2, 3.2), r(-0.5, 0.5), r(1.5, 2.2), r(1.3, 1.7), FX_SMOKE[i % 3]);
          p.f |= F.PUFF; p.drag = 0.6;
        }
        const e = K.rate(s, 3, 26, dt);
        for (let i = 0; i < e; i++) {
          const p = K.add(SH.cube, tu + r(-2, 2), 0.3, tw + r(-2, 2), r(-0.6, 0.6), r(1.5, 3), r(-0.6, 0.6), r(0.08, 0.14), r(0.7, 1.1), pick(FX_FIRE));
          p.g = -0.5; p.f |= F.TWINK | F.SWAY; p.sw = 2;
        }
      }
      if (hit(a, b, T + 0.02)) {
        for (let i = 0; i < 8; i++) {
          const ang = Math.random() * TAU, v = r(5, 9);
          const p = K.add(SH.lava, tu, 1, tw, Math.cos(ang) * v, r(6, 10), Math.sin(ang) * v, r(0.5, 0.8), r(1.8, 2.3), 0xffffff);
          p.g = 14; p.b = 0; p.emit = EMIT.smoke; p.er = 4;
          FxKit.tumble(p, 6);
        }
      }
    },
  },

  /** DIAMOND RAIN: a giant spinning diamond throws out light, shatters into gems, and it rains diamonds. */
  diamond: {
    dur: 2.8, still: 0.7, run(K, s, a, b, dt) {
      const u = 3, y = 4.4, w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const g = K.add(SH.gem, u, y, w, 0, 0, 0, 3.2, 0.85, 0xffffff);
        g.f |= F.POP | F.KEEP; g.wy = 5; g.die = DIE.gems; g.pal = s.pal; g.emit = EMIT.glint; g.er = 22;
        for (let i = 0; i < 8; i++) {
          const p = K.add(SH.beam, u, y, w, 0, 0, 0, 0.3, 0.85, i % 2 ? 0xd6f5ff : 0xffffff);
          p.sz = 9 / 0.3; p.rx = r(-0.9, 0.9); p.ry = (i / 8) * TAU; p.wy = 2; p.f |= F.KEEP | F.LEN | F.POP;
        }
        flash(K, u, y, w, 4, 0xeaf8ff, 0.2);
      }
      if (b > 0.9 && b < 2.2) {
        const n = K.rate(s, 0, 34, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.gem, r(-1, 9), r(12, 16), r(-6, 6), 0, -4, 0, r(0.45, 0.7), r(1.6, 2.2), pc(s, i));
          p.g = 14; p.b = 0.4; p.die = DIE.sparkle;
          FxKit.tumble(p, 6);
        }
      }
    },
  },

  /** SUPERNOVA: a star gathers light over the box, then goes off: rings of light, a sky of stars, a glowing nebula. */
  supernova: {
    dur: 3.2, still: 1.02, run(K, s, a, b, dt) {
      const u = 4, y = 3.9, w = s.cw * 1.5;
      const T = 0.95;
      if (hit(a, b, 0)) {
        const core = K.add(SH.glow, u, y, w, 0, 0, 0, 0.8, T, 0xfff6a8);
        core.gs = 1.7 * s.k; core.f |= F.KEEP | F.TWINK;
        const heart = K.add(SH.blob, u, y, w, 0, 0, 0, 0.5, T, 0xffffff);
        heart.gs = 1 * s.k; heart.f |= F.KEEP | F.POP;
        for (let i = 0; i < 10; i++) {
          const p = K.add(SH.beam, u, y, w, 0, 0, 0, 0.05, T, i % 2 ? 0xfff6a8 : pc(s, i));
          p.sz = 40; p.gs = 0.25 * s.k; p.rx = r(-1.3, 1.3); p.ry = r(0, TAU); p.wy = 0.8; p.f |= F.KEEP | F.LEN;
        }
        K.cue('whoosh');
      }
      if (b < T - 0.1) {
        const n = K.rate(s, 0, 120, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.cube, u, y, w, 0, 0, 0, r(0.18, 0.28), 2, i % 3 ? 0xffffff : pc(s, i));
          const rr = r(4, 7);
          K.orbit(p, 1, rr, r(2, 3), -rr / Math.max(0.3, T - b));
        }
      }
      if (hit(a, b, T)) {
        flash(K, u, y, w, 9, 0xffffff);
        const rings: readonly [number, number, number][] = [[42, 0.65, 0xffffff], [32, 0.75, 0xfff6a8], [22, 0.9, pc(s, 3)]];
        for (const [gs, life, col] of rings) {
          const p = K.add(SH.ring, u, y, w, 0, 0, 0, 2, life, col);
          p.f |= F.FACE; p.gs = gs * s.k;
        }
        const g = K.add(SH.ring, u, 0.05, w, 0, 0, 0, 2, 0.8, pc(s, 0));
        g.f |= F.FLAT; g.gs = 30 * s.k;
        dustRing(K, u, w, 24, 14);
        for (let i = 0; i < 150; i++) {
          const star = i % 5 < 2;
          const ang = Math.random() * TAU, e = r(-1.3, 1.3), v = r(12, 22);
          const p = K.add(star ? SH.star : SH.cube, u, y, w, Math.cos(ang) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(ang) * Math.cos(e) * v, star ? r(0.4, 0.65) : r(0.2, 0.32), r(1.4, 2), pc(s, i));
          p.drag = 1.4; p.g = 1; p.f |= F.TWINK;
          if (star) p.f |= F.FACE;
        }
        for (let i = 0; i < 36; i++) {
          const ang = Math.random() * TAU, e = r(-1, 1), v = r(2, 5);
          const p = K.add(SH.sparkle, u, y, w, Math.cos(ang) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(ang) * Math.cos(e) * v, r(0.4, 0.6), r(1.6, 2.2), 0xffffff);
          p.drag = 0.8; p.f |= F.FACE | F.TWINK;
        }
        K.cue('boom');
      }
      if (b > T && b < 2.3) {
        const n = K.rate(s, 1, 10, dt);
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * TAU;
          const p = K.add(SH.blob, u + Math.cos(ang) * r(2, 5), y + Math.sin(ang) * r(1.5, 3.5), w + r(-1, 1), Math.cos(ang) * 1.2, Math.sin(ang) * 1.2, 0, r(0.9, 1.4), r(1.1, 1.5), pc(s, 4 + i));
          p.f |= F.PUFF;
        }
      }
    },
  },

  // ---------------------------------------------------------------- Club Pass, one a month (January first)

  /** FROST CUP: a snow tornado spins up out of the goal, flinging snowballs, then the snow comes down. */
  pass01: {
    dur: 3, still: 1.0, run(K, s, a, b, dt) {
      const u = 3, w = s.cw * 1.5;
      if (hit(a, b, 0)) K.cue('whoosh');
      if (b < 1.5) {
        const n = K.rate(s, 0, 130, dt);
        for (let i = 0; i < n; i++) {
          const blob = Math.random() < 0.3;
          const p = K.add(blob ? SH.blob : SH.flake, u, 0.2, w, 0, 0, 0, blob ? r(0.4, 0.6) : r(0.3, 0.5), r(1.2, 1.8), blob ? 0xffffff : pc(s, i));
          K.orbit(p, 0, r(0.5, 1.3), r(5, 7.5), r(0.8, 1.5), r(4, 6));
          p.f |= blob ? F.PUFF : F.FACE; p.wz = r(-4, 4);
        }
      }
      if (hit(a, b, 0.35)) {
        for (let i = 0; i < 7; i++) {
          const p = K.add(SH.blob, u, 3, w, r(4, 9) * (Math.random() < 0.3 ? -0.5 : 1), r(6, 10), r(-4, 4), r(0.7, 0.9), 2.5, 0xffffff);
          p.g = 14; p.b = 0; p.f |= F.LAND; p.die = DIE.snow;
        }
      }
      if (b > 1.3) snowfall(K, K.rate(s, 1, 55, dt), 9);
    },
  },

  /** MUD AND GLORY: a huge ball of mud flies up and splats the whole box. */
  pass02: {
    dur: 2.8, still: 0.85, run(K, s, a, b) {
      const T = 0.72;
      if (hit(a, b, 0)) {
        const m = K.add(SH.blob, 0.5, 1, 0, 2, 13, 0, 2.4, T, 0x7a5236);
        m.g = 14; m.die = DIE.pop; FxKit.tumble(m, 4);
        const sp = K.add(SH.splat, 0.8, 0, 0, 0, 0, 0, 4, 2.4, 0x6a4a2e);
        sp.f |= F.FLAT | F.POP | F.KEEP; sp.y = 0.02 * s.k; sp.ry = r(0, TAU);
        for (let i = 0; i < 12; i++) puff(K, r(0, 1.5), 0.4, r(-3, 3), r(-1, 2), r(0.5, 2), r(-2, 2), r(0.8, 1.2), 0.9, FX_DIRT[i % 3]);
      }
      if (hit(a, b, T)) {
        const mu = 0.5 + 2 * T, my = 1 + 13 * T - 7 * T * T;
        for (let i = 0; i < 30; i++) {
          const ang = Math.random() * TAU, v = r(4, 10);
          const p = K.add(SH.blob, mu, my, 0, Math.cos(ang) * v, r(-2, 6), Math.sin(ang) * v, r(0.5, 0.9), 3, FX_DIRT[i % 3]);
          p.g = 14; p.b = 0; p.f |= F.LAND; p.die = DIE.splat;
          FxKit.tumble(p, 6);
        }
        K.cue('pop');
      }
    },
  },

  /** SPRING DERBY: flowers sprout across the box in a wave and their petals blow away on the breeze. */
  pass03: {
    dur: 3, still: 1.0, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        for (let i = 0; i < 36; i++) {
          const u = r(0.3, 9), w = r(-6, 6);
          const d = Math.hypot(u, w - s.bw * 0.3) * 0.06;
          const p = K.add(SH.flower, u, 0, w, 0, 0, 0, r(1, 1.5), 2.7 - d, pc(s, i));
          p.f |= F.FACEY | F.POP | F.KEEP | F.WOB; p.wob = 0.12; p.delay = d;
        }
        for (let i = 0; i < 20; i++) {
          const p = K.add(SH.leaf, r(0, 1), r(0.5, 2), r(-3, 3), r(2, 6), r(4, 8), r(-3, 3), r(0.3, 0.45), r(1.4, 2), 0x6fcf4a);
          p.g = 5; p.drag = 1; p.term = 1.6; p.f |= F.SWAY; p.sw = 3; FxKit.tumble(p, 7);
        }
        K.cue('pop');
      }
      if (b > 0.6 && b < 2.5) {
        const n = K.rate(s, 0, 55, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.leaf, r(0.5, 8), r(0.8, 1.6), r(-6, 6), r(-1, 1), r(2, 4), r(2, 4), r(0.22, 0.32), r(1.6, 2.2), pc(s, i));
          p.g = 1.5; p.term = 1.2; p.f |= F.SWAY; p.sw = 3;
          FxKit.tumble(p, 5);
        }
      }
    },
  },

  /** APRIL SHOWERS: rain clouds roll in over the goal and it pours, splashing into puddles. */
  pass04: {
    dur: 3, still: 1.2, run(K, s, a, b) {
      const w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const plan: readonly [number, number][] = [[1.5, 4], [4.2, 5], [7, 4]];
        plan.forEach(([u, size], i) => {
          const c = K.add(SH.cloud, u, 5.4 + i * 0.3, w + (i - 1) * 0.8, 0, 0, 0, size, 2.8, 0xb8c2d0);
          c.f |= F.POP | F.KEEP; c.emit = EMIT.rain; c.er = 40; c.delay = i * 0.1;
          const pd = K.add(SH.disc, u, 0, w + (i - 1) * 0.8, 0, 0, 0, 1, 2.4, 0x8fc8ff);
          pd.f |= F.FLAT | F.KEEP; pd.gs = 0.9 * s.k; pd.y = 0.03 * s.k; pd.delay = 0.5;
        });
        K.cue('whoosh');
      }
    },
  },

  /** TITLE RACE: a giant trophy rises out of the goal on beams of gold, fountains and ticker tape. */
  pass05: {
    dur: 3, still: 1.25, run(K, s, a, b, dt) {
      const u = 3, w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const t = K.add(SH.trophy, u, 0, w, 0, 2.6, 0, 4.2, 2.9, 0xffffff);
        t.drag = 1.3; t.f |= F.POP | F.KEEP; t.wy = 1.6; t.emit = EMIT.glint; t.er = 10; t.pal = GOLD;
        for (let i = 0; i < 6; i++) {
          const p = K.add(SH.beam, u - 0.8, 0.5, w, 0, 0, 0, 0.26, 2.7, i % 2 ? 0xffd23a : 0xfff0b0);
          p.sz = 11 / 0.26; p.f |= F.KEEP | F.LEN | F.POP;
          K.aim(p, Math.cos((i / 5) * Math.PI) * 0.6, 1, Math.sin((i / 5) * Math.PI - Math.PI / 2) * 0.25);
          p.delay = 0.1 + i * 0.04;
        }
        flash(K, u, 2, w, 5, 0xffd23a);
        K.cue('boom');
      }
      for (const sd of SIDES) {
        const n = K.rate(s, sd > 0 ? 0 : 1, b < 1.8 ? 45 : 0, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.cube, 0.3, 0.3, sd * 3.8, r(0, 2), r(9, 13), r(-1, 1), r(0.12, 0.2), r(0.8, 1.1), pick(GOLD));
          p.g = 12; p.f |= F.TWINK;
        }
      }
      if (b > 0.3 && b < 2.6) {
        const n = K.rate(s, 2, 45, dt);
        for (let i = 0; i < n; i++) flake(K, r(-1, 9), r(10, 13), r(-6, 6), 0, -1, 0, i % 3 ? pick(GOLD) : pc(s, i), r(2, 2.6));
      }
    },
  },

  /** SUMMER SEVENS: a big wave crashes out of the goal, splashing the box, beach balls bobbing out on it. */
  pass06: {
    dur: 2.8, still: 0.72, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        for (let i = 0; i < 3; i++) {
          const p = K.add(SH.beachball, 0.5, 1.2, (i - 1) * 2.4, r(5, 8), r(7, 10), r(-1.5, 1.5), 1.2, 2.7, 0xffffff);
          p.g = 12; p.b = 0.65; FxKit.tumble(p, 5);
        }
        for (let i = 0; i < 20; i++) puff(K, r(-0.3, 0.8), 0.3, r(-3.8, 3.8), r(1, 3), r(0.5, 2), r(-1, 1), r(0.8, 1.2), 1, 0xffffff);
        K.cue('whoosh');
      }
      if (b < 0.6) {
        const n = K.rate(s, 0, 260, dt);
        for (let i = 0; i < n; i++) {
          const vy = r(7, 12);
          const p = K.add(SH.blob, r(-0.5, 0.5), r(0.2, 1.5), r(-3.6, 3.6), r(4, 8) + (vy - 7) * 0.7, vy, r(-1.5, 1.5), r(0.35, 0.75), 2.5, pick(WATER));
          p.g = 14; p.b = 0; p.f |= F.LAND; p.die = DIE.splash;
        }
      }
    },
  },

  /** HEATWAVE CUP: a grinning voxel sun rises over the goal, its rays wheeling, heat sparkling off the grass. */
  pass07: {
    dur: 3, still: 1.2, run(K, s, a, b, dt) {
      const u = 4, y = 4.4, w = s.cw * 1.5;
      if (hit(a, b, 0)) {
        const sun = K.add(SH.sun, u, y, w, 0, 0.25, 0, 4.4, 2.8, 0xffffff);
        sun.f |= F.FACE | F.POP | F.KEEP;
        for (let i = 0; i < 12; i++) {
          const p = K.add(SH.cube, u, y, w, 0, 0.25, 0, 0.56, 2.7, i % 2 ? 0xffd23a : 0xff9a1f);
          K.orbit(p, 1, 3.4, 1, 0, 0.25, (i / 12) * TAU);
          p.sx = 2.4; p.sy = 0.6; p.sz = 0.4; p.f |= F.FACE | F.POP | F.KEEP; p.delay = i * 0.04;
        }
        flash(K, u, y, w, 7, 0xfff0b0, 0.25);
        K.cue('whoosh');
      }
      const n = K.rate(s, 0, b < 2.5 ? 34 : 0, dt);
      for (let i = 0; i < n; i++) {
        const p = K.add(SH.sparkle, r(-1, 9), r(0.2, 1), r(-6, 6), 0, r(1.5, 3), 0, r(0.3, 0.5), r(0.9, 1.3), pick(SPARK));
        p.f |= F.FACE | F.TWINK | F.SWAY; p.sw = 1.5;
      }
    },
  },

  /** TRAINING CAMP: the ball machine goes haywire, footballs pour out of the net, cones pop up in a slalom. */
  pass08: {
    dur: 3, still: 0.95, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        for (let i = 0; i < 8; i++) {
          const c = K.add(SH.cone, 2 + i * 1.3, 0, s.bw * 0.3 + (i % 2 ? 1.2 : -1.2), 0, 0, 0, 0.9, 2.7 - i * 0.08, 0xffffff);
          c.f |= F.POP | F.KEEP; c.delay = 0.08 * i;
        }
        K.cue('pop');
      }
      const n = K.rate(s, 0, b < 1.2 ? 36 : 0, dt);
      for (let i = 0; i < n; i++) {
        const p = K.add(SH.football, r(-1.2, 0), r(0.6, 2.2), r(-3.4, 3.4), r(5, 10), r(5, 9), r(-3, 3), r(0.7, 0.85), r(2.2, 2.8), 0xffffff);
        p.g = 14; p.b = 0.62; FxKit.tumble(p, 9);
        if (Math.random() < 0.3) puff(K, 0, 1.2, r(-3, 3), 1, 0.5, 0, 0.5, 0.3, 0xffffff);
      }
    },
  },

  /** HARVEST CUP: an autumn gust sweeps a storm of leaves out of the goal; pumpkins tumble out after it. */
  pass09: {
    dur: 3, still: 0.85, run(K, s, a, b, dt) {
      if (hit(a, b, 0.15)) {
        for (let i = 0; i < 4; i++) {
          const p = K.add(SH.pumpkin, 0.4, 0.8, (i - 1.5) * 2, r(5, 8), r(7, 10), r(-1.5, 1.5), 1.1, 2.6, 0xffffff);
          p.g = 14; p.b = 0.45; FxKit.tumble(p, 3);
        }
        K.cue('whoosh');
      }
      if (b < 1.3) {
        const n = K.rate(s, 0, 140, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.leaf, r(-2.5, 0), r(0.5, 3), r(-4, 4), r(9, 15), r(1, 4), r(-2, 2), r(0.35, 0.55), r(1.8, 2.6), pick(AUTUMN));
          p.drag = 0.9; p.g = 2; p.term = 1.5; p.f |= F.SWAY; p.sw = 5;
          FxKit.tumble(p, 9);
        }
      }
      if (b > 0.2 && b < 1) {
        const n = K.rate(s, 1, 50, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.leaf, 4.5, 0.3, s.bw * 0.3, 0, 0, 0, r(0.35, 0.5), r(1.2, 1.6), pick(AUTUMN));
          K.orbit(p, 0, r(0.6, 1.4), r(6, 8), 1.2, r(3, 5));
          FxKit.tumble(p, 9);
        }
      }
    },
  },

  /** FLOODLIGHTS: searchlights sweep the night sky from behind the goal while the camera flashes go off. */
  pass10: {
    dur: 3, still: 1.1, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        const ws = [-5.2, -1.8, 1.8, 5.2];
        ws.forEach((w, i) => {
          const lamp = K.add(SH.cube, -2.2, 0.6, w, 0, 0, 0, 1.2, 2.9, 0x3a3a42);
          lamp.f |= F.POP | F.KEEP;
          const p = K.add(SH.beam, -2.2, 1, w, 0, 0, 0, 0.75, 2.8, i % 2 ? pc(s, i) : 0xf4f0ff);
          p.sz = 28 / 0.75; p.f |= F.KEEP | F.LEN | F.POP;
          K.aim(p, r(0.2, 0.6), 1.8, w > 0 ? 0.5 : -0.5);
          p.wy = i % 2 ? 0.7 : -0.7;
          flash(K, -2.2, 1, w, 2.2, 0xffffff, 0.3);
        });
        K.cue('whoosh');
      }
      const n = K.rate(s, 0, b < 2.6 ? 40 : 0, dt);
      for (let i = 0; i < n; i++) {
        const p = K.add(SH.sparkle, r(-14, -4), r(2, 12), r(-20, 20), 0, 0, 0, r(0.6, 1), 0.14, 0xffffff);
        p.f |= F.FACE | F.POP;
      }
    },
  },

  /** BONFIRE DERBY: Catherine wheels spin on the posts, a fountain roars in the middle, two rockets go up. */
  pass11: {
    dur: 3, still: 0.85, run(K, s, a, b, dt) {
      if (hit(a, b, 0)) {
        for (const sd of SIDES) {
          const hub = K.add(SH.glow, 0.4, 2.6, sd * 3.8, 0, 0, 0, 0.9, 1.9, 0xfff0b0);
          hub.f |= F.KEEP | F.TWINK;
        }
        K.cue('whoosh');
      }
      if (b < 1.9) {
        for (const sd of SIDES) {
          const n = K.rate(s, sd > 0 ? 0 : 1, 200, dt);
          for (let i = 0; i < n; i++) {
            const th = b * 14 * sd + (i % 3) * (TAU / 3);
            const c = Math.cos(th), sn = Math.sin(th), v = r(6, 9);
            const p = K.add(SH.cube, 0.4 + c * 0.5, 2.6 + sn * 0.5, sd * 3.8, -sn * v * sd, c * v * sd, r(-1, 1), r(0.13, 0.2), r(0.4, 0.7), i % 4 ? pick(SPARK) : pc(s, i));
            p.g = 6; p.drag = 1.2; p.f |= F.TWINK | F.AIM; p.st = 0.04;
          }
        }
        const g = K.rate(s, 2, b > 0.2 ? 90 : 0, dt);
        for (let i = 0; i < g; i++) {
          const p = K.add(SH.cube, 0.6, 0.2, s.bw * 0.3, r(-2, 2), r(10, 14), r(-2, 2), r(0.1, 0.15), r(0.6, 1), pick(SPARK));
          p.g = 10; p.f |= F.AIM | F.TWINK; p.st = 0.05;
        }
      }
      if (hit(a, b, 1)) rocket(K, s, -1.5, -2, DIE.ringwork, 10);
      if (hit(a, b, 1.4)) rocket(K, s, -1.5, 2, DIE.firework, 11);
    },
  },

  /** WINTER CLASSIC: a big present in the goal mouth shakes, bursts open, and gifts tumble out in the snow. */
  pass12: {
    dur: 3, still: 0.95, run(K, s, a, b, dt) {
      const u = 1.6, w = s.cw * 1;
      if (hit(a, b, 0)) {
        const g = K.add(SH.gift, u, 1.3, w, 0, 0, 0, 2.6, 0.8, pc(s, 0));
        g.f |= F.POP | F.KEEP | F.WOB; g.wob = 0.18; g.die = DIE.stars; g.pal = s.pal;
      }
      if (hit(a, b, 0.8)) {
        for (let i = 0; i < 18; i++) {
          const ang = Math.random() * TAU, v = r(3, 7);
          const p = K.add(SH.gift, u, 1.6, w, Math.cos(ang) * v + 2, r(6, 11), Math.sin(ang) * v, r(0.7, 1), r(1.6, 2.2), pc(s, i + 1));
          p.g = 14; p.b = 0.4; p.die = DIE.stars; p.pal = s.pal;
          FxKit.tumble(p, 6);
        }
        for (let i = 0; i < 6; i++) {
          const p = K.add(SH.cube, u, 2, w, r(-4, 4), r(6, 10), r(-4, 4), 0.5, r(1.8, 2.2), pc(s, i));
          p.sx = 0.16; p.sy = 0.05; p.sz = 2.4; p.g = 6; p.drag = 1.2; p.term = 2.4; p.wx = r(4, 8);
        }
        flash(K, u, 1.5, w, 4, 0xffffff);
      }
      if (b > 0.5) snowfall(K, K.rate(s, 0, 40, dt), 9);
    },
  },

  // ---------------------------------------------------------------- Club Pass awards (meta/passAwards.ts)

  /** UFO ABDUCTION: a flying saucer swoops in over the goal mouth, beams up the ball and bits of net, then zips off. */
  ufo: {
    dur: 2.9, still: 1.25, run(K, s, a, b, dt) {
      const hu = UFO_U, hy = UFO_Y, hw = s.cw * 1.2, top = hy - 0.75;
      if (hit(a, b, 0)) {
        // In from high behind the goal, braking hard into the hover (drag: 1 - e^-4.5t of the way there).
        const D = 4.5, su = -7.5, sy = 9.5;
        const p = K.add(SH.ufo, su, sy, hw, (hu - su) * D, (hy - sy) * D, 0, 3.4, UFO_GO, 0xffffff);
        p.drag = D; p.gs = HOLD; p.f |= F.KEEP | F.WOB; p.wob = 0.14; p.wy = UFO_SPIN;
        p.emit = EMIT.glint; p.er = 6; p.pal = s.pal;
        s.v[0] = p.seed;
        K.cue('whoosh');
      }
      if (hit(a, b, 0.8)) {
        // The tractor beam: a soft column, a brighter core, a cone of rays and a lit pad on the grass.
        const life = UFO_GO - 0.8;
        K.beamTo(hu, top, hw, hu, 0, hw, 2.2, life, 0x2f6a24);
        K.beamTo(hu, top, hw, hu, 0, hw, 0.9, life, 0x5cbf40);
        for (let i = 0; i < 8; i++) {
          const c = Math.cos((i / 8) * TAU), sn = Math.sin((i / 8) * TAU);
          K.beamTo(hu + c * 0.55, top, hw + sn * 0.55, hu + c * 1.9, 0.02, hw + sn * 1.9, 0.1, life, pc(s, 0));
        }
        const pad = K.add(SH.disc, hu, 0.03, hw, 0, 0, 0, 4, life, pc(s, 0));
        pad.f |= F.FLAT | F.POP | F.KEEP;
        // The ball, beamed up spinning.
        const ball = K.add(SH.football, hu, 0.4, hw, 0, (top - 0.6) / 1.05, 0, 0.6, 1.05, 0xffffff);
        ball.wx = 3; ball.wy = 5;
        flash(K, hu, top, hw, 3, pc(s, 0));
        K.cue('whoosh');
      }
      // (Everything the beam lifts gets into the saucer by the time it leaves: what starts late rises faster.)
      const left = UFO_GO - b;
      if (b > 0.8 && left > 0.3) {
        // Rings climbing the beam.
        const n = K.rate(s, 0, 6, dt);
        for (let i = 0; i < n; i++) {
          const T = Math.min(1, left);
          const p = K.add(SH.ring, hu, 0.15, hw, 0, (top - 0.45) / T, 0, 3.6, T, pc(s, ((b * 6) | 0) % 2 ? 0 : 2));
          p.f |= F.FLAT; p.gs = (-2 / T) * s.k;
        }
        // Bits of net torn off and turf from the goal mouth, sucked up into the saucer.
        const m = K.rate(s, 1, 30, dt);
        for (let i = 0; i < m; i++) {
          const net = Math.random() < 0.4;
          const u0 = net ? r(-1.8, -0.2) : hu + r(-1.6, 1.6);
          const y0 = net ? r(0.3, 2.3) : r(0.1, 0.5);
          const w0 = hw + (net ? r(-2.6, 2.6) : r(-1.6, 1.6));
          const T = Math.min(r(0.8, 1.2), left);
          const p = K.add(SH.cube, u0, y0, w0, (hu - u0) / T, (top - y0) / T, (hw - w0) / T, r(0.14, 0.24), T, net ? (i % 2 ? 0xf4f4f4 : 0xc9d1dc) : GRASS[i % 4]);
          FxKit.tumble(p, 5);
        }
        const g = K.rate(s, 2, 16, dt);
        for (let i = 0; i < g; i++) {
          const ang = Math.random() * TAU, rr = r(0.2, 1.5), T = Math.min(r(0.9, 1.3), left);
          const u0 = hu + Math.cos(ang) * rr, w0 = hw + Math.sin(ang) * rr;
          const p = K.add(SH.sparkle, u0, 0.2, w0, ((hu - u0) / T) * 0.6, (top - 0.2) / T, ((hw - w0) / T) * 0.6, r(0.3, 0.45), T, pc(s, i + 1));
          p.f |= F.FACE | F.TWINK;
        }
      }
      if (hit(a, b, UFO_GO)) {
        // The getaway: the same saucer (same spin, same wobble) takes over the hover and shoots off up the sky.
        const p = K.add(SH.ufo, hu, hy, hw, UFO_ZU, UFO_ZY, 0, 3.4, 0.6, 0xffffff);
        p.g = -UFO_ZG; p.f |= F.KEEP | F.WOB; p.wob = 0.14; p.wy = 9;
        p.ry = UFO_SPIN * UFO_GO; p.seed = s.v[0] + UFO_GO * 5;
        p.emit = EMIT.sparks; p.er = 70; p.pal = s.pal;
        flash(K, hu, hy, hw, 4, 0xffffff);
        for (let i = 0; i < 18; i++) {
          const ang = Math.random() * TAU, v = r(2, 4);
          const q = K.add(SH.sparkle, hu, hy - 0.4, hw, Math.cos(ang) * v, r(-1, 2), Math.sin(ang) * v, r(0.3, 0.5), r(0.9, 1.4), pc(s, i));
          q.f |= F.FACE | F.TWINK; q.g = 1.2; q.drag = 2;
        }
        K.cue('whoosh');
      }
      if (b > UFO_GO && b < UFO_GO + 0.45) {
        // Its streak: short bright dashes laid along the path behind it.
        const n = K.rate(s, 3, 50, dt);
        const t1 = b - UFO_GO, t0 = Math.max(0, t1 - 0.06);
        for (let i = 0; i < n; i++) {
          const u0 = hu + UFO_ZU * t0, y0 = hy + UFO_ZY * t0 + 0.5 * UFO_ZG * t0 * t0;
          const u1 = hu + UFO_ZU * t1, y1 = hy + UFO_ZY * t1 + 0.5 * UFO_ZG * t1 * t1;
          K.beamTo(u0, y0, hw, u1, y1, hw, 0.6, 0.3, pc(s, 2));
          K.beamTo(u0, y0, hw, u1, y1, hw, 0.22, 0.3, 0xffffff);
        }
      }
    },
  },

  /** DOMINO RUN: giant dominoes pop up in a wave over the box, the ball rolls out of the net and tips the first, and down they go. */
  dominoes: {
    dur: 3, still: 1.25, stageK: 0.24, run(K, s, a, b) {
      const cw = s.cw;
      if (hit(a, b, 0)) K.cue('pop');
      for (let i = 0; i < DOM_N; i++) {
        const o = i * 4;
        const u = DOM[o], w = DOM[o + 1] * cw, du = DOM[o + 2], dw = DOM[o + 3] * cw;
        const up = i * 0.04, fall = DOM_T0 + i * DOM_STEP, land = fall + DOM_FALL;
        const lean = i === DOM_N - 1 ? 1.46 : DOM_LEAN;
        // Standing, toppling, lying: three props handing over in the same frame.
        if (hit(a, b, up)) {
          const p = K.add(SH.domino, u, 0, w, 0, 0, 0, DOM_H, fall - up, 0xffffff);
          K.aim(p, du, 0, dw); p.f |= F.POP; p.gs = HOLD;
          puff(K, u, 0.2, w, 0, 0.5, 0, 0.45, 0.4, DUST[i % 3]);
        }
        if (hit(a, b, fall)) {
          const p = K.add(SH.domino, u, 0, w, 0, 0, 0, DOM_H, DOM_FALL, 0xffffff);
          K.aim(p, du, 0, dw); p.wx = lean / DOM_FALL; p.gs = HOLD;
        }
        if (hit(a, b, land)) {
          const p = K.add(SH.domino, u, 0, w, 0, 0, 0, DOM_H, DOM_END - land, 0xffffff);
          K.aim(p, du, 0, dw); p.rx = lean; p.f |= F.KEEP;
          const reach = DOM_H * Math.sin(lean), at = DOM_H * Math.cos(lean);
          // (A small dusty puff, not a white one: white puffs run together with the white dominoes into one cloud.)
          puff(K, u + du * reach, 0.2, w + dw * reach, du * 0.6, 0.4, dw * 0.6, 0.42, 0.38, DUST[i % 3]);
          const sp = K.add(SH.sparkle, u + du * reach, at + 0.5, w + dw * reach, 0, 1.2, 0, 0.5, 0.5, pc(s, 2 + (i % 3)));
          sp.f |= F.FACE | F.POP;
          if (i % 4 === 1) K.cue('pop');
        }
      }
      // The ball rolls out of the net into the first domino's back, then rests there.
      const bu = DOM[0], bw = DOM[1] * cw, hu = DOM[2], hw = DOM[3] * cw;
      const roll = 0.5, v = 6.4, stop = 0.55;
      if (hit(a, b, DOM_T0 - roll)) {
        const back = stop + v * roll;
        const p = K.add(SH.football, bu - hu * back, 0.35, bw - hw * back, hu * v, 0, hw * v, 0.7, roll, 0xffffff);
        K.aim(p, hu, 0, hw); p.wx = v / 0.35; p.gs = HOLD;
      }
      if (hit(a, b, DOM_T0)) {
        const p = K.add(SH.football, bu - hu * stop, 0.35, bw - hw * stop, -hu * 1.2, 0, -hw * 1.2, 0.7, 1.6, 0xffffff);
        K.aim(p, hu, 0, hw); p.rx = (v / 0.35) * roll; p.wx = -3; p.drag = 2.5; p.f |= F.KEEP;
        K.cue('pop');
      }
      // The last one down: a burst of confetti off its end.
      if (hit(a, b, DOM_T0 + (DOM_N - 1) * DOM_STEP + DOM_FALL + 0.05)) {
        const o = (DOM_N - 1) * 4;
        const u = DOM[o] + DOM[o + 2] * DOM_H, w = (DOM[o + 1] + DOM[o + 3] * DOM_H) * cw;
        flash(K, u, 0.8, w, 4, pc(s, 2));
        for (let i = 0; i < 46; i++) flake(K, u, 0.6, w, r(-4, 4), r(5, 9), r(-4, 4), pc(s, 2 + (i % 3)));
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU;
          const p = K.add(SH.star, u, 1, w, Math.cos(ang) * 4, r(4, 7), Math.sin(ang) * 4, 0.5, r(0.8, 1.1), pc(s, 2 + (i % 3)));
          p.g = 6; p.drag = 1.5; p.f |= F.FACE | F.TWINK;
        }
        K.cue('boom');
      }
    },
  },

  /** JACK IN THE BOX: a striped box in the goal mouth cranks, the lid flies and a googly-eyed spring buddy boings out. */
  jackbox: {
    dur: 3, still: 1.3, run(K, s, a, b, dt) {
      const u = 1.5, w = s.cw * 0.8, bs = 2, open = 0.72, end = 2.95;
      if (hit(a, b, 0)) {
        for (let j = 0; j < 4; j++) {
          const p = K.add(SH.cube, u, ((j + 0.5) * bs) / 4, w, 0, 0, 0, bs, end, pc(s, JACK_STRIPES[j]));
          p.sy = 0.25; p.f |= F.POP | F.KEEP;
        }
        const lid = K.add(SH.cube, u, bs + 0.13, w, 0, 0, 0, bs + 0.2, open, pc(s, 4));
        lid.sy = 0.11; lid.f |= F.POP | F.KEEP; lid.gs = HOLD;
        // A star on the side facing the lens, and the crank on the pitch side, turning.
        const star = K.add(SH.star, u, bs * 0.5, w + s.cw * (bs / 2 + 0.05), 0, 0, 0, 1.3, end, 0xffffff);
        K.aim(star, 0, 0, s.cw); star.f |= F.POP | F.KEEP;
        const axle = K.add(SH.cube, u + bs / 2 + 0.2, bs * 0.55, w, 0, 0, 0, 0.4, end, 0x9aa3b2);
        K.aim(axle, 1, 0, 0); axle.sx = axle.sy = 0.45; axle.f |= F.POP | F.KEEP;
        const crank = K.add(SH.cube, u + bs / 2 + 0.42, bs * 0.55, w, 0, 0, 0, 1, end, pc(s, 2));
        K.aim(crank, 1, 0, 0); crank.sx = crank.sz = 0.18; crank.wz = 7; crank.f |= F.POP | F.KEEP;
        K.cue('pop');
      }
      if (hit(a, b, open)) {
        // POP: the lid flips off backwards (clear of the face), the buddy springs up out of the box (an overshoot,
        // then a lazy sway on its coil).
        const lid = K.add(SH.cube, u, bs + 0.13, w, r(-3, -2), 9.5, -s.cw * 1, bs + 0.2, end - open, pc(s, 4));
        lid.sy = 0.11; lid.g = 14; lid.b = 0.35; lid.wx = -6; lid.wz = 4; lid.f |= F.KEEP;
        const jack = K.add(SH.jackbox, u, bs, w, 0, 0, 0, 3.4, end - open, 0xffffff);
        jack.f |= F.POP | F.KEEP | F.FACEY | F.WOB; jack.wob = 0.24; jack.die = DIE.stars; jack.pal = s.pal;
        const ring = K.add(SH.ring, u, bs + 2.2, w, 0, 0, 0, 1.5, 0.35, 0xffffff);
        ring.f |= F.FACE; ring.gs = 14 * s.k;
        flash(K, u, bs + 1.5, w, 4, pc(s, 1));
        for (const sd of SIDES) {
          // (Out of the box's sides and away from the face, so the buddy is the thing you see.)
          for (let i = 0; i < 20; i++) flake(K, u, bs + r(0.3, 1.4), w + sd * 1.3, r(-2, 3), r(3.5, 6), sd * r(2.5, 6), pc(s, i));
          for (let i = 0; i < 4; i++) {
            const p = K.add(SH.cube, u, bs + 0.6, w + sd * 1.3, r(-1, 2), r(5, 7), sd * r(2, 4), 0.5, r(2, 2.4), pc(s, i + 1));
            p.sx = 0.16; p.sy = 0.05; p.sz = 2.4; p.g = 6; p.drag = 1.2; p.term = 2.4; p.f |= F.SWAY; p.sw = 3; p.wx = r(4, 8);
          }
        }
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * TAU;
          const p = K.add(SH.star, u, bs + 2.2, w, Math.cos(ang) * 5, Math.sin(ang) * 5 + 2, 0, 0.5, r(0.6, 0.9), pc(s, i));
          p.drag = 2.5; p.g = 3; p.f |= F.FACE | F.TWINK;
        }
        K.cue('pop');
        K.cue('whoosh');
      }
      if (b > open + 0.4 && b < 2.4) {
        const n = K.rate(s, 0, 18, dt);
        for (let i = 0; i < n; i++) flake(K, u + r(-4, 6), r(7, 8), w + r(-5, 5), 0, -1, 0, pc(s, i + (b * 10 | 0)), 2.2);
      }
    },
  },

  /** PAPER PLANES: three volleys of folded planes launch out of the net and loop and glide all round the box. */
  planes: {
    dur: 3, still: 1.1, run(K, s, a, b) {
      for (let v = 0; v < PLANE_VOLLEYS.length; v++) {
        if (!hit(a, b, PLANE_VOLLEYS[v])) continue;
        for (let i = 0; i < 9; i++) {
          const lead = v === 0 && i === 0;
          const p = K.add(SH.paperplane, r(-1.4, -0.3), r(0.6, 2.1), r(-3, 3), r(4, 7), r(2.5, 4.5), r(-2.5, 2.5) + s.cw, lead ? 2.2 : r(1.25, 1.55), r(2.2, 2.6), lead ? pc(s, 2) : pc(s, i + v));
          // (SWAY's turning push swings each round in loops; AIM keeps its nose on its course.)
          p.f |= F.AIM | F.SWAY; p.sw = r(12, 17); p.g = 5; p.term = 1.1; p.drag = 1.1; p.rz = r(-0.4, 0.4);
          if (i % 3 === 0) { p.emit = EMIT.glint; p.er = 5; p.pal = s.pal; }
        }
        for (let i = 0; i < 5; i++) flake(K, r(-1, 0), r(0.6, 2), r(-3, 3), r(2, 5), r(2, 5), r(-2, 2), pc(s, 0), r(1, 1.4));
        K.cue('whoosh');
      }
    },
  },

  /** BEANSTALK: a giant beanstalk bursts out of the goal mouth and twists up, leaves unfurling, to a golden sparkle. */
  beanstalk: {
    dur: 3, still: 1.5, run(K, s, a, b, dt) {
      const u = 1.6, w = s.cw * 0.9, peak = 5.3, end = 2.85;
      if (hit(a, b, 0)) {
        const mound = K.add(SH.disc, u, 0.03, w, 0, 0, 0, 2.8, end, FX_DIRT[0]);
        mound.f |= F.FLAT | F.POP | F.KEEP;
        for (let i = 0; i < 26; i++) {
          const ang = Math.random() * TAU, v = r(2, 5);
          const p = K.add(SH.cube, u, 0.3, w, Math.cos(ang) * v, r(5, 9), Math.sin(ang) * v, r(0.2, 0.35), r(1.2, 1.8), FX_DIRT[i % 3]);
          p.g = 14; p.b = 0.25;
          FxKit.tumble(p, 8);
        }
        dustRing(K, u, w, 16, 5);
        K.cue('boom');
      }
      for (let i = 0; i < STALK_N; i++) {
        const t = i * 0.065;
        if (!hit(a, b, t)) continue;
        const y = 0.3 + i * 0.31, ph = i * 0.45;
        const seg = K.add(SH.vine, u + Math.cos(ph) * 0.3, y, w + Math.sin(ph) * 0.3, 0, 0, 0, 1.05 - i * 0.035, end - t, 0xffffff);
        seg.f |= F.POP | F.KEEP; seg.ry = ph;
        // A thinner strand twining round it.
        const ph2 = ph * 1.4 + Math.PI;
        const tw = K.add(SH.vine, u + Math.cos(ph2) * 0.62, y + 0.1, w + Math.sin(ph2) * 0.62, 0, 0, 0, 0.42, end - t - 0.04, 0xffffff);
        tw.f |= F.POP | F.KEEP; tw.ry = ph2; tw.delay = 0.04;
        if (i % 3 === 2) {
          // A pair of big leaves unfurling off it, side on to the lens (their faces across the gantry's view).
          for (const sd of SIDES) {
            const ou = sd, ow = (i % 2 ? 0.35 : -0.35) * sd, ol = Math.hypot(ou, ow);
            const size = 1.7 - i * 0.045;
            const leaf = K.add(SH.leaf, u + (ou / ol) * size * 0.5, y + 0.25, w + (ow / ol) * size * 0.5, 0, 0, 0, size, end - t - 0.1, pc(s, (i + (sd > 0 ? 0 : 1)) % 3));
            K.aim(leaf, -ow / ol, 0, ou / ol);
            leaf.f |= F.POP | F.KEEP | F.WOB; leaf.wob = 0.1; leaf.delay = 0.1;
          }
        }
      }
      if (hit(a, b, 1.15)) {
        // The golden sparkle at the top: a big twinkle over a smaller one turned 45, a soft halo, a burst.
        const big = K.add(SH.sparkle, u, peak, w, 0, 0, 0, 1.6, end - 1.15, pc(s, 3));
        big.f |= F.FACE | F.POP | F.KEEP; big.wz = 0.8;
        const small = K.add(SH.sparkle, u, peak, w, 0, 0, 0, 1.1, end - 1.15, 0xffffff);
        small.f |= F.FACE | F.POP | F.KEEP; small.rz = Math.PI / 4; small.wz = -1.2; small.emit = EMIT.glint; small.er = 10; small.pal = GOLD;
        const halo = K.add(SH.glow, u, peak, w, 0, 0, 0, 2.4, end - 1.15, 0x6a5210);
        halo.f |= F.KEEP | F.TWINK;
        flash(K, u, peak, w, 4, 0xffd23a, 0.2);
        for (let i = 0; i < 24; i++) {
          const ang = Math.random() * TAU, e = r(-0.8, 0.8), v = r(3, 7);
          const p = K.add(SH.sparkle, u, peak, w, Math.cos(ang) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(ang) * Math.cos(e) * v, r(0.3, 0.5), r(0.7, 1.1), GOLD[i % 4]);
          p.drag = 2; p.g = 1; p.f |= F.FACE | F.TWINK;
        }
        K.cue('coin');
      }
      if (b > 1.25 && b < 2.6) {
        const n = K.rate(s, 0, 14, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.sparkle, u + r(-1.5, 1.5), peak + r(-0.5, 0.5), w + r(-1.5, 1.5), r(-0.5, 0.5), -r(0.3, 0.8), r(-0.5, 0.5), r(0.25, 0.4), r(1.2, 1.8), GOLD[i % 4]);
          p.f |= F.FACE | F.TWINK | F.SWAY; p.sw = 1;
        }
      }
      if (b > 2.1 && b < 2.75) {
        const n = K.rate(s, 1, 9, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.leaf, u + r(-1.2, 1.2), r(1.5, 5), w + r(-1.2, 1.2), r(-1, 1), 0, r(-1, 1), r(0.6, 0.9), r(1.2, 1.6), pc(s, i));
          p.g = 3; p.term = 1.2; p.drag = 1; p.f |= F.SWAY; p.sw = 3;
          FxKit.tumble(p, 3);
        }
      }
    },
  },

  /** WHALE BREACH: a big friendly whale leaps out of a pool behind the goal, sails over the bar spouting, and dives into the box. */
  whale: {
    dur: 3.2, still: 1.1, stageK: 0.26, run(K, s, a, b, dt) {
      const w = s.cw * 1.5;
      // Where its nose comes up and goes back down.
      const inU = WH_U0 + 0.7, outU = WH_U0 + WH_VU * WH_IN + 1;
      if (hit(a, b, 0)) {
        const p = K.add(SH.whale, WH_U0, WH_Y0, w, WH_VU, WH_VY, 0, 4.6, WH_T, 0xffffff);
        p.g = WH_G; p.f |= F.AIM | F.KEEP; p.emit = EMIT.rain; p.er = 10;
        pond(K, inU, w, 1.5);
        splash(K, s, inU, w, 1);
        K.cue('whoosh');
      }
      if (hit(a, b, WH_IN - 0.3)) pond(K, outU, w, 3 - WH_IN);
      if (b > 0.85 && b < 1.45) {
        // The spout, out of the blowhole on its back (just ahead of its middle), as it sails over the top.
        const vy = WH_VY - WH_G * b, l = Math.hypot(WH_VU, vy), du = WH_VU / l, dy = vy / l;
        const cu = WH_U0 + WH_VU * b, cy = WH_Y0 + WH_VY * b - 0.5 * WH_G * b * b;
        const hu = cu + du * 0.8 - dy * 0.9, hy = cy + dy * 0.8 + du * 0.9;
        const n = K.rate(s, 0, 70, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.blob, hu, hy, w + r(-0.2, 0.2), WH_VU * 0.7 + r(-0.8, 0.8), r(2.5, 4.5), r(-0.8, 0.8), r(0.3, 0.5), r(0.6, 0.9), WATER[1 + (i % 3)]);
          p.g = 12; p.drag = 0.5;
        }
      }
      if (hit(a, b, WH_IN)) {
        splash(K, s, outU, w, 1.3);
        flash(K, outU, 1, w, 4, WATER[2]);
        K.cue('boom');
      }
      if (b > WH_IN && b < WH_T) {
        const n = K.rate(s, 1, 40, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.blob, outU + r(-1, 1), 0.3, w + r(-1, 1), r(-2, 2), r(5, 9), r(-2, 2), r(0.3, 0.5), r(1, 1.4), WATER[i % 4]);
          p.g = 14; p.b = 0; p.f |= F.LAND;
        }
      }
    },
  },

  /** GHOST PARADE: friendly little ghosts float out of the goal mouth one by one and parade round both sides of the box, then fade. */
  ghosts: {
    dur: 3.4, still: 1.6, run(K, s, a, b) {
      const cu = 3.2, cw = s.cw * 0.4, R = 3.6;
      if (hit(a, b, 0)) {
        // A wisp of mist curling out of the net.
        for (let i = 0; i < 10; i++) {
          const p = K.add(SH.blob, r(-1.6, 0), r(0.3, 1.8), r(-3, 3), r(0.6, 1.6), r(0.4, 0.9), r(-0.4, 0.4), r(0.4, 0.65), r(0.6, 0.9), i % 2 ? pc(s, 1) : pc(s, 2));
          p.f |= F.PUFF; p.drag = 1.2;
        }
        K.cue('whoosh');
      }
      const mu = cu - R;
      for (let i = 0; i < GHOST_N; i++) {
        const t = 0.05 + i * 0.18;
        if (!hit(a, b, t)) continue;
        // Round a ring over the box from the goal mouth, every other one the other way, so two lines parade round
        // either side and meet out front (an orbit runs in world angles).
        const y = 1.7 + (i % 2) * 0.5;
        const g = K.add(SH.ghost, cu, y, cw, 0, 0, 0, r(1.45, 1.7), 1.7, i === 4 ? pc(s, 2) : pc(s, i % 2));
        K.orbit(g, 0, R, (i % 2 ? 1.9 : -1.9), 0.25, 0.4, Math.atan2(-s.fz, -s.fx));
        g.f |= F.FACE | F.POP | F.WOB; g.wob = 0.2; g.emit = EMIT.glint; g.er = 3; g.pal = s.pal; g.die = DIE.sparkle;
        // A little puff where it comes out.
        puff(K, mu, y, cw, 0.6, 0.3, 0, 0.6, 0.45, pc(s, 1));
        if (i % 3 === 0) K.cue('pop');
      }
    },
  },

  // ---------------------------------------------------------------- the big three

  /** T REX: the ground behind the goal bursts open and a T Rex smashes up over the net, ROARS down the pitch, stamps and goes back under. */
  trex: {
    dur: 2.8, still: 1.05, stageK: 0.25, run(K, s, a, b, dt) {
      // (The shop's lens looks into the goal and has no ground behind it: there it comes up through the goal mouth.)
      const shop = s.k < 0.5;
      const u = shop ? 1.6 : REX_U, w = s.cw * (shop ? 0.4 : 1.2);
      // Its heading: out of the goal, turned so the lens has it three quarters on, all jaws.
      const turn = Math.max(-0.65, Math.atan2(Math.abs(s.lw), s.lu) - 1.03);
      const du = Math.cos(turn), dw = Math.sin(turn) * s.cw;
      if (hit(a, b, 0)) {
        turf(K, u, w, 34, 13, 6);
        for (let i = 0; i < 12; i++) puff(K, u + r(-1.4, 1.4), 0.3, w + r(-1.8, 1.8), r(-2, 2.5), r(1.5, 4), r(-2.5, 2.5), r(0.9, 1.5), r(0.7, 1.1), DUST[i % 3]);
        // The broken earth it stands in.
        for (let i = 0; i < 11; i++) {
          const ang = (i / 11) * TAU;
          const p = K.add(SH.rock, u + Math.cos(ang) * 1.5, 0.05, w + Math.sin(ang) * 2, 0, 0, 0, r(0.7, 1.15), REX_END + r(0, 0.15), 0xffffff);
          p.f |= F.POP | F.KEEP; p.ry = r(0, TAU); p.rx = r(-0.4, 0.4); p.delay = r(0.02, 0.12);
        }
        K.cue('boom');
      }
      if (dt > 0 && b < REX_END + 0.05) {
        RIG.u = u; RIG.w = w; RIG.du = du; RIG.dw = dw;
        poseRex(K, b);
      }
      if (hit(a, b, REX_UP - 0.06)) dustRing(K, u, w, 16, 7);
      if (hit(a, b, REX_ROAR)) {
        K.cue('crack');
        K.cue('boom');
      }
      const M = REX_MOUTH;
      if (b > REX_ROAR && b < REX_SHUT - 0.1 && dt > 0) {
        // The roar you can see: rings of sound out of its mouth, dust and grass blown away down the pitch.
        const n = K.rate(s, 0, 8, dt);
        for (let i = 0; i < n; i++) {
          const p = K.add(SH.ring, M.u + M.du * 0.6, M.y + M.dy * 0.6, M.w + M.dw * 0.6, M.du * 11, M.dy * 11, M.dw * 11, 1, 0.42, 0xffffff);
          K.aim(p, M.du, M.dy, M.dw); p.gs = 6.5 * s.k;
        }
        const g = K.rate(s, 1, 60, dt);
        for (let i = 0; i < g; i++) {
          const v = r(7, 14);
          if (i % 2) puff(K, r(0.2, 1.5), r(0.2, 0.6), w * 0.5 + r(-3.4, 3.4), v * M.du, r(0.5, 1.5), v * M.dw + r(-2, 2), r(0.45, 0.8), r(0.5, 0.8), DUST[(b * 40 | 0) % 3]);
          else {
            const p = K.add(SH.cube, r(0, 2), 0.1, w * 0.5 + r(-3.6, 3.6), v * M.du, r(2, 5), v * M.dw + r(-2, 2), r(0.14, 0.26), r(0.7, 1), GRASS[(b * 60 | 0) % 4]);
            p.g = 10; p.b = 0.2;
            FxKit.tumble(p, 12);
          }
        }
      }
      if (hit(a, b, REX_SHUT)) K.cue('pop');
      if (hit(a, b, REX_STAMP)) {
        // The stamp: a ring of dust, everything on the grass jumps.
        const ring = K.add(SH.ring, u + 0.6, 0.05, w + s.cw, 0, 0, 0, 2, 0.6, 0xf2ead6);
        ring.f |= F.FLAT; ring.gs = 26 * s.k;
        dustRing(K, u + 0.6, w + s.cw, 20, 11);
        turf(K, u + 0.6, w + s.cw, 18, 9, 7);
        K.cue('boom');
      }
      if (b > REX_DOWN && b < REX_END) {
        const n = K.rate(s, 2, 34, dt);
        for (let i = 0; i < n; i++) puff(K, u + r(-1.5, 1.8), 0.3, w + r(-2.2, 2.2), r(-1.5, 2), r(1, 3), r(-2, 2), r(0.8, 1.3), r(0.6, 0.8), DUST[i % 3]);
      }
    },
  },

  /** KRAKEN: the box floods, great suckered arms burst up round the goal and curl over it, SLAM, heave it down and drag back under. */
  kraken: {
    dur: 3, still: 1.32, stageK: 0.24, run(K, s, a, b, dt) {
      const cw = s.cw, hu = KR_U, hw = headW(s);
      if (hit(a, b, 0)) {
        // The sea it comes up out of.
        const sea = K.add(SH.disc, 3.4, 0.03, cw * 0.3, 0, 0, 0, 9.6, KR_END, WATER[0]);
        sea.sz = 0.2; sea.f |= F.FLAT | F.POP | F.KEEP;
        const foam = K.add(SH.ring, 3.4, 0.05, cw * 0.3, 0, 0, 0, 10.7, KR_END, WATER[2]);
        foam.sz = 0.55; foam.f |= F.FLAT | F.POP | F.KEEP;
        for (const sd of SIDES) {
          const p = K.add(SH.disc, 0.3, 0.02, sd * 5.4, 0, 0, 0, 2.6, KR_END, WATER[1]);
          p.sz = 0.5; p.f |= F.FLAT | F.POP | F.KEEP;
        }
        K.cue('whoosh');
      }
      for (let i = 0; i < ARM_N; i++) {
        const o = i * 8;
        armAt(s, i);
        const au = ARM_AT.u, aw = ARM_AT.w;
        if (hit(a, b, ARMS[o + 6] + 0.05)) {
          spray(K, au, 0.3, aw, 12, 4, 9);
          for (let j = 0; j < 2; j++) puff(K, au, 0.4, aw, r(-1, 1), r(1, 2.5), r(-1, 1), r(0.8, 1.1), 0.6, 0xffffff);
          if (i === 1) K.cue('boom');
        }
        if (dt > 0 && b < KR_END) poseArm(K, s, i, b);
      }
      if (dt > 0 && b > 0.2 && b < KR_END) {
        // Its head, glaring at the lens, bobbing up between its arms.
        const up = burst(0.22, 0.7, b), sink = ease(KR_SINK, KR_END - 0.1, b);
        const p = K.pose(SH.kraken, hu, -3.6 * (1 - up) - 3.9 * sink - 0.15 + Math.sin(b * 6) * 0.08, hw, 3.7);
        K.aim(p, s.lu + 0.3, 0, s.lw);
        p.rz = Math.sin(b * 4.5) * 0.05;
      }
      if (hit(a, b, 0.3)) spray(K, hu, 0.3, hw, 16, 4.5, 8);
      if (hit(a, b, KR_OVER)) K.cue('whoosh');
      if (hit(a, b, KR_SLAM)) {
        // The slam: water off every arm, along the bar and behind the net.
        for (let i = 0; i < 5; i++) {
          const bw = -3.6 + i * 1.8;
          spray(K, r(-0.4, 0.2), 2.9, bw, 9, 6, 7);
          spray(K, -2.6, 0.4, bw, 5, 5, 8);
        }
        for (let i = 0; i < 9; i++) puff(K, r(-1.5, 0.5), r(2.4, 3), r(-3.8, 3.8), r(-1, 3), r(0.5, 2.5), r(-1.5, 1.5), r(0.8, 1.2), r(0.5, 0.8), i % 2 ? 0xffffff : WATER[2]);
        for (let i = 0; i < 2; i++) {
          const p = K.add(SH.ring, 1.5, 0.22 + i * 0.05, 0, 0, 0, 0, 4, 0.45 + i * 0.12, i ? WATER[2] : 0xffffff);
          p.f |= F.FLAT; p.gs = (22 - i * 7) * s.k; p.delay = i * 0.08;
        }
        flash(K, 0, 2.6, 0, 3, WATER[2]);
        K.cue('boom');
      }
      if (b > KR_SLAM && b < KR_SINK) {
        // Heaving: water runs off the arms and the sea boils.
        const n = K.rate(s, 0, 46, dt);
        for (let i = 0; i < n; i++) {
          if (i % 2) spray(K, r(-1.5, 2), r(2, 3), r(-3.6, 3.6), 1, 2, 2);
          else {
            const p = K.add(SH.bubble, r(0.5, 7), 0.2, r(-4, 4) + cw * 0.3, 0, r(0.8, 1.8), 0, r(0.3, 0.6), r(0.5, 0.8), WATER[2]);
            p.f |= F.POP; p.die = DIE.bubble;
          }
        }
      }
      if (hit(a, b, KR_SINK + 0.28)) {
        for (let i = 0; i < 3; i++) spray(K, 2.4 + i * 0.4, 0.3, (i - 1) * 2.8, 10, 4, 9);
        spray(K, hu, 0.3, hw, 14, 4, 9);
        K.cue('boom');
      }
    },
  },

  /** CANDY RAIN: a giant gumball machine pops up in the goal, rattles and BURSTS; gumballs bounce everywhere and sweets and giant lollipops rain down. */
  candyrain: {
    dur: 3, still: 1.45, stageK: 0.3, run(K, s, a, b, dt) {
      const u = 1.5, w = s.cw * 0.9, base = 2.9, globe = 2.9, gy = base * 0.84 + globe * 0.44;
      // Its front turned to the lens.
      const du = s.lu + 0.3, dw = s.lw;
      if (hit(a, b, 0)) {
        const m = K.add(SH.gumbase, u, 0, w, 0, 0, 0, base, 2.9, 0xffffff);
        K.aim(m, du, 0, dw); m.f |= F.POP | F.KEEP;
        // (Dust to either side only: its front is what you are meant to see.)
        for (let i = 0; i < 8; i++) {
          const sd = i % 2 ? 1 : -1;
          puff(K, u - dw * sd * 1.2, 0.25, w + du * sd * 1.2, -dw * sd * r(2, 5), r(0.4, 1.2), du * sd * r(2, 5), r(0.45, 0.7), r(0.4, 0.6), DUST[i % 3]);
        }
        K.cue('pop');
      }
      // (`a`, not `b`: the match runs a show through in four long steps before kick off to build its props, and the
      // globe has to be in one of them.)
      if (dt > 0 && a < GUM_POP) {
        // The globe, shaking harder and harder, the lid jumping on top of it.
        const pop = burst(0.03, 0.24, b), k = ease(0.22, GUM_POP, b);
        const jig = Math.sin(b * 62) * 0.09 * k, hop = Math.abs(Math.sin(b * 41)) * 0.16 * k, swell = globe * pop * (1 + 0.14 * k * k);
        const heap = K.pose(SH.gumballs, u + jig * du, gy * pop, w + jig * dw, swell * 0.985);
        K.aim(heap, du, 0, dw); heap.rz = jig * 0.8;
        const glass = K.pose(SH.gumglobe, u + jig * du, gy * pop, w + jig * dw, swell);
        K.aim(glass, du, 0, dw); glass.rz = jig * 0.8;
        const lid = K.pose(SH.cube, u + jig * du, (gy + globe * 0.5) * pop + hop, w + jig * dw, 1.5 * pop, 0xe8283c);
        lid.sy = 0.3; K.aim(lid, du, 0, dw); lid.rz = -jig;
        const knob = K.pose(SH.cube, u + jig * du, (gy + globe * 0.5) * pop + hop + 0.38, w + jig * dw, 0.5 * pop, 0xe6ebf2);
        K.aim(knob, du, 0, dw); knob.rz = -jig;
      }
      // Two gumballs out of the flap while it rattles.
      for (let i = 0; i < CHUTE_CUES.length; i++) {
        if (!hit(a, b, CHUTE_CUES[i])) continue;
        const p = K.add(SH.gumball, u + du * 1.4, 0.6, w + dw * 1.4, du * 3, 3, dw * 3, 0.5, 2, pc(s, i));
        p.g = 14; p.b = 0.6;
        K.cue('coin');
      }
      if (hit(a, b, GUM_POP)) {
        // BURST: glass flies, the lid goes up like a cork, and out come the gumballs.
        flash(K, u, gy, w, 6, 0xfff0f8);
        const ring = K.add(SH.ring, u, gy, w, 0, 0, 0, 2, 0.4, 0xffffff);
        ring.f |= F.FACE; ring.gs = 24 * s.k;
        const lid = K.add(SH.cube, u, gy + globe * 0.5, w, -1.5, 13, s.cw * -1.2, 1.5, 2.1, 0xe8283c);
        lid.sy = 0.3; lid.g = 14; lid.b = 0.35; lid.wx = 7; lid.wz = 5;
        for (let i = 0; i < 18; i++) {
          const ang = Math.random() * TAU, v = r(4, 9);
          const p = K.add(SH.shard, u + Math.cos(ang), gy + r(-0.8, 0.8), w + Math.sin(ang), Math.cos(ang) * v, r(2, 7), Math.sin(ang) * v, r(0.4, 0.7), r(0.8, 1.2), i % 2 ? 0xeaf8ff : 0xb8ecff);
          p.g = 14; p.b = 0.3;
          FxKit.tumble(p, 11);
        }
        for (let i = 0; i < 74; i++) {
          const ang = Math.random() * TAU, v = r(1.5, 9);
          const p = K.add(SH.gumball, u + Math.cos(ang) * r(0, 0.9), gy + r(-0.8, 0.9), w + Math.sin(ang) * r(0, 0.9), Math.cos(ang) * v + 2, r(3, 11), Math.sin(ang) * v, r(0.42, 0.66), r(1.7, 2.3), pc(s, i));
          p.g = 14; p.b = 0.62;
        }
        K.cue('boom');
        K.cue('pop');
      }
      // The rain: wrapped sweets and gumballs, bouncing where they land.
      if (b > GUM_POP + 0.12 && b < 2.2) {
        const n = K.rate(s, 0, 48, dt);
        for (let i = 0; i < n; i++) {
          const ball = Math.random() < 0.35;
          const p = K.add(ball ? SH.gumball : SH.candy, r(-1, 9.5), r(9.5, 12), r(-6, 6), 0, -r(3, 6), 0, ball ? r(0.45, 0.62) : r(0.8, 1.1), r(1.5, 2), pick(s.pal));
          p.g = 14; p.b = ball ? 0.6 : 0.4;
          // (Turning as they fall but always side on: a wrapped sweet seen end on is a brick.)
          if (!ball) { p.f |= F.FACE; p.rz = r(0, TAU); p.wz = r(-6, 6); }
        }
      }
      // Giant lollipops: down out of the sky stick first, and there they stand, wobbling.
      for (let i = 0; i < LOLLIES.length; i++) {
        const L = LOLLIES[i], T = 0.42, land = L[3], size = L[2];
        const lu = L[0], lw = L[1] * s.cw;
        if (hit(a, b, land - T)) {
          const p = K.add(SH.lolly, lu, 9 - 0.12 * size, lw, 0, -9 / T, 0, size, T, 0xffffff);
          p.f |= F.FACEY; p.gs = HOLD;
        }
        if (hit(a, b, land)) {
          const p = K.add(SH.lolly, lu, -0.12 * size, lw, 0, 0, 0, size, 2.95 - land, 0xffffff);
          p.f |= F.FACEY | F.KEEP | F.WOB; p.wob = 0.16;
          turf(K, lu, lw, 5, 5, 3);
          puff(K, lu, 0.2, lw, 0, 0.6, 0, 0.6, 0.35, DUST[i % 3]);
          if (i % 2 === 0) K.cue('pop');
        }
      }
    },
  },
};

/** The show for a goal explosion id, or null ('club' and anything unknown: the match's own burst in kit colours). */
export function goalShow(id: string | undefined): GoalShowDef | null {
  return (id && Object.prototype.hasOwnProperty.call(GOAL_SHOWS, id) ? GOAL_SHOWS[id] : null);
}
