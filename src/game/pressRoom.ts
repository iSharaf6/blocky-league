/**
 * THE PRESS CONFERENCE, as a running order (meta/press.ts has the questions and what the answers do). The manager and
 * your captain behind a table of microphones, seven reporters in front of them. For each question: a reporter stands
 * and asks, the captain's mood shows over his head, you pick FIERCE, COOL or BALANCED, the manager ACTS it (one of
 * three ways each, never the same way twice running). An answer they loved, or a promise of a win, gets the reporters'
 * own picture: a storm of flashes, notes in the air. Then one card says what it was all worth.
 *
 * This file is the clock, the choreography and the lens with no drawing in it, so the tests can check them;
 * render/pressStage.ts draws it and ui/pressRoom.ts runs it. Metres, the table facing +z, the reporters facing back.
 */
import type { Fit, PressMood, PressTone } from '../meta/press';
import { newPose, type PuppetPose } from './sideShow';

// ------------------------------------------------------------------ the running order

export type PressPhase = 'intro' | 'ask' | 'choose' | 'act' | 'room' | 'done';

/** How long each part holds by itself. 'choose' and 'done' wait for you (no clock ever runs on a decision). */
export const PRESS_S: { readonly [p in PressPhase]: number } = { intro: 1.3, ask: 0.95, choose: Infinity, act: 1.45, room: 1.5, done: Infinity };
/** ...and before an ordinary match, which must not keep anybody waiting: about ten seconds, quick answers and all. */
export const PRESS_QUICK_S: { readonly [p in PressPhase]: number } = { intro: 0.9, ask: 0.75, choose: Infinity, act: 1.15, room: 1.35, done: Infinity };
/** With no cut to the reporters after it, the act holds this much longer: what the answer was worth is read there. */
export const ACT_READ_S = 0.35;
/** A tap this soon after a cut is the last tap still landing, not an answer to the new picture. */
export const TAP_GUARD_S = 0.28;
/** An answer counts from here on: a finger tapping its way through must not pick one as it slides in under it. */
export const ANSWER_FROM_S = 0.4;
/** The moment in an act that lands (the hand on the table, the shades on his nose, the nod): the verdict pops with it. */
export const HIT_S = 0.42;

/** The conference's clock: which part is on, for how long, at which question. */
export class PressClock {
  phase: PressPhase = 'intro';
  /** Seconds into the part on now, and into the whole thing. */
  t = 0;
  time = 0;
  i = 0;
  tone: PressTone = 'balanced';
  /** The answer on now is one the reporters are shown for: one they loved, or a promise. */
  seen = true;
  readonly s: { readonly [p in PressPhase]: number };

  /** `quick`: before an ordinary match. */
  constructor(readonly n: number, quick = false) {
    this.s = quick ? PRESS_QUICK_S : PRESS_S;
  }

  /** Seconds the part on now holds. */
  get hold(): number {
    return this.s[this.phase] + (this.phase === 'act' && !this.seen ? ACT_READ_S : 0);
  }

  private go(p: PressPhase): void {
    this.phase = p;
    this.t = 0;
  }

  /** That question is dealt with: the next one, or the last card. */
  private answered(): void {
    if (this.i + 1 < this.n) {
      this.i++;
      this.go('ask');
    } else this.go('done');
  }

  /** On to the next part. */
  private next(): void {
    switch (this.phase) {
      case 'intro': this.go(this.n > 0 ? 'ask' : 'done'); break;
      case 'ask': this.go('choose'); break;
      case 'act':
        if (this.seen) this.go('room');
        else this.answered();
        break;
      case 'room': this.answered(); break;
      default: break;
    }
  }

  /** True when a new part began. */
  tick(dt: number): boolean {
    this.t += dt;
    this.time += dt;
    if (this.t < this.hold) return false;
    this.next();
    return true;
  }

  /** A tap anywhere that isn't an answer: on with it. True when it moved. */
  tap(): boolean {
    if (this.phase === 'choose' || this.phase === 'done' || this.t < TAP_GUARD_S) return false;
    // (An act is always seen to land: a quick tap goes straight to the room's answer, a second one past it.)
    if (this.phase === 'act' && this.t < HIT_S + 0.2) return false;
    this.next();
    return true;
  }

  /** The answer (`seen`: the reporters are shown for it). False when there is nothing to answer yet. */
  answer(tone: PressTone, seen = true): boolean {
    if (this.phase !== 'choose' || this.t < ANSWER_FROM_S) return false;
    this.tone = tone;
    this.seen = seen;
    this.go('act');
    return true;
  }
}

