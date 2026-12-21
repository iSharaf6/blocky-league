import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { VU, type FootballerRig } from './characters';

/**
 * What the footballers do with their joints in a showpiece celebration (render/celebration.ts and celebShows.ts say who
 * does what when), over the ordinary pose MatchView has just given them.
 */

/** What a man does with his joints in a showpiece, over his ordinary pose (0: just that). */
export const ACT = {
  none: 0, whistle: 1, leap: 2, ride: 3, rear: 4, whoop: 5, sit: 6, sitCheer: 7, carry: 8, scratch: 9, hush: 10, drop: 11,
  groove: 12, jump: 13, ignite: 14, fly: 15, flail: 16, hero: 17, point: 18, duck: 19, shield: 20, bow: 21, scatter: 22, beckon: 23,
  // BEAM ME UP, VICTORY LAP, HUMAN CANNONBALL, ROCK CONCERT, SURF'S UP (posed by actPose2 below).
  gawp: 24, scurry: 25, dangle: 26, cling: 27, splat: 28, dizzy: 29,
  drive: 30, balance: 31, wave: 32, shake: 33, spray: 34,
  push: 35, load: 36, ears: 37, legs: 38, tada: 39, bum: 40,
  shred: 41, chord: 42, dive: 43, crowd: 44, drum: 45, keys: 46,
  surf: 47, tube: 48, chomp: 49, bend: 50,
} as const;
export type Act = (typeof ACT)[keyof typeof ACT];

/** The channels a pose sets: hips x y z, then hips, torso, head, left arm, right arm, left leg, right leg turns (x y z each). */
export const JOINT_N = 24;
const HIP_Y = 5 * VU;
const BP = 0, BR = 3, TR = 6, HR = 9, AL = 12, AR = 15, LL = 18, LR = 21;

export function readJoints(j: FootballerRig, out: Float32Array): void {
  out[0] = j.body.position.x; out[1] = j.body.position.y; out[2] = j.body.position.z;
  turn(j.body, out, BR); turn(j.torso, out, TR); turn(j.head, out, HR);
  turn(j.armL, out, AL); turn(j.armR, out, AR); turn(j.legL, out, LL); turn(j.legR, out, LR);
}
function turn(o: THREE.Object3D, out: Float32Array, i: number): void {
  out[i] = o.rotation.x; out[i + 1] = o.rotation.y; out[i + 2] = o.rotation.z;
}

export function writeJoints(j: FootballerRig, v: Float32Array): void {
  j.body.position.set(v[0], v[1], v[2]);
  j.body.rotation.set(v[BR], v[BR + 1], v[BR + 2]);
  j.torso.rotation.set(v[TR], v[TR + 1], v[TR + 2]);
  j.head.rotation.set(v[HR], v[HR + 1], v[HR + 2]);
  j.armL.rotation.set(v[AL], v[AL + 1], v[AL + 2]);
  j.armR.rotation.set(v[AR], v[AR + 1], v[AR + 2]);
  j.legL.rotation.set(v[LL], v[LL + 1], v[LL + 2]);
  j.legR.rotation.set(v[LR], v[LR + 1], v[LR + 2]);
}

/** `to` seen `k` of the way from `from` (angles the short way round), into `out`. */
export function mixJoints(out: Float32Array, from: Float32Array, to: Float32Array, k: number): void {
  for (let i = 0; i < JOINT_N; i++) out[i] = i < BR ? from[i] + (to[i] - from[i]) * k : from[i] + wrapAngle(to[i] - from[i]) * k;
}

/** The same pose struck the other way round, left for right (which way he looks and twists stays as it was asked for). */
export function flipJoints(p: Float32Array): void {
  p[BR] = -p[BR]; p[BR + 1] = -p[BR + 1]; p[TR] = -p[TR]; p[HR] = -p[HR];
  swap(p, AL, AR);
  swap(p, LL, LR);
}
function swap(p: Float32Array, l: number, r: number): void {
  for (let i = 0; i < 3; i++) {
    const a = p[l + i];
    p[l + i] = i < 2 ? -p[r + i] : p[r + i];
    p[r + i] = i < 2 ? -a : a;
  }
}

function set3(p: Float32Array, i: number, x: number, y: number, z: number): void {
  p[i] = x; p[i + 1] = y; p[i + 2] = z;
}

