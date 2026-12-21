import { SHOP_CELEBRATION_IDS, type CelebrationId, type CelebrationLookId, type ShopCelebrationId } from '../core/save';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import { PF, SENT_OFF_CODE } from '../game/replay';
import { HALF_L, HALF_W, STRIDE } from '../sim/constants';
import {
  ACT, CelebProps, DJ, JOINT_N, LITTER, PARTY, REX, actPose, flipJoints, mixJoints, readJoints, writeJoints, type Act,
} from './celebProps';
import { cannon, racecar, rockstar, surfwave, ufolift } from './celebShows';
import { CELEB, CHAR_SCALE, PSTATE, VU, type Footballer, type FootballerRig, type PoseInput } from './characters';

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
export interface Dancer {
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
  /** A mate who wears something of the showpiece's (1: the flag, the shark's hat; CelebProps.mount), or 0. */
  part: number;
  /** Round and round (rad): a rubber ring. */
  spin: number;
  /** A showpiece's pose over the ordinary one (celebProps.ts ACT), its two numbers, and how quickly it is taken up (s). */
  act: Act;
  u: number;
  v: number;
  /** ...struck the other way round, so the arm he waves is the one the lens can see. */
  flip: boolean;
  fadeS: number;
  /** ...the act last drawn, the joints drawn then, the ones this change started from, and the change's clock. */
  was: Act;
  shown: Float32Array | null;
  from: Float32Array | null;
  fade: number;
  /** His joints, asked for once (Footballer.rig makes a new object each time). */
  man: Footballer | null;
  joints: FootballerRig | null;
}

/** The showpieces' own noises (audio/sfx.ts show): a beam, a cork, a cannon, an engine, a guitar, a wave breaking. */
export type ShowSound = 'zap' | 'pop' | 'boom' | 'engine' | 'chord' | 'splash';

export interface CelebCue {
  /** ...`apex`: the top of the backflip (the session hit-stops a couple of frames on it). */
  kind: 'spray' | 'whoosh' | 'land' | 'thud' | 'roar' | 'apex' | ShowSound;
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
  // The showpieces (the SHOP's: core/save.ts SHOP_CELEBRATION_IDS): each peaks by 4 s and holds its last picture.
  jetpack: 4.5, djdrop: 4.6, throne: 4.6, trexride: 4.6, ufolift: 4.6, racecar: 4.6, cannon: 4.6, rockstar: 4.6, surfwave: 4.6,
};

const SPRINT = 8.6;
export const JOG = 5.2;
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

/**
 * THE SHOWPIECES. Every distance below is for a man as tall as a phone draws him (SHOW_SIZE, his model metres to the
 * match's) and is scaled with him, so the picture is the same on every screen. Every time is seconds from the start;
 * the cut to the scorer comes at about 0.7, and until then he runs to his mark (DASH m/s at most).
 */
const SHOW_SIZE = 1.3;
export const DASH = 10.4;
/** The lens is his from this moment (just before the cut to him). */
const SHOW_LENS_AT = 0.5;
/**
 * JETPACK: down into a crouch, the pack snaps on, it lights, blast off, into the loop (JP_R m round, his hips JP_Y up at its
 * middle), out of it, the engine coughs and lets him down, the last drop, the landing, and the look up into the lens.
 */
const JP = { crouch: 0.6, snap: 0.86, light: 1.02, blast: 1.2, loop: 1.62, out: 2.6, drop: 3.14, land: 3.42, look: 3.78 } as const;
const JP_Y = 3.05;
const JP_R = 1.5;
/** DJ DROP: the desk and speakers come up, he works the records, the quiet, the drop, and a jump every beat after it. */
const DJT = { rise: 0.58, up: 1.0, hush: 1.94, drop: 2.38, beat: 0.43 } as const;
/** GOLDEN THRONE: it comes in, stops by him, he leaps on, they heave it up, off along the stand, and stop to raise him again. */
const TH = { come: 0.72, stop: 1.5, leap: 1.52, sat: 1.98, up: 2.24, march: 2.3, halt: 3.8 } as const;
const TH_V = 3.1;
/** How far beyond him from the lens the throne passes. */
const TH_OFF = 2.15;
/** T REX RIDE: the whistle, it comes (as fast as REX_V), he is up in the saddle, the gallop, the skid, the ROAR, the stamp. */
const RX = { whistle: 0.56, come: 0.72, meet: 1.56, sat: 1.78, skid: 3.02, rear: 3.3, roar: 3.42, shut: 4.12, stamp: 4.28 } as const;
const REX_V = 9.6;
const REX_RUN = 8.6;
const REX_OFF = 1.55;
/** Grass, earth and dust thrown up by the props. */
export const TURF = [0x6f9e3a, 0x8cc24a, 0x7a5232, 0x5a3c24] as const;
export const DUST = [0xe9dcc0, 0xd8c7a4, 0xf4ecd8] as const;
export const SMOKE = [0xfbfbf4, 0xe8eaf0, 0xd6dae4] as const;
const COINS = [0xffd23a, 0xffe07a, 0xffbe22, 0xfff6d0] as const;
/** (Its first five are filled with the club's own two: paper().) */
const PAPER: number[] = [0, 0, PARTY[0], 0, 0, PARTY[1], PARTY[2], PARTY[3]];
/** His hips above his boots (model m: characters.ts stands him on legs five voxels long). */
export const HIP = 5 * VU;
/**
 * Where the others go, nearest first, in pairs: along his heading, and away from the lens. Round him at the end of it;
 * watching the jetpack; either side of the speakers and behind the desk; in the T Rex's road; and after it.
 */
const GATHER = [-1.6, 1.1, 1.6, 1.1, -0.75, 1.9, 0.8, 1.95, -2.6, 1.7, 2.6, 1.8, 0.05, 2.9, -1.8, 2.9, 1.9, 3] as const;
const JP_MATES = [-3.5, 1.7, 1.9, 1.3, -1.5, 2.9, 0.5, 2.6, 3.5, 0.9, -5, 1, 2.8, 2.9, -3.2, 3.3, 4.9, 2] as const;
const DJ_MATES = [3.25, 0.15, -3.25, 0.15, 1.3, 1.7, -1.3, 1.7, 4.7, 0.8, -4.7, 0.8, 2.8, 2.4, -2.8, 2.4, 0, 2.9] as const;
const REX_MATES = [2.6, 1.5, 4.6, 1.9, -1.9, 1.7, 6.8, 1.4, 3.6, 3.7, 8.6, 2, 1, 3.8, 5.8, 3.9, -3.4, 3.6] as const;
const REX_AFTER = [-1, 2.7, -4.7, 0.9, 1.8, 3, -3.4, 2.4, 3.7, 2.7, -5.7, 2.2, 0.4, 3.9, -2.2, 3.9, 2.7, 4.1] as const;
/** Nobody in the way: how fast anyone else on the pitch gets out of a showpiece's space (m/s). */
const SHOVE_V = 12;

