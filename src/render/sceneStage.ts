import * as THREE from 'three';
import { bounce, bump, clamp01, lerp, ring, smooth } from '../game/scenes/core';
import type { Kit, Look, PlayerDef } from '../sim/types';
import { BodyBones } from './bodyBones';
import { CHAR_SCALE, Footballer, VU, setCharacterFill, setCharacterHemiFill, type FootballerRig } from './characters';
import {
  FAN_HEADS, FAN_POSE, FAN_U, crowdUniforms, fanBodyGeometry, fanFarGeometry, fanHeadGeometry, fanMaterial, type CrowdUniforms,
} from './crowdFans';
import { HAIR, SKIN, cssHex, shade } from './palette';
import { drawWithPixelFont, pxFont } from './pixelFont';
import { BoxBuilder, voxelMaterial } from './voxel';
import { drawOnce } from './warm';
import type { Quality, TimeOfDay } from './world';

/**
 * THE SHORT SCENES' STAGE (game/scenes/ says what happens when; render/scenes/*.ts are the scenes; ui/scenes.ts runs
 * them): one small shared set of tools. A scene of its own drawn into the game's own renderer over the whole frame
 * (World.overlay, as the signing unveil and the awards night are), its people (the game's own footballers, posed by
 * hand), faces that show what they feel, fans, props and flying bits.
 *
 * A scene is a pure function of its clock: pose(t) puts everything where it is at second t, whatever was drawn
 * before, so a skipped frame never loses a beat and any moment can be held for a picture.
 *
 * The lamps are the world's own set (a sky, a sun with its shadow, a fill) and so is the fog, so the shaders a match and
 * the menu already built are the ones used here: nothing is compiled as a scene opens on a phone that has drawn a pitch.
 */

export const INK = 0x26262e;
export const CREAM = 0xfbfbf4;
export const GOLD = 0xf2c14b;
export const GOLD_L = 0xffe08a;
export const GOLD_D = 0xc8952c;

/** A standing man (m). */
export const TALL = 22 * VU * CHAR_SCALE;

export interface StageLook {
  quality: Quality;
  /** The renderer casts shadows (World: MEDIUM and HIGH). */
  shadows: boolean;
  /** Fewer flashes, no shaking lens (the phone's reduced motion). */
  calm: boolean;
}

interface Air { sky: number; fog: number; near: number; far: number; hemiSky: number; hemiGround: number; hemi: number; sun: number; sunI: number; off: [number, number, number]; fill: number; face: number }
/** The world's own light by the time of day (render/world.ts LOOKS), and two of the scenes' own: a room, and rain. */
const AIR: Record<TimeOfDay | 'dusk' | 'room' | 'rain', Air> = {
  day: { sky: 0x8ed2f5, fog: 0xd8f1ff, near: 190, far: 520, hemiSky: 0xd6e8ff, hemiGround: 0x7a9a5c, hemi: 1.3, sun: 0xfff6e6, sunI: 2.8, off: [-22, 30, 26], fill: 0, face: 0.25 },
  sunset: { sky: 0xffa877, fog: 0xffc08a, near: 190, far: 520, hemiSky: 0xffc0a0, hemiGround: 0x5a7a2a, hemi: 1.8, sun: 0xffa860, sunI: 2.9, off: [-30, 20, 30], fill: 0, face: 0.5 },
  night: { sky: 0x131c46, fog: 0x0b1030, near: 190, far: 520, hemiSky: 0x5a6fae, hemiGround: 0x1e2e24, hemi: 0.6, sun: 0xeef2ff, sunI: 2.1, off: [-14, 40, 30], fill: 0.8, face: 0.6 },
  /** Late sun on a street: warm, and still bright enough to see a face by. */
  dusk: { sky: 0xffcfa6, fog: 0xffdcb8, near: 60, far: 260, hemiSky: 0xffeedd, hemiGround: 0xb39a86, hemi: 2.1, sun: 0xffdcae, sunI: 2.1, off: [-18, 20, 26], fill: 0.35, face: 0.35 },
  room: { sky: 0x2a2f42, fog: 0x2a2f42, near: 60, far: 200, hemiSky: 0xfffaf0, hemiGround: 0xc4b8a8, hemi: 2.1, sun: 0xfff6e6, sunI: 1.9, off: [-3, 9, 7], fill: 0.5, face: 0.3 },
  rain: { sky: 0x7c8b9c, fog: 0x7c8b9c, near: 22, far: 95, hemiSky: 0xc4d2e2, hemiGround: 0x5e7450, hemi: 1.5, sun: 0xdbe6f4, sunI: 1.0, off: [-12, 34, 18], fill: 0.1, face: 0.35 },
};

export interface Lens { px: number; py: number; pz: number; tx: number; ty: number; tz: number; fov: number }

// ------------------------------------------------------------------ poses

/**
 * A pose: the hip's move (forward, up, sideways: model metres), then turns in the rig's own angles, each x, y, z: the
 * body about the hip, the torso, the head, the left and right arm, the left and right leg; and the torso's stretch.
 * z lifts an arm or a leg forward and up (1.57 level, 3.1 straight up) and, for the body and the torso, leans back.
 */