/**
 * Act `a` over the pose in `p` (his ordinary one: whatever the act does not say, his running legs for one, stays his).
 * `t` is the show's clock, `u` and `v` the act's own two numbers. A hanging arm is 0 and +z lifts it forward and up
 * (characters.ts iconic() has the rest of the axes).
 */
export function actPose(a: Act, p: Float32Array, t: number, u: number, v: number): void {
  switch (a) {
    case ACT.whistle:
      // Two fingers in his mouth, the other arm calling it over.
      set3(p, AR, -0.95, 0, 2.3);
      set3(p, AL, -0.75 + 0.3 * Math.sin(t * 15), 0, 2.45);
      set3(p, TR, 0, 0, 0.12);
      set3(p, HR, 0, 0, 0.12);
      break;
    case ACT.beckon:
      set3(p, AR, 0.5, 0, 1.9 + 0.5 * Math.sin(t * 14));
      set3(p, AL, 0.9, 0, 0.5);
      set3(p, HR, 0, u, 0.05);
      break;
    case ACT.leap: {
      // Up and over (u 0..1), arms flung wide and legs split. v: how far he turns over on the way.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, v * Math.PI * 2 * (0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1))));
      set3(p, TR, 0, 0, -0.2 * s);
      set3(p, HR, 0, 0, 0.1);
      set3(p, AL, -0.5 - 0.5 * s, 0, 2.5);
      set3(p, AR, 0.5 + 0.5 * s, 0, 2.5);
      set3(p, LL, 0.5 * s, 0, 0.9 * s);
      set3(p, LR, -0.5 * s, 0, -0.7 * s);
      break;
    }
    case ACT.ride:
    case ACT.rear:
    case ACT.whoop: {
      // Astride it, a hand on the bar and the other whirling over his head (ride); thrown back, his fist in the air
      // (rear); both arms up (whoop). u: how far his mount is pitched, v: the bounce of its stride (-1..1).
      const up = a === ACT.rear ? 1 : 0;
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, u);
      set3(p, TR, 0, 0, (a === ACT.ride ? 0.06 : 0) - u * (up ? 0.35 : 0.8) + v * 0.12);
      set3(p, HR, a === ACT.ride ? 0.1 * Math.sin(t * 9) : 0, 0, 0.06 - v * 0.1 + up * 0.14);
      set3(p, LL, 1.16, 0, 0.5);
      set3(p, LR, -1.16, 0, 0.5);
      if (a === ACT.whoop) set3(p, AL, -0.85 - 0.2 * Math.sin(t * 11), 0, 2.75);
      else set3(p, AL, 0, -0.62, 1.3 + u * 0.4);
      if (a === ACT.ride) set3(p, AR, 0.95 + 0.5 * Math.sin(t * 11), 0, 2.55 + 0.45 * Math.cos(t * 11));
      else set3(p, AR, 0.75 + 0.2 * Math.sin(t * 13), 0, 2.8);
      break;
    }
    case ACT.sit:
    case ACT.sitCheer: {
      // Sat on his throne, his legs out over the edge. A hand on its arm and a slow wave of the other (u: which way he
      // looks); or both arms up.
      const wave = Math.sin(t * 6.2);
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, 0.03);
      set3(p, TR, 0, u * 0.25, 0.02);
      set3(p, HR, 0.07 * wave, u, 0.04);
      set3(p, LL, 0.12, 0, 1.42);
      set3(p, LR, -0.12, 0, 1.42);
      if (a === ACT.sit) {
        set3(p, AL, 0.12, 0, 1.12);
        set3(p, AR, 0.95 + 0.42 * wave, 0, 2.6);
      } else {
        set3(p, AL, -0.85 - 0.2 * wave, 0, 2.8);
        set3(p, AR, 0.85 + 0.2 * wave, 0, 2.8);
      }
      break;
    }
    case ACT.carry:
      // Both hands on the rails over his head, his legs walking under him. u: how deep he dips.
      p[BP + 1] -= 0.2 * u;
      set3(p, TR, 0, 0, -0.04);
      set3(p, HR, 0, 0, 0.05);
      set3(p, AL, -0.12, 0, Math.PI - 0.12);
      set3(p, AR, 0.12, 0, Math.PI - 0.12);
      if (u > 0.05) {
        p[LL] += 0.45 * u; p[LL + 2] += 0.5 * u;
        p[LR] -= 0.45 * u; p[LR + 2] -= 0.4 * u;
      }
      break;
    case ACT.scratch:
      // One hand working the record (u -1..1), the other holding a headphone to his ear, nodding along (v).
      set3(p, BP, 0, HIP_Y - 0.03 * v, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0.12 * u, -0.12);
      set3(p, HR, -0.2, -0.1, 0.05 - 0.22 * v);
      set3(p, AL, 0.02, 0, 2.62);
      set3(p, AR, -0.02, 0.02 + 0.3 * u, 1.12 + 0.1 * u);
      break;
    case ACT.hush:
      // The beat of quiet before the drop: stock still, head down, one arm straight up.
      set3(p, BP, 0, HIP_Y - 0.07, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, -0.16);
      set3(p, HR, 0, 0, -0.3);
      set3(p, AL, 0, -0.05, 1.12);
      set3(p, AR, 0.62, 0, 3.0);
      set3(p, LL, 0.2, 0, 0.2);
      set3(p, LR, -0.2, 0, -0.1);
      break;
    case ACT.drop: {
      // Off the ground with it (u 0..1 through the beat): a hand to his ear, the other pumping, knees up.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, -0.1 * s);
      set3(p, HR, -0.12, 0, 0.1 * s - 0.2 * (1 - s));
      set3(p, AL, 0.02, 0, 2.62);
      set3(p, AR, 0.45, 0, 1.9 + 1 * s);
      set3(p, LL, 0.4 * s, 0, 0.7 * s);
      set3(p, LR, -0.4 * s, 0, -0.5 * s);
      break;
    }
    case ACT.groove:
      // Feeling it build: lower and lower (u), a nod on every beat (v), arms pushing down. v < 0: stock still.
      set3(p, BP, 0, HIP_Y - 0.19 * u - 0.03 * Math.max(0, v), 0);
      set3(p, TR, 0, 0, -0.42 * u);
      set3(p, HR, 0, 0, 0.42 * u - 0.2 * Math.max(0, v));
      set3(p, AL, 0.55 * u + 0.1, 0, 0.75 + 0.25 * v);
      set3(p, AR, -0.55 * u - 0.1, 0, 0.75 + 0.25 * v);
      set3(p, LL, 0.32 * u, 0, 0.42 * u);
      set3(p, LR, -0.32 * u, 0, -0.3 * u);
      break;
    case ACT.jump: {
      // Up with everyone else (u 0..1 through the beat): arms thrown up, legs kicked apart.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y - 0.08 * (1 - s), 0);
      set3(p, TR, 0, 0, -0.2 * (1 - s));
      set3(p, HR, 0, 0, 0.18);
      set3(p, AL, -0.35 - 0.35 * s, 0, 1.7 + 1.1 * s);
      set3(p, AR, 0.35 + 0.35 * s, 0, 1.7 + 1.1 * s);
      set3(p, LL, 0.55 * s, 0, 0.35 * s);
      set3(p, LR, -0.55 * s, 0, -0.45 * s);
      break;
    }
    case ACT.ignite: {
      // Down on his haunches with the thing shaking on his back (u: how deep, v: how hard it shakes).
      const q = Math.sin(t * 58) * v;
      set3(p, BP, 0.012 * q, HIP_Y - 0.2 * u, 0.012 * q);
      set3(p, BR, 0.03 * q, 0, 0);
      set3(p, TR, 0, 0, -0.45 * u);
      set3(p, HR, 0, 0.05 * q, 0.5 * u);
      set3(p, AL, 0.75 * u, 0, -0.75 * u);
      set3(p, AR, -0.75 * u, 0, -0.75 * u);
      set3(p, LL, 0.34 * u, 0, 0.45 * u);
      set3(p, LR, -0.34 * u, 0, -0.32 * u);
      break;
    }
    case ACT.fly:
      // Flat out behind one fist, his whole body along the way he is going (u: the turn of it), feet together.
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, u);
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, 0, 0.3);
      set3(p, AL, 0.5, 0, -0.35);
      set3(p, AR, 0.3, 0, 3.0);
      set3(p, LL, 0.06, 0, -0.2 + 0.16 * Math.sin(t * 24));
      set3(p, LR, -0.06, 0, -0.2 - 0.16 * Math.sin(t * 24));
      break;
    case ACT.flail: {
      // It coughs: arms windmilling, legs running on nothing, tipping every way (u: how far over he goes).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0.5 * u * Math.sin(t * 9.5), 0, 0.42 * u * Math.sin(t * 7.3 + 1));
      set3(p, TR, 0, 0, 0.1);
      set3(p, HR, 0.2 * u * Math.sin(t * 8), 0, 0.15);
      set3(p, AL, 0.4 * Math.sin(t * 19) - 0.2, 0, 1.7 + 1.2 * Math.sin(t * 19 + 1.2));
      set3(p, AR, -0.4 * Math.sin(t * 19) + 0.2, 0, 1.7 - 1.2 * Math.sin(t * 19 + 1.2));
      set3(p, LL, 0.15, 0, 0.9 * Math.sin(t * 21));
      set3(p, LR, -0.15, 0, -0.9 * Math.sin(t * 21));
      break;
    }
    case ACT.hero: {
      // Down on one knee, a fist on the grass and his head bowed (u 0), then the head comes up and the fist with it (1).
      set3(p, BP, 0, HIP_Y - 0.185, 0);
      set3(p, BR, 0, 0, -0.1);
      set3(p, LR, -0.22, 0, 1.3);
      set3(p, LL, 0.16, 0, -1.3);
      set3(p, TR, 0, 0, -0.62 + 0.66 * u);
      set3(p, HR, 0, 0, -0.35 + 0.5 * u);
      set3(p, AR, 0.1 + 0.75 * u, 0, 0.72 + 2.15 * u + 0.14 * u * Math.sin(t * 12));
      set3(p, AL, 1.05 - 0.55 * u, 0, -0.7 + 0.6 * u);
      break;
    }
    case ACT.point:
      // Pointing at him up there, following him round (u: how high he is, rad), the other hand to his head.
      set3(p, TR, 0, 0, 0.12 * u);
      set3(p, HR, 0, 0, clamp(u * 0.75, -0.3, 0.7));
      set3(p, AR, 0.5, 0, Math.PI / 2 + clamp(u, -0.4, 1.2));
      set3(p, AL, -0.35, 0, 2.2);
      break;
    case ACT.duck: {
      // Down, hands over his head, as he comes over (u: how deep).
      p[BP + 1] -= 0.2 * u;
      set3(p, TR, 0, 0, -0.75 * u);
      set3(p, HR, 0, 0, -0.1 * u);
      set3(p, AL, 0.18, 0, 2.7 * u);
      set3(p, AR, -0.18, 0, 2.7 * u);
      p[LL] += 0.4 * u; p[LL + 2] += 0.5 * u;
      p[LR] -= 0.4 * u; p[LR + 2] -= 0.35 * u;
      break;
    }
    case ACT.shield:
      // An arm across his face against the blast, leaning away from it.
      set3(p, TR, 0, 0, 0.3 * u);
      set3(p, HR, 0, 0, -0.1);
      set3(p, AR, 0, 0.75, 1.75);
      set3(p, AL, 0.7, 0, -0.2);
      p[LL + 2] += 0.35 * u; p[LR + 2] -= 0.35 * u;
      break;
    case ACT.bow: {
      // All hail: arms up, then right down to the grass, and again.
      const k = 0.5 - 0.5 * Math.cos(t * 5.4 + u);
      p[BP + 1] -= 0.04 * k;
      set3(p, TR, 0, 0, 0.12 - 1.15 * k);
      set3(p, HR, 0, 0, 0.1 - 0.1 * k);
      set3(p, AL, -0.45, 0, 2.85 - 0.5 * k);
      set3(p, AR, 0.45, 0, 2.85 - 0.5 * k);
      p[LL + 2] += 0.12 * k; p[LR + 2] -= 0.12 * k;
      break;
    }
    case ACT.scatter:
      // Get out of the way: arms waving over his head as he goes.
      set3(p, AL, -0.5 - 0.45 * Math.sin(t * 17), 0, 2.7);
      set3(p, AR, 0.5 - 0.45 * Math.sin(t * 17), 0, 2.7);
      set3(p, HR, 0, u, 0.1);
      break;
    default:
      actPose2(a, p, t, u, v);
      break;
  }
}

