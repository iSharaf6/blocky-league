import * as THREE from 'three';
import { VoxelGrid } from './voxel';

/**
 * What the WORLDS are built from (render/worlds.ts): boxes and small voxel sculptures gathered into one mesh a kind, and
 * the few materials they are drawn in. A world has to cost less than the park it replaces (that was 38 draws), so:
 *
 * - All that stands still is one mesh. All that moves is another, moved by its vertex shader: every vertex carries what
 *   it does (MO: sway, drive past, circle, turn, jump...), how fast, from where, and one clock moves the lot. Nothing is
 *   done per thing per frame on the processor.
 * - The bursts (a volcano's bombs, fireworks) and the motes in the air (bubbles, sprinkles) are the same: made once,
 *   thrown by the shader from one number, the seconds since the goal.
 */

const COL = new THREE.Color();
const V = new THREE.Vector3();
const N = new THREE.Vector3();

/** What a moving vertex does. `speed` and `phase` in radians (slide and walk: metres a second), `weight` how much. */
export const MO = {
  still: 0,
  /** Leans to and fro (weed, flags): weight metres. */
  sway: 1,
  /** Along x, wrapped at +-reach, fluttering sideways by weight. */
  slide: 2,
  /** Round its pivot, beating up and down by weight (a wing), reach beats a second. */
  orbit: 3,
  /** Turns on the axis along z (windmill sails). */
  spin: 4,
  bob: 5,
  /** Its light comes and goes: weight is how far down it dims. */
  pulse: 6,
  /** Round its pivot, swinging in and out by weight (a fish's tail), reach swings a second. */
  wag: 7,
  /** Jumps while the party is on. */
  jump: 8,
  /** Along x like slide, the vertex swinging fore and aft by weight (a leg). */
  walk: 9,
  /** Up from its pivot by reach, growing, drifting off by weight, gone at the top, then again (smoke). */
  rise: 10,
  /** On and off, half and half. */
  blink: 11,
  /** Turns on the axis along x (a wheel driving along z, a radar on its back). */
  roll: 12,
  /** A visitor among the fans: up by reach and down again as the wave comes by; an arm swings up by weight, about its shoulder. */
  wave: 13,
} as const;
export type MoKind = keyof typeof MO;

export interface Motion {
  speed?: number;
  phase?: number;
  weight?: number | ((x: number, y: number, z: number) => number);
  reach?: number;
  /** Where it turns, starts or hangs from (in the frame it is called in). */
  pivot?: readonly [number, number, number];
}

export interface BoxOpts { top?: number; rotY?: number; rotX?: number; rotZ?: number; skipBottom?: boolean; alpha?: number }

const FACE: readonly { n: readonly [number, number, number]; c: readonly (readonly [number, number, number])[]; k: number }[] = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], k: 0.94 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], k: 0.94 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], k: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], k: 0.72 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], k: 0.9 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], k: 0.9 },
];

/** Where a lens may be (m): over and round the pitch, and outside on the near side. */
const SEEN_IN = [-58, 0.5, -34, 58, 60, 62] as const;
const SEEN_OUT = [-170, 18, 56, 170, 90, 220] as const;
/** Is a face at (x, y, z) turned towards any point of that box? */
const facing = (b: readonly number[], x: number, y: number, z: number, nx: number, ny: number, nz: number): boolean =>
  ((nx > 0 ? b[3] : b[0]) - x) * nx + ((ny > 0 ? b[4] : b[1]) - y) * ny + ((nz > 0 ? b[5] : b[2]) - z) * nz > 0;
/** The motions that never turn a face round: a lean, a bob, a hop, a light. */
const STAYS = new Set<number>([MO.sway, MO.bob, MO.pulse, MO.jump, MO.blink, MO.wave]);

/** One mesh's worth of boxes, quads and voxel sculptures. */
export class Shape {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private mo: number[] = [];
  private pv: number[] = [];
  private idx: number[] = [];
  private m = new THREE.Matrix4();
  private readonly stack: THREE.Matrix4[] = [];
  private cur: { kind: number; speed: number; phase: number; reach: number; w: Motion['weight']; p: THREE.Vector3 } | null = null;

  /** `moving`: every vertex says how it moves. `sheer`: every vertex has its own opacity. */
  constructor(private readonly moving = false, private readonly sheer = false) {}