export type Pose = Float32Array;
const N = 25;
export const newPose = (): Pose => {
  const p = new Float32Array(N);
  p[24] = 1;
  return p;
};
const BODY = 3, TORSO = 6, HEADP = 9, AL = 12, AR = 15, LL = 18, LR = 21;

export function rest(p: Pose): Pose {
  p.fill(0);
  p[24] = 1;
  return p;
}

/** One arm: `up` 0 hanging, 1.57 level in front, 3.1 overhead; `out` away from his side; `turn` in towards the other. */
export function arm(p: Pose, right: boolean, up: number, out = 0.06, turn = 0): void {
  const o = right ? AR : AL;
  const s = right ? -1 : 1;
  // (Hanging it swings out one way about his forward axis, raised the other: eased through level, where it is only a roll.)
  p[o] = s * out * Math.max(-1, Math.min(1, Math.cos(up) * 3));
  p[o + 1] = -s * turn;
  p[o + 2] = up;
}

export function arms(p: Pose, up: number, out = 0.06, turn = 0): void {
  arm(p, false, up, out, turn);
  arm(p, true, up, out, turn);
}

/** Lean forward (+) from the waist, bow the head (+ down), turn it (+ to his left), tilt it. */
export function lean(p: Pose, k: number): void { p[TORSO + 2] = -k; }
export function head(p: Pose, nod: number, turn = 0, tilt = 0): void {
  p[HEADP] = tilt;
  p[HEADP + 1] = turn;
  p[HEADP + 2] = -nod;
}
export function legs(p: Pose, l: number, r: number, spread = 0): void {
  p[LL + 2] = l;
  p[LR + 2] = r;
  p[LL] = spread;
  p[LR] = -spread;
}
export function hip(p: Pose, up: number, fwd = 0, side = 0): void {
  p[0] = fwd;
  p[1] = up;
  p[2] = side;
}
/** The whole man about his hip: `back` laid back (+) or face down (-), `roll` over on his side, `turn` round. */
export function tip(p: Pose, back: number, roll = 0, turn = 0): void {
  p[BODY] = roll;
  p[BODY + 1] = turn;
  p[BODY + 2] = back;
}

/** Standing about, breathing. */
export function idle(p: Pose, t: number, seed = 0): Pose {
  rest(p);
  const b = Math.sin(t * 2.4 + seed * 9);
  p[24] = 1 + b * 0.012;
  arms(p, 0.03 * b, 0.1);
  p[HEADP + 1] = 0.16 * Math.sin(t * 0.7 + seed * 5);
  return p;
}

/** A walk or a run: `phase` in strides, `k` how big (0.35 a stroll, 1 a sprint). */
export function stride(p: Pose, phase: number, k: number): Pose {
  rest(p);
  const w = phase * Math.PI * 2;
  const s = Math.sin(w) * (0.35 + 0.65 * k);
  legs(p, s, -s);
  arm(p, false, -s * 0.85, 0.1);
  arm(p, true, s * 0.85, 0.1);
  hip(p, Math.abs(Math.cos(w)) * 0.06 * (0.5 + k));
  lean(p, 0.04 + 0.16 * k);
  return p;
}

/** On a bench: legs out in front, hands on his knees, `slump` 0 upright .. 1 folded over. */
export function sit(p: Pose, t: number, seed = 0, slump = 0.2): Pose {
  rest(p);
  legs(p, 1.42, 1.42, 0.12);
  lean(p, 0.12 + slump * 0.5);
  arms(p, 0.75 + slump * 0.25, 0.04, 0.1);
  p[24] = 1 + Math.sin(t * 2.1 + seed * 7) * 0.012;
  head(p, slump * 0.4);
  return p;
}

/** Both arms up in a wide V, pumping. */
export function cheerPose(p: Pose, t: number, seed = 0): Pose {
  rest(p);
  const b = Math.sin(t * 11 + seed * 5);
  // (Wide: straight up they would hide behind his own big head.)
  arms(p, 2.85 + 0.12 * b, 0.72 + 0.12 * b);
  legs(p, 0.12 * b, -0.12 * b, 0.12);
  head(p, -0.12);
  return p;
}

export function clapPose(p: Pose, t: number, seed = 0, rate = 13): Pose {
  rest(p);
  const c = 0.5 + 0.5 * Math.sin(t * rate + seed * 5);
  arms(p, 1.42, 0, 0.18 + 0.5 * c);
  hip(p, -0.012 * c);
  head(p, -0.04);
  return p;
}

/** Hands cupped at his mouth, leaning into it: a boo you can see. */
export function booPose(p: Pose, t: number, seed = 0): Pose {
  rest(p);
  const w = Math.sin(t * 7 + seed * 6);
  arms(p, 1.95, 0, 0.62);
  lean(p, 0.24 + 0.05 * w);
  head(p, -0.16, 0.12 * Math.sin(t * 3 + seed));
  hip(p, 0.02 * Math.abs(w), 0.05);
  return p;
}