/** The second five showpieces' acts (the same rules as actPose). */
function actPose2(a: Act, p: Float32Array, t: number, u: number, v: number): void {
  switch (a) {
    case ACT.gawp:
      // Mouth open at whatever is over his head (u: how high), arms hanging out from his sides.
      set3(p, TR, 0, 0, 0.16 * u);
      set3(p, HR, 0, 0, 0.62 * u);
      set3(p, AL, 0.45 * u, 0, 0.3 * u);
      set3(p, AR, -0.45 * u, 0, 0.3 * u);
      break;
    case ACT.scurry: {
      // Running for it, flat out, and getting nowhere (u: how high the knees go; v: he looks back up at it).
      const s = Math.sin(t * 34);
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, -0.16);
      set3(p, TR, 0, 0, -0.3);
      set3(p, HR, 0, v, 0.32);
      set3(p, AL, 0.2, 0, 1.25 * s);
      set3(p, AR, -0.2, 0, -1.25 * s);
      set3(p, LL, 0, 0, -1.25 * u * s);
      set3(p, LR, 0, 0, 1.25 * u * s);
      break;
    }
    case ACT.dangle:
      // Up to the waist in something, only his legs left out of it, kicking (u: how hard; v: the swing of him).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, v);
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, 0, 0);
      set3(p, AL, -0.1, 0, 3);
      set3(p, AR, 0.1, 0, 3);
      set3(p, LL, 0.3 * u, 0, 0.95 * u * Math.sin(t * 23));
      set3(p, LR, -0.3 * u, 0, -0.95 * u * Math.sin(t * 23));
      break;
    case ACT.cling:
      // Hanging on to a pair of legs for dear life (u: how he kicks; v: the swing of him).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, v);
      set3(p, TR, 0, 0, 0.05);
      set3(p, HR, 0.1 * Math.sin(t * 9), 0, 0.3);
      set3(p, AL, 0, -0.45, 1.95);
      set3(p, AR, 0, 0.45, 1.95);
      set3(p, LL, 0.18, 0, 0.75 * u * Math.sin(t * 15 + 1));
      set3(p, LR, -0.18, 0, -0.75 * u * Math.sin(t * 15 + 1));
      break;
    case ACT.splat:
      // Flat on his face, a cheek on the grass (u: which way he looks), his legs thrown up by whoever lands on him (v).
      set3(p, BP, 0, 0.2, 0);
      set3(p, BR, 0, 0, -1.52);
      set3(p, TR, 0, 0, 0.12 * v);
      set3(p, HR, 0, u, 0.25 + 0.2 * v);
      set3(p, AL, -0.75 - 0.2 * v, 0, 2.6);
      set3(p, AR, 0.75 + 0.2 * v, 0, 2.6);
      set3(p, LL, 0.3, 0, -0.1 - 0.95 * v);
      set3(p, LR, -0.3, 0, -0.05 - 0.75 * v);
      break;
    case ACT.dizzy: {
      // Sat where he fell, his head going round and round (u: how far gone he is; v: both arms up, he is all right; 2 more: sat on the grass itself).
      const c = t * 8.5;
      const low = v >= 2;
      if (low) v -= 2;
      set3(p, BP, 0, low ? HIP_Y - 0.2 : HIP_Y, 0);
      set3(p, BR, 0.05 * u * Math.sin(c), 0, 0.06);
      set3(p, TR, 0.12 * u * Math.sin(c), 0, 0.06 * u * Math.cos(c));
      set3(p, HR, 0.3 * u * Math.sin(c + 0.4), 0, 0.1 + 0.26 * u * Math.cos(c + 0.4));
      set3(p, AL, 0.55 - (1.6 + 0.12 * Math.sin(t * 13)) * v, 0, -0.25 + 2.95 * v);
      set3(p, AR, -0.55 + (1.6 + 0.12 * Math.sin(t * 13)) * v, 0, -0.25 + 2.95 * v);
      set3(p, LL, 0.28, 0, 1.4);
      set3(p, LR, -0.28, 0, 1.4);
      break;
    }
    case ACT.drive: {
      // Low in the seat, hands on the wheel, sawing at it (u -1..1), shaken about by the road (v).
      set3(p, BP, 0, HIP_Y - 0.12 + 0.02 * v, 0);
      set3(p, BR, 0, 0, 0.1);
      set3(p, TR, 0.16 * u, 0, 0);
      set3(p, HR, 0.24 * u, 0, 0.05 + 0.12 * v);
      set3(p, AL, 0, -0.35, 1.35 + 0.35 * u);
      set3(p, AR, 0, 0.35, 1.35 - 0.35 * u);
      set3(p, LL, 0.06, 0, 1.5);
      set3(p, LR, -0.06, 0, 1.5);
      break;
    }
    case ACT.balance: {
      // Stood up on something going round (u: how fast, 0..1): knees bent, arms out like a tightrope walker, loving it (v 0..1: fists up).
      const s = Math.sin(t * 13);
      set3(p, BP, 0, HIP_Y - 0.07 - 0.02 * s, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0.16 * u * Math.sin(t * 7.5), 0, -0.14);
      set3(p, HR, -0.1 * u * Math.sin(t * 7.5), 0, 0.2);
      set3(p, AL, 1.35 + 0.22 * s - 2.1 * v, 0, 0.35 + 2.3 * v);
      set3(p, AR, -1.35 + 0.22 * s + 2.1 * v, 0, 0.35 + 2.3 * v);
      set3(p, LL, 0.42, 0, 0.3);
      set3(p, LR, -0.42, 0, -0.18);
      break;
    }
    case ACT.wave: {
      // The big flag, side to side over his head, the other fist going.
      const s = Math.sin(t * 7.4);
      set3(p, TR, -0.14 * s, 0, 0.04);
      set3(p, HR, 0.08 * s, 0, 0.14);
      set3(p, AR, 0.1 + 0.62 * s, 0, 2.98);
      set3(p, AL, -0.55, 0, 2.1 + 0.6 * Math.sin(t * 14.8));
      break;
    }
    case ACT.shake: {
      // Both hands round the bottle, shaking the life out of it (u).
      const q = Math.sin(t * 42) * u;
      set3(p, BP, 0, HIP_Y - 0.04 * u + 0.015 * q, 0);
      set3(p, TR, 0, 0, -0.1 + 0.05 * q);
      set3(p, HR, 0, 0, 0.12 - 0.08 * q);
      set3(p, AL, 0, -0.62, 0.95 + 0.4 * q);
      set3(p, AR, 0, 0.62, 0.95 + 0.4 * q);
      set3(p, LL, 0.2, 0, 0.12);
      set3(p, LR, -0.2, 0, -0.08);
      break;
    }
    case ACT.spray: {
      // Leaning away from it as it goes off, hosing everyone down (u -1..1: to his left, to his right).
      set3(p, BP, 0, HIP_Y - 0.03, 0);
      set3(p, TR, -0.2 * u, 0, 0.12);
      set3(p, HR, 0.1 * u, 0, 0.12);
      set3(p, AL, 0.75 * Math.max(0, -u), -0.62 * Math.max(0, u), 1.5);
      set3(p, AR, -0.75 * Math.max(0, u), 0.62 * Math.max(0, -u), 1.5);
      set3(p, LL, 0.3, 0, 0.3);
      set3(p, LR, -0.3, 0, -0.3);
      break;
    }
    case ACT.push:
      // Shoulder to it (his legs are his own).
      set3(p, TR, 0, 0, -0.6);
      set3(p, HR, 0, 0, 0.5);
      set3(p, AL, 0, -0.1, 2.05);
      set3(p, AR, 0, 0.1, 2.05);
      break;
    case ACT.load:
      // In the barrel to the armpits, elbows over the rim (u: how it is tilted; v: which way he looks).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, u);
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, v, 0.06);
      set3(p, AL, 1.05, 0, 0.5);
      set3(p, AR, -1.05, 0, 0.5);
      set3(p, LL, 0, 0, 0);
      set3(p, LR, 0, 0, 0);
      break;
    case ACT.ears:
      // Down small with his hands over his ears (u), shaking.
      p[BP + 1] -= 0.17 * u;
      set3(p, TR, 0, 0, -0.42 * u);
      set3(p, HR, 0.03 * Math.sin(t * 40), 0, 0.05 * u);
      set3(p, AL, 0.02, -0.1, 2.5);
      set3(p, AR, -0.02, 0.1, 2.5);
      p[LL] += 0.34 * u; p[LL + 2] += 0.42 * u;
      p[LR] -= 0.34 * u; p[LR + 2] -= 0.3 * u;
      break;
    case ACT.legs:
      // Head first in it, and only the legs still know (u: how hard they go).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0.14 * u * Math.sin(t * 12), 0, Math.PI + 0.12 * u * Math.sin(t * 9));
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, 0, 0);
      set3(p, AL, 0, 0, 0);
      set3(p, AR, 0, 0, 0);
      set3(p, LL, 0.35, 0, 0.95 * u * Math.sin(t * 21));
      set3(p, LR, -0.35, 0, -0.95 * u * Math.sin(t * 21));
      break;
    case ACT.tada: {
      // Arms flung up and out, chest first: ta da (u: how far up they have got).
      const s = Math.sin(t * 13);
      set3(p, TR, 0, 0, 0.14 * u);
      set3(p, HR, 0.05 * s, 0, 0.16 * u);
      // (Well out: these heads hide an arm that goes straight up.)
      set3(p, AL, -1.05 * u - 0.12 * s, 0, 0.6 + 2.1 * u);
      set3(p, AR, 1.05 * u + 0.12 * s, 0, 0.6 + 2.1 * u);
      break;
    }
    case ACT.bum:
      // Knocked on his backside, legs in the air (u), shaking his head clear (v).
      set3(p, BP, 0, 0.18, 0);
      set3(p, BR, 0, 0, 0.3 + 0.45 * u);
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, 0.45 * v * Math.sin(t * 24), -0.05);
      set3(p, AL, 0.6, 0, -0.7);
      set3(p, AR, -0.6, 0, -0.7);
      set3(p, LL, 0.3, 0, 1.3 + 0.35 * u);
      set3(p, LR, -0.3, 0, 1.3 + 0.35 * u);
      break;
    case ACT.shred:
      // His left hand up the neck, the right arm going round like a windmill (u: its angle), his head banging (v 0..1).
      set3(p, BP, 0, HIP_Y - 0.05 - 0.04 * v, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, 0.1 - 0.26 * v);
      set3(p, HR, 0, 0, 0.2 - 0.6 * v);
      set3(p, AL, 0.62, 0, 1.28);
      set3(p, AR, -0.18, 0, u);
      set3(p, LL, 0.42, 0, 0.34);
      set3(p, LR, -0.42, 0, -0.22);
      break;
    case ACT.chord: {
      // THE chord: down, then up off the boards with his legs split and his arm thrown at the sky, and down on the strings (u 0..1).
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      const hit = clamp((u - 0.62) / 0.2, 0, 1);
      set3(p, BP, 0, HIP_Y - 0.14 * (1 - s), 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, 0.18 * s - 0.3 * (1 - s));
      set3(p, HR, 0, 0, 0.3 * s - 0.2 * hit);
      set3(p, AL, 0.62, 0, 1.28);
      set3(p, AR, 0.4 * (1 - hit), 0, 3 - 2.1 * hit);
      set3(p, LL, 1.1 * s + 0.2, 0, 0.5 * s);
      set3(p, LR, -1.1 * s - 0.2, 0, -0.5 * s);
      break;
    }
    case ACT.dive:
      // Off the edge, spread like a star (u: how far over he has gone).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, -1.45 * u);
      set3(p, TR, 0, 0, 0.1);
      set3(p, HR, 0, 0, 0.75 * u);
      set3(p, AL, -1.05, 0, 2.7);
      set3(p, AR, 1.05, 0, 2.7);
      set3(p, LL, 0.4, 0, -0.3 * u);
      set3(p, LR, -0.4, 0, -0.3 * u);
      break;
    case ACT.crowd: {
      // On his back on a sea of hands, still playing: a fist at the roof on every beat (u 0..1), his feet going (v).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0.05 * Math.sin(t * 6), 0, 1.46);
      set3(p, TR, 0, 0, -0.08);
      set3(p, HR, 0, 0, -0.3 + 0.12 * u);
      set3(p, AL, 0.62, 0, 1.28);
      set3(p, AR, 0.25, 0, 1.1 + 0.75 * u);
      set3(p, LL, 0.16, 0, 0.3 + 0.5 * v * Math.sin(t * 13));
      set3(p, LR, -0.16, 0, 0.3 - 0.5 * v * Math.sin(t * 13));
      break;
    }
    case ACT.drum: {
      // Both sticks, everywhere at once, his hair in his eyes (u: how hard).
      const s = Math.sin(t * 23);
      set3(p, BP, 0, HIP_Y - 0.03, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0.12 * u * Math.sin(t * 7), 0, -0.1);
      set3(p, HR, 0.24 * u * Math.sin(t * 7), 0, 0.12 - 0.3 * u * Math.abs(Math.sin(t * 6.6)));
      set3(p, AL, 0.35, 0, 1.75 + 0.95 * u * s);
      set3(p, AR, -0.35, 0, 1.75 - 0.95 * u * s);
      break;
    }
    case ACT.keys: {
      // Up and down the keys, hopping from foot to foot (u 0..1: through the beat).
      const s = Math.sin(t * 17);
      set3(p, TR, 0.14 * Math.sin(t * 6.6), 0, -0.16);
      set3(p, HR, 0.2 * Math.sin(t * 6.6), 0, 0.1 - 0.3 * u);
      set3(p, AL, 0.1 + 0.2 * Math.sin(t * 5), 0, 1.22 + 0.18 * s);
      set3(p, AR, -0.1 + 0.2 * Math.sin(t * 5), 0, 1.22 - 0.18 * s);
      break;
    }
    case ACT.surf:
      // Side on along the board, low, arms out over the rails (u -1..1: which way he leans; v: up tall with a fist in the air).
      set3(p, BP, 0, HIP_Y - 0.07 * (1 - v), 0);
      set3(p, BR, 0.12 * u, 0, 0);
      set3(p, TR, 0.24 * u, 0, -0.34 * (1 - v));
      set3(p, HR, -0.15 * u, 0, 0.26);
      set3(p, AL, 1.3 + 0.35 * u, 0, 0.35);
      set3(p, AR, -1.3 + 0.35 * u + 1.9 * v, 0, 0.35 + 2.4 * v);
      set3(p, LL, 0.52, 0, 0.28);
      set3(p, LR, -0.52, 0, 0.12);
      break;
    case ACT.tube: {
      // Bobbing about in a rubber ring, feet up, waving both arms (u: 0 having a lovely time, 1 he has seen the fin).
      const s = Math.sin(t * (7 + 13 * u));
      set3(p, BP, 0, 0.27, 0);
      set3(p, BR, 0.1 * Math.sin(t * 3.4), 0, 0.26);
      set3(p, TR, 0, 0, 0.05 - 0.2 * u);
      set3(p, HR, 0, 0.35 * u * Math.sin(t * 15), 0.02);
      set3(p, AL, -0.7 - 0.3 * s, 0, 2.5 + 0.3 * s * u);
      set3(p, AR, 0.7 - 0.3 * s, 0, 2.5 - 0.3 * s * u);
      set3(p, LL, 0.2, 0, 1.25 + 0.3 * u * s);
      set3(p, LR, -0.2, 0, 1.25 - 0.3 * u * s);
      break;
    }
    case ACT.chomp: {
      // The shark: under the grass to its fin (u 1), then up, his two arms its jaws (v 0..1: shut).
      const o = 1 - v;
      set3(p, BP, 0, HIP_Y - 1.86 * u, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, -0.12);
      set3(p, HR, 0, 0, 0.1);
      set3(p, AL, 0, -0.5, 1.45 - 0.55 * o);
      set3(p, AR, 0, 0.5, 1.6 + 0.95 * o);
      break;
    }
    case ACT.bend:
      // The leading man's bow, right down (u), one arm across him and the other thrown out behind.
      set3(p, BP, 0, HIP_Y - 0.03 * u, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, 0.08 - 1.2 * u);
      set3(p, HR, 0, 0, 0.12 - 0.32 * u);
      set3(p, AR, 0, 0.75, 1.1);
      set3(p, AL, 1.05, 0, 0.3 - 0.9 * u);
      set3(p, LL, 0.06, 0, 0.3 * u);
      set3(p, LR, -0.06, 0, -0.28 * u);
      break;
    default:
      break;
  }
}
