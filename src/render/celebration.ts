import type { CelebrationId, CelebrationLookId } from '../core/save';
import { clamp, wrapAngle } from '../core/math';
import { PF } from '../game/replay';
import { HALF_L, HALF_W, STRIDE } from '../sim/constants';
import { CELEB, PSTATE } from './characters';

/**
 * Goal choreography for the iconic celebrations (the owner: "more iconic like backflips or other team
 * celebrations"). The sim keeps running its own celebration (the scorer's sprint to the corner flag, the mob
 * chasing him); this rig takes over the DRAWN frame for the scoring side's outfield players while the goal
 * phase lasts, so the sim, its frames and the replays stay untouched. It moves the dancers itself (a small
 * kinematic mover), and writes their position, facing, state, the move's clock (stateT), its 0..1 progress or
 * bank (kickT) and the pose style (characters.CELEB) into the frame MatchView.apply is about to draw.
 *
 * Timeline (s from the goal): the camera stays wide for ~0.7 s, then cuts to the scorer; each signature moment
 * (the slide, the flip, the pile) lands after that cut, and `holdS` keeps the replay / kick-off off until it has.
 */

/** Who the rig moves: the scorer (role 0), the mob that joins in (1..4, by distance) and the rest (-1). */
interface Dancer {
  idx: number;
  role: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  facing: number;
  runPhase: number;
  speed: number;
  /** Pose style (characters.CELEB), the move's clock and its progress / bank. */
  style: number;
  t: number;
  prog: number;
  /** Per-move scratch: arrival flag, the jump's start clock, a stack slot (or pin, frog, carrier). */
  arrived: boolean;
  jumpT: number;
  slot: number;
  /** A pin or frog done with its part, now mobbing the scorer. */
  free: boolean;
}

export interface CelebCue {
  /** ...`apex`: the top of the backflip (the session hit-stops a couple of frames on it). */
  kind: 'spray' | 'whoosh' | 'land' | 'thud' | 'roar' | 'apex';
  x: number;
  z: number;
  /** Heading unit vector (a spray trails behind it). */
  ux: number;
  uz: number;
}

/** The AI picks one of these at random (the human's is chosen in the settings). */
export const AI_CELEBRATIONS: readonly CelebrationId[] = ['classic', 'knee', 'shush', 'plane'];

/** How long each celebration wants before the replay / kick-off (the classic keeps the session's defaults). */
const HOLD_S: Record<CelebrationLookId, number> = {
  classic: 0, knee: 3.4, shush: 3.4, plane: 3.3, robot: 3.3, backflip: 3.7, pile: 3.5,
  // Club Pass awards (meta/passAwards.ts).
  bowling: 4, leapfrog: 3.9, shoulders: 3.5,
};

const SPRINT = 8.6;
const JOG = 5.2;
const TO_CAMERA = Math.PI / 2;
/**
 * Backflip: two steps, a stop square to the lens (the cut to him at 0.7 s lands on a man settling, not one
 * already crouched), the wind-up crouch, take-off at 1.6 s, 0.7 s in the air (v0 6.3 m/s under 18 m/s^2:
 * 1.1 m apex, a hit-stop at the top), the landing. Filmed side-on from FLIP_RUN_S to the landing.
 */
const FLIP_RUN_S = 0.55;
const FLIP_SET_AT = 1.05;
const FLIP_JUMP_AT = 1.6;
const FLIP_AIR_S = 0.7;
const FLIP_V0 = 6.3;
const FLIP_G = 18;
const FLIP_LAND_S = 0.4;
/** Shush: the jog towards the stand, then he plants and the pose (held; the lens close on his face from SHUSH_CLOSE_AT). */
const SHUSH_JOG_S = 0.6;
const SHUSH_CLOSE_AT = 0.6;
/** Knee slide: the sprint's length before he drops, the slide's length. */
const SLIDE_AFTER_M = 4;
const SLIDE_S = 1.3;
/** Pile-on: the drop, each mate's leap onto the stack, a body's thickness in the stack. */
const PILE_DROP_AT = 0.55;
const PILE_DROP_S = 0.35;
const PILE_LEAP_S = 0.42;
const PILE_STEP = 0.31;
/**
 * Bowling strike: the run-up to the line, the wind-up crouch, the (unseen) ball's speed and where it leaves his
 * hand; the pins' triangle (the front pin BOWL_PIN0 m on from the line, rows BOWL_ROW apart, BOWL_SPREAD either
 * side of each other: clear of each other lying down too); a pin's fall, its time flat and getting up; how long
 * he holds the follow-through after the strike.
 */
const BOWL_RUN_M = 2.2;
const BOWL_WIND_S = 0.32;
const BOWL_V = 12;
const BOWL_BALL0 = 0.7;
const BOWL_PIN0 = 8;
const BOWL_ROW = 1;
const BOWL_SPREAD = 1.1;
const BOWL_FALL_S = 0.35;
const BOWL_DOWN_S = 0.45;
const BOWL_UP_S = 0.3;
const BOWL_HOLD_S = 0.3;
/** The six pins front first: row (0 front) and place across it (- right of the lane, + left). */
const PIN_ROW = [0, 1, 1, 2, 2, 2] as const;
const PIN_COL = [0, -1, 1, -2, 0, 2] as const;
/**
 * Leapfrog: up to FROG_N frogs FROG_GAP m apart; each vault takes off FROG_IN m short of a frog's hips and lands
 * where the next take-off is, VAULT_H m high at the top (upright, arms out: a body laid out flat clips the
 * frog's big head), in VAULT_S. The frogs squat sunk FROG_SINK m (the legs fold away into the grass), low
 * enough to clear.
 */
const FROG_N = 4;
const FROG_GAP = 2.8;
const FROG_IN = 0.75;
const VAULT_H = 1.8;
const VAULT_S = 0.6;
const FROG_SINK = 0.22;
/** Shoulder high: the lift's length, his height up there, his carriers either side of him, their walking pace. */
const LIFT_S = 0.45;
const SHOULDER_Y = 1;
const CARRY_GAP = 0.78;
const CARRY_V = 1.3;
/** The celebrate camera aims this many seconds of the scorer's drawn velocity ahead of him (cameraRig.ts). */
const CAM_LEAD_S = 0.35;

