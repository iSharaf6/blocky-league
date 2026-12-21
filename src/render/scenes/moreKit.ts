import * as THREE from 'three';
import { lerp } from '../../game/scenes/core';
import type { Kit, PlayerDef } from '../../sim/types';
import { VU } from '../characters';
import { CREAM, INK, SceneStage, person, type Man, type Mood } from '../sceneStage';
import { shade } from '../palette';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';

/**
 * What the second dozen of short scenes share (first day, cup draw, face off, hat trick ball...): a stage that knows
 * where a hand is, light that changes with the mood, the manager in his suit and tie, and the props more than one of
 * them uses. The scenes themselves are the more*.ts files beside this one; their clocks are in game/scenes/more.ts.
 */

export interface Lamps {
  sky: number; fog: number; near: number; far: number;
  hemiSky: number; hemiGround: number; hemi: number;
  sun: number; sunI: number; fill: number; face: number;
}

const ca = new THREE.Color();
const cb = new THREE.Color();
const mixHex = (a: number, b: number, k: number): number => ca.setHex(a).lerp(cb.setHex(b), k).getHex();

export abstract class MoreStage extends SceneStage {
  private readonly tmp = new THREE.Vector3();
  /** The manager's tie, once he is cast (it is not always his for long). */
  protected tie: THREE.Mesh | null = null;

  /** Set every lamp, the sky and the haze at once: `k` of the way from `a` to `b` (the mood of a shot). */
  protected lamps(a: Lamps, b: Lamps = a, k = 0): void {
    const m = (x: number, y: number) => (k <= 0 ? x : k >= 1 ? y : mixHex(x, y, k));
    (this.scene.background as THREE.Color).setHex(m(a.sky, b.sky));
    const f = this.scene.fog as THREE.Fog;
    f.color.setHex(m(a.fog, b.fog));
    f.near = lerp(a.near, b.near, k);
    f.far = lerp(a.far, b.far, k);
    this.hemi.color.setHex(m(a.hemiSky, b.hemiSky));
    this.hemi.groundColor.setHex(m(a.hemiGround, b.hemiGround));
    this.hemi.intensity = lerp(a.hemi, b.hemi, k);
    this.sun.color.setHex(m(a.sun, b.sun));
    this.sun.intensity = lerp(a.sunI, b.sunI, k);
    this.fill.intensity = lerp(a.fill, b.fill, k);
    this.faceLight(lerp(a.face, b.face, k));
  }

  /** Where his hand is, in the scene's own space (after apply()). `down`: further along the arm past the fist (m). */
  protected hand(m: Man, right: boolean, out: THREE.Vector3, down = 0): THREE.Vector3 {
    m.at.updateMatrixWorld(true);
    (right ? m.rig.armR : m.rig.armL).localToWorld(out.set(0, -0.36 - down, 0));
    return this.root.worldToLocal(out);
  }

  /** Halfway between his two hands. */
  protected hands(m: Man, out: THREE.Vector3): THREE.Vector3 {
    this.hand(m, false, this.tmp);
    return this.hand(m, true, out).add(this.tmp).multiplyScalar(0.5);
  }

  /** A spot on his head: forward, up from the chin, sideways, in his own voxels. */
  protected onHead(m: Man, f: number, u: number, s: number, out: THREE.Vector3): THREE.Vector3 {
    m.at.updateMatrixWorld(true);
    m.rig.head.localToWorld(out.set(f * VU, u * VU, s * VU));
    return this.root.worldToLocal(out);
  }

  /** Boxes on the front of his face that come and go (`y` up from the chin, `z` across, in voxels), hidden to begin with. */
  protected mask(m: Man, boxes: readonly (readonly [y: number, z: number, h: number, w: number, color: number, proud?: number])[]): THREE.Mesh {
    const o = this.prop((b) => {
      for (const [y, z, h, w, c, proud = 0] of boxes) b.box((4.5 + 0.2 + proud) * VU, y * VU, z * VU, 0.34 * VU, h * VU, w * VU, c);
    }, false);
    o.visible = false;
    // (A squad skin with a head of its own, a shark or a robot, keeps its own face: these stay in the box.)
    if (!m.man.squadSkin || m.man.squadSkin === 'squadgold') m.rig.head.add(o);
    return o;
  }