/** Seconds a whole conference of `n` questions takes someone who picks an answer after `think` seconds, `loved` of them right, and taps on. */
export function pressLength(n: number, think: number, tapping: boolean, quick = false, loved = n): number {
  const s = quick ? PRESS_QUICK_S : PRESS_S;
  if (tapping) return 0.7 + n * (0.45 + think + (HIT_S + 0.45)) + loved * 0.6 + 1.2;
  return s.intro + n * (s.ask + think + s.act) + loved * s.room + (n - loved) * ACT_READ_S + 1.2;
}

// ------------------------------------------------------------------ who is in the room

export type Gear = 'notepad' | 'mic' | 'camera' | 'phone' | 'pencil';

export interface Reporter {
  name: string;
  paper: string;
  gear: Gear;
  /** The colour of their microphone cube and lanyard. */
  colour: number;
  /** A child's size. */
  small?: boolean;
}

/** The regulars: the front row (0..3), then the back row. */
export const REPORTERS: readonly Reporter[] = [
  { name: 'DOT SCOOP', paper: 'THE DAILY CUBE', gear: 'notepad', colour: 0xffd23a },
  { name: 'MAX VOLUME', paper: 'PIXEL RADIO', gear: 'mic', colour: 0xff8a2b },
  { name: 'IRIS TALL', paper: 'VOXEL SPORT', gear: 'mic', colour: 0x2bb5a8 },
  { name: 'CLICK MCGEE', paper: 'SNAP NEWS', gear: 'camera', colour: 0x8a5cf6 },
  { name: 'OLD BERT', paper: 'THE TOWN HERALD', gear: 'notepad', colour: 0x3cc15a },
  { name: 'PIP, AGE 9', paper: 'THE SCHOOL PAPER', gear: 'pencil', colour: 0xff5ca8, small: true },
  { name: 'VIV LIVE', paper: 'GOAL CHAT', gear: 'phone', colour: 0x5cc8f5 },
];

export const REPORTER_AT: readonly { x: number; z: number }[] = [
  { x: -2.35, z: 3.7 }, { x: -0.8, z: 3.7 }, { x: 0.8, z: 3.7 }, { x: 2.35, z: 3.7 },
  { x: -1.6, z: 5.1 }, { x: 0, z: 5.1 }, { x: 1.6, z: 5.1 },
];

/** Who asks question `i` of conference `n`: the school paper's own question is always Pip's; nobody asks twice in one. */
export function askerOf(id: string, i: number, n: number): number {
  if (id === 'any-school') return 5;
  const order = [1, 4, 2, 0, 6, 3];
  return order[(n * 2 + i) % order.length];
}

/** Which of its three ways a tone is acted: never the way it was acted last time. */
export const ACTS = 3;
export function pickAct(k: number, last: number): number {
  const v = ((k % ACTS) + ACTS) % ACTS;
  return v === last ? (v + 1) % ACTS : v;
}

// ------------------------------------------------------------------ the set

export const SEAT_X = 0.98;
export const HIP_Y = 0.62;
export const TABLE = { y: 0.92, z: 0.66, w: 4.4, d: 0.74 } as const;
export const WALL_Z = -1.6;
export const BACK_Z = 7.4;
/** A body's hip over his boots (render/characters.ts: 5 voxels of 0.075 at 1.15). */
const HIP_M = 5 * 0.075 * 1.15;

export interface PressLens {
  px: number; py: number; pz: number;
  tx: number; ty: number; tz: number;
  fov: number;
  /** How far the picture is moved to the left, as a share of the frame's width: the cards have the right of it. */
  shift: number;
}

/** What a face says (render/sceneStage.ts draws them; null is his own). */
export type PressFace = 'angry' | 'sad' | 'shout' | 'happy' | 'sleep' | 'shock' | 'joy' | 'worry';
const MOOD_FACE: { readonly [m in PressMood]: PressFace } = { nervous: 'worry', angry: 'angry', buzzing: 'happy', down: 'sad' };

/** Everything the stage draws in a frame. */
export interface PressFrame {
  manager: PuppetPose;
  captain: PuppetPose;
  crew: PuppetPose[];
  managerFace: PressFace | null;
  captainFace: PressFace | null;
  crewFace: (PressFace | null)[];
  lens: PressLens;
  /** The lens is among the reporters, on the table (only their hands are in the picture), or the reporters are in it too. */
  onTable: boolean;
  asker: number;
  /** The shades: 0 not there, 1 on his nose (over 1: still falling, that many head heights up). */
  shades: number;
  /** Everything on the table, thrown up this high (m), and how far the bottle has gone over (0..1). */
  hop: number;
  topple: number;
  /** The sound man's microphone: down by this much, and whose head it is over (-1 the manager's, 1 the captain's). */
  boom: number;
  boomX: number;
  /** A microphone in the manager's fist (over 0: it is there). */
  fist: number;
  /** The mug: 0 on the table, 1 at his mouth. */
  mug: number;
  /** The papers squared on the table (his hands lift them), 0..1. */
  papers: number;
  /** The captain's mood: how big the thing over his head is (0 gone). */
  mood: number;
  /** The tumbleweed's way across, 0..1 (under 0: not there). */
  weed: number;
  /** Notes thrown in the air, seconds since (under 0: none). */
  notes: number;
  /** Cameras going off, 0..1. */
  flash: number;
}