export class CelebrationRig {
  id: CelebrationLookId = 'classic';
  active = false;
  hero = -1;
  /** Seconds the replay (or the kick-off) waits for this celebration's moment (0: the session's defaults). */
  holdS = 0;
  /** The scorer's drawn velocity (the celebrate camera leads him by it). */
  heroVx = 0;
  heroVz = 0;
  onCue: ((c: CelebCue) => void) | null = null;
  /**
   * Which way the celebrate camera should treat as the scorer's "front" (CamFocus.groupFacing) while a move
   * wants a particular angle: the backflip is filmed in profile, from the main-stand side. Undefined: the
   * camera's own choice.
   */
  camFacing: number | undefined = undefined;
  /**
   * A move filmed from its own angle (CamFocus.lockAngle: the azimuth from the scorer to the lens, taken
   * exactly): the backflip side-on, the shush's close-up (camClose: head and shoulders). Undefined: free.
   */
  camLock: number | undefined = undefined;
  camClose = false;
  private dancers: Dancer[] = [];
  /** The backflip's lens side (perpendicular to the flip, on the pitch side of him), and its apex cue. */
  private side = 0;
  private apexed = false;
  private t = 0;
  /** The scorer's opening heading (towards the pitch from the goal he scored at) and its unit vector. */
  private dir = 0;
  private ux = 1;
  private uz = 0;
  /** Where he started, and the walk's end for the shush / the stack's centre for the pile. */
  private sx = 0;
  private sz = 0;
  private tx = 0;
  private tz = 0;
  private slideAt = -1;
  private landed = 0;
  private camX = 0;
  private camZ = 60;
  /** The robot row: its facing (towards the lens as the row formed), NaN until then. */
  private rowFace = NaN;
  /** The aeroplane's flight path (x, z, t) for the line behind him. */
  private trail: number[] = [];
  private cue: CelebCue = { kind: 'spray', x: 0, z: 0, ux: 1, uz: 0 };
  /** The award moves: the pins' / frogs' spots (x, z pairs) and how many mates fill them (carriers: 2 or none). */
  private spots = new Float32Array(12);
  private pins = 0;
  /** Bowling: the wind-up's start; shoulders: the lift's (-1 until then). Cues sent (bits: release, strike). */
  private windAt = -1;
  private cued = 0;
  /** Leapfrog: the vault under way (-1 before the first) and its start, and the final landing (-1 until then). */
  private vaultK = -1;
  private vaultAt = 0;
  private landAt = -1;
  /** Where a locked lens aims instead of at the scorer (NaN: at him): the lane's middle, the frogs ahead of him. */
  private aimX = NaN;
  private aimZ = NaN;
  /** Which side of the move's line the lens films from (+1 its left), and a landscape screen (the lane fits). */
  private lensSign = 1;
  private wide = true;

  /**
   * Take over the scoring side's celebrating outfield players (the scorer first in `cast`, or `hero` names
   * him). `goalSign` is the end he scored at (sign of x). The sim positions are the starting ones.
   */
  begin(
    id: CelebrationLookId, hero: number,
    cast: { idx: number; x: number; z: number; facing: number; vx: number; vz: number; runPhase: number }[],
    goalSign: number,
  ): void {
    this.end();
    const h = cast.find((c) => c.idx === hero);
    if (!h || id === 'classic') return;
    this.id = id;
    this.hero = hero;
    this.active = true;
    this.holdS = HOLD_S[id];
    this.t = 0;
    this.landed = 0;
    this.slideAt = -1;
    this.rowFace = NaN;
    this.trail.length = 0;
    this.sx = h.x;
    this.sz = h.z;
    // Away from the goal he scored at, turned a third of the way towards the camera side so the moves read
    // three-quarter on; the aeroplane and the shush pick their own way.
    const sign = goalSign >= 0 ? 1 : -1;
    this.dir = sign > 0 ? Math.PI - 0.5 : 0.5;
    if (id === 'shush') {
      // The nearest stand: the byline behind the goal he scored at, unless a touchline is nearer.
      const dz = HALF_W - Math.abs(h.z);
      const dxEnd = HALF_L - Math.abs(h.x);
      // (He stops ~5 m short of the line: room for the lens to get in front of him inside the boards.)
      if (dxEnd <= dz) {
        this.tx = sign * (HALF_L - 5);
        this.tz = clamp(h.z, -HALF_W + 6, HALF_W - 6);
      } else {
        this.tx = clamp(h.x, -HALF_L + 8, HALF_L - 8);
        this.tz = Math.sign(h.z || 1) * (HALF_W - 5);
      }
      this.dir = Math.atan2(this.tz - h.z, this.tx - h.x);
    }
    if (id === 'backflip') {
      // Along the pitch, away from the goal; the lens square to the flip on whichever side keeps it on the
      // pitch (he is usually near a touchline, running for the corner flag).
      this.dir = sign > 0 ? Math.PI : 0;
      const c1 = this.dir + Math.PI / 2;
      const c2 = this.dir - Math.PI / 2;
      this.side = Math.abs(h.z + Math.sin(c1) * 9) < Math.abs(h.z + Math.sin(c2) * 9) ? c1 : c2;
    }
    if (id === 'bowling' || id === 'leapfrog') {
      // A straight run with room for it (the lane, the line of frogs), turned in off the boards if need be; the
      // lens side-on to its middle, on whichever side keeps it on the pitch.
      const len = id === 'bowling' ? BOWL_RUN_M + BOWL_PIN0 + 2 * BOWL_ROW + 1.5 : FROG_GAP * FROG_N + FROG_GAP - FROG_IN;
      this.fitLane(len, id === 'bowling' ? 2 * BOWL_SPREAD + 1 : 1);
      const mx = h.x + Math.cos(this.dir) * len * 0.45;
      const mz = h.z + Math.sin(this.dir) * len * 0.45;
      const c1 = this.dir + Math.PI / 2;
      const c2 = this.dir - Math.PI / 2;
      const off = (c: number) => Math.max(Math.abs(mx + Math.cos(c) * 10) / HALF_L, Math.abs(mz + Math.sin(c) * 10) / HALF_W);
      // Where both keep the lens on the pitch, the side with fewer of his team-mates on it: the pins and the
      // frogs run in to the line from wherever they are, and one coming from the lens side runs across the shot.
      const near = (c: number): number => {
        let k = 0;
        for (const p of cast) if (p.idx !== hero && (p.x - mx) * Math.cos(c) + (p.z - mz) * Math.sin(c) > 0) k++;
        return k;
      };
      this.side = off(c1) < 1 && off(c2) < 1 ? (near(c1) <= near(c2) ? c1 : c2) : off(c1) <= off(c2) ? c1 : c2;
      this.lensSign = this.side === c1 ? 1 : -1;
    }
    this.wide = typeof window === 'undefined' || window.innerWidth >= window.innerHeight;
    this.apexed = false;
    this.ux = Math.cos(this.dir);
    this.uz = Math.sin(this.dir);
    const byDist = [...cast].filter((c) => c.idx !== hero).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
    const mk = (c: typeof h, role: number): Dancer => ({
      idx: c.idx, role, x: c.x, z: c.z, y: 0, vx: c.vx, vz: c.vz, facing: c.facing, runPhase: c.runPhase,
      speed: Math.hypot(c.vx, c.vz), style: CELEB.armsUp, t: 0, prog: 0, arrived: false, jumpT: -1, slot: -1, free: false,
    });
    this.dancers = [mk(h, 0), ...byDist.map((c, i) => mk(c, i < 4 ? i + 1 : -1))];
    this.pins = 0;
    this.windAt = -1;
    this.cued = 0;
    this.vaultK = -1;
    this.landAt = -1;
    this.aimX = this.aimZ = NaN;
    if (id === 'bowling' || id === 'leapfrog' || id === 'shoulders') this.castSpots(id);
  }