  /** Something he wears, in his own voxels, on his head or his chest. */
  protected wear(m: Man, where: 'head' | 'torso', build: (b: BoxBuilder) => void): THREE.Mesh {
    const o = this.prop(build);
    // (No woolly hat over a shark's fin: a squad skin's head is dressed already.)
    if (where === 'head' && m.man.squadSkin && m.man.squadSkin !== 'squadgold') return o;
    m.rig[where].add(o);
    return o;
  }

  /** The manager: a grey head, a dark suit, the club's tie (the same man in every scene). */
  protected boss(club: SceneClub, ...moods: Mood[]): Man {
    const c1 = club.kit.shirt;
    const suit: Kit = { shirt: 0x2e3446, shirt2: 0x2e3446, pattern: 'plain', shorts: 0x2e3446, socks: 0x2e3446, gk: 0x2e3446 };
    const m = this.cast(person('the-boss', { skin: 1, hair: 0, hairColor: 5, beard: 1, boots: 0x1c1c22 }), suit).ready(...moods);
    this.wear(m, 'torso', (b) => b.box(2.58 * VU, 5.4 * VU, 0, 0.3 * VU, 3 * VU, 3 * VU, CREAM));
    this.tie = this.wear(m, 'torso', (b) => b.box(2.76 * VU, 5 * VU, 0, 0.3 * VU, 3.6 * VU, 1.1 * VU, c1));
    return m;
  }
}

/** The players the camera likes: the captain first, then the eleven, the keeper last. */
export function teamOf(club: SceneClub, n: number, keeper = true): PlayerDef[] {
  const out = [club.captain, ...club.squad.filter((p) => p.id !== club.captain.id && p.role !== 'GK')].slice(0, keeper ? n - 1 : n);
  const gk = club.squad.find((p) => p.role === 'GK');
  if (keeper && gk && !out.includes(gk)) out.push(gk);
  for (const p of club.squad) if (out.length < n && !out.includes(p)) out.push(p);
  return out;
}

// ------------------------------------------------------------------ props

/** A football, `r` m from its middle to its edge, its middle at (x, y, z). `bare`: no patch in the middle of its front (somebody writes there). */
export function ballBoxes(b: BoxBuilder, r = 0.17, x = 0, y = 0, z = 0, bare = false): void {
  roundBoxes(b, r, 0xffffff, x, y, z, 7, 0, 7, 0xffffff);
  const p = r * 0.56, e = r * 0.05;
  for (const k of [-1, 1]) {
    b.box(x + k * r, y, z, e, p, p, INK);
    b.box(x, y + k * r, z, p, e, p, INK);
    if (k < 0 || !bare) b.box(x, y, z + k * r, p, p, e, INK);
    // (The other patches, on the edges between: two each side.)
    for (const j of [-1, 1]) for (const [ax, ay, az] of [[0.72, 0.72, 0], [0, 0.72, 0.72], [0.72, 0, 0.72]] as const) {
      const q = r * 0.34;
      b.box(x + k * ax * r * (ay ? 1 : 1), y + (ay ? (ax ? j : k) * ay * r : 0), z + (az ? j * az * r : 0), ax ? q : p * 0.8, ay ? q : p * 0.8, az ? q : p * 0.8, INK);
    }
  }
}

/** A round thing: `n` layers of an eight sided slice each, its middle at (x, y, z). */
export function roundBoxes(b: BoxBuilder, r: number, c: number, x = 0, y = 0, z = 0, n = 6, from = 0, to = n, top?: number): void {
  const h = (r * 2) / n;
  for (let i = from; i < to; i++) {
    const v = -r + (i + 0.5) * h;
    const w = Math.sqrt(Math.max(0.02 * r * r, r * r - v * v));
    const t = i >= n / 2 ? { top: top ?? shade(c, 1.08) } : undefined;
    b.box(x, y + v, z, w * 2, h * 1.004, w * 0.92, c, t);
    b.box(x, y + v, z, w * 0.92, h * 1.004, w * 2, c, t);
    b.box(x, y + v, z, w * 1.5, h, w * 1.5, c, t);
  }
}

