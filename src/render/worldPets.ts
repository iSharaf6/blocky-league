import * as THREE from 'three';
import { HALF_L, HALF_W } from '../sim/constants';
import { mix } from './palette';
import { Shape, hash2, type WorldClock } from './worldKit';

/**
 * THE LOCALS (render/worlds.ts): five small creatures who live along the edge of a world's pitch, outside the lines, and
 * follow the football. They trot along with the play, look at the ball, fidget; and when it goes out near one of them:
 * a crab runs for it, a baby dinosaur chases it, a rover or a drone brings the next one, a gummy bear boings, a squire
 * bows. Score, and they all jump.
 *
 * One draw: one shape five times over, its legs, arms and wheels swung by the vertex shader from four numbers each. They
 * stand on lanes that never touch a line, keep out of a taker's way, and nothing of the match ever knows they are there.
 */
export type PetKind = 'crab' | 'dino' | 'rover' | 'drone' | 'bear' | 'squire';
/** What it does when the ball goes out by it. */
type Act = 'flee' | 'chase' | 'bring' | 'boing' | 'bow';

interface PetDef {
  act: Act;
  /** Metres a second: trotting along, and when something is happening. */
  walk: number;
  run: number;
  /** How far off the grass it hangs (a drone), and how it steps: strides a metre. */
  hover: number;
  stride: number;
  /** It goes sideways (a crab): it never turns its back on the ball. */
  sideways?: boolean;
  /** One colour each, over what is painted (left out: as painted). */
  colors?: readonly number[];
  build(s: Shape, shirt: number, shirt2: number): void;
}

const BLACK = 0x1c1a24;

/** Its shadow, flat on the grass whatever it does above it. */
const shadow = (s: Shape, w: number, d: number): void => {
  s.move('slide', {}, () => {
    s.quad([[-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2]], 0x0c2416, [0.3, 0.3, 0.3, 0.3]);
    s.quad([[-w * 0.38, 0, d * 0.6], [w * 0.38, 0, d * 0.6], [w * 0.38, 0, d / 2], [-w * 0.38, 0, d / 2]], 0x0c2416, [0.3, 0.3, 0.3, 0.3]);
  });
};
/** A leg or a wheel: it swings (rolls) with the stride, `phase` out from the others, about its hip. */
const leg = (s: Shape, x: number, y: number, z: number, phase: number, swing: number, bow: number, fn: () => void): void => { s.move('walk', { phase, weight: swing, reach: bow, pivot: [x, y, z] }, fn); };
/** An arm: up by `lift` radians when it is excited, about its shoulder, swinging a little with the stride. */
const arm = (s: Shape, x: number, y: number, z: number, phase: number, lift: number, bow: number, fn: () => void): void => { s.move('sway', { phase, weight: lift, reach: bow, pivot: [x, y, z] }, fn); };
/** The ball it brings: there while it has one. */
const cargo = (s: Shape, x: number, y: number, z: number): void => {
  s.move('blink', { reach: 0, pivot: [x, y, z] }, () => {
    s.box(x, y, z, 0.4, 0.4, 0.4, 0xf4f2ea);
    for (const [a, b, c] of [[0.2, 0, 0], [-0.2, 0, 0], [0, 0.2, 0], [0, 0, 0.2], [0, 0, -0.2]] as const) s.box(x + a, y + b, z + c, a ? 0.02 : 0.17, b ? 0.02 : 0.17, c ? 0.02 : 0.17, BLACK);
  });
};