  get tris(): number { return this.idx.length / 3; }
  get empty(): boolean { return this.idx.length === 0; }

  /** Everything `fn` adds stands at (x, y, z), turned and scaled. */
  at(x: number, y: number, z: number, fn: () => void, rotY = 0, s: number | readonly [number, number, number] = 1, rotX = 0, rotZ = 0): this {
    this.stack.push(this.m.clone());
    const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')), new THREE.Vector3(sx, sy, sz)));
    fn();
    this.m.copy(this.stack.pop()!);
    return this;
  }

  /** Everything `fn` adds moves like this (one motion at a time: the innermost counts). */
  move(kind: MoKind, o: Motion, fn: () => void): this {
    const was = this.cur;
    const p = new THREE.Vector3(...(o.pivot ?? [0, 0, 0])).applyMatrix4(this.m);
    this.cur = { kind: MO[kind], speed: o.speed ?? 1, phase: o.phase ?? 0, reach: o.reach ?? 1, w: o.weight ?? 0, p };
    fn();
    this.cur = was;
    return this;
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, a = 1): void {
    V.set(x, y, z).applyMatrix4(this.m);
    N.set(nx, ny, nz).transformDirection(this.m);
    const c = this.cur;
    if (this.moving) {
      if (c) {
        V.sub(c.p);
        const w = typeof c.w === 'function' ? c.w(V.x, V.y, V.z) : c.w ?? 0;
        this.mo.push(c.kind, c.speed, c.phase, w);
        this.pv.push(c.p.x, c.p.y, c.p.z, c.reach);
      } else {
        this.mo.push(0, 0, 0, 0);
        this.pv.push(0, 0, 0, 0);
      }
    }
    this.pos.push(V.x, V.y, V.z);
    this.nor.push(N.x, N.y, N.z);
    if (this.sheer) this.col.push(r, g, b, a);
    else this.col.push(r, g, b);
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, o?: BoxOpts): this {
    if (o && (o.rotY || o.rotX || o.rotZ)) {
      const { rotY = 0, rotX = 0, rotZ = 0, ...rest } = o;
      return this.at(cx, cy, cz, () => this.box(0, 0, 0, sx, sy, sz, color, rest), rotY, 1, rotX, rotZ);
    }
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    COL.setHex(color);
    const r = COL.r, g = COL.g, b = COL.b;
    COL.setHex(o?.top ?? color);
    const tr = COL.r, tg = COL.g, tb = COL.b;
    for (let f = 0; f < 6; f++) {
      if (f === 3 && o?.skipBottom) continue;
      const F = FACE[f];
      const base = this.pos.length / 3;
      for (const c of F.c) {
        const k = F.k;
        const [qr, qg, qb] = f === 2 ? [tr, tg, tb] : [r * k, g * k, b * k];
        this.vert(cx + (c[0] ? hx : -hx), cy + (c[1] ? hy : -hy), cz + (c[2] ? hz : -hz), F.n[0], F.n[1], F.n[2], qr, qg, qb, o?.alpha);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  /** A flat four-cornered piece (anticlockwise from the side it shows), each corner with its own opacity if it is sheer. */
  quad(p: readonly (readonly [number, number, number])[], color: number, alpha: readonly number[] = [1, 1, 1, 1], k = 1): this {
    COL.setHex(color);
    const [a, b, c] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const r = COL.r * k, g = COL.g * k, bl = COL.b * k;
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) this.vert(p[i][0], p[i][1], p[i][2], nx / l, ny / l, nz / l, r, g, bl, alpha[i]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  /**
   * A voxel sculpture, `s` metres a cell, its `pivot` (in cells) at the origin: only the faces that show, neighbours of
   * one colour joined into the biggest pieces they make, the ones tucked under others a little darker.
   */
  clay(g: VoxelGrid, s: number, pivot: readonly [number, number, number] = [g.nx / 2, 0, g.nz / 2]): this {
    const dim = [g.nx, g.ny, g.nz] as const;
    const at = [0, 0, 0];
    for (let f = 0; f < 6; f++) {
      const F = FACE[f];
      const ax = F.n[0] ? 0 : F.n[1] ? 1 : 2;
      const dir = F.n[ax];
      // Runs go along x where they can (z on the two faces that look along x).
      const ru = ax === 0 ? 2 : 0;
      const rv = 3 - ax - ru;
      for (let w = 0; w < dim[ax]; w++) {
        // (Runs still growing from the row before: the same length, place and colour again makes one taller piece of them.)
        let open: number[] = [];
        for (let v = 0; v <= dim[rv]; v++) {
          const row: number[] = [];
          let from = 0;
          let val = 0;
          for (let u = 0; u <= dim[ru] && v < dim[rv]; u++) {
            let c = 0;
            if (u < dim[ru]) {
              at[ax] = w; at[ru] = u; at[rv] = v;
              c = g.get(at[0], at[1], at[2]) & 0x1ffffff;
              if (c) {
                const q = [at[0], at[1], at[2]];
                q[ax] += dir;
                if (g.filled(q[0], q[1], q[2])) c = 0;
                else if (ax !== 1 && g.filled(q[0], q[1] + 1, q[2])) c |= 1 << 26;
                else if (ax !== 1 && g.filled(q[0], q[1] - 1, q[2])) c |= 1 << 27;
              }
            }
            if (c === val) continue;
            if (val) {
              let v0 = v;
              for (let k = 0; k < open.length; k += 4) if (open[k] === from && open[k + 1] === u && open[k + 2] === val) { v0 = open[k + 3]; open[k + 2] = 0; break; }
              row.push(from, u, val, v0);
            }
            val = c;
            from = u;
          }
          for (let k = 0; k < open.length; k += 4) if (open[k + 2]) this.run(F, ax, ru, rv, w, open[k + 3], v, open[k], open[k + 1], open[k + 2], s, pivot);
          open = row;
        }
      }
    }
    return this;
  }

  private run(F: (typeof FACE)[number], ax: number, ru: number, rv: number, w: number, v0: number, v1: number, u0: number, u1: number, val: number, s: number, pivot: readonly [number, number, number]): void {
    COL.setHex(val & 0xffffff);
    const k = F.k * (val & (1 << 26) ? 0.78 : val & (1 << 27) ? 0.9 : 1);
    const base = this.pos.length / 3;
    const q = [0, 0, 0];
    for (const c of F.c) {
      q[ax] = w + c[ax];
      q[ru] = c[ru] ? u1 : u0;
      q[rv] = c[rv] ? v1 : v0;
      this.vert((q[0] - pivot[0]) * s, (q[1] - pivot[1]) * s, (q[2] - pivot[2]) * s, F.n[0], F.n[1], F.n[2], COL.r * k, COL.g * k, COL.b * k);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * Leave out every face that no lens could ever see the front of: the backs of houses behind the far stand, the
   * undersides of things on the ground. The match films from over the pitch (SEEN_IN) and, for the opening shot and a
   * goal, from outside on the near side (SEEN_OUT); a face turned away from every point of both is only work.
   */
  unseen(): this {
    const { pos, nor, idx } = this;
    const keep: number[] = [];
    for (let q = 0; q < idx.length; q += 6) {
      const b = idx[q];
      const kind = this.moving ? this.mo[b * 4] : 0;
      // (What turns, drives or flies shows every side of itself sooner or later.)
      if (kind && !STAYS.has(kind)) { keep.push(b); continue; }
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < 4; i++) { x += pos[(b + i) * 3] / 4; y += pos[(b + i) * 3 + 1] / 4; z += pos[(b + i) * 3 + 2] / 4; }
      if (this.moving) { x += this.pv[b * 4]; y += this.pv[b * 4 + 1]; z += this.pv[b * 4 + 2]; }
      const nx = nor[b * 3], ny = nor[b * 3 + 1], nz = nor[b * 3 + 2];
      // (The underside of something low and well away from the pitch is a sliver at best.)
      if (ny < -0.85 && y < 2.4 && Math.max(Math.abs(x) - 58, Math.abs(z) - 36) > 6) continue;
      if (facing(SEEN_IN, x, y, z, nx, ny, nz) || facing(SEEN_OUT, x, y, z, nx, ny, nz)) keep.push(b);
    }
    if (keep.length * 6 === idx.length) return this;
    const take = (a: number[], w: number): number[] => { const o: number[] = []; for (const b of keep) for (let i = b * w; i < (b + 4) * w; i++) o.push(a[i]); return o; };
    this.col = take(this.col, this.sheer ? 4 : 3);
    if (this.moving) { this.mo = take(this.mo, 4); this.pv = take(this.pv, 4); }
    this.pos = take(pos, 3);
    this.nor = take(nor, 3);
    this.idx = [];
    for (let k = 0; k < keep.length; k++) this.idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, this.sheer ? 4 : 3));
    if (this.moving) {
      g.setAttribute('aMo', new THREE.Float32BufferAttribute(this.mo, 4));
      g.setAttribute('aPv', new THREE.Float32BufferAttribute(this.pv, 4));
    }
    g.setIndex(this.idx);
    return g;
  }
}

/** Several shapes in one frame at once: a thing part stone, part cloth, part light. */
export function together(all: readonly Shape[], x: number, y: number, z: number, fn: () => void, rotY = 0, s = 1, rotX = 0, rotZ = 0): void {
  const go = all.reduceRight<() => void>((inner, q) => () => { q.at(x, y, z, inner, rotY, s, rotX, rotZ); }, fn);
  go();
}

// ------------------------------------------------------------------ voxel clay: rounded shapes in a grid

type Paint = number | ((x: number, y: number, z: number) => number);

/** A voxel grid with rounded brushes: a ball, a limb between two points. */
export class Clay extends VoxelGrid {
  ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: Paint): this {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
      if (!this.inside(x, y, z)) continue;
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
      if (dx * dx + dy * dy + dz * dz <= 1) this.set(x, y, z, typeof c === 'number' ? c : c(x, y, z));
    }
    return this;
  }

  /** A tapering limb from a to b, `r0` to `r1` cells thick (`flat`: its width along z against that). */
  limb(a: readonly [number, number, number], b: readonly [number, number, number], r0: number, r1: number, c: Paint, flat = 1): this {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = Math.max(0.55, r0 + (r1 - r0) * t);
      this.ball(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, r, r, Math.max(0.55, r * flat), c);
    }
    return this;
  }