/** A telephone on a desk: its base at the origin, the handset apart (its own prop, so it can jump). */
export function phoneBoxes(b: BoxBuilder, c: number): void {
  b.box(0, 0.05, 0, 0.42, 0.1, 0.34, shade(c, 0.82));
  b.box(0, 0.13, -0.02, 0.3, 0.1, 0.24, c, { top: shade(c, 1.12) });
  b.box(0, 0.14, 0.1, 0.2, 0.09, 0.06, 0xf6f4ec);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) b.box((i - 1) * 0.055, 0.12 + j * 0.045, 0.135, 0.03, 0.024, 0.012, INK);
}
export function handsetBoxes(b: BoxBuilder, c: number): void {
  b.box(0, 0.05, 0, 0.44, 0.07, 0.09, c, { top: shade(c, 1.15) });
  for (const s of [-1, 1]) b.box(s * 0.19, 0, 0, 0.11, 0.1, 0.12, c);
}

/** A clock's round face with its marks, facing +z; the hands are their own props. */
export function clockBoxes(b: BoxBuilder, r: number, rim: number): void {
  const n = 9;
  const s = (r * 2) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i - (n - 1) / 2) * s, y = (j - (n - 1) / 2) * s;
    const d = Math.hypot(x, y) / r;
    if (d > 1.02) continue;
    const edge = d > 0.8;
    b.box(x, y, edge ? 0.03 : 0, s * 1.002, s * 1.002, edge ? 0.14 : 0.08, edge ? rim : 0xfbfbf4);
  }
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const long = h % 3 === 0;
    b.box(Math.sin(a) * r * 0.66, Math.cos(a) * r * 0.66, 0.05, long ? s * 0.42 : s * 0.24, long ? s * 0.42 : s * 0.24, 0.03, INK);
  }
}

/** A plain wooden desk, its top at `y`, its middle at the origin. */
export function deskBoxes(b: BoxBuilder, w: number, d: number, y: number, c: number): void {
  b.box(0, y - 0.05, 0, w, 0.1, d, c, { top: shade(c, 1.18) });
  b.box(0, y / 2 - 0.05, d / 2 - 0.08, w - 0.16, y - 0.12, 0.06, shade(c, 0.86));
  for (const s of [-1, 1]) b.box(s * (w / 2 - 0.12), y / 2 - 0.05, 0, 0.18, y - 0.1, d - 0.1, shade(c, 0.92));
}

/** A room: a wooden or tiled floor, a back wall with a band in a colour, side walls. The back wall's face at z = `wall`. */
export function roomBoxes(b: BoxBuilder, o: { w: number; d: number; wall: number; h?: number; floor: readonly [number, number]; paint: number; band?: number; plank?: boolean }): void {
  const h = o.h ?? 4.2;
  const z0 = o.wall, z1 = o.wall + o.d;
  if (o.plank) {
    let i = 0;
    for (let z = z0; z < z1; z += 0.4) b.box(0, -0.05, z + 0.2, o.w, 0.1, 0.392, i++ & 1 ? o.floor[0] : o.floor[1]);
    b.box(0, -0.09, (z0 + z1) / 2, o.w, 0.06, o.d, shade(o.floor[0], 0.6));
  } else {
    for (let x = -Math.floor(o.w / 2); x < o.w / 2; x++) for (let z = Math.floor(z0); z < z1; z++) b.box(x + 0.5, -0.05, z + 0.5, 1, 0.1, 1, (x + z) & 1 ? o.floor[0] : o.floor[1]);
  }
  b.box(0, h / 2, z0 - 0.1, o.w, h, 0.2, o.paint);
  if (o.band !== undefined) {
    b.box(0, 0.55, z0 + 0.02, o.w, 1.1, 0.06, o.band);
    b.box(0, 1.13, z0 + 0.03, o.w, 0.08, 0.08, CREAM);
  } else b.box(0, 0.09, z0 + 0.03, o.w, 0.18, 0.06, CREAM);
  for (const s of [-1, 1]) b.box(s * (o.w / 2 + 0.1), h / 2, (z0 + z1) / 2, 0.2, h, o.d, shade(o.paint, 0.93));
}

/** A small round top tree. */
export function treeBoxes(b: BoxBuilder, x: number, z: number, k = 1, leaf = 0x5fbf45, y = 0): void {
  b.box(x, y + 0.7 * k, z, 0.34 * k, 1.4 * k, 0.34 * k, 0x8a5a36);
  b.box(x, y + 1.9 * k, z, 1.9 * k, 1.3 * k, 1.9 * k, leaf, { top: shade(leaf, 1.14) });
  b.box(x, y + 2.8 * k, z, 1.2 * k, 0.8 * k, 1.2 * k, shade(leaf, 1.06), { top: shade(leaf, 1.22) });
}

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