export const PETS: { readonly [k in PetKind]: PetDef } = {
  crab: {
    act: 'flee', walk: 2.6, run: 8.5, hover: 0, stride: 2.4, sideways: true,
    build(s, shirt, shirt2) {
      const RED = 0xf4552f, DEEP = 0xd23c1f, PALE = 0xffa06a;
      shadow(s, 1.7, 1.1);
      s.box(0, 0.58, 0, 1.3, 0.5, 0.92, RED, { top: 0xff6d44 });
      s.box(0, 0.36, 0.04, 1.02, 0.2, 0.8, PALE);
      s.box(0, 0.86, -0.04, 0.96, 0.14, 0.64, 0xff7a52);
      for (const q of [-1, 1]) {
        s.box(q * 0.24, 1.02, 0.34, 0.1, 0.26, 0.1, DEEP);
        s.box(q * 0.24, 1.24, 0.36, 0.24, 0.24, 0.2, 0xf6f3ea);
        s.box(q * 0.24, 1.23, 0.47, 0.12, 0.14, 0.04, BLACK);
        // Three legs a side, stepping in turn; a great claw held out in front, up in the air when there is a fright.
        for (let k = 0; k < 3; k++) leg(s, q * 0.62, 0.52, -0.28 + k * 0.28, k * 2.1 + (q > 0 ? 0 : 1.05), 0.55, 0, () => {
          s.box(q * 0.78, 0.5, -0.28 + k * 0.28, 0.32, 0.14, 0.14, DEEP);
          s.box(q * 0.95, 0.27, -0.28 + k * 0.28, 0.14, 0.52, 0.14, RED);
        });
        arm(s, q * 0.6, 0.62, 0.36, q, -q * 1.5, 0, () => {
          s.box(q * 0.82, 0.56, 0.48, 0.4, 0.18, 0.2, DEEP);
          s.box(q * 1.12, 0.56, 0.56, 0.44, 0.38, 0.34, RED, { top: 0xff6d44 });
          s.box(q * 1.02, 0.6, 0.84, 0.16, 0.28, 0.3, RED);
          s.box(q * 1.26, 0.6, 0.82, 0.14, 0.2, 0.26, PALE);
        });
      }
      s.box(0, 0.62, 0.47, 0.34, 0.07, 0.03, BLACK);
      // A bobble hat in your colours.
      s.box(0, 1.02, -0.1, 0.56, 0.2, 0.5, shirt);
      s.box(0, 1.2, -0.1, 0.4, 0.18, 0.36, shirt2);
      s.box(0, 1.36, -0.1, 0.18, 0.16, 0.18, shirt);
    },
  },
  dino: {
    act: 'chase', walk: 2.8, run: 8, hover: 0, stride: 1.15,
    build(s, shirt, shirt2) {
      const G = 0x54b356, D = 0x3f9446, B = 0xf0e2a0, O = 0xff9a3d;
      shadow(s, 1, 1.5);
      s.box(0, 0.86, 0, 0.8, 0.78, 0.96, G, { top: D });
      s.box(0, 0.76, 0.46, 0.58, 0.56, 0.1, B);
      s.move('bob', { speed: 5, weight: 0.06, reach: 0, pivot: [0, 0.8, -0.4] }, () => { s.box(0, 0.72, -0.72, 0.5, 0.44, 0.6, G, { top: D }); s.box(0, 0.62, -1.12, 0.3, 0.28, 0.44, G, { top: D }); });
      s.box(0, 1.62, 0.2, 0.9, 0.72, 0.84, G, { top: D });
      s.box(0, 1.46, 0.76, 0.76, 0.42, 0.4, 0x62c062);
      s.box(0, 1.3, 0.94, 0.6, 0.06, 0.06, 0xfaf6e6);
      for (const q of [-1, 1]) {
        s.box(q * 0.2, 1.62, 0.97, 0.08, 0.08, 0.03, BLACK);
        s.box(q * 0.46, 1.76, 0.36, 0.05, 0.3, 0.26, 0xfaf6e6);
        s.box(q * 0.48, 1.74, 0.42, 0.05, 0.2, 0.13, BLACK);
        leg(s, q * 0.26, 0.6, 0, q > 0 ? 0 : Math.PI, 0.8, 0, () => { s.box(q * 0.26, 0.34, 0, 0.32, 0.62, 0.38, D); s.box(q * 0.26, 0.09, 0.14, 0.36, 0.18, 0.52, G); });
        arm(s, q * 0.38, 1.06, 0.36, q > 0 ? Math.PI : 0, -q * 1.9, 0, () => s.box(q * 0.48, 0.9, 0.44, 0.18, 0.36, 0.2, D));
      }
      for (const [y, z] of [[2.04, 0.02], [1.96, -0.3], [1.34, -0.52], [1.04, -0.86]] as const) s.box(0, y, z, 0.14, 0.26, 0.24, O);
      // Its scarf, one end flying.
      s.box(0, 1.24, 0.1, 0.94, 0.22, 0.9, shirt, { top: mix(shirt, 0xffffff, 0.2) });
      s.move('bob', { speed: 7, weight: 0.07, reach: 0, pivot: [0.3, 1.1, -0.4] }, () => { s.box(0.32, 1.12, -0.52, 0.24, 0.2, 0.3, shirt2); s.box(0.32, 1.06, -0.82, 0.24, 0.2, 0.32, shirt); });
    },
  },
  rover: {
    act: 'bring', walk: 3.2, run: 11, hover: 0, stride: 1.5,
    build(s, shirt) {
      const W = 0xdfe2ee, G = 0x4a4f66, O = 0xff9a3c, C = 0x57d2f2;
      shadow(s, 1.7, 2.1);
      s.box(0, 0.7, 0, 1.06, 0.34, 1.8, W, { top: 0xeceef6 });
      s.box(0, 0.52, 0, 0.8, 0.16, 1.5, G);
      s.box(0, 0.9, 0.62, 0.86, 0.18, 0.3, shirt);
      for (const q of [-1, 1]) for (const z of [-0.68, 0, 0.68]) leg(s, q * 0.68, 0.34, z, 0, 9, 0, () => { s.box(q * 0.68, 0.34, z, 0.28, 0.66, 0.44, G); s.box(q * 0.68, 0.34, z, 0.28, 0.44, 0.66, G); s.box(q * 0.83, 0.34, z, 0.04, 0.24, 0.24, O); });
      // A neck and two eyes for a head: it looks up at you.
      s.box(0, 1.24, 0.5, 0.14, 0.7, 0.14, G);
      s.move('bob', { speed: 2.2, weight: 0.035, reach: 0, pivot: [0, 1.6, 0.5] }, () => {
        for (const q of [-1, 1]) { s.box(q * 0.25, 1.68, 0.56, 0.44, 0.42, 0.44, W, { top: 0xeceef6, rotZ: q * 0.12 }); s.box(q * 0.25, 1.68, 0.8, 0.3, 0.3, 0.05, 0x223052); s.box(q * 0.25 + 0.04, 1.72, 0.83, 0.14, 0.14, 0.03, C); }
      });
      // The tray at the back, a cage of a rail round it, the ball in it.
      s.box(0, 0.94, -0.46, 0.9, 0.1, 0.8, O);
      for (const q of [-1, 1]) s.box(q * 0.42, 1.08, -0.46, 0.08, 0.2, 0.8, O);
      cargo(s, 0, 1.2, -0.46);
      s.box(0.42, 1.5, -0.86, 0.06, 1, 0.06, G);
      s.move('pulse', { speed: 5, weight: 0.6, reach: 0, pivot: [0.42, 2.06, -0.86] }, () => s.box(0.42, 2.06, -0.86, 0.18, 0.18, 0.18, O));
      for (const q of [-1, 1]) arm(s, q * 0.56, 0.82, 0.8, q, -q * 1.7, 0, () => { s.box(q * 0.62, 0.78, 1.04, 0.14, 0.14, 0.5, G); s.box(q * 0.56, 0.78, 1.36, 0.28, 0.22, 0.2, O); });
    },
  },
  drone: {
    act: 'bring', walk: 4, run: 12, hover: 1.75, stride: 0.3,
    build(s, shirt) {
      const D = 0x34365f, L = 0x565a92, C = 0x38e4f4, P = 0xff5fd0;
      shadow(s, 1.5, 1.2);
      s.box(0, 0.3, 0, 0.9, 0.34, 0.9, D, { top: L });
      s.box(0, 0.5, 0, 0.56, 0.12, 0.56, shirt);
      s.box(0, 0.08, 0, 1.02, 0.1, 1.02, C);
      // One big round eye and a pair of brows: it is pleased to help.
      s.box(0, 0.3, 0.47, 0.44, 0.3, 0.06, BLACK);
      s.move('pulse', { speed: 2.6, weight: 0.25, reach: 0, pivot: [0, 0.3, 0.51] }, () => s.box(0, 0.3, 0.51, 0.24, 0.2, 0.04, C));
      for (const [x, z, k] of [[-0.8, 0.62, 1], [0.8, 0.62, -1], [-0.8, -0.62, -1], [0.8, -0.62, 1]] as const) {
        s.box(x * 0.72, 0.36, z * 0.72, 0.4, 0.1, 0.4, L);
        s.box(x, 0.42, z, 0.18, 0.3, 0.18, D);
        s.move('spin', { speed: 26 * k, reach: 0, pivot: [x, 0.62, z] }, () => { s.box(x, 0.62, z, 0.98, 0.04, 0.12, k > 0 ? C : P); s.box(x, 0.62, z, 0.12, 0.04, 0.98, k > 0 ? C : P); });
      }
      for (const q of [-1, 1]) s.box(q * 0.26, -0.12, 0, 0.08, 0.34, 0.16, L);
      cargo(s, 0, -0.26, 0);
    },
  },
  bear: {
    act: 'boing', walk: 2, run: 5, hover: 0, stride: 1, colors: [0xff4a6a, 0xffb52e, 0x5fcf4a, 0xa06af4, 0xff8a34],
    build(s) {
      // (Painted in greys: each has a sweet's colour of its own over it.)
      const A = 0xf0f0f0, H = 0xffffff, L = 0xc8c8c8;
      shadow(s, 1.2, 1.1);
      s.box(0, 0.72, 0, 0.98, 0.9, 0.76, A, { top: H });
      s.box(0, 0.7, 0.4, 0.62, 0.6, 0.08, H);
      s.box(0, 1.5, 0.02, 0.9, 0.76, 0.76, A, { top: H });
      s.box(0, 1.38, 0.44, 0.42, 0.3, 0.14, H);
      s.box(0, 1.46, 0.52, 0.16, 0.12, 0.04, BLACK);
      for (const q of [-1, 1]) {
        s.box(q * 0.24, 1.62, 0.41, 0.13, 0.17, 0.04, BLACK);
        s.box(q * 0.36, 1.98, 0, 0.32, 0.32, 0.26, A, { top: H });
        s.box(q * 0.36, 1.97, 0.14, 0.17, 0.17, 0.04, L);
        leg(s, q * 0.28, 0.4, 0, q > 0 ? 0 : Math.PI, 0.7, 0, () => { s.box(q * 0.28, 0.2, 0.06, 0.42, 0.42, 0.5, A, { top: H }); s.box(q * 0.28, 0.18, 0.32, 0.26, 0.24, 0.04, H); });
        arm(s, q * 0.46, 1.04, 0.1, q > 0 ? Math.PI : 0, -q * 2.3, 0, () => s.box(q * 0.62, 0.82, 0.16, 0.32, 0.5, 0.34, A, { top: H }));
      }
    },
  },
  squire: {
    act: 'bow', walk: 2.6, run: 6, hover: 0, stride: 1.2,
    build(s, shirt, shirt2) {
      const SKIN = 0xe8b088, HOSE = 0x5a4a3c, STEEL = 0xb4bac8;
      shadow(s, 1, 0.9);
      for (const q of [-1, 1]) leg(s, q * 0.19, 0.62, 0, q > 0 ? 0 : Math.PI, 0.85, 0, () => { s.box(q * 0.19, 0.34, 0, 0.28, 0.58, 0.3, HOSE); s.box(q * 0.19, 0.08, 0.06, 0.3, 0.16, 0.42, 0x3a2c24); });
      s.move('still', { reach: 1 }, () => {
        // A tabard in halves (never stripes), a belt, a big head with a feather in its cap.
        s.box(-0.19, 0.98, 0, 0.38, 0.72, 0.48, shirt);
        s.box(0.19, 0.98, 0, 0.38, 0.72, 0.48, shirt2);
        s.box(0, 0.82, 0, 0.8, 0.12, 0.52, 0x6a4a2c);
        s.box(0, 1.33, 0.01, 0.8, 0.1, 0.56, STEEL);
        s.box(0, 1.64, 0, 0.72, 0.64, 0.7, SKIN);
        s.box(0, 1.42, -0.06, 0.8, 0.3, 0.66, 0x7a4a26);
        s.box(0, 1.98, 0, 0.88, 0.16, 0.84, shirt, { top: mix(shirt, 0xffffff, 0.18) });
        s.box(0, 2.14, -0.04, 0.62, 0.2, 0.6, shirt, { top: mix(shirt, 0xffffff, 0.18) });
        s.box(0.34, 2.36, -0.22, 0.12, 0.5, 0.26, 0xffd23a, { rotX: -0.5 });
        for (const q of [-1, 1]) s.box(q * 0.17, 1.66, 0.355, 0.12, 0.16, 0.03, BLACK);
        s.box(0, 1.48, 0.355, 0.2, 0.05, 0.03, 0xa0604a);
      });
      for (const q of [-1, 1]) arm(s, q * 0.42, 1.28, 0, q > 0 ? Math.PI : 0, -q * 2.2, 1, () => { s.box(q * 0.5, 1.06, 0, 0.22, 0.56, 0.28, q < 0 ? shirt : shirt2); s.box(q * 0.5, 0.74, 0, 0.2, 0.16, 0.24, SKIN); });
    },
  },
};
export const PET_OF: { readonly [world: string]: PetKind } = { worldmoon: 'rover', worldreef: 'crab', worldcandy: 'bear', worlddino: 'dino', worldcastle: 'squire', worldneon: 'drone' };