export function newPressFrame(): PressFrame {
  return {
    manager: newPose(), captain: newPose(), crew: REPORTERS.map(() => newPose()),
    managerFace: null, captainFace: null, crewFace: REPORTERS.map(() => null),
    lens: { px: 0, py: 2, pz: 6, tx: 0, ty: 1.3, tz: 0, fov: 30, shift: 0 }, onTable: true, asker: 0,
    shades: 0, hop: 0, topple: 0, boom: 0, boomX: 1, fist: 0, mug: 0, papers: 0, mood: 0, weed: -1, notes: -1, flash: 0,
  };
}

export interface PressCue {
  phase: PressPhase;
  t: number;
  time: number;
  mood: PressMood;
  tone: PressTone;
  act: number;
  fit: Fit;
  asker: number;
  /** How the whole thing went, for the last picture (right answers over questions). */
  good: number;
}

// ------------------------------------------------------------------ small helpers

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm = (a: number, b: number, v: number): number => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Past the mark and back on to it: a hit that settles. */
const spring = (t: number, rate = 16, fall = 7): number => (t <= 0 ? 0 : 1 - Math.cos(t * rate) * Math.exp(-t * fall));
const bounce = (t: number, up: number, g = 9.8): number => {
  // A thing thrown up at `up` m/s: once, then a small second hop.
  if (t <= 0) return 0;
  const first = (2 * up) / g;
  if (t < first) return up * t - 0.5 * g * t * t;
  const u = t - first;
  const again = up * 0.35;
  return u < (2 * again) / g ? again * u - 0.5 * g * u * u : 0;
};

function sit(p: PuppetPose, x: number, z: number, yaw = 0): PuppetPose {
  p.on = true;
  p.x = x; p.y = HIP_Y - HIP_M; p.z = z; p.yaw = yaw;
  p.lean = p.roll = p.torso = p.twist = p.head = p.headYaw = p.headRoll = p.legL = p.legR = p.spread = 0;
  p.sit = 1;
  p.aly = p.ary = 0;
  p.alz = p.arz = 1.02;
  p.alx = 0.12; p.arx = -0.12;
  return p;
}

/** Both arms: `out` to the side, `up` forward and up (1.4 level, 2.75 overhead). */
function arms(p: PuppetPose, out: number, up: number, k = 1): void {
  const s = up > 1.57 ? -1 : 1;
  p.alx = mix(p.alx, out * s, k); p.arx = mix(p.arx, -out * s, k);
  p.alz = mix(p.alz, up, k); p.arz = mix(p.arz, up, k);
}

/** Up on his chair by `k` (its seat is 0.56 m off the floor, and these legs are short: standing up is standing on it). */
const CHAIR_UP = 0.56 - (HIP_Y - HIP_M);
function rise(p: PuppetPose, k: number): void {
  p.sit = 1 - k;
  p.y += k * CHAIR_UP;
}

// ------------------------------------------------------------------ the manager

function managerIdle(p: PuppetPose, t: number, time: number, mood: PressMood): void {
  sit(p, -SEAT_X, 0);
  p.head = 0.02 + Math.sin(time * 1.7) * 0.03;
  // He looks across at his captain, then back at the room: read him too.
  const look = sm(0.35, 0.7, t % 3.4) * (1 - sm(1.5, 1.9, t % 3.4));
  p.headYaw = 0.62 * look;
  p.lean = -0.05 - 0.02 * Math.sin(time * 1.1);
  // One hand drums on the table.
  p.arz = 1.02 + Math.max(0, Math.sin(time * 11)) * 0.09 * (1 - look);
  if (mood === 'buzzing') p.headRoll = Math.sin(time * 2.4) * 0.05;
}