  /** Recolour what is already there. */
  tint(f: (x: number, y: number, z: number, was: number) => number | null): this {
    for (let x = 0; x < this.nx; x++) for (let y = 0; y < this.ny; y++) for (let z = 0; z < this.nz; z++) {
      const v = this.get(x, y, z);
      if (!v) continue;
      const c = f(x, y, z, v & 0xffffff);
      if (c !== null) this.set(x, y, z, c);
    }
    return this;
  }
}

/** A ball of one colour (a candyfloss puff, a bush): `r` cells. */
export function ballOf(r: number, c: Paint, squash = 1): Clay {
  const n = Math.ceil(r * 2);
  const h = Math.ceil(r * 2 * squash);
  return new Clay(n, h, n).ball(n / 2, h / 2, n / 2, r, r * squash, r, c);
}

// ------------------------------------------------------------------ land

/** A small repeatable noise: the same land every time it is built. */
export function hash2(x: number, z: number, s = 0): number {
  let h = Math.imul(Math.round(x) + 374761, 668265263) ^ Math.imul(Math.round(z) + 1274126177, 2147483647) ^ Math.imul(s + 1, 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth hills, 0..1, `f` metres from one to the next. */
export function hills(x: number, z: number, f: number, s = 0): number {
  const u = x / f, v = z / f;
  const x0 = Math.floor(u), z0 = Math.floor(v);
  const a = u - x0, b = v - z0;
  const p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
  const h = (i: number, j: number) => hash2(x0 + i, z0 + j, s);
  return (h(0, 0) * (1 - p) + h(1, 0) * p) * (1 - q) + (h(0, 1) * (1 - p) + h(1, 1) * p) * q;
}

/**
 * Blocky land: square cells from -R to R, `h` how high each is and `c` its colour (null: no land there), walls where one
 * stands over its neighbour in `wall` (left out: its own colour, darker). `hole` leaves the middle to a finer piece.
 */
export function land(s: Shape, R: number, cell: number, h: (x: number, z: number) => number, c: (x: number, z: number, y: number) => number | null, wall?: (x: number, z: number, y: number) => number, hole = 0): void {
  const n = Math.round((2 * R) / cell);
  const hs = new Float32Array((n + 2) * (n + 2));
  const at = (i: number) => -R + (i + 0.5) * cell;
  const inHole = (i: number, j: number) => hole > 0 && Math.abs(at(i)) < hole && Math.abs(at(j)) < hole;
  for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) hs[(i + 1) * (n + 2) + j + 1] = h(at(i), at(j));
  const H = (i: number, j: number) => hs[(i + 1) * (n + 2) + j + 1];
  const hw = cell / 2;
  for (let j = 0; j < n; j++) {
    const z = at(j);
    let from = 0;
    let key = -1;
    let y0 = 0;
    for (let i = 0; i <= n; i++) {
      let col = -1;
      let y = 0;
      if (i < n && !inHole(i, j)) {
        y = H(i, j);
        col = c(at(i), z, y) ?? -1;
      }
      if (col === key && y === y0) continue;
      if (key >= 0) {
        const xa = at(from) - hw, xb = at(i - 1) + hw;
        s.quad([[xa, y0, z + hw], [xb, y0, z + hw], [xb, y0, z - hw], [xa, y0, z - hw]], key);
      }
      from = i;
      key = col;
      y0 = y;
    }
    for (let i = 0; i < n; i++) {
      if (inHole(i, j)) continue;
      const x = at(i);
      const y = H(i, j);
      const base = c(x, z, y);
      if (base === null) continue;
      const wc = wall ? wall(x, z, y) : base;
      const k = wall ? 1 : 0.8;
      const side = (lo: number, q: [number, number, number][], kk: number) => { if (lo < y - 0.01) s.quad(q, wc, undefined, k * kk); };
      const xa = x - hw, xb = x + hw, za = z - hw, zb = z + hw;
      // (Where the finer piece in the middle begins, whose heights are its own: well down behind it, so no sky shows between.)
      const to = (a: number, d: number) => (inHole(a, d) ? Math.min(H(a, d), y - 18) : H(a, d));
      const e = to(i + 1, j), w = to(i - 1, j), f = to(i, j + 1), b = to(i, j - 1);
      side(e, [[xb, e, zb], [xb, e, za], [xb, y, za], [xb, y, zb]], 0.96);
      side(w, [[xa, w, za], [xa, w, zb], [xa, y, zb], [xa, y, za]], 0.96);
      side(f, [[xa, f, zb], [xb, f, zb], [xb, y, zb], [xa, y, zb]], 0.9);
      side(b, [[xb, b, za], [xa, b, za], [xa, y, za], [xb, y, za]], 0.9);
    }
  }
}

// ------------------------------------------------------------------ the materials

/** What every material of a world reads: its clock, the party (0..1) after a goal, snow lying (0..1). */
export interface WorldClock {
  uT: { value: number };
  uParty: { value: number };
  uSnow: { value: number };
}

const MOVE_PARS = `
attribute vec4 aMo;
attribute vec4 aPv;
uniform float uT;
uniform float uParty;
vec2 wTurn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
vec3 wMove(vec3 p) {
  float k = aMo.x;
  float a = aMo.y * uT + aMo.z;
  float w = aMo.w;
  if (k < 0.5) return p + aPv.xyz;
  if (k < 1.5) { p.x += sin(a) * w; p.z += cos(a * 0.83) * w * 0.6; return p + aPv.xyz; }
  if (k < 2.5 || (k > 8.5 && k < 9.5)) {
    float L = aPv.w;
    float x = mod(aPv.x + aMo.y * uT + L, 2.0 * L) - L;
    if (k > 5.0) p.x += sin(uT * abs(aMo.y) * 0.55 + aMo.z) * w;
    else p.z += sin(uT * 6.0 + aMo.z) * w;
    return p + vec3(x, aPv.y, aPv.z);
  }
  if (k < 3.5) { p.y += sin(uT * aPv.w + aMo.z * 7.0) * w; p.xz = wTurn(p.xz, a); return p + aPv.xyz; }
  if (k < 4.5) { p.xy = wTurn(p.xy, a); return p + aPv.xyz; }
  if (k < 5.5) { p.y += sin(a) * w; return p + aPv.xyz; }
  if (k < 6.5) return p + aPv.xyz;
  if (k < 7.5) { p.xz += normalize(p.xz + vec2(0.0001)) * sin(uT * aPv.w + aMo.z * 7.0) * w; p.xz = wTurn(p.xz, a); return p + aPv.xyz; }
  if (k < 8.5) { p.y += abs(sin(a)) * w * uParty; return p + aPv.xyz; }
  if (k < 10.5) {
    float f = fract((aMo.y * uT + aMo.z) / aPv.w);
    p *= (0.35 + 1.15 * f) * (1.0 - smoothstep(0.72, 1.0, f)) * smoothstep(0.0, 0.08, f);
    p.x += f * f * w;
    p.y += f * aPv.w;
    return p + aPv.xyz;
  }
  if (k < 11.5) return p + aPv.xyz;
  if (k > 12.5) {
    float h = max(smoothstep(0.62, 0.96, sin(a)), uParty * (0.55 + 0.45 * sin(uT * 9.0 + aMo.z * 5.0)));
    p.xy = wTurn(p.xy, w * h);
    p.y += h * aPv.w;
    return p + aPv.xyz;
  }
  p.yz = wTurn(p.yz, a);
  return p + aPv.xyz;
}
float wGlow() {
  float a = aMo.y * uT + aMo.z;
  if (aMo.x > 5.5 && aMo.x < 6.5) return 1.0 - aMo.w * (0.5 + 0.5 * sin(a));
  if (aMo.x > 10.5 && aMo.x < 11.5) return sin(a) > 0.0 ? 1.0 : 1.0 - aMo.w;
  return 1.0;
}
`;
const MOVE_NORMAL = `#include <beginnormal_vertex>
  if ((aMo.x > 2.5 && aMo.x < 3.5) || (aMo.x > 6.5 && aMo.x < 7.5)) objectNormal.xz = wTurn(objectNormal.xz, aMo.y * uT + aMo.z);
  else if (aMo.x > 3.5 && aMo.x < 4.5) objectNormal.xy = wTurn(objectNormal.xy, aMo.y * uT + aMo.z);`;

const patches = (clock: WorldClock, moving: boolean, snow: boolean) => (sh: THREE.WebGLProgramParametersWithUniforms): void => {
  sh.uniforms.uT = clock.uT;
  sh.uniforms.uParty = clock.uParty;
  if (moving) {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>${MOVE_PARS}`)
      .replace('#include <beginnormal_vertex>', MOVE_NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = wMove(position);')
      .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= wGlow();');
  }
  if (snow) {
    sh.uniforms.uSnow = clock.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0) * diffuse, uSnow * smoothstep(0.4, 0.8, vUp));');
  }
};

/** Lit by the match's own sun: the land and what stands on it (and, `moving`, what moves). */
export function litMaterial(clock: WorldClock, moving: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = patches(clock, moving, !moving);
  m.customProgramCacheKey = () => `world-lit-${moving}`;
  return m;
}

/** Its own light, whatever the sun does: windows, lava, the sky's bodies (`far`: no haze over it). */
export function glowMaterial(clock: WorldClock, far = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: !far });
  m.onBeforeCompile = patches(clock, true, false);
  m.customProgramCacheKey = () => 'world-glow';
  return m;
}

/** Light you see through: sunbeams under water, holograms, reflections lying on a wet road. */
export function sheerMaterial(clock: WorldClock, add: boolean): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  m.onBeforeCompile = patches(clock, true, false);
  m.customProgramCacheKey = () => 'world-glow';
  return m;
}

/**
 * City blocks: lit like the rest, with rows of windows of their own on every wall, some dark, some lit, a few going on
 * and off. (Drawn by the shader: ten thousand windows would be more triangles than the whole ground.)
 */
export function towerMaterial(clock: WorldClock, lamp: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = clock.uT;
    sh.uniforms.uLamp = lamp;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAt = position;\n  vFace = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vFace;\nuniform float uT;\nuniform float uLamp;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (abs(vFace.y) < 0.5) {
    float u = abs(vFace.x) > 0.5 ? vAt.z : vAt.x;
    vec2 q = vec2(u / 3.1, vAt.y / 3.7);
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float side = abs(vFace.x) > 0.5 ? 17.0 : 3.0;
    float n = fract(sin(dot(cell, vec2(12.9898, 78.233)) + side) * 43758.5453);
    float on = step(0.52, n) * step(0.22, f.x) * step(f.x, 0.78) * step(0.26, f.y) * step(f.y, 0.74) * step(1.0, cell.y);
    on *= n > 0.93 ? step(0.0, sin(uT * (0.6 + n) + n * 90.0)) : 1.0;
    vec3 warm = n < 0.66 ? vec3(1.0, 0.72, 0.32) : n < 0.8 ? vec3(0.35, 0.9, 1.0) : n < 0.9 ? vec3(1.0, 0.45, 0.85) : vec3(1.0, 0.95, 0.8);
    totalEmissiveRadiance += warm * on * uLamp;
  }`);
  };
  m.customProgramCacheKey = () => 'world-tower';
  return m;
}