/** One arm straight out with a foam hand on the end, jabbing down. */
export function thumbPose(p: Pose, t: number, seed = 0): Pose {
  rest(p);
  const j = Math.max(0, Math.sin(t * 6.4 + seed * 4));
  arm(p, true, 1.75 - 0.45 * j, 0.1);
  arm(p, false, 0.2, 0.55);
  p[AL + 2] = -0.5;
  lean(p, 0.1);
  head(p, 0, 0, 0.16 * Math.sin(t * 3.2 + seed));
  return p;
}

/** Head in his hands. */
export function despairPose(p: Pose, t: number, seed = 0): Pose {
  rest(p);
  const s = Math.sin(t * 2.2 + seed * 4);
  arms(p, 2.45, 0.1, 0.34);
  lean(p, 0.3);
  head(p, 0.42, 0.22 * s);
  return p;
}

/** A big wave over his head with one arm. */
export function wavePose(p: Pose, t: number, right = true): Pose {
  rest(p);
  // (Well out to the side, or it waves behind his own head.)
  arm(p, right, 3.0, 0.78 + 0.36 * Math.sin(t * 9));
  arm(p, !right, 0.05, 0.12);
  head(p, -0.08, 0, 0.08 * Math.sin(t * 9));
  return p;
}

/** `out` = the way from pose `a` to pose `b` (0..1). */
export function blend(out: Pose, a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) out.set(a);
  else if (k >= 1) out.set(b);
  else for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}

// ------------------------------------------------------------------ faces

export type Mood = 'angry' | 'sad' | 'shout' | 'happy' | 'sleep' | 'shock' | 'cry' | 'worry' | 'joy';

type FaceBox = readonly [y: number, z: number, h: number, w: number, color: number | 'skin' | 'shade', proud?: number];
const DARK = 0x3a1620;
const TONGUE = 0xe8606a;
const TEAR = 0x8fe0ff;
/** Each mood as boxes on the front of his face (voxels: up from the chin, across from the middle; the eyes are at 4 to 6). */
const FACES: { readonly [m in Mood]: readonly FaceBox[] } = {
  angry: [[6.55, -1.9, 0.9, 1.1, INK], [6.05, -0.95, 0.9, 1.1, INK], [6.55, 1.9, 0.9, 1.1, INK], [6.05, 0.95, 0.9, 1.1, INK], [1.5, 0, 0.8, 3, DARK], [1.0, -1.7, 0.8, 0.9, DARK], [1.0, 1.7, 0.8, 0.9, DARK]],
  sad: [[6.3, -2, 0.8, 1.1, INK], [6.8, -1, 0.8, 1.1, INK], [6.3, 2, 0.8, 1.1, INK], [6.8, 1, 0.8, 1.1, INK], [2.1, 0, 0.7, 1.8, DARK], [1.5, -1.3, 0.8, 0.9, DARK], [1.5, 1.3, 0.8, 0.9, DARK]],
  shout: [[6.55, -1.9, 0.9, 1.1, INK], [6.05, -0.95, 0.9, 1.1, INK], [6.55, 1.9, 0.9, 1.1, INK], [6.05, 0.95, 0.9, 1.1, INK], [1.55, 0, 2.5, 3.6, DARK], [0.85, 0, 0.9, 2.2, TONGUE, 0.06], [2.55, 0, 0.5, 2.9, 0xffffff, 0.06]],
  happy: [[1.75, 0, 1.5, 3.4, DARK], [2.25, 0, 0.5, 3.4, 0xffffff, 0.06], [2.7, -2.05, 0.9, 0.8, DARK], [2.7, 2.05, 0.9, 0.8, DARK], [1.2, 0, 0.5, 1.8, TONGUE, 0.06]],
  sleep: [[5, -1.5, 2.2, 2.3, 'skin'], [5, 1.5, 2.2, 2.3, 'skin'], [4.4, -1.5, 0.5, 2.2, INK, 0.06], [4.4, 1.5, 0.5, 2.2, INK, 0.06], [1.4, 0.6, 1.3, 1.5, DARK]],
  shock: [[6.9, -1.6, 0.7, 1.8, INK], [6.9, 1.6, 0.7, 1.8, INK], [1.5, 0, 2.2, 1.9, DARK]],
  cry: [[6.3, -2, 0.8, 1.1, INK], [6.8, -1, 0.8, 1.1, INK], [6.3, 2, 0.8, 1.1, INK], [6.8, 1, 0.8, 1.1, INK], [1.5, 0, 1.7, 2.9, DARK], [0.95, 0, 0.6, 1.8, TONGUE, 0.06], [2.6, -2.2, 2.9, 0.9, TEAR, 0.1], [2.6, 2.2, 2.9, 0.9, TEAR, 0.1]],
  /** A shout with no anger in it: brows up, mouth as wide as it goes. */
  joy: [[7.0, -1.7, 0.7, 1.9, INK], [7.0, 1.7, 0.7, 1.9, INK], [1.75, 0, 2.5, 3.6, DARK], [2.75, 0, 0.5, 3.6, 0xffffff, 0.06], [0.95, 0, 0.8, 2.3, TONGUE, 0.06], [2.9, -2.15, 0.9, 0.7, DARK], [2.9, 2.15, 0.9, 0.7, DARK]],
  worry: [[6.3, -2, 0.7, 1.1, INK], [6.75, -1, 0.7, 1.1, INK], [6.3, 2, 0.7, 1.1, INK], [6.75, 1, 0.7, 1.1, INK], [1.9, -1.2, 0.7, 0.9, DARK], [1.5, -0.4, 0.7, 0.9, DARK], [1.9, 0.4, 0.7, 0.9, DARK], [1.5, 1.2, 0.7, 0.9, DARK], [7.4, -3.4, 1.5, 0.9, TEAR, 0.1]],
};