function managerAct(p: PuppetPose, f: PressFrame, tone: PressTone, act: number, t: number, time: number): void {
  sit(p, -SEAT_X, 0);
  const h = t - HIT_S;
  const settle = sm(1.35, 1.9, t);
  if (tone === 'fierce') {
    if (act === 0) {
      // Both fists right up, and down on the table: everything on it jumps.
      const up = sm(0, 0.26, t);
      const down = sm(HIT_S - 0.12, HIT_S, t);
      rise(p, up * (1 - settle * 0.9));
      p.lean = mix(0.16 * up, -0.34, down) * (1 - settle * 0.6);
      p.head = mix(0.25 * up, 0.16, down);
      arms(p, mix(0.25, 0.1, down), mix(mix(1.02, 2.85, up), 1.18, down));
      if (h > 0) p.y += Math.max(0, Math.sin(h * 20)) * 0.05 * Math.exp(-h * 5);
      p.headYaw = h > 0.25 ? Math.sin(h * 5) * 0.28 * (1 - settle) : 0;
    } else if (act === 1) {
      // Up on his chair, one fist in the air, beating time to every word.
      const up = sm(0.04, 0.34, t);
      rise(p, up);
      p.lean = -0.12 * up;
      const beat = h > 0 ? Math.max(0, Math.sin(h * 13)) * Math.exp(-h * 1.1) : 0;
      p.arz = mix(1.02, 2.72 - beat * 0.75, sm(0.12, HIT_S, t));
      p.arx = mix(-0.12, 0.62, up);
      p.alz = 1.0;
      p.head = 0.12 * up - beat * 0.16;
      p.headYaw = Math.sin(t * 4.2) * 0.3 * up;
    } else {
      // The microphone in his fist, right up to his mouth: the ROAR.
      const grab = sm(0.05, 0.28, t);
      f.fist = grab;
      const roar = sm(HIT_S - 0.1, HIT_S, t) * (1 - sm(1.2, 1.5, t));
      rise(p, 0.65 * grab);
      p.arz = mix(1.02, 1.92, grab);
      p.ary = 0.75 * grab;
      p.arx = -0.05;
      p.alz = mix(1.02, 2.55, roar);
      p.alx = -0.55 * roar;
      p.lean = mix(0.12 * grab, -0.28, roar);
      p.head = mix(0, 0.34, roar) + Math.sin(time * 46) * 0.035 * roar;
      p.x += Math.sin(time * 52) * 0.014 * roar;
    }
    return;
  }
  if (tone === 'cool') {
    // The shades drop out of nowhere and land on his nose; the rest is how relaxed he is about it.
    f.shades = t < 0.1 ? 0 : t < HIT_S ? 1 + (1 - sm(0.1, HIT_S, t)) * 2.6 : 1;
    const nod = h > 0 ? Math.sin(Math.min(h, 0.4) * 7.85) * 0.12 * Math.exp(-h * 3) : 0;
    if (act === 0) {
      // Right back, both hands behind his head.
      const back = sm(0.05, HIT_S + 0.1, t);
      p.lean = 0.3 * back;
      p.z -= 0.12 * back;
      p.alz = p.arz = mix(1.02, 2.5, back);
      p.alx = -0.95 * back; p.arx = 0.95 * back;
      p.aly = 0.5 * back; p.ary = -0.5 * back;
      p.head = -0.14 * back - nod;
    } else if (act === 1) {
      // Boots up on the table, arms folded.
      const up = sm(0.08, HIT_S, t);
      p.lean = 0.34 * up;
      p.z -= 0.3 * up;
      p.y += 0.26 * up;
      p.legL = 0.18 * up; p.legR = 0.34 * up;
      p.alz = p.arz = mix(1.02, 1.28, up);
      p.aly = -1.05 * up; p.ary = 1.05 * up;
      p.head = -0.2 * up - nod;
    } else {
      // A slow sip of tea.
      const sip = sm(0.12, HIT_S, t) * (1 - sm(1.05, 1.35, t));
      f.mug = sip;
      p.lean = 0.12 * sip;
      p.arz = mix(1.02, 2.0, sip);
      p.ary = 0.72 * sip;
      p.head = 0.2 * sip - nod;
      p.alz = 1.02;
    }
    return;
  }
  // BALANCED.
  const nods = h > -0.1 ? Math.sin(Math.max(0, h + 0.1) * 9) * 0.13 * Math.exp(-Math.max(0, h) * 0.8) : 0;
  if (act === 0) {
    // Open hands, wide, and a nod: this is how it is.
    const open = sm(0.05, HIT_S, t) * (1 - settle * 0.7);
    p.alz = p.arz = mix(1.02, 1.28, open);
    p.alx = mix(0.12, 0.85, open); p.arx = mix(-0.12, -0.85, open);
    p.lean = -0.1 * open;
    p.head = -nods;
    p.headYaw = Math.sin(t * 3.2) * 0.3 * open;
  } else if (act === 1) {
    // He picks his papers up and squares them on the table: tap, tap.
    const lift = sm(0.02, 0.24, t);
    const tap = Math.max(0, Math.sin((t - 0.24) * 17)) * 0.16 * (t > 0.24 && t < 1.05 ? 1 : 0);
    f.papers = lift * (1 - sm(1.2, 1.45, t));
    p.alz = p.arz = mix(1.02, 1.3 + tap, lift);
    p.aly = -0.42 * lift; p.ary = 0.42 * lift;
    p.alx = p.arx = 0;
    p.head = -0.16 * lift - nods * 0.6;
  } else {
    // A hand on his captain's shoulder, and a nod to him.
    const turn = sm(0.04, HIT_S, t) * (1 - sm(1.3, 1.6, t) * 0.4);
    p.x += 0.34 * turn;
    p.yaw = 0.42 * turn;
    p.arz = 1.02;
    p.alz = mix(1.02, 1.5, turn);
    p.alx = mix(0.12, -0.55, turn);
    p.headYaw = 0.55 * turn;
    p.head = -nods;
    p.lean = -0.06 * turn;
  }
}