  end(): void {
    this.active = false;
    this.hero = -1;
    this.holdS = 0;
    this.heroVx = this.heroVz = 0;
    this.camFacing = undefined;
    this.camLock = undefined;
    this.camClose = false;
    this.aimX = this.aimZ = NaN;
    this.dancers = [];
  }

  /**
   * Step the choreography by `dt` and write the dancers into the frame about to be drawn. (camX, camZ): where
   * the lens was last frame, for the moves that line up square to it.
   */
  apply(f: Float32Array, dt: number, camX = 0, camZ = 60): void {
    if (!this.active) return;
    this.camX = camX;
    this.camZ = camZ;
    // The sim has moved on (kick-off, half time): nothing left to override.
    if (f[this.hero * PF + 4] !== PSTATE.celebrate) {
      this.end();
      return;
    }
    if (dt > 0) {
      this.t += dt;
      switch (this.id) {
        case 'knee': this.knee(dt); break;
        case 'shush': this.shush(dt); break;
        case 'plane': this.plane(dt); break;
        case 'robot': this.robot(dt); break;
        case 'backflip': this.backflip(dt); break;
        case 'pile': this.pile(dt); break;
        case 'bowling': this.bowling(dt); break;
        case 'leapfrog': this.leapfrog(dt); break;
        case 'shoulders': this.shoulders(dt); break;
        default: break;
      }
      this.separate();
    }
    const h = this.dancers[0];
    this.heroVx = h.vx;
    this.heroVz = h.vz;
    if (!Number.isNaN(this.aimX)) {
      // A locked lens wanted on something besides the scorer (the lane's middle, the frogs ahead): lead it there.
      this.heroVx = (this.aimX - h.x) / CAM_LEAD_S;
      this.heroVz = (this.aimZ - h.z) / CAM_LEAD_S;
    }
    for (const d of this.dancers) {
      const o = d.idx * PF;
      f[o] = d.x;
      f[o + 1] = d.z;
      f[o + 2] = d.y;
      f[o + 3] = d.facing;
      f[o + 4] = PSTATE.celebrate;
      f[o + 5] = d.t;
      f[o + 6] = d.runPhase;
      f[o + 7] = d.speed;
      f[o + 8] = d.prog;
      f[o + 10] = 0;
      f[o + 12] = 0;
      f[o + 13] = d.style;
      f[o + 14] = 0;
    }
  }

  // ---------------------------------------------------------------- the moves