export function faceGeometry(m: Mood, skin: number): THREE.BufferGeometry {
  const b = new BoxBuilder();
  for (const [y, z, h, w, c, proud = 0] of FACES[m]) {
    const col = c === 'skin' ? skin : c === 'shade' ? shade(skin, 0.7) : c;
    b.box((4.5 + 0.12 + proud) * VU, y * VU, z * VU, 0.3 * VU, h * VU, w * VU, col);
  }
  return b.build();
}

// ------------------------------------------------------------------ people

const FAN_STATS = { pace: 50, shooting: 50, passing: 50, dribbling: 50, defending: 50, keeping: 50, stamina: 80 };

/** Somebody who is not a player: a fan, the manager, a small boy. */
export function person(id: string, look: Partial<Look>): PlayerDef {
  return { id, name: id, number: -1, role: 'MF', stats: FAN_STATS, look: { skin: 1, hair: 0, hairColor: 0, beard: 0, boots: 0x2a2a30, ...look } };
}

const JEANS = [0x34466b, 0x26272d, 0x5b5e66, 0x7d6e52];
/** A fan's clothes: the club's shirt (never the players' premium kit or looks), jeans. */
export function fanKit(kit: Kit, i = 0): Kit {
  const jeans = JEANS[i % JEANS.length];
  return { shirt: i % 5 === 3 ? kit.shirt2 : kit.shirt, shirt2: i % 5 === 3 ? kit.shirt : kit.shirt2, pattern: 'plain', shorts: jeans, socks: jeans, gk: kit.gk };
}
/** A row of different fans (looks that all read from a few metres). */
export function fanLook(i: number): Partial<Look> {
  const H = [0, 6, 4, 3, 1, 7, 8, 2, 0, 5];
  return { skin: [1, 4, 0, 5, 2, 3][i % 6], hair: H[i % H.length], hairColor: [1, 6, 3, 0, 4, 2, 5][i % 7], beard: i % 4 === 1 ? 2 : i % 5 === 2 ? 1 : 0, boots: [0xf6f4ec, 0x2a2a30, 0x8a5a36][i % 3] };
}

export class Man {
  readonly def: PlayerDef;
  readonly man: Footballer;
  /** Where he stands and which way he faces: put things of his own on it. */
  readonly at = new THREE.Group();
  readonly rig: FootballerRig;
  readonly p: Pose = newPose();
  private readonly faces = new Map<Mood, THREE.Mesh>();
  private readonly hipY: number;
  private mood: Mood | null = null;
  readonly k: number;

  constructor(private readonly stage: SceneStage, def: PlayerDef, kit: Kit, keeper = false, k = 1) {
    this.def = def;
    this.man = new Footballer(def, kit, keeper);
    this.rig = this.man.rig;
    this.hipY = this.rig.body.position.y;
    this.k = k;
    this.at.scale.setScalar(k);
    this.at.add(this.man.group);
  }

  /** Stand him at (x, y, z), facing `face`: 0 the lens (+z), + to the right as you look at him, PI away. */
  put(x: number, z: number, face = 0, y = 0): this {
    this.at.position.set(x, y, z);
    this.at.rotation.y = face - Math.PI / 2;
    return this;
  }

  /** Move his joints to `p` (his own by default). */
  apply(p: Pose = this.p): void {
    const r = this.rig;
    r.body.position.set(p[0], this.hipY + p[1], p[2]);
    r.body.rotation.set(p[3], p[4], p[5]);
    r.torso.rotation.set(p[6], p[7], p[8]);
    r.head.rotation.set(p[9], p[10], p[11]);
    r.armL.rotation.set(p[12], p[13], p[14]);
    r.armR.rotation.set(p[15], p[16], p[17]);
    r.legL.rotation.set(p[18], p[19], p[20]);
    r.legR.rotation.set(p[21], p[22], p[23]);
    r.torso.scale.y = p[24];
  }

  /**
   * What his face says (null: his own face). Made ready with ready(): a squad skin with a head of its own (a shark, a
   * robot) keeps its face, and its body says it instead.
   */
  face(m: Mood | null): void {
    if (m === this.mood) return;
    if (this.mood) { const was = this.faces.get(this.mood); if (was) was.visible = false; }
    this.mood = m;
    if (!m) return;
    const on = this.faces.get(m);
    if (on) on.visible = true;
  }