/** `aAct`: how far along its stride (radians), how hard it is striding (0..1), how high its arms are (0..1), its bow or its ball (0..1). */
const PARS = `
attribute vec4 aMo;
attribute vec4 aPv;
attribute vec4 aAct;
uniform float uT;
vec2 pTurn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
vec3 petMove(vec3 p) {
  float k = aMo.x;
  float glow = 1.0;
  if (k > 1.5 && k < 2.5) {
    float h = instanceMatrix[3].y;
    p *= 1.0 / (1.0 + max(0.0, h - 0.2) * 0.12);
    return vec3(p.x, (0.14 - h) / max(0.1, length(instanceMatrix[1].xyz)), p.z);
  }
  if (k > 0.5 && k < 1.5) {
    p.yz = pTurn(p.yz, sin(aAct.x + aMo.z) * aAct.y * 0.5);
    p.xy = pTurn(p.xy, aMo.w * aAct.z);
  } else if (k > 8.5 && k < 9.5) {
    p.yz = pTurn(p.yz, aMo.w > 4.0 ? -aAct.x : sin(aAct.x + aMo.z) * aAct.y * aMo.w);
  } else if (k > 3.5 && k < 4.5) p.xz = pTurn(p.xz, uT * aMo.y);
  else if (k > 4.5 && k < 5.5) p.y += sin(uT * aMo.y) * aMo.w;
  else if (k > 10.5 && k < 11.5) p *= aAct.w;
  p += aPv.xyz;
  if (aPv.w > 0.5) { p.yz = pTurn(p.yz - vec2(0.62, 0.0), -1.15 * aAct.w) + vec2(0.62, 0.0); }
  return p;
}
`;

