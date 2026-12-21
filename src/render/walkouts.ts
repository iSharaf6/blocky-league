import * as THREE from 'three';
import { PF, STATE_CODE } from '../game/replay';
import { lineupShot, lineupSpot } from '../game/showcase';
import { HALF_L, HALF_W } from '../sim/constants';
import type { SceneShot } from './cameraRig';
import { DRAGON_GREEN, dragonBody, dragonWing } from './dragon';
import { mix } from './palette';
import { voxelMaterial } from './voxel';
import type { GroundSound } from './worldSite';
import { Burst, Clay, Shape, glowMaterial, hash2, sheerMaterial, type Spark, type WorldClock } from './worldKit';

/**
 * THE WALKOUTS that bring your team on (the shop's 'kickoff' slot, the three dearest): each is a beat of its own before
 * the line-up, played out with your real eleven, and comes over the ground again in the fly-in, on your goals and after
 * a win.
 *
 * - PARACHUTE DROP: they come down out of the sky on canopies in your colours, steer in, and land in line one by one.
 * - JET FLYOVER: five jets in an arrow come over the end of the ground straight down the row, painting the sky.
 * - DRAGON FLYOVER: a dragon swoops in and breathes a ring of fire by the touchline, and out through it they run.
 *
 * Presentation only: men are placed in the DRAWN frame, as the line-up itself does (game/showcase.ts), never in the
 * match. Everything is built with the ground, before kick-off; a walkout is three or four draws.
 */
export type WalkoutId = 'kickparachute' | 'kickjets' | 'kickdragon';
export const isWalkout = (id: string | undefined): id is WalkoutId => id === 'kickparachute' || id === 'kickjets' || id === 'kickdragon';

/** How long each one's beat before the line-up is (s), and how much of the line-up follows it: a tap goes straight past both. */
export const WALKOUT_S: { readonly [k in WalkoutId]: number } = { kickparachute: 3.3, kickjets: 2.7, kickdragon: 3.9 };
export const LINEUP_AFTER = 0.76;
/** After your goal one comes over again: how long it has been under way when the lens cuts to it, and for how long (s). */
export const WALK_LEAD_S = 0.42;
export const WALK_CUT_S = 1.15;