  /** Sprint SLIDE_AFTER_M, then a knee slide that dies over SLIDE_S with the arms going up; the mob piles round. */
  private knee(dt: number): void {
    const h = this.dancers[0];
    if (this.slideAt < 0) {
      this.run(h, h.x + this.ux * 40, h.z + this.uz * 40, SPRINT, dt);
      h.style = CELEB.armsUp;
      h.prog = 0;
      h.t = this.t;
      if (Math.hypot(h.x - this.sx, h.z - this.sz) >= SLIDE_AFTER_M || this.t > 1.1) {
        this.slideAt = this.t;
        h.facing = this.dir;
      }
    } else {
      const st = this.t - this.slideAt;
      const u = clamp(st / SLIDE_S, 0, 1);
      const v = 7.2 * (1 - u) * (1 - u);
      h.vx = this.ux * v;
      h.vz = this.uz * v;
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.speed = v;
      h.facing = this.dir;
      h.style = CELEB.knee;
      h.t = st;
      h.prog = st / SLIDE_S; // past 1: the arms rise
      if (u < 0.85 && v > 0.8 && this.onCue) this.emit('spray', h.x, h.z);
    }
    const settled = this.slideAt >= 0 && this.t - this.slideAt > SLIDE_S * 0.7;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.role > 0) this.mob(d, h, settled, 1.3, dt);
      else this.hangBack(d, h, 5, CELEB.clap, dt);
    }
  }

  /**
   * A jog towards the nearest stand, then he plants and shushes it: one arm thrown straight up, the finger to
   * the lips, leaning right into the lens, which is close on his face (camLock + camClose, from the cut to
   * him) with the stand-facing pitch behind; held until the kick-off. The others hang back and clap.
   */
  private shush(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    if (t < SHUSH_JOG_S) {
      this.run(h, this.tx, this.tz, JOG, dt, 1.5);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
    } else {
      // Planted, facing the stand; the lean (kickT) builds over 0.4 s as he stops, then breathes.
      this.run(h, h.x, h.z, 0, dt, 0, this.dir);
      const st = t - SHUSH_JOG_S;
      h.style = CELEB.shush;
      h.t = st;
      h.prog = clamp(st / 0.4, 0, 1) * (0.86 + 0.14 * Math.sin(st * 2.4));
    }
    // The lens ahead of him (between him and the stand), on his face, from the cut to him.
    const close = t >= SHUSH_CLOSE_AT;
    this.camLock = close ? this.dir : undefined;
    this.camClose = close;
    this.camFacing = undefined;
    // The mob trails 7 m behind him, spread across his path (outside the celebrate camera's bunch radius: the
    // shot is the scorer alone, shushing the stand, his team-mates applauding in the background); the rest
    // further back still.
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      const back = d.role > 0 ? 7 : 9.5;
      const across = d.role > 0 ? (d.role - 2.5) * 1.3 : (d.idx % 5 - 2) * 1.6;
      const tx = h.x - this.ux * back - this.uz * across;
      const tz = h.z - this.uz * back + this.ux * across;
      const there = this.run(d, tx, tz, d.role > 0 ? JOG : 4, dt, 0.5, Math.atan2(h.z - d.z, h.x - d.x));
      d.style = CELEB.clap;
      d.t = this.t;
      d.prog = 0;
      d.arrived = there;
    }
  }

  /** Arms out, a wide S of an arc banking one way then the other; the mob falls in behind him in a line. */
  private plane(dt: number): void {
    const h = this.dancers[0];
    const w0 = 0.9 * -(Math.sign(this.sx) || 1);
    const w = w0 * Math.cos(this.t * 0.9);
    let heading = h.facing + w * dt;
    // Never into the boards: steer back towards the middle.
    if (Math.abs(h.x) > HALF_L - 4 || Math.abs(h.z) > HALF_W - 4) heading += wrapAngle(Math.atan2(-h.z, -h.x) - heading) * Math.min(1, dt * 5);
    const v = Math.min(6.8, h.speed + 14 * dt);
    h.facing = wrapAngle(heading);
    h.vx = Math.cos(h.facing) * v;
    h.vz = Math.sin(h.facing) * v;
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    h.speed = v;
    h.runPhase = (h.runPhase + (v * dt) / (STRIDE * 2)) % 1;
    h.style = CELEB.plane;
    h.t = this.t;
    // Bank into the turn (right positive), a wobble on top.
    h.prog = clamp((w / 0.9) * 0.8 + Math.sin(this.t * 3.1) * 0.12, -1, 1);
    this.trail.push(h.x, h.z, this.t);
    if (this.trail.length > 3 * 400) this.trail.splice(0, 3);
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.role > 0) {
        // Follow the path he flew d.role * 0.5 s ago, once caught up.
        const want = this.t - d.role * 0.5;
        let tx = this.sx;
        let tz = this.sz;
        for (let k = this.trail.length - 3; k >= 0; k -= 3) {
          if (this.trail[k + 2] <= want) {
            tx = this.trail[k];
            tz = this.trail[k + 1];
            break;
          }
        }
        const near = Math.hypot(tx - d.x, tz - d.z) < 1.6;
        this.run(d, tx, tz, near ? 6.8 : SPRINT, dt, 0.15);
        if (near) d.arrived = true;
        d.style = d.arrived ? CELEB.plane : CELEB.armsUp;
        d.prog = d.arrived ? h.prog * 0.85 : 0;
        d.t = this.t;
      } else this.hangBack(d, h, 7, CELEB.clap, dt);
    }
  }

  /**
   * Two steps, a stop facing the lens, then the robot; the mob lines up beside him, square to the lens as it
   * was when the row formed, and copies a beat behind.
   */
  private robot(dt: number): void {
    const h = this.dancers[0];
    const hx = this.sx + this.ux * 2.5;
    const hz = this.sz + this.uz * 2.5;
    // The lens has cut to the celebration by 0.7 s: from then the row faces wherever it is.
    if (Number.isNaN(this.rowFace) && this.t > 0.75) this.rowFace = Math.atan2(this.camZ - hz, this.camX - hx);
    const face = Number.isNaN(this.rowFace) ? TO_CAMERA : this.rowFace;
    const there = this.run(h, hx, hz, JOG, dt, 0.4, face);
    const on = this.t > 0.8 && there;
    this.camFacing = on ? face : undefined;
    h.style = on ? CELEB.robot : CELEB.armsUp;
    h.t = on ? this.t - 0.8 : this.t;
    h.prog = 0;
    const ax = Math.cos(face + Math.PI / 2);
    const az = Math.sin(face + Math.PI / 2);
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.role > 0) {
        const side = d.role % 2 ? -1 : 1;
        const gap = 1.45 * Math.ceil(d.role / 2) * side;
        // A row across the lens's view, the scorer in the middle.
        const at = this.run(d, hx + ax * gap, hz + az * gap, SPRINT, dt, 0.3, face);
        const go = at && this.t > 0.8;
        d.style = go ? CELEB.robot : CELEB.armsUp;
        d.t = go ? this.t - 0.8 - d.role * 0.25 : this.t;
        d.prog = 0;
      } else this.hangBack(d, h, 5.5, CELEB.clap, dt);
    }
  }

  /**
   * Two steps, a stop, a wind-up crouch, the flip (whoosh, a hit-stop at the apex), a stuck landing (dust),
   * then arms up to the lens. Filmed side-on (camLock) from the stop to the landing, the scorer alone in frame.
   */
  private backflip(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const side = this.side;
    this.camLock = t >= FLIP_RUN_S && t < FLIP_JUMP_AT + FLIP_AIR_S + FLIP_LAND_S ? side : undefined;
    this.camFacing = undefined;
    if (t < FLIP_RUN_S) {
      this.run(h, h.x + this.ux * 30, h.z + this.uz * 30, 4.6, dt);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
    } else if (t < FLIP_SET_AT) {
      // Pulls up, square to the lens, arms up: the cut to him lands on this.
      this.run(h, h.x, h.z, 0, dt, 0, this.dir);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
      h.y = 0;
    } else if (t < FLIP_JUMP_AT) {
      // The wind-up crouch (the crouch pose reads prog 1 as standing, 0 as deep).
      this.run(h, h.x, h.z, 0, dt, 0, this.dir);
      const u = (t - FLIP_SET_AT) / (FLIP_JUMP_AT - FLIP_SET_AT);
      h.style = CELEB.crouch;
      h.prog = 1 - 0.8 * u * u;
      h.t = t - FLIP_SET_AT;
      h.y = 0;
    } else if (t < FLIP_JUMP_AT + FLIP_AIR_S) {
      const tau = t - FLIP_JUMP_AT;
      if (h.jumpT < 0) {
        h.jumpT = t;
        this.emit('whoosh', h.x, h.z);
      }
      if (!this.apexed && tau >= FLIP_AIR_S * 0.5) {
        this.apexed = true;
        this.emit('apex', h.x, h.z);
      }
      h.y = Math.max(0, FLIP_V0 * tau - 0.5 * FLIP_G * tau * tau);
      // A backflip travels a little backwards.
      h.vx = -this.ux * 0.7;
      h.vz = -this.uz * 0.7;
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.speed = 0;
      h.facing = this.dir;
      h.style = CELEB.flip;
      h.prog = tau / FLIP_AIR_S;
      h.t = tau;
    } else if (t < FLIP_JUMP_AT + FLIP_AIR_S + FLIP_LAND_S) {
      if (this.landed === 0) {
        this.landed = 1;
        this.emit('land', h.x, h.z);
      }
      h.y = 0;
      h.vx = h.vz = 0;
      h.speed = 0;
      h.style = CELEB.crouch;
      h.prog = (t - FLIP_JUMP_AT - FLIP_AIR_S) / FLIP_LAND_S;
      h.t = t - FLIP_JUMP_AT - FLIP_AIR_S;
    } else {
      // Up out of the landing and round to the lens that filmed it, arms up.
      this.run(h, h.x, h.z, 0, dt, 0, side);
      h.y = 0;
      h.style = CELEB.armsUp;
      h.prog = 0;
      h.t = t;
    }
    const done = t > FLIP_JUMP_AT + FLIP_AIR_S + FLIP_LAND_S;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      // The mob keeps well clear (a line 3.8 m beyond him from the lens, cheering) until he has landed, then
      // piles round; the rest hang back on the far side too.
      if (d.role > 0) this.mob(d, h, done, 1.3, dt, 3.8, 0.75, side + Math.PI);
      else this.hangBack(d, h, 5.5, CELEB.clap, dt, done ? undefined : side);
    }
  }

  /** He drops flat; the mob runs in and leaps on, stacked and turned every which way, bouncing; the rest hop round. */
  private pile(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    if (t < PILE_DROP_AT) {
      this.run(h, h.x + this.ux * 30, h.z + this.uz * 30, 5, dt);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
      this.tx = h.x;
      this.tz = h.z;
    } else {
      h.vx = h.vz = 0;
      h.speed = 0;
      h.style = CELEB.flat;
      h.t = t - PILE_DROP_AT;
      h.prog = clamp(h.t / PILE_DROP_S, 0, 1);
      h.y = 0;
      if (h.prog >= 1 && this.landed === 0 && h.jumpT < 0) {
        h.jumpT = t;
        this.emit('thud', h.x, h.z);
      }
    }
    const open = t > PILE_DROP_AT + PILE_DROP_S * 0.6;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.role < 0) {
        this.hangBack(d, h, 2.6, CELEB.armsUp, dt);
        continue;
      }
      if (d.slot >= 0) {
        // On the stack: a small bounce that dies away.
        const age = t - d.jumpT - PILE_LEAP_S;
        d.y = PILE_STEP * (d.slot + 1) + Math.abs(Math.sin(age * 7 + d.slot)) * 0.06 * Math.max(0, 1 - age * 0.5);
        d.speed = 0;
        d.style = CELEB.dive;
        d.prog = 1;
        d.t = age;
        continue;
      }
      if (d.jumpT >= 0) {
        // Leaping on: an arc from the take-off point onto the stack.
        const u = clamp((t - d.jumpT) / PILE_LEAP_S, 0, 1);
        const slot = this.landed;
        const top = PILE_STEP * (slot + 1);
        const ang = d.facing;
        const lx = this.tx - Math.cos(ang) * 0.35;
        const lz = this.tz - Math.sin(ang) * 0.35;
        d.x = d.vx + (lx - d.vx) * u; // (vx / vz hold the take-off point while airborne)
        d.z = d.vz + (lz - d.vz) * u;
        d.y = top * u + Math.sin(Math.PI * u) * 0.55;
        d.speed = 0;
        d.style = CELEB.dive;
        d.prog = u;
        d.t = t - d.jumpT;
        if (u >= 1) {
          d.slot = slot;
          this.landed++;
          this.emit('thud', this.tx, this.tz);
          if (slot === 0) this.emit('roar', this.tx, this.tz);
        }
        continue;
      }
      // Running in (staggered: the nearer ones first).
      const there = this.run(d, this.tx, this.tz, SPRINT, dt, 1.7);
      d.style = CELEB.armsUp;
      d.t = t;
      d.prog = 0;
      if (there && open && t > 0.9 + d.role * 0.12) {
        d.facing = Math.atan2(this.tz - d.z, this.tx - d.x);
        d.jumpT = t;
        d.vx = d.x;
        d.vz = d.z;
      }
    }
  }

  // ---------------------------------------------------------------- Club Pass awards (meta/passAwards.ts)

  /**
   * BOWLING STRIKE: a jog to the line, the wind-up crouch, the release held low in the follow-through while the
   * (unseen) ball skims down the lane in a streak of turf; the mates stood as pins in a triangle 8 to 10 m on go
   * down one after another, front pin first; he leaps for joy, they get up and mob him. Filmed side-on from just
   * behind his shoulder (camLock), the lens on the lane's middle so the bowler and the pins share the frame (on a
   * portrait screen, which can't fit both, it follows the ball down to the pins and back).
   */
  private bowling(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const ux = this.ux;
    const uz = this.uz;
    const rx = this.sx + ux * BOWL_RUN_M;
    const rz = this.sz + uz * BOWL_RUN_M;
    const sp = this.spots;
    let ready = true;
    for (const d of this.dancers) if (d.slot >= 0 && !d.arrived) ready = false;
    if (this.windAt < 0) {
      const there = this.run(h, rx, rz, JOG, dt, 0.25, this.dir);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
      if (there && t > 0.5 && (ready || t > 1.25)) this.windAt = t;
    }
    const rel = this.windAt < 0 ? Infinity : this.windAt + BOWL_WIND_S;
    const hit = rel + (BOWL_PIN0 - BOWL_BALL0) / BOWL_V;
    if (this.windAt >= 0) {
      const held = t < hit + BOWL_HOLD_S;
      this.run(h, h.x, h.z, 0, dt, 0, held ? this.dir : Math.atan2(this.camZ - h.z, this.camX - h.x));
      h.y = 0;
      if (t < rel) {
        // The wind-up: down into a deep crouch, arms swung back.
        const u = (t - this.windAt) / BOWL_WIND_S;
        h.style = CELEB.crouch;
        h.prog = 1 - 0.8 * u * u;
        h.t = t - this.windAt;
      } else if (held) {
        // Let go: the follow-through, laid forward low with the arms reaching after it, held while it runs.
        if (!(this.cued & 1)) {
          this.cued |= 1;
          this.emit('whoosh', h.x, h.z);
        }
        h.style = CELEB.dive;
        h.prog = 0;
        h.t = t - rel;
      } else {
        // A strike: up, round to the lens and leaping, arms high.
        h.style = CELEB.armsUp;
        h.prog = 0;
        h.t = t;
      }
    }
    // The ball: a streak of turf down the lane (the session sprays dust and grass on the cue), then the strike.
    const bu = BOWL_BALL0 + (t - rel) * BOWL_V;
    if (t >= rel && bu < BOWL_PIN0 + 2 * BOWL_ROW + 1.2) this.emit('spray', rx + ux * bu, rz + uz * bu);
    if (t >= hit && !(this.cued & 2)) {
      this.cued |= 2;
      this.emit('roar', rx + ux * BOWL_PIN0, rz + uz * BOWL_PIN0);
    }
    let freeAt = 0;
    let j = 0;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.slot >= 0) {
        const k = d.slot;
        const fall = hit + PIN_ROW[k] * 0.09 + Math.abs(PIN_COL[k]) * 0.04;
        const up = fall + BOWL_FALL_S + BOWL_DOWN_S;
        freeAt = Math.max(freeAt, up + BOWL_UP_S);
        if (t < fall) {
          // To the spot, then stood straight facing him, arms at the sides (the crouch pose stood up): a pin.
          if (this.run(d, sp[2 * k], sp[2 * k + 1], SPRINT, dt, 0.15, this.dir + Math.PI)) d.arrived = true;
          d.style = d.arrived ? CELEB.crouch : CELEB.armsUp;
          d.prog = 1;
          d.t = t;
        } else if (t < up + BOWL_UP_S) {
          // Down flat on his back (away from the ball, the outside pins a little outwards), then up again.
          if (d.jumpT < 0) {
            d.jumpT = t;
            d.facing = this.dir + Math.PI + PIN_COL[k] * 0.14;
            d.vx = d.vz = 0;
            d.speed = 0;
          }
          d.style = CELEB.flat;
          d.t = t - fall;
          d.prog = t < up ? clamp((t - fall) / BOWL_FALL_S, 0, 1) : 1 - clamp((t - up) / BOWL_UP_S, 0, 1);
          if (d.prog >= 1 && d.arrived) {
            d.arrived = false;
            this.emit('thud', d.x, d.z);
          }
        } else {
          d.slot = -1;
          d.jumpT = -1;
          d.free = true;
        }
        continue;
      }
      if (d.free) {
        this.mob(d, h, true, 1.3, dt);
        continue;
      }
      // The rest: behind the bowler on the far side from the lens, applauding.
      const a = this.dir + Math.PI + this.lensSign * (0.5 + 0.3 * j);
      const r = 4 + (j % 2) * 0.9;
      j++;
      const tx = clamp(rx + Math.cos(a) * r, -HALF_L + 1, HALF_L - 1);
      const tz = clamp(rz + Math.sin(a) * r, -HALF_W + 1, HALF_W - 1);
      this.run(d, tx, tz, JOG, dt, 0.5, Math.atan2(h.z - d.z, h.x - d.x));
      d.style = CELEB.clap;
      d.t = t;
      d.prog = 0;
    }
    const lockEnd = this.pins > 0 ? freeAt : hit + 1.2;
    const lock = t >= 0.5 && t < lockEnd;
    this.camLock = lock ? this.side + this.lensSign * 0.45 : undefined;
    this.camFacing = undefined;
    const along = !lock ? -1 : this.wide ? 4.6 : t < rel || t > hit + 0.9 ? -1 : Math.min(bu, BOWL_PIN0 + BOWL_ROW);
    if (along < 0) this.aimX = this.aimZ = NaN;
    else {
      this.aimX = rx + ux * along;
      this.aimZ = rz + uz * along;
    }
  }

  /**
   * LEAPFROG: the mob squats low in a line ahead of him (the crouch, sunk so the legs fold into the grass), backs
   * to him; he springs over each in turn, upright with his arms out like wings and his legs split (the
   * aeroplane's pose), sticks the landing and throws his arms up; the frogs stand, then mob him. Filmed side-on
   * (camLock), the lens leading him down the line.
   */
  private leapfrog(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const ux = this.ux;
    const uz = this.uz;
    const sp = this.spots;
    const n = Math.max(1, this.pins);
    // Take-off FROG_IN m short of frog 0; each landing is the next take-off.
    const ox = this.sx + ux * (FROG_GAP - FROG_IN);
    const oz = this.sz + uz * (FROG_GAP - FROG_IN);
    if (this.vaultK < 0) {
      const there = this.run(h, ox, oz, JOG, dt, 0.2, this.dir);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
      h.y = 0;
      if (there && t > 0.55 && (this.frogReady(0) || t > 1.3)) this.vault(0, h);
    } else if (this.vaultK < n) {
      const k = this.vaultK;
      const u = (t - this.vaultAt) / VAULT_S;
      if (u < 1) {
        const at = (k + u) * FROG_GAP;
        h.x = ox + ux * at;
        h.z = oz + uz * at;
        h.vx = (ux * FROG_GAP) / VAULT_S;
        h.vz = (uz * FROG_GAP) / VAULT_S;
        h.y = VAULT_H * Math.sin(Math.PI * u);
        // (The aeroplane runs his legs: held at the stride's widest, the split of a leap.)
        h.speed = 5;
        h.runPhase = 0.25;
        h.facing = this.dir;
        h.style = CELEB.plane;
        h.prog = Math.sin(Math.PI * u) * (k % 2 ? 0.3 : -0.3);
        h.t = t;
      } else {
        // Down between two frogs: straight on over the next once he is set (a squat until then), or the end.
        const at = (k + 1) * FROG_GAP;
        h.x = ox + ux * at;
        h.z = oz + uz * at;
        h.y = 0;
        h.vx = h.vz = 0;
        h.speed = 0;
        h.style = CELEB.crouch;
        h.prog = 0.55;
        h.t = 0;
        if (k + 1 >= n) {
          this.vaultK = n;
          this.landAt = t;
          h.jumpT = -1;
          this.emit('land', h.x, h.z);
        } else if (this.frogReady(k + 1) || t - this.vaultAt - VAULT_S > 0.5) this.vault(k + 1, h);
      }
    } else {
      // Landed: up out of the squat, then round to the lens, arms up.
      const st = t - this.landAt;
      this.run(h, h.x, h.z, 0, dt, 0, st < 0.35 ? this.dir : Math.atan2(this.camZ - h.z, this.camX - h.x));
      h.y = 0;
      h.style = st < 0.35 ? CELEB.crouch : CELEB.armsUp;
      h.prog = st < 0.35 ? 0.55 + (0.45 * st) / 0.35 : 0;
      h.t = st;
    }
    let j = 0;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.slot >= 0) {
        const k = d.slot;
        const over = this.vaultK > k || (this.vaultK === k && t - this.vaultAt > VAULT_S * 0.8);
        if (!over) {
          if (this.run(d, sp[2 * k], sp[2 * k + 1], SPRINT, dt, 0.15, this.dir)) d.arrived = true;
          if (d.arrived) {
            d.style = CELEB.crouch;
            d.prog = Math.max(0, d.prog - dt * 4);
          } else {
            d.style = CELEB.armsUp;
            d.prog = 1;
          }
        } else if (this.landAt >= 0 && t > this.landAt + 0.2) {
          d.slot = -1;
          d.free = true;
        } else {
          // Up again once he is over, turning to watch him go.
          this.run(d, d.x, d.z, 0, dt, 0, Math.atan2(h.z - d.z, h.x - d.x));
          d.style = CELEB.crouch;
          d.prog = Math.min(1, d.prog + dt * 3.5);
        }
        d.y = d.style === CELEB.crouch ? -FROG_SINK * (1 - d.prog) : 0;
        d.t = t;
        continue;
      }
      d.y = 0;
      if (d.free) this.mob(d, h, true, 1.3, dt);
      else {
        // The rest: watching from across the line (behind the frogs from the lens), spread along it, clapping.
        const along = 2 + 2.6 * j;
        const tx = clamp(this.sx + ux * along + uz * this.lensSign * 4.2, -HALF_L + 1, HALF_L - 1);
        const tz = clamp(this.sz + uz * along - ux * this.lensSign * 4.2, -HALF_W + 1, HALF_W - 1);
        j++;
        this.run(d, tx, tz, JOG, dt, 0.5, Math.atan2(h.z - d.z, h.x - d.x));
        d.style = CELEB.clap;
        d.t = t;
        d.prog = 0;
      }
    }
    const lock = t >= 0.5 && (this.landAt < 0 || t < this.landAt + 0.6);
    this.camLock = lock ? this.side : undefined;
    this.camFacing = undefined;
    if (lock) {
      this.aimX = h.x + ux * 1.6;
      this.aimZ = h.z + uz * 1.6;
    } else this.aimX = this.aimZ = NaN;
  }

  /** Over frog k: the take-off (he is airborne, out of the shoving, until the last landing). */
  private vault(k: number, h: Dancer): void {
    this.vaultK = k;
    this.vaultAt = this.t;
    h.jumpT = this.t;
    this.emit('whoosh', h.x, h.z);
  }

  /** Frog k is down in his squat (or there is no frog k: nothing to wait for). */
  private frogReady(k: number): boolean {
    for (const d of this.dancers) if (d.slot === k) return d.arrived && d.prog < 0.25;
    return true;
  }

  /**
   * SHOULDER HIGH: two steps and a stop; his two nearest mates run in either side of him and hoist him up level
   * with their shoulders, both his arms thrown high (the trophy lift); they carry him slowly at the lens, arms up
   * holding him there, while the rest applaud behind. (Without two mates near enough he celebrates arms up.)
   */
  private shoulders(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const qx = clamp(this.sx + this.ux * 1.8, -HALF_L + 2, HALF_L - 2);
    const qz = clamp(this.sz + this.uz * 1.8, -HALF_W + 2, HALF_W - 2);
    // The lens's bearing once the cut to him has come: they face it and walk at it (lensFor: from the side
    // the others are not on, so nobody crosses the shot on the way round behind).
    if (Number.isNaN(this.rowFace) && t > 0.75) this.rowFace = this.lensFor(h);
    const face = Number.isNaN(this.rowFace) ? Math.atan2(this.camZ - h.z, this.camX - h.x) : this.rowFace;
    const ax = Math.cos(face + Math.PI / 2);
    const az = Math.sin(face + Math.PI / 2);
    let ready = this.pins >= 2;
    for (const d of this.dancers) if (d.slot >= 0 && !d.arrived) ready = false;
    if (this.windAt < 0 && ready && t > 0.8) this.windAt = t;
    const lift = this.windAt < 0 ? 0 : clamp((t - this.windAt) / LIFT_S, 0, 1);
    if (this.windAt < 0) {
      this.run(h, qx, qz, JOG, dt, 0.3, face);
      h.style = CELEB.armsUp;
      h.t = t;
      h.prog = 0;
      h.y = 0;
    } else {
      // Hoisted (out of the shoving from here), then carried: walking at the lens while the way is clear.
      h.jumpT = this.windAt;
      const v = lift >= 1 && this.walkable(h) ? CARRY_V : 0;
      h.vx = Math.cos(face) * v;
      h.vz = Math.sin(face) * v;
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.speed = 0;
      h.facing = wrapAngle(h.facing + wrapAngle(face - h.facing) * Math.min(1, dt * 8));
      const e = 1 - (1 - lift) * (1 - lift);
      h.y = SHOULDER_Y * e + (v > 0 ? 0.025 * Math.abs(Math.sin(t * 5.5)) : 0);
      h.style = CELEB.award;
      h.prog = 0.25 + 0.75 * lift;
      h.t = t - this.windAt;
    }
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.slot >= 0) {
        const s = d.slot === 0 ? 1 : -1;
        const tx = h.x + ax * s * CARRY_GAP;
        const tz = h.z + az * s * CARRY_GAP;
        if (this.windAt < 0) {
          if (this.run(d, tx, tz, SPRINT, dt, 0.12, face)) d.arrived = true;
          d.style = d.arrived ? CELEB.award : CELEB.armsUp;
          d.prog = 0;
        } else {
          // At his side: arms going up as he rises, then walking him at the lens (arms up, holding him there).
          d.x = tx;
          d.z = tz;
          d.vx = h.vx;
          d.vz = h.vz;
          d.speed = Math.hypot(h.vx, h.vz);
          d.facing = h.facing;
          d.runPhase = (d.runPhase + (d.speed * dt) / (STRIDE * 2)) % 1;
          d.style = CELEB.award;
          d.prog = 0.35 + 0.65 * lift;
        }
        d.t = t;
        continue;
      }
      if (this.pins < 2 && d.role > 0) this.mob(d, h, t > 1, 1.3, dt);
      // (Well behind them: the three walk at the lens, so anyone level with him would soon be nearer it.)
      else this.hangBack(d, h, 4.5, CELEB.clap, dt, face, -0.4);
    }
    // Once he is going up, the lens held square in front of the three (where they carry him): the usual close
    // shot of your own scorer frames a man 1.9 m tall, and up there his raised arms reach 3.4 m.
    const up = this.windAt >= 0 && this.pins >= 2;
    this.camFacing = this.windAt >= 0 ? face : undefined;
    this.camLock = up ? face : undefined;
  }

  // ---------------------------------------------------------------- helpers

  /**
   * Turn the move's heading (this.dir) until a run `len` m on from the scorer, `half` m either side, stays
   * inside the boards: his own way if it fits, else the nearest turn that does, else straight at the centre spot.
   */
  private fitLane(len: number, half: number): void {
    const inside = (x: number, z: number) => Math.abs(x) < HALF_L - 3 && Math.abs(z) < HALF_W - 3;
    const base = this.dir;
    this.dir = Math.atan2(-this.sz, -this.sx);
    for (let i = 0; i < 18; i++) {
      const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const ex = this.sx + ux * len;
      const ez = this.sz + uz * len;
      if (inside(ex - uz * half, ez + ux * half) && inside(ex + uz * half, ez - ux * half)) {
        this.dir = a;
        break;
      }
    }
  }

  /**
   * The mates an award move stands somewhere (pins, frogs, carriers): its spots, then front first the nearest
   * free mate among the six nearest the scorer that can get there in time (slot = which spot). Carriers come as
   * a pair or not at all.
   */
  private castSpots(id: CelebrationLookId): void {
    const sp = this.spots;
    const n = id === 'bowling' ? PIN_ROW.length : id === 'leapfrog' ? FROG_N : 2;
    for (let k = 0; k < n; k++) {
      let along = 1.8;
      let across = 0;
      if (id === 'bowling') {
        along = BOWL_RUN_M + BOWL_PIN0 + PIN_ROW[k] * BOWL_ROW;
        across = PIN_COL[k] * BOWL_SPREAD;
      } else if (id === 'leapfrog') along = FROG_GAP * (k + 1);
      sp[2 * k] = this.sx + this.ux * along - this.uz * across;
      sp[2 * k + 1] = this.sz + this.uz * along + this.ux * across;
    }
    const reach = id === 'bowling' ? 16 : id === 'leapfrog' ? 13 : 20;
    this.pins = 0;
    for (let k = 0; k < n; k++) {
      let best: Dancer | null = null;
      let bd = reach;
      for (let i = 1; i < Math.min(this.dancers.length, 7); i++) {
        const d = this.dancers[i];
        if (d.slot >= 0) continue;
        const dd = Math.hypot(d.x - sp[2 * k], d.z - sp[2 * k + 1]);
        if (dd < bd) {
          bd = dd;
          best = d;
        }
      }
      if (!best) break;
      best.slot = k;
      this.pins++;
    }
    if (id === 'shoulders' && this.pins < 2) {
      for (const d of this.dancers) d.slot = -1;
      this.pins = 0;
    }
  }

  /**
   * SHOULDER HIGH's lens bearing from him: the camera's own, or a quarter or half turn from it (the shot cuts to
   * it as he goes up), whichever has the fewest of the rest in front of him (they would cross the shot on their
   * way round behind) with the lens over the pitch; the camera's own on a tie.
   */
  private lensFor(h: Dancer): number {
    const b0 = Math.atan2(this.camZ - h.z, this.camX - h.x);
    let best = b0;
    let bestScore = Infinity;
    for (let k = 0; k < 4; k++) {
      const c = b0 + (k * Math.PI) / 2;
      const cx = Math.cos(c);
      const cz = Math.sin(c);
      const off = Math.max(0, Math.abs(h.x + cx * 10) - HALF_L - 2) + Math.max(0, Math.abs(h.z + cz * 10) - HALF_W - 2);
      let n = 0;
      for (const d of this.dancers) if (d.role !== 0 && d.slot < 0 && (d.x - h.x) * cx + (d.z - h.z) * cz > 0.5) n++;
      const score = n * 4 + off * 2 + (k === 0 ? 0 : 1);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  /** The carriers can walk on: the lens still a way off and the boards not close. */
  private walkable(h: Dancer): boolean {
    return Math.hypot(this.camX - h.x, this.camZ - h.z) > 7.5 && Math.abs(h.x) < HALF_L - 3 && Math.abs(h.z) < HALF_W - 3;
  }

  /**
   * Run towards (tx, tz) at up to `vmax`, braking into it; face the way he runs (or `face` once there).
   * Returns true within `stopR`.
   */
  private run(d: Dancer, tx: number, tz: number, vmax: number, dt: number, stopR = 0.4, face: number | null = null): boolean {
    const dx = tx - d.x;
    const dz = tz - d.z;
    const dist = Math.hypot(dx, dz);
    const there = dist <= stopR;
    let wx = 0;
    let wz = 0;
    if (!there && dist > 0) {
      const v = Math.min(vmax, (dist - stopR) * 4 + 0.6);
      wx = (dx / dist) * v;
      wz = (dz / dist) * v;
    }
    const k = Math.min(1, dt * 9);
    d.vx += (wx - d.vx) * k;
    d.vz += (wz - d.vz) * k;
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    d.speed = Math.hypot(d.vx, d.vz);
    const want = d.speed > 0.9 ? Math.atan2(d.vz, d.vx) : face ?? d.facing;
    d.facing = wrapAngle(d.facing + wrapAngle(want - d.facing) * Math.min(1, dt * 8));
    d.runPhase = (d.runPhase + (d.speed * dt) / (STRIDE * 2)) % 1;
    return there;
  }

  /**
   * The mob: a loose arc 2.6 m behind the scorer's heading while his move is on (clear of the lens, which
   * films him from ahead), then a ring of `r` round him, hopping (the arms-up pose hops when still).
   */
  private mob(d: Dancer, h: Dancer, settled: boolean, r: number, dt: number, hold = 2.6, spread = 0.55, holdAt = this.dir + Math.PI): void {
    const a = settled ? Math.atan2(d.z - h.z, d.x - h.x) + Math.sin(this.t * 1.3 + d.role) * 0.15 : holdAt + (d.role - 2.5) * spread;
    const rr = settled ? r : hold;
    const tx = h.x + Math.cos(a) * rr;
    const tz = h.z + Math.sin(a) * rr;
    this.run(d, tx, tz, SPRINT, dt, 0.3, Math.atan2(h.z - d.z, h.x - d.x));
    d.style = CELEB.armsUp;
    d.t = this.t;
    d.prog = 0;
  }

  /**
   * The rest: a jog to `r` m off the scorer, keeping their own bearing (mirrored to the far side when it lies
   * towards `awayFrom`: nobody between the lens and the move), then `style` facing him. With `rear` (a cosine)
   * the bearing goes further round, into the arc behind him (cos to `awayFrom` at most `rear`), on its own side.
   */
  private hangBack(d: Dancer, h: Dancer, r: number, style: number, dt: number, awayFrom?: number, rear?: number): void {
    let a = Math.atan2(d.z - h.z, d.x - h.x);
    if (awayFrom !== undefined && Math.cos(a - awayFrom) > 0.1) a = 2 * awayFrom + Math.PI - a;
    if (awayFrom !== undefined && rear !== undefined && Math.cos(a - awayFrom) > rear) {
      a = awayFrom + (Math.sin(a - awayFrom) >= 0 ? 1 : -1) * Math.acos(rear);
    }
    const tx = h.x + Math.cos(a) * r;
    const tz = h.z + Math.sin(a) * r;
    this.run(d, tx, tz, JOG, dt, 0.6, Math.atan2(h.z - d.z, h.x - d.x));
    d.style = style;
    d.t = this.t;
    d.prog = 0;
  }

  /**
   * Nobody stands inside anybody else (anyone off the ground, on the stack or lying flat excepted). The scorer
   * and anyone stood on his spot (a pin, a frog, a carrier there) hold their ground: the others give way round.
   */
  private separate(): void {
    const ds = this.dancers;
    for (let i = 0; i < ds.length; i++) {
      const a = ds[i];
      if (this.offGround(a)) continue;
      for (let j = i + 1; j < ds.length; j++) {
        const b = ds[j];
        if (this.offGround(b)) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = 0.8;
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) / 2;
        const nx = dx / d;
        const nz = dz / d;
        // The scorer holds his line: the others give way.
        const wa = a.role === 0 || (a.slot >= 0 && a.arrived) ? 0 : 1;
        const wb = b.role === 0 || (b.slot >= 0 && b.arrived) ? 0 : 1;
        const s = wa + wb || 1;
        a.x -= nx * push * (2 * wa) / s;
        a.z -= nz * push * (2 * wa) / s;
        b.x += nx * push * (2 * wb) / s;
        b.z += nz * push * (2 * wb) / s;
      }
    }
  }

  /** Out of the shoving: off the ground (up on the stack, a pair of shoulders), leaping on, or lying flat. */
  private offGround(d: Dancer): boolean {
    return d.y > 0.05 || d.style === CELEB.flat || (d.jumpT >= 0 && d.role !== 0);
  }

  private emit(kind: CelebCue['kind'], x: number, z: number): void {
    if (!this.onCue) return;
    const c = this.cue;
    c.kind = kind;
    c.x = x;
    c.z = z;
    c.ux = this.ux;
    c.uz = this.uz;
    this.onCue(c);
  }
}