// ------------------------------------------------------------------ the captain

function captainMood(p: PuppetPose, mood: PressMood, k: number, time: number): void {
  switch (mood) {
    case 'nervous':
      // Shoulders up, hands at his mouth, shaking, looking left and right.
      arms(p, 0, mix(1.02, 1.95, k));
      p.aly = -0.62 * k; p.ary = 0.62 * k;
      p.headYaw = Math.sin(time * 3.1) * 0.34 * k;
      p.head = -0.1 * k;
      p.x += Math.sin(time * 38) * 0.011 * k;
      p.headRoll = Math.sin(time * 31) * 0.03 * k;
      break;
    case 'angry':
      // Arms folded, leaning in, his head trembling like a kettle.
      p.alz = p.arz = mix(1.02, 1.32, k);
      p.aly = -1.0 * k; p.ary = 1.0 * k;
      p.lean = -0.16 * k;
      p.head = 0.08 * k + Math.sin(time * 42) * 0.028 * k;
      p.headRoll = Math.sin(time * 37) * 0.03 * k;
      p.y += Math.max(0, Math.sin(time * 8)) * 0.02 * k;
      break;
    case 'buzzing':
      // Bobbing in his seat, a hand up waving to everybody, his nose in the air.
      p.y += Math.abs(Math.sin(time * 5.2)) * 0.1 * k;
      p.lean = 0.12 * k;
      p.head = 0.16 * k;
      p.headYaw = Math.sin(time * 2.1) * 0.42 * k;
      p.headRoll = Math.sin(time * 5.2) * 0.12 * k;
      p.arz = mix(1.02, 2.5, k);
      p.arx = (0.75 + Math.sin(time * 10.4) * 0.28) * k;
      break;
    case 'down':
      // His chin on his chest, his arms flat on the table, one long sigh after another.
      p.lean = (-0.15 + Math.sin(time * 1.3) * 0.03) * k;
      p.head = -0.2 * k;
      p.headRoll = 0.09 * k;
      p.alz = p.arz = mix(1.02, 1.12, k);
      p.y -= 0.05 * k;
      break;
  }
}

function captainAct(p: PuppetPose, c: PressCue, h: number): void {
  sit(p, SEAT_X, 0);
  const hit = sm(0, 0.16, h);
  if (c.fit === 'best') {
    captainMood(p, c.mood, 1 - hit, c.time);
    // He is with you: how depends on what you said.
    if (c.tone === 'fierce') {
      rise(p, 0.8 * hit);
      p.arz = mix(p.arz, 2.55 + Math.sin(c.time * 15) * 0.32, hit);
      p.arx = mix(p.arx, 0.3, hit);
      p.y += Math.abs(Math.sin(c.time * 7.5)) * 0.1 * hit;
      p.head = 0.12 * hit;
    } else if (c.tone === 'cool') {
      p.lean = mix(p.lean, 0.2, hit);
      p.y += Math.abs(Math.sin(c.time * 12)) * 0.03 * hit;
      p.head = mix(p.head, 0.1 + Math.sin(c.time * 12) * 0.04, hit);
      p.headYaw = mix(p.headYaw, -0.4, hit);
      arms(p, 0.12, 1.02, hit);
    } else {
      p.head = mix(p.head, 0.06 - Math.sin(Math.max(0, h) * 9) * 0.12, hit);
      p.headYaw = mix(p.headYaw, -0.3, hit);
      arms(p, 0.12, 1.04, hit);
    }
    return;
  }
  if (c.fit === 'fine') {
    captainMood(p, c.mood, mix(1, 0.4, hit), c.time);
    p.headYaw = mix(p.headYaw, -0.45, hit * (1 - sm(0.7, 1, h)));
    p.head += -Math.sin(Math.max(0, h) * 8) * 0.07 * hit;
    return;
  }
  // Flat: he turns and looks at the manager. Very slowly.
  captainMood(p, c.mood, mix(1, 0.75, hit), c.time);
  const stare = sm(0.25, 0.8, h);
  p.headYaw = mix(p.headYaw, -1.0, stare);
  p.head = mix(p.head, 0.02, stare);
  p.headRoll = mix(p.headRoll, 0, stare);
}