const ROW_Z = -(HALF_W - 5.5);
const TO_CAMERA = Math.PI / 2;
const N = 11;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number): number => { const k = clamp01(v); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const STYLE = { armsUp: 4, crouch: 10, award: 16 } as const;

/** One man of the beat: where he is drawn and what he does. */
export interface WalkMan { x: number; y: number; z: number; facing: number; state: 'air' | 'land' | 'run' | 'stand' | 'cheer' | 'away'; k: number }

// ------------------------------------------------------------------ the parachutes

/** When man `i` lands (s): every other man along the row, then the ones between them (their canopies clear of each other), the captain last. */
export const landAt = (i: number, n = N): number => {
  const first = (n - 1 - i) % 2 === 1;
  return (first ? 1 : 1.72) + (i / Math.max(1, n - 1)) * 0.68;
};
/** Where he is `t` s in: steering in from a loose formation, the last metre a little slower, then down and up again. */
export function parachuteMan(i: number, n: number, t: number, out: WalkMan): WalkMan {
  const spot = lineupSpot(i, n);
  const left = landAt(i, n) - t;
  const far = ease(left / 1.7);
  const mid = (n - 1) / 2;
  const sway = Math.sin(t * 2.2 + i * 1.9) * 0.35 * far;
  out.x = spot.x + (mid - i) * 0.8 * far + sway;
  out.z = spot.z + (i % 2 ? -1.7 : 1.3) * far;
  out.y = left > 0 ? left * 4.3 + Math.max(0, left - 0.35) * 1.9 : 0;
  out.facing = TO_CAMERA + sway * 0.3;
  out.state = left > 0 ? 'air' : left > -0.32 ? 'land' : left > -1.1 ? 'cheer' : 'stand';
  out.k = left > 0 ? 1 : clamp01(1 + left / 0.32);
  return out;
}

/** A canopy seen from under: a shallow dome in panels of the two colours, a pale rim, the lines down to his shoulders. */
function canopy(a: number, b: number): THREE.BufferGeometry {
  const W = 15, D = 10, H = 5;
  const g = new Clay(W, H, D);
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
    const u = (x + 0.5 - W / 2) / (W / 2), v = (z + 0.5 - D / 2) / (D / 2);
    const r = u * u + v * v;
    if (r > 1.02) continue;
    const y = Math.floor(Math.sqrt(Math.max(0, 1 - r)) * (H - 0.4));
    // (Five broad panels, the edge of it in a paler shade of each.)
    const c = Math.floor(x / 3) % 2 ? b : a;
    const col = r > 0.72 ? mix(c, 0xffffff, 0.3) : c;
    for (let q = Math.max(0, y - 1); q <= y; q++) g.set(x, q, z, col);
  }
  const s = new Shape();
  s.at(0, 1.62, 0, () => s.clay(g, 0.158, [W / 2, 0, D / 2]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    // (Four cords, each from a corner of the rim to a shoulder.)
    const x0 = sx * 0.95, z0 = sz * 0.5, x1 = sx * 0.24, y0 = 1.7, y1 = 0.1;
    s.box((x0 + x1) / 2, (y0 + y1) / 2, z0 / 2, 0.035, Math.hypot(x0 - x1, y0 - y1, z0), 0.035, 0xf4f1e6, { rotZ: -Math.atan2(x0 - x1, y0 - y1), rotX: Math.atan2(z0, y0 - y1) * 0.96 });
  }
  return s.build();
}

// ------------------------------------------------------------------ the jets

/** A jet, nose along +x, 9 m long: club colours down its back, a bright canopy, two tails. */
function jetShape(s: Shape, a: number, b: number): void {
  const PALE = 0xeef1f6, GREY = 0xb8bfcc;
  s.box(0, 0, 0, 7, 1, 1.15, PALE, { top: a });
  s.box(4.1, -0.02, 0, 1.6, 0.74, 0.8, a);
  s.box(5.2, -0.06, 0, 0.8, 0.44, 0.46, b);
  s.box(1.9, 0.64, 0, 1.9, 0.52, 0.72, 0x2f5f86, { top: 0x7fd0f4 });
  s.box(-0.7, 0.62, 0, 3.6, 0.36, 0.5, a, { top: b });
  // Swept wings in steps, their tips in the second colour; tailplanes; twin fins leaning out.
  for (const z of [-1, 1]) {
    for (let k = 0; k < 4; k++) s.box(-0.4 - k * 0.62, -0.08, z * (1.05 + k * 0.92), 3.1 - k * 0.56, 0.2, 0.94, k === 3 ? b : k % 2 ? PALE : GREY, { top: k === 3 ? b : a });
    s.box(-3.3, 0, z * 1.05, 1.4, 0.18, 1.5, GREY, { top: a });
    s.box(-3, 1.1, z * 0.52, 1.5, 1.7, 0.18, a, { rotX: z * 0.24, top: b });
    s.box(-3.7, -0.05, z * 0.36, 0.6, 0.62, 0.56, 0x3a3f4c);
  }
}
/** The arrow: each one's place behind the leader (along, across, up). */
const VEE = [[0, 0, 0], [-8, -7, -0.6], [-8, 7, -0.6], [-16, -14, -1.2], [-16, 14, -1.2]] as const;
const JET_V = 92;

/** Smoke laid along `len` metres behind each jet from x0, in five colours, hanging a while. */
function smokeTrail(cols: readonly number[], x0: number, len: number): Spark[] {
  const out: Spark[] = [];
  const step = 3.4;
  VEE.forEach(([dx, dz, dy], j) => {
    for (let d = 0; d < len; d += step) {
      const i = Math.round(d / step);
      const q = (k: number) => hash2(i, j * 7 + k) - 0.5;
      out.push({ at: [x0 + d, dy, dz], v: [q(1) * 2.4, 0.5 + q(2), q(3) * 2.4], delay: Math.max(0, (d - dx + 5) / JET_V), life: 2.3 + q(4), size: 2.3 + q(5) * 1.2, g: -0.2, drag: 0.6, color: q(6) > 0.3 ? mix(cols[j], 0xffffff, 0.3) : cols[j] });
    }
  });
  return out;
}

// ------------------------------------------------------------------ the ring of fire

const RING = { x: 0.9 - 5 * 1.35, y: 2.75, z: -(HALF_W + 1.5), r: 2.85 };
const FIRE = [0xff4a1a, 0xff7a1a, 0xffa42a, 0xffd23a, 0xfff2a0] as const;
/** When the pair man `i` runs in with comes through (s), and how long his run to his place in the row is. */
export const throughAt = (i: number, n = N): number => {
  // (From the middle of the row out, two at a time.)
  const c = Math.abs(i - (n - 1) / 2);
  return 1.45 + Math.floor((c + 0.5) / 1) * 0.2;
};
export function dragonMan(i: number, n: number, t: number, out: WalkMan): WalkMan {
  const spot = lineupSpot(i, n);
  const from = throughAt(i, n);
  const side = Math.sign((n - 1) / 2 - i) || 0;
  const x0 = RING.x + side * 0.55, z0 = RING.z - 0.7;
  const d = Math.hypot(spot.x - x0, spot.z - z0);
  const run = Math.max(0.8, d / 8.2);
  const u = (t - from) / run;
  out.y = 0;
  if (u <= 0) {
    // (Not out of the fire yet: nowhere to be seen.)
    out.x = x0; out.z = z0; out.y = -9; out.facing = TO_CAMERA; out.state = 'away'; out.k = 0;
    return out;
  }
  if (u < 1) {
    // Straight out of the ring first, then away to his place.
    const e = u < 0.5 ? u * (1.35 - 0.7 * u) : 1 - (1 - u) * (1 - u) * 2 * (1 - 0.5);
    const k = Math.max(u, Math.min(1, e));
    const w = ease((k - 0.12) / 0.88);
    out.x = lerp(x0, spot.x, w);
    out.z = lerp(z0, spot.z, k);
    const du = 0.02;
    const k2 = Math.min(1, k + du), w2 = ease((k2 - 0.12) / 0.88);
    out.facing = Math.atan2(lerp(z0, spot.z, k2) - out.z, lerp(x0, spot.x, w2) - out.x);
    out.state = 'run';
    out.k = 1 - ease((u - 0.8) / 0.2) * 0.7;
    // (He ducks out of the hoop with a hop over its foot.)
    out.y = u < 0.22 ? Math.sin((u / 0.22) * Math.PI) * 0.5 : 0;
    return out;
  }
  out.x = spot.x; out.z = spot.z;
  out.facing = TO_CAMERA;
  out.state = t - from - run < 0.8 ? 'cheer' : 'stand';
  out.k = 1;
  return out;
}

/** Over the ground again: in the fly-in, behind the goal you scored in, after a win, or (`over`) across a WORLD's own shot of your goal. */
type Air = { kind: 'in' | 'goal' | 'win' | 'over'; t: number; gx: number };

export class Walkout {
  readonly group = new THREE.Group();
  readonly s: number;
  private readonly clock: WorldClock = { uT: { value: 0 }, uParty: { value: 0 }, uSnow: { value: 0 } };
  private readonly frees: { dispose(): void }[] = [];
  private readonly man: WalkMan = { x: 0, y: 0, z: 0, facing: 0, state: 'stand', k: 0 };
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  /** Seconds into the beat (negative: not on). */
  private beatT = -1;
  private air: Air | null = null;
  private canopies: THREE.InstancedMesh | null = null;
  private jets: THREE.Mesh | null = null;
  private trail: Burst | null = null;
  private dragon: { body: THREE.Mesh; wings: THREE.Mesh[] } | null = null;
  private ring: { fire: THREE.Mesh; veil: THREE.Mesh; n: number; from: number } | null = null;
  private breath: Burst | null = null;
  private breathed = -1;
  private readonly aim = new THREE.Vector3();
  /** The roar, the whoosh and the thump of it (the match gives it a voice; the shop's stage stays quiet). */
  onCue: ((c: GroundSound) => void) | null = null;
  private cued = 0;

  /** `roof`: the far stand's roof (m, 0: no stand). */
  constructor(readonly id: WalkoutId, shirt: number, shirt2: number, private readonly roof: number) {
    this.s = WALKOUT_S[id];
    if (id === 'kickparachute') {
      const g = canopy(shirt, shirt2);
      this.frees.push(g);
      const im = (this.canopies = new THREE.InstancedMesh(g, voxelMaterial, N));
      im.frustumCulled = false;
      im.count = 0;
      this.group.add(im);
      this.frees.push(im);
    } else if (id === 'kickjets') {
      const s = new Shape();
      VEE.forEach(([dx, dz, dy]) => s.at(dx, dy, dz, () => jetShape(s, shirt, shirt2), 0, 1.2));
      // (Lit alike all over: from underneath, which is how they are seen, the sun would leave them black.)
      this.jets = this.mesh(s.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      const pale = shirt2 === 0xfbfbf4 ? 0xffd23a : shirt2;
      this.trail = this.fire(smokeTrail([shirt, pale, pale, shirt, shirt].map((c) => mix(c, 0xffffff, 0.12)), -76, 176));
    } else {
      const col = { ...DRAGON_GREEN, web: shirt === 0x4fb35a ? shirt2 : shirt };
      const K = 0.25;
      const body = this.mesh(new Shape().clay(dragonBody(col), K, [27, 9, 6.5]).build(), voxelMaterial);
      body.rotation.order = 'YZX';
      const wg = new Shape().clay(dragonWing(col), K, [8, 0, 0]).build();
      this.frees.push(wg);
      const wings = [-1, 1].map((z) => {
        const m = new THREE.Mesh(wg, voxelMaterial);
        m.scale.z = z;
        m.position.set(2 * K, 2.6 * K, z * 2.6 * K);
        m.frustumCulled = false;
        body.add(m);
        return m;
      });
      this.dragon = { body, wings };
      this.buildRing();
      const flame: Spark[] = [];
      for (let i = 0; i < 90; i++) flame.push({
        at: [0, 0, 0], v: [15 + hash2(i, 1) * 9, (hash2(i, 2) - 0.5) * 3.4, (hash2(i, 3) - 0.5) * 3.4], delay: (i / 90) * 0.75, life: 0.42 + hash2(i, 4) * 0.2,
        size: 0.42 + (i % 4) * 0.2, g: -3, drag: 1.6, color: FIRE[i % 5],
      });
      this.breath = this.fire(flame);
    }
    this.hide();
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    this.frees.push(g);
    if (m !== voxelMaterial) this.frees.push(m);
    this.group.add(o);
    return o;
  }

  private fire(s: Spark[]): Burst {
    const b = new Burst(s, false);
    this.frees.push(b);
    this.group.add(b.mesh);
    return b;
  }

  /** The hoop: tongues of flame all round it (lit from the top both ways: its draw range), a veil of light across it. */
  private buildRing(): void {
    const s = new Shape(true);
    const n = 44;
    let per = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n);
      const x = Math.cos(a) * RING.r, y = Math.sin(a) * RING.r;
      const before = s.tris;
      for (let k = 0; k < 3; k++) {
        const p: [number, number, number] = [x + (hash2(i, k) - 0.5) * 0.24, y + (hash2(i, k, 2) - 0.5) * 0.24, (hash2(i, k, 3) - 0.5) * 0.4];
        s.move('rise', { speed: 1.5 + hash2(i, k, 4), phase: hash2(i, k, 5) * 3, reach: 0.95 + k * 0.2, weight: 0.12, pivot: p }, () => s.box(p[0], p[1], p[2], 0.5 - k * 0.07, 0.62, 0.42, FIRE[(i + k * 2) % 5]));
      }
      s.box(x, y, 0, 0.44, 0.44, 0.34, FIRE[1 + (i % 2)]);
      per = (s.tris - before) * 3;
    }
    const fire = this.mesh(s.build(), glowMaterial(this.clock, true));
    const v = new Shape(true, true);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, b = ((i + 1.02) / 26) * Math.PI * 2;
      const swirl = 0.9;
      v.move('spin', { speed: 2.4, pivot: [0, 0, 0] }, () => {
        const p = (r: number, q: number): [number, number, number] => [Math.cos(q) * r, Math.sin(q) * r, 0];
        const c = i % 3 === 0 ? 0xffd45a : i % 3 === 1 ? 0xffb23a : 0xff9a2a;
        v.quad([p(0.01, a + swirl), p(RING.r * 0.96, a), p(RING.r * 0.96, b), p(0.012, b + swirl)], c, [1, 0.72, 0.72, 1]);
      });
    }
    const veil = this.mesh(v.build(), sheerMaterial(this.clock, false));
    veil.renderOrder = 4;
    for (const o of [fire, veil]) o.position.set(RING.x, RING.y, RING.z);
    this.ring = { fire, veil, n: per * n, from: -1 };
  }

  private hide(): void {
    if (this.canopies) this.canopies.visible = false;
    if (this.jets) this.jets.visible = false;
    if (this.dragon) this.dragon.body.visible = false;
    if (this.ring) this.ring.fire.visible = this.ring.veil.visible = false;
  }

  // ------------------------------------------------------------------ the beat before the line-up

  begin(): void {
    this.beatT = 0;
    this.cued = 0;
    this.breathed = -1;
    this.air = null;
  }

  /** The beat is over (or tapped past): what is still in the air finishes by itself; a canopy or a man never hangs there. */
  end(): void {
    if (this.beatT < 0) return;
    this.beatT = -1;
    if (this.canopies) this.canopies.visible = false;
  }

  /** The eleven `t` s into the beat, written into the drawn frame (`order`: player indices along the row). `tall`: a man's height. */
  frame(f: Float32Array, order: readonly number[], t: number, time: number): void {
    const n = order.length;
    const m = this.man;
    for (let i = 0; i < n; i++) {
      if (this.id === 'kickparachute') parachuteMan(i, n, t, m);
      else if (this.id === 'kickdragon') dragonMan(i, n, t, m);
      else {
        const p = lineupSpot(i, n);
        m.x = p.x; m.z = p.z; m.y = 0; m.facing = TO_CAMERA; m.k = 1;
        m.state = t > 1.2 + i * 0.05 && t < 2.5 ? 'cheer' : 'stand';
      }
      const o = order[i] * PF;
      f[o] = m.x; f[o + 1] = m.z; f[o + 2] = m.y; f[o + 3] = m.facing;
      f[o + 5] = time + i * 0.13;
      f[o + 6] = m.state === 'run' ? (t * 2.1 + i * 0.31) % 1 : (time * 0.6 + i * 0.37) % 1;
      f[o + 7] = m.state === 'run' ? 7.4 * m.k : 0;
      f[o + 8] = m.state === 'air' || m.state === 'land' ? m.k : 0;
      f[o + 10] = 0; f[o + 12] = 0; f[o + 14] = 0;
      const pose = m.state === 'air' ? STYLE.award : m.state === 'land' ? STYLE.crouch : m.state === 'cheer' ? STYLE.armsUp : 0;
      f[o + 4] = pose ? STATE_CODE.celebrate : STATE_CODE.move;
      f[o + 13] = pose;
    }
  }

  /** The lens `t` s into the beat; its last moments settle onto the line-up's own opening. */
  shot(t: number, n: number, out: SceneShot, tall: number): SceneShot {
    const mid = 0.9 - ((n - 1) / 2) * 1.35;
    const u = tall / 1.9;
    lineupShot(1 - LINEUP_AFTER, n, out, tall);
    let px = out.px, py = out.py, pz = out.pz, tx = out.tx, ty = out.ty, tz = out.tz, fov = out.fov;
    let w = 1;
    if (this.id === 'kickparachute') {
      const down = ease((t - 0.2) / 2);
      w = ease((t - 2.45) / 0.85);
      px = mid + 1.6 - t * 0.35; py = 1.1 * u; pz = ROW_Z + 14.4 * u - t * 0.6;
      tx = mid + 0.4; ty = lerp(7.4, 2, down); tz = ROW_Z - 1; fov = 42;
    } else if (this.id === 'kickjets') {
      // Down the row from its near end, low, with all that sky over the far end: they come right over the lens.
      const back = ease((t - 1.1) / 0.7);
      w = 0;
      px = 5.4 * u; py = 0.85 * u; pz = ROW_Z + 3.4 * u;
      tx = lerp(-14, -9, back); ty = lerp(6.6, 9.4, back) - ease((t - 2) / 0.6) * 6.6; tz = ROW_Z - 0.6; fov = lerp(46, 56, back);
    } else {
      w = ease((t - 3.15) / 0.75);
      const near = ease(t / 1.2);
      px = RING.x + lerp(5.2, 2.6, near); py = lerp(2.6, 1.5, near) * u; pz = ROW_Z + lerp(12.5, 9.6, near) * u;
      tx = RING.x - 0.2; ty = lerp(5.4, 3.1, near); tz = RING.z; fov = 42;
    }
    out.px = lerp(px, out.px, w); out.py = lerp(py, out.py, w); out.pz = lerp(pz, out.pz, w);
    out.tx = lerp(tx, out.tx, w); out.ty = lerp(ty, out.ty, w); out.tz = lerp(tz, out.tz, w);
    out.fov = lerp(fov, out.fov, w);
    return out;
  }

  // ------------------------------------------------------------------ over the ground again

  /** It comes over by itself: in the fly-in, behind the goal you scored in, and after a win. */
  fly(kind: Air['kind'], gx = 1): void {
    this.air = { kind, t: 0, gx: Math.sign(gx) || 1 };
    this.cued = 0;
    this.breathed = -1;
    if (this.jets) this.startJets();
  }

  /**
   * The lens on it after your goal in the goal at x `gx`, `t` s into its flight: from the grass in front of that goal, low,
   * up at the end of the ground it comes over, turning with it.
   */
  goalCut(cam: THREE.PerspectiveCamera, gx: number, t: number): void {
    const s = Math.sign(gx) || 1;
    const back = Math.max(1, 1.7 / cam.aspect);
    // (Where it is now: the arrow of jets, the dragon, the middle of the stick of canopies.)
    let ty = 9, tz = 0, px = HALF_L - 19, pz = 13, fov = 50;
    if (this.jets) {
      tz = Math.max(-16, Math.min(20, this.jets.position.z)) * 0.55;
      ty = this.jetAt.y * 0.74; px = HALF_L - 14; pz = 10; fov = 50;
    } else if (this.dragon) {
      const b = this.dragon.body.position;
      tz = b.z * 0.8; ty = b.y * 0.86; px = HALF_L - 20; pz = 9; fov = 46;
    } else { ty = 14.5 - t * 2.4; pz = 9; fov = 34; }
    cam.position.set(s * (HALF_L - (HALF_L - px) * back), 1.9, pz * back);
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(s * (HALF_L + 9), ty, tz);
    cam.updateMatrixWorld();
  }

  private jetYaw = 0;
  private startJets(): void {
    const a = this.air;
    const t = this.trail!;
    // (Where the leader is when its clock starts, and which way: along the far stand, or across behind the goal.)
    if (!a) { this.jetAt.set(0, 34, ROW_Z - 1); this.jetYaw = 0; }
    else if (a.kind === 'goal') { this.jetAt.set(a.gx * (HALF_L + 12), Math.max(20, this.roof * 0.7 + 9), 0); this.jetYaw = Math.PI / 2; }
    else { this.jetAt.set(0, Math.max(17, this.roof + (a.kind === 'over' ? 16 : 5)), -(HALF_W + 9)); this.jetYaw = 0; }
    t.fire(0, 0, 0);
    t.mesh.matrix.makeRotationY(this.jetYaw).setPosition(this.jetAt);
    t.mesh.matrixWorldNeedsUpdate = true;
  }
  private readonly jetAt = new THREE.Vector3();

  private poseJets(t: number): void {
    const j = this.jets!;
    const x = -76 + (t - 0.05) * JET_V;
    j.visible = x < 150;
    const c = Math.cos(this.jetYaw), s = Math.sin(this.jetYaw);
    j.position.set(this.jetAt.x + x * c, this.jetAt.y + Math.sin(t * 5) * 0.25, this.jetAt.z - x * s);
    j.rotation.set(Math.sin(t * 3.1) * 0.05, this.jetYaw, 0, 'YXZ');
  }

  private poseDragon(x: number, y: number, z: number, yaw: number, pitch: number, bank: number, t: number, k = 1): void {
    const d = this.dragon!;
    d.body.visible = true;
    d.body.position.set(x, y, z);
    d.body.rotation.set(bank, yaw, pitch);
    d.body.scale.setScalar(k);
    const beat = Math.sin(t * 9) * 0.6 + 0.2;
    d.wings[0].rotation.x = beat;
    d.wings[1].rotation.x = -beat;
  }

  /** Fire out of its mouth, towards where it looks. */
  private breathe(n: number, len = 1): void {
    if (this.breathed >= n) return;
    this.breathed = n;
    const b = this.breath!;
    const d = this.dragon!.body;
    d.updateMatrixWorld();
    b.fire();
    // (6.3 m in front of its middle, at its own scale, on its nose.)
    this.m4.makeTranslation(6.3, 1.35, 0);
    b.mesh.matrix.copy(d.matrix).multiply(this.m4).scale(this.sc.setScalar(len));
    b.mesh.matrixWorldNeedsUpdate = true;
    this.onCue?.('fire');
  }

  private cue(at: number, t: number, i: number, c: GroundSound): void {
    if (this.cued & (1 << i) || t < at) return;
    this.cued |= 1 << i;
    this.onCue?.(c);
  }

  /** One frame. `t`: seconds into the beat before the line-up while it is on (negative: it isn't). */
  update(dt: number, t = -1): void {
    this.clock.uT.value += dt;
    this.trail?.update(dt);
    this.breath?.update(dt);
    const a = this.air;
    if (a) a.t += dt;
    if (t >= 0 && this.beatT >= 0) this.beatT = t;
    if (this.canopies) this.updateCanopies(t, a);
    if (this.jets) {
      if (t >= 0) {
        if (this.cued === 0) { this.startJets(); this.jetAt.set(-20, 30, ROW_Z - 1); this.trail!.mesh.matrix.makeTranslation(-20, 30, ROW_Z - 1); this.trail!.mesh.matrixWorldNeedsUpdate = true; }
        this.cue(0, t, 0, 'jets');
        this.poseJets(t);
      } else if (a) {
        this.cue(0, a.t, 0, 'jets');
        this.poseJets(a.t);
        if (a.t > 2.2) this.air = null;
      } else this.jets.visible = false;
    }
    if (this.dragon) this.updateDragon(t, a);
  }

  private updateCanopies(t: number, a: Air | null): void {
    const im = this.canopies!;
    im.visible = t >= 0 || !!a;
    if (!im.visible) { im.count = 0; return; }
    const m = this.man;
    im.count = N;
    for (let i = 0; i < N; i++) {
      let x = 0, y = 0, z = 0, k = 1, flat = 1, lean = 0;
      if (t >= 0) {
        parachuteMan(i, N, t, m);
        const down = t - landAt(i);
        x = m.x; z = m.z; y = m.y + 1.5;
        lean = Math.sin(t * 2.2 + i * 1.9) * 0.12;
        if (down > 0) {
          // It folds down behind him and is gathered in.
          this.cue(landAt(i), t, i, 'land');
          const u = clamp01(down / 0.75);
          z -= u * 1.9; y = 1.5 * (1 - u * u) + 0.05; flat = 1 - u * 0.86; k = down > 0.75 ? 1 - clamp01((down - 0.75) / 0.25) : 1 + u * 0.1;
          lean = u * 0.7;
        }
      } else {
        // Over the ground: a stick of them drifting down behind the boards (a goal: behind that goal), gone before they land.
        const u = a!.t - i * 0.07;
        const goal = a!.kind === 'goal';
        y = (goal ? 15 : Math.max(13, this.roof + 9)) + (i % 3) * 2.4 - u * 2.6;
        x = goal ? a!.gx * (HALF_L + 7.5 + (i % 2) * 2.4) : -30 + i * 6;
        z = goal ? -15 + i * 3 : -(HALF_W + 6 + (i % 2) * 3);
        lean = Math.sin(u * 2 + i) * 0.16;
        k = clamp01(u * 5) * clamp01((3.4 - u) * 3) * 1.25;
      }
      this.m4.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(0, Math.PI / 2 * 0 + lean, lean)), this.sc.set(k, k * flat, k));
      im.setMatrixAt(i, this.m4);
    }
    im.instanceMatrix.needsUpdate = true;
    if (t < 0 && a && a.t > 4.4) this.air = null;
  }

  private updateDragon(t: number, a: Air | null): void {
    const d = this.dragon!;
    const r = this.ring!;
    if (t >= 0) {
      // In over the stand from the left, a turn above the ring, and a breath along the top of it; then it holds there on
      // its wings, over the men coming out.
      const come = ease(t / 0.95);
      const hx = RING.x - 9.3, hy = RING.y + 3.2, hz = RING.z + 0.6;
      const x = lerp(-34, hx, come) + Math.sin(t * 1.7) * 0.3 * come;
      const y = lerp(Math.max(16, this.roof + 3), hy, come) + Math.sin(t * 9 + 1.6) * 0.14;
      const z = lerp(-(HALF_W + 13), hz, come);
      const up = ease((t - 1.75) / 0.8);
      this.poseDragon(x + up * 1.2, y + up * 1.9, z - up * 0.6, lerp(-0.32, -0.02, come) - up * 0.42, lerp(-0.3, -0.18, come) + up * 0.2, lerp(-0.5, 0, come), t);
      this.cue(0, t, 0, 'dragon');
      if (t > 0.82) this.breathe(0, 0.72);
      if (r.from < 0 && t > 0.98) r.from = 0;
      if (t > 3 && this.breathed < 1) this.breathe(1, 0.5);
      this.ringLife = Math.max(this.ringLife, 0.01);
    } else if (a) {
      const g = a.kind === 'goal';
      const u = a.t / (g ? 3 : 3.4);
      const w = Math.min(1, u) * Math.PI;
      if (g) {
        // Round behind the goal, low over its end, its fire going up.
        const x = a.gx * (HALF_L + 9 + Math.sin(w) * 2), z = -Math.cos(w) * 24;
        this.poseDragon(x, 9.5 + Math.sin(w) * 2.4, z, -Math.PI / 2, 0.22, a.gx * -0.25, a.t, 1.15);
      } else {
        const x = -Math.cos(w) * 44, z = -(HALF_W + 9);
        this.poseDragon(x, Math.max(12, this.roof + 5.5) + (a.kind === 'over' ? 7 : 0) + Math.sin(w) * 2.5, z, 0, 0.12, 0.2, a.t, a.kind === 'over' ? 1.9 : 1.45);
      }
      this.cue(0, a.t, 0, 'dragon');
      if (u > 0.3) this.breathe(0, 1.5);
      if (u > 0.62) this.breathe(1, 1.5);
      if (u >= 1) { this.air = null; d.body.visible = false; }
    } else if (this.ringLife > 0 && d.body.visible) {
      // The line-up is on: away it goes, over the stand.
      this.aim.copy(d.body.position);
      const k = this.ringLife;
      this.poseDragon(this.aim.x + 0.22, this.aim.y + 0.12 + k * 0.05, this.aim.z - 0.1, 0.12, 0.42, 0.3, k * 1.2);
      if (this.aim.y > this.roof + 26) d.body.visible = false;
    } else d.body.visible = false;
    this.updateRing();
  }

  // ------------------------------------------------------------------ the shop's stage

  /**
   * Over and round the little line-up on the shop's block, again and again (ui/shopStage.ts): `spots` are where the men
   * stand, `yaw` is which way they face, `put` moves man `i` up into the air and says what he does there. A picture with
   * no time in it (`dt` 0: a tile's still) shows the moment that sells it.
   */
  stage(t: number, dt: number, yaw: number, spots: readonly (readonly [number, number])[], n: number, put: (i: number, y: number, pose: 'air' | 'land' | 'cheer' | null) => void): void {
    this.clock.uT.value += dt;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    // (Across the picture, left to right.)
    const rx = -fz, rz = fx;
    const still = dt <= 0;
    if (this.canopies) {
      const im = this.canopies;
      im.visible = true;
      im.count = n;
      const u = still ? 1.45 : t % 5.4;
      for (let i = 0; i < n; i++) {
        const left = 1.05 + [0.9, 0, 0.3, 0.55, 1.2][i % 5] - u;
        const y = left > 0 ? left * 2 : 0;
        put(i, y, left > 0 ? 'air' : left > -0.3 ? 'land' : left > -1.6 ? 'cheer' : null);
        const f = clamp01(-left / 0.7);
        const k = left > 0 ? 0.82 : left < -0.95 ? 0 : 0.82 * (1 - clamp01((-left - 0.7) / 0.25));
        this.m4.compose(this.v.set(spots[i][0] - fx * f * 1.1, y + 1.55 * (1 - f * f) + 0.04, spots[i][1] - fz * f * 1.1), this.q.setFromEuler(this.e.set(Math.sin(u * 2 + i) * 0.1, yaw + Math.PI / 2, f * 0.3)), this.sc.set(k, k * (1 - f * 0.85), k));
        im.setMatrixAt(i, this.m4);
      }
      im.instanceMatrix.needsUpdate = true;
    } else if (this.jets) {
      const u = still ? 0.86 : t % 4.2;
      const K = 0.14;
      const tr = this.trail!;
      if (still || u < this.stageU) {
        this.m4.compose(this.v.set(-fx * 3.4, 3.3, -fz * 3.4), this.q.setFromAxisAngle(this.up, Math.atan2(-rz, rx)), this.sc.setScalar(K));
        tr.fire(0, 0, 0, still ? u : 0);
        tr.mesh.matrix.copy(this.m4);
        tr.mesh.matrixWorldNeedsUpdate = true;
      }
      tr.update(dt);
      const x = (-76 + (u - 0.05) * JET_V) * K;
      this.jets.visible = x < 12;
      this.jets.position.set(-fx * 3.4 + rx * x, 3.3 + Math.sin(u * 5) * 0.03, -fz * 3.4 + rz * x);
      this.jets.rotation.set(0.35, Math.atan2(-rz, rx), 0.04, 'YXZ');
      this.jets.scale.setScalar(K);
      for (let i = 0; i < n; i++) put(i, 0, u > 0.5 && u < 2 ? 'cheer' : null);
      this.stageU = u;
    } else {
      const u = still ? 1.6 : t % 7;
      const r = this.ring!;
      const K = 0.52;
      if (u < this.stageU) { r.from = -1; this.breathed = -1; }
      if (r.from < 0 && u > 0.5 && u < 5.6) r.from = still ? 1.4 : 0;
      this.breath!.update(dt);
      const bx = -fx * 2.15, bz = -fz * 2.15;
      this.poseDragon(bx - rx * 1.75 + fx * 0.2, 3.05 + Math.sin(u * 3) * 0.08, bz - rz * 1.75 + fz * 0.2, Math.atan2(-rz - fz * 0.35, rx + fx * 0.35), -0.16, 0, this.clock.uT.value, 0.27);
      if (u > 0.35 || still) this.breathe(0, 0.3);
      this.updateRing();
      for (const o of [r.fire, r.veil]) {
        o.position.set(bx + rx * 0.35, 1.72, bz + rz * 0.35);
        o.rotation.y = yaw + Math.PI / 2;
        o.scale.multiplyScalar(K);
      }
      if (still) { r.fire.geometry.setDrawRange(0, Infinity); r.fire.scale.setScalar(K); r.veil.scale.setScalar(K); }
      for (let i = 0; i < n; i++) put(i, 0, u > 1 && u < 3.4 && i % 2 === 0 ? 'cheer' : null);
      this.stageU = u;
    }
  }
  private stageU = 99;
  private readonly up = new THREE.Vector3(0, 1, 0);

  private ringLife = 0;
  private updateRing(): void {
    const r = this.ring!;
    const on = r.from >= 0;
    r.fire.visible = r.veil.visible = on;
    if (!on) return;
    const dt = this.clock.uT.value - this.ringT;
    this.ringT = this.clock.uT.value;
    r.from += Math.min(0.1, Math.max(0, dt));
    this.ringLife += Math.min(0.1, Math.max(0, dt));
    // Lit both ways round from the top; it burns through the line-up, then goes out.
    const lit = clamp01(r.from / 0.42);
    const out = clamp01((r.from - 5.4) / 0.6);
    r.fire.geometry.setDrawRange(0, Math.max(3, Math.floor((r.n * lit) / 3) * 3));
    r.fire.scale.setScalar(1 - out * 0.96);
    r.veil.scale.setScalar(ease((r.from - 0.22) / 0.3) * (1 - out) + 0.001);
    if (out >= 1) { r.from = -1; this.ringLife = 0; }
  }
  private ringT = 0;

  dispose(): void {
    this.group.removeFromParent();
    for (const f of this.frees) f.dispose();
  }
}
