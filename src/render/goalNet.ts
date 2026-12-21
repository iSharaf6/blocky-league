import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { BALL_R, GOAL_DEPTH, GOAL_H, GOAL_W, HALF_L, ROLL_A, ROLL_B } from '../sim/constants';

export interface NetShape { goalX: number; width: number; height: number; depth: number }

/** How much further from a bar something (u, v) from its middle must be to clear it by `r`, as a share of (u, v). */
function clear(u: number, v: number, r: number): number {
  const q = Math.sqrt(u * u + v * v);
  return q < r && q > 1e-4 ? r / q - 1 : 0;
}

/** The ball as it is drawn (render/matchView.ts draws it a quarter bigger than the sim's), plus the strands on it. */
const DRAWN_R = BALL_R * 1.25;
const SKIN = 0.03;
/** The frame's own bars (render/stadium.ts buildGoals): half of one. */
const BAR = 0.035;
/** Metres between the knots the cloth is solved on (its strands are finer: the alpha map). */
const KNOT = 0.215;
/** How much longer than it hangs a strand can get before it pulls on the next (the slack). */
const SLACK = 1.03;
/** The hang: how hard it swings home (1/s2), how fast a ripple runs (m/s), and what dies away (1/s: all of it, the fine part). */
const HOME = 26;
const WAVE = 3.7;
const CALM = 2.2;
const FINE = 8;
/** The laces on the frame's bars and the pegs along the grass: how hard they hold, how far they give (m). */
const LACE = 420;
const LACE_GIVE = 0.09;
const PEG_GIVE = 0.17;
/** The give a ball gets from the net: how quickly it is stopped, and how slowly it is handed back (1/s). */
const CATCH = 9.5;
const RETURN = 5.5;
/** A bigger catch than life: the bulge has to read from the gantry, on a phone. */
const BIG = 1.3;
const MAX_V = 26;
/** How deep a punch (a shot nobody shows the ball of) goes, against a real one. */
const PUNCH = 0.8;
/** The ball's pace is remembered this long (s of footage), and as long again. */
const MEMORY = 0.03;
/** Spheres of footballer one net can feel in a frame. */
const MAX_BODY = 56;
/** How much thicker a strand draws at full stretch. */
const THICKEN = 2.2;
const MEN = 22;

/** A sum of slow waves for the breeze: each knot's share of them, never more than about one amplitude together. */
const MODES = 5;

type Side = 1 | -1;

/** A shot the caller only tells about (the shop's stage, a stadium nobody shows the ball to): a ball of our own. */
interface Ghost { on: boolean; x: number; y: number; z: number; axis: 0 | 1 | 2; dir: Side; o: number; v: number }

/**
 * One axis of the drawn ball's give: how far past where the sim stops it, how fast, and which way is out; `cling`, how
 * much of a catch it was (0 a roll, 1 a real shot), `t` since then and `plane`, where the sim turned it round: a caught
 * ball drops down the net and rolls out of it, where the sim's own is already on its way back off a wall.
 */
interface Give { o: number; v: number; dir: Side; cap: number; cling: number; t: number; plane: number }
/** Seconds after a catch the ball starts to leave the net for where the sim has it, and is there. */
const CLING_FROM = 0.3;
const CLING_TO = 2.3;

/**
 * One goal's net as one piece of cloth: the back, the roof and both sides share the knots along their seams, so a shot
 * into one pulls on the others. It is held by the posts and the bar, laced to the back frame (the laces give a little)
 * and pegged along the grass, with slack to hang. Each knot has a place it hangs at; a small wave solver swings it back
 * there and runs the ripples out, every strand has a length it cannot pass (a ball pulls a cone out of the net), and the
 * ball and the footballers are solid to it.
 *
 * It follows what is DRAWN, never the sim: the ball's path from one picture to the next (so nothing is too fast for it,
 * and a replay plays it all again), in the footage's own time (slow motion, a held picture). The sim stops a ball dead
 * on the net's plane; `give` is how far on the drawn one goes, into the net and back, for whoever draws it.
 *
 * One mesh, one draw. Nothing is allocated once it is built, and a net nobody touches only does its sway.
 */
export class GoalNet {
  readonly mesh: THREE.Mesh;
  /** How far the drawn ball is carried past where the sim holds it (m), after `update`. */
  readonly give = { x: 0, y: 0, z: 0 };
  /** Rows of knots: across the mouth, up, and back from it. */
  readonly nw: number;
  readonly nh: number;
  readonly nd: number;
  /** Awake: something is moving it beyond the sway. */
  awake = false;

  private readonly n: number;
  /** Where each knot hangs, that with the breeze in it, and where it is; its way out of the goal. */
  private readonly rest: Float32Array;
  private readonly home: Float32Array;
  private readonly p: Float32Array;
  private readonly out: Float32Array;
  /** How far each knot is from home, how fast, and where it was a step ago. */
  private readonly d: Float32Array;
  private readonly v: Float32Array;
  private readonly was: Float32Array;
  /** Each knot's four neighbours, how hard it is held home, how far it may stray, and whether it moves at all. */
  private readonly nb: Uint16Array;
  private readonly pull: Float32Array;
  private readonly tether: Float32Array;
  private readonly free: Float32Array;
  private readonly w: Float32Array;
  /** The knots that move, the strands between knots and the longest each can be. */
  private readonly loose: Uint16Array;
  private readonly la: Uint16Array;
  private readonly lb: Uint16Array;
  private readonly lmax: Float32Array;
  private readonly modes: Float32Array;
  /** Which knot each of the mesh's corners is (a seam has one in each panel). */
  private readonly knotOf: Uint16Array;
  private readonly pos: THREE.BufferAttribute;
  /** The strands' own colours (a shop style's, or white) and them as lit: see `light`. Each panel's first corner and its rows. */
  private readonly tint: Float32Array;
  private readonly col: THREE.BufferAttribute;
  private readonly bulge: Float32Array;
  private readonly panels: { start: number; nu: number; nv: number }[] = [];
  private lit = true;

  private readonly gx: number;
  private readonly K: number;
  private readonly zw: number;
  private readonly top: number;
  private readonly hMax: number;
  private readonly passes: number;
  private wind = 0;
  private t = 0;