// ------------------------------------------------------------------ the reporters

function crewSit(p: PuppetPose, i: number, time: number): void {
  const at = REPORTER_AT[i];
  sit(p, at.x, at.z, Math.PI);
  const ph = i * 1.37;
  const r = REPORTERS[i];
  p.head = Math.sin(time * 1.3 + ph) * 0.03;
  p.headYaw = Math.sin(time * 0.7 + ph) * 0.12;
  if (r.gear === 'camera') {
    // At his eye the whole time.
    p.alz = p.arz = 1.75;
    p.aly = -0.45; p.ary = 0.45;
  } else if (r.gear === 'mic' || r.gear === 'phone') {
    p.arz = 1.6 + Math.sin(time * 1.1 + ph) * 0.04;
    p.arx = -0.08;
  } else {
    p.alz = 1.2; p.arz = 1.25 + Math.sin(time * 6 + ph) * 0.05;
    p.aly = -0.5; p.ary = 0.5;
  }
}

function crewAsk(p: PuppetPose, i: number, t: number, time: number): void {
  // Up like a jack in the box, then talking: a nod a word, the free hand helping.
  const up = sm(0, 0.2, t);
  rise(p, up);
  p.y += Math.sin(clamp01(t / 0.3) * Math.PI) * 0.12;
  p.lean = -0.07 * up;
  const talk = sm(0.15, 0.3, t);
  p.head = (Math.sin(time * 13) * 0.07 + 0.03) * talk;
  p.headRoll = Math.sin(time * 6.1) * 0.05 * talk;
  p.headYaw = 0;
  if (REPORTERS[i].gear === 'camera') {
    p.alz = p.arz = mix(1.75, 1.15, up);
  }
  p.alz = mix(p.alz, 1.75 + Math.sin(time * 6.5) * 0.3, talk);
  p.alx = 0.3 * talk;
  p.aly = 0;
}

function crewReact(p: PuppetPose, i: number, c: PressCue, h: number): void {
  const ph = i * 0.61;
  const r = REPORTERS[i];
  const go = sm(0.02 + (i % 4) * 0.04, 0.2 + (i % 4) * 0.04, h);
  if (c.fit === 'flat') {
    // Not a sound. Every head follows the tumbleweed.
    const weed = clamp01((h - 0.25) / 1.3);
    p.headYaw = mix(-0.7, 0.7, weed) * (i === 6 ? 0.2 : 1);
    p.head = -0.05;
    if (i === 4) {
      // (Old Bert is asleep.)
      p.head = -0.5;
      p.headRoll = 0.2;
    }
    return;
  }
  if (c.fit === 'fine') {
    p.head = -Math.max(0, Math.sin(c.time * 7 + ph)) * 0.14 * go;
    if (r.gear === 'notepad' || r.gear === 'pencil') p.arz = 1.25 + Math.sin(c.time * 24 + ph) * 0.13 * go;
    return;
  }
  if (c.tone === 'fierce') {
    // Blown back in their seats, then on their feet, everyone at once.
    const back = go * (1 - sm(0.22, 0.42, h));
    const up = sm(0.28, 0.46, h) * (i === 4 ? 0 : 1);
    p.lean = 0.5 * back;
    rise(p, up);
    p.y += Math.abs(Math.sin(c.time * 7 + ph)) * 0.12 * up;
    if (r.gear !== 'camera') arms(p, 0.45, 2.55 + Math.sin(c.time * 12 + ph) * 0.2, up);
    return;
  }
  if (c.tone === 'cool') {
    // Laughing: shoulders going, one slapping his knee.
    p.lean = 0.16 * go;
    p.y += Math.abs(Math.sin(c.time * 13 + ph)) * 0.05 * go;
    p.head = (0.2 + Math.sin(c.time * 13 + ph) * 0.07) * go;
    p.headRoll = Math.sin(c.time * 3 + ph) * 0.14 * go;
    if (i % 3 === 0 && r.gear !== 'camera') p.arz = 1.0 + Math.abs(Math.sin(c.time * 9)) * 0.7;
    return;
  }
  // Every pen in the room going at once, heads down and up again.
  p.head = (-0.3 + Math.max(0, Math.sin(c.time * 4 + ph)) * 0.3) * go;
  p.arz = mix(p.arz, 1.3 + Math.sin(c.time * 34 + ph) * 0.16, go);
  if (r.gear === 'camera') p.head = 0;
}