  /** The faces he will need, built before the scene opens. */
  ready(...moods: Mood[]): this {
    if (this.man.squadSkin && this.man.squadSkin !== 'squadgold') return this;
    const skin = SKIN[this.def.look.skin % SKIN.length];
    for (const m of moods) {
      if (this.faces.has(m)) continue;
      const mesh = new THREE.Mesh(this.stage.own(faceGeometry(m, skin)), voxelMaterial);
      mesh.visible = false;
      this.rig.head.add(mesh);
      this.faces.set(m, mesh);
    }
    return this;
  }

  /** Put a prop in a hand (its origin in his fist, its +y down the arm away from him). */
  hold(o: THREE.Object3D, right = true): void {
    o.rotation.z += Math.PI;
    this.man.holdInHand(o, right);
  }

  dispose(): void {
    this.at.removeFromParent();
    this.man.dispose();
  }
}

// ------------------------------------------------------------------ bits: confetti, splashes, rain, dust, tears

export interface Bit {
  /** Born at, lives for (s). */
  t0: number; life: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Pull (m/s2), how fast the air slows it (1/s), size (m), spin (rad/s), where it lands. */
  g: number; drag: number; size: number; spin: number; floor: number;
  color: number;
  /** Its shape, by the axis (1, 1, 1 a cube). */
  sx: number; sy: number; sz: number;
  /** Sways as it falls (m). */
  sway: number;
  /** Keeps its size to the end (a scoop of ice cream on the floor); else it shrinks away over its last third. */
  stay?: boolean;
}

export const bit = (b: Partial<Bit>): Bit => ({
  t0: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9.8, drag: 0, size: 0.1, spin: 4, floor: 0, color: 0xffffff, sx: 1, sy: 1, sz: 1, sway: 0, ...b,
});