/** Where it may go: a line outside the pitch, from a to b along it. */
interface Lane { along: 'x' | 'z'; at: number; a: number; b: number }
export const LANES: readonly Lane[] = [
  // (Clear of the ring of fire a walkout lights by the far touchline, render/walkouts.ts RING.)
  { along: 'x', at: -(HALF_W + 1.5), a: -HALF_L + 3, b: -11 },
  { along: 'x', at: -(HALF_W + 1.5), a: 5, b: HALF_L - 3 },
  { along: 'x', at: HALF_W + 1.5, a: 17, b: HALF_L - 3 },
  { along: 'z', at: -(HALF_L + 1.5), a: 8.5, b: HALF_W - 3 },
  { along: 'z', at: HALF_L + 1.5, a: -HALF_W + 3, b: -8.5 },
];
/** How near a thrower, or a corner's taker, it may stand (m). */
const KEEP_OFF = 2.4;

interface Pet { s: number; to: number; v: number; yaw: number; stride: number; amp: number; arms: number; act: number; hop: number; mode: 'idle' | 'act' | 'away'; t: number; next: number; fidget: number }

const near = (v: number, to: number, k: number) => v + (to - v) * Math.min(1, k);

export class WorldPets {
  readonly mesh: THREE.InstancedMesh;
  readonly tris: number;
  private readonly def: PetDef;
  private readonly pets: Pet[];
  private readonly act: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly v = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private time = 0;
  /** The ball, whether it is dead, where it will be put down, and whether this is the live match (never a replay). */
  private bx = 0;
  private bz = 0;
  private dead = false;
  private sx = 0;
  private sz = 0;
  private live = false;
  /** One of them is having its moment. */
  onAct: ((k: PetKind) => void) | null = null;
  /** (How long since one of them last had its moment: it is no fun every second.) */
  private rest = 0;