// ------------------------------------------------------------------ the picture

const set = (l: PressLens, px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number, shift: number): void => {
  l.px = px; l.py = py; l.pz = pz; l.tx = tx; l.ty = ty; l.tz = tz; l.fov = fov; l.shift = shift;
};

/** The whole room at this moment. */
export function pressFrame(c: PressCue, f: PressFrame): PressFrame {
  const { t, time } = c;
  f.asker = c.asker;
  f.shades = f.hop = f.topple = f.boom = f.fist = f.mug = f.papers = f.mood = 0;
  f.boomX = 1;
  f.weed = f.notes = -1;
  f.flash = 0.12;
  f.onTable = true;
  const l = f.lens;
  f.managerFace = f.captainFace = null;
  for (let i = 0; i < f.crew.length; i++) {
    crewSit(f.crew[i], i, time);
    f.crewFace[i] = null;
  }
  switch (c.phase) {
    case 'intro': {
      // Over the reporters' heads and down between them to the table; the manager tries his microphone (tap, tap) and it bites back.
      managerIdle(f.manager, 0, time, 'down');
      const tap = sm(0.35, 0.5, t) * (1 - sm(0.98, 1.1, t));
      f.manager.arz = mix(1.02, 1.42 + Math.max(0, Math.sin((t - 0.5) * 18)) * 0.16, tap);
      f.manager.arx = 0.16 * tap;
      f.manager.lean = -0.12 * tap + 0.2 * sm(1.05, 1.2, t);
      f.manager.headYaw = 0;
      sit(f.captain, SEAT_X, 0);
      f.captain.headYaw = -0.4 * sm(0.5, 0.8, t);
      f.captain.lean = 0.16 * sm(1.08, 1.2, t);
      if (t > 1.05) f.managerFace = f.captainFace = 'shock';
      const e = sm(0, PRESS_S.intro + 0.15, t);
      set(l, mix(-1.7, 0, e), mix(3.5, 2.1, e), mix(7.1, 3.35, e), mix(0.4, 0, e), mix(1.1, 1.36, e), 0, mix(40, 37, e), 0);
      f.onTable = false;
      f.flash = 0.75;
      break;
    }
    case 'ask': {
      managerIdle(f.manager, 0, time, c.mood);
      sit(f.captain, SEAT_X, 0);
      crewAsk(f.crew[c.asker], c.asker, t, time);
      // (Talking: the mouth goes.)
      f.crewFace[c.asker] = t > 0.15 && Math.sin(time * 26) + Math.sin(time * 17) > -0.3 ? 'shock' : null;
      const at = REPORTER_AT[c.asker];
      const small = REPORTERS[c.asker].small ? 1 : 0;
      const e = sm(0, 1.6, t);
      const side = at.x > 0.4 ? -1 : 1;
      // (Aimed over their head: the question hangs in the top of the frame, the face under it. The back row is seen over
      // the heads of the front one; Pip, who is not that tall, through the gap in it.)
      if (small) set(l, 0.12, 1.86, mix(1.0, 1.35, e), 0, 1.72, at.z, 24, 0.17);
      else if (at.z > 4.5) set(l, at.x + side * 0.45, 2.75, at.z - mix(3.9, 3.55, e), at.x, 2.08, at.z, 31, 0.17);
      else set(l, at.x + side * 0.8, 1.72, at.z - mix(3.75, 3.4, e), at.x, 2.02, at.z, 31, 0.17);
      f.onTable = false;
      f.flash = 0.2;
      break;
    }
    case 'choose': {
      managerIdle(f.manager, t, time, c.mood);
      sit(f.captain, SEAT_X, 0);
      const k = sm(0.02, 0.3, t);
      captainMood(f.captain, c.mood, k, time);
      f.captainFace = MOOD_FACE[c.mood];
      f.mood = spring(t - 0.05, 13, 6);
      const e = sm(0, 9, t);
      // (A push in on the captain while you think: he is the clue.)
      // (Aimed over their heads: what hangs over his has to be seen under the question.)
      set(l, mix(0.1, 0.42, e), 1.78, mix(5.1, 4.6, e), mix(0, 0.22, e), 1.7, 0, 30, 0.19);
      break;
    }
    case 'act':
    case 'room': {
      // (One performance over two shots: the lens cuts round behind the table when the room answers.)
      const T = c.phase === 'act' ? t : PRESS_S.act + t;
      const h = T - HIT_S;
      const r = c.phase === 'room' ? t : -1;
      managerAct(f.manager, f, c.tone, c.act, T, time);
      captainAct(f.captain, c, h);
      f.captainFace = h < 0.06 || c.fit === 'flat' ? MOOD_FACE[c.mood] : c.fit === 'fine' ? null : c.tone === 'fierce' ? 'joy' : 'happy';
      // (Nobody laughs: it dawns on him.)
      f.managerFace = c.fit === 'flat' && h > 0.75 ? 'worry' : h < -0.12 ? null : c.tone === 'fierce' ? (T < 1.5 ? 'shout' : 'happy') : c.tone === 'cool' ? 'happy' : null;
      f.mood = c.fit === 'best' ? 1 - sm(0, 0.18, h) : c.fit === 'fine' ? mix(1, 0.62, sm(0, 0.3, h)) : mix(1, 1.28, sm(0.1, 0.4, h));
      if (c.tone === 'fierce') {
        f.hop = bounce(h, c.act === 0 ? 2.3 : c.act === 2 ? 1.3 : 0.8);
        f.topple = c.act === 0 ? sm(0.05, 0.4, h) : 0;
        // The sound man jumps too: his microphone lands on the captain's head.
        if (c.act !== 1) {
          f.boom = sm(0.1, 0.26, h) * (1 - sm(0.5, 0.95, h));
          f.captain.y -= 0.06 * sm(0.24, 0.3, h) * (1 - sm(0.34, 0.6, h));
        }
      }
      if (c.phase === 'act') {
        const e = sm(0, HIT_S, t);
        const shake = c.tone === 'fierce' && h > 0 ? Math.sin(h * 60) * 0.035 * Math.exp(-h * 7) : 0;
        const close = c.tone === 'fierce' ? 4.75 : 4.4;
        set(l, mix(0.3, -0.25, e), mix(1.78, 1.66, e) + shake, mix(4.8, close, e), mix(0.12, -0.04, e), mix(1.7, 1.6, e) + shake, 0, 30, 0.2);
        // (The crowd of cameras has already heard it.)
        f.flash = h > 0 && c.fit === 'best' ? 1 : 0.1;
      } else {
        for (let i = 0; i < f.crew.length; i++) {
          crewReact(f.crew[i], i, c, r);
          f.crewFace[i] = c.fit === 'flat' ? (i === 4 ? 'sleep' : null) : c.fit === 'fine' ? null : c.tone === 'fierce' ? (r < 0.32 ? 'shock' : 'joy') : c.tone === 'cool' ? 'joy' : null;
        }
        // (From behind him the thing over his head would be between the lens and the room.)
        f.mood = 0;
        set(l, 0.12, mix(2.42, 2.3, sm(0, 1.5, r)), -1.28, 0.05, 0.98, 4.1, 39, 0.17);
        f.onTable = false;
        f.weed = c.fit === 'flat' ? clamp01((r - 0.05) / 1.4) : -1;
        f.notes = c.fit === 'best' && c.tone !== 'cool' ? r : -1;
        f.flash = c.fit === 'best' ? 1 : c.fit === 'fine' ? 0.3 : 0;
      }
      break;
    }
    case 'done': {
      sit(f.manager, -SEAT_X, 0);
      sit(f.captain, SEAT_X, 0);
      const up = sm(0.05, 0.35, t);
      const m = f.manager;
      const p = f.captain;
      if (c.good >= 0.6) {
        // On their feet, an arm round each other, fists up for the cameras.
        for (const [who, s] of [[m, 1], [p, -1]] as const) {
          rise(who, up);
          who.x += s * 0.42 * up;
          who.yaw = 0.16 * s * up;
          who.y += Math.abs(Math.sin(time * 5 + s)) * 0.05 * up;
          who.head = 0.1 * up;
        }
        f.managerFace = f.captainFace = 'joy';
        m.alz = mix(1.02, 1.45, up); m.alx = mix(0.12, -0.5, up);
        m.arz = mix(1.02, 2.6, up); m.arx = mix(-0.12, 0.55 + Math.sin(time * 9) * 0.16, up);
        p.arz = mix(1.02, 1.45, up); p.arx = mix(-0.12, 0.5, up);
        p.alz = mix(1.02, 2.6, up); p.alx = mix(0.12, -0.55 - Math.sin(time * 9 + 1) * 0.16, up);
        f.flash = 0.9;
      } else {
        // A polite wave: that is that.
        if (c.good > 0) f.managerFace = f.captainFace = 'happy';
        m.arz = mix(1.02, 2.35, up);
        m.arx = (0.6 + Math.sin(time * 8) * 0.2) * up;
        m.head = 0.05;
        p.headYaw = -0.3 * up;
        p.head = Math.sin(time * 4) * 0.04;
        f.flash = 0.35;
      }
      const e = sm(0, 2.4, t);
      set(l, mix(-0.5, 0, e), 1.72, mix(4.6, 5.0, e), 0, 1.5, 0, 30, 0.2);
      break;
    }
  }
  return f;
}