const isShow = (id: CelebrationLookId): id is ShopCelebrationId => (SHOP_CELEBRATION_IDS as readonly string[]).includes(id);
/** The lens goes along with these: a throne, a T Rex, a wave. */
const isRide = (id: CelebrationLookId): boolean => id === 'throne' || id === 'trexride' || id === 'surfwave';
/** How much of the pitch each wants behind him (towards the goal he scored in) and between him and a touchline (m, for a man of SHOW_SIZE). */
const SHOW_ROOM: Record<ShopCelebrationId, readonly [behind: number, aside: number]> = {
  jetpack: [4.8, 1.8], djdrop: [3.6, 3.6], throne: [9.4, 4.4], trexride: [10.8, 4],
  ufolift: [4.8, 3], racecar: [7.4, 5.4], cannon: [5.2, 3.4], rockstar: [4.6, 4.6], surfwave: [8.4, 4.4],
};
/** 0 to 1 past its end and back: something popping up. */
export const pop = (u: number): number => {
  const k = clamp(u, 0, 1) - 1;
  return 1 + 2.7 * k * k * k + 1.7 * k * k;
};
export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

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
  dancers: Dancer[] = [];
  private readonly castIdx: number[] = [];

  /** Who is in it, the scorer first (frame slots). One array, refilled each time it is asked for. */
  get cast(): readonly number[] {
    this.castIdx.length = this.active ? this.dancers.length : 0;
    for (let i = 0; i < this.castIdx.length; i++) this.castIdx[i] = this.dancers[i].idx;
    return this.castIdx;
  }

  // (No `private` on what the second five showpieces use of it: celebShows.ts.)

  /** The backflip's lens side (perpendicular to the flip, on the pitch side of him), and its apex cue. */
  side = 0;
  private apexed = false;
  t = 0;
  /** The scorer's opening heading (towards the pitch from the goal he scored at) and its unit vector. */
  dir = 0;
  ux = 1;
  uz = 0;
  /** Where he started, and the walk's end for the shush / the stack's centre for the pile. */
  sx = 0;
  sz = 0;
  tx = 0;
  tz = 0;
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
  pins = 0;
  /** Bowling: the wind-up's start; shoulders: the lift's (-1 until then). Cues sent (bits: release, strike). */
  private windAt = -1;
  cued = 0;
  /** Leapfrog: the vault under way (-1 before the first) and its start, and the final landing (-1 until then). */
  private vaultK = -1;
  private vaultAt = 0;
  private landAt = -1;
  /** Where a locked lens aims instead of at the scorer (NaN: at him): the lane's middle, the frogs ahead of him. */
  aimX = NaN;
  aimZ = NaN;
  /** Which side of the move's line the lens films from (+1 its left), and a landscape screen (the lane fits). */
  private lensSign = 1;
  private wide = true;

  // ---- the showpieces
  /** What they bring on with them (render/celebProps.ts): the match adds its group to the scene. */
  readonly props = new CelebProps();
  /** His model metres to the match's (CHAR_SCALE times the screen's own factor): the props are drawn to the same size. */
  size: number = CHAR_SCALE;
  /** On a small stage (the SHOP's), not a pitch: a long show is drawn closer together. */
  snug = false;
  /** The show's scale, which way the lens is from him (a unit vector), and how far his mark is. */
  k = 1;
  lx = 0;
  lz = 1;
  /** The litter or the T Rex: where it is, its heading, its speed, how far it has come. */
  px = 0;
  pz = 0;
  yaw = 0;
  pv = 0;
  gone = 0;
  from0 = 0;
  /** Its stride, and the last beat or footfall that was marked. */
  stride = 0;
  beatN = -1;
  /** Smoke owed (a rate's fractions). */
  owed = 0;
  /** A spot worked out by at() (scratch), and the space nobody else may stand in (x, z, radius: up to three). */
  ax = 0;
  az = 0;
  /** The cut to him has come, and this is the frame after it (whoever it left out of place is put in place now). */
  private cutTo = false;
  cutNow = false;
  private zones = new Float32Array(9);
  private zoneN = 0;
  /** How far everyone who is not in the show has been moved out of its way (x, z), and how far his legs have run. */
  private off = new Float32Array(44);
  private offRun = new Float32Array(22);
  private inCast = new Uint8Array(22);
  private want = new Float32Array(JOINT_N);
  private now = new Float32Array(JOINT_N);

  /**
   * Take over the scoring side's celebrating outfield players (the scorer first in `cast`, or `hero` names
   * him). `goalSign` is the end he scored at (sign of x). The sim positions are the starting ones. `lens`: a stage with
   * a lens of its own (the SHOP's) says which way it is from him; a match leaves it to the move.
   */
  begin(
    id: CelebrationLookId, hero: number,
    cast: { idx: number; x: number; z: number; facing: number; vx: number; vz: number; runPhase: number }[],
    goalSign: number, lens?: number,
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
      speed: Math.hypot(c.vx, c.vz), style: CELEB.armsUp, t: 0, prog: 0, arrived: false, jumpT: -1, slot: -1, free: false, part: 0, spin: 0,
      act: ACT.none, u: 0, v: 0, flip: false, fadeS: 0.12, was: ACT.none, shown: null, from: null, fade: 1, man: null, joints: null,
    });
    this.dancers = [mk(h, 0), ...byDist.map((c, i) => mk(c, i < 4 ? i + 1 : -1))];
    this.pins = 0;
    this.windAt = -1;
    this.cued = 0;
    this.vaultK = -1;
    this.landAt = -1;
    this.aimX = this.aimZ = NaN;
    if (id === 'bowling' || id === 'leapfrog' || id === 'shoulders') this.castSpots(id);
    if (isShow(id)) this.setShow(id, this.dancers[0], sign, lens);
  }

  /** Make a celebration's props now, hidden, so the first goal builds nothing (most have none). */
  prepare(id: string | undefined): void {
    this.props.prepare(id);
  }

  dispose(): void {
    this.end();
    this.props.dispose();
  }

  end(): void {
    if (this.active && isShow(this.id)) this.props.hide();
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
      this.zoneN = 0;
      this.cutNow = !this.cutTo && this.camLock !== undefined && this.close();
      if (this.cutNow) this.cutTo = true;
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
        case 'jetpack': this.jetpack(dt); break;
        case 'djdrop': this.djdrop(dt); break;
        case 'throne': this.throne(dt); break;
        case 'trexride': this.trexride(dt); break;
        case 'ufolift': ufolift(this, dt); break;
        case 'racecar': racecar(this, dt); break;
        case 'cannon': cannon(this, dt); break;
        case 'rockstar': rockstar(this, dt); break;
        case 'surfwave': surfwave(this, dt); break;
        default: break;
      }
      this.separate();
      if (isShow(this.id)) {
        this.props.update(dt);
        // (Shoved off his spot at the edge of the pitch, he still stays on it.)
        if (this.t > 1) for (const d of this.dancers) {
          d.x = clamp(d.x, -HALF_L + 0.4, HALF_L - 0.4);
          d.z = clamp(d.z, -HALF_W + 0.4, HALF_W - 0.4);
        }
      }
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
    if (isShow(this.id)) this.makeRoom(f, dt);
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

  // ---------------------------------------------------------------- the showpieces (the SHOP's: meta/shop.ts)

  /**
   * His mark, his heading and the lens for a showpiece: away from the goal, with room for the whole of it inside the
   * lines, filmed from the main camera's side (where the sun is on their faces, the far stand behind them) unless he is
   * too near that touchline for a lens there. A ride leans towards the stand behind it as it goes.
   */
  private setShow(id: ShopCelebrationId, h: Dancer, sign: number, lens: number | undefined): void {
    this.props.prepare(id);
    this.props.hide();
    const k = (this.k = this.size / SHOW_SIZE);
    const rides = isRide(id);
    const stand = h.z > HALF_W - 12 ? 1 : -1;
    const behind = SHOW_ROOM[id][0] * k;
    const aside = SHOW_ROOM[id][1] * k;
    this.snug = lens !== undefined;
    let run = 1.1 * k;
    if (lens === undefined) {
      const lean = rides ? clamp((HALF_W - aside - 0.8 - h.z * stand) / (15 * k), -0.08, 0.3) : 0;
      this.dir = Math.atan2(stand * Math.sin(lean), -sign * Math.cos(lean));
      const c = this.dir + Math.PI / 2;
      this.side = Math.sin(c) * stand < 0 ? c : this.dir - Math.PI / 2;
      run = clamp(behind - (HALF_L - Math.abs(h.x)), 2.7 * k, 6.2 * k);
    } else {
      this.side = lens;
      this.dir = lens + Math.PI / 2;
    }
    this.ux = Math.cos(this.dir);
    this.uz = Math.sin(this.dir);
    this.lx = Math.cos(this.side);
    this.lz = Math.sin(this.side);
    this.tx = h.x + this.ux * run;
    this.tz = clamp(h.z + this.uz * run, -HALF_W + aside, HALF_W - aside);
    this.yaw = this.dir;
    this.pv = this.gone = this.from0 = this.stride = this.owed = 0;
    this.beatN = -1;
    this.zoneN = 0;
    this.cutTo = false;
    this.off.fill(0);
    this.offRun.fill(0);
    this.inCast.fill(0);
    for (const d of this.dancers) this.inCast[d.idx] = 1;
    // (Who has a costume: the flag's man, the shark.)
    const dressed = id === 'racecar' ? this.dancers[2] : id === 'surfwave' ? this.dancers[3] : undefined;
    if (dressed) dressed.part = 1;
    if (id === 'throne' || id === 'trexride') {
      // Its line runs past him on the far side from the lens; it starts as far back along it as there is grass.
      const o = (id === 'throne' ? TH_OFF : REX_OFF) * k;
      const tail = (id === 'throne' ? 1.9 : 3.1) * k;
      let b = lens === undefined ? 7.4 * k : 3.6 * k;
      const fits = (s: number): boolean =>
        Math.abs(this.tx - this.lx * o - this.ux * s) < HALF_L - tail && Math.abs(this.tz - this.lz * o - this.uz * s) < HALF_W - 1.4 * k;
      while (b > 2.5 * k && !fits(b)) b -= 0.25;
      this.from0 = b;
      this.px = this.tx - this.lx * o - this.ux * b;
      this.pz = this.tz - this.lz * o - this.uz * b;
    } else {
      this.px = this.tx;
      this.pz = this.tz;
    }
    // The throne's bearers: four of them, a pair at opposite corners if that is all there is, or none.
    if (id === 'throne') {
      this.pins = this.dancers.length > 4 ? 4 : this.dancers.length > 2 ? 2 : 0;
      for (let j = 1; j <= this.pins; j++) this.dancers[j].slot = j - 1;
    }
  }

  /** The spot `along` his heading and `far` away from the lens from (x, z), inside the lines: into ax, az. */
  at(x: number, z: number, along: number, far: number): void {
    this.ax = clamp(x + this.ux * along - this.lx * far, -HALF_L + 0.9, HALF_L - 0.9);
    this.az = clamp(z + this.uz * along - this.lz * far, -HALF_W + 0.9, HALF_W - 0.9);
  }

  /** Time `at` has come, and this is the first frame it has (`bit`: which of the show's moments). */
  once(bit: number, at: number): boolean {
    if (this.t < at || this.cued & (1 << bit)) return false;
    this.cued |= 1 << bit;
    return true;
  }

  /** The lens is on him (not still wide on the goal). */
  private close(): boolean {
    const h = this.dancers[0];
    return Math.hypot(this.camX - h.x, this.camZ - h.z) < 26;
  }

  /**
   * A mate still a long way off when the lens cuts to the scorer runs in from just by his place, not from the other end of
   * the pitch (the cut hides the jump, and he comes from the far side of it, never across the lens).
   */
  comeIn(d: Dancer, tx: number, tz: number): void {
    if (!this.cutNow) return;
    const dx = d.x - tx;
    const dz = d.z - tz;
    if (Math.hypot(dx, dz) < 4.4 * this.k) return;
    const along = dx * this.ux + dz * this.uz >= 0 ? 1 : -1;
    this.at(tx, tz, along * 3.1 * this.k, 1.8 * this.k);
    d.x = this.ax;
    d.z = this.az;
    d.vx = -this.ux * along * JOG;
    d.vz = -this.uz * along * JOG;
  }

  /** The ordinary pose under an act (his legs run; the arms are the act's), with the act on top. */
  act(d: Dancer, a: Act, u = 0, v = 0, fade = 0.12): void {
    d.style = a === ACT.none ? CELEB.armsUp : CELEB.clap;
    d.t = this.t;
    d.prog = 0;
    d.act = a;
    d.u = u;
    d.v = v;
    d.fadeS = fade;
  }

  zone(x: number, z: number, r: number): void {
    if (this.zoneN > 2) return;
    const o = this.zoneN * 3;
    this.zones[o] = x;
    this.zones[o + 1] = z;
    this.zones[o + 2] = r;
    this.zoneN++;
  }

  /** A burst of `n` lumps out of (x, y, z): out at `v`, up at `up`, `size` m, `life` s. `kind`: clods, dust, smoke or paper. */
  burst(n: number, x: number, y: number, z: number, v: number, up: number, size: number, life: number, pal: readonly number[], kind: 'clod' | 'puff' | 'paper'): void {
    const B = this.props.bits!;
    const k = this.k;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      const w = v * rnd(0.45, 1) * k;
      const s = size * rnd(0.7, 1.25) * k;
      const o = B.add(x + Math.cos(a) * 0.3 * k, y, z + Math.sin(a) * 0.3 * k, Math.cos(a) * w, up * rnd(0.4, 1) * k, Math.sin(a) * w, s, life * rnd(0.7, 1.15), pal[i % pal.length]);
      if (kind === 'puff') B.set(o, rnd(0, 3), a, 0, rnd(-1.5, 1.5), size * 1.4 * k, 0, 2.4);
      else if (kind === 'clod') B.set(o, rnd(0, 3), a, 0, rnd(-9, 9), 0, 14, 0.3);
      else {
        B.set(o, rnd(0, 3), a, 0, rnd(-11, 11), 0, 6.5, 1.5);
        B.flat(o, 0.14, 0.6);
      }
    }
  }

  /** A ring from (x, y, z), `grow` m/s: flat on the grass, or stood up and flying along `head` (rad) at `v` m/s. */
  ring(x: number, y: number, z: number, size: number, grow: number, life: number, color: number, head = NaN, v = 0, rise = 0): void {
    const flat = Number.isNaN(head);
    const R = this.props.rings!;
    const c = flat ? 0 : Math.cos(head) * Math.cos(rise);
    const s = flat ? 0 : Math.sin(head) * Math.cos(rise);
    const o = R.add(x, y, z, c * v, flat ? 0 : Math.sin(rise) * v, s * v, size, life, color);
    // (It spreads; it never gets thicker.)
    R.flat(o, 0.999);
    if (flat) R.set(o, 0, rnd(0, 1), 0, 0, grow);
    else R.set(o, Math.PI / 2 - rise, Math.PI / 2 - head, 0, 0, grow);
  }

  /** The rest of the team, cheering from behind him (a ring he is in the middle of, none of it in front of the lens). */
  gather(dt: number, x: number, z: number, from = 1): void {
    for (let j = from; j < this.dancers.length; j++) {
      const d = this.dancers[j];
      const i = j - from;
      this.at(x, z, GATHER[(2 * i) % 18] * this.k, GATHER[(2 * i + 1) % 18] * this.k);
      this.run(d, this.ax, this.az, SPRINT, dt, 0.2, Math.atan2(z - d.z, x - d.x));
      this.act(d, ACT.none);
    }
  }

  /**
   * JETPACK: a run to his mark and down into a crouch; the pack snaps on to his back, lights and shakes him; blast off in a
   * ring of smoke, straight up and round a full loop with his club's colour drawn behind him; at the top of the way out the
   * engine coughs, his arms and legs go everywhere, it lets him down in fits, and drops him: one knee, one fist. Then the
   * lens closes in as his head comes up. His mates shield their faces, point, duck as he comes over, and mob him.
   */
  private jetpack(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const k = this.k;
    const S = this.size;
    const J = this.props.jet;
    const hip = HIP * S;
    let hips = hip;
    let roll = 0;
    let thrust = 0;
    if (t < JP.blast) {
      this.run(h, this.tx, this.tz, DASH, dt, 0.25, this.dir);
      if (t < JP.crouch) this.act(h, ACT.none);
      else this.act(h, ACT.ignite, smoothstep(JP.crouch, JP.crouch + 0.2, t) * (t < JP.snap ? 1 : 1 - 0.25 * Math.sin(Math.PI * clamp((t - JP.snap) / 0.14, 0, 1))), t > JP.light ? 1 : 0);
      h.y = 0;
      this.px = h.x;
      this.pz = h.z;
      thrust = t < JP.light ? 0 : 0.4 + 0.25 * Math.random();
    } else if (t < JP.land) {
      h.jumpT = JP.blast;
      let along = 0;
      if (t < JP.loop) {
        const u = (t - JP.blast) / (JP.loop - JP.blast);
        hips = hip + (JP_Y * k - hip) * u ** 1.7;
        this.act(h, ACT.fly, 0, 0, 0.09);
        thrust = 1.25;
      } else if (t < JP.out) {
        roll = Math.PI * 2 * (1 - (1 - (t - JP.loop) / (JP.out - JP.loop)) ** 1.2);
        along = -JP_R * k * (1 - Math.cos(roll));
        hips = (JP_Y + JP_R * Math.sin(roll)) * k;
        this.act(h, ACT.fly, roll);
        thrust = 1.15;
      } else {
        // It coughs him down: two lurches lower, a sway, turning to the lens as he goes; then it gives up.
        const u = clamp((t - JP.out) / (JP.drop - JP.out), 0, 1);
        const w = clamp((t - JP.drop) / (JP.land - JP.drop), 0, 1);
        hips = (JP_Y - 0.95 * u + 0.3 * Math.sin(u * Math.PI * 2.5) * (1 - u * 0.4)) * k;
        hips += (hip - hips) * w * w;
        along = 0.3 * k * Math.sin(u * Math.PI * 2);
        // (Not quite: enough of the pack still shows behind him.)
        const lens = this.side - Math.sign(wrapAngle(this.side - this.dir)) * 0.62;
        h.facing = wrapAngle(this.dir + wrapAngle(lens - this.dir) * smoothstep(0.25, 1, u));
        this.act(h, ACT.flail, 1 - 0.6 * w, 0, 0.16);
        thrust = w > 0 ? (w > 0.72 ? 0.8 : 0) : Math.sin(t * 27) > -0.1 ? 0.7 + 0.3 * Math.random() : 0;
      }
      h.x = this.px + this.ux * along;
      h.z = this.pz + this.uz * along;
      h.vx = h.vz = h.speed = 0;
      if (t < JP.out) h.facing = this.dir;
      h.y = Math.max(0, hips - hip);
    } else {
      h.y = 0;
      h.vx = h.vz = h.speed = 0;
      this.act(h, ACT.hero, smoothstep(JP.look, JP.look + 0.22, t), 0, 0.05);
    }
    J.pack.visible = t >= JP.snap;
    J.pack.scale.setScalar(Math.max(0.01, pop((t - JP.snap) / 0.18)));
    J.flames.visible = thrust > 0;
    J.flames.scale.set(1, Math.max(0.1, thrust), 1);
    // The smoke comes out under the bells, wherever they are pointing.
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const bx = (-0.34 * c + 0.12 * s) * S;
    const nx = h.x + this.ux * bx;
    const nz = h.z + this.uz * bx;
    const ny = h.y + hip + (-0.34 * s - 0.12 * c) * S;
    const B = this.props.bits!;
    const c1 = this.props.c1;
    if (thrust > 0 && t < JP.blast) {
      this.owed += dt * 54;
      for (; this.owed >= 1; this.owed--) {
        const a = rnd(0, 6.28);
        const v = rnd(1.8, 3.6) * k;
        B.set(B.add(nx, 0.14 * k, nz, Math.cos(a) * v, rnd(0.1, 0.5), Math.sin(a) * v, rnd(0.2, 0.34) * k, rnd(0.5, 0.8), SMOKE[this.owed & 1 ? 0 : 1]), 0, a, 0, 1, 0.5 * k, 0, 2);
      }
    } else if (t < JP.out && t >= JP.blast) {
      // One long stroke in the club's colour, so the loop is still up there when he has finished it.
      this.owed += dt * 62;
      for (; this.owed >= 1; this.owed--) {
        const w = Math.random();
        const o = B.add(nx + this.ux * s * 0.5 * w, ny - c * 0.5 * w, nz + this.uz * s * 0.5 * w, this.ux * s * 0.7 + rnd(-0.15, 0.15), -c * 0.7 + rnd(-0.1, 0.1), this.uz * s * 0.7 + rnd(-0.15, 0.15),
          rnd(0.3, 0.42) * k, rnd(1.35, 1.6), Math.random() < 0.3 ? SMOKE[0] : c1);
        B.set(o, rnd(0, 1.5), rnd(0, 1.5), 0, rnd(-0.8, 0.8), 0.1 * k, 0, 1.5);
      }
    } else if (t < JP.land + 0.7 && t >= JP.out) {
      this.owed += dt * (t < JP.drop ? 16 : 9);
      for (; this.owed >= 1; this.owed--) B.set(B.add(nx, ny, nz, rnd(-0.4, 0.4), t < JP.drop ? -1.2 : 1.1, rnd(-0.4, 0.4), rnd(0.2, 0.3) * k, 0.7, Math.random() < 0.5 ? 0x3c3e48 : 0x6a6e7c), 0, rnd(0, 1), 0, 1, 0.35 * k, 0, 1);
    }
    if (this.once(0, JP.snap)) this.emit('thud', h.x, h.z);
    if (this.once(1, JP.blast)) {
      this.emit('whoosh', h.x, h.z);
      this.burst(24, h.x, 0.18 * k, h.z, 6, 0.8, 0.42, 0.9, SMOKE, 'puff');
      this.ring(h.x, 0.08, h.z, 0.8 * k, 13 * k, 0.45, 0xffffff);
    }
    if (roll > Math.PI && this.once(2, 0)) this.emit('apex', h.x, h.z);
    if (this.once(3, JP.land)) {
      this.emit('land', h.x, h.z);
      this.burst(12, h.x, 0.1, h.z, 4.6, 4.2, 0.13, 0.8, TURF, 'clod');
      this.burst(10, h.x, 0.14, h.z, 5, 0.7, 0.3, 0.6, DUST, 'puff');
      this.ring(h.x, 0.06, h.z, 0.7 * k, 10 * k, 0.4, 0xf2ead6);
    }
    if (this.once(4, JP.look)) this.emit('roar', h.x, h.z);

    const landed = t > JP.land + 0.12;
    if (landed) this.gather(dt, h.x, h.z);
    else {
      for (let j = 1; j < this.dancers.length; j++) {
        const d = this.dancers[j];
        const i = ((j - 1) % 9) * 2;
        this.at(this.tx, this.tz, JP_MATES[i] * k, JP_MATES[i + 1] * k);
        this.comeIn(d, this.ax, this.az);
        this.run(d, this.ax, this.az, DASH, dt, 0.3, Math.atan2(h.z - d.z, h.x - d.x));
        // (He is lowest, and right over them, three quarters of the way round.)
        const low = 2.29 + 0.03 * (j % 3);
        if (d.speed > 2.4 && t < low - 0.3) this.act(d, ACT.none);
        else if (t < JP.light - 0.04) this.act(d, ACT.beckon, 0);
        else if (t < JP.blast + 0.16) this.act(d, ACT.shield, 1);
        else if (t > low - 0.22 && t < low + 0.24) this.act(d, ACT.duck, 1, 0, 0.08);
        else this.act(d, ACT.point, Math.atan2(h.y + 0.3 * S, Math.hypot(h.x - d.x, h.z - d.z)));
      }
    }
    this.camLock = t >= SHOW_LENS_AT ? this.side : undefined;
    this.camClose = t >= JP.look - 0.16;
    if (t < JP.land - 0.1) {
      this.aimX = this.tx - this.ux * JP_R * 0.55 * k;
      this.aimZ = this.tz - this.uz * JP_R * 0.55 * k;
    } else this.aimX = this.aimZ = NaN;
    this.zone(this.px - this.ux * JP_R * k * (landed ? 0 : 1), this.pz - this.uz * JP_R * k * (landed ? 0 : 1), (landed ? 2.6 : 3.4) * k);
  }

  /**
   * DJ DROP: his desk and a speaker either side of it come up out of the turf in front of him; headphones on, he works the
   * records while the whole team sinks lower to the beat; one beat of nothing, his arm straight up; and the DROP: everyone
   * in the air together on every beat, the speakers jumping, the lights sweeping, paper coming down.
   */
  private djdrop(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const k = this.k;
    const S = this.size;
    const D = this.props.dj;
    const F = this.side;
    if (t < DJT.rise) {
      this.run(h, this.tx, this.tz, DASH, dt, 0.2, F);
      this.act(h, ACT.none);
      this.px = h.x;
      this.pz = h.z;
    } else {
      h.x = this.px;
      h.z = this.pz;
      h.vx = h.vz = h.speed = 0;
      h.facing = wrapAngle(h.facing + wrapAngle(F - h.facing) * Math.min(1, dt * 14));
    }
    const up = clamp((t - DJT.rise) / (DJT.up - DJT.rise), 0, 1);
    const e = 1 - (1 - up) ** 3;
    D.root.visible = t >= DJT.rise;
    D.root.position.set(this.px, -1.72 * S * (1 - e), this.pz);
    D.root.rotation.y = -F;
    D.root.scale.setScalar(S);
    const n = Math.floor((t - DJT.drop) / DJT.beat);
    const ph = t < DJT.drop ? 0 : (t - DJT.drop) / DJT.beat - n;
    // How hard the speakers are pushing: a nod of the beat while he plays with it, nothing at all, then everything.
    const build = clamp((t - DJT.up) / (DJT.hush - DJT.up), 0, 1);
    const tick = t < DJT.up || t >= DJT.hush ? 0 : 0.5 + 0.5 * Math.cos((t - DJT.up) * Math.PI * 2 * 3.2);
    const push = t >= DJT.drop ? Math.exp(-ph * 4.5) * (n === 0 ? 1.5 : 1) : tick * 0.4 * build;
    D.speakers.scale.set(1 + 0.05 * push, 1 + 0.1 * push, 1 + 0.03 * push);
    D.cones.position.set(0.1 * push, 0, 0);
    D.cones.scale.set(1, 1 + 0.1 * push, 1);
    const sc = Math.sin((t - DJT.up) * 17) * (Math.sin((t - DJT.up) * 6.8) > -0.35 ? 1 : 0.15);
    D.platters[0].rotation.y = -t * 7;
    D.platters[1].rotation.y = t < DJT.hush ? sc * 1.15 : t < DJT.drop ? 0 : -t * 7;
    D.phones.visible = t >= DJT.up - 0.06;
    const pk = Math.max(0.01, pop((t - DJT.up + 0.06) / 0.16));
    D.phones.scale.set(pk, pk * ((D.phones.userData.k as number) || 1), pk);
    this.props.sweep(t, t >= DJT.drop ? 0.75 + 0.45 * Math.exp(-ph * 3) : 0, Math.max(0, n));
    h.y = 0;
    if (t < DJT.up) this.act(h, ACT.none);
    else if (t < DJT.hush) this.act(h, ACT.scratch, sc, tick);
    else if (t < DJT.drop) this.act(h, ACT.hush, 0, 0, 0.07);
    else {
      this.act(h, ACT.drop, ph, 0, 0.04);
      h.jumpT = DJT.drop;
      h.y = (n === 0 ? 0.62 : 0.46) * k * 4 * ph * (1 - ph);
    }
    if (up < 1 && t >= DJT.rise) {
      // Earth off it as it comes up.
      this.owed += dt * 60;
      for (; this.owed >= 1; this.owed--) {
        this.at(this.px, this.pz, rnd(-1.8, 1.8) * S, -rnd(0.1, 0.8) * S);
        const o = this.props.bits!.add(this.ax, 0.1, this.az, rnd(-1.6, 1.6), rnd(1.5, 3.8), rnd(-1.6, 1.6), rnd(0.12, 0.24) * k, 0.7, this.owed & 1 ? TURF[(Math.random() * 4) | 0] : DUST[(Math.random() * 3) | 0]);
        this.props.bits!.set(o, rnd(0, 3), rnd(0, 3), 0, rnd(-6, 6), 0, 12, 0.4);
      }
    }
    if (this.once(0, DJT.rise + 0.06)) this.emit('thud', this.px, this.pz);
    if (this.once(1, DJT.up + 0.1)) this.emit('whoosh', this.px, this.pz);
    if (this.once(2, DJT.up + 0.52)) this.emit('whoosh', this.px, this.pz);
    if (this.once(3, DJT.drop)) {
      this.emit('apex', this.px, this.pz);
      this.emit('roar', this.px, this.pz);
    }
    if (n >= 0 && n !== this.beatN) {
      this.beatN = n;
      const pal = this.paper();
      for (const s of [-1, 1]) {
        this.at(this.px, this.pz, s * DJ.spkZ * S, 0);
        this.ring(this.ax + this.lx * 0.4 * S, 0.62 * S, this.az + this.lz * 0.4 * S, 0.5 * k, (n === 0 ? 5.5 : 4) * k, 0.36, n % 2 ? 0xffffff : PARTY[n % 6], F, 4 * k);
        if (n === 0 || (n % 2 === 0) === (s > 0)) this.burst(n === 0 ? 26 : 10, this.ax, 1.7 * S, this.az, n === 0 ? 4.4 : 2.6, n === 0 ? 8.5 : 6, 0.17, 1.9, pal, 'paper');
      }
      if (n > 0 && n < 6) this.emit('thud', this.px, this.pz);
    }
    for (let j = 1; j < this.dancers.length; j++) {
      const d = this.dancers[j];
      const i = ((j - 1) % 9) * 2;
      this.at(this.px, this.pz, DJ_MATES[i] * k, DJ_MATES[i + 1] * k);
      this.comeIn(d, this.ax, this.az);
      const there = this.run(d, this.ax, this.az, DASH, dt, 0.25, F) || d.arrived;
      if (there) d.arrived = true;
      d.y = 0;
      if (t >= DJT.drop && d.speed < 3) {
        // Everyone, together: the landing is the beat.
        this.act(d, ACT.jump, ph, 0, 0.04);
        d.y = (n === 0 ? 0.85 : 0.6) * k * 4 * ph * (1 - ph);
        d.speed = 0;
      } else if (!there) this.act(d, ACT.none);
      else this.act(d, ACT.groove, t < DJT.hush ? build * 0.85 : 1, t < DJT.hush ? tick : 0);
    }
    this.camLock = t >= SHOW_LENS_AT ? F : undefined;
    this.camClose = false;
    this.aimX = this.tx;
    this.aimZ = this.tz;
    if (t >= DJT.rise) {
      this.aimX = this.px;
      this.aimZ = this.pz;
    }
    this.zone(this.aimX, this.aimZ, 4.4 * k);
  }

  /** The paper that comes down: the club's colours and the lights'. */
  paper(): readonly number[] {
    PAPER[0] = PAPER[3] = this.props.c1;
    PAPER[1] = PAPER[4] = this.props.c2;
    return PAPER;
  }

  /**
   * GOLDEN THRONE: he calls for it, and in it comes on his mates' shoulders at a run; they dip, he somersaults up on to the
   * seat, the crown drops on to his head and they heave him up; then off along the front of the stand at a march, he
   * waving to his people, the others bowing out of his way; and at the end they throw the whole thing in the air, and again.
   * (With only two mates they take opposite corners; with one or none it is set down for him and there he sits.)
   */
  private throne(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const k = this.k;
    const S = this.size;
    const T = this.props.throne;
    const hip = HIP * S;
    const carried = this.pins > 0;
    // Where the litter is: in at a run, a stop by him, then the march.
    if (t < TH.stop) {
      const w = clamp((t - TH.come) / (TH.stop - TH.come), 0, 1);
      const was = this.gone;
      this.gone = this.from0 * (1 - (1 - w) ** 1.35);
      this.pv = dt > 0 ? (this.gone - was) / dt : 0;
    } else {
      const want = carried && t >= TH.march && t < TH.halt && this.roomAhead(3.2 * k) ? TH_V * k : 0;
      this.pv += (want - this.pv) * Math.min(1, dt * (want ? 7 : 10));
      this.gone += this.pv * dt;
    }
    const o = TH_OFF * k;
    const cx = this.tx - this.lx * o + this.ux * (this.gone - this.from0);
    const cz = this.tz - this.lz * o + this.uz * (this.gone - this.from0);
    this.px = cx;
    this.pz = cz;
    this.stride = (this.stride + (Math.abs(this.pv) * dt) / (STRIDE * 2)) % 1;
    const walk = clamp(this.pv / (2 * k), 0, 1);
    // They dip for him to land on it, heave him up past the top and settle; at the end, up into the air and again.
    const dip = smoothstep(TH.stop, TH.stop + 0.14, t) * (1 - smoothstep(TH.sat + 0.04, TH.up - 0.06, t));
    const thump = t > TH.sat ? 0.06 * Math.exp(-(t - TH.sat) * 9) : 0;
    const toss = !carried || t < TH.halt + 0.14 ? 0 : 0.34 * k * Math.abs(Math.sin(((t - TH.halt - 0.14) / 0.4) * Math.PI));
    const down = carried ? 0 : (-1.76 - 2.5 * (1 - smoothstep(TH.come, TH.stop - 0.1, t))) * S;
    const y = down - (0.2 * dip + thump) * S + 0.05 * S * walk * Math.abs(Math.cos(this.stride * Math.PI * 2)) + toss;
    T.root.visible = t >= TH.come - 0.04;
    T.root.position.set(cx, y, cz);
    T.root.rotation.set(0, -this.dir, 0);
    T.root.scale.setScalar(S);

    // Him: calling it over, the leap, and then he is King.
    const seatX = cx + this.ux * LITTER.sitX * S;
    const seatZ = cz + this.uz * LITTER.sitX * S;
    const seatY = y + (LITTER.seat + 0.075) * S - hip;
    if (t < TH.leap) {
      this.run(h, this.tx, this.tz, DASH, dt, 0.25, this.dir);
      const back = -wrapAngle(Math.atan2(cz - h.z, cx - h.x) - h.facing);
      if (h.speed > 2) this.act(h, ACT.none);
      else this.act(h, ACT.beckon, clamp(back, -1.1, 1.1));
      h.y = 0;
      this.sx = h.x;
      this.sz = h.z;
    } else {
      const u = clamp((t - TH.leap) / (TH.sat - TH.leap), 0, 1);
      h.jumpT = TH.leap;
      h.x = this.sx + (seatX - this.sx) * u;
      h.z = this.sz + (seatZ - this.sz) * u;
      h.y = Math.max(0, seatY * u + 1.15 * k * Math.sin(Math.PI * u) * (1 - 0.45 * u));
      h.vx = h.vz = h.speed = 0;
      h.facing = this.dir;
      const lens = -clamp(wrapAngle(this.side - this.dir), -0.9, 0.9);
      if (u < 1) this.act(h, ACT.leap, u, 1, 0.08);
      else if (t > TH.halt + 0.14) this.act(h, ACT.sitCheer, lens * 0.7, 0, 0.14);
      else this.act(h, ACT.sit, lens * (0.62 + 0.38 * Math.sin((t - TH.sat) * 2.6)));
    }
    T.crown.visible = t >= TH.sat + 0.06;
    T.crown.scale.setScalar(Math.max(0.01, pop((t - TH.sat - 0.06) / 0.2)));

    if (this.once(0, TH.stop)) {
      this.emit('thud', cx, cz);
      this.burst(9, cx, 0.12, cz, 4, 0.6, 0.26, 0.5, DUST, 'puff');
    }
    if (this.once(1, TH.sat)) {
      this.emit('land', cx, cz);
      this.emit('roar', cx, cz);
      this.burst(30, seatX, y + 2.9 * S, seatZ, 3.6, 5.5, 0.15, 1.5, COINS, 'paper');
    }
    if (carried && this.once(2, TH.halt + 0.54)) {
      this.emit('thud', cx, cz);
      this.burst(22, seatX, y + 3 * S, seatZ, 3.4, 5, 0.15, 1.5, COINS, 'paper');
    }
    if (t > TH.up) {
      // Gold thrown over him all the way along.
      this.owed += dt * 20;
      for (; this.owed >= 1; this.owed--) {
        const a = rnd(0, 6.28);
        const b = this.props.bits!;
        const i = b.add(seatX + Math.cos(a) * 1.2 * k, y + rnd(4.4, 5) * S, seatZ + Math.sin(a) * 1.2 * k, rnd(-0.5, 0.5), rnd(0, 1), rnd(-0.5, 0.5), rnd(0.12, 0.18) * k, 1.6, COINS[(Math.random() * COINS.length) | 0]);
        b.set(i, rnd(0, 3), a, 0, rnd(-9, 9), 0, 5, 1.2);
        b.flat(i, 0.16, 0.8);
      }
    }

    let j = 0;
    for (const d of this.dancers) {
      if (d.role === 0) continue;
      if (d.slot >= 0) {
        // A bearer: to his corner of it, then under it all the way, hands on its rails.
        const s = d.slot;
        const bx = (s === 0 || s === 2 ? LITTER.x : -LITTER.x) * S;
        const bz = (s === 0 || s === 3 ? -LITTER.z : LITTER.z) * S;
        const wx = cx + this.ux * bx - this.lx * bz;
        const wz = cz + this.uz * bx - this.lz * bz;
        if (!d.arrived) {
          this.run(d, wx, wz, DASH + this.pv, dt, 0.05, this.dir);
          const left = Math.hypot(wx - d.x, wz - d.z);
          // (Caught it up, or under it already when the lens cuts to them. And nobody is ever late for it.)
          if (left < 0.45 || (this.cutNow && t < TH.stop)) d.arrived = true;
          else if (t > TH.come) {
            const most = Math.max(0, 11 * (1 - (t - TH.come) / (TH.stop - TH.come - 0.12)));
            if (left > most) {
              d.x = wx - ((wx - d.x) / left) * most;
              d.z = wz - ((wz - d.z) / left) * most;
            }
            if (most <= 0) d.arrived = true;
          }
          this.act(d, ACT.none);
        }
        if (d.arrived) {
          d.x = wx;
          d.z = wz;
          d.vx = this.ux * this.pv;
          d.vz = this.uz * this.pv;
          d.speed = Math.abs(this.pv);
          d.facing = this.dir;
          d.runPhase = this.stride;
          d.y = toss;
          this.act(d, ACT.carry, dip);
        }
        continue;
      }
      // The others: two bowing out of its way as it comes on, the rest after it, clapping and leaping.
      if (carried && j < 2) {
        this.at(cx, cz, (3.9 + j * 0.6) * k, (j ? 1 : -0.7) * k);
        this.comeIn(d, this.ax, this.az);
        this.run(d, this.ax, this.az, DASH, dt, 0.25, this.dir + Math.PI);
        if (d.speed < TH_V * k + 1.2) {
          d.facing = this.dir + Math.PI;
          this.act(d, t < TH.halt + 0.14 && t > TH.stop ? ACT.bow : ACT.none, j * 1.3);
        } else this.act(d, ACT.none);
      } else {
        const i = j - (carried ? 2 : 0);
        this.at(cx, cz, (carried ? -0.6 - 1.25 * (i % 5) : -2.4 + 1.6 * i) * k, (2.1 + 0.75 * (i % 2) + 0.9 * Math.floor(i / 5)) * k);
        this.comeIn(d, this.ax, this.az);
        this.run(d, this.ax, this.az, DASH, dt, 0.4, Math.atan2(h.z - d.z, h.x - d.x));
        this.act(d, ACT.none);
        if (i % 2 && t < TH.halt) d.style = CELEB.clap;
      }
      j++;
    }
    const w = smoothstep(TH.leap, TH.up, t);
    h.flip = wrapAngle(this.side - this.dir) < 0;
    // (Up there he is as tall as the picture: the lens aims this side of him, so it stands further back.)
    const near = 0.6 * k + 1.5 * k * w;
    this.camLock = t >= SHOW_LENS_AT ? this.side + Math.sign(wrapAngle(this.dir - this.side)) * 0.42 : undefined;
    this.camClose = false;
    // The lens waits a little ahead of him for it to come in, then goes with it.
    this.aimX = (this.tx + this.ux * 1.3 * k) * (1 - w) + (cx + this.ux * (0.2 * k + this.pv * 0.2)) * w + this.lx * near;
    this.aimZ = (this.tz + this.uz * 1.3 * k) * (1 - w) + (cz + this.uz * (0.2 * k + this.pv * 0.2)) * w + this.lz * near;
    this.zone(cx, cz, 3 * k);
    this.zone(cx + this.ux * 4 * k, cz + this.uz * 4 * k, 3.6 * k);
  }

  /** The ride has `m` metres of grass in front of it. */
  roomAhead(m: number): boolean {
    return Math.abs(this.px + this.ux * m) < HALF_L - 0.6 && Math.abs(this.pz + this.uz * m) < HALF_W - 0.6;
  }

  /**
   * T REX RIDE: two fingers in his mouth, and it comes: a T Rex in a saddle, straight through his own team. He vaults on as
   * it goes by, off they gallop along the stand, his hand whirling; it skids round to the lens, rears up and ROARS, and
   * comes down with a stamp that shakes the picture. His mates dive out of its way, then run after it.
   */
  private trexride(dt: number): void {
    const h = this.dancers[0];
    const t = this.t;
    const k = this.k;
    const S = this.size;
    const X = this.props.rex;
    const V = REX.v * k;
    const o = REX_OFF * k;
    const hip = HIP * S;
    // Its run: timed to reach him at RX.meet, eased for him to get on, then flat out until it digs its heels in.
    const start = Math.max(RX.come, RX.meet - this.from0 / (REX_V * k));
    const ahead = this.roomAhead(5.4 * k);
    const want = t < start ? 0 : t < RX.meet - 0.1 ? REX_V : t < RX.sat ? 4.6 : t < RX.skid && ahead ? REX_RUN : 0;
    this.pv += (want * k - this.pv) * Math.min(1, dt * (t < RX.meet - 0.1 ? 60 : want ? 11 : 9));
    this.gone += this.pv * dt;
    const cx = this.tx - this.lx * o + this.ux * (this.gone - this.from0);
    const cz = this.tz - this.lz * o + this.uz * (this.gone - this.from0);
    this.px = cx;
    this.pz = cz;
    this.stride += (this.pv * dt) / (3.3 * k);
    const run = clamp(this.pv / (5 * k), 0, 1);
    const swing = Math.sin(this.stride * Math.PI * 2) * 0.74 * run;
    // Round towards the lens as it stops.
    const turn = Math.sign(wrapAngle(this.side - this.dir));
    this.yaw = this.dir + turn * 0.42 * smoothstep(RX.skid, RX.rear + 0.05, t);
    const skid = smoothstep(RX.skid, RX.skid + 0.12, t) * (1 - smoothstep(RX.rear - 0.06, RX.rear + 0.1, t));
    const rear = smoothstep(RX.rear, RX.roar + 0.06, t) * (1 - smoothstep(RX.shut, RX.stamp, t));
    const roar = smoothstep(RX.roar, RX.roar + 0.1, t) * (1 - smoothstep(RX.shut - 0.12, RX.shut, t));
    const thud = t > RX.stamp ? Math.exp(-(t - RX.stamp) * 7) : 0;
    const shake = roar * Math.sin(t * 74);
    const idle = 1 - run;
    const gallop = Math.sin(this.stride * Math.PI * 4 + 0.6) * run;
    const pitch = 0.075 * gallop + 0.2 * skid + 0.58 * rear - 0.12 * thud + 0.015 * Math.sin(t * 3) * idle + 0.012 * shake;
    // (Its feet stay down: with its legs apart the hips come lower.)
    const drop = REX.hip * (1 - Math.cos(swing)) * 0.8 + 0.7 * thud + 0.5 * skid;
    X.root.visible = t >= RX.come - 0.04;
    X.root.position.set(cx, -drop * V, cz);
    X.root.rotation.y = -this.yaw;
    X.root.scale.setScalar(V);
    X.hips.rotation.z = pitch;
    X.legs[0].rotation.z = swing + 0.32 * skid + 0.12 * rear;
    X.legs[1].rotation.z = -swing + 0.14 * skid - 0.16 * rear;
    X.legs[0].position.y = X.legs[1].position.y = REX.hip + drop * (run > 0.3 ? 0 : 1);
    const nod = -pitch * 0.5 + 0.08 * Math.sin(this.stride * Math.PI * 4) * run + 0.24 * roar - 0.18 * thud - 0.05 + 0.04 * shake + 0.05 * Math.sin(t * 2.1) * idle;
    X.head.rotation.set(0, shake * 0.05 + 0.1 * Math.sin(t * 1.9) * idle * (1 - roar), nod);
    X.jaw.rotation.z = -(0.08 + 0.12 * (0.5 + 0.5 * gallop) * run + roar * (0.86 + 0.05 * shake) + 0.1 * (0.5 + 0.5 * Math.sin(t * 5)) * idle);
    X.tail.rotation.set(0, 0.26 * Math.sin(this.stride * Math.PI * 2 + 0.8) * run + 0.2 * Math.sin(t * 2.7) * idle + 0.03 * shake, -pitch * 0.75 + 0.06);
    X.arms.rotation.z = 0.25 * Math.sin(t * 13) * (run + roar) + 0.35 * roar;

    // Him: the whistle, the vault, and the ride (his hips on the saddle, wherever its back is).
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const sf = (REX.seatX * cp - REX.seatY * sp) * V;
    const seatX = cx + Math.cos(this.yaw) * sf;
    const seatZ = cz + Math.sin(this.yaw) * sf;
    const seatY = (REX.hip - drop + REX.seatX * sp + REX.seatY * cp) * V - hip;
    const leap = RX.sat - 0.36;
    if (t < leap) {
      this.run(h, this.tx, this.tz, DASH, dt, 0.25, this.dir);
      if (h.speed > 3.4 || t < RX.whistle) this.act(h, ACT.none);
      else if (t < RX.whistle + 0.46) this.act(h, ACT.whistle);
      else this.act(h, ACT.beckon, clamp(-wrapAngle(Math.atan2(cz - h.z, cx - h.x) - h.facing), -1.1, 1.1));
      h.y = 0;
      this.sx = h.x;
      this.sz = h.z;
    } else {
      const u = clamp((t - leap) / 0.36, 0, 1);
      h.jumpT = leap;
      h.x = this.sx + (seatX - this.sx) * u;
      h.z = this.sz + (seatZ - this.sz) * u;
      h.y = Math.max(0, seatY * u + 1.1 * k * Math.sin(Math.PI * u) * (1 - 0.4 * u));
      h.vx = h.vz = h.speed = 0;
      h.facing = this.yaw;
      if (u < 1) this.act(h, ACT.leap, u, 0, 0.08);
      else if (t < RX.skid) this.act(h, ACT.ride, pitch, gallop);
      else if (t < RX.stamp) this.act(h, ACT.rear, pitch, 0, 0.14);
      else this.act(h, ACT.whoop, pitch, 0, 0.14);
    }

    // Every footfall: earth and dust off it, a thump under it.
    const fall = Math.floor(this.stride * 2 + 0.5);
    if (fall !== this.beatN && t > RX.come && run > 0.3) {
      this.beatN = fall;
      const s = (fall & 1 ? 1 : -1) * 3.4 * V;
      const fx = cx - this.lx * s;
      const fz = cz - this.lz * s;
      this.burst(4, fx, 0.1, fz, 2.6, 3.6, 0.15, 0.6, TURF, 'clod');
      this.burst(3, fx, 0.14, fz, 1.8, 0.8, 0.32, 0.55, DUST, 'puff');
      if (fall % 2 === 0) this.emit('thud', fx, fz);
    }
    if (this.once(0, RX.whistle + 0.06)) this.emit('whoosh', h.x, h.z);
    if (t > RX.skid && t < RX.rear && this.pv > 1) {
      this.owed += dt * 90;
      for (; this.owed >= 1; this.owed--) {
        const i = this.props.bits!.add(cx + this.ux * V * 3 + rnd(-0.5, 0.5), 0.12, cz + this.uz * V * 3 + rnd(-0.5, 0.5), this.ux * rnd(3, 6), rnd(1, 3.6), this.uz * rnd(3, 6), rnd(0.12, 0.3) * k, 0.6, Math.random() < 0.5 ? TURF[(Math.random() * 4) | 0] : DUST[(Math.random() * 3) | 0]);
        this.props.bits!.set(i, rnd(0, 3), rnd(0, 3), 0, rnd(-6, 6), 0, 10, 0.6);
      }
    }
    const ha = pitch + nod;
    const mf = (REX.neckX * cp - REX.neckY * sp + 9 * Math.cos(ha) + 1.6 * Math.sin(ha)) * V;
    const my = (REX.hip - drop + REX.neckX * sp + REX.neckY * cp + 9 * Math.sin(ha) - 1.6 * Math.cos(ha)) * V;
    const mx = cx + Math.cos(this.yaw) * mf;
    const mz = cz + Math.sin(this.yaw) * mf;
    if (roar > 0.5) {
      // The roar you can see: rings of it out of its mouth, and the dust blown flat in front.
      this.owed += dt * 34;
      for (; this.owed >= 1; this.owed--) {
        const a = this.yaw + rnd(-0.45, 0.45);
        const v = rnd(5, 9) * k;
        const i = this.props.bits!.add(mx + Math.cos(a) * 0.6, rnd(0.15, 0.9), mz + Math.sin(a) * 0.6, Math.cos(a) * v, rnd(0, 0.7), Math.sin(a) * v, rnd(0.1, 0.22) * k, 0.55, DUST[(Math.random() * 3) | 0]);
        this.props.bits!.set(i, 0, a, 0, 2, 0.12 * k, 0, 1.6);
      }
      for (let b = 0; b < 5; b++) if (this.once(8 + b, RX.roar + 0.08 + b * 0.12)) this.ring(mx, my, mz, 0.55 * k, 4.6 * k, 0.45, 0xffffff, this.yaw, 7 * k, clamp(ha - 0.45, -0.1, 0.3));
    }
    if (this.once(1, RX.roar + 0.05)) {
      this.emit('roar', cx, cz);
      this.emit('apex', cx, cz);
    }
    if (this.once(2, RX.stamp)) {
      this.emit('land', cx, cz);
      this.ring(cx + Math.cos(this.yaw) * 0.6, 0.07, cz + Math.sin(this.yaw) * 0.6, 1.4 * k, 15 * k, 0.45, 0xf2ead6);
      this.burst(16, cx, 0.12, cz, 6, 4.6, 0.17, 0.8, TURF, 'clod');
      this.burst(12, cx, 0.16, cz, 6.4, 0.7, 0.4, 0.7, DUST, 'puff');
    }

    for (let j = 1; j < this.dancers.length; j++) {
      const d = this.dancers[j];
      const i = ((j - 1) % 9) * 2;
      const al = (d.x - cx) * this.ux + (d.z - cz) * this.uz;
      const la = -(d.x - cx) * this.lx - (d.z - cz) * this.lz;
      const near = t > start && al > -3.4 * k && al < (3.6 + this.pv * 0.34) * k && Math.abs(la) < 2.5 * k;
      if (near) {
        // Out of its way, whichever side is nearer (never towards the lens once it is on him).
        const s = la < -0.9 * k && t < RX.meet ? -1 : 1;
        this.at(d.x, d.z, 0.5 * k, s * 2.4 * k);
        this.run(d, this.ax, this.az, DASH, dt, 0.1);
        d.arrived = true;
        this.act(d, ACT.scatter, 0, 0, 0.06);
      } else if (!d.arrived && t < RX.sat) {
        // In its road, waving at him, with no idea what is coming.
        this.at(this.tx, this.tz, REX_MATES[i] * k, REX_MATES[i + 1] * k);
        this.comeIn(d, this.ax, this.az);
        this.run(d, this.ax, this.az, DASH, dt, 0.3, Math.atan2(h.z - d.z, h.x - d.x));
        this.act(d, ACT.none);
      } else {
        // After it, whooping, and round behind it when it stops.
        this.at(cx, cz, REX_AFTER[i] * k, REX_AFTER[i + 1] * k);
        this.run(d, this.ax, this.az, DASH * 0.86, dt, 0.5, Math.atan2(h.z - d.z, h.x - d.x));
        this.act(d, d.speed > 1.4 ? ACT.scatter : ACT.none, 0, 0, 0.16);
      }
      this.clearOfRex(d, k);
    }
    const w = smoothstep(RX.meet - 0.1, RX.sat + 0.5, t);
    h.flip = wrapAngle(this.side - this.dir) < 0;
    this.camLock = t >= SHOW_LENS_AT ? this.side + Math.sign(wrapAngle(this.dir - this.side)) * 0.34 : undefined;
    this.camClose = false;
    const lead = 0.6 * k + this.pv * 0.2;
    this.aimX = (this.tx + this.ux * 1.9 * k) * (1 - w) + (cx + this.ux * lead) * w;
    this.aimZ = (this.tz + this.uz * 1.9 * k) * (1 - w) + (cz + this.uz * lead) * w;
    this.zone(cx + this.ux * 0.8 * k, cz + this.uz * 0.8 * k, 3.7 * k);
    this.zone(cx + this.ux * (3 * k + this.pv * 0.4), cz + this.uz * (3 * k + this.pv * 0.4), 2.6 * k);
  }

  /** Nobody inside the T Rex: a mate against its flank or its tail is moved out to the side of it. */
  private clearOfRex(d: Dancer, k: number): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const al = (d.x - this.px) * c + (d.z - this.pz) * s;
    const la = -(d.x - this.px) * s + (d.z - this.pz) * c;
    const half = (al > 2.2 * k || al < -1.2 * k ? 1.05 : 1.35) * k;
    if (al < -3.5 * k || al > 4 * k || Math.abs(la) >= half) return;
    const to = (la >= 0 ? half : -half) - la;
    d.x -= s * to;
    d.z += c * to;
  }

  /**
   * Nobody in a showpiece's way: anyone else still drawn on the pitch (the side that conceded, the keepers) steps out of
   * the props' space and off the line from the lens to him, running as he goes. Only where he is drawn: his own walk,
   * and the sim, know nothing of it.
   */
  private makeRoom(f: Float32Array, dt: number): void {
    const n = this.zoneN;
    // (On the cut to him they are simply out of it: nobody saw where they were.)
    const cut = this.cutNow;
    for (let i = 0; i < 22; i++) {
      const o = i * PF;
      if (this.inCast[i] || f[o + 4] === SENT_OFF_CODE) continue;
      if (dt > 0) {
        this.room(f[o], f[o + 1], n);
        const wx = this.ax - f[o] - this.off[2 * i];
        const wz = this.az - f[o + 1] - this.off[2 * i + 1];
        const d = Math.hypot(wx, wz);
        const m = cut ? d : Math.min(d, this.t > 0.3 ? SHOVE_V * dt : 0);
        if (d > 1e-4) {
          this.off[2 * i] += (wx / d) * m;
          this.off[2 * i + 1] += (wz / d) * m;
        }
        this.offRun[i] = (this.offRun[i] + m / (STRIDE * 2)) % 1;
        if (m > 0.02 && !cut) f[o + 7] = Math.max(f[o + 7], m / dt);
      }
      f[o] += this.off[2 * i];
      f[o + 1] += this.off[2 * i + 1];
      f[o + 6] = (f[o + 6] + this.offRun[i]) % 1;
    }
  }

  /** Where someone at (x, z) would have to be to be out of the way of the first `n` zones and the lens: into ax, az. */
  private room(x: number, z: number, n: number): void {
    const h = this.dancers[0];
    let qx = x;
    let qz = z;
    for (let i = 0; i < n; i++) {
      const cx = this.zones[3 * i];
      const cz = this.zones[3 * i + 1];
      const r = this.zones[3 * i + 2];
      const dx = qx - cx;
      const dz = qz - cz;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      const k = d > 1e-3 ? r / d : 0;
      qx = cx + (k ? dx * k : -this.lx * r);
      qz = cz + (k ? dz * k : -this.lz * r);
    }
    if (this.camLock !== undefined && this.close()) {
      const k = this.k;
      if (isRide(this.id)) {
        // The lens goes along with a ride: the whole strip it looks across, start to finish, is cleared at once. Over to
        // the far side of the ride, or in behind the lens if that is nearer (and there is pitch there).
        const al = (qx - this.tx) * this.ux + (qz - this.tz) * this.uz;
        const to = (qx - this.tx) * this.lx + (qz - this.tz) * this.lz;
        if (al > -6 * k && al < 26 * k && to > -4.6 * k && to < 14 * k) {
          const back = 14.2 * k - to;
          const over = Math.abs(qx + this.lx * back) > HALF_L - 1 || Math.abs(qz + this.lz * back) > HALF_W - 1;
          const by = to > 5 * k && !over ? back : -5 * k - to;
          qx += this.lx * by;
          qz += this.lz * by;
        }
      } else {
        // Off the line from the lens to him, the whole width of the picture this side of him.
        const lx = h.x - this.camX;
        const lz = h.z - this.camZ;
        const l = Math.hypot(lx, lz) || 1;
        const dx = qx - this.camX;
        const dz = qz - this.camZ;
        const u = (dx * lx + dz * lz) / (l * l);
        const side = (dx * -lz + dz * lx) / l;
        const half = Math.max(2.8, 1.4 + l * u * (this.wide ? 0.74 : 0.26));
        if (u > -0.12 && u < 1 && Math.abs(side) < half) {
          const to = (side >= 0 ? half : -half) - side;
          qx += (-lz / l) * to;
          qz += (lx / l) * to;
        }
      }
    }
    if (qx !== x || qz !== z) {
      qx = clamp(qx, -HALF_L + 0.6, HALF_L - 0.6);
      qz = clamp(qz, -HALF_W + 0.6, HALF_W - 0.6);
    }
    this.ax = qx;
    this.az = qz;
  }

  /** The referee gives a showpiece room as well (`r`: where he is; MatchView.updateReferee walks him back after it). */
  giveWay(r: { x: number; z: number }, dt: number): void {
    if (!this.active || !isShow(this.id) || dt <= 0) return;
    const h = this.dancers[0];
    this.zone(h.x, h.z, 3.6 * this.k);
    this.room(r.x, r.z, this.zoneN);
    const d = Math.hypot(this.ax - r.x, this.az - r.z);
    if (d < 1e-4) return;
    const m = this.cutNow ? 1 : Math.min(d, SHOVE_V * dt) / d;
    r.x += (this.ax - r.x) * m;
    r.z += (this.az - r.z) * m;
  }

  /**
   * The cast's own poses, over the ordinary ones MatchView has just given them (`men` by player index): call it once they
   * are all posed. A change of act is a quick cross-fade from the joints last drawn. What he wears goes on him here.
   */
  dress(men: readonly Footballer[], dt: number): void {
    if (!this.active || !isShow(this.id)) return;
    for (const d of this.dancers) {
      const man = men[d.idx];
      if (!man) continue;
      if (d.man !== man) {
        d.man = man;
        d.joints = man.rig;
        d.shown = new Float32Array(JOINT_N);
        d.from = new Float32Array(JOINT_N);
        readJoints(d.joints, d.shown);
        d.was = ACT.none;
        d.fade = 1;
        if (d.role === 0 || d.part) this.props.mount(this.id, d.joints, d.part);
      }
      const j = d.joints!;
      const shown = d.shown!;
      if (d.act !== d.was) {
        d.from!.set(shown);
        d.fade = 0;
        d.was = d.act;
      }
      d.fade = Math.min(1, d.fade + (d.fadeS > 0 ? dt / d.fadeS : 1));
      if (d.act === ACT.none && d.fade >= 1) {
        readJoints(j, shown);
        continue;
      }
      readJoints(j, this.now);
      actPose(d.act, this.now, this.t, d.u, d.v);
      if (d.flip && d.act !== ACT.none) flipJoints(this.now);
      if (d.fade < 1) {
        mixJoints(this.want, d.from!, this.now, 1 - (1 - d.fade) * (1 - d.fade));
        shown.set(this.want);
      } else shown.set(this.now);
      writeJoints(j, shown);
    }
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
  run(d: Dancer, tx: number, tz: number, vmax: number, dt: number, stopR = 0.4, face: number | null = null): boolean {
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

  emit(kind: CelebCue['kind'], x: number, z: number): void {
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

/** One loop of a showpiece on a stage: the show, then a breath on its last picture (s). */
const STAGE_REST_S = 0.7;
/** How big each is played there (1: life size), and how far from the middle a mate may stand (m: the stage is 4.8 m square). */
const STAGE_SIZE: Record<ShopCelebrationId, number> = {
  jetpack: 0.82, djdrop: 0.74, throne: 0.74, trexride: 0.62, ufolift: 0.58, racecar: 0.72, cannon: 0.68, rockstar: 0.7, surfwave: 0.7,
};
const STAGE_HALF = 2.15;

/**
 * A showpiece on a small stage of its own (the SHOP's: ui/shopStage.ts), played by the very same choreography as in a
 * match: add `group` to the scene, then play() every frame with the men who are in it, the star first. The ground runs
 * back under them, so the picture stays over the middle of the stage however far they ride.
 */
export class ShowpieceStage {
  private readonly rig = new CelebrationRig();
  private readonly f = new Float32Array(22 * PF);
  private id = '';
  private t = 0;
  private fx = 0;
  private fz = 0;
  private scale = 1;
  private men: readonly Footballer[] = [];
  private readonly pose: PoseInput = {
    state: PSTATE.celebrate, stateT: 0, speed: 0, runPhase: 0, kickT: 0, kickLeg: 1, lean: 0, diveDir: 0, headerT: 0,
    celebrate: 0, y: 0, keeper: false, hasBall: false, look: 0, turn: 0, dt: 0,
  };

  /** `lens`: which way the stage's lens is from its middle (rad: atan2 of its z and x); the club's two colours and letters. */
  constructor(private readonly lens: number, c1: number, c2: number, word: string) {
    this.rig.props.dress(c1, c2, word);
    this.rig.props.overPage = true;
  }

  get group(): CelebProps['group'] {
    return this.rig.props.group;
  }

  static has(id: string): boolean {
    return isShow(id as CelebrationLookId);
  }

  /** Pose `men` `t` s into celebration `id`'s loop (`dt` 0: a still). False, and nothing drawn, if it is not one of these. */
  play(id: string, t: number, dt: number, men: readonly Footballer[]): boolean {
    if (!isShow(id as CelebrationLookId)) {
      this.stop();
      return false;
    }
    const at = t % (HOLD_S[id as ShopCelebrationId] + STAGE_REST_S);
    if (id !== this.id || at < this.t || !this.rig.active) this.start(id as ShopCelebrationId, men);
    const still = dt <= 0;
    while (this.t < at - 1e-6) {
      const s = Math.min(1 / 60, at - this.t);
      this.t += s;
      this.rig.apply(this.f, s);
    }
    const R = this.rig;
    // The middle of the picture: him, eased, so a leap or a loop goes across it and not the ground under it.
    const k = still ? 1 : Math.min(1, dt * 5);
    // (A still has nowhere to lead to: him in the middle of his tile.)
    const lead = still ? 0 : CAM_LEAD_S;
    const wx = this.f[0] + R.heroVx * lead;
    const wz = this.f[1] + R.heroVz * lead;
    this.fx += (wx - this.fx) * (this.t < 0.1 ? 1 : k);
    this.fz += (wz - this.fz) * (this.t < 0.1 ? 1 : k);
    this.group.visible = true;
    this.group.position.set(-this.fx, 0, -this.fz);
    const p = this.pose;
    for (let i = 0; i < men.length; i++) {
      const o = i * PF;
      const m = men[i];
      const f = this.f;
      m.scaleK = this.scale;
      const x = f[o] - this.fx;
      const z = f[o + 1] - this.fz;
      // (A mate never stands off the edge of it.)
      m.group.position.set(i ? clamp(x, -STAGE_HALF, STAGE_HALF) : x, 0, i ? clamp(z, -STAGE_HALF, STAGE_HALF) : z);
      m.group.rotation.set(0, -f[o + 3], 0);
      p.y = f[o + 2]; p.stateT = f[o + 5]; p.runPhase = f[o + 6]; p.speed = f[o + 7]; p.kickT = f[o + 8]; p.celebrate = f[o + 13];
      p.dt = still ? 0 : dt;
      m.pose(p, t + i * 0.37);
    }
    R.dress(men, still ? 1 : dt);
    return true;
  }

  private start(id: ShopCelebrationId, men: readonly Footballer[]): void {
    this.scale = STAGE_SIZE[id];
    const cast = men.map((_, i) => ({
      idx: i, x: i ? Math.cos(this.lens + Math.PI + (i - 2.5) * 0.5) * 3.4 * this.scale : 0, z: i ? Math.sin(this.lens + Math.PI + (i - 2.5) * 0.5) * 3.4 * this.scale : 0,
      facing: this.lens, vx: 0, vz: 0, runPhase: (i * 0.37) % 1,
    }));
    this.id = id;
    this.men = men;
    this.t = 0;
    this.fx = this.fz = 0;
    this.rig.size = CHAR_SCALE * this.scale;
    this.f.fill(0);
    for (let i = 0; i < 22; i++) this.f[i * PF + 4] = i < men.length ? PSTATE.celebrate : SENT_OFF_CODE;
    this.rig.begin(id, 0, cast, 1, this.lens);
  }

  /** Off the stage: the props hidden, the men their own size again. */
  stop(): void {
    if (this.id) this.rig.end();
    this.id = '';
    for (const m of this.men) m.scaleK = 1;
    this.men = [];
    this.group.visible = false;
  }

  dispose(): void {
    this.rig.dispose();
  }
}
