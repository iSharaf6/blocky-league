import type { SceneShot } from '../render/cameraRig';
import { isCrossingRestart } from '../sim/ai';
import { HALF_L, HALF_W, STRIDE } from '../sim/constants';
import { isDirectFreeKick } from '../sim/keeper';
import type { Match, Phase, Restart } from '../sim/match';
import { TUNNEL_HIDE_Z, TUNNEL_MOUTH_Z } from './matchInterludes';
import { BALL_OFS, FRAME_LEN, PF, SENT_OFF_CODE, STATE_CODE } from './replay';
import { SCENE_STYLE } from './scenePoses';

/**
 * EVERY STOPPAGE FLOWS. The sim decides when the ball is dead, who takes it and where, and it stands men on their
 * marks from one step to the next. All of that is left alone here: this is what is DRAWN in between, so that nobody and
 * no ball is ever seen jumping to a set piece. Three ways only:
 *
 * - a routine restart (a throw in, a goal kick, a foul in midfield): the taker gets up, runs to the ball and slows
 *   into his mark, and the ball is thrown or rolled back to him (MarkRunner);
 * - a restart that sets everyone (a corner, a free kick in range, a penalty, the kick off): it happens under the wipe
 *   (render/transition.ts), as does a taker who would have too far to run;
 * - the half's end: everyone slows, turns and walks for the tunnel while the camera lifts off the ground (HalfBreak),
 *   and the same way back.
 *
 * Presentation only: positions go into copies of the frames handed to MatchView, never the match or its recording.
 */

/** The sim's dead-ball beat before it sets a restart (sim/match.ts OUT_BEAT, OUT_BEAT_SET_PIECE; tests/stoppageFlow.test.ts holds them equal). */
export const OUT_BEAT_S = 0.6;
export const OUT_BEAT_SET_PIECE_S = 1.0;

/** A drawn man never runs faster than this to a mark (m/s): the sim's own flat-out pace. */
export const DRAW_RUN = 8.6;
const RUN_ACC = 20;
const RUN_DEC = 9;
/** He is ready (a waiting press may be passed on to the sim) once he is this near his mark (m). */
const READY_M = 0.55;
/** Getting up off the floor to take it (s); a keeper who dived for it is on his way up this soon after the whistle. */
const GET_UP_S = 0.34;
const KEEPER_UP_S = 0.25;
/** A step that moves a man further than this (m) is the sim placing him, not him running (12 m/s is 0.2 m). */
const PLACED_M = 0.3;
/** A taker further than this from his mark at the whistle (m) would keep everyone waiting: the wipe puts him there. */
export const TAKER_RUN_MAX = 9;

export function outBeat(m: Match, r: Restart): number {
  return isCrossingRestart(m, r) || isDirectFreeKick(m, r) ? OUT_BEAT_SET_PIECE_S : OUT_BEAT_S;
}

/** The sim sets everyone for this restart, not the taker alone. */
export function setsEveryone(m: Match, r: Restart): boolean {
  return r.kind === 'penalty' || isCrossingRestart(m, r) || isDirectFreeKick(m, r);
}

/** Where the sim is about to stand the taker (Match.beginRestart), and which way he will face. */
export function takerMark(m: Match, r: Restart, out: { x: number; z: number; facing: number }): { x: number; z: number; facing: number } {
  const ad = m.attackDir(r.side);
  let fx: number;
  let fz: number;
  if (r.kind === 'throwin') {
    fx = 0;
    fz = -Math.sign(r.z);
  } else if (r.kind === 'corner') {
    fx = ad * (HALF_L - 7) - r.x;
    fz = -r.z;
  } else if (r.kind === 'goalkick') {
    fx = ad;
    fz = 0;
  } else {
    fx = ad * HALF_L - r.x;
    fz = -r.z;
  }
  const l = Math.hypot(fx, fz) || 1;
  fx /= l;
  fz /= l;
  out.facing = Math.atan2(fz, fx);
  if (r.kind === 'throwin') {
    out.x = r.x;
    out.z = r.z + Math.sign(r.z) * 0.25;
  } else {
    out.x = r.x - fx * 0.62;
    out.z = r.z - fz * 0.62;
  }
  return out;
}

/** THE WHISTLE's breath: for a moment after it time eases down and comes back (a rate for the clock that feeds the sim). */
export const BREATH_S = 0.28;
export function breath(since: number): number {
  return since < 0 || since >= BREATH_S ? 1 : 1 - 0.6 * Math.sin((Math.PI * since) / BREATH_S);
}