  /** The ball: where the picture before had it and this one, and how far the drawn one is past that. */
  private readonly ball = { on: false, near: false, inside: false, r: DRAWN_R, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, ox: 0, oy: 0, oz: 0 };
  /** Its pace each way along each axis: the most in this MEMORY s of footage and, the last six, in the one before. */
  private readonly pace = new Float32Array(12);
  private paceAge = 0;
  /** Its velocity some 40 ms of footage ago (the first three), and the one that will be next. */
  private readonly before = new Float32Array(6);
  private beforeAge = 0;
  private readonly gives: [Give, Give, Give] = [
    { o: 0, v: 0, dir: 1, cap: 0, cling: 0, t: 0, plane: 0 }, { o: 0, v: 0, dir: 1, cap: 0, cling: 0, t: 0, plane: 0 },
    { o: 0, v: 0, dir: 1, cap: 0, cling: 0, t: 0, plane: 0 },
  ];
  /**
   * A tap in: the sim all but stops a slow ball the moment it is over the line (so it can never roll back out of the
   * goal). The drawn one rolls on, this far so far at this pace, till the grass or the net stops it.
   */
  private roll = 0;
  private rollV = 0;
  /** Seconds of this picture a new hit had already been under way. */
  private readonly lead = [-1, -1, -1];
  private clang = 0;
  private readonly ghost: Ghost = { on: false, x: 0, y: 0, z: 0, axis: 0, dir: 1, o: 0, v: 0 };
  /** The footballers' spheres this picture (x, y, z, radius, 1 inside / 0 outside), and which side each man is on. */
  private readonly body = new Float32Array(MAX_BODY * 5);
  private bodies = 0;
  private readonly manIn = new Int8Array(MEN).fill(-1);
  private readonly manX = new Float32Array(MEN);
  private readonly held: Uint16Array;
  private nHeld = 0;

  constructor(readonly sign: number, texture: THREE.Texture | null = null, cell = 0.135,
    private readonly shape: NetShape = { goalX: sign * HALF_L, width: GOAL_W, height: GOAL_H, depth: GOAL_DEPTH }, low = false) {
    const { width: W, height: H, depth: D } = shape;
    const s = sign;
    const K = this.K = H / GOAL_H;
    const gx = this.gx = shape.goalX;
    this.hMax = low ? 1 / 60 : 1 / 110;
    this.passes = low ? 2 : 3;
    // The seams sit a hair outside the mouth (inside the crossbar, the posts and the back frame's bars): flush with the
    // crossbar's underside and the posts' inner faces, the strands z-fought them in every close goal shot. The bottom
    // stands just clear of the turf, inside the ground bar, for the same reason.
    const tuck = 0.012 * K;
    const zw = this.zw = W / 2 + tuck;
    const top = this.top = H + tuck;
    const foot = 0.016 * K;
    const lip = 0.03 * K;
    const NW = this.nw = Math.max(8, Math.round(W / (KNOT * K)));
    const NH = this.nh = Math.max(6, Math.round(H / (KNOT * K)));
    const ND = this.nd = Math.max(4, Math.round(D / (KNOT * K)));
    const backN = (NW + 1) * (NH + 1);
    const roofN = ND * (NW + 1);
    const n = this.n = backN + roofN + 2 * ND * NH;
    const back = (i: number, j: number) => j * (NW + 1) + i;
    const roof = (d: number, i: number) => (d === ND ? back(i, NH) : backN + d * (NW + 1) + i);
    const side = (k: 0 | 1, d: number, j: number) =>
      d === ND ? back(k ? NW : 0, j) : j === NH ? roof(d, k ? NW : 0) : backN + roofN + k * ND * NH + j * ND + d;

    this.rest = new Float32Array(n * 3);
    this.out = new Float32Array(n * 3);
    this.modes = new Float32Array(n * MODES);
    this.free = new Float32Array(n);
    this.pull = new Float32Array(n);
    this.tether = new Float32Array(n);
    this.nb = new Uint16Array(n * 4);

    // THE HANG. The back drops from its bar and bellies out low down, the roof sags between its bars, the sides fill a little.
    const hill = (u: number) => Math.sqrt(Math.max(0, Math.sin(Math.PI * u)));
    const put = (k: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, sway: number, along: number, up: number) => {
      this.rest[k * 3] = x; this.rest[k * 3 + 1] = y; this.rest[k * 3 + 2] = z;
      this.out[k * 3] = nx; this.out[k * 3 + 1] = ny; this.out[k * 3 + 2] = nz;
      const a = along / K, b = up / K;
      const m = k * MODES;
      this.modes[m] = sway;
      this.modes[m + 1] = sway * Math.cos(a * 1.9 + b * 0.5);
      this.modes[m + 2] = sway * Math.sin(a * 1.9 + b * 0.5);
      this.modes[m + 3] = sway * Math.cos(a * 4.3 - b * 2.2);
      this.modes[m + 4] = sway * Math.sin(a * 4.3 - b * 2.2);
    };
    const bx = gx + s * D;
    for (let k = 0; k < 2; k++) for (let d = 0; d < ND; d++) for (let j = 0; j < NH; j++) {
      const u = d / ND, v = j / NH, zs = k ? 1 : -1;
      const env = hill(u) * hill(Math.pow(v, 0.8));
      put(side(k as 0 | 1, d, j), gx + s * (lip + u * (D - lip)), foot + v * (top - foot), zs * (zw + 0.045 * K * env), 0, 0, zs, env, zs * (zw + (1 - u) * D), v * H);
    }
    for (let d = 0; d < ND; d++) for (let i = 0; i <= NW; i++) {
      const u = d / ND, v = i / NW;
      const env = hill(u) * hill(v);
      put(roof(d, i), gx + s * (lip + u * (D - lip)), top - 0.095 * K * env, -zw + v * zw * 2, 0, 1, 0, env, -zw + v * zw * 2, H + (1 - u) * D);
    }
    for (let j = 0; j <= NH; j++) for (let i = 0; i <= NW; i++) {
      const u = i / NW, v = j / NH;
      const env = hill(u) * hill(Math.pow(v, 0.7));
      put(back(i, j), bx + s * 0.1 * K * env, foot + v * (top - foot), -zw + u * zw * 2, s, 0, 0, env, -zw + u * zw * 2, v * H);
    }
    this.home = Float32Array.from(this.rest);
    this.p = Float32Array.from(this.rest);
    this.d = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
    this.held = new Uint16Array(n);

    // THE STRANDS, and who holds what.
    const near: number[][] = Array.from({ length: n }, () => []);
    const la: number[] = [], lb: number[] = [];
    const strand = (a: number, b: number) => {
      if (a === b || near[a].includes(b)) return;
      near[a].push(b); near[b].push(a);
      la.push(a); lb.push(b);
    };
    const weave = (nu: number, nv: number, at: (i: number, j: number) => number) => {
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        if (i < nu) strand(at(i, j), at(i + 1, j));
        if (j < nv) strand(at(i, j), at(i, j + 1));
      }
    };
    weave(NW, NH, back);
    weave(ND, NW, (d, i) => roof(d, i));
    for (const k of [0, 1] as const) weave(ND, NH, (d, j) => side(k, d, j));
    this.la = Uint16Array.from(la);
    this.lb = Uint16Array.from(lb);
    this.lmax = Float32Array.from(la, (a, i) => {
      const b = lb[i] * 3;
      a *= 3;
      return Math.hypot(this.rest[a] - this.rest[b], this.rest[a + 1] - this.rest[b + 1], this.rest[a + 2] - this.rest[b + 2]) * SLACK;
    });
    this.free.fill(1);
    this.pull.fill(HOME);
    this.tether.fill(1.5 * K);
    const soft = (k: number, give: number) => { this.pull[k] = LACE; this.tether[k] = Math.min(this.tether[k], give * K); };
    const pin = (k: number) => { this.free[k] = 0; };
    for (let i = 0; i <= NW; i++) { soft(back(i, NH), LACE_GIVE); if (i % 5 === 0 || i === NW) pin(back(i, 0)); else soft(back(i, 0), PEG_GIVE); pin(roof(0, i)); }
    for (const k of [0, 1] as const) {
      for (let j = 0; j <= NH; j++) { soft(back(k ? NW : 0, j), LACE_GIVE); pin(side(k, 0, j)); }
      for (let d = 0; d < ND; d++) { soft(roof(d, k ? NW : 0), LACE_GIVE); if (d % 5 === 0) pin(side(k, d, 0)); else soft(side(k, d, 0), PEG_GIVE); }
      pin(back(k ? NW : 0, NH)); pin(back(k ? NW : 0, 0)); pin(roof(0, k ? NW : 0));
    }
    // (How far a knot can stray grows with how far it is from anything that holds the net: a strand beside a bar is
    // never drawn out like elastic, and the bulge of a shot always comes down to the frame in a slope.)
    const bound: number[] = [];
    for (let k = 0; k < n; k++) if (!this.free[k] || this.pull[k] === LACE) bound.push(k);
    for (let k = 0; k < n; k++) {
      if (!this.free[k] || this.pull[k] === LACE) continue;
      let q = Infinity;
      for (const b of bound) q = Math.min(q, (this.rest[k * 3] - this.rest[b * 3]) ** 2 + (this.rest[k * 3 + 1] - this.rest[b * 3 + 1]) ** 2 + (this.rest[k * 3 + 2] - this.rest[b * 3 + 2]) ** 2);
      this.tether[k] = Math.min(1.5 * K, 0.07 * K + Math.sqrt(q));
    }
    this.w = Float32Array.from(this.free);
    const loose: number[] = [];
    for (let k = 0; k < n; k++) {
      if (this.free[k]) loose.push(k);
      // (A knot with fewer than four neighbours, on an edge, is its own fourth.)
      for (let q = 0; q < 4; q++) this.nb[k * 4 + q] = near[k][q] ?? k;
    }
    this.loose = Uint16Array.from(loose);