  constructor(readonly kind: PetKind, shirt: number, shirt2: number, clock: WorldClock) {
    this.def = PETS[kind];
    const s = new Shape(true, true);
    s.move('still', { reach: 0 }, () => this.def.build(s, shirt, shirt2));
    const g = s.build();
    this.tris = s.tris;
    this.act = new THREE.InstancedBufferAttribute(new Float32Array(LANES.length * 4), 4);
    this.act.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAct', this.act);
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = clock.uT;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>${PARS}`)
        .replace('#include <begin_vertex>', 'vec3 transformed = petMove(position);')
        .replace('#include <color_vertex>', '#include <color_vertex>\n  if (aMo.x > 5.5 && aMo.x < 6.5) vColor.rgb *= 1.0 - aMo.w * (0.5 + 0.5 * sin(uT * aMo.y));');
    };
    m.customProgramCacheKey = () => 'world-pet';
    this.mesh = new THREE.InstancedMesh(g, m, LANES.length);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();
    for (let i = 0; i < LANES.length; i++) this.mesh.setColorAt(i, c.setHex(this.def.colors?.[i % this.def.colors.length] ?? 0xffffff));
    this.pets = LANES.map((l, i) => { const at = l.a + (l.b - l.a) * (0.3 + hash2(i, 1, 41) * 0.4); return { s: at, to: at, v: 0, yaw: 0, stride: i, amp: 0, arms: 0, act: 0, hop: 0, mode: 'idle', t: 0, next: 1 + i, fidget: 3 + i * 1.7 }; });
    this.update(0, 0, 0, 0);
  }

  /** The match this frame: the ball, dead or not, where the restart is (its own place if it has none), live or a replay. */
  play(bx: number, bz: number, dead: boolean, sx: number, sz: number, live: boolean): void {
    const out = dead && !this.dead && live;
    this.bx = bx; this.bz = bz; this.dead = dead; this.sx = sx; this.sz = sz; this.live = live;
    if (out) this.wentOut();
  }

  /** The ball has gone: whoever is nearest has a moment. */
  private wentOut(): void {
    let best = -1, d = 20;
    for (let i = 0; i < LANES.length; i++) {
      const l = LANES[i], p = this.pets[i];
      const x = l.along === 'x' ? p.s : l.at, z = l.along === 'x' ? l.at : p.s;
      const at = l.along === 'x' ? this.sx : this.sz;
      // (Someone who fetches goes to where the ball is wanted, if that is on his side of the ground.)
      const q = this.def.act === 'bring' ? (Math.hypot(this.sx - (l.along === 'x' ? at : l.at), this.sz - (l.along === 'x' ? l.at : at)) < 4 && at > l.a - 6 && at < l.b + 6 ? Math.abs(at - p.s) * 0.3 : 99) : Math.hypot(this.bx - x, this.bz - z);
      if (q < d) { d = q; best = i; }
    }
    if (best >= 0) this.start(best);
  }

  private start(i: number): void {
    const p = this.pets[i], l = LANES[i];
    p.mode = 'act';
    p.t = 0;
    const ball = l.along === 'x' ? this.bx : this.bz;
    const spot = l.along === 'x' ? this.sx : this.sz;
    const side = p.s >= ball ? 1 : -1;
    const act = this.def.act;
    if (act === 'flee') p.to = p.s + (p.s + side * 10 > l.b || p.s + side * 10 < l.a ? -side : side) * 11;
    else if (act === 'chase') p.to = ball;
    else if (act === 'bring') p.to = spot + (spot + KEEP_OFF > l.b || (p.s < spot && spot - KEEP_OFF > l.a) ? -1 : 1) * KEEP_OFF;
    else p.to = p.s;
    // (Never in the taker's way: a couple of metres to the side it came from.)
    if (act !== 'flee' && this.dead && Math.abs(p.to - spot) < KEEP_OFF && Math.abs((l.along === 'x' ? this.sz : this.sx) - l.at) < 4) p.to = spot + (p.s >= spot ? (spot + KEEP_OFF > l.b ? -1 : 1) : spot - KEEP_OFF < l.a ? 1 : -1) * KEEP_OFF;
    p.to = Math.max(l.a, Math.min(l.b, p.to));
    if (act === 'bring') p.act = 1;
    this.onAct?.(this.kind);
  }

  /** One frame. `x`, `z`: where the lens looks; `party`: 0..1, the ground is celebrating. */
  update(dt: number, x: number, z: number, party: number): void {
    this.time += dt;
    this.rest -= dt;
    const d = this.def;
    const a = this.act.array as Float32Array;
    for (let i = 0; i < LANES.length; i++) {
      const l = LANES[i], p = this.pets[i];
      const lx = l.along === 'x';
      const ball = lx ? this.bx : this.bz;
      p.t += dt;
      // A ball that comes flying past in open play startles it (or delights it), now and then.
      if (p.mode === 'idle' && this.live && !this.dead && this.rest < 0 && Math.abs((lx ? this.bz : this.bx) - l.at) < 5 && Math.abs(ball - p.s) < 6 && d.act !== 'bring' && d.act !== 'bow') { this.start(i); this.rest = 9; }
      let arms = 0, act = d.act === 'bring' ? p.act : 0, hop = 0, squash = 0, top = d.walk;
      if (p.mode === 'act') {
        top = d.run;
        const there = Math.abs(p.to - p.s) < 0.4;
        if (d.act === 'flee') { arms = 1; hop = Math.abs(Math.sin(p.t * 13)) * 0.22; if (there && p.t > 1.6) p.mode = 'away'; }
        else if (d.act === 'chase') { arms = 1; if (there) { hop = Math.abs(Math.sin(p.t * 7.5)) * 0.75; if (p.t > 3) p.mode = 'away'; } }
        else if (d.act === 'boing') {
          // Squash, spring, stretch, squash: three big ones.
          const u = p.t / 0.62;
          const f = u % 1;
          arms = 1;
          hop = 4 * f * (1 - f) * [1.5, 1.2, 0.8, 0.4][Math.min(3, Math.floor(u))];
          squash = f < 0.12 || f > 0.9 ? -0.3 : 0.16;
          if (u > 4) p.mode = 'away';
        } else if (d.act === 'bow') {
          const u = p.t;
          act = u < 1.7 ? Math.sin(Math.min(1, u / 0.5) * Math.PI * 0.5) * (1 - Math.max(0, (u - 1.2) / 0.5)) : 0;
          if (u > 2.2) p.mode = 'away';
        } else {
          // The ball rides with it, and is gone from it as the real one is put down.
          if (there) { arms = 1; if (p.t > 1.1) p.act = act = near(p.act, 0, dt * 9); hop = d.hover ? 0 : Math.abs(Math.sin(p.t * 6)) * 0.16; }
          if (p.t > 6 || (!this.dead && p.t > 0.6)) p.mode = 'away';
        }
        if (p.mode === 'away') { p.t = 0; p.next = 0.8; }
      } else {
        p.act = near(p.act, 0, dt * 6);
        if (p.mode === 'away' && p.t > 1) p.mode = 'idle';
        // Along with the play, not all at once: a new place to stand every few seconds, near where the lens looks.
        p.next -= dt;
        if (p.next < 0) {
          p.next = 2.6 + hash2(Math.floor(this.time * 7), i, 43) * 3.4;
          p.to = Math.max(l.a, Math.min(l.b, (lx ? x : z) + (hash2(Math.floor(this.time * 5), i, 44) - 0.5) * 16));
        }
        p.fidget -= dt;
        if (p.fidget < 0) {
          if (p.fidget < -1.2) p.fidget = 4 + hash2(Math.floor(this.time * 3), i, 45) * 6;
          arms = 0.75 + Math.sin(p.fidget * 16) * 0.25;
          hop = Math.abs(Math.sin(p.fidget * 5.2)) * 0.22;
        }
        // (Out of the way of whoever is taking it.)
        if (this.dead && Math.abs((lx ? this.sz : this.sx) - l.at) < 4) {
          const s = lx ? this.sx : this.sz;
          if (Math.abs(p.to - s) < KEEP_OFF) p.to = s + (p.s >= s ? 1 : -1) * KEEP_OFF;
          if (p.to > l.b) p.to = s - KEEP_OFF;
          if (p.to < l.a) p.to = s + KEEP_OFF;
        }
      }
      if (party > 0.02) { arms = Math.max(arms, party); hop = Math.max(hop, Math.abs(Math.sin(this.time * 7 + i * 1.3)) * 0.7 * party); act *= 1 - party; }
      const gap = p.to - p.s;
      const want = Math.abs(gap) < 0.12 ? 0 : Math.sign(gap) * Math.min(top, Math.abs(gap) * 3.2);
      p.v = near(p.v, want, dt * 7);
      p.s += p.v * dt;
      const speed = Math.abs(p.v);
      p.stride += p.v * dt * d.stride * (d.sideways ? 2.4 : 2.6) * (d.sideways ? 1 : Math.sign(p.v) || 1);
      p.amp = near(p.amp, Math.min(1, speed / 1.6), dt * 9);
      p.arms = near(p.arms, arms, dt * 11);
      p.hop = near(p.hop, hop, dt * 26);
      const px = lx ? p.s : l.at, pz = lx ? l.at : p.s;
      // It looks where it is going, or at the ball.
      const going = !d.sideways && !d.hover && speed > 0.9;
      const dx = going ? (lx ? p.v : 0) : this.bx - px, dz = going ? (lx ? 0 : p.v) : this.bz - pz;
      let turn = Math.atan2(dx, dz) - p.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      p.yaw += turn * Math.min(1, dt * 8);
      const swoop = d.hover ? d.hover - (p.mode === 'act' && p.act > 0.3 && Math.abs(gap) < 1.4 ? 1.05 : 0) + Math.sin(this.time * 2.3 + i) * 0.12 : 0;
      const lean = d.hover ? Math.max(-0.35, Math.min(0.35, p.v * 0.04)) : 0;
      this.q.setFromAxisAngle(this.up, p.yaw);
      this.v.set(px, 0.12 + p.hop + swoop, pz);
      const k = 1.06;
      this.sc.set(k * (1 - squash * 0.45), k * (1 + squash), k * (1 - squash * 0.45));
      this.m4.compose(this.v, this.q, this.sc);
      if (lean && lx) { const e = this.m4.elements; e[4] += lean * 0.6; }
      this.mesh.setMatrixAt(i, this.m4);
      a[i * 4] = p.stride % (Math.PI * 200); a[i * 4 + 1] = p.amp; a[i * 4 + 2] = p.arms; a[i * 4 + 3] = act;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.act.needsUpdate = true;
  }

  /** Where each of them stands now (for the tests). */
  places(): readonly { x: number; z: number; mode: string }[] {
    return this.pets.map((p, i) => ({ x: LANES[i].along === 'x' ? p.s : LANES[i].at, z: LANES[i].along === 'x' ? LANES[i].at : p.s, mode: p.mode }));
  }

  setTimeOfDay(night: boolean): void { (this.mesh.material as THREE.MeshLambertMaterial).color.setScalar(night ? 0.92 : 1); }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