// ------------------------------------------------------------------ bursts: thrown from one number, the seconds since

export interface Spark {
  /** Where from and how fast (m, m/s), when (s) and for how long, how big (m), how heavy (m/s2), and how it is slowed. */
  at: readonly [number, number, number];
  v: readonly [number, number, number];
  delay: number;
  life: number;
  size: number;
  g: number;
  drag: number;
  color: number;
}

/** A burst of cubes, one draw, flying by itself from `fire()` until the last one is out. */
export class Burst {
  readonly mesh: THREE.Mesh;
  private readonly go = { value: -1 };
  private readonly where = { value: new THREE.Vector3() };
  private readonly end: number;

  constructor(sparks: readonly Spark[], fog = true) {
    const n = sparks.length;
    const pos = new Float32Array(n * 24);
    const col = new Float32Array(n * 24);
    const vel = new Float32Array(n * 32);
    const org = new Float32Array(n * 32);
    const lif = new Float32Array(n * 16);
    const idx = new Uint32Array(n * 36);
    const F = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
    let end = 0;
    sparks.forEach((s, i) => {
      end = Math.max(end, s.delay + s.life);
      COL.setHex(s.color);
      for (let c = 0; c < 8; c++) {
        const o = (i * 8 + c) * 3;
        const y = c & 2 ? 0.5 : -0.5;
        pos[o] = c & 1 ? 0.5 : -0.5; pos[o + 1] = y; pos[o + 2] = c & 4 ? 0.5 : -0.5;
        const k = y > 0 ? 1 : 0.72;
        col[o] = COL.r * k; col[o + 1] = COL.g * k; col[o + 2] = COL.b * k;
        const q = (i * 8 + c) * 4;
        vel.set([s.v[0], s.v[1], s.v[2], s.drag], q);
        org.set([s.at[0], s.at[1], s.at[2], s.size], q);
        lif.set([s.delay, s.life], (i * 8 + c) * 2);
      }
      for (let k = 0; k < 36; k++) idx[i * 36 + k] = i * 8 + F[k];
    });
    // (Heavier or lighter than air: packed with the drag, since a vertex has room for so much.)
    for (let i = 0; i < n; i++) for (let c = 0; c < 8; c++) vel[(i * 8 + c) * 4 + 3] = sparks[i].drag + Math.round(sparks[i].g * 4) * 16;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aVel', new THREE.BufferAttribute(vel, 4));
    g.setAttribute('aOrg', new THREE.BufferAttribute(org, 4));
    g.setAttribute('aLife', new THREE.BufferAttribute(lif, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGo = this.go;
      sh.uniforms.uAt = this.where;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aVel;\nattribute vec4 aOrg;\nattribute vec2 aLife;\nuniform float uGo;\nuniform vec3 uAt;')
        .replace('#include <begin_vertex>', `
  float bT = uGo - aLife.x;
  float bK = clamp(bT / aLife.y, 0.0, 1.0);
  float bG = floor((aVel.w + 8.0) / 16.0) / 4.0;
  float bD = max(0.05, aVel.w - bG * 64.0);
  float bS = (bT < 0.0 || bT > aLife.y) ? 0.0 : aOrg.w * smoothstep(0.0, 0.06, bK) * (1.0 - smoothstep(0.55, 1.0, bK));
  float bA = bT * 4.0 + aLife.x * 40.0;
  vec3 bP = position * bS;
  bP.xy = mat2(cos(bA), sin(bA), -sin(bA), cos(bA)) * bP.xy;
  bP.yz = mat2(cos(bA * 0.7), sin(bA * 0.7), -sin(bA * 0.7), cos(bA * 0.7)) * bP.yz;
  vec3 transformed = bP + aOrg.xyz + uAt + aVel.xyz * (1.0 - exp(-bD * max(bT, 0.0))) / bD - vec3(0.0, 0.5 * bG * bT * bT, 0.0);`);
    };
    m.customProgramCacheKey = () => 'world-burst';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.end = end;
  }

  /** `from` s in (negative: that long to wait). */
  fire(x = 0, y = 0, z = 0, from = 0): void {
    this.where.value.set(x, y, z);
    this.go.value = from;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.go.value += dt;
    if (this.go.value > this.end) this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ------------------------------------------------------------------ motes: bubbles, dust, sprinkles in the air

export interface MoteSpec {
  n: number;
  /** Each one's size range (m), its fall (up is positive) and drift (m/s), and how far it wanders (m). */
  size: readonly [number, number];
  vy: readonly [number, number];
  drift: readonly [number, number];
  wander: number;
  colors: readonly number[];
  alpha: number;
  /** A sprinkle is longer than it is wide. */
  stretch?: number;
  /** They glint (fireflies, embers). */
  glint?: boolean;
}

/** A few specks in the air wherever the lens looks, never near it and never down among the players. */
export class Motes {
  readonly mesh: THREE.Mesh;
  private readonly at = { value: new THREE.Vector3() };

  constructor(m: MoteSpec, clock: WorldClock) {
    const cube = new THREE.BoxGeometry(1, m.stretch ?? 1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(cube.getIndex());
    g.setAttribute('position', cube.getAttribute('position'));
    const seed = new Float32Array(m.n * 4);
    const vel = new Float32Array(m.n * 4);
    const col = new Float32Array(m.n * 3);
    for (let i = 0; i < m.n; i++) {
      const r = (k: number) => hash2(i * 7 + k, k * 31, 5);
      seed.set([r(1), r(2), r(3), m.size[0] + (m.size[1] - m.size[0]) * r(4)], i * 4);
      vel.set([m.drift[0] * (0.6 + r(5) * 0.8), m.vy[0] + (m.vy[1] - m.vy[0]) * r(6), m.drift[1] * (0.6 + r(7) * 0.8), r(8) * 6.283], i * 4);
      COL.setHex(m.colors[i % m.colors.length]);
      col.set([COL.r, COL.g, COL.b], i * 3);
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 4));
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
    g.instanceCount = m.n;
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: m.alpha, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = clock.uT;
      sh.uniforms.uAt = this.at;
      sh.uniforms.uWander = { value: m.wander };
      sh.uniforms.uGlint = { value: m.glint ? 1 : 0 };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSeed;\nattribute vec4 aVel;\nattribute vec3 aCol;\nuniform float uT;\nuniform float uWander;\nuniform float uGlint;\nuniform vec3 uAt;\nvarying vec3 vCol;')
        .replace('#include <begin_vertex>', `
  const vec3 BOX = vec3(96.0, 40.0, 84.0);
  vec3 mP = aSeed.xyz * BOX + aVel.xyz * uT;
  vec3 mO = vec3(uAt.x - BOX.x * 0.5, 0.0, uAt.z - BOX.z * 0.5);
  mP = mod(mP - mO, BOX) + mO;
  mP.x += sin(uT * 0.7 + aVel.w) * uWander;
  mP.z += cos(uT * 0.6 + aVel.w * 1.7) * uWander;
  float mD = distance(mP, cameraPosition);
  // (Only specks of a sensible size on the screen: small by the lens, and none within four metres of the grass.)
  float mS = aSeed.w * smoothstep(9.0, 22.0, mD) * smoothstep(3.5, 6.0, mP.y) * (1.0 - smoothstep(35.0, 40.0, mP.y));
  mS *= mix(1.0, 0.35 + 0.65 * (0.5 + 0.5 * sin(uT * 3.0 + aVel.w * 9.0)), uGlint);
  float mA = uT * 0.8 + aVel.w;
  vec3 mQ = position * mS;
  mQ.xy = mat2(cos(mA), sin(mA), -sin(mA), cos(mA)) * mQ.xy;
  mQ.xz = mat2(cos(mA * 0.8), sin(mA * 0.8), -sin(mA * 0.8), cos(mA * 0.8)) * mQ.xz;
  vCol = aCol * (0.82 + 0.18 * step(0.0, position.y));
  vec3 transformed = mQ + mP;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCol;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vCol;');
    };
    mat.customProgramCacheKey = () => 'world-motes';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 6;
  }

  /** Where the lens is looking, on the ground. */
  follow(x: number, z: number): void {
    this.at.value.set(x, 0, z);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