/** A few dozen boxes in one draw, each where its throw has taken it by second t. */
class Bits {
  readonly mesh: THREE.InstancedMesh;
  private readonly o = new THREE.Object3D();

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly list: readonly Bit[]) {
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    list.forEach((b, i) => this.mesh.setColorAt(i, c.setHex(b.color)));
    this.at(-1);
  }

  at(t: number): void {
    const o = this.o;
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      const a = t - b.t0;
      if (a < 0 || a > b.life) {
        o.scale.setScalar(0);
        o.position.set(0, -50, 0);
      } else {
        const d = b.drag > 0 ? (1 - Math.exp(-b.drag * a)) / b.drag : a;
        const fall = b.drag > 0 ? (b.g / b.drag) * (a - d) : 0.5 * b.g * a * a;
        const y = b.y + b.vy * d - fall;
        const down = y <= b.floor;
        o.position.set(b.x + b.vx * d + b.sway * Math.sin(a * 3.1 + i), down ? b.floor : y, b.z + b.vz * d + b.sway * Math.cos(a * 2.3 + i * 2));
        const s = b.spin * a;
        o.rotation.set(down ? 0 : s + i, s * 0.7 + i * 2, down ? 0 : s * 0.4);
        const k = b.stay ? 1 : clamp01((b.life - a) / (b.life * 0.34));
        o.scale.set(b.size * b.sx * k, b.size * b.sy * k, b.size * b.sz * k);
      }
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ the stage

export abstract class SceneStage {
  /** World.overlay: covers the whole frame (nothing of the menu's pitch is drawn under it). */
  readonly full = true;
  /** Run before each draw with the frame's step (s): the scene moves on once per frame drawn. */
  onFrame: ((dt: number) => void) | null = null;
  protected readonly scene = new THREE.Scene();
  /** Where the scene plays: its people and props stand in it, and the lens is in its space (moved with moveTo). */
  protected readonly root = new THREE.Group();
  protected readonly cam = new THREE.PerspectiveCamera(30, 2, 0.12, 700);
  protected readonly sun: THREE.DirectionalLight;
  protected readonly hemi: THREE.HemisphereLight;
  protected readonly fill: THREE.DirectionalLight;
  protected readonly lens: Lens = { px: 0, py: 1.5, pz: 8, tx: 0, ty: 1, tz: 0, fov: 30 };
  protected readonly men: Man[] = [];
  protected readonly low: boolean;
  /** How wide the frame is for its height. */
  protected aspect = 2;
  private readonly size = new THREE.Vector2();
  private readonly trash: { dispose(): void }[] = [];
  private readonly bitsets: Bits[] = [];
  private bones: BodyBones | null = null;
  private blobGeo: THREE.CircleGeometry | null = null;
  private blobMat: THREE.MeshBasicMaterial | null = null;
  private last = -1;
  private seed = 11;
  private readonly sunOff = new THREE.Vector3();
  private readonly aimV = new THREE.Vector3();

  constructor(protected readonly look: StageLook, air: TimeOfDay | 'dusk' | 'room' | 'rain') {
    this.low = look.quality === 'low';
    const a = AIR[air];
    const s = this.scene;
    s.background = new THREE.Color(a.sky);
    s.fog = new THREE.Fog(a.fog, a.near, a.far);
    this.hemi = new THREE.HemisphereLight(a.hemiSky, a.hemiGround, a.hemi);
    this.sun = new THREE.DirectionalLight(a.sun, a.sunI);
    this.sunOff.set(...a.off);
    this.fill = new THREE.DirectionalLight(0xdfe8ff, a.fill);
    this.fill.position.set(4, 5, 14);
    // (The same lamps as the world's, the sun casting exactly when it does there: the same shaders.)
    this.sun.castShadow = look.shadows;
    if (look.shadows) {
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.03;
      this.sun.shadow.radius = 0.6;
    }
    this.shadowAt(0, 0, 6);
    s.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target, this.root);
    setCharacterFill(a.face);
    setCharacterHemiFill(0);
  }

  /** Where the shadows fall: a square `r` m either way of (x, z). */
  protected shadowAt(x: number, z: number, r: number): void {
    this.sun.position.set(x + this.sunOff.x, this.sunOff.y, z + this.sunOff.z);
    this.sun.target.position.set(x, 0, z);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.near = 1;
    c.far = 90;
    c.updateProjectionMatrix();
    this.sun.target.updateMatrixWorld();
  }

  /** Play it at (x, y, z), turned `yaw` (0: looking down -z), the shadows with it. */
  protected moveTo(x: number, y: number, z: number, yaw = 0, r = 6): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
    this.root.updateMatrixWorld(true);
    // (The light turns with it: from over the lens's shoulder, whichever stand it looks at.)
    this.sunOff.applyAxisAngle(this.aimV.set(0, 1, 0), yaw);
    this.fill.position.applyAxisAngle(this.aimV, yaw);
    this.shadowAt(x, z, r);
  }

  /** Keep `d` to be freed with the scene. */
  own<T extends { dispose(): void }>(d: T): T {
    this.trash.push(d);
    return d;
  }

  protected rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  protected add<T extends THREE.Object3D>(o: T): T {
    this.root.add(o);
    return o;
  }

  /** A prop out of coloured boxes, one draw. */
  protected prop(build: (b: BoxBuilder) => void, shadow = true): THREE.Mesh {
    const b = new BoxBuilder();
    build(b);
    const m = new THREE.Mesh(this.own(b.build()), voxelMaterial);
    m.castShadow = shadow && !this.low;
    m.receiveShadow = !this.low;
    return m;
  }

  /** A flat picture drawn by hand (a banner, a name over a locker, a road sign): `w` x `h` m, `px` canvas pixels a metre. */
  protected picture(w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, alpha = false): THREE.Mesh {
    const cv = document.createElement('canvas');
    const W = (cv.width = Math.round(w * px));
    const H = (cv.height = Math.round(h * px));
    const tex = this.own(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    drawWithPixelFont(() => {
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, W, H);
      draw(g, W, H);
      tex.needsUpdate = true;
    });
    const mat = this.own(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, ...(alpha ? { alphaTest: 0.5 } : {}) }));
    const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, h)), mat);
    m.receiveShadow = !this.low;
    return m;
  }

  /** Someone in the scene. */
  protected cast(def: PlayerDef, kit: Kit, keeper = false, k = 1): Man {
    const m = new Man(this, def, kit, keeper, k);
    this.men.push(m);
    this.root.add(m.at);
    if (!this.look.shadows) {
      // (LOW graphics cast no shadows: a soft patch under his boots, so he stands on the ground.)
      this.blobGeo ??= this.own(new THREE.CircleGeometry(0.44, 16));
      this.blobMat ??= this.own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false }));
      const o = new THREE.Mesh(this.blobGeo, this.blobMat);
      o.rotation.x = -Math.PI / 2;
      o.position.y = 0.02;
      m.at.add(o);
    }
    return m;
  }

  /** Everyone is cast: draw each of them as one piece (render/bodyBones.ts), a draw a man instead of six. */
  protected fuse(): void {
    if (this.bones || !this.men.length) return;
    this.bones = new BodyBones(this.men.length);
    this.men.forEach((m, i) => m.man.fuse(this.bones!, i));
  }

  protected bits(list: readonly Bit[]): THREE.InstancedMesh {
    const geo = this.own(new THREE.BoxGeometry(1, 1, 1));
    const mat = this.own(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const b = new Bits(geo, mat, list);
    this.own(b.mesh);
    this.bitsets.push(b);
    this.root.add(b.mesh);
    return b.mesh;
  }

  /** Paper confetti in these colours, thrown up from (x, y, z) at `t0`. */
  protected confetti(n: number, t0: number, x: number, y: number, z: number, wide: number, colors: readonly number[], up = 6): Bit[] {
    const k = this.low ? 0.5 : 1;
    return Array.from({ length: Math.round(n * k) }, (_, i) => bit({
      t0: t0 + this.rnd() * 0.12, life: 3.2 + this.rnd(), x: x + (this.rnd() - 0.5) * 0.5, y, z: z + (this.rnd() - 0.5) * 0.5,
      vx: (this.rnd() - 0.5) * wide, vy: up * (0.6 + this.rnd() * 0.7), vz: (this.rnd() - 0.4) * wide * 0.6, g: 7, drag: 2.1, size: 0.11, sy: 0.16, sz: 0.7,
      spin: 5 + this.rnd() * 6, sway: 0.12, color: colors[i % colors.length], floor: 0.02,
    }));
  }

  /** The scene at `t` seconds, `dt` since the last frame (0: a jump). Sets the lens too. */
  protected abstract pose(t: number, dt: number): void;

  /** Move on to second `t`. */
  update(t: number, dt: number): void {
    this.pose(t, dt);
    for (const b of this.bitsets) b.at(t);
  }

  /** A knock through the lens at `at` (none with reduced motion). */
  protected shake(t: number, at: number, k = 0.05): void {
    if (this.look.calm) return;
    const r = ring(at, t, 12, 7) * k;
    this.lens.py += r;
    this.lens.ty += r * 0.7;
    this.lens.px += r * 0.4;
  }

  /** The light on their faces from the lens's own side (a shot with the sun behind them wants more). */
  protected faceLight(k: number): void {
    setCharacterFill(k);
  }

  protected look3(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number): void {
    const l = this.lens;
    l.px = px; l.py = py; l.pz = pz; l.tx = tx; l.ty = ty; l.tz = tz; l.fov = fov;
  }

  /** Build every shader and send every shape to the graphics chip before the scene is shown. `r`: the game's own renderer. */
  warm(r: THREE.WebGLRenderer): void {
    r.getSize(this.size);
    if (this.size.y > 0) this.aspect = this.size.x / this.size.y;
    this.update(0, 0);
    this.aim();
    this.scene.updateMatrixWorld(true);
    r.compile(this.scene, this.cam);
    drawOnce(r, this.scene, this.cam);
  }

  private aim(): void {
    const l = this.lens;
    if (Math.abs(this.cam.aspect - this.aspect) > 1e-3 || Math.abs(this.cam.fov - l.fov) > 1e-3) {
      this.cam.aspect = this.aspect;
      this.cam.fov = l.fov;
      this.cam.updateProjectionMatrix();
    }
    this.root.localToWorld(this.cam.position.set(l.px, l.py, l.pz));
    this.cam.lookAt(this.root.localToWorld(this.aimV.set(l.tx, l.ty, l.tz)));
  }

  draw(r: THREE.WebGLRenderer): void {
    const now = performance.now();
    const dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    r.getSize(this.size);
    if (this.size.x < 2 || this.size.y < 2) return;
    this.aspect = this.size.x / this.size.y;
    this.onFrame?.(dt);
    if (this.gone) return;
    this.aim();
    r.setViewport(0, 0, this.size.x, this.size.y);
    r.render(this.scene, this.cam);
  }

  private gone = false;

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.onFrame = null;
    for (const m of this.men) m.dispose();
    this.bones?.dispose();
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    for (const t of this.trash) t.dispose();
    this.trash.length = 0;
    this.scene.clear();
    setCharacterFill(0);
  }
}