const wrap = (a: number): number => {
  let d = a % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const smooth = (v: number): number => {
  const k = v < 0 ? 0 : v > 1 ? 1 : v;
  return k * k * (3 - 2 * k);
};
const DOWN = (s: number): boolean => s === STATE_CODE.fallen || s === STATE_CODE.slide || s === STATE_CODE.dive;

/**
 * The men (and the ball) drawn on their way to where the sim has already put them. Nothing in it while the ball is
 * live: a frame with nobody on his way is handed to the renderer as it is.
 */
export class MarkRunner {
  /** The frames as drawn (copies of the session's last two), filled by `pose`. */
  readonly a = new Float32Array(FRAME_LEN);
  readonly b = new Float32Array(FRAME_LEN);
  private readonly on = new Uint8Array(22);
  private readonly x = new Float32Array(22);
  private readonly z = new Float32Array(22);
  private readonly v = new Float32Array(22);
  private readonly face = new Float32Array(22);
  private readonly run = new Float32Array(22);
  private readonly up = new Float32Array(22);
  private readonly cap = new Float32Array(22);
  /** Two men with one mark at a kick-off are drawn a step apart along the pitch (MatchView): each runs in to his own. */
  private readonly off = new Float32Array(22);
  private n = 0;
  private readonly mark = { x: 0, z: 0, facing: 0 };
  /** The ball on its way back to the spot: from here, over this long, this high in the middle. */
  private ballT = -1;
  private ballDur = 0;
  private ballH = 0;
  private late = false;
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly ball = { x: 0, y: 0, z: 0 };
  /** Everyone carrying on for a moment while a decision holds the match (metres each is past where it stopped). */
  private held = false;
  private heldT = 0;
  private readonly hx = new Float32Array(23);
  private readonly hz = new Float32Array(23);
  private readonly hvx = new Float32Array(23);
  private readonly hvz = new Float32Array(23);

  get active(): boolean {
    return this.n > 0 || this.held || this.ballT >= 0;
  }

  /** Everyone is where the sim has him, from this frame on (only ever under a wipe, or in live play). */
  clear(): void {
    this.on.fill(0);
    this.n = 0;
    this.ballT = -1;
    this.off.fill(0);
    this.release();
  }

  /** How far (m) the drawn man still is from his mark; 0 once he is on it. */
  gap(i: number, cur: Float32Array): number {
    if (i < 0 || !this.on[i]) return 0;
    return Math.hypot(this.x[i] - cur[i * PF], this.z[i] - cur[i * PF + 1]);
  }

  /** He is at the ball and it is at his feet (or in his hands): a press waiting for him may go through. */
  ready(i: number, cur: Float32Array): boolean {
    return i < 0 || ((!this.on[i] || (this.up[i] <= 0 && this.gap(i, cur) < READY_M)) && this.ballT < 0);
  }

  private take(i: number, x: number, z: number, face: number, v: number, state: number, cap = DRAW_RUN): void {
    if (!this.on[i]) this.n++;
    this.on[i] = 1;
    this.x[i] = x;
    this.z[i] = z;
    this.face[i] = face;
    this.v[i] = v;
    this.cap[i] = cap;
    this.up[i] = DOWN(state) ? GET_UP_S : state === STATE_CODE.stand ? GET_UP_S * 0.6 : 0;
  }

  private drop(i: number): void {
    if (this.on[i]) this.n--;
    this.on[i] = 0;
  }

  /** After each sim step: `was` the phase before it. `prev` / `cur`: the frames either side of it. */
  step(m: Match, was: Phase, prev: Float32Array, cur: Float32Array): void {
    const r = m.restart;
    if (m.phase === 'out') {
      // His run starts at the whistle, not when the sim sets the ball: he is there as it is set.
      if (!r || r.taker < 0 || setsEveryone(m, r) || this.on[r.taker]) return;
      const o = r.taker * PF;
      const s = cur[o + 4];
      if (s === SENT_OFF_CODE) return;
      // (On the floor: a man brought down is left there until the sim has him up; a keeper hops straight back up.)
      if ((DOWN(s) || s === STATE_CODE.stand) && !(r.kind === 'goalkick' && m.phaseT > KEEPER_UP_S)) return;
      this.run[r.taker] = cur[o + 6];
      this.take(r.taker, cur[o], cur[o + 1], cur[o + 3], cur[o + 7], s);
      return;
    }
    if (m.phase === 'restart') {
      // (As the ball is set; and a taker it swings round to the far side of the ball for his run-up.)
      for (let i = 0; i < 22; i++) {
        const o = i * PF;
        if (this.on[i] || cur[o + 4] === SENT_OFF_CODE) continue;
        if (Math.hypot(cur[o] - prev[o], cur[o + 1] - prev[o + 1]) < PLACED_M) continue;
        this.run[i] = prev[o + 6];
        this.take(i, prev[o], prev[o + 1], prev[o + 3], Math.min(DRAW_RUN, prev[o + 7]), prev[o + 4]);
      }
    }
    if (was === 'out' && m.phase === 'restart') {
      const B = BALL_OFS;
      const d = Math.hypot(cur[B] - prev[B], cur[B + 1] - prev[B + 1], cur[B + 2] - prev[B + 2]);
      if (d > 0.4 && r) {
        this.from.x = prev[B];
        this.from.y = prev[B + 1];
        this.from.z = prev[B + 2];
        // Rolled back along the grass for a foul; thrown back in from off the pitch (it lands as he gets there).
        const eta = r.taker >= 0 && this.on[r.taker] ? this.up[r.taker] + this.gap(r.taker, cur) / 6.5 : 0;
        this.ballDur = Math.min(0.95, Math.max(0.3, d / 26, Math.min(eta, 0.8)));
        const off = Math.abs(prev[B]) > HALF_L || Math.abs(prev[B + 2]) > HALF_W;
        this.ballH = off ? Math.min(3.2, 0.5 + d * 0.16) : Math.min(0.35, d * 0.05);
        this.ballT = 0;
        this.late = false;
      }
    } else if (m.phase !== 'restart' && m.phase !== 'play') this.clear();
  }

  /** Everyone comes out for the second half: started up to `far` m short of his mark on the way from the tunnel. */
  runIn(cur: Float32Array, seconds: number, apart?: Float32Array, far = 11): void {
    this.clear();
    if (apart) this.off.set(apart);
    for (let i = 0; i < 22; i++) {
      const o = i * PF;
      if (cur[o + 4] === SENT_OFF_CODE) continue;
      const dx = -cur[o] * 0.9;
      const dz = TUNNEL_MOUTH_Z - 2 - cur[o + 1];
      const l = Math.hypot(dx, dz) || 1;
      const d = Math.min(far, l * 0.5) * (0.82 + 0.18 * ((i * 7) % 5) / 4);
      const cap = Math.min(DRAW_RUN, d / (seconds * 0.66));
      this.run[i] = (i * 0.37) % 1;
      this.take(i, cur[o] + this.off[i] + (dx / l) * d, cur[o + 1] + (dz / l) * d, Math.atan2(-dz, -dx), cap, STATE_CODE.move, cap);
    }
  }

  /** Once a rendered frame. */
  update(dt: number, m: Match, cur: Float32Array): void {
    if (dt <= 0) return;
    if (this.ballT >= 0) {
      this.ballT += dt;
      if (m.phase === 'play') {
        // Struck before it had quite landed: what is left of the gap closes at once, it never jumps to the boot.
        const B = BALL_OFS;
        if (!this.late) {
          this.late = true;
          this.from.x = this.ball.x - cur[B];
          this.from.y = this.ball.y - cur[B + 1];
          this.from.z = this.ball.z - cur[B + 2];
        }
        const k = Math.exp(-dt / 0.05);
        this.from.x *= k;
        this.from.y *= k;
        this.from.z *= k;
        this.ball.x = cur[B] + this.from.x;
        this.ball.y = cur[B + 1] + this.from.y;
        this.ball.z = cur[B + 2] + this.from.z;
        if (Math.hypot(this.from.x, this.from.y, this.from.z) < 0.05) this.ballT = -1;
      } else if (this.ballT >= this.ballDur) this.ballT = -1;
      else {
        const u = this.ballT / this.ballDur;
        const B = BALL_OFS;
        this.ball.x = this.from.x + (cur[B] - this.from.x) * u;
        this.ball.z = this.from.z + (cur[B + 2] - this.from.z) * u;
        this.ball.y = this.from.y + (cur[B + 1] - this.from.y) * u + 4 * this.ballH * u * (1 - u);
      }
    }
    if (this.n === 0) return;
    const r = m.restart;
    for (let i = 0; i < 22; i++) {
      if (!this.on[i]) continue;
      const o = i * PF;
      let gx = cur[o] + this.off[i];
      let gz = cur[o + 1];
      let facing = cur[o + 3];
      const waiting = m.phase === 'out' && !!r && r.taker === i;
      if (waiting) {
        const k = takerMark(m, r, this.mark);
        gx = k.x;
        gz = k.z;
        facing = k.facing;
      }
      if (m.phase === 'play') {
        // Struck already: he is wherever the sim has him, the last of the gap closed at once.
        const k = 1 - Math.exp(-dt / 0.07);
        this.x[i] += (gx - this.x[i]) * k;
        this.z[i] += (gz - this.z[i]) * k;
        this.face[i] = facing;
        if (Math.hypot(gx - this.x[i], gz - this.z[i]) < 0.05) this.drop(i);
        continue;
      }
      if (this.up[i] > 0) {
        this.up[i] -= dt;
        this.v[i] = 0;
        continue;
      }
      const dx = gx - this.x[i];
      const dz = gz - this.z[i];
      const d = Math.hypot(dx, dz);
      // Flat out, then slowing so that he walks the last stride on to his mark.
      const want = Math.min(this.cap[i], Math.sqrt(2 * RUN_DEC * Math.max(0, d - 0.1)) + 0.7);
      this.v[i] += Math.max(-RUN_ACC * 1.6 * dt, Math.min(RUN_ACC * dt, want - this.v[i]));
      const go = Math.min(d, Math.max(0, this.v[i]) * dt);
      if (d > 1e-4) {
        this.x[i] += (dx / d) * go;
        this.z[i] += (dz / d) * go;
      }
      this.run[i] = (this.run[i] + go / (STRIDE * 2)) % 1;
      const to = d > 0.7 ? Math.atan2(dz, dx) : facing;
      this.face[i] += wrap(to - this.face[i]) * (1 - Math.exp(-dt * 13));
      if (d - go < 0.03 && !waiting) {
        this.v[i] = 0;
        if (this.off[i] === 0 && Math.abs(wrap(facing - this.face[i])) < 0.06) this.drop(i);
      } else if (d - go < 0.03) this.v[i] = 0;
    }
  }

  // ---------------------------------------------------------------- a decision holds the match

  /** The match is held for a decision: nobody freezes in mid stride, each eases off over the next strides. */
  hold(dt: number, prev: Float32Array, cur: Float32Array): void {
    if (!this.held) {
      this.held = true;
      this.heldT = 0;
      this.hx.fill(0);
      this.hz.fill(0);
      for (let i = 0; i < 23; i++) {
        const o = i < 22 ? i * PF : BALL_OFS;
        const j = i < 22 ? 1 : 2;
        const vx = (cur[o] - prev[o]) * 60;
        const vz = (cur[o + j] - prev[o + j]) * 60;
        const placed = Math.hypot(vx, vz) > (i < 22 ? 12 : 40);
        this.hvx[i] = placed ? 0 : vx;
        this.hvz[i] = placed ? 0 : vz;
      }
    }
    this.heldT += dt;
    const k = Math.exp(-3.2 * dt);
    for (let i = 0; i < 23; i++) {
      this.hx[i] += this.hvx[i] * dt;
      this.hz[i] += this.hvz[i] * dt;
      this.hvx[i] *= k;
      this.hvz[i] *= k;
    }
  }

  /** The match goes on from where it stopped (under a wipe). */
  release(): void {
    this.held = false;
  }

  /** The two frames to draw, with everybody on his way where he is seen to be. */
  pose(prev: Float32Array, cur: Float32Array): void {
    this.a.set(prev);
    this.b.set(cur);
    for (const f of [this.a, this.b]) {
      if (this.held) {
        for (let i = 0; i < 22; i++) {
          const o = i * PF;
          if (f[o + 4] === SENT_OFF_CODE) continue;
          const v = Math.hypot(this.hvx[i], this.hvz[i]);
          f[o] = cur[o] + this.hx[i];
          f[o + 1] = cur[o + 1] + this.hz[i];
          f[o + 7] = f[o + 4] === STATE_CODE.move ? v : cur[o + 7];
          f[o + 6] = (cur[o + 6] + Math.hypot(this.hx[i], this.hz[i]) / (STRIDE * 2)) % 1;
          // (A man on the floor finishes his fall; he is not put back on his feet here.)
          if (DOWN(cur[o + 4])) f[o + 5] = Math.min(Math.max(cur[o + 5], 0.72), cur[o + 5] + this.heldT);
        }
        f[BALL_OFS] = cur[BALL_OFS] + this.hx[22];
        f[BALL_OFS + 2] = cur[BALL_OFS + 2] + this.hz[22];
        f[BALL_OFS + 3] = this.hvx[22];
        f[BALL_OFS + 5] = this.hvz[22];
      }
      if (this.n > 0) {
        for (let i = 0; i < 22; i++) {
          if (!this.on[i]) continue;
          const o = i * PF;
          f[o] = this.x[i];
          f[o + 1] = this.z[i];
          f[o + 3] = this.face[i];
          if (this.up[i] > 0) {
            f[o + 4] = STATE_CODE.stand;
            f[o + 5] = 0.38 * (1 - this.up[i] / GET_UP_S);
            f[o + 7] = 0;
          } else if (f[o + 4] !== STATE_CODE.kick && f[o + 4] !== STATE_CODE.throw) {
            f[o + 4] = STATE_CODE.move;
            f[o + 6] = this.run[i];
            f[o + 7] = this.v[i];
          }
          f[o + 2] = f[o + 10] = f[o + 12] = 0;
          if (this.v[i] > 0.8) f[o + 14] = 0;
        }
      }
      if (this.ballT >= 0) {
        f[BALL_OFS] = this.ball.x;
        f[BALL_OFS + 1] = this.ball.y;
        f[BALL_OFS + 2] = this.ball.z;
        if (!this.late) {
          f[BALL_OFS + 3] = (cur[BALL_OFS] - this.from.x) / this.ballDur;
          f[BALL_OFS + 4] = 0;
          f[BALL_OFS + 5] = (cur[BALL_OFS + 2] - this.from.z) / this.ballDur;
        }
        f[BALL_OFS + 6] = 0;
        f[BALL_OFS + 7] = -1;
      }
    }
  }
}

// -------------------------------------------------------------------------------------------- half time, full time

/** After the long whistle everyone eases up where he is for this long before the camera lifts (s). */
export const BREAK_FROM_S = 0.4;
/** The camera's climb (s), and when the menu (or the first story of full time) sweeps in, from the whistle (s). */
export const BREAK_RISE_S = 3;
export const HALF_MENU_S = 3.1;
export const FULL_STORY_S = 2.4;
/** ...and at the end of a big one (a cup tie, a derby), which has a story of its own to tell before the award: a shorter look. */
export const FULL_BIG_S = 1.2;
/** The teams come back out and the camera comes down on to the kick off (s). */
export const RETURN_S = 2;
/** The high shot: how far back and how high it settles (m), its lens, and how slowly it turns after (rad/s). */
const HIGH_R = 66;
const HIGH_Y = 47;
const HIGH_FOV = 34;
const HIGH_DRIFT = 0.028;
const WALK_MS = 1.9;

/**
 * The end of a half as one shot: the men slow, turn and walk (off to the tunnel at half time; the winners to their
 * fans, the beaten side with heads down at full time) while the lens rises off the live picture and pulls away over the
 * ground, and goes on turning slowly over it for as long as the menu is up.
 */
export class HalfBreak {
  age = 0;
  private begun = false;
  private readonly x = new Float32Array(22);
  private readonly z = new Float32Array(22);
  private readonly v = new Float32Array(22);
  private readonly face = new Float32Array(22);
  private readonly run = new Float32Array(22);
  private readonly a0: number;

  constructor(readonly kind: 'half' | 'full', private readonly from: Readonly<SceneShot>, readonly leadSide: 0 | 1 | null) {
    this.a0 = Math.max(-0.42, Math.min(0.42, from.px / 90));
  }

  /** The drawn frame's hand (MatchView.frameHook). */
  apply(f: Float32Array, dt: number): void {
    if (!this.begun) {
      this.begun = true;
      for (let i = 0; i < 22; i++) {
        const o = i * PF;
        this.x[i] = f[o];
        this.z[i] = f[o + 1];
        this.face[i] = f[o + 3];
        this.v[i] = f[o + 7];
        this.run[i] = f[o + 6];
      }
    }
    const step = Math.max(0, Math.min(0.1, dt));
    for (let i = 0; i < 22; i++) {
      const o = i * PF;
      if (f[o + 4] === SENT_OFF_CODE) continue;
      // (On the floor at the whistle: he finishes that first, where the sim has him.)
      if (this.age < 0.9 && f[o + 4] !== STATE_CODE.move && f[o + 4] !== STATE_CODE.kick) {
        this.x[i] = f[o];
        this.z[i] = f[o + 1];
        this.v[i] = 0;
        continue;
      }
      const side = i < 11 ? 0 : 1;
      const wait = 0.15 + ((i * 5) % 7) * 0.09;
      const won = this.leadSide === null || this.leadSide === side;
      let gx: number;
      let gz: number;
      if (this.kind === 'half') {
        gx = (side === 0 ? -1.3 : 1.3) + (i % 2 ? 0.3 : -0.3);
        gz = TUNNEL_HIDE_Z + 0.6;
      } else {
        // Full time: each side towards its own end's supporters, no further than a few strides.
        gx = this.x[i] + (side === 0 ? -6 : 6);
        gz = this.z[i] + 1.5;
      }
      const dx = gx - this.x[i];
      const dz = gz - this.z[i];
      const d = Math.hypot(dx, dz);
      // (The winners stop where they are and turn to their fans; the beaten side trudges off a few strides.)
      const pace = this.kind === 'half' ? 1 : won ? 0 : 0.55;
      const walk = this.age < wait ? 0 : WALK_MS * (0.86 + ((i * 3) % 5) * 0.07) * pace;
      this.v[i] += Math.max(-5.5 * step, Math.min(2.6 * step, walk - this.v[i]));
      if (this.age >= wait) this.face[i] += wrap(Math.atan2(dz, dx) - this.face[i]) * (1 - Math.exp(-step * 3.4));
      const go = Math.min(this.v[i] * step, Math.max(0, d - 0.05) + (walk > 0 ? 0 : 1));
      this.x[i] += Math.cos(this.face[i]) * go;
      this.z[i] += Math.sin(this.face[i]) * go;
      this.run[i] = (this.run[i] + go / (STRIDE * 2)) % 1;
      const inside = this.kind === 'half' && this.z[i] > TUNNEL_HIDE_Z && Math.abs(this.x[i]) < 3.4;
      f[o] = this.x[i];
      // (Under the tunnel's roof he is in the passage, never drawn through the wall behind it.)
      f[o + 1] = inside ? HALF_W + 80 : this.z[i];
      f[o + 2] = 0;
      f[o + 3] = this.face[i];
      f[o + 5] = this.age + i * 0.31;
      f[o + 6] = this.run[i];
      f[o + 7] = this.v[i];
      f[o + 10] = f[o + 12] = f[o + 14] = 0;
      f[o + 4] = STATE_CODE.move;
      f[o + 8] = 0;
      if (this.kind === 'full' && this.age > wait + 0.25) {
        if (!won) f[o + 4] = STATE_CODE.dejected;
        else {
          f[o + 4] = STATE_CODE.celebrate;
          f[o + 13] = i % 3 === 0 ? 0 : 13;
          f[o + 7] = 0;
          f[o + 8] = 0.75;
        }
      } else if (won && this.age > wait + 0.6 && i % 3 === 0) {
        f[o + 4] = STATE_CODE.celebrate;
        f[o + 13] = SCENE_STYLE.walkTalk;
        f[o + 8] = 0.4;
      }
    }
  }

  /** The lens now: off the live picture as it was at the whistle, up and back, then turning over the ground. */
  shot(out: SceneShot): SceneShot {
    const k = smooth(smooth(this.age / BREAK_RISE_S) * 0.55 + smooth(this.age / (BREAK_RISE_S * 0.9)) * 0.45);
    const a = this.a0 + Math.max(0, this.age - 0.5) * HIGH_DRIFT;
    const s = this.from;
    out.px = s.px + (Math.sin(a) * HIGH_R - s.px) * k;
    out.py = s.py + (HIGH_Y - s.py) * k;
    out.pz = s.pz + (Math.cos(a) * HIGH_R - s.pz) * k;
    out.tx = s.tx * (1 - k);
    out.ty = s.ty * (1 - k);
    out.tz = s.tz + (7 - s.tz) * k;
    out.fov = s.fov + (HIGH_FOV - s.fov) * k;
    return out;
  }
}