    // THE MESH: a panel each with its own weave (uv) and its own flat normal, on the shared knots.
    const knotOf: number[] = [], norms: number[] = [], uvs: number[] = [], idx: number[] = [];
    const panel = (w: number, h: number, nu: number, nv: number, at: (i: number, j: number) => number, nx: number, ny: number, nz: number) => {
      const start = knotOf.length;
      this.panels.push({ start, nu, nv });
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        knotOf.push(at(i, j));
        norms.push(nx, ny, nz);
        uvs.push((i / nu) * w / (cell * 4), (j / nv) * h / (cell * 4));
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = start + j * (nu + 1) + i;
        // (Split one way and then the other, so a cone pulled out of it is round, not creased along one diagonal.)
        if ((i + j) % 2) idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
        else idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    };
    panel(W, H, NW, NH, back, s, 0, 0);
    panel(D, W, ND, NW, (d, i) => roof(d, i), 0, 1, 0);
    for (const k of [0, 1] as const) panel(D, H, ND, NH, (d, j) => side(k, d, j), 0, 0, k ? 1 : -1);
    this.knotOf = Uint16Array.from(knotOf);
    this.pos = new THREE.BufferAttribute(new Float32Array(knotOf.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tint = new Float32Array(knotOf.length * 3).fill(1);
    this.col = new THREE.BufferAttribute(new Float32Array(knotOf.length * 4).fill(1), 4).setUsage(THREE.DynamicDrawUsage);
    this.bulge = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: 0xf6f6ee, alphaMap: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
    }));
    this.write();
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius += 1.2;
  }

  /** How hard it blows: about the breeze's sway in metres (0 a dead calm, 0.02 a fine day, 0.07 a blizzard). */
  setWind(m: number): void {
    this.wind = Math.max(0, m) * this.K;
  }

  // ------------------------------------------------------------------ what touches it

  /**
   * The ball in this picture, as the sim (or a replay's footage) has it, with its velocity, `dt` of footage after the
   * last one. `cut`: it did not travel here from there (a replay starting, a kick-off): nothing is swept in between.
   */
  track(x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number, cut = false): void {
    const b = this.ball;
    if (!(Math.abs(x) + Math.abs(y) + Math.abs(z) + Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1e6)) { b.on = false; return; }
    const s = this.sign, { width, height, depth } = this.shape;
    const lx = (x - this.gx) * s, az = Math.abs(z), hw = width / 2;
    const box = lx > 0 && lx < depth && az < hw && y < height;
    if (cut || !b.on) {
      b.px = b.x = x; b.py = b.y = y; b.pz = b.z = z;
      this.pace.fill(0);
      this.before[0] = this.before[3] = vx; this.before[1] = this.before[4] = vy; this.before[2] = this.before[5] = vz;
      this.notePace(vx, vy, vz, 1);
      b.inside = box;
      b.on = true;
      b.near = this.reach(lx, y, az, 1.2);
      this.dropGives();
      this.lead.fill(-1);
      return;
    }
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.x = x; b.y = y; b.z = z;
    // (Out of the goal by its mouth, or in: at once. Through a side the sim let it through: only once well past it.)
    const was = (b.px - this.gx) * s;
    if (box !== b.inside && (was < 0.12 || lx < 0.12 || Math.min(Math.abs(hw - az), Math.abs(depth - lx), Math.abs(height - y)) > 0.3)) b.inside = box;
    b.near = this.reach(lx, y, az, 1.2) || this.reach(was, b.py, Math.abs(b.pz), 1.2);
    this.lead.fill(-1);
    if (b.near && dt > 0) {
      // Where the sim turns a ball round: a radius short of each panel, from whichever side it is on. The pace it came in
      // at is the most of the last few pictures (one drawn halfway through the step that stopped it says half of it).
      const R = BALL_R;
      this.notePace(vx, vy, vz, dt);
      if (b.inside) {
        const on = s > 0 ? 0 : 1, vn = Math.max(this.pace[on], this.pace[on + 6]);
        // (Only that: its pace cut to a tenth just over the line, too slow to have crossed it in one step. A shot off the
        // bar or a keeper has gone its own way.)
        if (this.roll === 0 && lx < BALL_R * 1.6 && vn > 0.8 && vn < 12 && vx * s >= 0 && vx * s < vn * 0.2) {
          this.roll = 1e-4;
          this.rollV = vn;
          this.pace[on] = this.pace[on + 6] = 0;
        }
        this.hit(0, s as Side, b.px, x, this.gx + s * (depth - R), vx, dt);
        this.hit(1, 1, b.py, y, height - R, vy, dt);
        const zs: Side = z < 0 ? -1 : 1;
        this.hit(2, zs, b.pz, z, zs * (hw - R), vz, dt);
      } else if (lx > 0.1 && lx < depth + 0.3) {
        if (az > hw && y < height) { const zs: Side = z < 0 ? 1 : -1; this.hit(2, zs, b.pz, z, -zs * (hw + R), vz, dt); }
        else if (y > height && az < hw) this.hit(1, -1, b.py, y, height + R, vy, dt);
      }
    }
    if (dt > 0) {
      // Off a post or the bar: its path turned right beside one.
      const q = this.before;
      const turn = Math.hypot(vx - q[0], vy - q[1], vz - q[2]);
      if (this.clang <= 0 && turn > 3.5 && Math.abs(was) < 2.2) {
        for (let k = 0; k <= 4; k++) {
          const u = (k / 4) * dt;
          if (this.woodwork(b.px + q[0] * u, b.py + q[1] * u, b.pz + q[2] * u) < 0.42) {
            this.shiver(x, Math.min(y, height), clamp(z, -hw, hw), turn);
            this.clang = 0.25;
            break;
          }
        }
      }
      this.beforeAge += dt;
      if (this.beforeAge > 0.03) {
        this.beforeAge = 0;
        q[0] = q[3]; q[1] = q[4]; q[2] = q[5];
        q[3] = vx; q[4] = vy; q[5] = vz;
      }
      if (this.clang > 0) this.clang -= dt;
    }
  }

  /** Did the sim turn the ball round on this panel (its plane for the ball's middle, `dir` the way through it) since the last picture? */
  private hit(axis: 0 | 1 | 2, dir: Side, from: number, now: number, plane: number, v: number, dt: number): void {
    const b = this.ball, way = axis * 2 + (dir > 0 ? 0 : 1), vn = Math.max(this.pace[way], this.pace[way + 6]);
    if (vn < 0.35 || v * dir > vn * 0.45) return;
    if ((from - plane) * dir + Math.max(0.05, vn * dt) < -0.01 || (now - plane) * dir < -Math.max(0.05, 0.2 * vn * dt + 0.02)) return;
    const g = this.gives[axis];
    if (g.dir !== dir) { g.o = 0; g.v = 0; g.cling = 0; }
    g.dir = dir;
    // (Not off the roof: what goes up is on its way down.)
    if (b.inside && axis !== 1) {
      const c = smoothstep(4, 12, vn);
      if (c >= g.cling || g.t > CLING_FROM) { g.cling = Math.max(c, this.clingLeft(g)); g.t = 0; }
      g.plane = plane;
    }
    this.whump(axis, dir, b.x, b.y, b.z, vn);
    g.v = Math.max(g.v, 0) + vn * BIG;
    this.lead[axis] = dt - clamp(((plane - from) * dir) / vn, 0, dt);
    this.pace[way] = this.pace[way + 6] = 0;
    this.clang = Math.max(this.clang, 0.1);
  }

  private notePace(vx: number, vy: number, vz: number, dt: number): void {
    const pace = this.pace;
    this.paceAge += dt;
    const turn = this.paceAge > MEMORY;
    if (turn) this.paceAge = 0;
    for (let w = 0; w < 6; w++) {
      const v = (w < 2 ? vx : w < 4 ? vy : vz) * (w % 2 ? -1 : 1);
      if (turn) { pace[w + 6] = pace[w]; pace[w] = 0; }
      if (v > pace[w]) pace[w] = v;
    }
  }

  private dropGives(): void {
    this.roll = this.rollV = 0;
    for (const g of this.gives) g.o = g.v = g.cling = g.t = 0;
  }

  /** How much of a catch still holds the ball in the net. */
  private clingLeft(g: Give): number {
    return g.cling * (1 - smoothstep(CLING_FROM, CLING_TO, g.t));
  }

  /** The whole net takes a shot: its panel goes with the ball for a metre or more around, the others are pulled in after it. */
  private whump(axis: 0 | 1 | 2, dir: Side, x: number, y: number, z: number, speed: number): void {
    const K = this.K, A = Math.min(5.6, Math.max(0, speed - 1.5) * 0.22) * K;
    if (A <= 0) return;
    const { rest, out, v, loose } = this;
    for (let q = 0; q < loose.length; q++) {
      const i = loose[q] * 3;
      const ax = rest[i] - x, ay = rest[i + 1] - y, az = rest[i + 2] - z;
      const a = A * Math.exp(-(ax * ax + ay * ay + az * az) / (2.9 * K * K));
      if (a < 0.01) continue;
      const own = out[i + axis] * dir;
      const f = own > 0 ? a : own < 0 ? 0 : -0.55 * a;
      v[i] += out[i] * f; v[i + 1] += out[i + 1] * f; v[i + 2] += out[i + 2] * f;
      if (own < 0) v[i + axis] += dir * a;
    }
    this.awake = true;
  }

  /** No ball near this goal. */
  untrack(): void {
    if (!this.ball.on) return;
    this.ball.on = this.ball.near = false;
    this.dropGives();
  }

  private reach(lx: number, y: number, az: number, m: number): boolean {
    return lx > -m && lx < this.shape.depth + m && az < this.shape.width / 2 + m && y < this.shape.height + m;
  }

  /** How far a point is from the nearer post or the bar. */
  private woodwork(x: number, y: number, z: number): number {
    const { width, height } = this.shape;
    const dx = x - this.gx;
    const post = Math.hypot(dx, Math.max(0, y - height), Math.abs(z) - width / 2);
    return Math.min(post, Math.hypot(dx, y - height, Math.max(0, Math.abs(z) - width / 2)));
  }

  /**
   * Footballer `i` this picture, by the middle of him: is he near enough to be felt, and from which side? 1 inside the
   * goal (or in its mouth), 0 outside it, -1 nowhere near. He changes side at once by the mouth; through the net only once he is well
   * past it, so it stretches over him and lets go, rather than jumping from one side of him to the other.
   */
  man(i: number, x: number, z: number): -1 | 0 | 1 {
    const { width, depth } = this.shape;
    const lx = (x - this.gx) * this.sign, az = Math.abs(z), hw = width / 2;
    if (!(lx > -0.9 && lx < depth + 1.9 && az < hw + 1.9)) { this.manIn[i] = -1; return -1; }
    const box = lx < depth && az < hw ? 1 : 0;
    const was = this.manX[i];
    this.manX[i] = lx;
    if (this.manIn[i] < 0 || lx < 0.15 || was < 0.15) this.manIn[i] = box;
    else if (this.manIn[i] !== box) {
      const past = box ? Math.min(hw - az, depth - lx) : Math.max(az - hw, lx - depth);
      if (past > (box ? 0.6 : 1.05)) this.manIn[i] = box;
    }
    return this.manIn[i] as 0 | 1;
  }

  /** A round part of him, solid to the net until the next `update`. */
  sphere(x: number, y: number, z: number, r: number, inside: number): void {
    if (this.bodies >= MAX_BODY || !(Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e6)) return;
    const o = this.bodies++ * 5, b = this.body;
    b[o] = x; b[o + 1] = y; b[o + 2] = z; b[o + 3] = r; b[o + 4] = inside;
  }

  /** A shot nobody shows us the ball of, into the panel nearest (x, y, z): 1 is about 20 m/s. */
  punch(x: number, y: number, z: number, amp: number): void {
    if (![x, y, z, amp].every(Number.isFinite) || amp <= 0) return;
    const { depth, width, height } = this.shape;
    const s = this.sign as Side, hw = width / 2, r = DRAWN_R * this.K;
    const back = Math.abs(x - this.gx - s * depth), roof = Math.abs(y - height), side = Math.abs(Math.abs(z) - hw);
    const g = this.ghost;
    g.axis = back <= roof && back <= side ? 0 : roof <= side ? 1 : 2;
    g.dir = g.axis === 0 ? s : g.axis === 1 ? 1 : z < 0 ? -1 : 1;
    const lx = clamp((x - this.gx) * s, r, depth - r);
    g.x = this.gx + s * (g.axis === 0 ? depth - r : lx);
    g.y = g.axis === 1 ? height - r : clamp(y, r, height - r);
    g.z = g.axis === 2 ? g.dir * (hw - r) : clamp(z, r - hw, hw - r);
    g.o = 0;
    g.v = Math.min(amp, 1.6) * 20 * this.K;
    g.on = true;
    this.whump(g.axis, g.dir, g.x, g.y, g.z, Math.min(amp, 1.6) * 20);
  }

  /** The frame struck at (x, y, z): a quick shiver out from there. */
  shiver(x: number, y: number, z: number, speed: number): void {
    if (!(speed > 0) || !(Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e6)) return;
    const K = this.K, A = Math.min(8, 1 + speed * 0.26) * K;
    for (let q = 0; q < this.loose.length; q++) {
      const k = this.loose[q], i = k * 3;
      const r = Math.hypot(this.rest[i] - x, this.rest[i + 1] - y, this.rest[i + 2] - z) / K;
      if (r > 6) continue;
      const a = A * Math.cos(r * 4.4) * Math.exp(-r / 2.8);
      this.v[i] += this.out[i] * a; this.v[i + 1] += this.out[i + 1] * a; this.v[i + 2] += this.out[i + 2] * a;
    }
    this.awake = true;
  }

  // ------------------------------------------------------------------ the picture

  /** Move it on by `dt` seconds of footage (0: held). Any dt is safe: a long gap ends with it hanging still. */
  update(dt: number): void {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (step < 1e-6) { this.bodies = 0; return; }
    this.t = (this.t + Math.min(step, 5)) % 3600;
    this.breeze();
    if (step >= 2) {
      this.still();
      this.dropGives();
      this.ghost.on = false;
      this.finish();
      return;
    }
    const b = this.ball;
    const ballOn = b.on && b.near;
    for (let a = 0; a < 3; a++) if (this.gives[a].o > 0 || this.gives[a].v > 0) this.capGive(a as 0 | 1 | 2);
    for (const g of this.gives) if (g.cling > 0 && (g.t += step) > CLING_TO) g.cling = 0;
    if (!this.awake) {
      // Asleep: it only stirs if something is in it.
      this.p.set(this.home);
      this.nHeld = 0;
      if (this.ghost.on || this.rollV > 0 || this.roll > 0 || (ballOn && (this.lead[0] >= 0 || this.lead[1] >= 0 || this.lead[2] >= 0))) this.awake = true;
      else if (ballOn) this.press(b.x, b.y, b.z, b.r + SKIN, b.inside, 0, 0, 0);
      this.pressBodies();
      if (this.nHeld) this.awake = true;
      this.letGo();
    }
    if (this.awake) {
      const steps = Math.max(1, Math.ceil(step / this.hMax - 0.02));
      const h = step / steps;
      let lx = b.px + b.ox, ly = b.py + b.oy, lz = b.pz + b.oz;
      for (let k = 1; k <= steps; k++) {
        const left = step - k * h;
        this.runGives(h, left);
        const u = k / steps;
        let cx = 0, cy = 0, cz = 0;
        if (ballOn) {
          cx = b.px + (b.x - b.px) * u; cy = b.py + (b.y - b.py) * u; cz = b.pz + (b.z - b.pz) * u;
          this.place(cx, cy, cz);
          cx += b.ox; cy += b.oy; cz += b.oz;
        }
        this.solve(h, ballOn, cx, cy, cz, cx - lx, cy - ly, cz - lz);
        lx = cx; ly = cy; lz = cz;
      }
      this.settle(ballOn);
    } else if (ballOn) this.place(b.x, b.y, b.z);
    // (A punch has no ball of its own to carry: whoever draws one there may take it along by the same.)
    const q = this.ghost, o = q.on ? q.dir * q.o * PUNCH : 0;
    this.give.x = ballOn ? b.ox : q.axis === 0 ? o : 0;
    this.give.y = ballOn ? b.oy : q.axis === 1 ? o : 0;
    this.give.z = ballOn ? b.oz : q.axis === 2 ? o : 0;
    this.finish();
  }

  private finish(): void {
    this.bodies = 0;
    this.lead[0] = this.lead[1] = this.lead[2] = -1;
    this.write();
  }

  /** Hanging still, nothing in it: a replay's first frame, a new still for the shop. The breeze goes on. */
  reset(): void {
    this.still();
    this.ghost.on = false;
    this.ball.on = false;
    this.manIn.fill(-1);
    this.dropGives();
    this.give.x = this.give.y = this.give.z = 0;
    this.bodies = 0;
    this.write();
  }

  private still(): void {
    this.d.fill(0);
    this.v.fill(0);
    this.p.set(this.home);
    this.awake = false;
    this.letGo();
  }

  private write(): void {
    const a = this.pos.array as Float32Array, p = this.p, m = this.knotOf;
    for (let i = 0, o = 0; i < m.length; i++, o += 3) {
      const k = m[i] * 3;
      a[o] = p[k]; a[o + 1] = p[k + 1]; a[o + 2] = p[k + 2];
    }
    this.pos.needsUpdate = true;
    this.light();
  }

  /**
   * White string on a crowd is hard to read: what shows a real net take a shot is the light on the shape of it. The far
   * slope of a bulge falls into shade, and the strands draw thicker where it is stretched (more than whole: the alpha map
   * is thin string far away), so the ring of a ripple runs out over the net from the broadcast gantry too. A shop style's
   * own colours (render/stadiumStyle.ts sets them on this mesh) are taken as they are and lit the same way.
   */
  private light(): void {
    const geo = this.mesh.geometry, now = geo.getAttribute('color'), tint = this.tint;
    if (now !== this.col) {
      const n = Math.min(now.count, tint.length / 3);
      for (let i = 0; i < n; i++) { tint[i * 3] = now.getX(i); tint[i * 3 + 1] = now.getY(i); tint[i * 3 + 2] = now.getZ(i); }
      geo.setAttribute('color', this.col);
      this.lit = true;
    }
    if (!this.awake && !this.lit) return;
    const { p, home, out, bulge, knotOf, panels } = this, a = this.col.array as Float32Array;
    const k0 = 1 / this.K;
    for (let k = 0, i = 0; k < this.n; k++, i += 3) {
      bulge[k] = ((p[i] - home[i]) * out[i] + (p[i + 1] - home[i + 1]) * out[i + 1] + (p[i + 2] - home[i + 2]) * out[i + 2]) * k0;
    }
    for (let q = 0; q < panels.length; q++) {
      const { start, nu, nv } = panels[q], row = nu + 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const c = start + j * row + i;
        const e = bulge[knotOf[c]];
        const du = bulge[knotOf[i < nu ? c + 1 : c]] - bulge[knotOf[i > 0 ? c - 1 : c]];
        const dv = bulge[knotOf[j < nv ? c + row : c]] - bulge[knotOf[j > 0 ? c - row : c]];
        const slope = (0.45 * du + 0.9 * dv) / (2 * KNOT);
        const shade = 1 - 0.52 * clamp(slope * 1.5, 0, 1);
        a[c * 4] = tint[c * 3] * shade; a[c * 4 + 1] = tint[c * 3 + 1] * shade; a[c * 4 + 2] = tint[c * 3 + 2] * shade;
        a[c * 4 + 3] = 1 + THICKEN * Math.min(1, Math.abs(e) * 2.6 + Math.abs(slope) * 0.5);
      }
    }
    this.col.needsUpdate = true;
    this.lit = this.awake;
  }

  /** Where it hangs just now: the breeze, a slow breath of the whole net with waves wandering along it. */
  private breeze(): void {
    const a = this.wind, t = this.t;
    if (a <= 0) { this.home.set(this.rest); return; }
    const gust = a * (1 + 0.55 * Math.sin(t * 0.43) * Math.sin(t * 0.27 + 2) + 0.25 * Math.sin(t * 1.1));
    const c0 = gust * 0.55 * (Math.sin(t * 1.5) + 0.45 * Math.sin(t * 2.7 + 1));
    const c1 = gust * 0.7 * Math.cos(t * 2.3), c2 = gust * 0.7 * Math.sin(t * 2.3);
    const c3 = gust * 0.26 * Math.cos(t * 5.2), c4 = gust * 0.26 * Math.sin(t * 5.2);
    const { home, rest, out, modes } = this;
    for (let k = 0, i = 0, m = 0; k < this.n; k++, i += 3, m += MODES) {
      const f = c0 * modes[m] + c1 * modes[m + 1] + c2 * modes[m + 2] + c3 * modes[m + 3] + c4 * modes[m + 4];
      home[i] = rest[i] + out[i] * f; home[i + 1] = rest[i + 1] + out[i + 1] * f; home[i + 2] = rest[i + 2] + out[i + 2] * f;
    }
  }

  /** How deep a ball can go where it is: a lot in the middle of a panel, little beside a bar or on the grass. */
  private capGive(axis: 0 | 1 | 2): void {
    const b = this.ball, g = this.gives[axis], { width, height, depth } = this.shape;
    const lx = (b.x - this.gx) * this.sign, hw = width / 2, az = Math.abs(b.z);
    const e = axis === 0 ? Math.min(b.y, height - b.y, hw - az)
      : axis === 1 ? Math.min(hw - az, lx, depth - lx) : Math.min(b.y, height - b.y, lx, depth - lx);
    // (From outside there is a ball's room inside the net, not a run up: about half as deep.)
    g.cap = (0.02 + 0.95 * clamp(e, 0, 1.25)) * (b.inside ? 1 : 0.55);
  }

  /** The ball stopped by the net and handed back: exact for any step, so nothing here can blow up. */
  private runGives(h: number, left: number): void {
    for (let a = 0; a < 3; a++) {
      const g = this.gives[a];
      if (g.o <= 0 && g.v <= 0) continue;
      // (A hit part way through this picture starts from when it landed.)
      const go = this.lead[a] >= 0 ? clamp(this.lead[a] - left, 0, h) : h;
      if (go > 0) this.spring(g, go);
      if (g.v < 0 && g.o < 0.004) g.o = g.v = 0;
    }
    if (this.rollV > 0) this.rollOn(h);
    const q = this.ghost;
    if (q.on) {
      this.spring(q, h);
      if (q.v < 0 && q.o < 0.015 * this.K) q.on = false;
    }
  }

  private rollOn(h: number): void {
    const b = this.ball, s = this.sign as Side;
    this.rollV -= (ROLL_A + ROLL_B * this.rollV) * h;
    if (this.rollV <= 0) { this.rollV = 0; return; }
    this.roll += this.rollV * h;
    const room = this.shape.depth - BALL_R - (b.x - this.gx) * s;
    if (this.roll < room) return;
    this.roll = room;
    const g = this.gives[0];
    g.dir = s;
    g.v = this.rollV * BIG;
    g.cling = 0;
    this.capGive(0);
    this.whump(0, s, b.x + s * room, b.y, b.z, this.rollV);
    this.rollV = 0;
  }

  private spring(g: { o: number; v: number }, h: number): void {
    const w = g.v > 0 ? CATCH : RETURN;
    const e = Math.exp(-w * h), k = g.v + w * g.o;
    g.o = Math.max(0, (g.o + k * h) * e);
    g.v = (g.v - w * k * h) * e;
  }

  /** How far a give carries the ball along its axis from `at`, where the sim has it. */
  private carry(g: Give, at: number): number {
    let f = g.o > 0 && g.cap > 0 ? g.dir * g.cap * (1 - Math.exp(-g.o / g.cap)) : 0;
    if (g.cling > 0) f += g.dir * Math.max(0, (g.plane - at) * g.dir) * this.clingLeft(g);
    return f;
  }

  /** The drawn ball's offset with the sim's at (x, y, z): the give on each axis, kept clear of the frame's bars. */
  private place(x: number, y: number, z: number): void {
    const b = this.ball, g = this.gives;
    let X = x + this.carry(g[0], x) + this.sign * this.roll, Y = y + this.carry(g[1], y), Z = z + this.carry(g[2], z);
    if (X !== x || Y !== y || Z !== z) {
      const { width, height, depth } = this.shape;
      const bx = this.gx + this.sign * depth, hz = Z < 0 ? -width / 2 : width / 2;
      const r = b.r + BAR;
      // The back bar and the ground bar, the upright, and the bar along the top of the side.
      let k = clear(X - bx, Y - height, r);
      X += (X - bx) * k; Y += (Y - height) * k;
      k = clear(X - bx, Y - 0.03, r);
      X += (X - bx) * k; Y += (Y - 0.03) * k;
      k = clear(X - bx, Z - hz, r);
      X += (X - bx) * k; Z += (Z - hz) * k;
      k = clear(Y - height, Z - hz, r);
      Y += (Y - height) * k; Z += (Z - hz) * k;
    }
    b.ox = X - x; b.oy = Y - y; b.oz = Z - z;
  }

  // ------------------------------------------------------------------ the solver

  private solve(h: number, ballOn: boolean, cx: number, cy: number, cz: number, mx: number, my: number, mz: number): void {
    const { d, v, was, p, home, nb, pull, loose, la, lb, lmax, w } = this;
    const wave = (WAVE * WAVE) / (KNOT * KNOT) * h, fine = FINE * 0.25 * h, calm = Math.exp(-CALM * h);
    this.letGo();
    for (let q = 0; q < loose.length; q++) {
      const k = loose[q], i = k * 3, o = k * 4;
      const a = nb[o] * 3, b = nb[o + 1] * 3, c = nb[o + 2] * 3, e = nb[o + 3] * 3;
      const g = pull[k] * h;
      const dx = d[i], dy = d[i + 1], dz = d[i + 2];
      const vx = v[i], vy = v[i + 1], vz = v[i + 2];
      v[i] = (vx - g * dx + wave * (d[a] + d[b] + d[c] + d[e] - 4 * dx) + fine * (v[a] + v[b] + v[c] + v[e] - 4 * vx)) * calm;
      v[i + 1] = (vy - g * dy + wave * (d[a + 1] + d[b + 1] + d[c + 1] + d[e + 1] - 4 * dy) + fine * (v[a + 1] + v[b + 1] + v[c + 1] + v[e + 1] - 4 * vy)) * calm;
      v[i + 2] = (vz - g * dz + wave * (d[a + 2] + d[b + 2] + d[c + 2] + d[e + 2] - 4 * dz) + fine * (v[a + 2] + v[b + 2] + v[c + 2] + v[e + 2] - 4 * vz)) * calm;
    }
    for (let q = 0; q < loose.length; q++) {
      const i = loose[q] * 3;
      was[i] = d[i]; was[i + 1] = d[i + 1]; was[i + 2] = d[i + 2];
      p[i] = home[i] + d[i] + v[i] * h;
      p[i + 1] = home[i + 1] + d[i + 1] + v[i + 1] * h;
      p[i + 2] = home[i + 2] + d[i + 2] + v[i + 2] * h;
    }
    this.touch(ballOn, cx, cy, cz, mx * 0.7, my * 0.7, mz * 0.7);
    const L = la.length;
    for (let it = 0; it < this.passes; it++) {
      const back = it % 2 === 1;
      for (let q = 0; q < L; q++) {
        const l = back ? L - 1 - q : q;
        const a = la[l], b = lb[l], i = a * 3, j = b * 3;
        const ex = p[j] - p[i], ey = p[j + 1] - p[i + 1], ez = p[j + 2] - p[i + 2];
        const m = lmax[l], q2 = ex * ex + ey * ey + ez * ez;
        if (q2 <= m * m) continue;
        const ws = w[a] + w[b];
        if (ws === 0) continue;
        const len = Math.sqrt(q2);
        const f = (0.9 * (len - m)) / (len * ws), fa = f * w[a], fb = f * w[b];
        p[i] += ex * fa; p[i + 1] += ey * fa; p[i + 2] += ez * fa;
        p[j] -= ex * fb; p[j + 1] -= ey * fb; p[j + 2] -= ez * fb;
      }
    }
    this.touch(ballOn, cx, cy, cz, 0, 0, 0);
    const inv = 1 / h, tether = this.tether, foot = 0.012 * this.K;
    for (let q = 0; q < loose.length; q++) {
      const k = loose[q], i = k * 3;
      if (p[i + 1] < foot) p[i + 1] = foot;
      let dx = p[i] - home[i], dy = p[i + 1] - home[i + 1], dz = p[i + 2] - home[i + 2];
      const far = dx * dx + dy * dy + dz * dz, t = tether[k];
      if (far > t * t) {
        const f = t / Math.sqrt(far);
        dx *= f; dy *= f; dz *= f;
        p[i] = home[i] + dx; p[i + 1] = home[i + 1] + dy; p[i + 2] = home[i + 2] + dz;
      }
      let ux = (dx - was[i]) * inv, uy = (dy - was[i + 1]) * inv, uz = (dz - was[i + 2]) * inv;
      const sp = ux * ux + uy * uy + uz * uz;
      if (sp > MAX_V * MAX_V) { const f = MAX_V / Math.sqrt(sp); ux *= f; uy *= f; uz *= f; }
      v[i] = ux; v[i + 1] = uy; v[i + 2] = uz;
      d[i] = dx; d[i + 1] = dy; d[i + 2] = dz;
    }
  }

  /** Everything solid to it, where it is now; what the ball touches it drags along by (mx, my, mz). */
  private touch(ballOn: boolean, cx: number, cy: number, cz: number, mx: number, my: number, mz: number): void {
    if (ballOn) this.press(cx, cy, cz, this.ball.r + SKIN, this.ball.inside, mx, my, mz);
    const g = this.ghost;
    if (g.on) {
      const o = g.o * PUNCH;
      this.press(g.x + (g.axis === 0 ? g.dir * o : 0), g.y + (g.axis === 1 ? o : 0), g.z + (g.axis === 2 ? g.dir * o : 0), (DRAWN_R + SKIN) * this.K, true, 0, 0, 0);
    }
    this.pressBodies();
  }

  /** Asleep again once nothing is in it and it has swung home. */
  private settle(ballOn: boolean): void {
    if (this.nHeld || this.ghost.on || (ballOn && (this.rollV > 0 || this.gives[0].o > 0 || this.gives[1].o > 0 || this.gives[2].o > 0 || this.gives[0].cling > 0 || this.gives[2].cling > 0))) return;
    const { d, v, loose } = this;
    for (let q = 0; q < loose.length; q++) {
      const i = loose[q] * 3;
      if (d[i] * d[i] + d[i + 1] * d[i + 1] + d[i + 2] * d[i + 2] > 9e-6) return;
      if (v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2] > 4e-4) return;
    }
    this.still();
  }

  private letGo(): void {
    const { held, w, free } = this;
    for (let q = 0; q < this.nHeld; q++) w[held[q]] = free[held[q]];
    this.nHeld = 0;
  }

  private pressBodies(): void {
    const b = this.body;
    for (let i = 0; i < this.bodies; i++) {
      const o = i * 5;
      this.press(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4] === 1, 0, 0, 0);
    }
  }

  /**
   * A sphere against the cloth. Each panel is taken as a height over its own plane: the knots under the ball are lifted
   * onto its far side, along the way out (in, from outside). However far it went since the last picture, it is always the
   * net that ends up round the ball.
   */
  private press(cx: number, cy: number, cz: number, r: number, inside: boolean, mx: number, my: number, mz: number): void {
    const { nw: NW, nh: NH, nd: ND, zw, top } = this, s = this.sign;
    const D = this.shape.depth, lx = (cx - this.gx) * s, az = Math.abs(cz);
    const backN = (NW + 1) * (NH + 1), roofN = ND * (NW + 1);
    // (The knots it can reach, with room for how far they have been dragged along.)
    const m = r + 0.28 * this.K;
    const j0 = Math.max(0, Math.floor(((cy - m) / top) * NH)), j1 = Math.min(NH, Math.ceil(((cy + m) / top) * NH));
    const i0 = Math.max(0, Math.floor(((cz - m + zw) / (2 * zw)) * NW)), i1 = Math.min(NW, Math.ceil(((cz + m + zw) / (2 * zw)) * NW));
    const d0 = Math.max(0, Math.floor(((lx - m) / D) * ND)), d1 = Math.min(ND - 1, Math.ceil(((lx + m) / D) * ND));
    const z0 = 0.35 * this.K;
    // (From outside it is in the way of one panel only: the one it is furthest out of. The mouth has no net.)
    const outBack = D - lx, outRoof = top - cy, outSide = zw - az, from = inside ? 0 : Math.min(outBack, outRoof, outSide, lx);
    if (inside ? lx + r > D - z0 : from === outBack) {
      const dir = inside ? s : -s;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.lift(j * (NW + 1) + i, 0, 1, 2, cx, cy, cz, r, dir, my, mz);
    }
    if (inside ? cy + r > top - z0 : from === outRoof) {
      const dir = inside ? 1 : -1;
      for (let d = d0; d <= d1; d++) for (let i = i0; i <= i1; i++) this.lift(backN + d * (NW + 1) + i, 1, 0, 2, cy, cx, cz, r, dir, mx, mz);
      if (lx + m > D) for (let i = i0; i <= i1; i++) this.lift(NH * (NW + 1) + i, 1, 0, 2, cy, cx, cz, r, dir, mx, mz);
    }
    if (inside ? az + r > zw - z0 : from === outSide) {
      const zs = cz < 0 ? -1 : 1, dir = inside ? zs : -zs, k = zs > 0 ? 1 : 0;
      const o = backN + roofN + k * ND * NH;
      for (let j = j0; j <= Math.min(j1, NH - 1); j++) for (let d = d0; d <= d1; d++) this.lift(o + j * ND + d, 2, 0, 1, cz, cx, cy, r, dir, mx, my);
      if (lx + m > D) for (let j = j0; j <= j1; j++) this.lift(j * (NW + 1) + (k ? NW : 0), 2, 0, 1, cz, cx, cy, r, dir, mx, my);
      if (cy + m > top) for (let d = d0; d <= d1; d++) this.lift(backN + d * (NW + 1) + (k ? NW : 0), 2, 0, 1, cz, cx, cy, r, dir, mx, my);
    }
  }

  private lift(k: number, an: number, au: number, av: number, cn: number, cu: number, cv: number, r: number, dir: number, mu: number, mv: number): void {
    if (this.free[k] === 0) return;
    const p = this.p, i = k * 3;
    const u = p[i + au] - cu, v = p[i + av] - cv, q = r * r - u * u - v * v;
    if (q <= 0) return;
    let to = cn + dir * Math.sqrt(q);
    // (Past what the net can give it holds there, and whoever it is goes on through.)
    const home = this.home[i + an], most = this.tether[k];
    if ((to - home) * dir > most) to = home + dir * most;
    if ((p[i + an] - to) * dir >= 0) return;
    p[i + an] = to;
    p[i + au] += mu; p[i + av] += mv;
    if (this.w[k] !== 0) { this.w[k] = 0; this.held[this.nHeld++] = k; }
  }
}