// ------------------------------------------------------------------ a crowd of the stands' own fans

export interface FanSpot { x: number; y: number; z: number; rot: number }

/**
 * Fans along a street or at a rail: the stands' own people (render/crowdFans.ts), hopping, clapping and waving by
 * themselves in the shader. `near`: with full bodies and faces (a draw a head shape); else one draw for the lot.
 */
export class FanLine {
  readonly group = new THREE.Group();
  readonly u: CrowdUniforms = crowdUniforms();

  constructor(stage: Pick<SceneStage, 'own'>, spots: readonly FanSpot[], kit: Kit, near: boolean, rnd: () => number) {
    const n = spots.length;
    const c = new THREE.Color();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const who = spots.map((s, i) => ({
      m: new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.rot + (rnd() - 0.5) * 0.4), one.clone().setScalar(0.94 + rnd() * 0.12)),
      headOf: Math.floor(rnd() * FAN_HEADS.length), phase: rnd(), pose: [FAN_POSE.cheer, FAN_POSE.clap, FAN_POSE.cheer, FAN_POSE.scarf][i % 4],
      cloth: rnd() < 0.3 ? 2 : 0, skin: SKIN[Math.floor(rnd() * SKIN.length)], hair: HAIR[Math.floor(rnd() * 7)], shirt: rnd() < 0.76 ? kit.shirt : rnd() < 0.6 ? kit.shirt2 : CREAM,
    }));
    const make = (geo: THREE.BufferGeometry, kind: boolean | 'far', list: typeof who): void => {
      if (!list.length) return;
      const k = list.length;
      const fan = new Float32Array(k * 4), cols = new Float32Array(k * 4);
      const im = new THREE.InstancedMesh(stage.own(geo), stage.own(fanMaterial(this.u, kind)), k);
      list.forEach((f, i) => {
        im.setMatrixAt(i, f.m);
        im.setColorAt(i, c.setHex(f.shirt));
        fan.set([f.phase, f.pose + 4 * f.cloth, 0, f.headOf], i * 4);
        cols.set([f.skin, f.hair, kit.shirt, 0x2b3245], i * 4);
      });
      const inst = (a: Float32Array, w: number) => new THREE.InstancedBufferAttribute(a, w);
      geo.setAttribute('aTeam', inst(new Float32Array(k), 1));
      geo.setAttribute('aFan', inst(fan, 4));
      geo.setAttribute('aCols', inst(cols, 4));
      geo.setAttribute('aSeat', inst(new Float32Array(k), 1));
      if (kind === 'far') geo.setAttribute('aNear', inst(new Float32Array(k), 1));
      im.frustumCulled = false;
      stage.own(im);
      this.group.add(im);
    };
    if (n && near) {
      make(fanBodyGeometry(true), false, who);
      FAN_HEADS.forEach((_, v) => make(fanHeadGeometry(v), true, who.filter((f) => f.headOf === v)));
    } else make(fanFarGeometry(), 'far', who);
  }

  /** `hype` 0 standing about .. 1 jumping; `sad` hands on heads; where they look. */
  at(t: number, hype: number, sad = 0, x = 0, y = 1.4, z = 0): void {
    this.u.uTime.value = t;
    this.u.uHypeHome.value = hype;
    this.u.uHypeAway.value = hype;
    this.u.uMissHome.value = sad;
    this.u.uBall.value.set(x, y, z);
  }

  /** How tall one stands (m). */
  static readonly TALL = 22 * FAN_U;
}

// ------------------------------------------------------------------ props more than one scene uses

/** A sack of coins: a fat bag tied at the neck, a gold coin on its front. Its bottom at the origin. */
export function sackBoxes(b: BoxBuilder, k = 1): void {
  const C = 0xc79a5b, D = 0xa87c42, L = 0xe0b878;
  b.box(0, 0.16 * k, 0, 1.0 * k, 0.32 * k, 0.86 * k, D);
  b.box(0, 0.5 * k, 0, 1.16 * k, 0.44 * k, 1.0 * k, C, { top: L });
  b.box(0, 0.84 * k, 0, 0.88 * k, 0.28 * k, 0.76 * k, C, { top: L });
  b.box(0, 1.03 * k, 0, 0.5 * k, 0.12 * k, 0.44 * k, 0xe8443a);
  b.box(0, 1.17 * k, 0, 0.72 * k, 0.18 * k, 0.6 * k, C, { top: L });
  // (The coin on its front, proud of the cloth, a hole of shade in it.)
  b.box(0, 0.5 * k, 0.53 * k, 0.5 * k, 0.5 * k, 0.05 * k, GOLD);
  b.box(0, 0.5 * k, 0.565 * k, 0.32 * k, 0.32 * k, 0.03 * k, GOLD_D);
  b.box(0, 0.5 * k, 0.59 * k, 0.1 * k, 0.3 * k, 0.03 * k, GOLD_L);
}

/** A big gold cup with two handles, its foot at the origin (0.9 m tall at k 1). `lid`: with its lid on. */
export function cupBoxes(b: BoxBuilder, k = 1, lid = false): void {
  b.box(0, 0.05 * k, 0, 0.42 * k, 0.1 * k, 0.42 * k, INK, { top: 0x3a3a46 });
  b.box(0, 0.14 * k, 0, 0.3 * k, 0.08 * k, 0.3 * k, GOLD_D, { top: GOLD });
  b.box(0, 0.26 * k, 0, 0.12 * k, 0.18 * k, 0.12 * k, GOLD);
  b.box(0, 0.42 * k, 0, 0.36 * k, 0.16 * k, 0.36 * k, GOLD);
  b.box(0, 0.62 * k, 0, 0.5 * k, 0.26 * k, 0.5 * k, GOLD, { top: GOLD_D });
  b.box(0, 0.77 * k, 0, 0.56 * k, 0.06 * k, 0.56 * k, GOLD_L);
  for (const s of [-1, 1]) {
    b.box(s * 0.36 * k, 0.66 * k, 0, 0.09 * k, 0.24 * k, 0.09 * k, GOLD_L);
    b.box(s * 0.29 * k, 0.53 * k, 0, 0.16 * k, 0.07 * k, 0.09 * k, GOLD_L);
    b.box(s * 0.3 * k, 0.75 * k, 0, 0.14 * k, 0.07 * k, 0.09 * k, GOLD_L);
  }
  b.box(0, 0.6 * k, 0.26 * k, 0.16 * k, 0.16 * k, 0.03 * k, 0xffffff);
  if (lid) lidBoxes(b, k, 0.8 * k);
}

export function lidBoxes(b: BoxBuilder, k = 1, y = 0): void {
  b.box(0, y + 0.03 * k, 0, 0.5 * k, 0.06 * k, 0.5 * k, GOLD_D);
  b.box(0, y + 0.1 * k, 0, 0.36 * k, 0.1 * k, 0.36 * k, GOLD, { top: GOLD_L });
  b.box(0, y + 0.2 * k, 0, 0.12 * k, 0.12 * k, 0.12 * k, GOLD_L);
}

/** Words centred in a box, shrunk to fit it. */
export function fitText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, size: number, color: number | string): void {
  let s = size;
  g.font = pxFont(s);
  const m = g.measureText(text).width;
  if (m > w) {
    s = Math.floor((s * w) / m);
    g.font = pxFont(s);
  }
  g.fillStyle = typeof color === 'number' ? cssHex(color) : color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, cx, cy + s * 0.06);
}

/** Ink that reads on `hex`. */
export function inkOn(hex: number): number {
  return (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255 > 0.58 ? INK : CREAM;
}

export { bounce, bump, clamp01, lerp, smooth };
