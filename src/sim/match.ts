import { angleDiff, clamp, dist2, pointSegDist, turnToward } from '../core/math';
import { Rng } from '../core/rng';
import {
  assistLevel, crossAim, crossTarget, CURL_SPIN, CURLER_MIN_D, FINESSE_CURL, FINESSE_MAX_POWER, humanThroughTarget, isCrossPosition, onTarget, passAimPoint,
  pickReceiver, resolveKick, shotQuality, stickCurl, throwInPlan,
} from './actions';
import { assistRun, intercept, isCrossingRestart, makeBrain, meetSpot, penaltyWaitSpot, setPieceAim, setPieceAimAt, setPieceReady, setPieceRunnerAt, setPieceTargets, updateTeamAI, type TeamBrain } from './ai';
import {
  deliveryShape, FK_AUTO_POWER, freeKickLaunch, newFkAim, newZoneAim, steerFreeKick, steerZone, WALL_JUMP_AT, WALL_JUMP_VY, wallRadius, wallTop, zoneBounds,
  type FkAim, type FkAimState, type ZoneAimState,
} from './setPiece';
import { headerAtGoal, knuckleLaunch, knuckleOn, naturalPass, pickReceiver as pickPassMate, reaimShot, ROLL_CURL_DECAY, WILD_LIFT, type Launch } from './actions';
import { Ball, groundPassSpeed, type BallHit } from './ball';
import { blitzClear, blitzGoal, blitzNoSlide, blitzSeek, blitzStep, blitzTackle, effectLeft, megaHands } from './blitz';
import {
  AssistState, autoRun, carrierGuard, closeTouch, humanDribble, humanTackle, KNOCK_TAP, knockAssist, PRESS_GAIN, PRESS_GAP, PRESS_LEAD, pressSteal,
  TOLD_CLEAN, TOLD_REACH,
  standingFoulChance, standingTackleChance, STAND_REACH, STALL_S, tackleClosing, vsHuman, HUMAN_SLIDE_BOOST, HUMAN_SLIDE_MIN,
  HUMAN_SLIDE_REACH, HUMAN_SLIDE_T, humanSlideFoul, MISS_COOLDOWN, MISS_PACE, missCue,
} from './dribble';
import { fakeShot, humanSkill, SkillState, skillGoal, skillTells } from './skills';
import { wetPatches, weatherStep, type WeatherKind, type WetPatch } from './weather';
import { coachStep, type CoachState } from './coach';
import { hypeStep, superArmed, superLaunch, superLive, SUPER_REACH } from './hype';
import {
  AIR_DRAG, BALL_R, BOX_DEPTH, BOX_W, DT, GOAL_H, GOAL_W, GRAVITY, HALF_L, HALF_W, JOG_SPEED, KICK_WINDUP,
  PEN_SPOT, ROLL_A, ROLL_B, SEP_MATE, SEP_OPP, SHOT_TEMPO, SIX_DEPTH, SIX_W, SPIN_DECAY, SPRINT_SPEED, TEMPO, DDA_TACKLE, KEEPER_BOOST,
} from './constants';
import { FORMATIONS, kickoffSlot, type Slot } from './formations';
import { clearOfPenalty, freeKickWall, HUMAN_KEEPER_HOLD, inOwnBox, isDirectFreeKick } from './keeper';
export { HUMAN_KEEPER_HOLD };
import { FATIGUE_REF_HALF, Player, type KickOrder } from './player';
import { STUMBLE_BUMP, STUMBLE_LOST } from './player';
import {
  HUMAN_WINDOW, INTRO_BEAT, KICK_TIMEOUT, RESULT_BEAT, aiPenaltyAim, divePlan, keeperGuess, lineupSpot, newPenAim, nextTurn, PEN_AIM_H0,
  penaltyLaunch, penaltyTell, predictCrossing, shootoutWinner, steerPenAim, takerOrder, type KeeperDive, type KickHow, type PenAim,
  type PenAimState, type ShootoutState,
} from './shootout';
import type { AssistLevel, FormationId, MatchMode, PowerUp, PowerUpKind, KickKind, MatchEvent, PlayerDef, RestartKind, ShotStyle, Side, TeamDef } from './types';

export type Phase = 'kickoff' | 'play' | 'out' | 'restart' | 'goal' | 'halftime' | 'fulltime' | 'shootout';

export interface MatchConfig {
  home: TeamDef;
  away: TeamDef;
  /** Real seconds per half. */
  halfLength: number;
  /** 0 (Sunday league) .. 4 (legend). */
  difficulty: number;
  humanSide: Side | -1;
  /**
   * Both sides human (an online match: src/net/lockstep.ts): which sides a human plays, overriding humanSide for
   * everything the sim does (each side then gets its own controls, assists and switching: Match.ctl, and its pad
   * from Match.step's pair). humanSide then only names this machine's player (the view: HUD, camera, markers),
   * so two peers with different humanSides still run the very same match.
   */
  humanSides?: [boolean, boolean];
  seed?: number;
  /**
   * Optional per-side AI difficulty (0..4) overriding `difficulty` for that side's AI.
   * Used for AI-vs-AI balancing; the default keeps both sides on `difficulty`.
   */
  sideDifficulty?: [number, number];
  /** 'classic' (default) or 'blitz' (power-up pickups; see PowerUpKind). */
  mode?: MatchMode;
  /** Match weather, agreed by online peers; only marked wet patches affect hard sprint reversals. */
  weather?: WeatherKind;
  /** The player's very first match: the kick-off waits for a button, the AI eases off in the first minute. */
  firstMatch?: boolean;
  /**
   * Dynamic difficulty: 0 = none, up to 1 = the AI eases right off against the human (career loss streaks,
   * the first matches). Scales the AI's press, tackle and finishing against the human side only.
   */
  assist?: number;
  /** Club Run perks (and anything else that sets a match up): a starting score. */
  startScore?: [number, number];
  /** Club Run perk: a keeper boost per side (0..1, added to that keeper's reach and reactions). */
  keeperBoost?: [number, number];
  /** Club Run perk: that side's first goal counts double. */
  goldenFirst?: Side;
  /** Club Run perk (Blitz): the power-up each side holds at kick-off. */
  startPower?: [PowerUpKind | null, PowerUpKind | null];
  /** Cup tie: level at full time goes straight to a penalty shootout (no extra time). */
  knockout?: boolean;
  /** The offside law is enforced (default true). See Match.offside. */
  offside?: boolean;
  /**
   * HYPE meters and the SUPER SHOT they earn (sim/hype.ts): on for the human's classic matches and online ones.
   * Off (the default) the sim never reaches hype.ts, so AI v AI and the lockstep baselines are unchanged.
   */
  hype?: boolean;
  /**
   * The AI coach (sim/coach.ts): an AI side playing a human changes its formation, mentality and style with the
   * scoreline and the flow of the match, and to cover the way his goals keep coming. Tactics only, no random draws.
   * On for the human's own matches (not a moment, a drill or his first match); off by default.
   */
  coach?: boolean;
}

/** Held button state from the input layer, move vector already in world space. */
export interface Pad {
  mx: number;
  mz: number;
  sprint: boolean;
  pass: boolean;
  shoot: boolean;
  through: boolean;
  /**
   * Optional: the stick is keyboard / d-pad (true) or an analog stick / touch thumbstick (false).
   * Left out, the sim guesses from the vector (isDigitalStick). Keys turn a free-kick / corner aim
   * gradually instead of snapping it to eight directions, and slide a penalty's aim point (steerPenAim).
   */
  digital?: boolean;
  /** Blitz mode: use the held power-up (optional; a press, not a hold). */
  power?: boolean;
  /** SKILL: a skill move with the ball (optional; a press, not a hold: skills.ts). */
  skill?: boolean;
  /**
   * Optional: AUTO SPRINT (the touch thumbstick, Settings > Controls): the stick pushed all the way sprints without
   * SPRINT (dribble.ts autoRun). The button's own presses (the knock-on's double tap, a TACKLE tap with it held) stay its.
   */
  autoSprint?: boolean;
}

export interface Restart {
  kind: RestartKind;
  side: Side;
  x: number;
  z: number;
  taker: number;
  wait: number;
  /** An indirect free kick (given for offside): it can't go straight in. */
  indirect?: boolean;
}

export interface Stats {
  shots: [number, number];
  onTarget: [number, number];
  possession: [number, number];
  passes: [number, number];
  tackles: [number, number];
  corners: [number, number];
  fouls: [number, number];
  saves: [number, number];
  /** Times each side was caught offside. */
  offsides: [number, number];
}

export interface GoalRecord {
  side: Side;
  scorer: number;
  name: string;
  minute: number;
  own: boolean;
}

export const EMPTY_PAD: Pad = { mx: 0, mz: 0, sprint: false, pass: false, shoot: false, through: false };

/** Match.step's input is a pair of pads by side (both sides human) rather than the one human's pad. */
export function isPadPair(p: Pad | readonly [Pad, Pad]): p is readonly [Pad, Pad] {
  return Array.isArray(p);
}

/** How fast (rad/s) keyboard / d-pad input turns a set-piece aim (~60 degrees a second). */
export const AIM_TURN = Math.PI / 3;

/**
 * Does this (world-space) stick vector look like keyboard / d-pad input: full length and along one of
 * the eight 45-degree directions? The pad reaches the sim through the camera, so the directions are
 * checked against the world axes (the broadcast camera) and against `ref` (the default aim, which a
 * behind-the-ball set-piece camera looks along, give or take a few degrees). A full-tilt analog stick
 * held exactly on one of those lines reads as digital too; the input layer can say for sure with
 * Pad.digital.
 */
export function isDigitalStick(mx: number, mz: number, ref = 0): boolean {
  const l = Math.hypot(mx, mz);
  if (Math.abs(l - 1) > 0.02) return false;
  const a = Math.atan2(mz, mx);
  const off45 = (x: number) => {
    const k = x / (Math.PI / 4);
    return Math.abs(k - Math.round(k)) * 45;
  };
  return off45(a) < 2 || off45(a - ref) < 6;
}

/** A won assisted standing tackle (the human's) comes away with the ball this often (plus his defending x 0.3). */
const ASSISTED_CLEAN = 0.65;
/** Chance a contested header ends in a foul by the player who lost it. */
const AERIAL_FOUL = 0.21;
/** A shot passing this close (m) to an outfield body is usually blocked. */
const BODY_BLOCK = 0.5;
/** Header leap: ~0.49 m apex ~0.23 s after take-off (players fall at 18 m/s²). */
const HEADER_VY = 4.2;
/** Take off when the ball is this far (s) from the head, so contact comes around the apex. */
const HEADER_LEAD = 0.28;
/** A ball above this height (m) at the head needs a leap; lower ones are headed standing. */
const HEADER_JUMP_Y = 1.75;
/** A goal off a defender or keeper within this long (s) of an on-target shot is the shooter's. */
const SHOT_CREDIT = 1.3;
/**
 * Benefit of the doubt (m), body centre to body centre: level, or within about half a (chunky, ~1 m
 * wide) body of level, is onside.
 */
export const OFFSIDE_TOL = 0.8;
/**
 * The AI's missed standing tackles and slides give a foul this much as often (round 13: the shape's presser is on the
 * ball more, a possession side holds it longer, and AI v AI fouls went from ~4 to ~5.2 a match, past the 3-5 band).
 */
// Longer live-clock matches keep the same challenge frequency and success, with fewer mistimed AI contacts.
const AI_FOUL_K = 0.66;
/** Athletic edge per AI difficulty level above/below 2 (the human side is never scaled). */
const AI_PACE_EDGE = 0.02;
/** The human side's keeper bonus at EASY (0.6), and how much of it goes per difficulty level (see keeperBonus). */
const HUMAN_KEEPER_BONUS = 0.01;
const HUMAN_KEEPER_SLOPE = 0.01;
/** Standing tackles are won a little less often than they used to be (more attacks reach the box). */
const TACKLE_WIN = 0.85;
/** A man who has just lost the ball to a tackle, the human's to the AI or the AI's to the human, can't tackle for this long (s). */
const LOST_LOCK = 0.8;
/** A standing tackle's jab of the boot lasts this long (s), the foot planted to this share of his pace (see poke). */
const POKE_T = 0.25;
const POKE_PLANT = 0.5;
/** Seconds the referee waits to see whether the fouled side keeps the ball (advantage). */
const ADVANTAGE_WINDOW = 1.5;
/** Free kick / penalty run-up: the taker waits this far behind the ball and off to one side (m). */
const RUNUP_BACK = 1.5;
const RUNUP_SIDE = 0.9;
/** ... and steps in to strike it at this pace (m/s). */
const RUNUP_SPEED = 5.5;
/** The run-up spot stays at least this far (m) to his side of the ball-goal line, however he aims. */
const RUNUP_LENS_CLEAR = 0.8;
/** AI managers look at their bench at the first dead ball after these minutes (second half)... */
const AUTO_SUB_MINUTES = [60, 75];
/**
 * ... and a side that still hasn't made a change by this minute makes one at the next dead ball
 * whatever the legs look like (the most tired outfielder comes off): every AI bench gets used. (Was 70',
 * checked only as the ball went out, so it landed at 72-77'; from 66' on it's checked on every step the
 * ball is dead and lands by ~70'.)
 */
export const FORCED_SUB_MINUTE = 66;
/**
 * A driven corner (SHOOT): whipped at the near-post zone short of full power (a softer driven ball hangs a
 * touch longer: DRIVEN_HANG in actions.ts, ~10% here), dropping to ~1 m at the runner (so it's met, not
 * flashed across the box and out for a throw on the far side). Was 0.75 (which only labelled the kick).
 */
const DRIVEN_POWER = 0.65;
const DRIVEN_LAND = 1.0;
/** The human's man heads a ball dropping onto him on his own (no button) from this close (m): see crossControl. */
const AUTO_HEADER_D = 3.2;
/**
 * Cross control (round 9, the owner: "when I cross the ball right, the player automatically headers it, I want
 * him to be able to control and move with it"): with the stick pushed past CUSHION_STICK, a ball in the air
 * (above the first touch's 1.05 m, below CUSHION_TOP m plus his jump) reaching within CUSHION_R m of his body is
 * brought down, chest / thigh / a header to his own feet, and dropped CUSHION_MIN + CUSHION_K x its pace
 * (at most CUSHION_MAX) m ahead into the stick's way, from CUSHION_DROP_Y m; he keeps it (Match.cushion). An
 * opponent within CONTEST_R m of the ball who's going for it too wins it CONTEST_LOSE of the time.
 */
const CUSHION_STICK = 0.3;
const CUSHION_TOP = 2.3;
const CUSHION_R = 0.95;
const CUSHION_MIN = 0.6;
const CUSHION_MAX = 1.2;
const CUSHION_K = 0.035;
const CUSHION_DROP_Y = 0.8;
const CONTEST_R = 1.3;
const CONTEST_LOSE = 0.5;
/**
 * The aerial lock (2026-10-04, the owner: "if the ball is up in the air and im trying to run to it it should kind of
 * lock me to run towards it just like in DLS"). A loose ball in the air (its flight still to top AIR_MIN_Y m: a lofted
 * pass, a clearance, a cross, a goal kick, a parry; never a shot still on its way) that the human's man is steered
 * towards (the stick within AIR_CONE of the way to where he meets it, ai.intercept, no more than AIR_RANGE m off) is
 * his to meet: he runs to that spot flat out whatever the thumb's wobble, sets himself under it and watches it down
 * (HumanCtl.air: the render rings the spot). A clear push elsewhere (past AIR_BREAK of that way for AIR_BREAK_T s)
 * breaks it, and it isn't taken again for AIR_RELOCK s. Meeting it, locked: with nobody of theirs near he brings it
 * down (crossControl's cushion, and a first touch off the ground is a clean one); with a man of theirs within
 * AIR_DUEL_R m of the spot he goes up for it on his own (a header on to the best-placed mate up field, at goal with a
 * sight of it, clear of our end when it is their ball in there), and gets AIR_DUEL_EDGE on the draw for a contact the two
 * of them reach together; a cushion he does take is lost to a man going for it AIR_CONTEST as often.
 */
const AIR_MIN_Y = 1.3;
const AIR_CONE = (65 * Math.PI) / 180;
const AIR_BREAK = (100 * Math.PI) / 180;
const AIR_BREAK_T = 0.15;
const AIR_RELOCK = 0.4;
const AIR_RANGE = 28;
const AIR_DUEL_R = 2.6;
const AIR_DUEL_T = 0.55;
/**
 * ... and with a man of theirs near where it comes down he doesn't wait for it to drop to him (ai.intercept's 2.1 m):
 * he goes to the first point he can reach with the ball still within a leaping header's reach (AIR_HEAD_Y m), and meets
 * it there, in the air, ahead of the man waiting under it.
 */
const AIR_HEAD_Y = 2.85;
export const AIR_DUEL_EDGE = 1.5;
const AIR_CONTEST = 0.5;
/** A zonal defender at a corner heads away a delivery that passes this close (m) and this low (m). */
const ZONAL_HEAD_R = 1.2;
const ZONAL_HEAD_Y = 2.2;
/**
 * Defending a ball in the air into our end (their corner or free kick, a cross): the owner (2026-09-30) "it is very
 * hard to clear there should be where u can just clear the ball". Any of PASS / SHOOT / THROUGH is a clearance:
 * the human's man runs to meet it and heads (or hooks) it up field and wide, anything within CLEAR_REACH m of him
 * below CLEAR_TOP m (plus his leap); the press holds while the ball is in the air, up to CLEAR_BUFFER s (a corner takes 1-1.5 s to come in). With no press, a ball that comes
 * through within ZONAL_HEAD_R of him in our box is cleared anyway, as his zonal team-mates do. CLEAR_ZONE: how far
 * (m) out from our goal line it applies.
 */
const CLEAR_ZONE = 30;
const CLEAR_REACH = 2.4;
const CLEAR_TOP = 2.7;
const CLEAR_BUFFER = 2;
/** ... unless an attacker is within this (m) of it too: then it's a contest for the first-time contact. */
const ZONAL_CONTEST_R = 2;
/**
 * How much of the stick moves the human's man while he charges a shot with the ball at his feet (round 8:
 * at 0.3 he stood planted for up to 0.85 s and two thirds of human shots were blocked or cleared).
 */
const SHOOT_CHARGE_MOVE = 0.6 / TEMPO;
/**
 * SHOOT held this long (s) fills the power bar (it was 0.85 s). Match.shootCharge counts in SHOOT_BAR units
 * of a full bar (shootCharge / SHOOT_BAR is the bar, 0..1, as the HUD reads it).
 */
export const SHOOT_FULL_T = 0.5;
export const SHOOT_BAR = 0.85;
/**
 * The human's assisted receive runs flat out onto a ground pass (at a sprint when the meeting point is further
 * than RECEIVE_SPRINT m, or an opponent is within RECEIVE_MARKED m of it): he steps to the ball, off his man.
 * (A ball in the air he attacks as before: a sprint from 2.5 m.)
 */
const RECEIVE_SPRINT = 1.2;
const RECEIVE_MARKED = 3.5;
/**
 * ... to a point on the ball's line he can reach this long (s) before the ball (receivePoint): he's set and
 * square to it as it comes, rather than meeting it head-on at 20 m/s and missing it (round 10, the owner's
 * winger: 5 of 29 passes out to the wing rolled into touch off exactly that).
 */
const RECEIVE_EARLY = 0.3;
/**
 * ... unless one of theirs can reach the ball's line within RECEIVE_CONTEST s of it reaching that point: then
 * it's a race, at the ball along its line (RACE_EAGER s ahead of the earliest point he can just reach when he's
 * on the line, within RACE_ONLINE m of it), the way a marker on his back is beaten to it. (Waiting for it lost
 * a race a man 4 m behind him in the lane won; racing ahead of the point from the side went past the ball:
 * 6% more of the human's THROUGH presses to the other side in tests/human.test.ts.)
 */
const RECEIVE_CONTEST = 0.5;
const RACE_EAGER = 0.25;
const RACE_ONLINE = 1.5;
/**
 * The set spot: he eases in over RECEIVE_EASE m and sprints to it only from more than RECEIVE_SET_SPRINT m
 * (a sprint to a spot 2.4 m off overshot it by 1.2 m and the ball went by), and it stays his spot while he's
 * within RECEIVE_HOLD m of it.
 */
const RECEIVE_EASE = 2;
const RECEIVE_SET_SPRINT = 3;
const RECEIVE_HOLD = 2;
/**
 * Steering onto the pass (round 13, the owner: "when i pass it down the line to player running and hes moving with
 * wasd, sometimes it goes past him ... very very very very annoying"). With the stick pushed (the assisted receive is
 * off: he let go after the pass and pressed on again), the run is bent STEER_RECV_BLEND of the way towards his
 * meeting point with the ball (receivePoint), the stick still the bias; fully within STEER_RECV_FULL rad of that
 * point's direction, fading to nothing at STEER_RECV_OFF (he's clearly choosing to go elsewhere). He sprints to it
 * when it's more than RECEIVE_SPRINT m off. (Before: 13% of such balls down the line received, 0% with the stick 25
 * degrees inside: tests/receive.test.ts.)
 */
const STEER_RECV_BLEND = 0.65;
const STEER_RECV_FULL = (60 * Math.PI) / 180;
const STEER_RECV_OFF = (80 * Math.PI) / 180;
/** steerPoint: the first point his way he can reach this long (s) before the ball; he's paced to be there STEER_ARRIVE s before it. */
const STEER_SPARE = 0.2;
const STEER_ARRIVE = 0.15;
const STEER_NEAR = 1.6;
const STEER_SQUARE = 1.5;
const STEER_PACE = 0.85;
/**
 * The receive magnet: a ground pass of the human's to his man (below RECV_MAGNET_Y m) within RECV_MAGNET_R m of his
 * body is his first touch (checkPossession), and over its last RECV_BEND_D m it bends towards his foot (at most
 * RECV_BEND_ACC m/s² across its line), unless he's steering more than RECV_AWAY rad off the way to its line (clearly away).
 */
export const RECV_MAGNET_R = 1.3;
const RECV_MAGNET_Y = 0.55;
const RECV_BEND_D = 3;
const RECV_BEND_ACC = 14;
const RECV_AWAY = (150 * Math.PI) / 180;
/**
 * The receive lock (round 14, a playtester: "when you pass you have to wait for your player to receive the ball before you
 * run ... i tried changing direction as im receiving the ball / but it doesnt work the guy just runs off without the
 * ball"). While a ball of his side's is on its way to the man the human controls (receiveLocked), the sim runs him onto
 * it (the assisted receive's meeting point, receivePoint) whatever the stick says, and the stick is his first touch's
 * way (firstTouch / cushion). It lets go once he has it, one of theirs touches it, it's dead, it's been going LOCK_T s,
 * it's slower than LOCK_MOVING m/s, or he can't get to it in play (lockReachable: at a sprint, within LOCK_REACH m of it,
 * no more than LOCK_LATE s after it). (Before, with the stick let go after the tap and then held one of 8 ways: 92%
 * taken, the touch within 35 degrees of the stick 71%: tests/receiveLock.test.ts.)
 */
const LOCK_T = 3;
const LOCK_MOVING = 0.5;
const LOCK_REACH = 0.55;
const LOCK_LATE = 0.1;
/**
 * The locked first touch: pushed LOCK_TOUCH m the stick's way (LOCK_TOUCH_BACK m when it's back the way the ball came,
 * so he keeps it); no stick, settled LOCK_SETTLE m up field and he turns to face up field over LOCK_SETTLE_T s.
 */
const LOCK_TOUCH = 0.7;
const LOCK_TOUCH_BACK = 0.45;
const LOCK_SETTLE = 0.3;
const LOCK_SETTLE_T = 0.5;
/**
 * The receive lock's catch: a ground ball (under LOCK_MAGNET_Y m) within this far (m) of the locked man's body is
 * his, behind him too. Real-match trials (tests/passTrials.ts, 2026-09-30): with only RECV_MAGNET_R, passes of
 * 15-21 m/s went by 1.3-2 m from a man turning out of his run, lock and magnet on, and weren't his (6% of passes
 * with the keys let go: "the ball is behind him but it doesnt get attached to him").
 */
const LOCK_MAGNET_R = 3;
const LOCK_MAGNET_Y = 0.9;
/**
 * The lock's catch dies on him: the share of the ball's pace (relative to him) it keeps, and how far (m) from his
 * foot it may be while the touch spring brings it in (dribbleControl; 1.9 otherwise). A 2 m catch of a 20 m/s pass
 * used to be his for one frame and then gone past him (0.4 s on he still had it only ~75% of the time).
 */
const LOCK_CATCH_KEEP = 0.12;
const LOCK_GRACE = 0.35;
const LOCK_CATCH_REACH = 4;
/**
 * A teammate standing in the lane of the human's pass to someone else lets it run past him (a dummy) for this
 * long (s) after the strike, while the man it's for is set for it uncontested. (Round 10: 6 of 52 of the
 * owner's balls out to the wing were taken by a man of ours a few metres from the passer, and the winger never
 * saw them. Letting contested balls run too sent 2% more of the human's through-ball presses to the other side.)
 */
const DUMMY_T = 0.5;
/**
 * The human's own pass is met cleanly by the man it's for: its first touch is judged as if it came in no faster
 * than this (m/s, relative to him): the arcade zip of humanGroundSpeed doesn't bounce off his shins.
 */
const HUMAN_PASS_TRAP = 17 * TEMPO;
/**
 * A human pass (PASS / THROUGH with the ball at his feet: humanPass). The man it's for is locked at the PRESS
 * (the one the preview highlights: passPreview / throughPreview) and his body starts turning to him at once.
 * Let go within PASS_TAP_MAX s, however long the tap, it's played at the ideal pace for the assist level (never
 * weaker); held longer it charges ABOVE that (passCharge 0..1 over PASS_OVER_T s more: the bar starts at the
 * ideal weight and goes up).
 */
const PASS_TAP_MAX = 0.3;
const PASS_OVER_T = 0.6;
/**
 * Let go within PASS_FLICK s: the ultra-quick pass, struck on the very next frame (HUMAN_FLICK_WINDUP), unless
 * his body is still more than FLICK_SQUARE rad off the line (then it's the usual HUMAN_PASS_WINDUP, turning).
 */
const PASS_FLICK = 0.08;
const FLICK_SQUARE = 0.6;
/**
 * The boot meets a human pass HUMAN_PASS_WINDUP s after the kick is ordered on the release (an AI kick winds
 * up for KICK_WINDUP, 0.11 s), a flick HUMAN_FLICK_WINDUP s after.
 */
const HUMAN_PASS_WINDUP = 0.045;
const HUMAN_FLICK_WINDUP = 0.015;
/**
 * THROUGH held at least this long (s) is a lofted ball (from wide in the final third, a cross onto a box
 * runner), not a through ball; its charge fills over LOB_CHARGE_T s.
 */
const THROUGH_LOB_HOLD = PASS_TAP_MAX;
const LOB_CHARGE_T = 0.8;
/** How much of the stick still moves him through a tap, and while he charges it beyond. */
const PASS_TAP_MOVE = 0.85;
const PASS_CHARGE_MOVE = 0.5;
/** The passer's body turn towards the pass line (rad/s) standing still, by the ball's assist level, and the share lost at a sprint. */
const PASS_TURN: Record<AssistLevel, number> = { assisted: 24, semi: 20, manual: 14 };
const PASS_TURN_SPRINT_LOSS = 0.35;
/**
 * Let go with his body within PASS_OUTSIDE (rad, by the ball's assist level) of the line and it's struck at
 * once, with the side or outside of the foot ('assisted': the error margin reads his body at contact, after
 * the wind-up's turn); further round the kick waits (at most PASS_TURN_WAIT s) for the turn.
 */
const PASS_OUTSIDE: Record<AssistLevel, number> = { assisted: (100 * Math.PI) / 180, semi: (70 * Math.PI) / 180, manual: Math.PI / 4 };
const PASS_TURN_WAIT = 0.1;
/** The man locked on at the press stays locked while the button is held unless the stick swings more than this (rad) off its line then. */
const PASS_RELOCK = 0.5;
/**
 * The preview (passPreview / throughPreview) sticks with its man (actions.PREVIEW_STICKY) until the stick turns
 * PREVIEW_TURN rad from where it was when he was picked; it's picked again every PREVIEW_EVERY s.
 */
const PREVIEW_TURN = 0.35;
const PREVIEW_EVERY = 0.1;
/** A man called (by the PASS / THROUGH press locked onto him) makes his move for up to this long (s) before the ball comes. */
const CALL_T = 1.2;
/**
 * The human's man auto-volleys (no button) a cross dropping at his feet within AUTO_VOLLEY_D m, below
 * AUTO_VOLLEY_Y m, with a sight of goal (shotQuality over AUTO_VOLLEY_Q) from inside AUTO_VOLLEY_GOAL m.
 */
const AUTO_VOLLEY_D = 1.6;
const AUTO_VOLLEY_Y = 1.0;
const AUTO_VOLLEY_Q = 0.22;
const AUTO_VOLLEY_GOAL = 16;
/** PASS pressed while a pass is on its way to him is a first-time ball when it arrives (a one-two), for up to this long (s). */
const PASS_BUFFER = 1.5;
/** An incoming rebound may be struck on a tap before it reaches the old four-metre loose-ball window. */
const LOOSE_STRIKE_RANGE = 14;
const LOOSE_STRIKE_WAIT = 2;
const LOOSE_STRIKE_STEP = 3;
const LOOSE_STRIKE_POWER = 0.9;
/**
 * Move assist: for MOVE_ASSIST_T s after a switch, with the stick neutral (or still held the way it was at the
 * switch) or within MOVE_ASSIST_CONE (rad) of the AI's run, the new man keeps making that run...
 */
const MOVE_ASSIST_T = 0.5;
const MOVE_ASSIST_CONE = Math.PI / 3;
/** ...and a run once taken is only given back to the stick this much (rad) beyond that cone (no flicker at its edge). */
const MOVE_ASSIST_SLACK = Math.PI / 9;
/** ... and off the ball, with the stick left alone for MOVE_IDLE_T s, he follows his AI positioning at a jog. */
const MOVE_IDLE_T = 0.4;
/** The stick held at a switch counts as neutral (latched) until it's let go or swung more than this (rad). */
const STICK_LATCH_TURN = Math.PI / 4;
/**
 * Auto switch (defending: their ball, or a loose one): at most one every AUTO_SWITCH_GAP s, to the man who
 * gets to the ball in under AUTO_SWITCH_RATIO of the current man's time (AUTO_SWITCH_RATIO_LOOSE for a loose
 * ball: whoever gets to where it drops first) and at least AUTO_SWITCH_MARGIN s sooner.
 */
/**
 * PRESS answers whatever the stick is doing (2026-10-04, the owner: "the button feels useless ... same as the press
 * button": it only worked with the thumb off the stick, and a thumb chasing the carrier never is). Only a stick pulled
 * clearly away from the ball (past PRESS_BREAK, the cosine to it) breaks him off it.
 */
const PRESS_BREAK = -0.3;
const AUTO_SWITCH_GAP = 0.45;
const AUTO_SWITCH_RATIO = 0.75;
const AUTO_SWITCH_RATIO_LOOSE = 0.8;
const AUTO_SWITCH_MARGIN = 0.35;
/**
 * A man the stick is steering onto the ball keeps it only while he is still in the race: at most AUTO_SWITCH_KEEP s
 * behind the best placed (2026-10-04, the owner: "hard to control players". That guard held on to a chaser 2 to 4 s
 * behind a team-mate the ball was running to: a quarter of his defending was done with the wrong man).
 */
const AUTO_SWITCH_KEEP = 0.7;
/** Back to the man the last auto switch left, within AUTO_SWITCH_BACK_T s of it: only AUTO_SWITCH_BACK s sooner or more. */
const AUTO_SWITCH_BACK_T = 1.5;
const AUTO_SWITCH_BACK = 0.8;

/** The kick-off taker's partner stands this far (m) to his side, clear of him. */
const KICKOFF_PARTNER_Z = 1.6;
/**
 * A human's kick-off is protected (2026-10-04, the owner: "in kick off or half time the pass shouldnt be able to go to
 * the opposition ... they accidentlly pass it to other side and just feels frustrating"). It always goes to a team-mate
 * (kickoffMate: the one the stick points at among those level with the ball or behind it, within KO_PASS_MAX m; a
 * stick held at their goal, or left alone, the midfielder behind him), and until that man's first touch (at most
 * KO_GUARD_T s) the other side stands off: nobody of theirs moves or takes the ball (Match.koGuard). An AI side's
 * kick-off is as it was.
 */
const KO_PASS_MAX = 30;
const KO_AIM_W = 8;
export const KO_GUARD_T = 2.5;
/**
 * Dead-ball tempo (round 9: "very very slow"; the owner wants constant action). The ball is out for OUT_BEAT s
 * (OUT_BEAT_SET_PIECE for a corner / direct free kick, so the box can fill) before the restart is set, the AI
 * takes it RESTART_WAIT_MIN..+SPAN s after that (kick-offs after KICKOFF_WAIT s), a human taker gets
 * HUMAN_RESTART_WINDOW s before it goes on its own and can strike it HUMAN_RESTART_LOCK s in; an AI keeper
 * holds a caught ball KEEPER_HOLD_MIN..+SPAN s. (Round 8: 0.85 / 1.3, 0.95-1.5, 1.2, 8, 0.35, 1.1-2.2.)
 */
const OUT_BEAT = 0.6;
const OUT_BEAT_SET_PIECE = 1.0;
const RESTART_WAIT_MIN = 0.65;
const RESTART_WAIT_SPAN = 0.4;
const KICKOFF_WAIT = 0.8;
export const HUMAN_RESTART_WINDOW = 6;
/** The first match (MatchConfig.firstMatch): the AI eases off for this long (s) and doesn't shoot for this long (s). */
export const FIRST_MATCH_EASE = 60;
export const FIRST_MATCH_PATIENT = 30;
export const FIRST_MATCH_PRESS = 0.6;
export { DDA_FINISH, DDA_PRESS, DDA_TACKLE } from './constants';
const HUMAN_RESTART_LOCK = 0.2;
/** A human's penalty that goes on its own (his time ran out, SHOOT not held) is struck at this power. */
const PEN_AUTO_POWER = 0.65;
const KEEPER_HOLD_MIN = 0.7;
const KEEPER_HOLD_SPAN = 0.8;
/**
 * The human's keeper with the ball (2026-10-04, the owner: "make it so ur able to move with the keeper if he is holding
 * the ball in his hands and if he has the ball"). In his hands he walks it about his own box with the stick (KEEPER_CARRY
 * of a jog, never out of the box: keepHeldBall), PASS throws or rolls it to the previewed man, THROUGH lofts it to the
 * man the stick points at, SHOOT punts it up field, and it goes on its own (the AI's choice) HUMAN_KEEPER_HOLD s after
 * the catch, before the six seconds are up. At his feet he is the human's man too (takePossession): the stick jogs him
 * about his box (never out of it), PASS and THROUGH play it as anyone's do, SHOOT is the same punt, and he moves it on
 * himself if nothing is done with a man of theirs within KEEPER_PANIC_R m or after KEEPER_FEET_MAX s: never left
 * standing on it. The moment it has left him the human is handed an outfielder again.
 */
export const KEEPER_CARRY = 0.62;
const KEEPER_BOX_IN = 0.8;
const KEEPER_PANIC_R = 2.6;
const KEEPER_FEET_MAX = 4;
/**
 * Added time and the way a good referee ends a half. The same rules for both sides.
 *
 * LIVE TIME. The match clock pauses while the ball is dead, including a goal celebration, substitution, kick-off,
 * foul, penalty or ball out. Restart waits and animations use phaseT and still progress. Dead-ball time is already
 * protected by that pause, so it cannot also inflate the added-time board. At 45:00 / 90:00 the fourth official
 * keeps the existing BOARD_MIN minute of extra live play (the 'addedTime' event, Match.addedBoard).
 *
 * ENDED at the right moment once it is up (addedTimeUp):
 * - never while a shot is in flight (SHOT_LIVE_S from the strike), the ball is in the air in or around a box, or the
 *   referee is waiting on an advantage;
 * - a penalty is always taken (Law 14), and its shot lands (ADDED_PEN_S is only a safety net);
 * - a corner or a free kick in shooting range given before the time was up is taken (ADDED_SP_S to take it), and
 *   its phase is played out;
 * - a chance on when the time is up is let finish, for as long as it stays a chance (addedChance): the attackers on
 *   the ball, or a pass of theirs on its way, in shooting range (SHOT_RANGE_M of goal) or the wide area by the
 *   byline (CROSS_X), or one of them running at goal in the other half at BREAK_SPEED or more. Once it isn't (the
 *   other side has it, their keeper too, it has gone back or wide, the move has stalled, the ball is dead) he blows.
 *   ADDED_CEIL_S after it was let run he blows at the next calm moment, and ADDED_GRACE_S after that whatever
 *   (only a shot already in flight still lands);
 * - anything else (the ball dead, in a neutral area, a side keeping it in its own half) and he blows at once; a ball
 *   just gone out gets ADDED_SETTLE_S to come down first.
 * After the whistle everyone eases to a stop and the ball rolls dead (WIND_DOWN_S): never a frozen picture.
 */
const BOARD_MIN = 1;
const SHOT_LIVE_S = 1.5;
const BREAK_SPEED = 4.5;
const SHOT_RANGE_M = 26;
const CROSS_X = HALF_L - 14;
/** A pass of the attackers' still counts as their chance if it is this fast (m/s) and lands in range this soon (s). */
const CHANCE_PASS_SPEED = 5;
const CHANCE_PASS_T = 0.8;
const ADDED_CEIL_S = 5;
const ADDED_GRACE_S = 2;
const ADDED_PEN_S = 20;
const ADDED_SP_S = 10;
const ADDED_SETTLE_S = 0.4;
const WIND_DOWN_S = 1.6;
const WIND_BALL_DRAG = 2.5;
/** How a half ended once its added time was up (Match.addedEnd): see BOARD_MIN. */
export type AddedEnd = 'dead' | 'neutral' | 'attackOver' | 'penalty' | 'ceiling' | 'goal';

/** A human pass being charged (PASS / THROUGH held), or let go and waiting on his body turn / wind-up. */
interface PassCharge {
  btn: 'pass' | 'through';
  player: number;
  /** Seconds the button has been held. */
  t: number;
  /** The aim: the stick (unit) while it's pushed, else his facing when he pressed. */
  dirX: number;
  dirZ: number;
  released: boolean;
  /** Seconds since it was let go. */
  wait: number;
  /** The man it's locked onto (-1: none). */
  target: number;
  mode: 'pass' | 'through' | 'lob';
  /** The aim's line (world angle) when he was locked on. */
  lockA: number;
  /** A lofted ball from wide in the final third: a cross onto a box runner (actions.crossTarget / crossAim). */
  cross: boolean;
  /** A THROUGH with nobody to run onto it, played to the open man's feet instead (actions.humanThroughTarget). */
  feet: boolean;
  /** The pass line (world angle) his body turns to. */
  line: number;
  /** The kick has been ordered: he's winding up. */
  ordered: boolean;
  /** His speed (m/s) when he let the button go (the error margin's speed term). */
  relSpeed: number;
}

/**
 * One human's control state: the man he controls, his buttons' charges and press edges, the pass / preview /
 * switch / receive / timed-finish bookkeeping, his dribble and tackle assists (dribble.ts), and his control
 * settings (Settings > Controls). The match keeps one per side (Match.ctl) and uses a side's only when that
 * side is human (Match.human), so two humans (an online match) each get their own. It all lived on Match itself
 * while there could only be one human; Match's single-human accessors (active, passPreview, groundAssist, ...)
 * still read and write the view's (Match.viewSide).
 */
export class HumanCtl {
  constructor(readonly side: Side) {}
  /** Human-controlled player index, -1 when nobody. */
  active = -1;
  /** The shot power bar while SHOOT is held: shootCharge / SHOOT_BAR is 0..1 (full after SHOOT_FULL_T s). */
  shootCharge = 0;
  throughCharge = 0;
  /** A tackle or first-time strike consumes this hold; receiving the ball never turns its release into another shot. */
  defendingShotHold = false;
  /** 0..1 while the human is charging a pass (PASS held), -1 otherwise. */
  passCharge = -1;
  /** The teammate the charging pass is locked onto, -1 when none (render marks him). */
  passAim = -1;
  /**
   * While the human has the ball (not charging): who a PASS / THROUGH pressed right now would go to, -1 when
   * nobody. Updated every step from the stick so the render can highlight the receiver before the press.
   */
  passPreview = -1;
  throughPreview = -1;
  /**
   * The teammate a PASS / THROUGH press has just locked onto (-1: none): he makes his move before the ball
   * comes (ai.ts: checks towards the ball for a pass, starts his sprint in behind for a through ball).
   */
  calledRun = -1;
  calledMode: 'pass' | 'through' | 'lob' | null = null;
  calledT = 0;
  /** Preview hysteresis: whose preview it is, the aim's line when it was picked, the men shown, its age (s). */
  readonly pv = { carrier: -1, a: 0, pass: -1, through: -1, feet: false, t: 0 };
  /**
   * What the charging ball is while PASS / THROUGH is held (and until it's struck): a pass, a through ball
   * (THROUGH tapped) or a lofted one (THROUGH held THROUGH_LOB_HOLD s or more); null otherwise.
   */
  passMode: 'pass' | 'through' | 'lob' | null = null;
  hp: PassCharge | null = null;
  /** Switch tracking for move assist: the man last seen controlled, seconds since the last switch. */
  seenActive = -1;
  sinceSwitch = 99;
  /** Move assist since the last switch: running the AI's run (true), handed to the stick (false), undecided (null). */
  runTaken: boolean | null = null;
  /** Seconds the stick has been left alone, and the direction it was held at the last switch (see STICK_LATCH_TURN). */
  stickIdle = 0;
  latch: { x: number; z: number } | null = null;
  /** PASS pressed while a pass was on its way to him (see PASS_BUFFER). */
  passBuffer = 0;
  /** A button pressed under their ball in the air into our end: seconds his man is still going to clear it (CLEAR_BUFFER). */
  clearT = 0;
  /** His man's committed meeting point for the ground pass on its way to him (receivePoint). */
  meet: { kick: number; player: number; x: number; z: number; race: boolean } | null = null;
  /** A locked receive settled with no stick (LOCK_SETTLE_T): his man turns to face `a` (up field) while it's left alone. */
  settle: { player: number; t: number; a: number } | null = null;
  /** His pad on the last step (press and release edges). */
  prev: Pad = { ...EMPTY_PAD };
  lastSprintTap = -9;
  humanTime = 0;
  switchT = 0;
  /** The man the last auto switch took him off (going straight back to him needs a clear case: AUTO_SWITCH_BACK_T). */
  switchedFrom = -1;
  /** Landing point shown for his throw-in, locked when the button is pressed. */
  throwPreview: { x: number; z: number } | null = null;
  /**
   * KEEPER held (the pad's SKILL button while the other side has the ball, or it is loose and not on its way to one of
   * his): his keeper comes off his line for it (keeper.ts keeperRush). Let go, the keeper is the AI's again.
   */
  keeperOut = false;
  /** PRESS held on their carrier (applyHuman): the nearest team-mate comes to press him too (Match.pressHelp, ai.ts). */
  pressing = false;
  /**
   * The aerial lock (AIR_*): the flight (its kick and last touch), his man, where he meets it (the render's ring),
   * whether he is locked onto it (`on`), how long the stick has been pushed away from it, and the wait after a break.
   * Null with no ball in the air for him.
   */
  air: { kick: number; touch: number; player: number; x: number; z: number; t: number; on: boolean; off: number; cool: number } | null = null;
  /**
   * Him lining up a penalty (in the match or his shootout kick): where on the goal line at x = `gx` it is aimed,
   * `z` across the mouth and `h` up it (the render draws the reticle there, the ghost arc runs through it).
   * `locked` once SHOOT is let go and he is stepping in: it is struck there. Null otherwise. (The same object
   * every frame it is on: read it at once.) Each side's own: online, the other player never sees your reticle.
   */
  penAim: { gx: number; z: number; h: number; locked: boolean } | null = null;
  readonly penAimBuf = { gx: 0, z: 0, h: PEN_AIM_H0, locked: false };
  /** The aim his keys / stick move (steerPenAim), and the kick it belongs to (a new restart starts it in the middle). */
  penSteer: PenAimState = newPenAim();
  penSteerOf: Restart | null = null;
  /** His in-match penalty, ordered: struck at this aim (penaltyLaunch) when his run-up reaches the ball. */
  penStrike: { taker: number; aim: PenAim } | null = null;
  /**
   * His shooting free kick (setPiece.ts): the reticle and the bend his stick moves (published as `penAim`: the same
   * reticle on the goal), the kick they belong to, and the strike ordered at them (freeKickLaunch).
   */
  fk: FkAimState = newFkAim();
  fkOf: Restart | null = null;
  fkStrike: { taker: number; aim: FkAim } | null = null;
  /**
   * His corner or wide free kick (setPiece.ts): the landing ring his stick moves, the kick it belongs to, and the ring
   * as the render reads it (`runner`: the man who will attack it, -1 nobody; `locked`: struck, on its way). Null
   * otherwise; the same object every frame it is on.
   */
  zone: ZoneAimState | null = null;
  zoneOf: Restart | null = null;
  zoneAim: { x: number; z: number; locked: boolean; runner: number } | null = null;
  readonly zoneAimBuf = { x: 0, z: 0, locked: false, runner: -1 };
  /**
   * His open-play strike being timed (timedFinish): from SHOOT's release (t = 0) until FINISH_WINDOWS.late s
   * after the boot meets the ball (`contact`, s after the release; -1 before). `tap`: when the second SHOOT tap
   * came (-1: none yet). `aim`: the strike's aim and error, for a late tap to re-aim.
   */
  finish: {
    p: number; side: Side; t: number; contact: number; tap: number; kick: number; aim: Launch['aim'] | null;
  } | null = null;
  /** SHOOT went down as the timed-finish tap: not a new press (no slide, no charge, no strike) until let go. */
  finishHeld = false;
  /**
   * His dribble / tackle assists (see dribble.ts). (Its skill cut replaces the old humanCuts check, whose
   * smoothed turn never passed its 0.9 rad bar once the human's cut was a quick bend.)
   */
  readonly assist = new AssistState();
  /** His SKILL moves, the tells on his man and his skill chain (see skills.ts). */
  readonly skill = new SkillState();
  /** His last stick input looked like keys / d-pad (see isDigitalStick, Pad.digital). */
  padDigital = false;
  /** THROUGH was tapped during the current SHOOT charge: the shot will be a chip. */
  chipArmed = false;
  /** His set-piece delivery pressed while the box was still filling. */
  queuedKick: (() => void) | null = null;
  /** The kick a cushion was last judged for, and whether an opponent won that contest (see crossControl). */
  cushionKick = -1;
  cushionLost = false;
  /** Settings > Controls, his own: auto switch, pass assistance for ground passes and through balls (AssistLevel). */
  autoSwitch = true;
  groundAssist: AssistLevel = 'assisted';
  throughAssist: AssistLevel = 'assisted';
  /** Arcade controls and contextual on-pitch guidance, also applied live from Settings. */
  quickPass = true;
  trainer = true;
  /** After a switch (and with the stick left alone off the ball) the new man keeps making the AI's run. */
  moveAssist = true;
  /** A second SHOOT tap at contact sharpens (or, mistimed, spoils) the shot. */
  timedFinish = true;
}
/** Extra hang time (s) on a corner to the far post, so it clears the near-post crowd. */
const FAR_POST_HANG = 0.22;
/**
 * Chance (base) a parry of a ball heading for the edge of the frame is tipped round the post or over
 * the bar; the rest are pushed back into play (it used to be ~0.75, so most long shots ended as corners).
 */
const PARRY_TIP = 0.5;
/** Upward pace (m/s, plus up to 1.5) of a parry spilled back into the middle. */
const PARRY_SPILL_VY = 0.4;
/** A shot struck at least this fast (m/s) into the top corner is beyond a diving keeper's full reach... */
const TOP_CORNER_SPEED = 25.5 * SHOT_TEMPO;
/** ... from TOP_CORNER_NEAR m or nearer; from TOP_CORNER_FAR m or further he has it covered as well as any. */
const TOP_CORNER_NEAR = 16;
const TOP_CORNER_FAR = 26;
/** Shots from further out than this (m) are held more often (fully from 8 m further out). */
const LONG_CATCH_FROM = 16;
/** A shot is live in the keeper's hands (a save, not a claim) for this long (s): the whole flight of one from halfway. */
const SHOT_LIVE_T = 4;
/** How much shorter a diving keeper's reach is against a fully bent free kick. */
const CURL_REACH = 0.15;
/**
 * ... and against the human's CURLER (actions.ts CURLER_BEND; 2026-10-14), which swings away from his hands the whole
 * way: CURLER_REACH of his reach shorter, from nothing for one struck from CURLER_REACH_FROM m to all of it from
 * CURLER_REACH_FULL m (from close in it has hardly begun to swing, and scored as it should already). And CURLER_FAR_REACH
 * more for one swung right ACROSS him to the far post: struck from the other side of the goal's middle from where it
 * is now, by CURLER_FAR_ANGLE of its distance or more (4 m to one side from 16 m; in proportion nearer the middle; all
 * of it from CURLER_REACH_FROM m, nothing at the CURLER's own CURLER_MIN_D). That one crosses in front of a keeper who
 * is off his line well inside where it crosses the goal line (he has cut the angle), so it was the worst curler to
 * strike where it should be the best: before this, with his dive timed, 7% from 18 m against 17% from straight on.
 * Never an AI's shot: only a human strikes a CURLER.
 *
 * Measured (tests/rangeShots.test.ts, with keeper.ts HUMAN_EDGE; goals on NORMAL from 16 / 18 / 20 / 22 / 25 m): 39 /
 * 26 / 24 / 16 / 7%, where it was 33 / 13 / 3 / 7 / 0%, and the placed strike is 34 / 26 / 20 / 11 / 6%. Swung to the
 * far post from 5 m to one side 35 / 27 / 28 / 22 / 11%; from straight on 45 / 24 / 26 / 13 / 4%. (On HARD and LEGEND,
 * where the keeper's dive carries him further, it is the placed strike that scores more: 17% against 10% from 18 m on
 * HARD.)
 */
const CURLER_REACH = 0.2;
const CURLER_REACH_FROM = 16;
const CURLER_REACH_FULL = 18;
const CURLER_FAR_REACH = 0.4;
const CURLER_FAR_ANGLE = 0.25;
/**
 * A keeper never holds a KNUCKLEBALL (actions.ts), and his parry of one is tipped behind for a corner only this much
 * as often as any other parry: the rest come back into play, a rebound.
 */
const KNUCKLE_TIP = 0.5;
/**
 * AFTERTOUCH (the owner, 2026-10-14: "knuckle ball curves allat"). For AFTERTOUCH_T s after the human's boot meets his
 * open-play strike or his free kick (not a chip, a knuckleball, a header, a penalty, a SUPER SHOT or a Blitz rocket),
 * pushing the stick ACROSS the ball's flight puts sidespin on it, and it bends that way in the air. Only the stick's
 * change since the strike counts, and only a push: what the stick is across the flight now beyond what it already was
 * that way when he struck it (so a thumb left where it was does nothing, and neither does one eased off or lifted: a
 * curler's stick let go does not un-bend it). Past AFTERTOUCH_DEAD of the stick's travel, all of it by AFTERTOUCH_FULL,
 * it asks for up to AFTERTOUCH_SPIN rad/s, put on (or taken off again) at AFTERTOUCH_RATE rad/s a second. That moves a
 * ball struck from 20 m under a metre at the goal line at the very most (tests/curve.test.ts), on top of whatever the
 * strike had: it is not re-aimed, and pushed the wrong way it takes a good shot wide. The keeper reads it as he reads
 * any bend, half of it and as it comes (keeper.ts curlDrift). The first step it bites, an 'aftertouch' event (once per
 * shot).
 * (First tuned at 4.5 rad/s past 0.3 of the stick: a thumb moved without looking after a placed strike from 20 m then
 * cost half its goals, 41% to 20%. At 3.2 past 0.45 it costs a third, 27%, and a push that reads the shot right still
 * takes it to 63%: tests/knuckleRates.test.ts. A new mechanic should forgive the player who does not know it is there.)
 */
export const AFTERTOUCH_T = 0.5;
export const AFTERTOUCH_DEAD = 0.45;
export const AFTERTOUCH_FULL = 0.9;
export const AFTERTOUCH_SPIN = 3.2;
export const AFTERTOUCH_RATE = 60;
/** ... and the 'aftertouch' event is pushed once this much of it (rad/s) is on the ball. */
const AFTERTOUCH_SHOWN = 1.5;
/** How far (m) in front of / behind his body line a diving keeper can still get a hand to the ball. */
const DIVE_DEPTH = 0.5;
/**
 * A human's open-play strike: the boot meets the ball HUMAN_SHOT_WINDUP s after SHOOT is let go (an AI
 * shot, KICK_WINDUP: 0.11 s), long enough to time timed finishing's second tap on (see FINISH_WINDOWS).
 */
export const HUMAN_SHOT_WINDUP = 0.15;
/**
 * A shot ordered at more than PLANT_SPEED m/s takes a plant step: PLANT_MIN s more wind-up (PLANT_MAX flat
 * out) braking out of the sprint before the strike, so he doesn't snap from a dead run into a full swing.
 */
export const PLANT_SPEED = 6.5 * TEMPO;
const PLANT_MIN = 0.05;
const PLANT_MAX = 0.08;
/** The human's strike out of a sprint waits this share of the plant step (the timed-finish window is HUMAN_SHOT_WINDUP as ever). */
const HUMAN_PLANT = 0.5;
/** A ball within this far (m) of the middle of his body is struck with his good foot; further out, the near one. */
const STRONG_SIDE = 0.2;
/**
 * Timed finishing (Match.timedFinish): a second SHOOT tap within `perfect` s of the boot meeting the ball
 * scales the shot's error by TIMING_ERR.perfect, within `good` s by TIMING_ERR.good; any other tap from the
 * release until `late` s after contact is mistimed (early / late): a wild one (TIMING_ERR.early, and WILD_LIFT
 * more height). No second tap: the shot is exactly what it would have been.
 */
export const FINISH_WINDOWS = { perfect: 0.05, good: 0.08, late: 0.12 };
export const TIMING_ERR = { perfect: 0.4, good: 0.7, early: 1.9, late: 1.9 } as const;
/**
 * First touch (see Match.firstTouch): a moving ball comes off the receiver's body TOUCH_BASE m plus
 * TOUCH_K x how heavy the touch is (the ball's speed relative to him, squared, his dribbling, the pressure,
 * facing it or not). Up to TOUCH_SPILL m he has it, pushed into his stride and settled over TOUCH_T s;
 * beyond that it's loose (at most TOUCH_MAX m away) and anyone's.
 */
const TOUCH_BASE = 0.22;
const TOUCH_K = 1.1;
export const TOUCH_SPILL = 0.95;
const TOUCH_T = 0.22;
const TOUCH_MAX = 3.2;
/** A ball slower than this (m/s) relative to him is just picked up (no first touch to speak of). */
const TOUCH_MIN_REL = 4;
/** While a touch settles, the ball is steered with this spring (1/s; 15 once it's on his foot)... */
const TOUCH_SPRING = 7;
/** ... and gives up this share of the difference each step, so it doesn't stop dead on contact. */
const TOUCH_GRIP = 0.35;
/** The heavy-touch part for the human receiver, by Match.groundAssist, and for the AI's. */
const TOUCH_ASSIST: Record<AssistLevel, number> = { assisted: 0.5, semi: 0.75, manual: 1 };
const TOUCH_AI = 0.8;
/** A keeper holding the ball stays at least this far (m) in front of his goal line. */
const KEEPER_LINE_IN = 0.3;
/**
 * A human's shot that meets a defender is blocked this much less often than an AI's (round 8: two thirds of
 * human shots in real matches were blocked or cleared; the AI picks its moments and loses ~5%).
 */
const HUMAN_SHOT_BLOCK = 0.45;
/**
 * A shot or cross grazed or blocked within DEFLECT_SAFE_D m of the defender's own goal turns at least
 * DEFLECT_SAFE_TURN rad away from it and keeps DEFLECT_SAFE_PACE of its pace (own goals were ~15%).
 */
const DEFLECT_SAFE_D = 12;
const DEFLECT_SAFE_TURN = 0.35;
const DEFLECT_SAFE_PACE = 0.6;
/** The flank (m in from the touchline) where tackles and blocks tend to put the ball into touch... */
const WING_TOUCH = 12;
/** ... how often a won poke tackle there knocks it out (right by the line), and a block. */
const WING_POKE_TOUCH = 0.85;
const WING_BLOCK_TOUCH = 0.8;
/**
 * ... and take off outfielders more tired than this (per window: a busy player is ~0.5 fit by the hour
 * mark, so the 60' look uses a looser bar than the 75' one).
 */
const AUTO_SUB_STAMINA = [0.55, 0.45];

const otherSide = (s: Side): Side => (s === 0 ? 1 : 0);
const SIDES: readonly Side[] = [0, 1];
/** A starting score (MatchConfig.startScore): whole goals, never negative. */
const startGoals = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);

/** Timed finishing's verdict on a second SHOOT tap (the 'timing' event). */
export type TimingGrade = Extract<MatchEvent, { type: 'timing' }>['grade'];

/**
 * A formation change: which slot of `to` each slot of `from` moves to (index = old slot, value = new
 * slot). The keeper keeps slot 0; the outfield slots are matched so the total distance (metres on the
 * pitch) between old and new slot positions is least, with a small preference for slots of the
 * player's natural role (`roles`, per old slot, optional). Exact (bitmask DP over the ten outfield slots).
 */
export function formationRemap(from: readonly Slot[], to: readonly Slot[], roles?: readonly string[]): number[] {
  const n = Math.min(from.length, to.length);
  const out = from.map((_, i) => i);
  if (n <= 1) return out;
  const k = n - 1; // outfield slots 1..n-1
  const cost: number[][] = [];
  for (let i = 0; i < k; i++) {
    const a = from[i + 1];
    const row: number[] = [];
    for (let j = 0; j < k; j++) {
      const b = to[j + 1];
      let c = Math.hypot((a.x - b.x) * HALF_L, (a.z - b.z) * HALF_W);
      if (roles && roles[i + 1] && roles[i + 1] !== b.role) c += 2;
      row.push(c);
    }
    cost.push(row);
  }
  const full = (1 << k) - 1;
  const dp = new Float64Array(1 << k).fill(Infinity);
  const pick = new Int8Array(1 << k).fill(-1);
  dp[0] = 0;
  for (let mask = 0; mask < full; mask++) {
    if (dp[mask] === Infinity) continue;
    // The next old slot to place is the popcount of mask.
    let i = 0;
    for (let v = mask; v; v &= v - 1) i++;
    for (let j = 0; j < k; j++) {
      if (mask & (1 << j)) continue;
      const nm = mask | (1 << j);
      const c = dp[mask] + cost[i][j];
      if (c < dp[nm] - 1e-9) {
        dp[nm] = c;
        pick[nm] = j;
      }
    }
  }
  // Walk back: the last old slot placed took pick[mask].
  let mask = full;
  for (let i = k - 1; i >= 0; i--) {
    const j = pick[mask];
    out[i + 1] = j + 1;
    mask &= ~(1 << j);
  }
  return out;
}

/** The scorer's sprint away (s) before he slows so the mob can reach him. */
const HERO_BURST = 0.7;
/** A sent-off player's walk to the dugout: pace (m/s), and the longest it takes before he's there. */
const WALK_OFF_SPEED = 3.2;
const WALK_OFF_MAX = 9;
/** Where a shootout's winners pile up: on halfway, on the camera side. */
const SO_HUB = { x: 0, z: HALF_W * 0.3 };

export class Match {
  readonly rng: Rng;
  readonly ball = new Ball();
  readonly wetPatches: WetPatch[];
  readonly players: Player[] = [];
  readonly slots: [Slot[], Slot[]];
  readonly brains: [TeamBrain, TeamBrain] = [makeBrain(), makeBrain()];
  /** The AI coach of each side (sim/coach.ts, MatchConfig.coach): null until it has one (an AI side against a human). */
  readonly coach: [CoachState | null, CoachState | null] = [null, null];
  readonly teams: [TeamDef, TeamDef];
  private readonly bySide: [Player[], Player[]] = [[], []];

  score: [number, number] = [0, 0];
  /** -1 defensive · 0 balanced · +1 attacking, per side. */
  mentality: [number, number] = [0, 0];
  subsUsed: [number, number] = [0, 0];
  /** Players already in the referee's book. */
  readonly booked = new Set<number>();
  /** Substitutions allowed per side (five, as in DLS). The tactics screen reads this. */
  readonly maxSubs = 5;
  readonly bench: [PlayerDef[], PlayerDef[]];
  half = 1;
  clock = 0;
  phase: Phase = 'kickoff';
  phaseT = 0;
  restart: Restart | null = null;
  events: MatchEvent[] = [];
  goals: GoalRecord[] = [];
  stats: Stats = {
    shots: [0, 0], onTarget: [0, 0], possession: [0, 0], passes: [0, 0],
    tackles: [0, 0], corners: [0, 0], fouls: [0, 0], saves: [0, 0], offsides: [0, 0],
  };
  /** Offside law on (MatchConfig.offside, default true). Can be flipped mid-match. */
  offside: boolean;
  /**
   * A Football Moment (scenario.ts applyScenario): a human's penalty waits for his kick instead of going on its
   * own after HUMAN_RESTART_WINDOW (a moment is his to win). Off in a match, where a stalled restart must not hang.
   */
  humanPenaltyWaits = false;
  /** Formation each side is playing right now (see setFormation). */
  readonly formation: [FormationId, FormationId];
  /**
   * Who leads the goal celebration: the scorer, or for an own goal the scoring side's player
   * nearest the ball. -1 outside a goal. (The camera can follow this instead of lastGoalScorer.)
   */
  celebHero = -1;
  /** Where the celebration heads: the corner flag on the camera side at the end the goal went in. */
  celebSpot = { x: 0, z: 0 };

  passTarget = -1;
  passT = 0;
  shotClock = 99;
  shotOnTarget = false;
  shotSide: Side = 0;
  /** Who struck the last shot, the kick id it was, and whether it was on target when struck. */
  shooter = -1;
  shotKick = -1;
  shotWasOnTarget = false;
  /** Launch speed (m/s) of the last shot, and how bent it was (0 straight .. 1 full curl). */
  shotSpeed = 0;
  shotCurl = 0;
  /** How far out (m, to the goal centre) the last shot was struck from. */
  shotDist = 0;
  /** The last shot was a chip or a finesse one (null for a plain strike or a header). */
  shotStyle: ShotStyle | null = null;
  /**
   * The last shot with the foot: struck with the shooter's weaker foot, and how far off balance he was (0
   * steady .. 1: turned right away from goal, or reeling from a challenge). For the HUD, commentary, render.
   */
  shotWeakFoot = false;
  shotBalance = 0;
  /** Timed finishing's verdict on the last shot (null: no second tap, or not a timed one). */
  shotTiming: TimingGrade | null = null;
  /** How far (m) the last first touch came off the receiver (over TOUCH_SPILL: a heavy one he lost). */
  lastTouchD = 0;
  /** The man whose locked catch is still being brought in to his feet (LOCK_CATCH_REACH), or -1. */
  private lockCatchP = -1;
  /**
   * The last time a pass was locked on (receiveLocked): its kick, the man, and sinceKick then. The lock lets go as
   * the ball goes by him (the rest of its path is out of his reach), which is the very moment the last-chance
   * catch is for: it still counts for LOCK_GRACE s after.
   */
  private lockSeen = { kick: -1, p: -1, t: 0 };
  /** The last shot was struck by the human's man. */
  shotByHuman = false;
  /** kickId of the last shot struck straight from a direct free kick. */
  private fkShotKick = -1;
  /** Where the ball was at the start of this step (swept contact checks). */
  private readonly ballPrev = { x: 0, y: 0, z: 0 };
  ballPath: { t: number; x: number; y: number; z: number }[] = [];
  /** The kick ballPath was last predicted for as a flight (no owner); -1 while it's the carrier's line. */
  private pathKick = -1;
  keeperHoldTime = 1.4;
  /** Seconds the ball has been in a keeper's hands (the human's keeper lets it go by HUMAN_KEEPER_HOLD). */
  keeperHeldT = 0;
  /**
   * Which sides a human plays: MatchConfig.humanSides when given (online: both), else just humanSide (read live:
   * a test may hand a side to the AI mid-match). The sim decides everything human-specific from this (and each
   * side's HumanCtl), never from humanSide, which for a two-human match only says which side this machine's
   * player is (the view).
   */
  get human(): readonly [boolean, boolean] {
    const c = this.cfg;
    if (c.humanSide !== this.humanKey || c.humanSides !== this.humansKey) {
      this.humanKey = c.humanSide;
      this.humansKey = c.humanSides;
      const hs = c.humanSides;
      this.humanNow = hs ? [!!hs[0], !!hs[1]] : [c.humanSide === 0, c.humanSide === 1];
    }
    return this.humanNow;
  }

  /** A human plays in this match (either side). */
  get anyHuman(): boolean {
    const h = this.human;
    return h[0] || h[1];
  }

  private humanKey: Side | -1 | null = null;
  private humansKey: [boolean, boolean] | undefined = undefined;
  private humanNow: readonly [boolean, boolean] = [false, false];
  /** Per-side human control state (see HumanCtl); only a human side's is ever used. */
  readonly ctl: readonly [HumanCtl, HumanCtl] = [new HumanCtl(0), new HumanCtl(1)];
  /**
   * The side whose HumanCtl the single-human accessors (active, passPreview, groundAssist, ...) read and write:
   * cfg.humanSide, or side 0 with no human. For the render, HUD, menus and tests; the sim itself never goes
   * through them (online peers view different sides of one match).
   */
  get viewSide(): Side {
    return this.cfg.humanSide === 1 ? 1 : 0;
  }
  /** The human being processed right now: set by the sim before any human-context code runs. */
  private h: HumanCtl;
  goalSide: Side = 0;
  lastGoalScorer = -1;
  /** Blitz mode: pickups on the pitch, and the power-up each side is holding (null = none). Render/HUD read these. */
  powerups: PowerUp[] = [];
  heldPower: [PowerUpKind | null, PowerUpKind | null] = [null, null];
  /** Blitz mode: the side whose next goal counts double (a golden cube in play), -1 when none. */
  goldenSide: Side | -1 = -1;
  /** Club Run's golden first goal (MatchConfig.goldenFirst): the side whose first goal still counts double, else -1. */
  goldenFirstPending: Side | -1 = -1;
  /** kickId of the human's last pass / through ball (its receiver's first touch: HUMAN_PASS_TRAP). */
  private humanPassKick = -1;
  /**
   * The rolling curl on the ball (actions.naturalPass): its roll, the kick it came off and who struck it. It bends the
   * ball while it rolls, untouched since (rollCurlStep; updateBallPath predicts it too).
   */
  private rollCurl = 0;
  private curlKick = -1;
  private curlBy = -1;
  /**
   * A human side's kick-off just taken (KO_GUARD_T): its side, the kick, and how long ago. Until one of that side's men
   * has the ball the other side stands off it (step, checkPossession). Null otherwise, and for every AI kick-off.
   */
  koGuard: { side: Side; kick: number; t: number } | null = null;
  /** Seconds since the last possession change (drives crowd tension, auto-switch). */
  sincePossession = 0;
  possessionSide: Side | -1 = -1;

  private hits: BallHit[] = [];
  private firstKickoff: Side = 0;
  private pendingRestart: Restart | null = null;
  /** Match.clock when the last restart was given (added time: was it given in time to be taken?). */
  private restartGivenAt = 0;
  /** The fourth official's board this half (whole minutes), null until the time is up. */
  addedBoard: number | null = null;
  /** Seconds of extra live play represented by the board. */
  private addedDue = 0;
  /** How the last half ended once its time was up (null: before its board), and whose attack was on (-1: none). */
  addedEnd: AddedEnd | null = null;
  addedEndSide: Side | -1 = -1;
  /**
   * Added time up: the side whose attack is being let finish (null: not looked yet), how far up the pitch it started
   * (along its attack), when it was let run (-1: at the next look in open play), whether the referee waited on a
   * live ball, and whether a penalty is being taken or its shot is still live.
   */
  private addedAttack: Side | null = null;
  private addedFrom = -1;
  private addedWaited = false;
  private addedPen = false;
  private pathT = 0;
  /** Increments on every strike of the ball; lets players react once per kick. */
  kickId = 0;
  /** Seconds since the last strike, where it was struck from, and by which side. */
  sinceKick = 99;
  kickX = 0;
  kickZ = 0;
  kickSide: Side = 0;
  kickKind: KickKind = 'pass';
  /** kickId of the last corner / wide free-kick delivery (its box runners attack their zones). */
  setPieceKick = -1;
  /** That delivery was driven (whipped in flat and fast) rather than hung up. */
  setPieceDriven = false;
  /** Whether the defence attacks that delivery (vs. holding and letting the runners come). */
  spContest = false;
  /** kickId of the last direct free kick, and the defenders who were in its wall. */
  wallKick = -1;
  wall: number[] = [];
  private wallJumped = false;
  /** Penalty shootout of a knockout tie level at full time; null until one starts. */
  shootout: ShootoutState | null = null;
  /** Match stats frozen at the final whistle (shootout kicks aren't match stats). */
  private soStats: Stats | null = null;
  /**
   * A pass just released: the passer's teammates who were offside when it was played. If one of
   * them is the next to touch the ball, the flag goes up.
   */
  private offWatch: { kick: number; side: Side; passer: number; players: number[] } | null = null;
  /** A foul the referee is waiting on (advantage), resolved within ADVANTAGE_WINDOW. */
  private adv: { by: number; on: number; side: Side; t: number; x: number; z: number; reckless: boolean; kick: number } | null = null;
  /** Next automatic substitution window (index into AUTO_SUB_MINUTES), per side. */
  private subWindow: [number, number] = [0, 0];
  /** The stoppage each side's AI manager last looked at his bench (see aiSubs). */
  private aiSubAt: [string, string] = ['', ''];
  /** Players (by idx) who came on as substitutes. */
  private readonly cameOn = new Set<number>();
  /** Conceding players' walk-away points during a goal celebration. */
  private concedeWalk = new Map<number, { x: number; z: number }>();
  /** The AI corner whose short-or-cross choice has been made. */
  private shortRolled: Restart | null = null;
  /**
   * Free kicks and penalties (shootout kicks too): the taker waits at a run-up spot beside and behind
   * the ball (so the over-the-shoulder camera sees the ball) and, once the kick is ordered, steps in
   * to it (`stepIn` = his index) before the strike starts. `runUpFoot`: 1 right foot, -1 left.
   */
  stepIn = -1;
  runUpFoot = 1;
  private stepInT = 0;
  /** The default aim (radians, world facing) the current restart's taker was set up with. */
  restartAim = 0;
  /** A human's in-match penalty, struck: the keeper's guessed dive, waiting on his reaction (penaltyKeeper, stepPenDive). */
  private penDive: { k: number; kick: number; d: KeeperDive } | null = null;

  /**
   * Foul probabilities scale with the half length (like fatigue), so a match of any length has a
   * match's worth of fouls (~4): 1.2 at the default 2-minute halves.
   */
  private readonly foulScale: number;

  constructor(readonly cfg: MatchConfig) {
    const hs = cfg.humanSides;
    this.h = this.ctl[this.viewSide];
    this.rng = new Rng(cfg.seed ?? 12345);
    this.wetPatches = wetPatches(cfg.weather, cfg.seed ?? 12345);
    this.foulScale = 1.2 * clamp(Math.pow(FATIGUE_REF_HALF / Math.max(30, cfg.halfLength), 1.3), 0.4, 1.8);
    this.teams = [cfg.home, cfg.away];
    this.offside = cfg.offside ?? true;
    this.formation = [cfg.home.formation, cfg.away.formation];
    this.bench = [[...(cfg.home.bench ?? [])], [...(cfg.away.bench ?? [])]];
    this.slots = [FORMATIONS[cfg.home.formation], FORMATIONS[cfg.away.formation]];
    for (const side of [0, 1] as Side[]) {
      const team = this.teams[side];
      // Harder AI sides get a small athletic edge (the human side is never scaled).
      const pace = this.human[side] ? 1 : 1 + (this.aiSkill(side) - 2) * AI_PACE_EDGE;
      for (let s = 0; s < 11; s++) {
        const p = new Player(this.players.length, side, s, team.players[s]);
        p.runT = this.rng.next() * 4;
        // Fatigue builds over a match of any length; keepers cover a fraction of the ground.
        p.fatigue = clamp(FATIGUE_REF_HALF / Math.max(1, cfg.halfLength), 0.05, 8) * (p.isKeeper ? 0.25 : 1);
        p.top *= pace;
        p.jog *= pace;
        this.players.push(p);
        this.bySide[side].push(p);
      }
    }
    // (The player's very first match: his side kicks off, and the kick-off waits for his button. The coin is
    // still tossed so every other match's draw is what it was.)
    const coin: Side = this.rng.chance(0.5) ? 0 : 1;
    this.firstKickoff = cfg.firstMatch && !hs && cfg.humanSide >= 0 ? (cfg.humanSide as Side) : coin;
    this.setupKickoff(this.firstKickoff);
    // Club Run perks (and anything else that sets a match up): the score it starts at, the item each side holds at
    // kick-off (Blitz), a golden first goal.
    if (cfg.startScore) this.score = [startGoals(cfg.startScore[0]), startGoals(cfg.startScore[1])];
    if (cfg.mode === 'blitz' && cfg.startPower) this.heldPower = [cfg.startPower[0] ?? null, cfg.startPower[1] ?? null];
    this.goldenFirstPending = cfg.goldenFirst === 0 || cfg.goldenFirst === 1 ? cfg.goldenFirst : -1;
    this.updateBallPath();
  }

  // ---- The view's human (Match.viewSide), the single-human API as it always was.

  get active(): number {
    return this.ctl[this.viewSide].active;
  }

  set active(v: number) {
    this.ctl[this.viewSide].active = v;
  }

  get shootCharge(): number {
    return this.ctl[this.viewSide].shootCharge;
  }

  set shootCharge(v: number) {
    this.ctl[this.viewSide].shootCharge = v;
  }

  get throughCharge(): number {
    return this.ctl[this.viewSide].throughCharge;
  }

  set throughCharge(v: number) {
    this.ctl[this.viewSide].throughCharge = v;
  }

  get passCharge(): number {
    return this.ctl[this.viewSide].passCharge;
  }

  set passCharge(v: number) {
    this.ctl[this.viewSide].passCharge = v;
  }

  get passAim(): number {
    return this.ctl[this.viewSide].passAim;
  }

  set passAim(v: number) {
    this.ctl[this.viewSide].passAim = v;
  }

  get passPreview(): number {
    return this.ctl[this.viewSide].passPreview;
  }

  set passPreview(v: number) {
    this.ctl[this.viewSide].passPreview = v;
  }

  get throughPreview(): number {
    return this.ctl[this.viewSide].throughPreview;
  }

  set throughPreview(v: number) {
    this.ctl[this.viewSide].throughPreview = v;
  }

  get passMode(): 'pass' | 'through' | 'lob' | null {
    return this.ctl[this.viewSide].passMode;
  }

  set passMode(v: 'pass' | 'through' | 'lob' | null) {
    this.ctl[this.viewSide].passMode = v;
  }

  get calledRun(): number {
    return this.ctl[this.viewSide].calledRun;
  }

  set calledRun(v: number) {
    this.ctl[this.viewSide].calledRun = v;
  }

  get calledMode(): 'pass' | 'through' | 'lob' | null {
    return this.ctl[this.viewSide].calledMode;
  }

  set calledMode(v: 'pass' | 'through' | 'lob' | null) {
    this.ctl[this.viewSide].calledMode = v;
  }

  get throwPreview(): { x: number; z: number } | null {
    return this.ctl[this.viewSide].throwPreview;
  }

  set throwPreview(v: { x: number; z: number } | null) {
    this.ctl[this.viewSide].throwPreview = v;
  }

  get autoSwitch(): boolean {
    return this.ctl[this.viewSide].autoSwitch;
  }

  set autoSwitch(v: boolean) {
    this.ctl[this.viewSide].autoSwitch = v;
  }

  get groundAssist(): AssistLevel {
    return this.ctl[this.viewSide].groundAssist;
  }

  set groundAssist(v: AssistLevel) {
    this.ctl[this.viewSide].groundAssist = v;
  }

  get throughAssist(): AssistLevel {
    return this.ctl[this.viewSide].throughAssist;
  }

  set throughAssist(v: AssistLevel) {
    this.ctl[this.viewSide].throughAssist = v;
  }

  get quickPass(): boolean {
    return this.ctl[this.viewSide].quickPass;
  }

  set quickPass(v: boolean) {
    this.ctl[this.viewSide].quickPass = v;
  }

  get trainer(): boolean {
    return this.ctl[this.viewSide].trainer;
  }

  set trainer(v: boolean) {
    this.ctl[this.viewSide].trainer = v;
  }

  get moveAssist(): boolean {
    return this.ctl[this.viewSide].moveAssist;
  }

  set moveAssist(v: boolean) {
    this.ctl[this.viewSide].moveAssist = v;
  }

  get timedFinish(): boolean {
    return this.ctl[this.viewSide].timedFinish;
  }

  set timedFinish(v: boolean) {
    this.ctl[this.viewSide].timedFinish = v;
  }

  /** The view human's penalty reticle (HumanCtl.penAim): the render, the ghost arc and the HUD's hint read it. */
  get penAim(): { gx: number; z: number; h: number; locked: boolean } | null {
    return this.ctl[this.viewSide].penAim;
  }

  /** The view human's landing ring for a corner or a wide free kick (HumanCtl.zoneAim), or null. */
  get zoneAim(): { x: number; z: number; locked: boolean; runner: number } | null {
    return this.ctl[this.viewSide].zoneAim;
  }

  /** The bend (-1..1) on the view human's shooting free kick while its reticle is up, else 0. */
  get fkCurl(): number {
    const h = this.ctl[this.viewSide];
    return h.penAim && this.restart?.kind === 'freekick' && h.fkOf === this.restart ? h.fk.curl : 0;
  }

  set penAim(v: { gx: number; z: number; h: number; locked: boolean } | null) {
    this.ctl[this.viewSide].penAim = v;
  }

  /** The view human's dribble / tackle assists (dribble.ts). */
  get assist(): AssistState {
    return this.ctl[this.viewSide].assist;
  }

  // ---------------------------------------------------------------- queries

  attackDir(side: Side): number {
    const so = this.shootout;
    // Every shootout kick is taken at the same end: the kicking side attacks it, the keeper defends it.
    if (so && this.phase === 'shootout') return side === so.turn ? so.goal : -so.goal;
    const base = side === 0 ? 1 : -1;
    return this.half === 1 ? base : -base;
  }

  teamPlayers(side: Side): Player[] {
    return this.bySide[side];
  }

  keeperOf(side: Side): Player | undefined {
    return this.bySide[side][0];
  }

  /** Is `p` the man his side's human controls right now? */
  isHumanControlled(p: Player): boolean {
    return this.human[p.side] && this.ctl[p.side].active === p.idx;
  }

  /** The man `side`'s human controls (-1: nobody, or `side` isn't human). */
  activeOf(side: Side): number {
    return this.human[side] ? this.ctl[side].active : -1;
  }

  /**
   * A ground pass or through ball the human played is on its way: the AI reads it late (ai.readDelay).
   * Aerial deliveries keep their normal defensive contests, including crosses and corners.
   */
  humanBallInFlight(): boolean {
    return this.humanPassKick === this.kickId &&
      (this.kickKind === 'pass' || this.kickKind === 'through') &&
      this.ball.owner < 0 && !this.ball.held;
  }

  /**
   * The player's very first match (MatchConfig.firstMatch), the first FIRST_MATCH_EASE s of the first half: the AI
   * presses him at about FIRST_MATCH_PRESS of its usual aggression (ai.press, chaseSlide)...
   */
  firstMatchEase(): boolean {
    return !!this.cfg.firstMatch && (this.human[0] || this.human[1]) && this.half === 1 && this.clock < FIRST_MATCH_EASE;
  }

  /** ... and for the first FIRST_MATCH_PATIENT live seconds it avoids open-play shots; an awarded penalty still gets taken. */
  firstMatchPatient(): boolean {
    return this.firstMatchEase() && this.clock < FIRST_MATCH_PATIENT;
  }

  /**
   * How much the AI side `side` eases off (MatchConfig.assist, 0..1): against the HUMAN side only, so 0 AI v AI and
   * for the human's own side.
   */
  assistEase(side: Side): number {
    // (A human side's own AI teammates never ease off, nor does anyone against an AI side.)
    if (this.human[side] || !this.human[otherSide(side)]) return 0;
    const a = this.cfg.assist ?? 0;
    return Number.isFinite(a) ? clamp(a, 0, 1) : 0;
  }

  aiSkill(side: Side): number {
    if (this.human[side]) return 2.6;
    return this.cfg.sideDifficulty?.[side] ?? this.cfg.difficulty;
  }

  /** Skill level that shapes this player's kick accuracy (humans get a fixed, fair level). */
  kickSkill(p: Player): number {
    return this.isHumanControlled(p) ? 3 : this.aiSkill(p.side);
  }

  /**
   * A keeper's edge by difficulty: the AI's grows with its level; the human's own keeper (round 9) is a touch
   * sharper on EASY and a touch less sharp above NORMAL (HUMAN_KEEPER_BONUS at EASY, less HUMAN_KEEPER_SLOPE a
   * level: goals at both ends against a bot that used to concede 0.25 a match).
   */
  keeperBonus(side: Side): number {
    // (Club Run's sharper keeper: MatchConfig.keeperBoost.)
    const boost = clamp(this.cfg.keeperBoost?.[side] ?? 0, 0, 1) * KEEPER_BOOST;
    if (this.human[side]) return HUMAN_KEEPER_BONUS - (this.aiSkill(otherSide(side)) - 0.6) * HUMAN_KEEPER_SLOPE + boost;
    return (this.aiSkill(side) - 2) * 0.025 + boost;
  }

  /** Deepest outfield defender of `side`, in the normalised frame of the team attacking them. */
  defLine(side: Side): number {
    const other = (side === 0 ? 1 : 0) as Side;
    const ad = this.attackDir(other);
    let line = -1;
    for (const p of this.bySide[side]) {
      if (p.isKeeper || p.sentOff) continue;
      line = Math.max(line, (p.pos.x * ad) / HALF_L);
    }
    return line;
  }

  /**
   * The offside line for attackers of `side`, in their normalised frame (+1 = the goal they
   * attack): the second-last opponent (the keeper counts), never nearer than halfway (0).
   */
  offsideLine(side: Side): number {
    const ad = this.attackDir(side);
    let last = -Infinity;
    let second = -Infinity;
    for (const p of this.bySide[otherSide(side)]) {
      if (p.sentOff) continue;
      const x = (p.pos.x * ad) / HALF_L;
      if (x > last) {
        second = last;
        last = x;
      } else if (x > second) second = x;
    }
    return Math.max(0, second);
  }

  /**
   * Is `p` standing in an offside position: in the opponents' half, ahead of the ball and beyond the
   * second-last opponent (by more than OFFSIDE_TOL + `margin` metres)?
   */
  inOffsidePosition(p: Player, margin = 0): boolean {
    if (p.isKeeper || p.sentOff) return false;
    const ad = this.attackDir(p.side);
    const x = p.pos.x * ad;
    const line = Math.max(this.offsideLine(p.side) * HALF_L, this.ball.pos.x * ad);
    return x > line + OFFSIDE_TOL + margin;
  }

  minute(): number {
    const m = Math.floor((this.clock / this.cfg.halfLength) * 45);
    return (this.half - 1) * 45 + Math.min(m, 45 + 4);
  }

  /**
   * The minute an incident is logged in: football counts the minute being played (0:20 is the 1st
   * minute, 44:10 the 45th), so this rounds up, never shows 0', and stoppage time stays on 45'/90'.
   */
  goalMinute(): number {
    const base = (this.half - 1) * 45;
    const m = Math.ceil((this.clock / this.cfg.halfLength) * 45);
    return clamp(base + m, base + 1, this.half * 45);
  }

  /** Players still on the pitch for `side` (red cards leave a team short). */
  onPitch(side: Side): Player[] {
    return this.bySide[side].filter((p) => !p.sentOff);
  }

  // ---------------------------------------------------------------- set-up

  setupKickoff(side: Side): void {
    this.phase = 'kickoff';
    this.phaseT = 0;
    this.ball.reset(0, 0);
    this.passTarget = -1;
    this.shotClock = 99;
    this.offWatch = null;
    this.adv = null;
    this.celebHero = -1;
    this.koGuard = null;
    this.concedeWalk.clear();
    for (const p of this.players) {
      if (p.sentOff) continue;
      const ad = this.attackDir(p.side);
      const k = kickoffSlot(this.slots[p.side][p.slot], p.side === side);
      p.pos.x = k.x * HALF_L * ad;
      p.pos.z = k.z * HALF_W * ad;
      p.vel.x = p.vel.z = 0;
      p.facing = ad > 0 ? 0 : Math.PI;
      p.setState('move');
      p.order = null;
      p.y = 0;
      p.vy = 0;
      p.kickT = 0;
      p.wantX = p.wantZ = 0;
      p.running = false;
      p.giveGoT = 0;
    }
    // Kicker: the forward nearest the spot stands over the ball.
    const ad = this.attackDir(side);
    let kicker = this.bySide[side].find((p) => !p.sentOff && !p.isKeeper) ?? this.bySide[side][10];
    let best = Infinity;
    for (const p of this.bySide[side]) {
      if (p.sentOff || p.isKeeper) continue;
      const d = Math.hypot(p.pos.x, p.pos.z) + (p.role === 'FW' ? 0 : p.role === 'MF' ? 6 : 14);
      if (d < best) {
        best = d;
        kicker = p;
      }
    }
    kicker.pos.x = -ad * 0.62;
    kicker.pos.z = 0.05;
    kicker.facing = ad > 0 ? 0 : Math.PI;
    // His partner on the spot stands clear of him (they were 0.92 m apart: the bodies overlapped).
    for (const p of this.bySide[side]) {
      if (p === kicker || p.sentOff || p.isKeeper) continue;
      if (Math.hypot(p.pos.x - kicker.pos.x, p.pos.z - kicker.pos.z) < KICKOFF_PARTNER_Z) {
        p.pos.z = (Math.sign(p.pos.z - kicker.pos.z) || 1) * KICKOFF_PARTNER_Z;
      }
    }
    this.restartAim = kicker.facing;
    this.ball.owner = kicker.idx;
    this.ball.lastTouch = kicker.idx;
    this.ball.lastTouchSide = side;
    this.restart = { kind: 'kickoff', side, x: 0, z: 0, taker: kicker.idx, wait: KICKOFF_WAIT };
    for (const hs of SIDES) {
      if (this.human[hs]) this.ctl[hs].active = side === hs ? kicker.idx : this.nearestTo(hs, 0, 0, true);
    }
    this.events.push({ type: 'kickoffReady', side });
  }

  private nearestTo(side: Side, x: number, z: number, skipKeeper: boolean, exclude = -1): number {
    let best = -1;
    let bd = Infinity;
    for (const p of this.bySide[side]) {
      if ((skipKeeper && p.isKeeper) || p.idx === exclude || p.sentOff) continue;
      const d = dist2(p.pos.x, p.pos.z, x, z);
      if (d < bd) {
        bd = d;
        best = p.idx;
      }
    }
    return best;
  }

  /** Is an opponent of `side` (on the pitch) within `r` m of (x, z)? */
  private oppWithin(side: Side, x: number, z: number, r: number): boolean {
    for (const o of this.bySide[otherSide(side)]) if (!o.sentOff && dist2(o.pos.x, o.pos.z, x, z) < r) return true;
    return false;
  }

  /**
   * Bring on bench player `benchIdx` for the player in `slot`. Fresh legs, same slot and role;
   * the replaced player takes no further part. Returns false if not allowed.
   */
  substitute(side: Side, slot: number, benchIdx: number): boolean {
    if (this.subsUsed[side] >= this.maxSubs) return false;
    const bench = this.bench[side];
    const on = bench[benchIdx];
    const p = this.bySide[side][slot];
    if (!on || !p || p.sentOff) return false; // a sent-off player can't be replaced
    if ((slot === 0) !== (on.role === 'GK')) return false; // keepers only swap with keepers
    // (Only a ball in play is let go. At a free kick, a penalty or in a shootout it waits for whoever takes his place: let go
    // there, nobody was ever over it again, and the match could not go on.)
    if (this.ball.owner === p.idx && this.phase === 'play') this.ball.owner = -1;
    const off = p.def;
    bench.splice(benchIdx, 1);
    p.def = on;
    p.role = this.slots[side][slot].role;
    const pace = on.stats.pace / 100;
    const edge = this.human[side] ? 1 : 1 + (this.aiSkill(side) - 2) * AI_PACE_EDGE;
    p.jog = JOG_SPEED * (0.86 + pace * 0.22) * edge;
    p.top = SPRINT_SPEED * (0.82 + pace * 0.26) * edge;
    p.stamina = 1;
    // The yellow card belonged to the man going off, not to the slot.
    this.booked.delete(p.idx);
    this.cameOn.add(p.idx);
    this.subsUsed[side]++;
    this.teams[side].players[slot] = on;
    this.events.push({ type: 'sub', side, slot, on: on.name, off: off.name });
    return true;
  }

  /**
   * AI managers: freshen up to `count` of the most tired outfielders (stamina under `below`), within
   * the maxSubs limit (called at half time, and by the automatic 60' / 70' / 75' looks). Each goes off
   * for a bench player of the same role if there is one, otherwise any outfielder; a player who has
   * already come on is never taken off again, and nobody is replaced by a keeper. A second call for
   * the same side at the same stoppage (same half, phase and clock) does nothing, so a caller that
   * asks twice at the break can't double the changes. Returns how many substitutions were made.
   */
  aiSubs(side: Side, count: number, below = 0.7): number {
    const key = `${this.half}|${this.phase}|${this.clock}|${this.kickId}`;
    if (this.aiSubAt[side] === key) return 0;
    this.aiSubAt[side] = key;
    return this.subTired(side, count, below);
  }

  /** aiSubs without the once-per-stoppage guard. */
  private subTired(side: Side, count: number, below: number): number {
    let room = Math.max(0, Math.min(Math.floor(count), this.maxSubs - this.subsUsed[side]));
    if (room <= 0) return 0;
    const tired = this.bySide[side]
      .filter((p) => !p.isKeeper && !p.sentOff && p.stamina < below && !this.cameOn.has(p.idx))
      .sort((a, b) => a.stamina - b.stamina || a.slot - b.slot);
    let made = 0;
    for (const p of tired) {
      if (room <= 0) break;
      const i = this.subPick(side, p.slot);
      if (i >= 0 && this.substitute(side, p.slot, i)) {
        made++;
        room--;
      }
    }
    return made;
  }

  /**
   * The bench player (index into bench[side]) a manager brings on for the man in `slot`: like for like first,
   * then any outfielder; a keeper only for the keeper. -1 when nobody fits. The AI benches (subTired) and the
   * human's quick subs (game/quickSub.ts) both pick with this.
   */
  subPick(side: Side, slot: number): number {
    const p = this.bySide[side][slot];
    if (!p) return -1;
    const bench = this.bench[side];
    if (p.isKeeper) return bench.findIndex((d) => d.role === 'GK');
    const same = bench.findIndex((d) => d.role === p.role);
    return same >= 0 ? same : bench.findIndex((d) => d.role !== 'GK');
  }

  /**
   * AI managers (both sides in AI-vs-AI, never the human's) look at their bench at the first dead
   * ball after 60' and after 75': outfielders under that window's AUTO_SUB_STAMINA come off, up to two
   * at a time, within maxSubs. A side that has made no change at all by FORCED_SUB_MINUTE brings one
   * on at the next dead ball regardless (the most tired outfielder). Each change is a 'sub' event.
   */
  private autoSubs(): void {
    if (this.half !== 2 || this.shootout) return;
    const min = this.minute();
    for (const side of [0, 1] as Side[]) {
      if (this.human[side]) continue;
      let w = this.subWindow[side];
      if (w < AUTO_SUB_MINUTES.length && min >= AUTO_SUB_MINUTES[w]) {
        while (w < AUTO_SUB_MINUTES.length && min >= AUTO_SUB_MINUTES[w]) w++;
        this.subWindow[side] = w;
        // (A stoppage that comes late enough to cover both windows uses the later, stricter bar.)
        this.aiSubs(side, 2, AUTO_SUB_STAMINA[w - 1]);
      }
      if (min >= FORCED_SUB_MINUTE && this.subsUsed[side] === 0) this.subTired(side, 1, Infinity);
    }
  }

  /**
   * Change a side's formation mid-match (the tactics screen). Each outfielder moves to the slot of
   * the new shape nearest the one he held (the assignment with the least total distance between old
   * and new slot positions, so a right-back stays on the right rather than becoming a left
   * wing-back), and takes its role; the keeper stays in slot 0 and the bench is untouched.
   * teamPlayers(side) (and the team's player list) stay in slot order. Returns false for an unknown
   * formation.
   */
  setFormation(side: Side, id: FormationId): boolean {
    const slots = FORMATIONS[id];
    if (!slots) return false;
    const old = this.slots[side];
    const team = this.bySide[side];
    const moveTo = formationRemap(old, slots, team.map((p) => p.def.role));
    this.slots[side] = slots;
    this.formation[side] = id;
    const byNew: Player[] = new Array(team.length);
    for (const p of team) {
      const s = moveTo[p.slot];
      byNew[s] = p;
      p.slot = s;
      if (!p.isKeeper) p.role = slots[s].role;
    }
    for (let s = 0; s < byNew.length; s++) {
      team[s] = byNew[s];
      this.teams[side].players[s] = byNew[s].def;
    }
    for (const s of [0, 1] as Side[]) {
      const br = this.brains[s];
      br.spFor = null; // set-piece shapes are drawn from the slots
      br.think = 0;
      if (s === side) {
        br.overlap = -1;
        br.boxZones.clear();
        br.supportT = 0;
      }
    }
    return true;
  }

  continueSecondHalf(): void {
    if (this.phase !== 'halftime') return;
    this.half = 2;
    this.clock = 0;
    // A fresh half's added time; half-time changes happen while match time is paused.
    this.addedBoard = null;
    this.addedDue = 0;
    this.setupKickoff(this.firstKickoff === 0 ? 1 : 0);
  }

  resumeAfterGoal(): void {
    if (this.phase !== 'goal') return;
    this.autoSubs();
    this.setupKickoff(this.goalSide === 0 ? 1 : 0);
  }

  // ---------------------------------------------------------------- main step

  /**
   * One fixed step. `pad`: the human's pad (the view's side: cfg.humanSide), or a pair of pads by side when
   * both sides are human (MatchConfig.humanSides). A side that isn't human ignores its pad.
   */
  step(dt: number, pad: Pad | readonly [Pad, Pad]): void {
    const pads = this.padsFor(pad);
    this.phaseT += dt;
    // (HYPE reads the events this step pushes: hype.ts.)
    const ev0 = this.events.length;
    // Telegraphed challenges on a human's carrier count down (skills.ts); out of open play the moves stop.
    skillTells(this, dt);
    // The AI coach (coach.ts): the plan for the scoreline, changed at a dead ball.
    if (this.cfg.coach) coachStep(this);
    // (Set again in applyHuman while a human lines up a penalty.)
    this.ctl[0].penAim = this.ctl[1].penAim = null;
    this.ctl[0].zoneAim = this.ctl[1].zoneAim = null;
    if (this.penDive) this.stepPenDive();
    if (this.cfg.mode === 'blitz') blitzStep(this, dt, pads);
    if (this.phase === 'fulltime' && this.shootout && this.shootout.winner >= 0 && this.phaseT < 8) {
      this.shootoutParty(dt);
      return;
    }
    if (this.phase === 'halftime' || this.phase === 'fulltime') {
      this.windDown(dt);
      return;
    }
    // A goal after the added time was up: the teams have lined up for the kick-off, and the referee blows instead.
    if (this.phase === 'kickoff' && this.addedBoard !== null && this.clock >= this.cfg.halfLength + this.addedDue) {
      this.addedEnd = 'goal';
      this.addedEndSide = -1;
      this.endHalf();
      return;
    }
    if (this.phase === 'shootout') {
      this.stepShootout(dt, pads);
      this.keepPads(pads);
      return;
    }

    this.pathT -= dt;
    if (this.pathT <= 0) {
      this.updateBallPath();
      this.pathT = 0.05;
    }

    if (this.phase === 'goal') {
      this.celebrate();
    } else {
      updateTeamAI(this, 0, dt);
      updateTeamAI(this, 1, dt);
      for (const side of SIDES) {
        if (!this.human[side]) continue;
        this.h = this.ctl[side];
        this.applyHuman(dt, pads[side], side);
      }
      if (this.cfg.mode === 'blitz') blitzSeek(this);
      this.restartTakers(dt);
    }
    this.keepPads(pads);

    weatherStep(this, dt);
    this.resolveOrders(dt);
    const frozen = this.phase === 'kickoff' || this.phase === 'restart';
    // A human's kick-off on its way to his man: over once one of his has it, it is struck again or its time is up.
    let guard = this.koGuard;
    if (guard) {
      guard.t += dt;
      if (this.phase !== 'play' || this.kickId !== guard.kick || this.ball.owner >= 0 || guard.t > KO_GUARD_T) guard = this.koGuard = null;
    }
    for (const p of this.players) {
      if (p.sentOff) {
        this.parkSentOff(p, dt);
        continue;
      }
      if (frozen && p.state === 'move' && (p.idx === this.restart?.taker || this.phase === 'kickoff')) {
        p.wantX = p.wantZ = 0;
        p.sprint = false;
      }
      // (The other side stands off a protected kick-off.)
      if (guard && p.side !== guard.side && p.state === 'move') {
        p.wantX = p.wantZ = 0;
        p.sprint = false;
        p.order = null;
      }
      p.step(dt, this.ball.owner === p.idx, this.isHumanControlled(p));
    }
    this.separate();
    this.keepPenaltyArea();
    this.holdDeadBall();
    this.keepHeldBall();
    this.dribbleControl();

    if (this.phase === 'play') this.receiveBend(dt);
    this.rollCurlStep(dt);
    // (A knuckleball is its striker's until anybody or anything else has touched it: Ball.knuckle.)
    const kb = this.ball;
    if (kb.knuckle && (kb.owner >= 0 || kb.held || kb.lastTouch !== this.shooter || this.shotKick !== this.kickId)) kb.knuckle = null;
    this.hits.length = 0;
    this.ballPrev.x = this.ball.pos.x;
    this.ballPrev.y = this.ball.pos.y;
    this.ballPrev.z = this.ball.pos.z;
    this.ball.step(dt, this.hits);
    for (const h of this.hits) {
      if (h.kind === 'post') {
        this.events.push({ type: 'post', x: h.x, y: h.y, z: h.z, speed: h.speed });
        if (this.shotClock < 2) this.events.push({ type: 'ooh' });
      } else if (h.kind === 'bounce') this.events.push({ type: 'bounce', speed: h.speed });
      else this.events.push({ type: 'net', x: h.x, y: h.y, z: h.z, speed: h.speed });
    }

    if (this.phase === 'play') {
      this.checkSlides();
      this.checkKeeperHands();
      this.checkWall();
      this.checkZonal();
      this.checkHumanClear();
      this.checkPossession();
      this.checkGraze();
      for (const side of SIDES) {
        if (!this.human[side]) continue;
        this.h = this.ctl[side];
        this.autoTackle();
      }
      this.checkBounds();
      if (this.phase === 'play') this.updateAdvantage(dt);
      for (const side of SIDES) {
        if (!this.human[side]) continue;
        this.h = this.ctl[side];
        this.autoSwitchUpdate(dt, side);
        this.freshPreview();
      }
    } else if (this.phase === 'out') {
      // A late change that's due (a side still without one past FORCED_SUB_MINUTE, or a window that opened
      // while the ball was already dead) is made while the ball is out, not held over to the next stoppage.
      if (this.half === 2 && this.minute() >= AUTO_SUB_MINUTES[0] && this.pendingRestart?.kind !== 'penalty') this.autoSubs();
      // Corners and wide free kicks get a beat longer so the box can fill.
      const pr = this.pendingRestart;
      const beat = pr && (isCrossingRestart(this, pr) || isDirectFreeKick(this, pr)) ? OUT_BEAT_SET_PIECE : OUT_BEAT;
      if (this.phaseT > beat && pr) this.beginRestart(pr);
    }

    // Only a live ball uses match time. The restart's phaseT, orders and animations above still run, so a
    // throw-in, foul or penalty cannot eat the remaining half while the taker prepares. A strike switches
    // to play in resolveOrders and starts the clock on that very step; a whistle stops it on its step.
    if (this.phase === 'play') {
      this.clock += dt;
      if (this.possessionSide !== -1) this.stats.possession[this.possessionSide as Side] += dt;
    }
    if (this.phase === 'play' || this.phase === 'out' || this.phase === 'restart') {
      if (this.clock >= this.cfg.halfLength && this.addedTimeUp()) this.endHalf();
    }
    this.passT += dt;
    if (this.passT > 3.2) this.passTarget = -1;
    this.shotClock += dt;
    this.sinceKick += dt;
    this.sincePossession += dt;
    if (this.ball.held) this.keeperHeldT += dt;
    if (this.ball.owner >= 0) this.players[this.ball.owner].ballT += dt;
    if (this.cfg.hype) hypeStep(this, dt, ev0);
  }

  /** Step input by side: a pair as given, or the one pad for the view's human (the other side's is empty). */
  private padsFor(pad: Pad | readonly [Pad, Pad]): readonly [Pad, Pad] {
    if (isPadPair(pad)) return pad;
    const pp = this.padPair;
    pp[this.viewSide] = pad;
    pp[otherSide(this.viewSide)] = EMPTY_PAD;
    return pp;
  }

  private readonly padPair: [Pad, Pad] = [EMPTY_PAD, EMPTY_PAD];

  /**
   * Each human's pad this step becomes his last one (press and release edges next step). The view's side keeps
   * its pad even while the AI has it (a test handing the side to the AI and back sees the edges it always did).
   */
  private keepPads(pads: readonly [Pad, Pad]): void {
    for (const side of SIDES) if (this.human[side] || side === this.viewSide) this.ctl[side].prev = { ...pads[side] };
  }

  /** The half ends now (`end`) or not; how it ended is kept (Match.addedEnd). */
  private addedOver(end: boolean, why: AddedEnd): boolean {
    if (end) {
      this.addedEnd = why;
      this.addedEndSide = this.addedAttack ?? -1;
    }
    return end;
  }

  /**
   * `side` has a chance on (see SHOT_RANGE_M): the ball at an attacker's feet, or a pass of theirs on its way, in
   * shooting range or the wide area by the byline; or one of them running at goal in the other half.
   */
  private addedChance(side: Side): boolean {
    const b = this.ball;
    const owner = b.owner >= 0 ? this.players[b.owner] : null;
    if (owner ? owner.side !== side : b.lastTouchSide !== side) return false;
    const ad = this.attackDir(side);
    const range = (x: number, z: number) => x >= CROSS_X || Math.hypot(HALF_L - x, z) < SHOT_RANGE_M;
    const x = b.pos.x * ad;
    if (range(x, b.pos.z)) return true;
    if (!owner && Math.hypot(b.vel.x, b.vel.z) >= CHANCE_PASS_SPEED && range(x + b.vel.x * ad * CHANCE_PASS_T, b.pos.z + b.vel.z * CHANCE_PASS_T)) return true;
    return x > 0 && (owner ? owner.vel.x : b.vel.x) * ad >= BREAK_SPEED;
  }

  /**
   * The clock is past the half (Match.clock >= halfLength): does the referee blow now? The board goes up first, and
   * its time is always played. (See BOARD_MIN.)
   */
  private addedTimeUp(): boolean {
    if (this.addedBoard === null) {
      const n = BOARD_MIN;
      this.addedBoard = n;
      this.addedDue = (n * 60 * this.cfg.halfLength) / 2700;
      this.addedEnd = null;
      this.addedAttack = null;
      this.addedFrom = -1;
      this.addedWaited = this.addedPen = false;
      this.events.push({ type: 'addedTime', minutes: n });
    }
    const due = this.cfg.halfLength + this.addedDue;
    if (this.clock < due) return false;
    const b = this.ball;
    if (this.phase !== 'play') {
      // The ball is dead. A penalty is taken, and a corner or a free kick in range given in time; else that's it.
      this.addedAttack = null;
      this.addedFrom = -1;
      const r = this.phase === 'out' ? this.pendingRestart : this.restart;
      this.addedPen = r?.kind === 'penalty';
      if (this.addedPen) return this.addedOver(this.clock > due + ADDED_PEN_S, 'penalty');
      if (r && this.restartGivenAt < due && (isCrossingRestart(this, r) || isDirectFreeKick(this, r))) {
        return this.addedOver(this.clock > due + ADDED_SP_S, 'ceiling');
      }
      return this.addedOver(this.phase !== 'out' || this.phaseT >= ADDED_SETTLE_S || b.pos.y < 1.2, 'dead');
    }
    if (this.addedFrom < 0) this.addedFrom = this.clock;
    // Never while a shot is in flight, the ball is in the air in or around a box, or an advantage is being waited on.
    const nearBox = Math.abs(b.pos.x) > HALF_L - BOX_DEPTH - 3 && Math.abs(b.pos.z) < BOX_W / 2 + 3;
    const live = !!this.adv || this.shotClock < SHOT_LIVE_S || (!b.held && b.pos.y > 1 && nearBox);
    if (!live) this.addedPen = false;
    const ceil = this.addedFrom + (this.addedPen ? ADDED_PEN_S : ADDED_CEIL_S);
    if (live) {
      this.addedWaited = true;
      // A shot in flight always lands (ADDED_PEN_S past the time is only a safety net); a ball up in the box or an
      // advantage has until a shot's flight past the last word.
      if (this.shotClock < SHOT_LIVE_S) return this.addedOver(this.clock > due + ADDED_PEN_S, 'ceiling');
      return this.addedOver(this.clock > ceil + ADDED_GRACE_S + SHOT_LIVE_S, 'ceiling');
    }
    if (this.addedAttack === null) {
      // The time is up: a chance on is let finish; the ball dead, neutral or in a side's own half, and he blows.
      const owner = b.owner >= 0 ? this.players[b.owner] : null;
      const side = owner ? owner.side : b.lastTouchSide;
      if (side === -1 || !this.addedChance(side)) return this.addedOver(true, this.addedWaited ? 'attackOver' : 'neutral');
      this.addedAttack = side;
      return false;
    }
    // The chance has come and gone (the other side has it, it went back or wide, the move stalled): that's it.
    if (!this.addedChance(this.addedAttack)) return this.addedOver(true, 'attackOver');
    return this.addedOver(this.clock > ceil + ADDED_GRACE_S, 'ceiling');
  }

  /** After the whistle: everyone eases to a stop where he is and the ball rolls dead (never a frozen picture). */
  private windDown(dt: number): void {
    if (this.phaseT > WIND_DOWN_S) return;
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.order = null;
      p.wantX = p.wantZ = 0;
      p.sprint = false;
      p.step(dt, false);
    }
    const b = this.ball;
    if (b.owner >= 0 || b.held) return;
    this.hits.length = 0;
    b.step(dt, this.hits);
    this.hits.length = 0;
    const k = Math.exp(-WIND_BALL_DRAG * dt);
    b.vel.x *= k;
    b.vel.z *= k;
  }

  private endHalf(): void {
    this.addedAttack = null;
    this.addedPen = false;
    this.addedFrom = -1;
    if (this.cfg.mode === 'blitz') blitzClear(this);
    this.ball.owner = -1;
    this.offWatch = null;
    this.adv = null;
    for (const p of this.players) {
      p.order = null;
      p.wantX = p.wantZ = 0;
    }
    if (this.half === 1) {
      this.phase = 'halftime';
      this.events.push({ type: 'whistle', kind: 'long' }, { type: 'halftime' });
    } else if (this.cfg.knockout && this.score[0] === this.score[1]) {
      this.events.push({ type: 'whistle', kind: 'end' });
      this.startShootout();
      return;
    } else {
      this.phase = 'fulltime';
      this.events.push({ type: 'whistle', kind: 'end' }, { type: 'fulltime' });
    }
    this.phaseT = 0;
  }

  // ---------------------------------------------------------------- ball path prediction

  updateBallPath(): void {
    const path = this.ballPath;
    path.length = 0;
    const b = this.ball;
    this.pathKick = b.owner >= 0 ? -1 : this.kickId;
    if (b.owner >= 0) {
      const o = this.players[b.owner];
      for (let i = 1; i <= 16; i++) {
        const t = i * 0.1;
        path.push({ t, x: b.pos.x + o.vel.x * t, y: b.pos.y, z: b.pos.z + o.vel.z * t });
      }
      return;
    }
    this.predictLooseFlight((x, y, z, t) => {
      path.push({ x, y, z, t });
      return false;
    });
  }

  /** Read-only flight prediction, shared by the AI's cached path and a rebound's immediate contact check. */
  private predictLooseFlight(visit: (x: number, y: number, z: number, t: number) => boolean): void {
    const b = this.ball;
    let x = b.pos.x, y = b.pos.y, z = b.pos.z;
    let vx = b.vel.x, vy = b.vel.y, vz = b.vel.z;
    const dt = 0.05;
    const curl = this.curlNow();
    for (let i = 1; i <= 64; i++) {
      const grounded = y <= BALL_R + 0.01 && Math.abs(vy) < 0.9;
      if (grounded) {
        y = BALL_R;
        vy = 0;
        const sh = Math.hypot(vx, vz);
        if (sh > 1e-3) {
          const ns = Math.max(0, sh - (ROLL_A + ROLL_B * sh) * dt);
          vx *= ns / sh;
          vz *= ns / sh;
        }
        if (curl !== 0) {
          // (The curled pass's roll: the same pull as rollCurlStep.)
          const k = curl * Math.exp(-ROLL_CURL_DECAY * (i - 1) * dt) * dt;
          const nvx = vx - k * vz;
          vz += k * vx;
          vx = nvx;
        }
      } else {
        vy -= GRAVITY * dt;
        const sp = Math.hypot(vx, vy, vz);
        const k = AIR_DRAG * sp * dt;
        vx -= vx * k;
        vy -= vy * k;
        vz -= vz * k;
      }
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      if (y < BALL_R) {
        y = BALL_R;
        vy = vy < -1.1 ? -vy * 0.56 : 0;
        vx *= 0.86;
        vz *= 0.86;
      }
      if (i % 2 === 0 && visit(x, y, z, i * dt)) return;
    }
  }

  // ---------------------------------------------------------------- orders & kicking

  order(
    p: Player, kind: KickKind, dirX: number, dirZ: number, power: number, target: number,
    firstTime: boolean, aim?: { x: number; z: number }, land?: number,
  ): KickOrder | null {
    if (p.sentOff) return null;
    if (this.stepIn === p.idx && p.order) return null; // already on his way in to strike it
    if (p.state !== 'move' && p.state !== 'hold' && !(p.state === 'kick' && p.poke)) return null;
    p.order = {
      kind, dirX, dirZ, power, target, firstTime,
      aimX: aim?.x, aimZ: aim?.z, land,
      expires: firstTime ? 0.6 : 0.6,
    };
    if (!firstTime && this.usesRunUp(p) && p.state === 'move') {
      // Step in from the run-up first (holdDeadBall walks him in, then starts the kick).
      this.stepIn = p.idx;
      this.stepInT = 0;
      p.kickLeg = this.runUpFoot;
      return p.order;
    }
    if (!firstTime) {
      const run = p.speed();
      p.quickRecovery = this.isHumanControlled(p) && this.phase === 'play';
      p.setState(kind === 'throw' || (kind === 'keeper' && p.isKeeper) ? 'throw' : 'kick');
      p.kickT = 0;
      p.kickLeg = this.strikeFoot(p);
      // A shot: he opens his body to the goal as he winds up (Player.kickFace).
      if (kind === 'shot' && this.phase === 'play') p.kickFace = Math.atan2(-this.ball.pos.z * 0.5, this.attackDir(p.side) * HALF_L - this.ball.pos.x);
      if (kind === 'shot' && this.phase === 'play' && run > PLANT_SPEED) {
        // Out of a sprint: a plant step first, braking into the strike.
        const k = clamp((run - PLANT_SPEED) / (SPRINT_SPEED - PLANT_SPEED), 0, 1);
        p.plant = 0.5 + 0.5 * k;
        p.kickWindup += PLANT_MIN + (PLANT_MAX - PLANT_MIN) * k;
      }
    }
    return p.order;
  }

  /**
   * The foot `p` strikes the ball with: the one on the ball's side of his body, unless it's near enough the
   * middle for him to shape up to it with his good foot.
   */
  private strikeFoot(p: Player): 1 | -1 {
    const bx = this.ball.pos.x - p.pos.x;
    const bz = this.ball.pos.z - p.pos.z;
    const side = -Math.sin(p.facing) * bx + Math.cos(p.facing) * bz;
    if (Math.abs(side) < STRONG_SIDE) return p.foot;
    return side > 0 ? 1 : -1;
  }

  private ballReach(p: Player): 'foot' | 'head' | null {
    const b = this.ball.pos;
    const df = dist2(p.footX(), p.footZ(), b.x, b.z);
    if (df < 1.0 && b.y < 1.05) return 'foot';
    const dh = dist2(p.pos.x, p.pos.z, b.x, b.z);
    // A leaping player reaches higher.
    if (dh < 0.95 && b.y >= 1.05 && b.y < 2.55 + p.y) return 'head';
    return null;
  }

  /**
   * A player waiting on a first-time ball that will arrive above head height takes off early: when
   * the ball is HEADER_LEAD from his head he leaps, so he meets it near the top of the jump rather
   * than flat-footed. The flight is projected with the same air model as the ball (and the player
   * carried on at his current velocity).
   */
  private headerJump(p: Player): void {
    const b = this.ball;
    if (p.y > 0 || p.state !== 'move' || b.owner >= 0 || b.held) return;
    if (b.pos.y < 0.9 && b.vel.y < 2) return;
    let x = b.pos.x;
    let y = b.pos.y;
    let z = b.pos.z;
    let vx = b.vel.x;
    let vy = b.vel.y;
    let vz = b.vel.z;
    const dt = 1 / 60;
    for (let i = 1; i <= 27; i++) {
      vy -= GRAVITY * dt;
      const k = AIR_DRAG * Math.hypot(vx, vy, vz) * dt;
      vx -= vx * k;
      vy -= vy * k;
      vz -= vz * k;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      if (y < BALL_R + 0.05) return; // lands first: it's a volley or a bouncing ball
      const t = i * dt;
      const d = dist2(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t, x, z);
      if (d < 0.95 && y < 2.55 + 0.49) {
        if (y >= HEADER_JUMP_Y && t <= HEADER_LEAD) {
          p.vy = HEADER_VY;
          p.y = 0.01;
        }
        return;
      }
    }
  }

  private resolveOrders(dt: number): void {
    const kick0 = this.kickId;
    const contact: { p: Player; reach: 'foot' | 'head' }[] = [];
    for (const p of this.players) {
      const o = p.order;
      if (!o) continue;
      o.expires -= dt;
      if (o.firstTime) {
        if (o.looseStrike !== undefined && (o.looseStrike !== this.kickId || this.phase !== 'play' ||
          this.ball.held || (this.ball.owner >= 0 && this.ball.owner !== p.idx))) {
          p.order = null;
          continue;
        }
        if (p.state !== 'move' || o.expires < 0) {
          p.order = null;
          continue;
        }
        if (this.ball.held) continue;
        if (this.ball.owner >= 0 && this.ball.owner !== p.idx) continue;
        this.headerJump(p);
        const reach = this.ballReach(p);
        if (reach) contact.push({ p, reach });
        continue;
      }
      // (A kick's contact: KICK_WINDUP, longer for a human's strike or a plant step: Player.kickWindup.)
      const windup = p.state === 'throw' ? 0.26 : p.kickWindup;
      if (this.stepIn === p.idx && p.state === 'move') continue;
      if (p.state !== 'kick' && p.state !== 'throw') {
        p.order = null;
        continue;
      }
      if (p.stateT < windup) continue;
      const held = this.ball.held && this.ball.owner === p.idx;
      const reach = held || this.ball.owner === p.idx ? 'foot' : this.ballReach(p);
      if (reach && (this.ball.owner < 0 || this.ball.owner === p.idx)) this.execute(p);
      p.order = null;
    }
    // First-time strikes and headers: when several players meet the same ball in the same tick,
    // one of them wins the contact (a fair draw, weighted to the better in the air), not whoever
    // happens to be last in the list.
    if (contact.length === 0 || this.kickId !== kick0) return;
    let win = contact[0];
    const duel = contact.length > 1 && contact.some((c) => c.p.side !== contact[0].p.side);
    if (contact.length > 1) {
      let tot = 0;
      const w = contact.map((c) => {
        let s = c.reach === 'head' ? 0.6 + (c.p.stat.defending + c.p.stat.shooting) / 400 : 1;
        // Attacking the ball at pace (a runner onto a cross) beats standing and waiting for it,
        // and so does getting up early for it.
        if (c.p.speed() > 4.5) s *= 1.3;
        if (c.reach === 'head' && c.p.y > 0.25) s *= 1.15;
        // (The human's man locked onto it, AIR_*: he has set himself for it.)
        if (this.airLocked(c.p)) s *= AIR_DUEL_EDGE;
        tot += s;
        return s;
      });
      let r = this.rng.next() * tot;
      for (let i = 0; i < contact.length; i++) {
        r -= w[i];
        if (r <= 0) {
          win = contact[i];
          break;
        }
      }
    }
    // The losers of a 50/50 are knocked off balance.
    if (duel) for (const c of contact) if (c.p.side !== win.p.side) c.p.stumbleT = Math.max(c.p.stumbleT, STUMBLE_BUMP);
    // Aerial duel: the loser sometimes goes through the back of the winner (or pushes him).
    if (duel && win.reach === 'head' && this.phase === 'play') {
      const loser = contact.find((c) => c.p.side !== win.p.side && dist2(c.p.pos.x, c.p.pos.z, win.p.pos.x, win.p.pos.z) < 1.6);
      if (loser && !loser.p.isKeeper && this.rng.chance(AERIAL_FOUL * this.foulScale)) {
        win.p.order = null;
        loser.p.order = null;
        this.foul(loser.p, win.p);
        return;
      }
    }
    this.firstTimeContact(win.p, win.reach);
  }

  /** Execute a first-time order at the moment of contact (volley, or header when it's at head height). */
  private firstTimeContact(p: Player, reach: 'foot' | 'head'): void {
    const o = p.order;
    if (!o) return;
    if (reach === 'head') {
      if (o.kind === 'shot') o.kind = 'header';
      else if (o.kind !== 'header') {
        o.kind = 'header';
        if (o.target < 0 && o.aimX === undefined) {
          // Header pass along the aim.
          const l = Math.hypot(o.dirX, o.dirZ) || 1;
          o.aimX = p.pos.x + (o.dirX / l) * 14;
          o.aimZ = p.pos.z + (o.dirZ / l) * 14;
        }
      }
      p.headerT = 1;
      // Normally already in the air (headerJump); a ball that got there too quickly for that is
      // still met with a spring off the ground if it's high.
      if (p.y === 0 && this.ball.pos.y > HEADER_JUMP_Y + 0.15) {
        p.vy = HEADER_VY * 0.8;
        p.y = 0.01;
      }
    } else if (o.kind === 'header') {
      // Ball dropped below head height: volley a header shot, otherwise knock the aimed ball on.
      o.kind = o.aimX === undefined && o.target < 0 ? 'shot' : 'lob';
    }
    p.setState('kick');
    p.kickT = 0.32;
    p.quickRecovery = this.isHumanControlled(p) && this.phase === 'play';
    if (reach === 'foot') p.kickLeg = this.strikeFoot(p);
    this.execute(p);
  }

  private execute(p: Player): void {
    const o = p.order;
    if (!o) return;
    // First to a pass he was offside for: the flag is up before he can do anything with it.
    if (this.offsideTouch(p)) {
      p.order = null;
      return;
    }
    const b = this.ball;
    if (b.held && b.owner === p.idx) {
      b.held = false;
      if (o.kind === 'throw' || o.kind === 'keeper') {
        b.pos.x = p.pos.x + Math.cos(p.facing) * 0.35;
        b.pos.z = p.pos.z + Math.sin(p.facing) * 0.35;
        b.pos.y = o.kind === 'throw' ? 2.1 : 1.5;
        if (o.kind === 'throw' && this.restart?.kind === 'throwin') {
          // Sideways throws used to start 25 cm outside the pitch and be called out before entering it.
          b.pos.x = clamp(b.pos.x, -HALF_L + 0.3, HALF_L - 0.3);
          b.pos.z = Math.sign(this.restart.z) * (HALF_W - 0.12);
        }
      } else {
        b.pos.x = p.pos.x + Math.cos(p.facing) * 0.6;
        b.pos.z = p.pos.z + Math.sin(p.facing) * 0.6;
        b.pos.y = 0.55;
      }
    }
    const so = this.phase === 'shootout' && this.shootout?.taker === p.idx ? this.shootout : null;
    // Timed finishing: a second tap before the strike is judged now, at contact.
    const fin = this.ctl[p.side].finish;
    const timed = fin && fin.p === p.idx && fin.contact < 0 && o.kind === 'shot' ? fin : null;
    let grade: TimingGrade | null = null;
    if (timed && timed.tap >= 0) {
      const off = timed.t - timed.tap;
      grade = off <= FINISH_WINDOWS.perfect + 1e-6 ? 'perfect' : off <= FINISH_WINDOWS.good + 1e-6 ? 'good' : 'early';
      o.finish = TIMING_ERR[grade];
      o.wild = grade === 'early';
    }
    // (The human's in-match penalty is struck at his aim point, the same model as his shootout kicks.)
    const r0 = this.restart;
    const ps = this.ctl[p.side].penStrike;
    const inMatchPen = ps && ps.taker === p.idx && o.kind === 'shot' && this.phase === 'restart' &&
      r0?.kind === 'penalty' && r0.taker === p.idx ? ps.aim : null;
    // (Any strike ends a pending penalty strike, whoever's it was.)
    this.ctl[0].penStrike = this.ctl[1].penStrike = null;
    // (The human's shooting free kick is struck at his reticle too: setPiece.ts freeKickLaunch.)
    const fs = this.ctl[p.side].fkStrike;
    const fkAim = fs && fs.taker === p.idx && o.kind === 'shot' && this.phase === 'restart' && r0?.kind === 'freekick' && r0.taker === p.idx ? fs.aim : null;
    this.ctl[0].fkStrike = this.ctl[1].fkStrike = null;
    // (Struck: the reticle goes this frame.)
    if (r0?.kind === 'penalty' && r0.taker === p.idx) this.ctl[p.side].penAim = null;
    const pen = so?.pen ?? inMatchPen;
    // (A Blitz rocket or a SUPER SHOT is its own kind of strike: never a knuckleball or a curler as well.)
    const humanShot = o.kind === 'shot' && !so && !pen && this.isHumanControlled(p);
    const megaWas = humanShot && this.cfg.mode === 'blitz' ? effectLeft(this, p.side, 'mega') : 0;
    const superWas = humanShot && !!this.cfg.hype && superArmed(this, p.side);
    const L = pen ? penaltyLaunch(this, p, pen) : fkAim ? freeKickLaunch(this, p, fkAim) : resolveKick(this, p, o);
    if (this.cfg.hype && !so && !pen) superLaunch(this, p, L);
    const special = humanShot && ((megaWas > 0 && effectLeft(this, p.side, 'mega') <= 0) || (superWas && !superArmed(this, p.side)));
    if (special) {
      if (L.style === 'curler') delete L.style;
    } else if (humanShot && knuckleOn(this, p, o, L)) knuckleLaunch(this, L);
    // (A ground pass isn't laser-straight: a touch of curl, pace and skim: actions.naturalPass.)
    if (!so) naturalPass(this, p, L, this.kickId + 1);
    b.owner = -1;
    b.vel.x = L.vx;
    b.vel.y = L.vy;
    b.vel.z = L.vz;
    b.spin.x = L.spinX;
    b.spin.y = L.spinY;
    b.spin.z = L.spinZ;
    // (A knuckleball's wobble and dip ride on the ball; any other kick ends one, and any kick ends an aftertouch.)
    b.knuckle = L.knuckle ?? null;
    b.aftertouch = null;
    if (b.pos.y < BALL_R) b.pos.y = BALL_R;
    if (L.vy > 0.5 && b.pos.y <= BALL_R + 0.01) b.pos.y = BALL_R + 0.02;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.kickCooldown = 0.3;
    p.order = null;
    this.kickId++;
    this.rollCurl = L.roll ?? 0;
    this.curlKick = this.kickId;
    this.curlBy = p.idx;
    this.sinceKick = 0;
    this.kickX = b.pos.x;
    this.kickZ = b.pos.z;
    this.kickSide = p.side;
    this.kickKind = L.kind;
    const isShot = L.kind === 'shot' || (L.kind === 'header' && L.target < 0 && o.aimX === undefined);
    if (isShot) {
      this.shotClock = 0;
      this.shotSide = p.side;
      this.stats.shots[p.side]++;
      this.shotOnTarget = onTarget(this, p.side);
      if (this.shotOnTarget) this.stats.onTarget[p.side]++;
      this.shooter = p.idx;
      this.shotKick = this.kickId;
      this.shotWasOnTarget = this.shotOnTarget;
      this.shotSpeed = Math.hypot(L.vx, L.vy, L.vz);
      this.shotDist = dist2(b.pos.x, b.pos.z, this.attackDir(p.side) * HALF_L, 0);
      this.shotCurl = clamp(Math.abs(L.spinY) / CURL_SPIN, 0, 1);
      this.shotStyle = L.style ?? null;
      this.shotWeakFoot = !!L.weak;
      this.shotBalance = L.balance ?? 0;
      this.shotByHuman = this.isHumanControlled(p);
      this.shotTiming = grade;
      // AFTERTOUCH: his strike with the foot (not a chip, not a knuckleball) can be bent from the stick for a moment.
      const hp = this.ctl[p.side].prev;
      b.aftertouch = humanShot && !special && L.kind === 'shot' && L.style !== 'chip' && L.style !== 'knuckle'
        ? { kick: this.kickId, p: p.idx, side: p.side, t: 0, mx: hp.mx, mz: hp.mz, spin: 0, shown: false }
        : null;
      if (timed) {
        timed.contact = timed.t;
        timed.kick = this.kickId;
        timed.aim = L.aim ?? null;
        if (grade) this.events.push({ type: 'timing', player: p.idx, grade });
      }
      const rr = this.restart;
      if (this.phase === 'restart' && rr && rr.taker === p.idx && isDirectFreeKick(this, rr)) this.fkShotKick = this.kickId;
      this.passTarget = -1;
    } else {
      this.passTarget = L.target;
      this.passT = 0;
      // (AUTO SPRINT's sprint makes the run only from the halfway line on: a centre-back's pass out isn't a one-two.)
      if (this.isHumanControlled(p) && this.phase === 'play' && L.kind === 'pass' && p.sprint && !p.isKeeper &&
        (this.ctl[p.side].prev.sprint || p.pos.x * this.attackDir(p.side) > -HALF_L * 0.1)) p.giveGoT = 2.4;
      if (L.target >= 0) this.stats.passes[p.side]++;
      // (The human's own ball: its receiver's first touch is kind to it, HUMAN_PASS_TRAP.)
      if (this.isHumanControlled(p)) this.humanPassKick = this.kickId;
    }
    // Offside is judged the moment a pass is played (never from a throw-in, corner or goal kick).
    this.offWatch = null;
    const rs = this.restart;
    const noOffside = this.phase === 'restart' && rs && rs.taker === p.idx &&
      (rs.kind === 'throwin' || rs.kind === 'corner' || rs.kind === 'goalkick');
    if (this.offside && !isShot && L.kind !== 'clear' && L.kind !== 'throw' && !noOffside && this.phase !== 'shootout') {
      const off: number[] = [];
      for (const q of this.bySide[p.side]) {
        if (q !== p && this.inOffsidePosition(q)) off.push(q.idx);
      }
      if (off.length) this.offWatch = { kick: this.kickId, side: p.side, passer: p.idx, players: off };
    }
    this.events.push({ type: 'kick', power: L.power, x: b.pos.x, y: b.pos.y, z: b.pos.z, kind: L.kind,
      player: p.idx, firstTime: o.firstTime, ...(L.style ? { style: L.style } : {}) });
    if (this.human[p.side] && L.target >= 0 && !isShot) {
      const r = this.players[L.target];
      if (r.side === p.side) this.ctl[p.side].active = r.idx;
    }
    const r = this.restart;
    if (this.phase === 'restart' && r && r.taker === p.idx) {
      if (isCrossingRestart(this, r)) {
        this.setPieceKick = this.kickId;
        this.setPieceDriven = !!o.driven;
        this.spContest = this.rng.chance(0.45);
      }
      if (isDirectFreeKick(this, r)) {
        this.wallKick = this.kickId;
        this.wall = [...this.brains[r.side === 0 ? 1 : 0].spWall];
        this.wallJumped = false;
      }
    }
    if (this.phase === 'kickoff' || this.phase === 'restart') {
      if (this.phase === 'kickoff') {
        this.events.push({ type: 'whistle', kind: 'short' });
        // A human's kick-off: the other side stands off it until its man has it (KO_GUARD_T).
        if (this.human[p.side] && L.target >= 0) this.koGuard = { side: p.side, kick: this.kickId, t: 0 };
      }
      this.phase = 'play';
      this.phaseT = 0;
      this.restart = null;
    }
    if (so?.stage === 'aim') this.shootoutStrike();
    else if (inMatchPen) this.penaltyKeeper(p);
  }

  keeperDistribute(k: Player, dirX = 0, dirZ = 0, long = false, punt = false): void {
    if (k.state !== 'hold') return;
    const ad = this.attackDir(k.side);
    if (punt) {
      k.setState('move');
      this.keeperPunt(k, dirX, dirZ);
      return;
    }
    if (dirX !== 0 || dirZ !== 0) {
      const tgt = pickReceiver(this, k, dirX, dirZ, long ? 'lob' : 'pass');
      k.setState('move');
      // (The human's keeper turns to the man it's for first, so it leaves his hands towards him.)
      const t = tgt >= 0 ? this.players[tgt] : null;
      k.facing = t ? Math.atan2(t.pos.z - k.pos.z, t.pos.x - k.pos.x) : Math.atan2(dirZ, dirX);
      this.order(k, long ? 'lob' : 'keeper', dirX, dirZ, 1, tgt, false);
      return;
    }
    // AI: short to a free defender, otherwise launch it.
    let best = -1;
    let bestS = -Infinity;
    for (const t of this.bySide[k.side]) {
      if (t === k || t.sentOff) continue;
      const d = dist2(k.pos.x, k.pos.z, t.pos.x, t.pos.z);
      if (d > 28 || d < 6) continue;
      // Never roll it across the face of our own goal.
      if (Math.sign(t.pos.z) !== Math.sign(k.pos.z) && Math.abs(t.pos.z - k.pos.z) > 16) continue;
      let open = 10;
      for (const o of this.bySide[k.side === 0 ? 1 : 0]) if (!o.sentOff) open = Math.min(open, dist2(o.pos.x, o.pos.z, t.pos.x, t.pos.z));
      const s = open - d * 0.08 + this.rng.next() * 2;
      if (s > bestS) {
        bestS = s;
        best = t.idx;
      }
    }
    k.setState('move');
    if (best >= 0 && bestS > 5 && this.rng.chance(0.7)) {
      const t = this.players[best];
      this.order(k, 'keeper', t.pos.x - k.pos.x, t.pos.z - k.pos.z, 0.6, best, false);
    } else {
      let fw = -1;
      let fd = -Infinity;
      for (const t of this.bySide[k.side]) {
        if (t.sentOff || t.isKeeper || (this.offside && this.inOffsidePosition(t))) continue;
        const s = t.pos.x * ad + this.rng.next() * 12 - (t.role === 'DF' ? 30 : 0);
        if (s > fd) {
          fd = s;
          fw = t.idx;
        }
      }
      if (fw < 0) {
        this.order(k, 'clear', ad, 0, 1, -1, false, { x: k.pos.x + ad * 40, z: 0 });
        return;
      }
      const t = this.players[fw];
      this.order(k, 'lob', t.pos.x - k.pos.x, t.pos.z - k.pos.z, 1, fw, false);
    }
  }

  /**
   * The human's keeper's punt (SHOOT, from his hands or at his feet): the biggest kick he has, at the man furthest up
   * the pitch the stick's way (never an offside one); with nobody to find, a clearance up the middle.
   */
  private keeperPunt(k: Player, dirX: number, dirZ: number): void {
    const ad = this.attackDir(k.side);
    let fw = -1;
    let fs = -Infinity;
    const dl = Math.hypot(dirX, dirZ) || 1;
    for (const t of this.bySide[k.side]) {
      if (t === k || t.sentOff || t.isKeeper || (this.offside && this.inOffsidePosition(t))) continue;
      const tx = t.pos.x - k.pos.x;
      const tz = t.pos.z - k.pos.z;
      const tl = Math.hypot(tx, tz) || 1;
      const sc = t.pos.x * ad + ((tx * dirX + tz * dirZ) / (tl * dl)) * 14 - (t.role === 'DF' ? 30 : 0);
      if (sc > fs) {
        fs = sc;
        fw = t.idx;
      }
    }
    if (fw >= 0) {
      const t = this.players[fw];
      k.facing = Math.atan2(t.pos.z - k.pos.z, t.pos.x - k.pos.x);
      this.order(k, 'lob', t.pos.x - k.pos.x, t.pos.z - k.pos.z, 1, fw, false);
    } else {
      k.facing = ad > 0 ? 0 : Math.PI;
      this.order(k, 'clear', ad, 0, 1, -1, false, { x: k.pos.x + ad * 40, z: 0 });
    }
  }

  /**
   * Skill move: push the ball 5–6 m ahead and burst after it. (It used to leave the foot at 13-15 m/s and
   * roll ~18 m: he only caught it ~12 m on, often after a defender had. Bent round a defender in its line.)
   */
  knockOn(p: Player, dirX: number, dirZ: number): void {
    const b = this.ball;
    const l = Math.hypot(dirX, dirZ) || 1;
    const k = knockAssist(this, p, dirX / l, dirZ / l);
    const ux = k.x;
    const uz = k.z;
    const sp = Math.max(p.speed(), 4) + 4.5 + (p.stat.pace / 100) * 1.5;
    b.owner = -1;
    b.vel.x = ux * sp;
    b.vel.z = uz * sp;
    b.vel.y = 0.6;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.kickCooldown = 0.32;
    p.burstT = 1.1;
    p.facing = Math.atan2(uz, ux);
    this.passTarget = -1;
    this.events.push({ type: 'kick', power: 0.3, x: b.pos.x, y: b.pos.y, z: b.pos.z, kind: 'pass' });
    this.events.push({ type: 'skill', player: p.idx });
  }

  /** Keeper with the ball at their feet: safe pass if one is on, otherwise hoof it. */
  keeperClear(k: Player): void {
    const ad = this.attackDir(k.side);
    let best = -1;
    let bestS = -Infinity;
    for (const t of this.bySide[k.side]) {
      if (t === k || t.sentOff) continue;
      const d = dist2(k.pos.x, k.pos.z, t.pos.x, t.pos.z);
      if (d < 6 || d > 30) continue;
      let open = 10;
      for (const o of this.bySide[k.side === 0 ? 1 : 0]) if (!o.sentOff) open = Math.min(open, dist2(o.pos.x, o.pos.z, t.pos.x, t.pos.z));
      if (open - d * 0.1 > bestS) {
        bestS = open - d * 0.1;
        best = t.idx;
      }
    }
    if (best >= 0 && bestS > 4) {
      const t = this.players[best];
      this.order(k, 'pass', t.pos.x - k.pos.x, t.pos.z - k.pos.z, 0.6, best, false);
    } else {
      this.order(k, 'clear', ad, 0, 1, -1, false, { x: k.pos.x + ad * 45, z: (this.rng.next() - 0.5) * 30 });
    }
  }

  // ---------------------------------------------------------------- human control

  /**
   * AFTERTOUCH (see AFTERTOUCH_T; the window's state rides on the ball, Ball.aftertouch): `side`'s human's stick this
   * step against where it was when he struck the shot in flight. A push across the ball's line asks for sidespin that
   * way; the ball gets it at AFTERTOUCH_RATE.
   */
  private aftertouchStep(pad: Pad, side: Side, dt: number): void {
    const b = this.ball;
    const a = b.aftertouch;
    if (!a || a.side !== side) return;
    a.t += dt;
    if (a.t > AFTERTOUCH_T + 1e-9 || this.phase !== 'play' || this.kickId !== a.kick || b.owner >= 0 || b.held || b.lastTouch !== a.p || b.inGoal !== 0) {
      b.aftertouch = null;
      return;
    }
    const hs = b.hspeed();
    if (hs < 5) return;
    // (What was put on has faded as any spin does: Ball.step.)
    const grounded = b.pos.y <= BALL_R + 0.005 && Math.abs(b.vel.y) < 0.9;
    a.spin *= Math.exp(-SPIN_DECAY * (grounded ? 4 : 1) * dt);
    // The stick across the flight (along the unit (nx, nz)) now, and at the strike. Only a push across counts, and
    // only what it is beyond where the stick already was that way: left where it was, eased off or let go, nothing.
    const nx = -b.vel.z / hs;
    const nz = b.vel.x / hs;
    const was = a.mx * nx + a.mz * nz;
    const now = pad.mx * nx + pad.mz * nz;
    const beyond = now * was > 0 ? Math.max(0, Math.abs(now) - Math.abs(was)) : Math.abs(now);
    const want = Math.sign(now) * clamp((beyond - AFTERTOUCH_DEAD) / (AFTERTOUCH_FULL - AFTERTOUCH_DEAD), 0, 1);
    // (Ball.step's Magnus pulls a ball along -(nx, nz) for a positive spin about y: the spin asked for is the other sign.)
    const add = clamp(-want * AFTERTOUCH_SPIN - a.spin, -AFTERTOUCH_RATE * dt, AFTERTOUCH_RATE * dt);
    if (Math.abs(add) < 1e-9) return;
    b.spin.y += add;
    a.spin += add;
    // (It may be on target now, or not any more.)
    const on = onTarget(this, a.side);
    if (on !== this.shotOnTarget) {
      this.stats.onTarget[a.side] += on ? 1 : -1;
      this.shotOnTarget = on;
      this.shotWasOnTarget = on;
    }
    if (!a.shown && Math.abs(a.spin) >= AFTERTOUCH_SHOWN) {
      a.shown = true;
      this.events.push({ type: 'aftertouch', player: a.p, dir: -a.spin * nz >= 0 ? 1 : -1 });
    }
  }

  /** `side`'s human's pad for this step (this.h is his HumanCtl). */
  private applyHuman(dt: number, pad: Pad, side: Side): void {
    const hs = side;
    this.aftertouchStep(pad, side, dt);
    let passP = pad.pass && !this.h.prev.pass;
    // Timed finishing: a SHOOT press while a strike is being timed is its second tap (judged, and used up:
    // it doesn't slide, charge or strike again until it's let go).
    this.finishTick(dt);
    if (pad.shoot && !this.h.prev.shoot && this.finishTap()) this.h.finishHeld = true;
    let shootP = pad.shoot && !this.h.prev.shoot && !this.h.finishHeld;
    if (shootP) this.h.defendingShotHold = this.phase === 'play' && this.ball.owner >= 0 && this.players[this.ball.owner].side !== hs;
    const shootR = !pad.shoot && this.h.prev.shoot && !this.h.finishHeld && !this.h.defendingShotHold;
    if (!pad.shoot) this.h.defendingShotHold = false;
    if (!pad.shoot) this.h.finishHeld = false;
    let throughP = pad.through && !this.h.prev.through;
    const throughR = !pad.through && this.h.prev.through;
    const stickLen = Math.hypot(pad.mx, pad.mz);
    // Charge is measured while held and read on the release frame.
    // A tap is a proper driven shot (round 9's critic: 12 m taps went in 1/6 at a 0.15 floor); a hold adds pace and lift.
    const shootPower = clamp(this.h.shootCharge / SHOOT_BAR, 0.45, 1);
    const throughHold = this.h.throughCharge;
    if (!pad.shoot && !this.h.prev.shoot) this.h.chipArmed = false;
    this.h.shootCharge = pad.shoot && !this.h.finishHeld && !this.h.defendingShotHold ? this.h.shootCharge + (dt * SHOOT_BAR) / SHOOT_FULL_T : 0;
    this.h.throughCharge = pad.through ? this.h.throughCharge + dt : 0;
    if (this.phase === 'shootout') {
      this.shootoutInput(pad, shootR, shootPower, stickLen, side, dt);
      return;
    }
    // A pass being charged doesn't outlive open play (nor does the aerial lock).
    if (this.h.hp && this.phase !== 'play') this.endPass();
    if (this.phase !== 'play') this.h.air = null;
    // The pass preview is set again below while his man has it at his feet (updatePreview); a called run
    // lasts until the ball comes (or CALL_T).
    this.h.passPreview = this.h.throughPreview = -1;
    this.h.throwPreview = null;
    this.h.keeperOut = false;
    this.h.pressing = false;
    this.h.calledT += dt;
    if (this.h.calledRun >= 0 && (this.h.calledT > CALL_T || this.phase !== 'play')) this.h.calledRun = -1;

    // Set pieces we're taking.
    if ((this.phase === 'kickoff' || this.phase === 'restart') && this.restart && this.restart.side === side) {
      const t = this.players[this.restart.taker];
      this.h.active = t.idx;
      t.wantX = t.wantZ = 0;
      const kind = this.restart.kind;
      // Keyboard / d-pad (no analog magnitude): remembered from the last time the stick was pushed.
      if (stickLen > 0.3) this.h.padDigital = pad.digital ?? isDigitalStick(pad.mx, pad.mz, this.restartAim);
      else if (pad.digital !== undefined) this.h.padDigital = pad.digital;
      // A penalty is aimed at a point on the goal line (the keys slide it, a stick puts it there).
      if (kind === 'penalty' && this.phase === 'restart') {
        this.penaltyInput(t, pad, passP, throughR, throughHold, shootR, shootPower, dt);
        return;
      }
      // A shooting free kick has a reticle on the goal, a corner or a wide free kick a landing ring in the box
      // (setPiece.ts): placed the way a penalty's aim is, not by turning the taker.
      if (this.phase === 'restart' && kind === 'freekick' && !this.restart.indirect && isDirectFreeKick(this, this.restart)) {
        this.freeKickInput(t, pad, passP, throughR, throughHold, shootR, shootPower, dt);
        return;
      }
      if (this.phase === 'restart' && isCrossingRestart(this, this.restart)) {
        this.deliveryInput(t, pad, passP, throughR, shootR, side, dt);
        return;
      }
      // On free kicks and corners the keys turn the aim steadily (AIM_TURN) from the default instead of
      // snapping it to one of eight directions; W (towards goal) puts it back. An analog stick aims
      // directly. On the frame a free kick is struck the stick is read for curl only, so a flick
      // sideways bends the ball without swinging the aim.
      const rotating = this.h.padDigital && this.phase === 'restart' && (kind === 'freekick' || kind === 'corner');
      const striking = kind === 'freekick' && (shootR || throughR || passP);
      if (stickLen > 0.3 && kind !== 'kickoff' && this.stepIn !== t.idx && !striking && !(kind === 'throwin' && t.order)) {
        const want = Math.atan2(pad.mz, pad.mx);
        if (!rotating) t.facing = want;
        else {
          const off = angleDiff(this.restartAim, want);
          if (Math.abs(off) < 0.3) t.facing = this.restartAim;
          else if (Math.abs(off) < 2.6) t.facing = turnToward(t.facing, want, AIM_TURN * dt);
        }
      }
      if (this.phase === 'restart' && this.phaseT < HUMAN_RESTART_LOCK && kind !== 'throwin') return;
      const useStick = stickLen > 0.3 && !rotating;
      const dx = useStick ? pad.mx : Math.cos(t.facing);
      const dz = useStick ? pad.mz : Math.sin(t.facing);
      const throwAim = this.restartPreview(t, kind, pad, stickLen, dx, dz);
      // A free kick is struck where the aim arrow (the taker's facing) meets the goal line; left on
      // the default aim, he picks the side the keeper leaves open himself.
      const fkShot = (pw: number) => {
        const o = this.order(t, 'shot', Math.cos(t.facing), Math.sin(t.facing), pw, -1, false);
        if (o) {
          o.curl = stickCurl(pad.mz);
          const az = Math.abs(angleDiff(this.restartAim, t.facing)) > 0.01 ? this.aimOnGoalLine(t) : null;
          if (az !== null) o.aimZ = az;
          else o.dirZ = 0;
        }
      };
      if (kind === 'kickoff') {
        if (passP || throughP || shootP) {
          // Always to a team-mate (kickoffMate), whatever the stick says and whichever button it was.
          const mate = this.kickoffMate(t, pad, stickLen);
          if (mate) this.order(t, 'pass', mate.pos.x - t.pos.x, mate.pos.z - t.pos.z, 0.5, mate.idx, false);
          else {
            const ad = this.attackDir(side);
            this.order(t, 'pass', -ad * 0.4, 1, 0.5, -1, false);
          }
        }
      } else if (kind === 'throwin') {
        if ((passP || throughP) && !t.order && throwAim) {
          const aim = throwAim;
          t.facing = Math.atan2(aim.z - t.pos.z, aim.x - t.pos.x);
          this.order(t, 'throw', aim.x - t.pos.x, aim.z - t.pos.z, 0.5, this.h.passPreview, false, aim);
        }
      } else {
        const fdx = kind === 'freekick' ? Math.cos(t.facing) : dx;
        const fdz = kind === 'freekick' ? Math.sin(t.facing) : dz;
        if (passP) this.order(t, 'pass', fdx, fdz, 0.6, -1, false);
        else if (throughR) this.order(t, 'lob', fdx, fdz, clamp(throughHold / 0.8, 0.3, 1), -1, false);
        else if (shootR && kind === 'freekick') fkShot(shootPower);
        else if (shootR) this.order(t, 'lob', fdx, fdz, 1, -1, false);
      }
      return;
    }
    if (this.phase !== 'play') {
      // Free movement while the ball is dead.
      if (this.phase !== 'kickoff' && this.h.active >= 0 && this.players[this.h.active].side === side && !this.players[this.h.active].sentOff) {
        const p = this.players[this.h.active];
        p.sprint = pad.sprint || autoRun(this.h.assist, pad, stickLen);
        const full = this.h.assist.autoRun && stickLen > 1e-3 ? 1 / Math.min(1, stickLen) : 1;
        p.wantX = pad.mx * full;
        p.wantZ = pad.mz * full;
        p.faceTarget = null;
      }
      return;
    }

    const b = this.ball;
    // Our keeper has it in their hands: they're ours to distribute.
    if (b.held && b.owner >= 0 && this.players[b.owner].side === side) {
      const k = this.players[b.owner];
      this.h.active = k.idx;
      if (this.h.hp) this.endPass();
      const dx = stickLen > 0.3 ? pad.mx : this.attackDir(side);
      const dz = stickLen > 0.3 ? pad.mz : 0;
      // (Who his roll-out, PASS, or his lofted ball, THROUGH, would find: keeperDistribute's pick.)
      this.h.passPreview = pickReceiver(this, k, dx, dz, 'pass');
      this.h.throughPreview = pickReceiver(this, k, dx, dz, 'lob');
      this.h.keeperOut = false;
      this.h.air = null;
      // He walks it about his box with the stick (Player.step 'hold'; keepHeldBall keeps him inside it).
      k.wantX = pad.mx * KEEPER_CARRY;
      k.wantZ = pad.mz * KEEPER_CARRY;
      k.sprint = false;
      k.quickLegs = true;
      k.faceTarget = null;
      if (k.state === 'hold' && k.stateT > 0.3) {
        if (passP) this.keeperDistribute(k, dx, dz, false);
        else if (throughP) this.keeperDistribute(k, dx, dz, true);
        else if (shootP) this.keeperDistribute(k, dx, dz, true, true);
      }
      return;
    }

    if (this.h.active < 0 || this.players[this.h.active].side !== side || this.players[this.h.active].sentOff) {
      this.h.active = this.nearestTo(side, b.pos.x, b.pos.z, true);
    }
    if (this.h.active < 0) return;
    // His keeper is his only with the ball (in his hands above, at his feet here, or his own touch still his to get):
    // the moment it has left him an outfielder is, and the keeper is the AI's again (never stranded off his line).
    const gk = this.players[this.h.active];
    if (gk.isKeeper && b.owner !== gk.idx && !(b.owner < 0 && this.passTarget === gk.idx && b.lastTouch === gk.idx)) {
      const out = this.nearestTo(side, b.pos.x, b.pos.z, true);
      if (out >= 0) this.h.active = out;
    }
    const p = this.players[this.h.active];
    const hasBall = b.owner === p.idx;
    // KEEPER (the pad's SKILL button with the ball not ours): his keeper comes for it while it is held (keeper.ts).
    const ours = (b.owner >= 0 && this.players[b.owner].side === side) ||
      (b.owner < 0 && this.passTarget >= 0 && this.players[this.passTarget].side === side && this.kickSide === side);
    this.h.keeperOut = !!pad.skill && !ours && !b.held;
    if (p.isKeeper && hasBall && !p.order && !this.h.hp && p.state === 'move') {
      if ((p.ballT > KEEPER_FEET_MAX || this.oppWithin(side, p.pos.x, p.pos.z, KEEPER_PANIC_R)) && !passP && !throughP && !pad.shoot) {
        // At his feet with a man on him (or held too long) and nothing pressed: he moves it on himself.
        this.keeperClear(p);
        return;
      }
      if (shootP) {
        // SHOOT is his punt (no shot from his own box): struck on the press.
        this.keeperPunt(p, stickLen > 0.3 ? pad.mx : this.attackDir(side), stickLen > 0.3 ? pad.mz : 0);
        return;
      }
    }
    this.trackSwitch(p, pad, stickLen, hasBall, dt);
    p.faceTarget = null;
    // Winding up a shot he mostly plants and aims: the stick picks the corner, it doesn't carry him (he
    // used to be dragged ~4 m sideways by a stick held across the goal while charging).
    const move = hasBall && pad.shoot && !this.h.defendingShotHold ? SHOOT_CHARGE_MOVE : 1;
    // (AUTO SPRINT: the stick pushed sprints too; `run` is the button or the stick.)
    const run = pad.sprint || autoRun(this.h.assist, pad, stickLen);
    // (And its sprint is flat out however far past the threshold the thumb is: a thumb resting two thirds of the way
    // out used to get two thirds of his pace. Under the threshold the stick's length is his jog's.)
    const full = this.h.assist.autoRun && stickLen > 1e-3 ? move / Math.min(1, stickLen) : move;
    p.wantX = pad.mx * full;
    p.wantZ = pad.mz * full;
    p.sprint = run && move === 1;
    // Dribble assists: close control, skill cuts, shielding, path assist (dribble.ts).
    if (hasBall && !b.held) humanDribble(this, p, pad, stickLen, dt);
    if (p.isKeeper && hasBall) {
      // His keeper with it at his feet: a jog, and never out of his own box with it (a stick held up the pitch, as
      // it always is, must not march him out of his goal).
      const ad = this.attackDir(side);
      p.sprint = false;
      if (Math.abs(p.pos.x + ad * HALF_L) > BOX_DEPTH - KEEPER_BOX_IN && p.wantX * ad > 0) p.wantX = 0;
      if (Math.abs(p.pos.z) > BOX_W / 2 - KEEPER_BOX_IN && p.wantZ * p.pos.z > 0) p.wantZ = 0;
    }
    // A locked receive settled with the stick left alone: he turns up field with it (LOCK_SETTLE_T).
    const st = this.h.settle;
    if (st) {
      st.t -= dt;
      if (st.t <= 0 || st.player !== p.idx || !hasBall || stickLen >= 0.2) this.h.settle = null;
      else p.faceTarget = st.a;
    }

    const dirX = stickLen > 0.25 ? pad.mx : Math.cos(p.facing);
    const dirZ = stickLen > 0.25 ? pad.mz : Math.sin(p.facing);
    // Double-tap sprint while dribbling: knock it past your man and chase it.
    this.h.humanTime += dt;
    if (pad.sprint && !this.h.prev.sprint) {
      if (hasBall && this.h.humanTime - this.h.lastSprintTap < KNOCK_TAP && p.state === 'move' && !b.held) {
        this.knockOn(p, dirX, dirZ);
        this.h.lastSprintTap = -9;
      } else {
        this.h.lastSprintTap = this.h.humanTime;
      }
    }

    // Chip: THROUGH tapped while SHOOT is charging fires it there and then, at the charge so far (or SHOOT
    // let go with THROUGH held).
    const chipTap = throughP && pad.shoot && this.h.prev.shoot && !this.h.defendingShotHold;
    if (chipTap) this.h.chipArmed = true;
    // FAKE SHOT: PASS tapped while SHOOT is charging calls the shot off for a feint (skills.ts fakeShot): no pass is
    // played, and the SHOOT he still holds is used up (finishHeld: letting it go doesn't strike).
    if (hasBall && passP && pad.shoot && this.h.prev.shoot && !this.h.finishHeld && !this.h.defendingShotHold && !this.h.hp && fakeShot(this, p, pad)) {
      passP = false;
      this.h.finishHeld = true;
      this.h.shootCharge = 0;
    }
    if (hasBall && b.owner === p.idx) {
      this.h.air = null;
      // Who a PASS / THROUGH now would go to (the render highlights him), then the pass itself: locked onto
      // that man at the press, his body turned to him (see humanPass).
      if (!this.h.hp) this.updatePreview(p, pad, stickLen, dt);
      if (this.humanPass(p, pad, stickLen, passP, throughP, shootP, dt)) {
        // (The charge, the wait for his turn, or the wind-up: that's this frame.)
      } else if (chipTap) {
        const o = this.order(p, 'shot', stickLen > 0.25 ? pad.mx : 0, stickLen > 0.25 ? pad.mz : 0, shootPower, -1, false);
        if (o) o.style = 'chip';
      } else if (shootR) {
        const sx = stickLen > 0.25 ? pad.mx : 0;
        const sz = stickLen > 0.25 ? pad.mz : 0;
        const o = this.order(p, 'shot', sx, sz, shootPower, -1, false);
        if (o) {
          // Finesse: the stick pushed diagonally at a corner (towards goal and across it, ~25-60 degrees
          // off straight at goal) on a placed (under FINESSE_MAX_POWER) shot: curled away from the
          // keeper into that corner.
          const fwd = (sx * this.attackDir(side)) / Math.max(stickLen, 1e-6);
          const lat = Math.abs(sz) / Math.max(stickLen, 1e-6);
          if (this.h.chipArmed || pad.through) o.style = 'chip';
          else if (stickLen > 0.5 && fwd > 0.5 && lat > 0.4 && shootPower < FINESSE_MAX_POWER) {
            o.style = 'finesse';
            o.curl = Math.sign(sz) * FINESSE_CURL;
          } else if (stickLen > 0.25) o.curl = stickCurl(pad.mz);
          if (o.style !== 'chip') {
            // A strike (not a chip): the boot meets it a beat later than an AI's, so the second tap can be
            // timed (the same with timed finishing off, so no tap is exactly no tap).
            p.kickWindup += HUMAN_SHOT_WINDUP - KICK_WINDUP;
            // (Out of a sprint, which is how he always arrives now: half the plant step's wait, HUMAN_PLANT.)
            if (p.plant > 0) p.kickWindup -= (PLANT_MIN + (PLANT_MAX - PLANT_MIN) * (p.plant - 0.5) * 2) * (1 - HUMAN_PLANT);
            this.startFinish(p);
          }
        }
        this.h.chipArmed = false;
      }
    } else {
      if (this.h.hp) this.endPass(); // (lost it mid-charge, or it's away)
      this.h.pv.carrier = -1;
      const d = dist2(p.pos.x, p.pos.z, b.pos.x, b.pos.z);
      const loose = b.owner < 0 && !b.held;
      // The aerial lock: a ball in the air he is running at is his to meet (AIR_*; applied below, after PRESS / TACKLE).
      const air = this.aerialLock(p, pad, stickLen, dt);
      const opp = b.owner >= 0 && this.players[b.owner].side !== side;
      // An early shot/through press belongs to the incoming ball. Queue it while it's still travelling,
      // instead of silently losing it outside the old four-metre first-time window.
      const incoming = loose && this.passTarget === p.idx;
      // Their ball in the air into our end: any button is a clearance (checkHumanClear), and he goes to meet it.
      const clearing = this.clearThreat(side);
      if (clearing && (passP || shootP || throughP)) {
        this.h.clearT = CLEAR_BUFFER;
        passP = shootP = throughP = false;
        // The man best placed to meet it takes over (the press is "clear it", not "him in particular").
        let best = p;
        let bt = intercept(this, p).t;
        for (const q of this.bySide[side]) {
          if (q.isKeeper || q.sentOff || q === p || q.state !== 'move') continue;
          const t = intercept(this, q).t;
          if (t < bt - 0.15) {
            bt = t;
            best = q;
          }
        }
        if (best !== p) {
          this.h.active = best.idx;
          this.h.switchT = 0;
        }
      }
      if (!clearing) this.h.clearT = 0;
      else if (this.h.clearT > 0) {
        this.h.clearT = Math.max(0, this.h.clearT - dt);
        const i = intercept(this, p);
        const tx = i.x - p.pos.x;
        const tz = i.z - p.pos.z;
        const tl = Math.hypot(tx, tz);
        if (tl > 0.3) {
          p.wantX = (tx / tl) * Math.min(1, tl / 1.2);
          p.wantZ = (tz / tl) * Math.min(1, tl / 1.2);
          p.sprint = tl > 1.5;
        }
      }
      if (incoming && !p.order) this.h.passPreview = pickPassMate(this, p, dirX, dirZ, 'pass');
      if (!incoming && !clearing && shootP) {
        const arrival = this.looseStrikeArrival(p);
        if (arrival) {
          const o = this.order(p, 'shot', stickLen > 0.25 ? pad.mx : 0, stickLen > 0.25 ? pad.mz : 0,
            LOOSE_STRIKE_POWER, -1, true);
          if (o) {
            o.looseStrike = this.kickId;
            o.expires = clamp(arrival.t + 0.35, 0.6, LOOSE_STRIKE_WAIT + 0.35);
            this.h.defendingShotHold = true;
            this.h.shootCharge = 0;
            shootP = false;
          }
        }
      }
      if (incoming && d >= 4 && (shootP || throughP)) {
        const o = this.order(p, shootP ? 'shot' : 'through', shootP && stickLen <= 0.25 ? 0 : dirX,
          shootP && stickLen <= 0.25 ? 0 : dirZ, shootP ? 0.65 : 0.7, -1, true);
        // An early tap belongs to this flight: keep it through the predicted arrival, with a bounded grace.
        if (o) o.expires = clamp(intercept(this, p).t + 0.5, 1.4, 3.2);
      }
      if (loose && d < 4) {
        if (passP || (this.h.passBuffer > 0 && this.passTarget === p.idx)) {
          this.h.passBuffer = 0;
          // (A ball in the air is headed to the man the preview shows: the assist's pick along the stick.)
          const o = this.order(p, 'pass', dirX, dirZ, 0.6, b.pos.y > 1.05 ? this.h.passPreview : -1, true);
          if (o) o.runSpeed = p.speed();
        } else if (shootP) this.order(p, 'shot', stickLen > 0.25 ? pad.mx : 0, stickLen > 0.25 ? pad.mz : 0, 0.8, -1, true);
        else if (throughP) {
          const o = this.order(p, 'through', dirX, dirZ, 0.7, -1, true);
          if (o) o.runSpeed = p.speed();
        } else if ((this.passTarget === p.idx || air) && !p.order) this.crossControl(p, d, pad, stickLen, !!air);
      } else {
        // A pass on its way to him: PASS now is a first-time ball when it gets there (a one-two), not a
        // switch away from the man it's for.
        if (passP && loose && this.passTarget === p.idx) this.h.passBuffer = PASS_BUFFER;
        else if (passP) this.switchPlayer(stickLen > 0.3 ? pad.mx : 0, stickLen > 0.3 ? pad.mz : 0);
      }
      // Move assist: the run the AI had him making, just after a switch or with the stick left alone.
      if (p.order?.looseStrike !== undefined) {
        // A small step onto this flight, never a chase after a ball that has gone away. Steering remains manual.
        if (this.h.moveAssist && stickLen < 0.25) {
          const arrival = this.looseStrikeArrival(p);
          if (arrival) {
            const tx = arrival.x - p.pos.x, tz = arrival.z - p.pos.z;
            const tl = Math.hypot(tx, tz);
            p.wantX = tl > 0.1 ? (tx / tl) * Math.min(1, tl / 1.2) : 0;
            p.wantZ = tl > 0.1 ? (tz / tl) * Math.min(1, tl / 1.2) : 0;
            p.sprint = false;
            p.faceTarget = Math.atan2(-p.pos.z * 0.5, this.attackDir(p.side) * HALF_L - p.pos.x);
          }
        }
      } else this.moveAssistRun(p, pad, stickLen);
      // Hold "press" to have your player close the carrier down automatically: goal-side of the ball, reading
      // his run and mirroring it (his velocity, plus PRESS_GAIN of the gap to the spot every second), facing it;
      // an exposed touch is poked away (pressSteal).
      const pressOn = pad.through && !(stickLen > 0.6 && (pad.mx * (b.pos.x - p.pos.x) + pad.mz * (b.pos.z - p.pos.z)) / (stickLen * Math.max(0.1, d)) < PRESS_BREAK);
      if (pressOn && opp) {
        this.h.pressing = true;
        const c = this.players[b.owner];
        const gx = -this.attackDir(side) * HALF_L;
        const ux = gx - c.pos.x;
        const uz = -c.pos.z;
        const ul = Math.hypot(ux, uz) || 1;
        const tx = b.pos.x + c.vel.x * PRESS_LEAD + (ux / ul) * PRESS_GAP - p.pos.x;
        const tz = b.pos.z + c.vel.z * PRESS_LEAD + (uz / ul) * PRESS_GAP - p.pos.z;
        const vx = c.vel.x + tx * PRESS_GAIN;
        const vz = c.vel.z + tz * PRESS_GAIN;
        p.sprint = Math.hypot(vx, vz) > p.jogPace() * 0.95;
        const max = p.sprint ? p.sprintPace(true) : p.jogPace();
        p.wantX = vx / max;
        p.wantZ = vz / max;
        if (d < 3.5) p.faceTarget = Math.atan2(b.pos.z - p.pos.z, b.pos.x - p.pos.x);
        pressSteal(this, p, c);
      } else if (pressOn && loose && !incoming && !clearing && p.state === 'move' && !p.order) {
        // PRESS with the ball loose (not a pass to him, not their ball in the air to clear): he goes and wins it, flat out
        // to where he meets it. (On touch, without the ball the big button is PRESS: ui/touch.ts.)
        const i = intercept(this, p);
        const tx = i.x - p.pos.x;
        const tz = i.z - p.pos.z;
        const tl = Math.hypot(tx, tz);
        if (tl > 0.3) {
          p.wantX = (tx / tl) * Math.min(1, tl / 1.2);
          p.wantZ = (tz / tl) * Math.min(1, tl / 1.2);
          p.sprint = tl > 1.5;
        }
      }
      // TACKLE (SHOOT) while they have it: tap for a standing tackle (closing first from further off), hold or
      // double-tap for a slide (dribble.ts).
      humanTackle(this, p, pad, shootP, stickLen, dt);
      if (air) this.airRun(p, air, pad, stickLen, clearing);
      // Assisted receive: if a pass is on its way to you and you're not steering, go meet it: straight onto
      // its line, flat out (a sprint when it's more than a stride off, or when a man is near where he meets
      // it), so a marker on his back doesn't get there first. Still holding the stick the way it was when
      // control came to him (he just played the pass along it) isn't steering, and nor, just after the
      // switch, is a stick roughly along the run to it. The receive lock (receiveLocked) runs him onto it whatever
      // the stick says: the stick is his first touch's way.
      const locked = this.receiveLocked(p);
      if (locked || (this.passTarget === p.idx && this.receiveAssisted(p, pad, stickLen))) {
        if (locked) {
          // (Nothing else steers him: not the move assist's run, not the stick.)
          p.wantX = p.wantZ = 0;
          p.faceTarget = null;
          p.sprint = run;
        }
        // (A ball in the air, a cross or a corner, he attacks as he always did: his aerial duels are as they were.)
        const ground = this.kickKind === 'pass' || this.kickKind === 'through';
        const i = this.receivePoint(p);
        // A spot he's to be set on before the ball comes (not a race for it): he eases in and stops on it.
        const set = ground && this.h.meet !== null && !this.h.meet.race;
        const tx = i.x - p.pos.x;
        const tz = i.z - p.pos.z;
        const tl = Math.hypot(tx, tz);
        if (tl > 0.3) {
          const ease = set ? RECEIVE_EASE : ground ? 0.8 : 2;
          p.wantX = (tx / tl) * Math.min(1, tl / ease);
          p.wantZ = (tz / tl) * Math.min(1, tl / ease);
          if (set) p.sprint = tl > RECEIVE_SET_SPRINT;
          else if (ground ? tl > RECEIVE_SPRINT || this.oppWithin(p.side, i.x, i.z, RECEIVE_MARKED) : tl > 2.5) p.sprint = true;
        } else if (set) p.sprint = false;
        // Square to a ball coming at him as he meets it (not one he's running onto).
        if (ground && tl < 1.5 && b.vel.x * (p.pos.x - b.pos.x) + b.vel.z * (p.pos.z - b.pos.z) > 0) {
          p.faceTarget = Math.atan2(b.pos.z - p.pos.z, b.pos.x - p.pos.x);
        }
      } else if (this.passTarget === p.idx && stickLen >= 0.2 && b.owner < 0 && this.humanPassKick === this.kickId &&
        (this.kickKind === 'pass' || this.kickKind === 'through') && p.state === 'move') {
        this.steerReceive(p, pad, stickLen);
      }
    }
    // SKILL: a move with the ball, or one under way (skills.ts): last, so it has the say over his run.
    // (With the ball not ours the button is KEEPER: no skill press reaches skills.ts.)
    humanSkill(this, p, this.h.keeperOut ? { ...pad, skill: false } : pad, dt);
  }

  /** A nearby incoming loose flight with a reachable contact; keeper touches and woodwork need no pass target. */
  private looseStrikeArrival(p: Player): { x: number; z: number; t: number } | null {
    const b = this.ball;
    if (this.phase !== 'play' || b.owner >= 0 || b.held || p.isKeeper || p.sentOff || p.state !== 'move' || p.kickCooldown > 0) return null;
    const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z;
    const d = Math.hypot(dx, dz), speed = b.hspeed();
    if (d > LOOSE_STRIKE_RANGE || speed < 2 || (dx * b.vel.x + dz * b.vel.z) < d * speed * 0.25) return null;
    let arrival: { x: number; z: number; t: number } | null = null;
    this.predictLooseFlight((x, y, z, t) => {
      if (t > LOOSE_STRIKE_WAIT) return true;
      if (y > 2.1 + p.y || Math.abs(x) >= HALF_L || Math.abs(z) >= HALF_W) return false;
      const travel = dist2(p.pos.x, p.pos.z, x, z);
      if (travel > LOOSE_STRIKE_STEP || Math.max(0, travel - 0.6) / (p.jogPace() * 0.92) + 0.05 > t) return false;
      arrival = { x, z, t };
      return true;
    });
    return arrival;
  }

  /** Local control hint; simulation eligibility always uses the explicit player above, independent of the view. */
  canStrikeLoose(): boolean {
    const p = this.players[this.active];
    return this.phase === 'play' && this.ball.owner < 0 && !this.ball.held && !!p && !this.clearThreat(p.side) &&
      (p.order?.looseStrike === this.kickId || this.looseStrikeArrival(p) !== null);
  }

  /**
   * The human steering his man onto a ground pass of his (see STEER_RECV_BLEND): his run bent towards where he meets
   * it (steerPoint), and paced so he's there STEER_ARRIVE s before the ball (a man sprinting away from a ball that's
   * slowing down never lets it catch him), both by the blend: the stick keeps the rest.
   */
  private steerReceive(p: Player, pad: Pad, stickLen: number): void {
    const sx = pad.mx / stickLen;
    const sz = pad.mz / stickLen;
    if (this.steeringAway(p, sx, sz)) return;
    const pt = this.steerPoint(p, sx, sz);
    if (!pt) return;
    const tx = pt.x - p.pos.x;
    const tz = pt.z - p.pos.z;
    const tl = Math.hypot(tx, tz);
    let w = STEER_RECV_BLEND;
    let dx = sx;
    let dz = sz;
    const b = this.ball;
    const bs = b.hspeed();
    if (tl < STEER_NEAR && bs > 1) {
      // Within STEER_NEAR m of it he's on its line: squared up onto the line (across the ball's path) whatever the
      // angle, his way along it, paced below, while it comes.
      const ux = b.vel.x / bs;
      const uz = b.vel.z / bs;
      const lat = -tx * uz + tz * ux;
      // (Only the stick's part along the line: the part across it would take him off it.)
      const along = sx * ux + sz * uz;
      dx = ux * along - uz * lat * STEER_SQUARE;
      dz = uz * along + ux * lat * STEER_SQUARE;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
    } else if (tl >= 0.3) {
      const ang = Math.acos(clamp((sx * tx + sz * tz) / tl, -1, 1));
      w *= clamp((STEER_RECV_OFF - ang) / (STEER_RECV_OFF - STEER_RECV_FULL), 0, 1);
      if (w <= 0) return;
      dx = sx * (1 - w) + (tx / tl) * w;
      dz = sz * (1 - w) + (tz / tl) * w;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
    }
    // The pace that gets him there just before it (flat out when he's late for every point his way).
    const need = pt.late ? Infinity : tl / Math.max(0.08, pt.t - STEER_ARRIVE);
    const sprint = need > p.jogPace() * 0.98;
    const pace = Math.min(1, need / (sprint ? p.sprintPace() : p.jogPace()));
    // (His pace follows the ball's more than his direction does: a man who keeps on walking away from a slowing ball at
    // the stick's share of his pace never lets it reach him.)
    const wp = pace < 1 ? Math.max(w, STEER_PACE) : w;
    const mag = Math.min(1, stickLen) * (1 - wp) + pace * wp;
    p.wantX = dx * mag;
    p.wantZ = dz * mag;
    p.sprint = sprint || ((pad.sprint || this.h.assist.autoRun) && pace > 0.9);
  }

  /**
   * Where the man the human is steering meets his ground pass: the first point on the ball's path (below knee height),
   * no more than STEER_RECV_OFF off his stick (a point within a stride of him counts as his way), that he can reach
   * STEER_SPARE s before the ball; with none in time, the one he's least late for (`late`). Null with nothing his way.
   */
  private steerPoint(p: Player, sx: number, sz: number): { x: number; z: number; t: number; late: boolean } | null {
    const top = p.top * 0.92;
    const cosOff = Math.cos(STEER_RECV_OFF);
    let late: { x: number; z: number; t: number; late: boolean } | null = null;
    let lateBy = Infinity;
    for (const s of this.ballPath) {
      if (s.y > 1) continue;
      const dx = s.x - p.pos.x;
      const dz = s.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= 1 && (dx * sx + dz * sz) / d < cosOff) continue;
      const spare = s.t - (Math.max(0, d - 0.55) / top + 0.1);
      if (spare >= STEER_SPARE) return { x: s.x, z: s.z, t: s.t, late: false };
      if (STEER_SPARE - spare < lateBy) {
        lateBy = STEER_SPARE - spare;
        late = { x: s.x, z: s.z, t: s.t, late: true };
      }
    }
    return late;
  }

  /**
   * Is `p` the man a ground pass of the human's is on its way to, not steering clearly away from it (RECV_AWAY)? The
   * receive magnet applies (RECV_MAGNET_R, RECV_BEND_D).
   */
  private magnetFor(p: Player): boolean {
    if (this.passTarget !== p.idx || !this.isHumanControlled(p)) return false;
    const b = this.ball;
    if (b.owner >= 0 || b.held || b.pos.y > RECV_MAGNET_Y || p.state !== 'move' || p.kickCooldown > 0) return false;
    // (Locked on: the stick is his first touch, not his run, so there's no steering away from it.)
    if (this.receiveLocked(p)) return true;
    if (this.humanPassKick !== this.kickId) return false;
    if (this.kickKind !== 'pass' && this.kickKind !== 'through') return false;
    const pad = this.ctl[p.side].prev;
    const sl = Math.hypot(pad.mx, pad.mz);
    return sl < 0.3 || !this.steeringAway(p, pad.mx / sl, pad.mz / sl);
  }

  /**
   * Is the human's man, the stick (sx, sz) (a unit vector), steering clearly away from the ball: more than RECV_AWAY off
   * the way to its line? (A man running alongside it, or with it catching him up from behind, is steering along it.)
   */
  private steeringAway(p: Player, sx: number, sz: number): boolean {
    const b = this.ball;
    const bs = b.hspeed();
    if (bs < 0.5) return false;
    const ux = b.vel.x / bs;
    const uz = b.vel.z / bs;
    const rx = b.pos.x - p.pos.x;
    const rz = b.pos.z - p.pos.z;
    const along = rx * ux + rz * uz;
    const lx = rx - ux * along;
    const lz = rz - uz * along;
    const ll = Math.hypot(lx, lz);
    if (ll < 0.4) return false;
    return (sx * lx + sz * lz) / ll <= Math.cos(RECV_AWAY);
  }

  /** The roll on the current curled pass right now (0 when it's been touched since, or it's in the air). */
  private curlNow(dt = 0): number {
    const b = this.ball;
    if (this.rollCurl === 0 || this.curlKick !== this.kickId || b.owner >= 0 || b.held || b.lastTouch !== this.curlBy) return 0;
    return this.rollCurl * Math.exp(-ROLL_CURL_DECAY * (this.sinceKick + dt));
  }

  /** A curled pass rolling: pulled sideways by its roll x its pace (actions.naturalPass). */
  private rollCurlStep(dt: number): void {
    const c = this.curlNow();
    if (c === 0) return;
    const b = this.ball;
    if (b.pos.y > BALL_R + 0.005 || Math.abs(b.vel.y) >= 0.9) return;
    const k = c * dt;
    const vx = b.vel.x - k * b.vel.z;
    b.vel.z += k * b.vel.x;
    b.vel.x = vx;
  }

  /** The receive magnet's bend: over its last RECV_BEND_D m the human's ground pass curls in towards his man's foot. */
  private receiveBend(dt: number): void {
    if (this.passTarget < 0) return;
    const p = this.players[this.passTarget];
    if (!this.magnetFor(p)) return;
    const b = this.ball;
    const fx = p.footX() - b.pos.x;
    const fz = p.footZ() - b.pos.z;
    const d = Math.hypot(fx, fz);
    const bs = b.hspeed();
    if (d > RECV_BEND_D || d < 0.15 || bs < 1) return;
    // Only a ball still coming towards him: the component of the foot across its line.
    const ux = b.vel.x / bs;
    const uz = b.vel.z / bs;
    if (fx * ux + fz * uz <= 0) return;
    const lat = -fx * uz + fz * ux;
    const acc = clamp(lat * 8, -RECV_BEND_ACC, RECV_BEND_ACC) * dt;
    b.vel.x += -uz * acc;
    b.vel.z += ux * acc;
  }

  /**
   * Who a PASS / THROUGH pressed now would go to (passPreview / throughPreview: the render highlights him): the
   * assist's pick along the stick (his facing with it left alone), sticking with the man it showed last
   * (actions.PREVIEW_STICKY: another has to be clearly better) until the stick turns PREVIEW_TURN from where it
   * pointed when he was picked. Picked again every PREVIEW_EVERY s, and at once when the stick turns. -1 on
   * 'manual', or with nobody that way.
   */
  private updatePreview(p: Player, pad: Pad, stickLen: number, dt: number): void {
    const pv = this.h.pv;
    const dx = stickLen > 0.25 ? pad.mx / stickLen : Math.cos(p.facing);
    const dz = stickLen > 0.25 ? pad.mz / stickLen : Math.sin(p.facing);
    const a = Math.atan2(dz, dx);
    const fresh = pv.carrier !== p.idx || Math.abs(angleDiff(pv.a, a)) > PREVIEW_TURN;
    pv.t += dt;
    if (fresh || pv.t >= PREVIEW_EVERY) {
      const pass = pickReceiver(this, p, dx, dz, 'pass', fresh ? -1 : pv.pass);
      const through = humanThroughTarget(this, p, dx, dz, fresh ? -1 : pv.through);
      if (fresh || pass !== pv.pass || through.idx !== pv.through) pv.a = a;
      pv.carrier = p.idx;
      pv.pass = pass;
      pv.through = through.idx;
      pv.feet = through.feet;
      pv.t = 0;
    }
    this.h.passPreview = pv.pass;
    this.h.throughPreview = pv.through;
  }

  /**
   * PASS / THROUGH with the ball at the human's feet (open play). The PRESS locks the man it's for (the one the
   * preview shows: passPreview / throughPreview), calls his move (calledRun: he checks towards the ball for a
   * pass, starts his sprint in behind for a through ball) and starts the passer's body turning to him
   * (PASS_TURN, a little slower at a sprint). The lock holds while the button is held unless the stick swings
   * more than PASS_RELOCK off its line; a THROUGH held THROUGH_LOB_HOLD s or more is a lofted ball instead (from
   * wide in the final third a cross, locked onto the best box runner: actions.crossTarget, dropped where he'll
   * meet it: crossAim). Let go, it's played to that man: within PASS_TAP_MAX s at the ideal pace (never weaker),
   * a longer PASS hold above it (passCharge 0..1 over PASS_OVER_T s more: actions.overhitPace), a lofted ball
   * with its charge as the carry. It's struck at once (HUMAN_PASS_WINDUP after the release; a flick let go
   * inside PASS_FLICK s, HUMAN_FLICK_WINDUP) with his body anywhere within PASS_OUTSIDE of the line (the side or
   * outside of the foot); further round, it waits at most PASS_TURN_WAIT s for the turn. A PASS pressed while a
   * pass was on its way to him (passBuffer) starts one as he takes it. True while the pass owns the frame (the
   * hold, the wait, the wind-up).
   */
  private humanPass(
    p: Player, pad: Pad, stickLen: number, passP: boolean, throughP: boolean, shootP: boolean, dt: number,
  ): boolean {
    let hp = this.h.hp;
    if (hp && hp.player !== p.idx) {
      this.endPass();
      hp = null;
    }
    if (!hp) {
      const btn = passP || this.h.passBuffer > 0 ? 'pass' : throughP && !pad.shoot && !this.h.chipArmed ? 'through' : null;
      this.h.passBuffer = 0;
      if (!btn || (p.state !== 'move' && !(p.state === 'kick' && p.poke))) return false;
      const l = stickLen > 0.25 ? stickLen : 0;
      const dirX = l ? pad.mx / l : Math.cos(p.facing);
      const dirZ = l ? pad.mz / l : Math.sin(p.facing);
      // Locked at the press: the man the preview shows, picked again from this frame's positions with him
      // preferred (so it's him unless someone just stepped into his lane: then the man the preview was about to
      // move to).
      const shown = btn === 'pass' ? this.h.passPreview : this.h.throughPreview;
      const pick = btn === 'pass' ? { idx: pickReceiver(this, p, dirX, dirZ, btn, shown), feet: false } : humanThroughTarget(this, p, dirX, dirZ, shown);
      const target = pick.idx;
      hp = this.h.hp = {
        btn, player: p.idx, t: 0, dirX, dirZ, released: false, wait: 0, target, mode: btn,
        lockA: Math.atan2(dirZ, dirX), cross: false, feet: pick.feet, line: p.facing, ordered: false, relSpeed: 0,
      };
      this.callRun(target, pick.feet ? 'pass' : btn);
    }
    if (hp.ordered) {
      // Winding up: his body keeps coming round to the line.
      if (p.order && p.state === 'kick') {
        p.facing = turnToward(p.facing, hp.line, this.passTurnRate(p, hp.mode) * dt);
        return true;
      }
      this.endPass();
      return false;
    }
    // SHOOT pressed mid-charge: it's a shot (or, THROUGH held, a chip) instead.
    if (shootP) {
      this.endPass();
      return false;
    }
    const held = hp.btn === 'pass' ? pad.pass : pad.through;
    // The assisted arcade pass answers the press. Holding the same button never repeats it.
    // Semi/manual keep their weight control, as does the optional classic passing setting.
    if (this.h.quickPass && this.h.groundAssist === 'assisted' && hp.btn === 'pass' && !hp.released) {
      hp.released = true;
      hp.relSpeed = p.speed();
    }
    const letGo = !hp.released && !held;
    if (!hp.released) {
      if (stickLen > 0.25) {
        hp.dirX = pad.mx / stickLen;
        hp.dirZ = pad.mz / stickLen;
      }
      if (held) hp.t += dt;
      else {
        hp.released = true;
        hp.relSpeed = p.speed();
      }
    } else hp.wait += dt;
    const mode = hp.btn === 'pass' ? 'pass' : hp.t < THROUGH_LOB_HOLD ? 'through' : 'lob';
    // The man locked on at the press stays locked, unless the stick swings well off its line while it's held
    // (or a THROUGH held on turns into a lofted ball: from wide in the final third, a cross).
    const a = Math.atan2(hp.dirZ, hp.dirX);
    const swung = (!hp.released || letGo) && Math.abs(angleDiff(hp.lockA, a)) > PASS_RELOCK;
    if (mode !== hp.mode || swung) {
      const keep = swung ? -1 : hp.target;
      hp.cross = mode === 'lob' && this.h.throughAssist !== 'manual' && isCrossPosition(this, p);
      hp.feet = false;
      let t = hp.cross ? crossTarget(this, p, hp.dirX, hp.dirZ, keep) : -1;
      if (t < 0 && mode === 'through') {
        const pk = humanThroughTarget(this, p, hp.dirX, hp.dirZ, keep);
        t = pk.idx;
        hp.feet = pk.feet;
        hp.cross = false;
      } else if (t < 0) {
        hp.cross = false;
        t = pickReceiver(this, p, hp.dirX, hp.dirZ, mode, keep);
      }
      hp.target = t;
      hp.mode = mode;
      hp.lockA = a;
      this.callRun(t, hp.feet ? 'pass' : mode);
    }
    const b = this.ball.pos;
    const aim = hp.cross && hp.target >= 0 ? crossAim(this, p, this.players[hp.target]) : null;
    const pt = aim ?? passAimPoint(this, p, hp.target, hp.feet ? 'pass' : mode, hp.dirX, hp.dirZ);
    hp.line = Math.atan2(pt.z - b.z, pt.x - b.x);
    this.h.passAim = hp.target;
    this.h.passMode = mode;
    // The bar starts at the ideal weight (0) and fills above it once the tap window is over.
    const over = clamp((hp.t - PASS_TAP_MAX) / PASS_OVER_T, 0, 1);
    this.h.passCharge = hp.btn === 'pass' && !hp.released ? over : -1;
    // Square up to it, quickly (locomote holds the facing he's turned to); through a tap he keeps his stride.
    p.facing = turnToward(p.facing, hp.line, this.passTurnRate(p, mode) * dt);
    p.faceTarget = p.facing;
    const tap = hp.t <= PASS_TAP_MAX;
    p.wantX = pad.mx * (tap ? PASS_TAP_MOVE : PASS_CHARGE_MOVE);
    p.wantZ = pad.mz * (tap ? PASS_TAP_MOVE : PASS_CHARGE_MOVE);
    p.sprint = tap && (pad.sprint || this.h.assist.autoRun);
    if (!hp.released) return true;
    // Turned right away from it: a frame or two more for the turn (the wind-up squares him up the rest of the way).
    const level = assistLevel(this, mode, p.side);
    const off = Math.abs(angleDiff(p.facing, hp.line));
    if (!(this.h.quickPass && level === 'assisted' && mode === 'pass') && off > PASS_OUTSIDE[level] && hp.wait < PASS_TURN_WAIT) return true;
    // Play it: a tap at the ideal pace, a longer PASS hold above it, a lofted ball by its charge.
    const charge = mode === 'lob' ? clamp(hp.t / LOB_CHARGE_T, 0.3, 1) : mode === 'pass' && hp.t > PASS_TAP_MAX ? over : undefined;
    const power = charge ?? (mode === 'through' ? 0.7 : 0.6);
    // (A THROUGH with nobody to run onto it goes to the open man's feet: the pass the preview showed.)
    // (A THROUGH tap is a through ball whatever its weight: with nobody to run onto it, driven to the open man's
    // feet, the pass the preview showed: KickOrder.toFeet.)
    const o = aim
      ? this.order(p, 'lob', hp.dirX, hp.dirZ, power, hp.target, false, { x: aim.x, z: aim.z }, aim.land)
      : this.order(p, mode, hp.dirX, hp.dirZ, power, hp.target, false);
    if (!o) {
      // (Not on his feet this instant: try again for a moment, then forget it.)
      if (hp.wait > 0.4) this.endPass();
      return true;
    }
    if (mode === 'through' && hp.feet) o.toFeet = true;
    o.charge = charge;
    o.runSpeed = hp.relSpeed;
    // ('assisted': the error margin reads his body at contact, after the wind-up's turn.)
    o.bodyOff = level === 'assisted' ? undefined : off;
    // Struck at once: a short wind-up (a flick's shorter still), the swing paced to meet the ball then.
    const windup = this.h.quickPass && level === 'assisted' && mode === 'pass'
      ? HUMAN_FLICK_WINDUP : hp.t < PASS_FLICK && off <= FLICK_SQUARE ? HUMAN_FLICK_WINDUP : HUMAN_PASS_WINDUP;
    p.kickWindup = windup;
    p.kickT = Math.max(0, 0.32 - (Math.ceil(windup / DT - 1e-6) * DT) / 0.34);
    hp.ordered = true;
    return true;
  }

  /**
   * The pass preview at a restart we take: who PASS (THROUGH: its lofted ball, or the same throw / kick-off
   * pass) would find, along the same line the kick would go (the kick-off's default, a free kick's aim arrow,
   * else the stick or his facing). Nobody on a corner, a wide free kick (the delivery goes to a zone) or a penalty.
   */
  private restartPreview(t: Player, kind: RestartKind, pad: Pad, stickLen: number, dx: number, dz: number): { x: number; z: number } | undefined {
    const r = this.restart;
    if (!r || kind === 'corner' || kind === 'penalty' || (this.phase === 'restart' && isCrossingRestart(this, r))) return;
    if (kind === 'throwin') {
      const o = t.order;
      const plan = o?.kind === 'throw' && o.aimX !== undefined && o.aimZ !== undefined
        ? { x: o.aimX, z: o.aimZ, target: o.target } : throwInPlan(this, t, dx, dz);
      this.h.passPreview = this.h.throughPreview = plan.target;
      this.h.throwPreview = { x: plan.x, z: plan.z };
      return this.h.throwPreview;
    }
    let px = dx;
    let pz = dz;
    if (kind === 'kickoff') {
      // (The man the protected kick-off goes to: kickoffMate.)
      const mate = this.kickoffMate(t, pad, stickLen);
      this.h.passPreview = this.h.throughPreview = mate ? mate.idx : -1;
      return;
    } else if (kind === 'freekick') {
      px = Math.cos(t.facing);
      pz = Math.sin(t.facing);
    }
    this.h.passPreview = pickReceiver(this, t, px, pz, 'pass');
    this.h.throughPreview = pickReceiver(this, t, px, pz, 'lob');
  }

  /**
   * Who a human's kick-off goes to (see KO_GUARD_T): of his team-mates within KO_PASS_MAX m, level with the ball or
   * behind it, the one the stick points at; with the stick at their goal or left alone, the midfielder behind him.
   */
  private kickoffMate(t: Player, pad: Pad, stickLen: number): Player | null {
    const ad = this.attackDir(t.side);
    const aimed = stickLen > 0.3;
    let best: Player | null = null;
    let bs = -Infinity;
    for (const p of this.bySide[t.side]) {
      if (p === t || p.sentOff || p.isKeeper) continue;
      const dx = p.pos.x - t.pos.x;
      const dz = p.pos.z - t.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1 || d > KO_PASS_MAX) continue;
      let sc = (p.role === 'MF' ? 6 : p.role === 'DF' ? 2 : 0) - d * 0.35 - Math.max(0, dx * ad) * 2;
      if (aimed) sc += ((pad.mx * dx + pad.mz * dz) / (stickLen * d)) * KO_AIM_W;
      if (sc > bs) {
        bs = sc;
        best = p;
      }
    }
    return best;
  }

  /**
   * The human's man has just brought it under control (after this step's applyHuman): his pass preview from
   * this very frame, not the next one.
   */
  private freshPreview(): void {
    if (this.h.active < 0 || this.h.hp) return;
    const p = this.players[this.h.active];
    const b = this.ball;
    if (b.owner !== p.idx || b.held || this.h.pv.carrier === p.idx) return;
    const pad = this.h.prev;
    this.updatePreview(p, pad, Math.hypot(pad.mx, pad.mz), 0);
  }

  /** The man a PASS / THROUGH press has locked onto makes his move before the ball comes (ai.ts). */
  private callRun(target: number, mode: 'pass' | 'through' | 'lob'): void {
    this.h.calledRun = target;
    this.h.calledMode = target >= 0 ? mode : null;
    this.h.calledT = 0;
  }

  /** The pass charge is over (struck, lost, or play stopped). */
  private endPass(): void {
    this.h.hp = null;
    this.h.passCharge = -1;
    this.h.passAim = -1;
    this.h.passMode = null;
    this.h.calledRun = -1;
    this.h.calledMode = null;
  }

  /** How fast (rad/s) a passer turns his body to the pass line: PASS_TURN (by the ball's assist level) standing, less at speed. */
  private passTurnRate(p: Player, mode: 'pass' | 'through' | 'lob'): number {
    return PASS_TURN[assistLevel(this, mode, p.side)] * (1 - PASS_TURN_SPRINT_LOSS * Math.min(1, p.speed() / SPRINT_SPEED));
  }

  /**
   * Keep track of switches (any change of the controlled man: a pass received, a switch, a restart) for
   * move assist: the time since, the stick held at the switch (latched until it's let go or swung, or he
   * has the ball), how long the stick has been left alone, and a buffered PASS that no longer applies.
   */
  private trackSwitch(p: Player, pad: Pad, stickLen: number, hasBall: boolean, dt: number): void {
    if (p.idx !== this.h.seenActive) {
      this.h.seenActive = p.idx;
      this.h.sinceSwitch = 0;
      this.h.runTaken = null;
      this.h.switchT = 0;
      this.h.latch = stickLen > 0.3 ? { x: pad.mx / stickLen, z: pad.mz / stickLen } : null;
    } else this.h.sinceSwitch += dt;
    const l = this.h.latch;
    if (l && (hasBall || stickLen < 0.3 || (pad.mx * l.x + pad.mz * l.z) / stickLen < Math.cos(STICK_LATCH_TURN))) this.h.latch = null;
    this.h.stickIdle = stickLen < 0.2 ? this.h.stickIdle + dt : 0;
    const b = this.ball;
    if ((b.owner >= 0 && b.owner !== p.idx) || (this.passTarget >= 0 && this.passTarget !== p.idx)) this.h.passBuffer = 0;
    else this.h.passBuffer = Math.max(0, this.h.passBuffer - dt);
  }

  /**
   * Move assist (moveAssist) for the human's man off the ball: for MOVE_ASSIST_T s after a switch, with the
   * stick neutral (or still latched) or within MOVE_ASSIST_CONE of it, he keeps making the run the AI had
   * him making (ai.assistRun) instead of stopping dead; with the stick left alone for MOVE_IDLE_T s, he
   * follows his AI positioning / marking at a jog.
   */
  private moveAssistRun(p: Player, pad: Pad, stickLen: number): void {
    if (!this.h.moveAssist || p.state !== 'move') return;
    const fresh = this.h.sinceSwitch < MOVE_ASSIST_T;
    const idle = this.h.stickIdle > MOVE_IDLE_T;
    if (!fresh && !idle) return;
    const run = assistRun(this, p);
    if (!run) return;
    if (fresh) {
      if (stickLen >= 0.2 && !this.h.latch) {
        // (Decided with some give: once the stick has gone its own way it keeps him for the rest of the window,
        // and a run taken is only dropped past the cone plus MOVE_ASSIST_SLACK. Taken and dropped on alternate
        // steps at the cone's edge, the run and the stick turned his body back and forth: he shook.)
        if (this.h.runTaken === false) return;
        const rl = Math.hypot(run.wantX, run.wantZ);
        if (rl < 0.05) return;
        const edge = this.h.runTaken ? MOVE_ASSIST_CONE + MOVE_ASSIST_SLACK : MOVE_ASSIST_CONE;
        if ((pad.mx * run.wantX + pad.mz * run.wantZ) / (stickLen * rl) < Math.cos(edge)) {
          this.h.runTaken = false;
          return;
        }
      }
      this.h.runTaken = true;
      p.sprint = run.sprint || pad.sprint || this.h.assist.autoRun;
    } else p.sprint = false;
    p.wantX = run.wantX;
    p.wantZ = run.wantZ;
    p.faceTarget = run.face;
  }

  /**
   * Where the human's man meets the ground pass on its way to him: committed once the ball is away (ai.meetSpot,
   * RECEIVE_EARLY s to spare, so he's there and set on its line before it arrives), held while he can still
   * make it (or he's on it and it's nearly there), else picked again; the earliest point he can reach at all
   * when nothing gives him that time (intercept, as before). A ball in the air: intercept.
   */
  private receivePoint(p: Player): { x: number; z: number } {
    const kick = this.kickId;
    const ground = this.kickKind === 'pass' || this.kickKind === 'through';
    if (!ground || this.pathKick !== kick) {
      this.h.meet = null;
      return intercept(this, p);
    }
    let mt = this.h.meet;
    if (mt && (mt.kick !== kick || mt.player !== p.idx)) mt = this.h.meet = null;
    if (mt?.race) return this.racePoint(p);
    if (mt) {
      let near = Infinity;
      let tb = 0;
      for (const s of this.ballPath) {
        const d = dist2(s.x, s.z, mt.x, mt.z);
        if (d < near) {
          near = d;
          tb = s.t;
        }
      }
      const dp = dist2(p.pos.x, p.pos.z, mt.x, mt.z);
      const need = Math.max(0, dp - 0.55) / (p.top * 0.92) + 0.12;
      // (On it, or a step off it: it's still the spot, a step to the line beats a chase to where it goes out.)
      if (near < 1.2 && (need <= tb || dp < RECEIVE_HOLD)) {
        if (!this.contested(p, tb)) return mt;
      }
    }
    const s = meetSpot(this, p, RECEIVE_EARLY);
    if (s && !this.contested(p, s.t)) {
      this.h.meet = { kick, player: p.idx, x: s.x, z: s.z, race: false };
      return s;
    }
    // A man of theirs can get to the ball's line before it gets to him: a race for it, all the way.
    this.h.meet = { kick, player: p.idx, x: 0, z: 0, race: true };
    return this.racePoint(p);
  }

  /** Can any opponent reach the ball's line within RECEIVE_CONTEST s of the ball reaching his spot at `t`? */
  private contested(p: Player, t: number): boolean {
    for (const o of this.bySide[otherSide(p.side)]) {
      if (o.sentOff || o.state !== 'move') continue;
      if (intercept(this, o).t < t + RECEIVE_CONTEST) return true;
    }
    return false;
  }

  /**
   * The race for a contested ball: the earliest point on its line he can just reach (intercept); on its line
   * already (within RACE_ONLINE m, the ball coming at him), the point RACE_EAGER s ahead of that instead. Late
   * there is no harm head-on, the ball comes on to him along the line; from the side it would have gone by.
   */
  private racePoint(p: Player): { x: number; z: number } {
    const i = intercept(this, p);
    const b = this.ball;
    const bs = b.hspeed();
    if (bs < 1) return i;
    const rx = p.pos.x - b.pos.x;
    const rz = p.pos.z - b.pos.z;
    const along = (rx * b.vel.x + rz * b.vel.z) / bs;
    const lat = Math.abs(rx * b.vel.z - rz * b.vel.x) / bs;
    if (along <= 0 || lat > RACE_ONLINE) return i;
    const t = Math.max(0.1, i.t - RACE_EAGER);
    for (const s of this.ballPath) if (s.t >= t - 1e-6 && s.y <= 2.1) return { x: s.x, z: s.z };
    return i;
  }

  /**
   * The receive lock (LOCK_T): is a ball of his side's on its way to `p`, the man his human controls? The pass is for him
   * (passTarget), loose and last touched by his side, still moving (LOCK_MOVING), under LOCK_T s old, and he can get to it
   * in play (lockReachable). The sim then runs him onto it (applyHuman) and the stick is his first touch (firstTouch).
   */
  receiveLocked(p: Player): boolean {
    if (this.phase !== 'play' || this.passTarget !== p.idx || !this.human[p.side] || p.sentOff) return false;
    if (this.ctl[p.side].active !== p.idx || p.isKeeper) return false;
    const b = this.ball;
    if (b.owner >= 0 || b.held || b.lastTouchSide !== p.side || this.kickSide !== p.side) return false;
    if (this.sinceKick > LOCK_T || Math.hypot(b.vel.x, b.vel.y, b.vel.z) < LOCK_MOVING) return false;
    return this.lockReachable(p);
  }

  /**
   * Can `p` get to the ball in play: some point of its path (below head height) he'd reach at a sprint within LOCK_REACH m
   * of it no more than LOCK_LATE s after it, before it's out of play; or it stops in play. (A path not yet predicted
   * for this flight gives him the benefit of the doubt.)
   */
  private lockReachable(p: Player): boolean {
    const path = this.ballPath;
    if (this.pathKick !== this.kickId || path.length < 2) return true;
    const top = p.sprintPace() * 0.92;
    for (const s of path) {
      if (Math.abs(s.x) > HALF_L + BALL_R || Math.abs(s.z) > HALF_W + BALL_R) return false;
      if (s.y > 2.1) continue;
      const d = Math.max(0, dist2(p.pos.x, p.pos.z, s.x, s.z) - LOCK_REACH);
      if (d / top <= s.t + LOCK_LATE) return true;
    }
    const a = path[path.length - 1];
    const c = path[path.length - 2];
    return a.y < 1 && dist2(a.x, a.z, c.x, c.z) < 0.05;
  }

  /** Does the assisted receive run the human's man onto a pass coming to him (see applyHuman)? */
  private receiveAssisted(p: Player, pad: Pad, stickLen: number): boolean {
    if (stickLen < 0.2 || this.h.latch) return true;
    if (!this.h.moveAssist || this.h.sinceSwitch >= MOVE_ASSIST_T) return false;
    const i = this.receivePoint(p);
    const tx = i.x - p.pos.x;
    const tz = i.z - p.pos.z;
    const tl = Math.hypot(tx, tz);
    return tl < 0.3 || (pad.mx * tx + pad.mz * tz) / (stickLen * tl) > Math.cos(MOVE_ASSIST_CONE);
  }

  /**
   * A cross or lofted pass is dropping onto the human's man and he hasn't pressed anything. With the stick
   * pushed he brings it down (a chest / thigh cushion, a header to his own feet: cushion) into the stick's way
   * and keeps it; a ball dropping to his feet is a first touch the usual way (checkPossession). With the stick
   * neutral he attacks it the way an AI teammate would: in sight of goal (headerAtGoal, as the AI judges it) a
   * header at goal, an open-play cross of ours dropping at his feet in front of goal (AUTO_VOLLEY_*) volleyed at
   * it; with no sight of goal it's cushioned in front of him (it used to be headed on upfield, and lost).
   * SHOOT (a header / volley at goal), PASS (headed to the previewed mate) and THROUGH (a knock-down into
   * space) still decide: see applyHuman.
   */
  private crossControl(p: Player, d: number, pad: Pad, stickLen: number, air = false): void {
    const b = this.ball;
    const ad = this.attackDir(p.side);
    // (Aerial lock, their ball into our end with a man of theirs on it: that one is headed clear, checkHumanClear.)
    if (air && this.h.clearT > 0) return;
    const steering = stickLen > CUSHION_STICK;
    // (The receive lock's ball is his to meet and control: no auto header or volley, only SHOOT strikes it: applyHuman.)
    const locked = this.receiveLocked(p);
    if (!steering && !locked && this.kickKind === 'lob' && this.kickSide === p.side && this.setPieceKick !== this.kickId && d < AUTO_VOLLEY_D &&
      b.pos.y < AUTO_VOLLEY_Y && b.hspeed() > 3 &&
      dist2(p.pos.x, p.pos.z, ad * HALF_L, 0) < AUTO_VOLLEY_GOAL && shotQuality(p.pos.x, p.pos.z, ad) > AUTO_VOLLEY_Q) {
      this.order(p, 'shot', 0, 0, 0.7, -1, true);
      return;
    }
    if (d > AUTO_HEADER_D || b.pos.y < 1.05 || b.pos.y > 3 || b.vel.y > 3) return;
    // (The same call an AI teammate makes: close in, with a sight of goal, a header at it.)
    if (!steering && !locked && headerAtGoal(this, p)) {
      this.order(p, 'header', 0, 0, 0.75, -1, true);
      return;
    }
    if (p.state !== 'move' || p.kickCooldown > 0 || b.pos.y > CUSHION_TOP + p.y || dist2(p.pos.x, p.pos.z, b.pos.x, b.pos.z) > CUSHION_R) return;
    // Contested: an opponent going for the same ball wins it now and then (decided once per ball).
    if (this.h.cushionKick !== this.kickId) {
      this.h.cushionKick = this.kickId;
      const contested = this.bySide[otherSide(p.side)].some((o) => !o.sentOff && o.state === 'move' && o.order?.firstTime &&
        dist2(o.pos.x, o.pos.z, b.pos.x, b.pos.z) < CONTEST_R);
      this.h.cushionLost = contested && this.rng.chance(CONTEST_LOSE * (air ? AIR_CONTEST : 1));
    }
    if (this.h.cushionLost) return;
    const wx = steering ? pad.mx / stickLen : locked ? ad : Math.cos(p.facing);
    const wz = steering ? pad.mz / stickLen : locked ? 0 : Math.sin(p.facing);
    this.cushion(p, wx, wz);
    if (locked) this.lockSettle(p);
  }

  /** The human's man brings a ball in the air down into his stride, (wx, wz) his way (see crossControl). */
  private cushion(p: Player, wx: number, wz: number): void {
    const b = this.ball;
    const rel = Math.hypot(b.vel.x - p.vel.x, b.vel.z - p.vel.z, b.vel.y);
    this.takePossession(p);
    if (b.owner !== p.idx) return;
    // Dropped ahead into his way and settled like a first touch (dribbleControl); a faster ball runs further.
    const dist = clamp(CUSHION_MIN + rel * CUSHION_K, CUSHION_MIN, CUSHION_MAX);
    this.lastTouchD = dist;
    p.touchT = TOUCH_T;
    p.touchX = wx * dist;
    p.touchZ = wz * dist;
    b.pos.y = Math.min(b.pos.y, CUSHION_DROP_Y);
    b.vel.x = p.vel.x;
    b.vel.z = p.vel.z;
    b.vel.y = -1.5;
    b.spin.x = b.spin.y = b.spin.z = 0;
  }


  /** Is the loose ball one for the aerial lock: in the air, or about to be (its flight tops AIR_MIN_Y), and not a shot on its way? */
  private airBall(): boolean {
    const b = this.ball;
    if (this.phase !== 'play' || b.owner >= 0 || b.held) return false;
    if (this.shotKick === this.kickId && this.shotClock < SHOT_LIVE_S && b.lastTouch === this.shooter) return false;
    if (b.pos.y > AIR_MIN_Y) return true;
    if (this.pathKick !== this.kickId) return false;
    for (const s of this.ballPath) {
      if (s.t > 2.5) break;
      if (s.y > AIR_MIN_Y) return true;
    }
    return false;
  }

  /**
   * The aerial lock's state for the human's man this step (see AIR_MIN_Y): where he meets the ball in the air when he
   * is locked onto it, else null. (A pass of his own side's for him is the receive lock's: receiveLocked.)
   */
  private aerialLock(p: Player, pad: Pad, stickLen: number, dt: number): { x: number; z: number; t: number } | null {
    const b = this.ball;
    const h = this.h;
    let a = h.air;
    // (Once locked it is his until it is somebody's, struck again or broken off: also after it has come down.)
    const flying = a?.on ? this.phase === 'play' && b.owner < 0 && !b.held : this.airBall();
    // (Never his own touch: a flick over a man, a knock-on or a heavy touch is his to chase the way it always was.)
    if (!flying || p.state !== 'move' || p.isKeeper || this.passTarget === p.idx || b.lastTouch === p.idx || p.order?.looseStrike !== undefined) {
      h.air = null;
      return null;
    }
    if (!a || a.kick !== this.kickId || a.touch !== b.lastTouch || a.player !== p.idx) {
      a = h.air = { kick: this.kickId, touch: b.lastTouch, player: p.idx, x: 0, z: 0, t: 0, on: false, off: 0, cool: 0 };
    }
    const i = this.airMeet(p);
    a.x = i.x;
    a.z = i.z;
    a.t = i.t;
    a.cool = Math.max(0, a.cool - dt);
    const tx = i.x - p.pos.x;
    const tz = i.z - p.pos.z;
    const tl = Math.hypot(tx, tz);
    // The stick against the way to it (on the spot already, any stick is "at it").
    const ang = stickLen > 0.3 && tl > 0.6 ? Math.abs(angleDiff(Math.atan2(tz, tx), Math.atan2(pad.mz, pad.mx))) : 0;
    if (a.on) {
      a.off = stickLen > 0.5 && ang > AIR_BREAK ? a.off + dt : 0;
      if (a.off >= AIR_BREAK_T) {
        a.on = false;
        a.off = 0;
        a.cool = AIR_RELOCK;
      }
    } else if (a.cool <= 0 && stickLen > 0.3 && ang < AIR_CONE && tl < AIR_RANGE) a.on = true;
    return a.on ? i : null;
  }

  /** Where the human's man meets a ball in the air: ai.intercept's point, or the earlier, higher one of a duel (AIR_HEAD_Y). */
  private airMeet(p: Player): { x: number; z: number; t: number } {
    const i = intercept(this, p);
    if (this.pathKick !== this.kickId || !this.oppWithin(p.side, i.x, i.z, AIR_DUEL_R + 1.5)) return i;
    const top = p.sprintPace(true) * 0.92;
    for (const s of this.ballPath) {
      if (s.t >= i.t) break;
      if (s.y > AIR_HEAD_Y || s.y < 1.05) continue;
      if (Math.max(0, dist2(p.pos.x, p.pos.z, s.x, s.z) - 0.55) / top + 0.1 <= s.t) return s;
    }
    return i;
  }

  /**
   * Locked onto a ball in the air (aerialLock): his run to where he meets it, and going up for it against a man of
   * theirs (see AIR_DUEL_R). `clearing`: it is their ball in the air into our end (clearThreat).
   */
  private airRun(p: Player, at: { x: number; z: number; t: number }, pad: Pad, stickLen: number, clearing: boolean): void {
    const b = this.ball;
    const tx = at.x - p.pos.x;
    const tz = at.z - p.pos.z;
    const tl = Math.hypot(tx, tz);
    if (tl > 0.25) {
      p.wantX = (tx / tl) * Math.min(1, tl / 1.1);
      p.wantZ = (tz / tl) * Math.min(1, tl / 1.1);
      p.sprint = tl > 1.4;
    } else p.wantX = p.wantZ = 0;
    p.quickLegs = true;
    if (tl < 3) p.faceTarget = Math.atan2(b.pos.z - p.pos.z, b.pos.x - p.pos.x);
    // Coming down on him with a man of theirs there too: he goes up for it himself.
    if (p.order || at.t > AIR_DUEL_T || tl > 2.2 || b.pos.y < 1.05 || !this.oppWithin(p.side, at.x, at.z, AIR_DUEL_R)) return;
    if (clearing) {
      // (Their ball into our end: headed, or hooked, clear: checkHumanClear's press.)
      this.h.clearT = Math.max(this.h.clearT, 0.3);
      return;
    }
    if (headerAtGoal(this, p)) {
      this.order(p, 'header', 0, 0, 0.75, -1, true);
      return;
    }
    // On to the best-placed mate the stick's way (up field with the stick at the ball or left alone).
    const ad = this.attackDir(p.side);
    const fwd = stickLen > 0.3 && (pad.mx * ad) / stickLen > 0.2;
    const ux = fwd ? pad.mx / stickLen : ad;
    const uz = fwd ? pad.mz / stickLen : 0;
    this.order(p, 'pass', ux, uz, 0.6, pickPassMate(this, p, ux, uz, 'pass'), true);
  }

  /** `p` is the human's man locked onto the ball in the air (the aerial lock). */
  airLocked(p: Player): boolean {
    const a = this.human[p.side] ? this.ctl[p.side].air : null;
    return !!a && a.on && a.player === p.idx && this.ctl[p.side].active === p.idx;
  }

  /** Hand `side`'s human (default: the one being processed) the best-placed man, the stick's way if pushed. */
  switchPlayer(dirX = 0, dirZ = 0, side?: Side): void {
    if (side !== undefined) this.h = this.ctl[side];
    const hs = this.h.side;
    if (!this.human[hs]) return;
    const b = this.ball;
    const cur = this.h.active >= 0 ? this.players[this.h.active] : null;
    let best = -1;
    let bestS = Infinity;
    const aim = Math.hypot(dirX, dirZ) > 0.3;
    // (Where the ball is going: their pass is judged at its receiver, see winReach.)
    const reach = this.winReach(hs as Side);
    for (const p of this.bySide[hs as Side]) {
      if (p.isKeeper || p.idx === this.h.active || p.sentOff) continue;
      let s = reach(p).t * 6 + dist2(p.pos.x, p.pos.z, b.pos.x, b.pos.z) * 0.4;
      // Prefer players goal-side of the ball.
      const ad = this.attackDir(hs as Side);
      if ((p.pos.x - b.pos.x) * ad > 0) s += 4;
      if (aim && cur) {
        const vx = p.pos.x - cur.pos.x;
        const vz = p.pos.z - cur.pos.z;
        const l = Math.hypot(vx, vz) || 1;
        s -= ((vx * dirX + vz * dirZ) / l) * 10;
      }
      if (s < bestS) {
        bestS = s;
        best = p.idx;
      }
    }
    if (best >= 0) {
      this.h.active = best;
      this.h.switchT = 0;
    }
  }

  /**
   * How soon a man of `hs` wins the ball (ai.intercept), for picking who he controls. Their pass on its way is taken by
   * its receiver where he meets it, so a man who could only get to the ball's line beyond him is racing for a ball that
   * won't be there (the predicted flight runs on past him): he's judged by how soon he gets to the receiver's spot.
   * (Without this the man under the thumb went to that one during their pass and straight back once it was controlled.)
   */
  private winReach(hs: Side): (p: Player) => { x: number; z: number; t: number } {
    const b = this.ball;
    const rcv = b.owner < 0 && this.passTarget >= 0 && this.players[this.passTarget].side !== hs ? this.players[this.passTarget] : null;
    const ri = rcv && rcv.state === 'move' ? intercept(this, rcv) : null;
    return (p) => {
      const i = intercept(this, p);
      if (!ri || i.t <= ri.t) return i;
      return { x: ri.x, z: ri.z, t: Math.max(ri.t, Math.max(0, dist2(p.pos.x, p.pos.z, ri.x, ri.z) - 0.55) / (p.top * 0.92)) };
    };
  }

  private autoSwitchUpdate(dt: number, hs: Side): void {
    if (!this.h.autoSwitch) return;
    this.h.switchT += dt;
    const b = this.ball;
    // Defending only: their ball (at their feet, or a pass of theirs), or a loose one. Never while ours is
    // at our feet, in a keeper's hands, or on its way to one of ours.
    if (b.held) return;
    if (b.owner >= 0 && this.players[b.owner].side === hs) return;
    if (b.owner < 0 && this.passTarget >= 0 && this.players[this.passTarget].side === hs) return;
    if (this.h.switchT < AUTO_SWITCH_GAP || this.h.active < 0) return;
    const cur = this.players[this.h.active];
    if (cur.sentOff) return;
    if (cur.order?.looseStrike === this.kickId && b.owner < 0) return;
    // A man on the floor (or just gone to ground) is out of it for a moment.
    const down = cur.state !== 'move' && cur.state !== 'kick' && cur.stateT > 0.3;
    const reach = this.winReach(hs);
    const ci = reach(cur);
    const curT = ci.t + (down ? 1 : 0);
    let best = -1;
    let bestT = Infinity;
    for (const p of this.bySide[hs as Side]) {
      if (p.isKeeper || p === cur || p.sentOff || p.state !== 'move') continue;
      const t = reach(p).t;
      if (t < bestT) {
        bestT = t;
        best = p.idx;
      }
    }
    const ratio = b.owner < 0 ? AUTO_SWITCH_RATIO_LOOSE : AUTO_SWITCH_RATIO;
    if (best < 0 || bestT > curT * ratio || curT - bestT < AUTO_SWITCH_MARGIN) return;
    // Straight back to the man the last switch took him off: only on a clear case (no ping-pong between two men).
    if (best === this.h.switchedFrom && this.h.switchT < AUTO_SWITCH_BACK_T && curT - bestT < AUTO_SWITCH_BACK) return;
    // Never away from a man the stick is steering onto the ball while he's closing in on it (and still in the race).
    const pad = this.h.prev;
    const sl = Math.hypot(pad.mx, pad.mz);
    if (!down && sl > 0.3 && curT - bestT < AUTO_SWITCH_KEEP) {
      const toward = (x: number, z: number): boolean => {
        const tx = x - cur.pos.x;
        const tz = z - cur.pos.z;
        const tl = Math.hypot(tx, tz);
        return tl < 0.5 || ((pad.mx * tx + pad.mz * tz) / (sl * tl) > Math.cos(0.8) && (cur.vel.x * tx + cur.vel.z * tz) / tl > 2);
      };
      if (toward(ci.x, ci.z) || toward(b.pos.x, b.pos.z)) return;
    }
    this.h.switchedFrom = cur.idx;
    this.h.active = best;
    this.h.switchT = 0;
  }

  // ---------------------------------------------------------------- set pieces

  private restartTakers(_dt: number): void {
    if (this.phase !== 'kickoff' && this.phase !== 'restart') return;
    const r = this.restart;
    if (!r) return;
    const t = this.players[r.taker];
    if (this.human[r.side]) {
      // Humans get a generous window, then it goes automatically. (The very first match: his kick-offs wait for
      // his button, however long: MatchConfig.firstMatch.)
      if (r.kind === 'kickoff' && this.cfg.firstMatch) return;
      // (A Football Moment's penalty is his to take: humanPenaltyWaits.)
      if (r.kind === 'penalty' && this.humanPenaltyWaits) return;
      if (this.phaseT < HUMAN_RESTART_WINDOW) return;
    } else if (this.phaseT < r.wait) return;
    if (t.order) return;
    if (this.human[r.side] && r.kind === 'penalty') {
      // He never struck it: it goes where his reticle is, at the power he has on (humanPenaltyAim).
      const aim = this.humanPenaltyAim(r.side);
      const b = this.ball.pos;
      const gx = this.attackDir(r.side) * HALF_L;
      if (this.order(t, 'shot', gx - b.x, aim.z - b.z, aim.power, -1, false)) this.ctl[r.side].penStrike = { taker: t.idx, aim };
      return;
    }
    if (this.human[r.side] && r.kind === 'freekick' && !r.indirect && isDirectFreeKick(this, r)) {
      // He never struck his free kick: it goes at his reticle (in the middle, if he never moved it), at the power he has on.
      const hc = this.ctl[r.side];
      const a = hc.fkOf === r ? hc.fk : newFkAim();
      const power = hc.shootCharge > 0.04 ? clamp(hc.shootCharge / SHOOT_BAR, 0.45, 1) : FK_AUTO_POWER;
      const b = this.ball.pos;
      const o = this.order(t, 'shot', this.attackDir(r.side) * HALF_L - b.x, a.pen.z - b.z, power, -1, false);
      if (o) {
        o.curl = a.curl;
        hc.fkStrike = { taker: t.idx, aim: { z: a.pen.z, h: a.pen.h, power, curl: a.curl } };
      }
      return;
    }
    if (this.human[r.side] && this.ctl[r.side].zoneOf === r && isCrossingRestart(this, r)) {
      // ... nor his corner: floated to his ring, wherever he left it.
      this.deliverTo(t, false);
      return;
    }
    const ad = this.attackDir(r.side);
    const gx = ad * HALF_L;
    const mates = this.bySide[r.side].filter((p) => p !== t && !p.sentOff);
    if (!mates.length) {
      // Nobody to find (a drill's lone keeper, a side down to one man): into space up the pitch and in off the
      // line. (Picking a mate from an empty side used to throw every frame: the restart never happened.)
      const b = this.ball.pos;
      this.order(t, r.kind === 'throwin' ? 'throw' : 'pass', ad * 10, -Math.sign(b.z || 1) * 4, 0.6, -1, false);
      return;
    }
    const pick = (fn: (p: Player) => number): Player => {
      let best = mates[0];
      let bs = -Infinity;
      for (const p of mates) {
        const s = fn(p);
        if (s > bs) {
          bs = s;
          best = p;
        }
      }
      return best;
    };
    const openness = (p: Player): number => {
      let o = 10;
      for (const q of this.bySide[r.side === 0 ? 1 : 0]) if (!q.sentOff) o = Math.min(o, dist2(q.pos.x, q.pos.z, p.pos.x, p.pos.z));
      return o;
    };
    switch (r.kind) {
      case 'kickoff': {
        const m = pick((p) => (p.role === 'MF' ? 10 : 0) - dist2(p.pos.x, p.pos.z, 0, 0));
        this.order(t, 'pass', m.pos.x - t.pos.x, m.pos.z - t.pos.z, 0.5, m.idx, false);
        break;
      }
      case 'throwin': {
        // To a teammate 4-18 m away; with nobody in range, the nearest outfielder (never the keeper,
        // which used to be the fallback and threw it the length of the pitch).
        const m = pick((p) => {
          if (p.isKeeper) return -1e4;
          const d = dist2(p.pos.x, p.pos.z, t.pos.x, t.pos.z);
          if (d > 18 || d < 4) return -99 - Math.abs(d - 11);
          return openness(p) - d * 0.2 + ((p.pos.x - t.pos.x) * ad) * 0.08;
        });
        this.order(t, 'throw', m.pos.x - t.pos.x, m.pos.z - t.pos.z, 0.5, m.idx, false);
        break;
      }
      case 'corner': {
        // Now and then it's played short to the man who came for it.
        if (!this.human[r.side] && this.shortRolled !== r) {
          this.shortRolled = r;
          if (this.rng.chance(0.1)) {
            this.shortCorner(t);
            break;
          }
        }
        // Give the runners a moment to load the box.
        if (!this.human[r.side] && setPieceReady(this, r.side) < 4 && this.phaseT < r.wait + 3) return;
        this.deliverSetPiece(t);
        break;
      }
      case 'goalkick': {
        if (this.rng.chance(0.45)) {
          const m = pick((p) => (p.role === 'DF' ? openness(p) : -99));
          this.order(t, 'pass', m.pos.x - t.pos.x, m.pos.z - t.pos.z, 0.6, m.idx, false);
        } else {
          const m = pick((p) => (p.role === 'FW' || p.role === 'MF' ? p.pos.x * ad * 0.3 + openness(p) + this.rng.next() * 4 : -99));
          this.order(t, 'lob', m.pos.x - t.pos.x, m.pos.z - t.pos.z, 1, m.idx, false);
        }
        break;
      }
      case 'penalty': {
        // Give a first-time keeper time to line up, then take it. Match time is paused at a restart,
        // so waiting for firstMatchPatient's live-clock threshold here would strand this penalty.
        if (!this.human[r.side] && this.firstMatchPatient() && this.phaseT < HUMAN_RESTART_WINDOW) return;
        const zAim = this.rng.chance(0.5) ? 1 : -1;
        this.order(t, 'shot', 0, zAim, 0.72 + this.rng.next() * 0.2, -1, false);
        break;
      }
      case 'freekick': {
        const dg = dist2(r.x, r.z, gx, 0);
        const patient = !this.human[r.side] && this.firstMatchPatient();
        if (isDirectFreeKick(this, r) && !patient) {
          // Mostly curled over the wall into the corner behind it (the keeper covers the other one):
          // aimed just inside the near post and bent in from outside; now and then bent into the
          // keeper's side instead, and now and then just hit.
          const near = Math.sign(r.z) || 1;
          const zs = this.rng.chance(0.65) ? near : -near;
          const o = this.order(t, 'shot', 0, zs, 0.72 + this.rng.next() * 0.22, -1, false);
          if (o) {
            o.aimZ = zs * (GOAL_W / 2 - 0.5 - this.rng.next() * 0.5);
            o.curl = this.rng.chance(0.8) ? -near * (0.5 + this.rng.next() * 0.5) : 0;
          }
        } else if (isCrossingRestart(this, r) && !patient) {
          if (!this.human[r.side] && setPieceReady(this, r.side) < 4 && this.phaseT < r.wait + 3) return;
          this.deliverSetPiece(t);
        } else {
          const m = pick((p) => openness(p) + ((p.pos.x - t.pos.x) * ad) * 0.15 - dist2(p.pos.x, p.pos.z, t.pos.x, t.pos.z) * 0.1 -
            (this.offside && this.inOffsidePosition(p) ? 99 : 0));
          this.order(t, !patient && dg < 40 ? 'lob' : 'pass', m.pos.x - t.pos.x, m.pos.z - t.pos.z, 0.7, m.idx, false);
        }
        break;
      }
    }
  }

  /**
   * The human's shooting free kick (setPiece.ts): the stick puts a reticle on the goal, as a penalty's; SHOOT held is
   * the power, and while it is held the stick bends the ball instead of moving the reticle; let go, it is struck at
   * the reticle (fkStrike: freeKickLaunch). PASS rolls it along the aim, THROUGH lofts it. (this.h: the human taking it.)
   */
  private freeKickInput(
    t: Player, pad: Pad, passP: boolean, throughR: boolean, throughHold: number, shootR: boolean, shootPower: number, dt: number,
  ): void {
    const h = this.h;
    if (h.fkOf !== this.restart) {
      h.fk = newFkAim();
      h.fkOf = this.restart;
      h.fkStrike = null;
    }
    const gx = this.attackDir(t.side) * HALF_L;
    const b = this.ball.pos;
    const locked = !!t.order;
    const a = h.fk;
    if (!locked) steerFreeKick(a, pad.mx, pad.mz, b.x, b.z, gx, h.padDigital, pad.shoot && h.shootCharge > 0, dt);
    const view = h.penAimBuf;
    view.gx = gx;
    view.z = a.pen.z;
    view.h = a.pen.h;
    view.locked = locked;
    h.penAim = view;
    const fx = gx - b.x;
    const fz = a.pen.z - b.z;
    // (Square to the reticle until he steps in.)
    if (!locked && this.stepIn !== t.idx) t.facing = Math.atan2(fz, fx);
    if (locked || this.phaseT < HUMAN_RESTART_LOCK) return;
    if (shootR) {
      const o = this.order(t, 'shot', fx, fz, shootPower, -1, false);
      if (o) {
        o.curl = a.curl;
        h.fkStrike = { taker: t.idx, aim: { z: a.pen.z, h: a.pen.h, power: shootPower, curl: a.curl } };
      }
    } else if (passP) this.order(t, 'pass', fx, fz, 0.6, -1, false);
    else if (throughR) this.order(t, 'lob', fx, fz, clamp(throughHold / 0.8, 0.3, 1), -1, false);
  }

  /**
   * The human's corner or wide free kick (setPiece.ts): the stick moves a landing ring in the box. CROSS (THROUGH)
   * floats it there, SHOOT drives it in low, PASS plays it short to the nearest man. The delivery waits (briefly) for
   * the runners to be in the box, the button remembered so it goes the moment they are.
   */
  private deliveryInput(t: Player, pad: Pad, passP: boolean, throughR: boolean, shootR: boolean, side: Side, dt: number): void {
    const h = this.h;
    if (h.zoneOf !== this.restart || !h.zone) {
      h.zone = newZoneAim(this, side);
      h.zoneOf = this.restart;
      h.queuedKick = null;
    }
    const z = h.zone;
    const locked = !!t.order;
    if (!locked) steerZone(z, pad.mx, pad.mz, h.padDigital, dt, zoneBounds(this, side));
    const view = h.zoneAimBuf;
    view.x = z.x;
    view.z = z.z;
    view.locked = locked;
    view.runner = setPieceRunnerAt(this, side, z.x, z.z);
    h.zoneAim = view;
    const b = this.ball.pos;
    if (!locked && this.stepIn !== t.idx) t.facing = Math.atan2(z.z - b.z, z.x - b.x);
    if (locked || this.phaseT < HUMAN_RESTART_LOCK) return;
    if (passP) {
      // Played short to the man who came across for it: no need to wait for the box.
      h.queuedKick = null;
      this.shortCorner(t);
      return;
    }
    if (throughR) h.queuedKick = () => this.deliverTo(t, false);
    else if (shootR) h.queuedKick = () => this.deliverTo(t, true);
    if (setPieceReady(this, side) < 4 && this.phaseT < 1.6) return;
    const q = h.queuedKick;
    h.queuedKick = null;
    q?.();
  }

  /** The human's delivery to his landing ring: floated, or `driven` in low; the runner nearest the ring attacks it. */
  private deliverTo(t: Player, driven: boolean): void {
    const z = this.ctl[t.side].zone;
    if (!z || this.ctl[t.side].zoneOf !== this.restart) {
      this.deliverSetPiece(t, driven ? DRIVEN_POWER : 0.7, driven);
      return;
    }
    const a = setPieceAimAt(this, t, z.x, z.z, driven);
    const sh = deliveryShape(this.restart?.kind === 'corner', t.pos.z, a.z, driven);
    const o = this.order(t, 'lob', a.x - t.pos.x, a.z - t.pos.z, sh.power, a.target, false, { x: a.x, z: a.z }, sh.land);
    if (!o) return;
    if (driven) o.driven = true;
    else if (sh.hang > 0) o.hang = sh.hang;
  }

  /**
   * Corner / wide free kick: whip it into the zone one of the box runners is attacking (near or far
   * post on a corner). Used by the AI and by a human who takes it without aiming the stick.
   */
  private deliverSetPiece(t: Player, power = 0.8, driven = false, dir?: { x: number; z: number }): void {
    // A driven ball goes to the near-post runner (a flat ball to the far post just flies across).
    const a = setPieceAim(this, t, driven, dir);
    const o = this.order(t, 'lob', a.x - t.pos.x, a.z - t.pos.z, power, a.target, false, { x: a.x, z: a.z }, driven ? DRIVEN_LAND : undefined);
    if (o && driven) o.driven = true;
    // One aimed beyond the near post (a corner to the far post) is hung up over the heads there.
    else if (o && this.restart?.kind === 'corner' && a.z * Math.sign(t.pos.z || 1) < 1) o.hang = FAR_POST_HANG;
  }

  /**
   * Short corner: a pass to feet for the nearest teammate within ~12 m (the one who came short
   * for it); with nobody that close, the nearest within 20 m; failing that, a cross.
   */
  private shortCorner(t: Player): void {
    let best: Player | null = null;
    let bd = Infinity;
    for (const q of this.bySide[t.side]) {
      if (q === t || q.sentOff || q.isKeeper) continue;
      const d = dist2(q.pos.x, q.pos.z, t.pos.x, t.pos.z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (!best || bd > 20) {
      this.deliverSetPiece(t, 0.7);
      return;
    }
    this.order(t, 'pass', best.pos.x - t.pos.x, best.pos.z - t.pos.z, 0.5, best.idx, false);
  }

  private goOut(kind: RestartKind, side: Side, x: number, z: number, indirect = false): void {
    this.phase = 'out';
    this.phaseT = 0;
    this.ball.owner = -1;
    this.passTarget = -1;
    this.offWatch = null;
    this.adv = null;
    this.pendingRestart = { kind, side, x, z, taker: -1, wait: RESTART_WAIT_MIN + this.rng.next() * RESTART_WAIT_SPAN };
    if (indirect) this.pendingRestart.indirect = true;
    // Choose the taker now so everyone can take up set-piece positions while the ball is dead.
    this.pendingRestart.taker = this.pickTaker(this.pendingRestart).idx;
    this.restart = this.pendingRestart;
    this.restartGivenAt = this.clock;
    for (const p of this.players) p.order = null;
    // The added time is up and this one won't be taken (only a penalty is, now): no short whistle, no set piece; the
    // long one follows (addedTimeUp).
    if (this.addedBoard !== null && this.clock >= this.cfg.halfLength + this.addedDue && kind !== 'penalty') return;
    this.events.push({ type: 'whistle', kind: 'short' }, { type: 'restart', kind, side });
    if (kind === 'corner') this.stats.corners[side]++;
    // A stoppage: the AI benches can make their late changes (not while a penalty is given).
    if (kind !== 'penalty') this.autoSubs();
  }

  private pickTaker(r: Restart): Player {
    const team = this.bySide[r.side];
    if (r.kind === 'goalkick') return team[0];
    // Nobody left but the keeper (a drill's staged side, or a side down to the bare minimum): the keeper takes
    // it. Never a sent-off man: he is off the pitch, nothing drives him, and the restart would wait for ever.
    let taker = team.find((p) => !p.isKeeper && !p.sentOff) ?? team[0];
    let best = Infinity;
    for (const p of team) {
      if (p.isKeeper || p.sentOff) continue;
      let d = dist2(p.pos.x, p.pos.z, r.x, r.z);
      // Your best shooter takes penalties and central free kicks.
      if (r.kind === 'penalty' || r.kind === 'freekick') d -= p.stat.shooting * 0.12;
      if (d < best) {
        best = d;
        taker = p;
      }
    }
    return taker;
  }

  private beginRestart(r: Restart): void {
    this.pendingRestart = null;
    this.ctl[0].queuedKick = this.ctl[1].queuedKick = null;
    const ad = this.attackDir(r.side);
    const taker = r.taker >= 0 ? this.players[r.taker] : this.pickTaker(r);
    r.taker = taker.idx;
    this.ball.reset(r.x, r.z);
    this.ball.lastTouchSide = r.side;
    // Stand the taker behind the ball, facing into play.
    let fx: number, fz: number;
    if (r.kind === 'throwin') {
      fx = 0;
      fz = -Math.sign(r.z);
    } else if (r.kind === 'corner') {
      // Square on to the area between the spot and the six-yard box, where the delivery goes.
      fx = ad * (HALF_L - 7) - r.x;
      fz = -r.z;
    } else if (r.kind === 'goalkick') {
      fx = ad;
      fz = 0;
    } else {
      const gx = ad * HALF_L;
      const l = Math.max(0.1, dist2(r.x, r.z, gx, 0));
      fx = (gx - r.x) / l;
      fz = -r.z / l;
    }
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    taker.facing = Math.atan2(fz, fx);
    this.restartAim = taker.facing;
    taker.setState('move');
    taker.vel.x = taker.vel.z = 0;
    if (r.kind === 'throwin') {
      taker.pos.x = r.x;
      taker.pos.z = r.z + Math.sign(r.z) * 0.25;
      this.ball.owner = taker.idx;
      this.ball.held = true;
    } else {
      taker.pos.x = r.x - fx * 0.62;
      taker.pos.z = r.z - fz * 0.62;
      this.ball.owner = taker.idx;
    }
    if (r.kind === 'penalty') {
      // Everyone else out of the box; keeper on the line.
      const defSide = (r.side === 0 ? 1 : 0) as Side;
      const k = this.bySide[defSide][0];
      k.pos.x = ad * (HALF_L - 0.3);
      k.pos.z = 0;
      k.facing = ad > 0 ? Math.PI : 0;
      k.vel.x = k.vel.z = 0;
      // Everyone else outside the area and the arc, lined up on its edge (TV cuts to it).
      for (const p of this.players) {
        if (p === taker || p.isKeeper || p.sentOff) continue;
        const w = penaltyWaitSpot(this, p);
        p.pos.x = w.x;
        p.pos.z = w.z;
        p.vel.x = p.vel.z = 0;
        p.facing = Math.atan2(r.z - w.z, r.x - w.x);
      }
    }
    // Corners and free kicks in range: snap everyone into the set-piece shape (TV cuts to it).
    const direct = isDirectFreeKick(this, r);
    if (isCrossingRestart(this, r) || direct) {
      for (const side of [0, 1] as Side[]) {
        const targets = setPieceTargets(this, side);
        for (const [idx, t] of targets) {
          const p = this.players[idx];
          if (p === taker || p.isKeeper || p.sentOff) continue;
          p.pos.x = t.x;
          p.pos.z = t.z;
          p.vel.x = p.vel.z = 0;
          p.facing = Math.atan2(r.z - t.z, r.x - t.x);
        }
      }
      if (direct) {
        // Keeper on his side of the goal, the wall lined up in front of the other.
        const k = this.bySide[r.side === 0 ? 1 : 0][0];
        const w = freeKickWall(this, r);
        k.pos.x = w.keeper.x;
        k.pos.z = w.keeper.z;
        k.vel.x = k.vel.z = 0;
        k.facing = Math.atan2(r.z - k.pos.z, r.x - k.pos.x);
      }
      this.events.push({ type: 'setpiece', kind: r.kind, side: r.side });
    }
    this.phase = 'restart';
    this.phaseT = 0;
    this.stepIn = -1;
    if (r.kind === 'freekick' || r.kind === 'penalty') {
      this.runUpFoot = this.rng.chance(0.8) ? 1 : -1;
      this.holdDeadBall();
    }
    for (const hs of SIDES) {
      if (this.human[hs]) this.ctl[hs].active = hs === r.side ? taker.idx : this.nearestTo(hs, r.x, r.z, true);
    }
  }

  private checkBounds(): void {
    const b = this.ball;
    const p = b.pos;
    if (b.held) return;
    const lastSide = (b.lastTouchSide < 0 ? 0 : b.lastTouchSide) as Side;
    const other = (lastSide === 0 ? 1 : 0) as Side;
    const out = Math.abs(p.z) > HALF_W + BALL_R * 0.5 || Math.abs(p.x) > HALF_L + BALL_R;
    if (out && this.adv) {
      // Waiting on an advantage: a goal for the fouled side stands; anything else goes back for
      // the free kick.
      const gs = Math.sign(p.x);
      const scoring = (this.attackDir(0) === gs ? 0 : 1) as Side;
      const goal = Math.abs(p.x) > HALF_L + BALL_R && Math.abs(p.z) < GOAL_W / 2 && p.y < GOAL_H;
      if (goal && scoring === this.adv.side) this.grantAdvantage();
      else {
        this.whistleBack();
        return;
      }
    }
    if (Math.abs(p.z) > HALF_W + BALL_R * 0.5) {
      this.goOut('throwin', other, clamp(p.x, -HALF_L + 1, HALF_L - 1), Math.sign(p.z) * HALF_W);
      return;
    }
    if (Math.abs(p.x) > HALF_L + BALL_R) {
      const gs = Math.sign(p.x);
      const scoring = (this.attackDir(0) === gs ? 0 : 1) as Side;
      if (Math.abs(p.z) < GOAL_W / 2 && p.y < GOAL_H) {
        this.goal(scoring);
        return;
      }
      const defending = (scoring === 0 ? 1 : 0) as Side;
      if (this.shotClock < 2.5 && Math.abs(p.z) < GOAL_W / 2 + 3) this.events.push({ type: 'ooh' });
      if (b.lastTouchSide === defending) {
        this.goOut('corner', scoring, gs * (HALF_L - 0.35), Math.sign(p.z || 1) * (HALF_W - 0.35));
      } else {
        this.goOut('goalkick', defending, gs * (HALF_L - SIX_DEPTH), Math.sign(p.z || 1) * (SIX_W / 2) * 0.55);
      }
    }
  }

  private goal(side: Side): void {
    const before = this.score[side];
    this.score[side]++;
    if (this.cfg.mode === 'blitz') blitzGoal(this, side);
    // Club Run's golden first goal: that side's first goal is worth two (one more on the score, still one 'goal' event;
    // with a Blitz golden already doubling it, that's the double).
    if (this.goldenFirstPending === side) {
      this.goldenFirstPending = -1;
      if (this.score[side] === before + 1) this.score[side]++;
    }
    let scorer = this.ball.lastTouch >= 0 ? this.players[this.ball.lastTouch] : this.bySide[side][10];
    // An on-target shot that goes in off a save, a block or a deflection is the shooter's goal, not
    // an own goal (as long as nobody has struck the ball since).
    const shooter = this.shooter >= 0 ? this.players[this.shooter] : null;
    if (scorer.side !== side && shooter && shooter.side === side && !shooter.sentOff && this.shotSide === side &&
      this.shotWasOnTarget && this.shotKick === this.kickId && this.shotClock < SHOT_CREDIT) {
      scorer = shooter;
    }
    const own = scorer.side !== side;
    // Football minutes count up from 1' (0:30 is the 1st minute); stoppage time stays on 45'/90'.
    const minute = this.goalMinute();
    this.goals.push({ side, scorer: scorer.idx, name: scorer.def.name, minute, own });
    this.goalSide = side;
    this.lastGoalScorer = scorer.idx;
    this.phase = 'goal';
    this.phaseT = 0;
    this.passTarget = -1;
    this.offWatch = null;
    this.adv = null;
    this.ball.owner = -1;
    this.ball.held = false;
    this.events.push({ type: 'goal', side, scorer: scorer.idx, own });
    skillGoal(this, side, own);
    // The scorer (for an own goal, the attacker nearest the ball) wheels away to the corner flag on
    // the camera side at this end; the 3-4 nearest teammates chase him there, the rest jog over and
    // the keeper stays home. The conceding side trudges off towards its own half.
    let hero: Player | null = own ? null : scorer;
    if (!hero) {
      const b = this.ball.pos;
      let bd = Infinity;
      for (const p of this.bySide[side]) {
        if (p.isKeeper || p.sentOff) continue;
        const d = dist2(p.pos.x, p.pos.z, b.x, b.z);
        if (d < bd) {
          bd = d;
          hero = p;
        }
      }
    }
    this.celebHero = hero ? hero.idx : -1;
    this.celebSpot = { x: this.attackDir(side) * (HALF_L - 6), z: HALF_W - 4 };
    this.celebrants = hero
      ? this.bySide[side]
        .filter((p) => p !== hero && !p.isKeeper && !p.sentOff)
        .sort((a, b) => dist2(a.pos.x, a.pos.z, hero.pos.x, hero.pos.z) - dist2(b.pos.x, b.pos.z, hero.pos.x, hero.pos.z))
        .slice(0, 3 + this.rng.int(2))
        .map((p) => p.idx)
      : [];
    this.concedeWalk.clear();
    const conc = otherSide(side);
    const adc = this.attackDir(conc);
    for (const p of this.players) {
      p.order = null;
      p.claiming = false;
      if (p.sentOff) continue;
      if (p.side === side) {
        p.setState('celebrate');
        p.celebrate = p === hero ? this.rng.int(4) : 4 + this.rng.int(2);
      } else if (!p.isKeeper || p.state !== 'dive') {
        // Conceding keeper included (unless mid-dive; he gets up first).
        p.setState('dejected');
      }
      if (p.side === conc && !p.isKeeper) {
        // ~12 m towards where he'll line up for the kick-off.
        const k = kickoffSlot(this.slots[conc][p.slot], true);
        const dx = k.x * HALF_L * adc - p.pos.x;
        const dz = k.z * HALF_W * adc - p.pos.z;
        const d = Math.hypot(dx, dz);
        const s = d > 0.5 ? Math.min(12, d) / d : 0;
        this.concedeWalk.set(p.idx, { x: p.pos.x + dx * s, z: p.pos.z + dz * s });
      }
    }
  }

  private celebrants: number[] = [];

  /**
   * Goal choreography, stepped for as long as the goal phase lasts (only resumeAfterGoal ends it):
   * the scorer sprints (up to CELEBRATE_SPRINT) to the corner flag and turns to the camera; the mob
   * sprints there too and closes round him; the rest of the team jogs up to a few metres off; the
   * conceding side walks ~12 m away towards its own half, its keeper fetches the ball.
   */
  private celebrate(): void {
    const hero = this.celebHero >= 0 ? this.players[this.celebHero] : null;
    const spot = this.celebSpot;
    const t = this.phaseT;
    // Once the scorer is at the flag the others close round him; until then they head for the flag.
    const there = !!hero && dist2(hero.pos.x, hero.pos.z, spot.x, spot.z) < 3;
    const hubX = there && hero ? hero.pos.x : spot.x;
    const hubZ = there && hero ? hero.pos.z : spot.z;
    // The mob fans out on the pitch side of the flag (never behind the byline or the touchline).
    const a0 = Math.atan2(-1, -Math.sign(spot.x) || -1);
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.faceTarget = null;
      if (p.isKeeper && p.side !== this.goalSide && (p.state === 'move' || p.state === 'hold')) p.setState('dejected');
      if (p.state === 'celebrate') {
        let tx: number;
        let tz: number;
        let fast = true;
        let stopR = 0.8;
        let face: number | null = null;
        const mob = this.celebrants.indexOf(p.idx);
        if (p.isKeeper) {
          // Punches the air near his own goal.
          const gx = -this.attackDir(p.side) * (HALF_L - 4);
          tx = gx;
          tz = clamp(p.pos.z, -6, 6);
          fast = false;
        } else if (p === hero) {
          // A burst away, then a strut to the flag with the arms out so the mob can catch him.
          tx = spot.x;
          tz = spot.z;
          stopR = 0.6;
          fast = t < HERO_BURST;
          face = Math.PI / 2; // to the camera
        } else if (hero && mob >= 0) {
          // Straight after him from the whistle, then round him (and with him) once they're there.
          const n = Math.max(1, this.celebrants.length);
          const a = a0 + ((mob + 0.5) / n - 0.5) * 2.4 + Math.sin(t * 1.3 + mob) * 0.15;
          const near = dist2(p.pos.x, p.pos.z, hero.pos.x, hero.pos.z) < 2.4;
          const cx = there ? hubX : hero.pos.x + hero.vel.x * 0.35;
          const cz = there ? hubZ : hero.pos.z + hero.vel.z * 0.35;
          tx = cx + Math.cos(a) * 1.35;
          tz = cz + Math.sin(a) * 1.35;
          stopR = 0.3;
          fast = !near || !there;
          face = Math.atan2(hero.pos.z - p.pos.z, hero.pos.x - p.pos.x);
          // Hop around the scorer once they get there.
          if (near && p.y === 0 && this.rng.chance(0.05)) {
            p.vy = 3;
            p.y = 0.01;
          }
        } else if (hero) {
          // Everyone else jogs over but gives the scorer room.
          const dx = p.pos.x - hubX;
          const dz = p.pos.z - hubZ;
          const d = Math.hypot(dx, dz) || 1;
          tx = hubX + (dx / d) * 5;
          tz = hubZ + (dz / d) * 5;
          fast = false;
          face = Math.atan2(hubZ - p.pos.z, hubX - p.pos.x);
        } else {
          tx = p.pos.x;
          tz = p.pos.z;
        }
        const dx = tx - p.pos.x;
        const dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > stopR) {
          const f = fast ? 1 : p === hero ? 0.85 : Math.min(1, d / 3) * 0.6;
          p.wantX = (dx / d) * f;
          p.wantZ = (dz / d) * f;
          p.sprint = fast;
        } else {
          p.wantX = p.wantZ = 0;
          p.sprint = false;
          p.faceTarget = face ?? Math.PI / 2;
        }
      } else if (p.state === 'dejected') {
        let tx: number;
        let tz: number;
        if (p.isKeeper) {
          // Trudge back and pick the ball out of the net.
          const b = this.ball.pos;
          tx = clamp(b.x, -HALF_L - 1.2, HALF_L + 1.2);
          tz = clamp(b.z, -GOAL_W / 2 + 0.5, GOAL_W / 2 - 0.5);
        } else {
          const w = this.concedeWalk.get(p.idx);
          tx = w ? w.x : p.pos.x;
          tz = w ? w.z : p.pos.z;
        }
        const dx = tx - p.pos.x;
        const dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > (p.isKeeper ? 0.7 : 0.6)) {
          const f = p.isKeeper ? 0.35 : 0.5;
          p.wantX = (dx / d) * f;
          p.wantZ = (dz / d) * f;
        } else {
          p.wantX = p.wantZ = 0;
          if (p.isKeeper) p.faceTarget = Math.atan2(this.ball.pos.z - p.pos.z, this.ball.pos.x - p.pos.x);
        }
        p.sprint = false;
      } else {
        p.wantX = p.wantZ = 0;
      }
    }
  }

  // ---------------------------------------------------------------- contact

  private separate(): void {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (a.sentOff) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (b.sentOff) continue;
        // Opponents bump shoulder to shoulder (the chunky models are ~1 m across); teammates can
        // squeeze a little closer.
        const minD = a.side === b.side ? SEP_MATE : a.isKeeper || b.isKeeper ? 0.95 : SEP_OPP;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        // A proper shoulder barge (not just two bodies touching) knocks the man on the ball off balance.
        if (a.side !== b.side && push > 0.07) {
          const own = this.ball.owner;
          if (own === a.idx || own === b.idx) this.players[own].stumbleT = Math.max(this.players[own].stumbleT, STUMBLE_BUMP * 0.6);
        }
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
      }
    }
    for (const p of ps) {
      if (p.sentOff) continue;
      p.pos.x = clamp(p.pos.x, -HALF_L - 5, HALF_L + 5);
      p.pos.z = clamp(p.pos.z, -HALF_W - 4, HALF_W + 4);
    }
  }

  private keepHeldBall(): void {
    const b = this.ball;
    if (!b.held || b.owner < 0) return;
    const k = this.players[b.owner];
    // A keeper with the ball in his hands stays in front of his goal line (he used to drift back into the
    // net after a catch and throw it out from in there, the ball over the line).
    if (k.isKeeper && Math.abs(k.pos.x) > HALF_L - KEEPER_LINE_IN) {
      k.pos.x = Math.sign(k.pos.x) * (HALF_L - KEEPER_LINE_IN);
      if (k.vel.x * k.pos.x > 0) k.vel.x = 0;
    }
    if (k.state === 'dive' || k.state === 'stand') {
      b.pos.x = k.pos.x + Math.cos(k.facing) * 0.3;
      b.pos.z = k.pos.z + Math.sin(k.facing) * 0.3;
      b.pos.y = k.y + 0.55;
      b.vel.x = b.vel.y = b.vel.z = 0;
      if (k.state === 'stand' && k.isKeeper) k.setState('hold');
    } else if (k.state === 'throw') {
      b.pos.x = k.pos.x + Math.cos(k.facing) * 0.15;
      b.pos.z = k.pos.z + Math.sin(k.facing) * 0.15;
      b.pos.y = k.isKeeper ? 1.5 : 2.15;
    } else if (k.state === 'hold') {
      // (The human's keeper faces the way he walks it, up the pitch while he stands; he stays inside his own box with it.)
      const walking = this.isHumanControlled(k) && (k.wantX !== 0 || k.wantZ !== 0);
      if (!walking) k.facing = this.attackDir(k.side) > 0 ? 0 : Math.PI;
      if (this.isHumanControlled(k) && k.isKeeper) {
        const ad = this.attackDir(k.side);
        const gx = -ad * HALF_L;
        const xMax = BOX_DEPTH - KEEPER_BOX_IN;
        const zMax = BOX_W / 2 - KEEPER_BOX_IN;
        if (Math.abs(k.pos.x - gx) > xMax) {
          k.pos.x = gx + ad * xMax;
          if (k.vel.x * ad > 0) k.vel.x = 0;
        }
        if (Math.abs(k.pos.z) > zMax) {
          k.pos.z = Math.sign(k.pos.z) * zMax;
          if (k.vel.z * k.pos.z > 0) k.vel.z = 0;
        }
      }
      b.pos.x = k.pos.x + Math.cos(k.facing) * 0.35;
      b.pos.z = k.pos.z + Math.sin(k.facing) * 0.35;
      b.pos.y = 1.05;
      b.vel.x = b.vel.y = b.vel.z = 0;
    } else if (!k.isKeeper) {
      // Throw-in: ball above the taker's head.
      b.pos.x = k.pos.x;
      b.pos.z = k.pos.z;
      b.pos.y = 2.15;
      b.vel.x = b.vel.y = b.vel.z = 0;
    }
  }

  /** Is `p` the taker of a free kick or penalty (or shootout kick) still waiting to strike it? */
  usesRunUp(p: Player): boolean {
    const r = this.restart;
    if (!r || r.taker !== p.idx || this.ball.held) return false;
    if (this.phase === 'shootout') {
      const s = this.shootout;
      return !!s && s.taker === p.idx && (s.stage === 'aim' || s.stage === 'intro');
    }
    return this.phase === 'restart' && (r.kind === 'freekick' || r.kind === 'penalty');
  }

  /**
   * Kick-offs and restarts: the ball sits dead still on its spot and the taker stands over it (a
   * human taker can turn round it with the stick) until it's struck. Nothing else can nudge it.
   */
  private holdDeadBall(): void {
    if (this.phase !== 'restart' && this.phase !== 'kickoff' && this.phase !== 'shootout') return;
    const r = this.restart;
    const b = this.ball;
    if (!r || r.taker < 0 || b.owner !== r.taker) {
      this.stepIn = -1;
      return;
    }
    const t = this.players[r.taker];
    if (r.kind === 'throwin') {
      t.pos.x = r.x;
      t.pos.z = r.z + Math.sign(r.z) * 0.25;
      t.vel.x = t.vel.z = 0;
      return;
    }
    if (b.held) return; // a keeper's restart from the hands
    const fx = Math.cos(t.facing);
    const fz = Math.sin(t.facing);
    // The side of the ball his kicking foot is on (world right of his facing is (-fz, fx)).
    const rx = -fz * this.runUpFoot;
    const rz = fx * this.runUpFoot;
    // However the kick is aimed, the taker keeps to his run-up side of the ball-goal line (the one
    // the behind-the-ball camera looks along) and behind the ball, so he never walks across the lens.
    // (Only where that camera is used: penalties and free kicks within ~35 m of goal.)
    const filmed = this.phase === 'restart' &&
      (r.kind === 'penalty' || (r.kind === 'freekick' && dist2(r.x, r.z, this.attackDir(r.side) * HALF_L, 0) < 35));
    const lens = (x: number, z: number, minLat: number, maxAlong: number): { x: number; z: number } => {
      if (!filmed) return { x, z };
      const ux = Math.cos(this.restartAim);
      const uz = Math.sin(this.restartAim);
      let along = (x - r.x) * ux + (z - r.z) * uz;
      let lat = (x - r.x) * -uz + (z - r.z) * ux;
      const side = -this.runUpFoot;
      if (lat * side < minLat) lat = side * minLat;
      if (along > maxAlong) along = maxAlong;
      // No further from the ball than the run-up ever is.
      const l = Math.hypot(along, lat);
      const maxL = Math.hypot(RUNUP_BACK, RUNUP_SIDE) + 0.05;
      if (l > maxL) {
        along *= maxL / l;
        lat *= maxL / l;
      }
      return { x: r.x + ux * along - uz * lat, z: r.z + uz * along + ux * lat };
    };
    const strike = lens(r.x - fx * 0.62 - rx * 0.12, r.z - fz * 0.62 - rz * 0.12, 0.1, -0.35);
    const strikeX = strike.x;
    const strikeZ = strike.z;
    if (this.usesRunUp(t) && t.state === 'move') {
      const up = lens(r.x - fx * RUNUP_BACK - rx * RUNUP_SIDE, r.z - fz * RUNUP_BACK - rz * RUNUP_SIDE, RUNUP_LENS_CLEAR, -1);
      const upX = up.x;
      const upZ = up.z;
      if (this.stepIn === t.idx) {
        // Stepping in: a couple of strides onto the ball, then the strike.
        this.stepInT += DT;
        const len = Math.hypot(strikeX - upX, strikeZ - upZ);
        const k = Math.min(1, (this.stepInT * RUNUP_SPEED) / Math.max(0.01, len));
        t.pos.x = upX + (strikeX - upX) * k;
        t.pos.z = upZ + (strikeZ - upZ) * k;
        // (Velocity for the run cycle only; the position is set here.)
        t.vel.x = ((strikeX - upX) / Math.max(0.01, len)) * RUNUP_SPEED;
        t.vel.z = ((strikeZ - upZ) / Math.max(0.01, len)) * RUNUP_SPEED;
        if (k >= 1) {
          t.vel.x = t.vel.z = 0;
          this.stepIn = -1;
          t.setState('kick');
          t.kickT = 0;
          t.kickLeg = this.runUpFoot;
        }
      } else {
        t.pos.x = upX;
        t.pos.z = upZ;
        t.vel.x = t.vel.z = 0;
      }
    } else if (t.state === 'move' || t.state === 'kick') {
      t.pos.x = this.usesRunUp(t) ? strikeX : r.x - fx * 0.62;
      t.pos.z = this.usesRunUp(t) ? strikeZ : r.z - fz * 0.62;
      if (t.state === 'move') t.vel.x = t.vel.z = 0;
    }
    b.pos.x = r.x;
    b.pos.z = r.z;
    b.pos.y = BALL_R;
    b.vel.x = b.vel.y = b.vel.z = 0;
    b.spin.x = b.spin.y = b.spin.z = 0;
  }

  /**
   * While a penalty is being taken, nobody but the taker and the keeper may be in the area or arc.
   * On a direct free kick, the wall holds its line shoulder to shoulder once it's formed.
   */
  private keepPenaltyArea(): void {
    const r = this.restart;
    if (this.phase === 'restart' && r && isDirectFreeKick(this, r)) {
      const br = this.brains[r.side === 0 ? 1 : 0];
      for (const idx of br.spWall) {
        const p = this.players[idx];
        const t = br.spTargets.get(idx);
        if (!t || p.sentOff || p.state !== 'move' || this.isHumanControlled(p)) continue;
        if (dist2(p.pos.x, p.pos.z, t.x, t.z) < 0.6) {
          p.pos.x = t.x;
          p.pos.z = t.z;
          p.vel.x = p.vel.z = 0;
          p.facing = Math.atan2(r.z - t.z, r.x - t.x);
        }
      }
      return;
    }
    if (this.phase !== 'restart' || !r || r.kind !== 'penalty') return;
    for (const p of this.players) {
      if (p.idx === r.taker || p.isKeeper || p.sentOff) continue;
      const q = clearOfPenalty(this, r, p.pos.x, p.pos.z, 0.5);
      p.pos.x = q.x;
      p.pos.z = q.z;
    }
  }

  // ---------------------------------------------------------------- timed finishing


  /** The human has just ordered a strike on SHOOT's release: time it (when timed finishing is on). */
  private startFinish(p: Player): void {
    this.h.finish = this.h.timedFinish
      ? { p: p.idx, side: p.side, t: 0, contact: -1, tap: -1, kick: -1, aim: null }
      : null;
  }

  /** The timed strike's clock: it ends when the late window closes, or the strike never comes. */
  private finishTick(dt: number): void {
    const f = this.h.finish;
    if (!f) return;
    f.t += dt;
    const p = this.players[f.p];
    const b = this.ball;
    const gone = f.contact < 0
      ? p.state !== 'kick' || !p.order
      : f.t > Math.max(0.25, f.contact + FINISH_WINDOWS.late) + 1e-6 || b.owner >= 0 || b.lastTouch !== f.p || this.shotKick !== f.kick;
    if (this.phase !== 'play' || gone) this.h.finish = null;
  }

  /**
   * A SHOOT press while a strike is being timed: its second tap (true: used up here). Before the strike it's
   * judged at contact (execute); after it, the ball is put right (or wrong) in flight now.
   */
  private finishTap(): boolean {
    const f = this.h.finish;
    if (!f) return false;
    if (f.tap >= 0) return true; // one tap per strike
    f.tap = f.t;
    if (f.contact < 0) return true;
    const off = f.t - f.contact;
    const grade: TimingGrade = off <= FINISH_WINDOWS.perfect + 1e-6 ? 'perfect' : off <= FINISH_WINDOWS.good + 1e-6 ? 'good' : 'late';
    if (f.aim) {
      reaimShot(this, f.aim, TIMING_ERR[grade], grade === 'late' ? WILD_LIFT : 0);
      // (It may be on target now, or not any more.)
      const on = onTarget(this, f.side);
      if (on !== this.shotOnTarget) {
        this.stats.onTarget[f.side] += on ? 1 : -1;
        this.shotOnTarget = on;
        this.shotWasOnTarget = on;
      }
      this.updateBallPath();
    }
    this.shotTiming = grade;
    this.events.push({ type: 'timing', player: f.p, grade });
    return true;
  }

  private dribbleControl(): void {
    const b = this.ball;
    if (b.owner < 0 || b.held) return;
    // A dead ball on its spot is held there (holdDeadBall), not dribbled.
    if ((this.phase === 'restart' || this.phase === 'kickoff' || this.phase === 'shootout') && this.restart?.taker === b.owner) return;
    const p = this.players[b.owner];
    if (p.state !== 'move' && p.state !== 'kick' && p.state !== 'celebrate') {
      b.owner = -1;
      return;
    }
    const sp = p.speed();
    // Push the ball on in rhythm with the stride when running.
    // (Close control keeps the human's jogging dribbler's touches tighter: dribble.ts closeTouch.)
    const pulse = closeTouch(this, p, sp > 3 ? Math.max(0, Math.sin(p.runPhase * Math.PI * 4)) * 0.16 * (sp / 8) : 0);
    const fx = p.footX() + Math.cos(p.facing) * pulse;
    const fz = p.footZ() + Math.sin(p.facing) * pulse;
    const ex = fx - b.pos.x;
    const ez = fz - b.pos.z;
    if (Math.hypot(ex, ez) > (p.touchT > 0 && this.lockCatchP === p.idx ? LOCK_CATCH_REACH : 1.9)) {
      b.owner = -1;
      return;
    }
    if (p.touchT > 0 && p.state === 'move') {
      // First touch settling (see firstTouch): the ball was pushed off his foot into his stride; he runs onto
      // it as the offset shrinks, and it gives up its pace over a few frames instead of stopping dead.
      const f = p.touchT / TOUCH_T;
      const wx = p.vel.x + (ex + p.touchX * f) * TOUCH_SPRING;
      const wz = p.vel.z + (ez + p.touchZ * f) * TOUCH_SPRING;
      b.vel.x += (wx - b.vel.x) * TOUCH_GRIP;
      b.vel.z += (wz - b.vel.z) * TOUCH_GRIP;
    } else {
      const k = p.state === 'kick' ? 8 : 15;
      b.vel.x = p.vel.x + ex * k;
      b.vel.z = p.vel.z + ez * k;
    }
    if (b.pos.y <= BALL_R + 0.02) b.vel.y = 0;
  }

  /**
   * First touch: `p` meets a moving ball (a pass, a loose ball, a clearance) coming at `rel` m/s relative to
   * him. It comes off his body a distance set by how heavy the touch is: that speed (squared), his dribbling,
   * how closely he's pressed, whether he's facing it, a ball off the ground, being off balance (the human's
   * man, less of it with more pass assistance: TOUCH_ASSIST). Up to TOUCH_SPILL m it's his, pushed that far
   * into his stride (the stick's way for the human, his run for the AI) and settled over TOUCH_T s
   * (dribbleControl); a heavier one squirts off him loose (up to TOUCH_MAX m) for anyone to get to. The
   * distance is kept in lastTouchD.
   */
  private firstTouch(p: Player, rel: number, clean = false, locked = false): void {
    const b = this.ball;
    const human = this.isHumanControlled(p);
    const bs = Math.hypot(b.vel.x, b.vel.z);
    const bx = bs > 0.5 ? b.vel.x / bs : Math.cos(p.facing);
    const bz = bs > 0.5 ? b.vel.z / bs : Math.sin(p.facing);
    // Pressure: the nearest opponent (outfield or keeper) closing him down.
    let near = Infinity;
    let ox = 0;
    let oz = 0;
    for (const o of this.bySide[otherSide(p.side)]) {
      if (o.sentOff) continue;
      const d = dist2(o.pos.x, o.pos.z, p.pos.x, p.pos.z);
      if (d < near) {
        near = d;
        ox = (p.pos.x - o.pos.x) / Math.max(0.1, d);
        oz = (p.pos.z - o.pos.z) / Math.max(0.1, d);
      }
    }
    const press = clamp((2.6 - near) / 1.8, 0, 1);
    // Facing the ball (1) .. his back to it (-1).
    const faceIt = -(Math.cos(p.facing) * bx + Math.sin(p.facing) * bz);
    const back = clamp((0.2 - faceIt) / 1.2, 0, 1);
    const air = clamp((b.pos.y - 0.45) / 0.5, 0, 1);
    const ctrl = p.stat.dribbling / 100;
    // (The human's own pass to his own man is taken as if it came in no faster than HUMAN_PASS_TRAP.)
    const r = human && this.humanPassKick === this.kickId ? Math.min(rel, HUMAN_PASS_TRAP) : rel;
    let heavy = (r / (20 * TEMPO)) ** 2 * (1.2 - ctrl) * (1 + 0.8 * press + 0.5 * back + 0.4 * air + (p.stumbleT > 0 ? 0.6 : 0)) *
      (1.15 - this.kickSkill(p) * 0.075);
    const hc = this.ctl[p.side];
    heavy *= human ? TOUCH_ASSIST[hc.groundAssist] : TOUCH_AI;
    let dist = Math.min(TOUCH_MAX, TOUCH_BASE + heavy * TOUCH_K * (0.6 + 0.8 * this.rng.next()));
    if (clean) dist = Math.min(dist, TOUCH_SPILL * 0.8);
    // Where he means to take it: the stick (the human; no stick, in front of him), else into his run, or on
    // the way it was going, opened up towards goal and away from his marker.
    const ad = this.attackDir(p.side);
    const stick = human ? Math.hypot(hc.prev.mx, hc.prev.mz) : 0;
    let wx: number;
    let wz: number;
    if (stick > 0.3) {
      wx = hc.prev.mx / stick;
      wz = hc.prev.mz / stick;
      // The receive lock's touch: short and the stick's way, shorter still back the way the ball came (LOCK_TOUCH).
      if (locked) dist = wx * bx + wz * bz < -0.5 ? LOCK_TOUCH_BACK : LOCK_TOUCH;
    } else if (locked) {
      // (No stick, locked on: settled up field, and he turns to face up field with it: lockSettle.)
      wx = ad;
      wz = 0;
      dist = LOCK_SETTLE;
    } else if (human) {
      // (No stick: cushioned in front of him, the way he's facing.)
      wx = Math.cos(p.facing);
      wz = Math.sin(p.facing);
    } else if (p.speed() > 2 && p.vel.x * bx + p.vel.z * bz > 0) {
      // Running onto it: into his stride.
      wx = p.vel.x;
      wz = p.vel.z;
    } else {
      wx = bx * 0.45 + ad * 0.35 + ox * press * 0.4 + Math.cos(p.facing) * 0.2;
      wz = bz * 0.45 + oz * press * 0.4 + Math.sin(p.facing) * 0.2;
    }
    const wl = Math.hypot(wx, wz);
    if (wl < 1e-3) {
      wx = Math.cos(p.facing);
      wz = Math.sin(p.facing);
    } else {
      wx /= wl;
      wz /= wl;
    }
    this.lastTouchD = dist;
    if (dist <= TOUCH_SPILL) {
      this.takePossession(p);
      if (b.owner !== p.idx) return;
      p.touchT = TOUCH_T;
      p.touchX = wx * dist;
      p.touchZ = wz * dist;
      if (locked) {
        // Its pace dies on him (a stretch, a cushion: it may have been met a stride or two off him, or behind
        // him), and the touch spring brings it in to his feet however far out it was met.
        b.vel.x = p.vel.x + (b.vel.x - p.vel.x) * LOCK_CATCH_KEEP;
        b.vel.z = p.vel.z + (b.vel.z - p.vel.z) * LOCK_CATCH_KEEP;
        this.lockCatchP = p.idx;
        this.lockSettle(p);
      }
      return;
    }
    // A heavy touch: off his shin, mostly on the way the ball was going, and loose.
    if (this.offsideTouch(p)) return;
    const a = Math.atan2(bz * 0.7 + wz * 0.3, bx * 0.7 + wx * 0.3) + this.rng.gauss() * 0.45;
    const push = groundPassSpeed(dist, 0.6);
    b.vel.x = p.vel.x * 0.6 + Math.cos(a) * push;
    b.vel.z = p.vel.z * 0.6 + Math.sin(a) * push;
    b.vel.y = 0.6 + air * 1.2;
    b.spin.x = b.spin.y = b.spin.z = 0;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.kickCooldown = 0.25;
    // (The human's man is still the one it's for: the assisted receive goes and gets it.)
    this.passTarget = human ? p.idx : -1;
    this.updateBallPath();
  }

  private checkPossession(): void {
    const b = this.ball;
    if (b.owner >= 0 || b.held || b.pos.y > 1.1) return;
    let best: Player | null = null;
    let bestD = Infinity;
    const hs = b.hspeed();
    // A ball just struck (or any shot) can only be blocked by someone it's actually heading at.
    const fresh = this.kickId > 0 &&
      (dist2(this.kickX, this.kickZ, b.pos.x, b.pos.z) < 3.8 || this.shotClock < 1.2);
    const wallLive = this.wallKick === this.kickId && this.sinceKick < 0.9;
    // The human's pass to a man beyond a teammate, with that man set for it and nobody of theirs near its
    // line (receivePoint): the teammate lets it run (a dummy) for DUMMY_T s. A contested ball he takes.
    const mt = this.ctl[this.kickSide].meet;
    const dummy = this.humanPassKick === this.kickId && this.passTarget >= 0 && this.sinceKick < DUMMY_T &&
      mt !== null && mt.kick === this.kickId && mt.player === this.passTarget && !mt.race;
    // A pass locked on to the human's man (receiveLocked, or it was a moment ago: lockSeen) is his: his
    // team-mates let it run to him.
    let lockedTo = -1;
    if (this.passTarget >= 0 && this.receiveLocked(this.players[this.passTarget])) {
      lockedTo = this.passTarget;
      this.lockSeen = { kick: this.kickId, p: lockedTo, t: this.sinceKick };
    } else if (this.lockSeen.kick === this.kickId && this.lockSeen.p === this.passTarget && this.sinceKick - this.lockSeen.t < LOCK_GRACE &&
      b.lastTouchSide === this.players[this.lockSeen.p].side) {
      lockedTo = this.lockSeen.p;
    }
    for (const p of this.players) {
      if (p.state !== 'move' || p.kickCooldown > 0 || p.sentOff) continue;
      if (p.order?.firstTime) continue;
      if (p.blockKick === this.kickId) continue;
      if (wallLive && this.wall.includes(p.idx)) continue;
      if (dummy && p.side === this.kickSide && p.idx !== this.passTarget && !p.isKeeper) continue;
      if (lockedTo >= 0 && p.side === this.kickSide && p.idx !== lockedTo && !p.isKeeper) continue;
      // (A protected kick-off is its own side's until it is received: koGuard.)
      if (this.koGuard && p.side !== this.koGuard.side) continue;
      if (fresh && p.side !== this.kickSide && hs > 4) {
        const fx = p.footX() - b.pos.x;
        const fz = p.footZ() - b.pos.z;
        if (fx * b.vel.x + fz * b.vel.z < 0) continue;
      }
      let d = dist2(p.footX(), p.footZ(), b.pos.x, b.pos.z);
      // (The receive magnet: the human's pass to his man, within RECV_MAGNET_R of him, is his, and cleanly.)
      // (The receive magnet, RECV_MAGNET_R. The receive lock's man, last chance: a ground ball going past him,
      // in front or behind, within LOCK_MAGNET_R: at its closest to him, moving away from him, it's his. A ball
      // still coming at him isn't grabbed early: he meets it the usual way.)
      if (d >= p.controlRadius()) {
        const body = dist2(p.pos.x, p.pos.z, b.pos.x, b.pos.z);
        const passing = p.idx === lockedTo && b.pos.y < LOCK_MAGNET_Y && body < LOCK_MAGNET_R &&
          (b.pos.x - p.pos.x) * (b.vel.x - p.vel.x) + (b.pos.z - p.pos.z) * (b.vel.z - p.vel.z) >= 0;
        if (passing || (body < RECV_MAGNET_R && (p.idx === lockedTo || this.magnetFor(p)))) d = p.controlRadius() - 0.01;
      }
      if (d < p.controlRadius() && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return;
    const rel = Math.hypot(b.vel.x - best.vel.x, b.vel.z - best.vel.z, b.vel.y);
    const trap = (16 + best.stat.dribbling * 0.1) * TEMPO;
    // (The receive lock's man: a clean touch the stick's way, firstTouch.)
    const locked = best.idx === lockedTo;
    // A ball struck past an opponent at close range (or any shot) is a block attempt, not a
    // clean take: either it cannons off them or it's gone past before they can react.
    if (fresh && best.side !== this.kickSide && hs > 7 && (rel > 9 || this.shotClock < 1.2)) {
      best.blockKick = this.kickId;
      const def = best.stat.defending / 100;
      const shot = this.shotClock < 1.2;
      const pBlock = (shot ? 0.34 + def * 0.3 : 0.3 + def * 0.3) * (shot && this.shotByHuman ? HUMAN_SHOT_BLOCK : 1);
      if (this.rng.chance(pBlock)) this.deflect(best, shot);
      else if (shot && !this.shotOnTarget && this.rng.chance(0.7)) this.nick(best);
      return;
    }
    // Stretching to cut out a fast ball from wide inside your own box: often only a touch.
    if (best.side !== this.kickSide && !best.isKeeper && hs > 9 && Math.abs(this.kickZ) > HALF_W * 0.35 &&
      inOwnBox(this, best.side, b.pos.x, b.pos.z) && best.blockKick !== this.kickId) {
      best.blockKick = this.kickId;
      if (this.rng.chance(0.35)) {
        this.deflect(best, false);
        return;
      }
    }
    // An outfielder meeting a moving ball: a first touch (clean into his stride, or heavy and loose; the human's pass
    // that the receive magnet brings to his man, clean).
    if (!best.isKeeper && rel >= TOUCH_MIN_REL) {
      this.firstTouch(best, rel, locked || this.airLocked(best) || (this.magnetFor(best) && dist2(best.pos.x, best.pos.z, b.pos.x, b.pos.z) < RECV_MAGNET_R), locked);
      return;
    }
    if (rel > trap) {
      if (this.offsideTouch(best)) return;
      // Heavy touch: it squirts off the player.
      b.vel.x = b.vel.x * 0.3 + best.vel.x * 0.4 + this.rng.gauss() * 2;
      b.vel.z = b.vel.z * 0.3 + best.vel.z * 0.4 + this.rng.gauss() * 2;
      b.vel.y = 1.2;
      b.lastTouch = best.idx;
      b.lastTouchSide = best.side;
      best.kickCooldown = 0.25;
      this.passTarget = -1;
      return;
    }
    this.takePossession(best);
    if (locked) this.lockSettle(best);
  }

  /** A locked receive taken with the stick left alone: he turns to face up field with it (LOCK_SETTLE_T). */
  private lockSettle(p: Player): void {
    const hc = this.ctl[p.side];
    if (this.ball.owner !== p.idx || Math.hypot(hc.prev.mx, hc.prev.mz) >= 0.3) return;
    hc.settle = { player: p.idx, t: LOCK_SETTLE_T, a: this.attackDir(p.side) > 0 ? 0 : Math.PI };
  }

  /** `p` now has the ball at their feet. */
  private takePossession(p: Player): void {
    if (this.offsideTouch(p)) return;
    this.lockCatchP = -1;
    const b = this.ball;
    b.owner = p.idx;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.touchT = 0;
    this.passTarget = -1;
    // Take a touch and look up before the next decision (the AI times its first touch).
    p.ballT = 0;
    p.aiT = 0;
    p.aiMode = 'dribble';
    if (this.possessionSide !== p.side) this.sincePossession = 0;
    this.possessionSide = p.side;
    // (A protected kick-off is received: play on.)
    this.koGuard = null;
    this.events.push({ type: 'control', player: p.idx });
    // (His keeper too, with it at his feet: applyHuman hands him an outfielder again once it has left him.)
    if (this.human[p.side]) this.ctl[p.side].active = p.idx;
  }

  /** `side`'s human is holding PRESS on their carrier: his nearest team-mate comes to press with him (ai.ts pickPresser). */
  pressHelp(side: Side): boolean {
    return this.human[side] && this.ctl[side].pressing && this.phase === 'play';
  }

  /** `side`'s human is holding KEEPER: his keeper comes off his line for the ball (keeper.ts keeperRush). */
  keeperOutHeld(side: Side): boolean {
    return this.human[side] && this.ctl[side].keeperOut && this.phase === 'play';
  }

  /**
   * An off-target shot flashing past a defender's body (legs, hip, shoulder) sometimes takes a
   * touch off him on its way wide: a corner, not a goal kick. On-target shots are never affected.
   */
  private checkGraze(): void {
    if (this.phase !== 'play') return;
    const b = this.ball;
    if (b.owner >= 0 || b.held || b.hspeed() < 8 || b.pos.y > 2) return;
    // A cross whipped in from wide that meets the full-back standing in front of it.
    const cross = this.kickKind === 'lob' && this.sinceKick < 0.35 && Math.abs(this.kickZ) > HALF_W * 0.35 &&
      this.kickX * this.attackDir(this.kickSide) > HALF_L * 0.35;
    const shot = this.shotClock < 1.2 && this.sinceKick < 1.2;
    if (!cross && !shot) return;
    const wallLive = this.wallKick === this.kickId;
    for (const p of this.players) {
      if (p.side === this.kickSide || p.isKeeper || p.sentOff || p.blockKick === this.kickId || p.state !== 'move') continue;
      // The wall on a direct free kick is checkWall's (a graze check here would let the ball through it).
      if (wallLive && this.wall.includes(p.idx)) continue;
      const d = dist2(p.pos.x, p.pos.z, b.pos.x, b.pos.z);
      // Crosses meet the body; shots the body, or a stretched leg if it's low (and going wide).
      const reach = cross ? (b.pos.y < 1.3 ? 0.85 : 0.6) : b.pos.y < 1.1 && !this.shotOnTarget ? 1.3 : 0.9;
      if (d > reach || b.pos.y > 1.95 + p.y) continue;
      p.blockKick = this.kickId;
      if (cross) {
        if (this.rng.chance(0.8)) this.deflect(p, false);
      } else if (d < BODY_BLOCK && this.rng.chance(0.7 * (this.shotByHuman ? HUMAN_SHOT_BLOCK : 1))) {
        // Straight into a body: blocked.
        this.deflect(p, true);
      } else if (!this.shotOnTarget && this.rng.chance(0.66)) this.nick(p);
      return;
    }
  }

  /**
   * A shot that was going wide grazes a defender on its way through: a little further wide and
   * slower, and he touched it last (so it's a corner if it goes out).
   */
  private nick(p: Player): void {
    this.offsideTouch(p);
    const b = this.ball;
    const hs = b.hspeed();
    const a = Math.atan2(b.vel.z, b.vel.x);
    // Turn it away from the goal: further out on the side of the post it was already going wide of (where
    // it would cross the goal line; it used to be the side of the pitch the ball was on, which turned a
    // shot going wide of the far post back in off the defender).
    const gxOwn = -this.attackDir(p.side) * HALF_L;
    const tLine = Math.abs(b.vel.x) > 0.5 ? (gxOwn - b.pos.x) / b.vel.x : -1;
    const zLine = tLine > 0 ? b.pos.z + b.vel.z * tLine : b.pos.z;
    const out = Math.sign(zLine) || (this.rng.chance(0.5) ? 1 : -1);
    let turn = (0.05 + this.rng.next() * 0.12) * out * (Math.cos(a) >= 0 ? 1 : -1);
    let ns = hs * (0.82 + this.rng.next() * 0.12);
    if (dist2(b.pos.x, b.pos.z, gxOwn, 0) < DEFLECT_SAFE_D) {
      // Right by his own goal it comes off him well wide, and dead.
      turn = Math.sign(turn) * Math.max(Math.abs(turn), DEFLECT_SAFE_TURN);
      ns *= DEFLECT_SAFE_PACE;
    }
    b.vel.x = Math.cos(a + turn) * ns;
    b.vel.z = Math.sin(a + turn) * ns;
    b.vel.y = b.vel.y * 0.8 + this.rng.next() * 1.5;
    b.spin.x = b.spin.y = b.spin.z = 0;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.kickCooldown = 0.25;
    this.passTarget = -1;
    this.shotOnTarget = false;
  }

  /** The ball cannons off `p`: a blocked pass or shot, sometimes behind for a corner. */
  private deflect(p: Player, shot: boolean): void {
    this.offsideTouch(p);
    const b = this.ball;
    const sp = b.hspeed();
    const gxOwn = -this.attackDir(p.side) * HALF_L;
    const dLine = Math.abs(b.pos.x - gxOwn);
    const nearLine = dLine < 22;
    const inBox = inOwnBox(this, p.side, b.pos.x, b.pos.z);
    const cross = Math.abs(this.kickZ) > HALF_W * 0.35 && this.kickKind !== 'shot';
    const pBehind = inBox ? (cross ? 0.72 : 0.6) : nearLine ? (shot ? 0.55 : cross ? 0.62 : 0.3) : 0;
    // Out on the flank (away from our goal), a block often just knocks it into touch.
    const wing = !inBox && !cross && Math.abs(b.pos.z) > HALF_W - WING_TOUCH;
    const pTouch = wing ? WING_BLOCK_TOUCH * clamp((Math.abs(b.pos.z) - (HALF_W - WING_TOUCH)) / 5, 0.4, 1) : 0;
    if (pTouch > 0 && !(pBehind > 0 && dLine < 12) && this.rng.chance(pTouch)) {
      // Off his shin and out over the touchline.
      const zs = Math.sign(b.pos.z) || 1;
      const ns = 7.5 + this.rng.next() * 4.5;
      const fwd = (Math.sign(b.vel.x) || 1) * (1 + this.rng.next() * 3);
      b.vel.x = fwd;
      b.vel.z = zs * ns;
      b.vel.y = 1 + this.rng.next() * 2.5;
    } else if (pBehind > 0 && this.rng.chance(pBehind)) {
      // Blocked cross or shot near our goal: it loops up and off behind the byline, wide of the posts.
      const ns = clamp(5 + dLine * 0.6, 7, 18) + this.rng.next() * 4;
      const zside = Math.sign(b.pos.z) || (this.rng.chance(0.5) ? 1 : -1);
      const clearPost = (GOAL_W / 2 + 1.8 - Math.abs(b.pos.z)) / Math.max(1, dLine);
      const zs = zside * Math.max(0.25 + this.rng.next() * 0.6, clearPost);
      const xs = Math.sign(gxOwn - b.pos.x) || 1;
      const l = Math.hypot(1, zs);
      b.vel.x = (xs / l) * ns;
      b.vel.z = (zs / l) * ns;
      b.vel.y = 3 + this.rng.next() * 3.5;
    } else {
      const heading = Math.atan2(b.vel.z, b.vel.x);
      let turn = (this.rng.chance(0.5) ? 1 : -1) * (0.35 + this.rng.next() * (shot ? 1.5 : 2.3));
      let ns = sp * (0.25 + this.rng.next() * (shot ? 0.45 : 0.3));
      if (dist2(b.pos.x, b.pos.z, gxOwn, 0) < DEFLECT_SAFE_D) {
        // By his own goal the block turns it away from the goal (by at least DEFLECT_SAFE_TURN), not
        // towards it, and kills it (own goals were ~15% of all goals).
        const toGoal = Math.atan2(-b.pos.z, gxOwn - b.pos.x);
        const away = Math.abs(angleDiff(toGoal, heading + Math.abs(turn))) >= Math.abs(angleDiff(toGoal, heading - Math.abs(turn))) ? 1 : -1;
        turn = away * Math.max(Math.abs(turn), DEFLECT_SAFE_TURN);
        ns *= DEFLECT_SAFE_PACE;
      }
      b.vel.x = Math.cos(heading + turn) * ns;
      b.vel.z = Math.sin(heading + turn) * ns;
      b.vel.y = 0.8 + this.rng.next() * (shot ? 4.5 : 3);
    }
    b.spin.x = b.spin.y = b.spin.z = 0;
    b.lastTouch = p.idx;
    b.lastTouchSide = p.side;
    p.kickCooldown = 0.28;
    this.passTarget = -1;
    this.events.push({ type: 'block', by: p.idx, shot, x: b.pos.x, z: b.pos.z });
    if (shot) this.events.push({ type: 'ooh' });
  }

  /**
   * The wall on a direct free kick: it jumps as the ball is struck, and a shot that meets a body
   * below head height is blocked (the legs-only block in checkPossession would let it through).
   */
  private checkWall(): void {
    if (this.wallKick !== this.kickId || this.sinceKick > 0.9) return;
    const b = this.ball;
    if (b.owner >= 0 || b.held) return;
    if (!this.wallJumped && this.sinceKick > WALL_JUMP_AT) {
      this.wallJumped = true;
      for (const idx of this.wall) {
        const w = this.players[idx];
        if (w.sentOff || w.state !== 'move' || w.y > 0) continue;
        w.vy = WALL_JUMP_VY;
        w.y = 0.01;
      }
    }
    // Swept: a 30 m/s strike covers half a metre a frame, so test the whole step, not its end.
    // A well-bent free kick is struck up and over the wall and dips (the wall has less of it); a
    // straight one has to clear the jumping heads.
    const bend = this.fkShotKick === this.kickId ? this.shotCurl : 0;
    // (A straight one is met by the tallest heads in the wall.)
    const top = wallTop(bend);
    const radius = wallRadius(bend);
    const a = this.ballPrev;
    for (const idx of this.wall) {
      const w = this.players[idx];
      if (w.sentOff || w.blockKick === this.kickId) continue;
      const { d, t } = pointSegDist(w.pos.x, w.pos.z, a.x, a.z, b.pos.x, b.pos.z);
      const y = a.y + (b.pos.y - a.y) * t;
      if (d < radius && y < top + w.y) {
        w.blockKick = this.kickId;
        this.wallKick = -1;
        b.pos.x = a.x + (b.pos.x - a.x) * t;
        b.pos.z = a.z + (b.pos.z - a.z) * t;
        b.pos.y = Math.max(BALL_R, y);
        this.deflect(w, true);
        return;
      }
    }
  }

  /**
   * A corner / wide free-kick delivery: a zonal defender heads (or hooks) away any ball that comes through
   * within ZONAL_HEAD_R m of him below ZONAL_HEAD_Y m (plus his leap), unless an attacker is right there
   * on it too (then the first-time contact settles it). Flat, driven ones used to fly through the
   * six-yard box untouched.
   */
  private checkZonal(): void {
    if (this.setPieceKick !== this.kickId || this.sinceKick > 1.8) return;
    const b = this.ball;
    if (b.owner >= 0 || b.held || b.pos.y > ZONAL_HEAD_Y + 0.6) return;
    const atk = this.kickSide;
    const zonal = this.brains[otherSide(atk)].spZonal;
    if (zonal.size === 0) return;
    const a = this.ballPrev;
    for (const idx of zonal.keys()) {
      const p = this.players[idx];
      if (p.sentOff || p.side === atk || p.state !== 'move' || p.blockKick === this.kickId || p.kickCooldown > 0 || (p.order && !p.order.firstTime)) continue;
      const { d, t } = pointSegDist(p.pos.x, p.pos.z, a.x, a.z, b.pos.x, b.pos.z);
      const y = a.y + (b.pos.y - a.y) * t;
      if (d > ZONAL_HEAD_R || y > ZONAL_HEAD_Y + p.y || y < 0.3) continue;
      const cx = a.x + (b.pos.x - a.x) * t;
      const cz = a.z + (b.pos.z - a.z) * t;
      let contested = false;
      for (const q of this.bySide[atk]) {
        if (!q.sentOff && !q.isKeeper && dist2(q.pos.x, q.pos.z, cx, cz) < ZONAL_CONTEST_R) contested = true;
      }
      if (contested) continue;
      p.blockKick = this.kickId;
      const ad = this.attackDir(p.side);
      const aim = { x: p.pos.x + ad * 20, z: clamp(p.pos.z * 0.4 + Math.sign(p.pos.z || 1) * 11, -HALF_W + 4, HALF_W - 4) };
      const o = this.order(p, 'header', ad, 0, 1, -1, true, aim);
      if (!o) continue;
      b.pos.x = cx;
      b.pos.z = cz;
      b.pos.y = Math.max(BALL_R, y);
      this.firstTimeContact(p, y >= 1.05 ? 'head' : 'foot');
      return;
    }
  }

  /** Is `side`'s end under their ball in the air: loose, theirs, up (or rising), in our last CLEAR_ZONE m? */
  private clearThreat(side: Side): boolean {
    const b = this.ball;
    if (this.phase !== 'play' || b.owner >= 0 || b.held || b.lastTouchSide === side) return false;
    if (b.pos.y < 0.6 && b.vel.y < 1) return false;
    const ad = this.attackDir(side);
    return b.pos.x * ad < -(HALF_L - CLEAR_ZONE);
  }

  /**
   * The human's man clears their ball in the air into our end (see CLEAR_*): pressed for (clearT), anything that
   * comes within CLEAR_REACH of him this step below CLEAR_TOP plus his leap; not pressed, within ZONAL_HEAD_R of
   * him in our box. Headed (or hooked, low) up field and out wide, like a zonal marker's.
   */
  private checkHumanClear(): void {
    const b = this.ball;
    if (b.owner >= 0 || b.held) return;
    const a = this.ballPrev;
    for (const side of SIDES) {
      if (!this.human[side] || !this.clearThreat(side)) continue;
      const hc = this.ctl[side];
      const pressed = hc.clearT > 0;
      const can = (q: Player | null): q is Player =>
        !!q && !q.isKeeper && !q.sentOff && q.state === 'move' && q.kickCooldown <= 0 && q.blockKick !== this.kickId && !(q.order && !q.order.firstTime);
      const meets = (q: Player): { d: number; t: number; y: number } | null => {
        const { d, t } = pointSegDist(q.pos.x, q.pos.z, a.x, a.z, b.pos.x, b.pos.z);
        const y = a.y + (b.pos.y - a.y) * t;
        if (y < 0.3 || y > (pressed ? CLEAR_TOP : ZONAL_HEAD_Y) + q.y) return null;
        return d > (pressed ? CLEAR_REACH : ZONAL_HEAD_R) ? null : { d, t, y };
      };
      let p = hc.active >= 0 ? this.players[hc.active] : null;
      let hit = can(p) ? meets(p) : null;
      // The press is "clear it", not "him in particular": if his own man can't reach it this step, whichever of ours
      // it comes closest to within reach heads it away, and becomes his man.
      if (!hit && pressed) {
        for (const q of this.bySide[side]) {
          if (q === p || !can(q)) continue;
          const h = meets(q);
          if (h && (!hit || h.d < hit.d)) {
            hit = h;
            p = q;
          }
        }
      }
      if (!hit || !can(p)) continue;
      const { t, y } = hit;
      if (!pressed && !inOwnBox(this, side, p.pos.x, p.pos.z)) continue;
      if (p.idx !== hc.active) {
        hc.active = p.idx;
        hc.switchT = 0;
      }
      const ad = this.attackDir(side);
      const cx = a.x + (b.pos.x - a.x) * t;
      const cz = a.z + (b.pos.z - a.z) * t;
      const aim = { x: p.pos.x + ad * 26, z: clamp(p.pos.z * 0.4 + Math.sign(p.pos.z || 1) * 14, -HALF_W + 3, HALF_W - 3) };
      p.order = null;
      const o = this.order(p, 'header', ad, 0, 1, -1, true, aim);
      if (!o) continue;
      p.blockKick = this.kickId;
      hc.clearT = 0;
      b.pos.x = cx;
      b.pos.z = cz;
      b.pos.y = Math.max(BALL_R, y);
      this.firstTimeContact(p, y >= 1.05 ? 'head' : 'foot');
      return;
    }
  }

  private checkKeeperHands(): void {
    const b = this.ball;
    if (b.held) return;
    for (const s of [0, 1] as Side[]) {
      const k = this.bySide[s][0];
      if ((k.state !== 'move' && k.state !== 'dive') || k.kickCooldown > 0) continue;
      if (!inOwnBox(this, s, k.pos.x, k.pos.z) || b.owner === k.idx) continue;
      // A keeper can smother a dribbler who gets too close.
      if (b.owner >= 0) {
        const c = this.players[b.owner];
        if (c.side !== s && dist2(k.pos.x, k.pos.z, b.pos.x, b.pos.z) < 0.9 && this.rng.chance(0.08 + (k.stat.keeping / 100) * 0.1)) {
          this.catchBall(k, false);
        }
        continue;
      }
      // A ball already wholly over the line (in the net, or out) is past him.
      if (Math.abs(b.pos.x) > HALF_L + BALL_R) continue;
      // Don't handle your own teammate's back-pass.
      if (b.lastTouchSide === s && this.shotClock > 1 && b.lastTouch !== k.idx && b.pos.y < 0.6) continue;
      const diving = k.state === 'dive';
      const claiming = k.claiming && !diving;
      const hx = k.pos.x;
      const hz = k.pos.z;
      const hy = diving ? k.y + 0.7 : claiming ? 1.55 + k.y : 1.1 + k.y;
      const dy = Math.abs(b.pos.y - hy);
      const keeping = k.stat.keeping / 100;
      let reachH = (diving ? 0.72 : claiming ? 0.84 : 0.62) + keeping * 0.2 + this.keeperBonus(s);
      const reachV = diving ? 1.1 : claiming ? 1.4 : 1.45;
      const shotLive = this.shotClock < SHOT_LIVE_T && this.shotSide !== s && this.shotKick === this.kickId;
      if (diving && shotLive) {
        // A rocket (not a bent one) into the top corner: fingertips at best.
        // (From range he's seen it all the way: the fingertips-only rule fades out from TOP_CORNER_NEAR to
        // TOP_CORNER_FAR m.)
        if (this.shotSpeed >= TOP_CORNER_SPEED && this.shotCurl < 0.3 && Math.abs(b.pos.z) > GOAL_W / 2 - 1.25 && b.pos.y > 1.2) {
          reachH *= 1 - 0.5 * clamp((TOP_CORNER_FAR - this.shotDist) / (TOP_CORNER_FAR - TOP_CORNER_NEAR), 0, 1);
        }
        // A bending free kick is hard to judge: the keeper's reach is a little shorter against it.
        if (this.fkShotKick === this.shotKick) reachH *= 1 - CURL_REACH * this.shotCurl;
        // The human's CURLER swings away from his hands, most of all one swung across him to the far post (CURLER_REACH).
        if (this.shotStyle === 'curler' && this.shotByHuman) {
          const far = clamp((-this.kickZ * Math.sign(b.pos.z)) / (this.shotDist * CURLER_FAR_ANGLE), 0, 1) *
            clamp((this.shotDist - CURLER_MIN_D) / (CURLER_REACH_FROM - CURLER_MIN_D), 0, 1);
          reachH *= 1 - CURLER_REACH * clamp((this.shotDist - CURLER_REACH_FROM) / (CURLER_REACH_FULL - CURLER_REACH_FROM), 0, 1) - CURLER_FAR_REACH * far;
        }
      }
      // A SUPER SHOT (hype.ts): less of him gets to it, and he can only parry it.
      const superShot = !!this.cfg.hype && shotLive && superLive(this, s);
      if (superShot) reachH *= SUPER_REACH;
      // A KNUCKLEBALL still in the air (actions.ts): he can never hold it.
      const knuckle = shotLive && !!b.knuckle;
      // A diving keeper is stretched out along his line: full reach sideways, much less in front of
      // or behind his body (a ball whipped across the face of goal from an angle goes past him).
      const dh = diving
        ? Math.hypot((hx - b.pos.x) * (reachH / DIVE_DEPTH), hz - b.pos.z)
        : dist2(hx, hz, b.pos.x, b.pos.z);
      if (dh < reachH && dy < reachV && b.pos.y < GOAL_H + (claiming ? 0.7 : 0.3)) {
        // (His hands are on it: it is a knuckleball no longer, whatever comes of it.)
        b.knuckle = null;
        const speed = b.speed();
        // Only a shot that was actually on target counts as a save.
        const onFrame = this.shotClock < SHOT_LIVE_T && this.shotSide !== s && this.shotOnTarget;
        if (claiming && !onFrame) {
          this.claimCross(k);
          continue;
        }
        const catchLimit = (11 + keeping * 13) * SHOT_TEMPO + this.keeperBonus(s) * 20;
        // A long shot (struck from 16 m out, fully from 24 m) gives him time to get his body behind
        // it: held far more often than a strike from inside the box, which is mostly parried.
        // Straight at him he usually holds it; at full stretch he mostly gets a hand to it.
        const seen = shotLive ? clamp((this.shotDist - LONG_CATCH_FROM) / 8, 0, 1) : 0;
        const stretch = diving ? clamp(dh / Math.max(0.1, reachH), 0, 1) : 0;
        // (A floated long shot straight at him is his to hold: ~95% for a good keeper.)
        const pCatch = speed < catchLimit + seen * 7 && !superShot && !knuckle
          ? diving
            ? (0.3 + keeping * 0.24) * (0.42 + seen * (0.6 - stretch * 0.35))
            : Math.min(0.95, 0.3 + keeping * 0.24 + seen * 0.42)
          : 0;
        if (this.cfg.mode === 'blitz' && megaHands(this, k, onFrame)) continue;
        if (this.rng.chance(pCatch)) {
          this.catchBall(k, onFrame);
        } else {
          this.parry(k, onFrame, knuckle);
        }
      }
    }
  }

  /** Keeper meets a cross: catch it cleanly, or punch when an attacker is challenging. */
  private claimCross(k: Player): void {
    this.offsideTouch(k);
    const b = this.ball;
    k.claiming = false;
    let rival = Infinity;
    for (const o of this.bySide[k.side === 0 ? 1 : 0]) if (!o.sentOff) rival = Math.min(rival, dist2(o.pos.x, o.pos.z, b.pos.x, b.pos.z));
    const keeping = k.stat.keeping / 100;
    const pCatch = (rival < 1.4 ? 0.35 : 0.85) * (0.7 + keeping * 0.3);
    if (this.rng.chance(pCatch)) {
      this.catchBall(k, false, false);
      this.events.push({ type: 'claim', keeper: k.idx, caught: true });
      return;
    }
    const ad = this.attackDir(k.side);
    const zs = Math.sign(b.pos.z) || (this.rng.chance(0.5) ? 1 : -1);
    b.vel.x = ad * (10 + this.rng.next() * 6);
    b.vel.z = zs * (2 + this.rng.next() * 6);
    b.vel.y = 4 + this.rng.next() * 2.5;
    b.spin.x = b.spin.y = b.spin.z = 0;
    b.lastTouch = k.idx;
    b.lastTouchSide = k.side;
    k.kickCooldown = 0.6;
    this.passTarget = -1;
    this.kickId++;
    this.sinceKick = 0;
    this.kickX = b.pos.x;
    this.kickZ = b.pos.z;
    this.kickSide = k.side;
    this.events.push({ type: 'claim', keeper: k.idx, caught: false }, { type: 'kick', power: 0.6, x: b.pos.x, y: b.pos.y, z: b.pos.z, kind: 'clear' });
  }

  /** Keeper gets a hand to it without holding on: back into play, or tipped behind. */
  private parry(k: Player, onFrame: boolean, knuckle = false): void {
    this.offsideTouch(k);
    const b = this.ball;
    const s = k.side;
    const ad = this.attackDir(s);
    const hw = GOAL_W / 2;
    const sp = b.speed();
    const vx0 = b.vel.x;
    const vy0 = b.vel.y;
    const vz0 = b.vel.z;
    let tipped = false;
    // Tipped round the post or over the bar when it was heading for the edge of the frame; a save
    // nearer the keeper's body is pushed back out into play (not behind for a corner every time).
    const edge = Math.abs(b.pos.z) > hw - 1.3 || b.pos.y > GOAL_H - 0.75;
    // (A long shot he's had time to get across to is palmed down or out rather than tipped behind.)
    // Most parries stay in play: pushed out to the side or spilled back into the box (a rebound).
    const set = this.shotKick === this.kickId ? clamp((this.shotDist - LONG_CATCH_FROM) / 8, 0, 1) : 0;
    const pTip0 = edge ? PARRY_TIP + Math.min(0.12, (Math.abs(b.pos.z) / hw) * 0.12) + (sp > 24 * SHOT_TEMPO ? 0.06 : 0) - set * 0.15 : 0.08;
    // (A knuckleball he cannot guide: it comes off his hands back into play, a rebound, more often than behind.)
    const pTip = knuckle ? pTip0 * KNUCKLE_TIP : pTip0;
    if (onFrame && this.rng.chance(pTip)) {
      // Tip it round the post or over the bar.
      if (Math.abs(b.pos.z) < 1.3 || b.pos.y > 1.7) {
        b.vel.x = -ad * (2.5 + this.rng.next() * 2);
        b.vel.y = 7 + this.rng.next() * 2.5;
        b.vel.z = vz0 * 0.3;
      } else {
        b.vel.x = -ad * (1.5 + this.rng.next() * 2);
        b.vel.y = 1.5 + this.rng.next() * 2.5;
        b.vel.z = Math.sign(b.pos.z) * (7 + this.rng.next() * 4);
      }
      b.spin.x = b.spin.y = b.spin.z = 0;
      tipped = !onTarget(this, s === 0 ? 1 : 0);
      if (!tipped) {
        b.vel.x = vx0;
        b.vel.y = vy0;
        b.vel.z = vz0;
      }
    }
    if (!tipped) {
      // Parry away from goal: out to the side, and now and then back into the middle (a rebound).
      b.vel.x = Math.abs(b.vel.x) * 0.25 * ad + ad * 2.5;
      const spill = this.rng.chance(0.5);
      b.vel.z = b.vel.z * (spill ? 0.15 : 0.3) + (Math.sign(b.pos.z - k.pos.z) || (this.rng.chance(0.5) ? 1 : -1)) * (spill ? 1 + this.rng.next() * 2.5 : 3 + this.rng.next() * 5);
      // (A spill back into the middle is palmed down, a rebound at someone's feet; pushed out wide, it's up.)
      b.vel.y = spill ? PARRY_SPILL_VY + this.rng.next() * 1.5 : 2 + this.rng.next() * 3.5;
      b.spin.x = b.spin.y = b.spin.z = 0;
    }
    b.lastTouch = k.idx;
    b.lastTouchSide = s;
    k.kickCooldown = 0.6;
    this.passTarget = -1;
    if (onFrame) {
      this.stats.saves[s]++;
      this.events.push({ type: 'save', keeper: k.idx, caught: false });
    }
  }

  private catchBall(k: Player, save: boolean, emit = true): void {
    this.offsideTouch(k);
    const b = this.ball;
    k.claiming = false;
    b.owner = k.idx;
    b.held = true;
    b.vel.x = b.vel.y = b.vel.z = 0;
    b.lastTouch = k.idx;
    b.lastTouchSide = k.side;
    this.passTarget = -1;
    this.possessionSide = k.side;
    if (k.state !== 'dive') k.setState('hold');
    // A catch happens after the frame's usual held-ball update. Secure it immediately so neither the
    // keeper nor the ball can spend the catch frame behind the goal line.
    this.keeperHeldT = 0;
    this.keepHeldBall();
    this.keeperHoldTime = KEEPER_HOLD_MIN + this.rng.next() * KEEPER_HOLD_SPAN;
    if (save) this.stats.saves[k.side]++;
    if (emit) this.events.push({ type: 'save', keeper: k.idx, caught: true });
  }

  /**
   * `p` goes to ground. The human's man slides long, fast and forgivingly (dribble.ts HUMAN_SLIDE_*: a foul only
   * through the back of the carrier, or when it misses the ball and takes him); an AI slide is shorter and its
   * timing rides on his defending.
   */
  startSlide(p: Player): void {
    if (p.state !== 'move' || p.isKeeper || p.sentOff) return;
    if (this.cfg.mode === 'blitz' && blitzNoSlide(this, p)) return;
    const human = this.isHumanControlled(p);
    // How well-timed is it? Going through the back of a carrier (or a poor tackler lunging) often
    // takes the man as well as the ball: that's a foul even if the ball is won.
    const b = this.ball;
    let pFoul = human ? humanSlideFoul(0) : 0.12;
    if (b.owner >= 0 && this.players[b.owner].side !== p.side) {
      const c = this.players[b.owner];
      const tx = p.pos.x - c.pos.x;
      const tz = p.pos.z - c.pos.z;
      const tl = Math.hypot(tx, tz) || 1;
      const behind = clamp(-(Math.cos(c.facing) * tx + Math.sin(c.facing) * tz) / tl, 0, 1);
      const def = p.stat.defending / 100;
      pFoul = human ? humanSlideFoul(behind) : clamp(0.03 + behind * 0.14 + (0.75 - def) * 0.2 + (c.speed() > 6 ? 0.03 : 0), 0.02, 0.4) * AI_FOUL_K;
    }
    p.setState('slide');
    p.longSlide = human;
    const sp = human ? Math.max(p.speed(), HUMAN_SLIDE_MIN) + HUMAN_SLIDE_BOOST : Math.max(p.speed(), 5) + 2.2;
    p.vel.x = Math.cos(p.facing) * sp;
    p.vel.z = Math.sin(p.facing) * sp;
    p.slideHit = false;
    p.slideFoul = this.rng.chance(pFoul * this.foulScale);
    p.tackleCooldown = 1.2;
    p.order = null;
    this.events.push({ type: 'tackle', by: p.idx, won: false, slide: true });
  }

  private checkSlides(): void {
    const b = this.ball;
    for (const p of this.players) {
      // (The human's slide that has run its time without the ball: MISTIMED, once.)
      if (p.state === 'slide' && p.longSlide && !p.slideHit && p.stateT > HUMAN_SLIDE_T && this.human[p.side] && !p.sentOff) {
        p.slideHit = true;
        this.events.push({ type: 'tackleCue', by: p.idx, cue: 'mistimed' });
      }
      if (p.state !== 'slide' || p.stateT > (p.longSlide ? HUMAN_SLIDE_T : 0.5) || p.sentOff) continue;
      const tipX = p.pos.x + Math.cos(p.facing) * 0.75;
      const tipZ = p.pos.z + Math.sin(p.facing) * 0.75;
      // (The human's slide: anywhere near the line from his body to his boot.)
      const onIt = p.longSlide
        ? b.pos.y < 0.9 && pointSegDist(b.pos.x, b.pos.z, p.pos.x, p.pos.z, tipX, tipZ).d < HUMAN_SLIDE_REACH
        : b.pos.y < 0.7 && dist2(tipX, tipZ, b.pos.x, b.pos.z) < 0.85;
      if (!p.slideHit && !b.held && b.owner !== p.idx && onIt) {
        if (b.owner < 0 && this.offsideTouch(p)) return;
        const prev = b.owner;
        const c = prev >= 0 ? this.players[prev] : null;
        // (A carrier winding up a shot or pass counts: scything him down mid-strike is a foul too.)
        const standing = c && (c.state === 'move' || c.state === 'kick');
        if (c && standing && c.side !== p.side && p.slideFoul && dist2(c.pos.x, c.pos.z, p.pos.x, p.pos.z) < 2) {
          c.order = null;
          // Mistimed: got the ball, but took the man with it.
          p.slideHit = true;
          c.setState('fallen');
          this.foul(p, c);
          return;
        }
        b.owner = -1;
        // (The human's long slide takes it rather than hoofing it: it runs on a few metres.)
        const sp = p.longSlide ? 3 + this.rng.next() * 2.5 : 6 + this.rng.next() * 3;
        b.vel.x = Math.cos(p.facing) * sp + this.rng.gauss() * 1.5;
        b.vel.z = Math.sin(p.facing) * sp + this.rng.gauss() * 1.5;
        b.vel.y = 0.8;
        // Sliding in by the touchline often puts it out for a throw...
        const wz = Math.abs(b.pos.z) - (HALF_W - WING_TOUCH);
        if (wz > 0 && this.rng.chance(WING_POKE_TOUCH * clamp(wz / 5, 0.35, 1))) {
          b.vel.z = Math.sign(b.pos.z) * (7 + this.rng.next() * 4);
          b.vel.x *= 0.5;
        }
        // ... and by our own byline, usually behind.
        const gxOwn = -this.attackDir(p.side) * HALF_L;
        if (Math.abs(b.pos.x - gxOwn) < 13 && Math.abs(b.pos.z) > GOAL_W / 2 + 2 && this.rng.chance(0.5)) {
          b.vel.x = Math.sign(gxOwn - b.pos.x) * (5 + this.rng.next() * 3);
          b.vel.z = Math.sign(b.pos.z) * (1 + this.rng.next() * 3);
        }
        b.lastTouch = p.idx;
        b.lastTouchSide = p.side;
        p.slideHit = true;
        this.passTarget = -1;
        if (prev >= 0) {
          const c = this.players[prev];
          c.kickCooldown = 0.5;
          if (c.side !== p.side && dist2(c.pos.x, c.pos.z, p.pos.x, p.pos.z) < 1.5) c.setState('fallen');
          else c.stumbleT = Math.max(c.stumbleT, STUMBLE_LOST);
        }
        this.stats.tackles[p.side]++;
        this.events.push({ type: 'tackle', by: p.idx, won: true, slide: true });
        if (p.longSlide && this.human[p.side]) this.events.push({ type: 'tackleCue', by: p.idx, cue: 'won' });
        continue;
      }
      if (p.slideHit) continue;
      for (const c of this.players) {
        if (c.side === p.side || (c.state !== 'move' && c.state !== 'kick') || c.sentOff) continue;
        if (dist2(tipX, tipZ, c.pos.x, c.pos.z) < 0.55) {
          c.order = null;
          c.setState('fallen');
          p.slideHit = true;
          const hadBall = b.owner === c.idx || dist2(c.pos.x, c.pos.z, b.pos.x, b.pos.z) < 1.5;
          if (hadBall) {
            this.foul(p, c);
            return;
          }
          break;
        }
      }
    }
  }

  private foul(by: Player, on: Player): void {
    this.stats.fouls[by.side]++;
    const inBox = inOwnBox(this, by.side, on.pos.x, on.pos.z);
    this.events.push({ type: 'foul', by: by.idx, on: on.idx, penalty: inBox });
    const reckless = by.state === 'slide';
    // In their attacking half (outside the box) the referee waits a moment: if the fouled side
    // keeps the ball, he plays advantage (see updateAdvantage).
    if (!inBox && this.phase === 'play' && !this.adv && on.pos.x * this.attackDir(on.side) > 0) {
      this.adv = { by: by.idx, on: on.idx, side: on.side, t: 0, x: on.pos.x, z: on.pos.z, reckless, kick: this.kickId };
      return;
    }
    this.book(by, reckless, inBox);
    if (inBox) {
      const ad = this.attackDir(on.side);
      this.goOut('penalty', on.side, ad * (HALF_L - PEN_SPOT), 0);
    } else {
      this.goOut('freekick', on.side, clamp(on.pos.x, -HALF_L + 1, HALF_L - 1), clamp(on.pos.z, -HALF_W + 1, HALF_W - 1));
    }
  }

  /**
   * The card (if any) for a foul. Reckless slides get booked more often than clumsy standing fouls.
   * Keepers are never carded (so nobody ever has to go in goal); a second yellow is a red.
   */
  private book(by: Player, reckless: boolean, inBox: boolean): void {
    if (by.isKeeper || by.sentOff || !this.rng.chance(reckless ? 0.5 : inBox ? 0.35 : 0.12)) return;
    if (this.booked.has(by.idx)) {
      this.events.push({ type: 'card', player: by.idx, color: 'red', second: true });
      this.sendOff(by);
    } else {
      this.booked.add(by.idx);
      this.events.push({ type: 'card', player: by.idx, color: 'yellow' });
    }
  }

  /**
   * A foul the referee is holding: the fouled side having the ball (at feet, or playing it on) is
   * advantage; the other side getting it, or ADVANTAGE_WINDOW passing without it, brings it back.
   */
  private updateAdvantage(dt: number): void {
    const a = this.adv;
    if (!a) return;
    a.t += dt;
    const b = this.ball;
    // (The man who was brought down getting up and carrying on himself isn't an advantage: that's
    // the free kick he was fouled for.)
    const holder = b.owner >= 0 && b.owner !== a.on ? this.players[b.owner].side : -1;
    const struck = this.kickId !== a.kick && this.ball.lastTouch !== a.on ? this.kickSide : -1;
    if (holder === a.side || struck === a.side) this.grantAdvantage();
    else if (holder >= 0 || struck >= 0 || a.t > ADVANTAGE_WINDOW) this.whistleBack();
  }

  /** Play on: the booking (if any) is shown straight away. */
  private grantAdvantage(): void {
    const a = this.adv;
    if (!a) return;
    this.adv = null;
    this.events.push({ type: 'advantage', side: a.side });
    this.book(this.players[a.by], a.reckless, false);
  }

  /** No advantage after all: back for the free kick where the foul was. */
  private whistleBack(): void {
    const a = this.adv;
    if (!a) return;
    this.adv = null;
    this.book(this.players[a.by], a.reckless, false);
    this.goOut('freekick', a.side, clamp(a.x, -HALF_L + 1, HALF_L - 1), clamp(a.z, -HALF_W + 1, HALF_W - 1));
  }

  /**
   * `p` is touching the ball. If a pass is being watched for offside, this was the first touch
   * since it was played: a teammate who was offside when it was played means the flag goes up
   * (returns true; the ball is dead); anyone else just clears the watch.
   */
  private offsideTouch(p: Player): boolean {
    const w = this.offWatch;
    if (!w || this.phase !== 'play') return false;
    this.offWatch = null;
    if (!this.offside || p.side !== w.side || !w.players.includes(p.idx)) return false;
    this.stats.offsides[p.side]++;
    this.events.push({ type: 'offside', side: p.side, player: p.idx });
    p.order = null;
    // Indirect free kick to the defenders where he was.
    this.goOut('freekick', otherSide(p.side), clamp(p.pos.x, -HALF_L + 1, HALF_L - 1), clamp(p.pos.z, -HALF_W + 1, HALF_W - 1), true);
    return true;
  }

  /** Red card: off the pitch by the dugout for the rest of the match; the team plays on a man down. */
  sendOff(p: Player): void {
    if (p.sentOff) return;
    p.sentOff = true;
    p.order = null;
    p.running = false;
    p.claiming = false;
    p.commitT = 0;
    p.jockeyT = 0;
    if (this.ball.owner === p.idx) {
      this.ball.owner = -1;
      this.ball.held = false;
    }
    if (this.passTarget === p.idx) this.passTarget = -1;
    // He walks off to stand beside our dugout (home at -x, away at +x), a yard apart if there's
    // already someone there; nobody plays through him on the way (all loops skip the sent off).
    const n = this.bySide[p.side].filter((q) => q.sentOff).length;
    const sx = p.side === 0 ? -1 : 1;
    this.walkOff.set(p.idx, { x: sx * (13.4 + (n - 1) * 1.2), z: HALF_W + 2, t: 0 });
    p.vel.x = p.vel.z = 0;
    p.y = p.vy = 0;
    p.headerT = 0;
    p.kickT = 0;
    p.setState('dejected');
    for (const s of [0, 1] as Side[]) {
      const br = this.brains[s];
      br.spFor = null; // any set-piece shape has to be re-drawn without him
      if (br.presser === p.idx) br.presser = -1;
      if (br.cover === p.idx) br.cover = -1;
      if (br.chaser === p.idx) br.chaser = -1;
      if (br.trap === p.idx) br.trap = -1;
      br.think = 0;
    }
    if (this.isHumanControlled(p)) {
      this.ctl[p.side].active = this.nearestTo(p.side, this.ball.pos.x, this.ball.pos.z, true);
    }
  }

  /** Sent-off players still walking to the dugout: where to, and for how long they've walked. */
  private walkOff = new Map<number, { x: number; z: number; t: number }>();

  /**
   * A sent-off player trudges to the dugout (head down, not controllable), then stands there
   * watching. Still stepped so animation time runs.
   */
  private parkSentOff(p: Player, dt: number): void {
    p.order = null;
    p.sprint = false;
    p.running = false;
    if (p.state !== 'dejected') p.setState('dejected');
    const w = this.walkOff.get(p.idx);
    if (w) {
      w.t += dt;
      const dx = w.x - p.pos.x;
      const dz = w.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3 || w.t > WALK_OFF_MAX) {
        // There (or, on a long walk, out of shot by now): stand by the dugout.
        p.pos.x = w.x;
        p.pos.z = w.z;
        p.vel.x = p.vel.z = 0;
        p.facing = -Math.PI / 2;
        this.walkOff.delete(p.idx);
      } else {
        const f = WALK_OFF_SPEED / p.jogPace();
        p.wantX = (dx / d) * f;
        p.wantZ = (dz / d) * f;
        p.faceTarget = null;
        p.step(dt, false);
        return;
      }
    }
    p.wantX = p.wantZ = 0;
    p.faceTarget = -Math.PI / 2;
    p.step(dt, false);
  }

  /**
   * A standing tackle by `p` on carrier `c`. `assisted`: the human's TACKLE tap / PRESS steal (dribble.ts): a
   * longer lunge (STAND_REACH), its own success (standingTackleChance: high from the front or side, lower
   * from behind) and foul (standingFoulChance: rare from the front) odds, a lighter penalty for missing.
   * Tackles on the human's carrier go through carrierGuard (difficulty, his dribbling, shielding, a skill's
   * protection window). `told` (0: not one): the challenge a tell led into, at the human's man, which comes off
   * `told` of the time whatever the dice above say (dribble.ts toldTackleChance: a tell is a promise).
   */
  tryTackle(p: Player, c: Player, aggression: number, assisted = false, lunge = true, told = 0): void {
    if (p.tackleCooldown > 0 || p.state !== 'move' || p.sentOff || c.sentOff) return;
    p.tackleCooldown = 0.55;
    const b = this.ball;
    // (Never out of a keeper's hands.)
    if (b.owner !== c.idx || b.held) return;
    if (dist2(p.footX(), p.footZ(), b.pos.x, b.pos.z) > (assisted ? STAND_REACH : told > 0 ? TOLD_REACH : 1.15)) return;
    if (this.cfg.mode === 'blitz' && blitzTackle(this, p, c)) return;
    const def = p.stat.defending / 100;
    const drib = c.stat.dribbling / 100;
    const tb = Math.atan2(b.pos.z - p.pos.z, b.pos.x - p.pos.x);
    const facing = (Math.cos(tb - p.facing) + 1) / 2;
    // The carrier's body between tackler and ball (shielding) makes it harder and riskier.
    const bx = b.pos.x - c.pos.x;
    const bz = b.pos.z - c.pos.z;
    const tx = p.pos.x - c.pos.x;
    const tz = p.pos.z - c.pos.z;
    const bl = Math.hypot(bx, bz) || 1;
    const tl = Math.hypot(tx, tz) || 1;
    const shielded = clamp((-(bx * tx + bz * tz) / (bl * tl) - 0.1) / 0.7, 0, 1);
    // Coming from behind: the carrier is facing away from the tackler.
    const behind = clamp(-(Math.cos(c.facing) * tx + Math.sin(c.facing) * tz) / tl, 0, 1);
    const skill = this.isHumanControlled(p) ? 2.6 : this.aiSkill(p.side);
    let chance: number;
    let idleBall = false;
    if (assisted) chance = standingTackleChance(this, p, c, behind, shielded, bl > 0.9) * aggression;
    else {
      let control = clamp(0.42 + (def - drib) * 0.6 + (c.sprint ? 0.06 : 0), 0.12, 0.75);
      const brain = this.brains[p.side];
      const pad = this.ctl[c.side].prev;
      const idle = this.isHumanControlled(c) && !this.isHumanControlled(p) && c.speed() < 0.6 && c.protectT <= 0 &&
        brain.stallBy === c.idx && this.clock - brain.stallSince >= STALL_S && Math.hypot(pad.mx, pad.mz) < 0.25 &&
        !pad.skill && !pad.shoot && !pad.pass && !pad.through && this.ctl[c.side].skill.move === null;
      // Once he gets round an unattended player's body, even a weak defender can jab a ball left still on
      // his foot. Moving dribblers keep their stat advantage; a rear tackle still has its normal risk.
      idleBall = idle && (bx * tx + bz * tz) / (bl * tl) > 0.35;
      if (idleBall) control = Math.max(control, 0.5);
      chance = control * (0.6 + 0.4 * facing) * aggression;
      chance *= (1 - shielded * 0.4) * (0.84 + skill * 0.06);
      if (this.isHumanControlled(p)) chance *= 1.2;
      chance *= TACKLE_WIN;
    }
    chance *= carrierGuard(this, p, c);
    // (Dynamic difficulty: the AI's tackle on the human's carrier is that much less sure.)
    if (this.isHumanControlled(c) && !idleBall) chance *= 1 - DDA_TACKLE * this.assistEase(p.side);
    // (Out of a tell he ignored: the promised challenge, with its own odds and the ease already in them.)
    if (told > 0 && !assisted) chance = told;
    if (this.rng.chance(chance)) {
      this.stats.tackles[p.side]++;
      this.events.push({ type: 'tackle', by: p.idx, won: true, slide: false });
      if (assisted && this.isHumanControlled(p)) this.events.push({ type: 'tackleCue', by: p.idx, cue: 'won' });
      c.kickCooldown = 0.45;
      c.stumbleT = Math.max(c.stumbleT, STUMBLE_LOST);
      // The human's man who has just had it taken off him is beaten for a moment, as an AI man he beats is
      // (beatDefender's 0.6 s): he can't jab it straight back off the winner's first touch. (Two in five of the AI's
      // spells against the casual bot ended within a second, to the man it had just tackled.)
      // (And the AI man the human has just robbed, the same: with the ball in his reach he would go straight back in
      // for it, ai.ts inReach, before the winner had taken a touch.)
      if (this.isHumanControlled(c) !== this.isHumanControlled(p)) {
        c.tackleCooldown = Math.max(c.tackleCooldown, LOST_LOCK);
        c.robbedT = LOST_LOCK;
      }
      this.poke(p, b.pos.x, b.pos.z);
      // A deliberate human standing tackle hooks the ball into his control. A successful input used to
      // scatter it at random after saying WON, so the carrier could collect it back before our jab ended.
      // Automatic pressure and AI pokes still sometimes knock it loose or into touch; slides remain clears.
      const controlledWin = assisted && lunge && this.isHumanControlled(p);
      // On the flank an automatic poke often just knocks it into touch (the nearer the line, the likelier).
      const wz = Math.abs(c.pos.z) - (HALF_W - WING_TOUCH);
      const touch = !controlledWin && wz > 0 && this.rng.chance(WING_POKE_TOUCH * clamp(wz / 5, 0.35, 1));
      if (controlledWin || (!touch && this.rng.chance(told > 0 ? TOLD_CLEAN : (assisted ? ASSISTED_CLEAN : 0.35) + def * 0.3))) {
        // Clean: the tackler comes away with it.
        p.kickCooldown = 0;
        b.vel.x = p.vel.x;
        b.vel.z = p.vel.z;
        this.takePossession(p);
        return;
      }
      b.owner = -1;
      const dx = b.pos.x - c.pos.x;
      const dz = b.pos.z - c.pos.z;
      const dl = Math.hypot(dx, dz) || 1;
      const sp = 3 + this.rng.next() * 4;
      // (The promised challenge that doesn't come away with it knocks it on THROUGH him, the way the lunge was going:
      // half of it used to go the way the ball lay off his foot, which is his run, and a sprinting carrier ran on to
      // his own lost ball.)
      const own = told > 0 ? 0 : 0.5;
      b.vel.x = ((dx / dl) * own + Math.cos(p.facing) * (1 - own)) * sp + this.rng.gauss();
      b.vel.z = ((dz / dl) * own + Math.sin(p.facing) * (1 - own)) * sp + this.rng.gauss();
      if (touch) {
        b.vel.z = Math.sign(c.pos.z) * (7 + this.rng.next() * 4);
        b.vel.x *= 0.5;
        b.vel.y = 0.8 + this.rng.next() * 1.4;
      }
      // By our own byline, behind.
      const gxOwn = -this.attackDir(p.side) * HALF_L;
      if (Math.abs(c.pos.x - gxOwn) < 13 && Math.abs(c.pos.z) > GOAL_W / 2 + 2 && this.rng.chance(0.45)) {
        b.vel.x = Math.sign(gxOwn - c.pos.x) * (4 + this.rng.next() * 4) + b.vel.x * 0.3;
      }
      b.lastTouch = p.idx;
      b.lastTouchSide = p.side;
      p.kickCooldown = 0.12;
      this.passTarget = -1;
    } else {
      // (A tackle he went in for shows even when it misses: the boot goes in and he plants, readable from the
      // stands. Not an automatic one, a PRESS steal or a bump into the carrier: `lunge` false.)
      if (lunge) this.poke(p, b.pos.x, b.pos.z);
      // (The human's miss costs him little: he can go again in MISS_COOLDOWN s, with most of his pace.)
      p.tackleCooldown = assisted ? MISS_COOLDOWN : 1.1;
      p.vel.x *= assisted ? MISS_PACE : 0.35;
      p.vel.z *= assisted ? MISS_PACE : 0.35;
      // He rode it, but it knocked him off his stride.
      c.stumbleT = Math.max(c.stumbleT, STUMBLE_BUMP);
      this.events.push({ type: 'tackle', by: p.idx, won: false, slide: false });
      if (assisted && lunge && this.isHumanControlled(p)) this.events.push({ type: 'tackleCue', by: p.idx, cue: missCue(behind) });
      // Mistimed: clipping the carrier from behind or through their back is a foul.
      const inBox = inOwnBox(this, p.side, c.pos.x, c.pos.z);
      const base = assisted ? standingFoulChance(behind, shielded) : (0.042 + behind * 0.18 + shielded * 0.1 + (c.speed() > 5 ? 0.04 : 0)) * AI_FOUL_K;
      const pFoul = base * (inBox ? 0.9 : 1) * this.foulScale;
      if (this.rng.chance(pFoul)) {
        c.setState('fallen');
        this.foul(p, c);
      }
    }
  }

  /**
   * A standing tackle (won or missed) shows as a jab of the boot: the kick animation (Player.poke) plays for
   * POKE_T s without any strike being ordered, the foot planted (his run cut to POKE_PLANT of its pace), and
   * he's back on the move straight after (the player can still chain a pass straight out of a won one).
   * (Round 9: the human's poke used to be cut to ~0.08 s by his quick recovery, so a standing tackle showed
   * nothing at all: "no animation for standing tackle whatsoever".)
   */
  private poke(p: Player, bx: number, bz: number): void {
    p.facing = Math.atan2(bz - p.pos.z, bx - p.pos.x);
    const side = -Math.sin(p.facing) * (bx - p.pos.x) + Math.cos(p.facing) * (bz - p.pos.z);
    p.setState('kick');
    p.poke = true;
    p.quickRecovery = false;
    p.order = null;
    p.stateT = 0.34 - POKE_T; // the kick state lasts 0.34 s: this leaves a POKE_T jab
    p.kickT = 0.28;
    p.kickLeg = side >= 0 ? 1 : -1;
    p.vel.x *= POKE_PLANT;
    p.vel.z *= POKE_PLANT;
  }

  /** `p` has wrong-footed `o` with a feint / change of pace. */
  beatDefender(p: Player, o: Player): void {
    o.slowT = this.isHumanControlled(o) ? vsHuman(this.aiSkill(p.side)).beaten : 0.7;
    o.commitT = 0;
    o.jockeyT = 0;
    // The human's own man keeps his tackle: a take-on used to lock his TACKLE press out for 0.6 s on the very
    // frame he pressed it (the render still lunged, so he saw a whiff he never had a chance in).
    o.tackleCooldown = Math.max(o.tackleCooldown, this.isHumanControlled(o) ? 0.15 : 0.6);
    this.events.push({ type: 'beat', by: p.idx, on: o.idx });
  }

  /** Is the ball in flight from a shot struck straight from a direct free kick? */
  freeKickShot(): boolean {
    return this.fkShotKick === this.shotKick && this.shotKick === this.kickId && this.shotClock < 2;
  }

  /**
   * Where `t`'s facing (the set-piece aim arrow) meets the goal line he attacks, or null when he's
   * facing away from it.
   */
  aimOnGoalLine(t: Player): number | null {
    const ad = this.attackDir(t.side);
    const fx = Math.cos(t.facing);
    const fz = Math.sin(t.facing);
    if (fx * ad < 0.15) return null;
    return this.ball.pos.z + (fz * (ad * HALF_L - this.ball.pos.x)) / fx;
  }


  /** The human's player tackles automatically when they run into the carrier. */
  private autoTackle(): void {
    if (this.h.active < 0) return;
    const p = this.players[this.h.active];
    const b = this.ball;
    if (b.owner < 0 || b.held || p.sentOff) return;
    const c = this.players[b.owner];
    if (c.side === p.side || tackleClosing(this, this.h.side)) return; // (a TACKLE tap closing in makes its own challenge)
    // A bump tackle follows a player closing the carrier or actively holding PRESS. Standing over a ball
    // just lost must not tackle it straight back in the very same step, before the winner can take a touch.
    if (p.kickCooldown > 0 || p.stumbleT > 0) return;
    // Challenge the ball he is running towards, including a touch exposed past the carrier's body. Using
    // the carrier's centre rejects that real approach as soon as the two runners draw level or pass.
    const closing = p.vel.x * (b.pos.x - p.pos.x) + p.vel.z * (b.pos.z - p.pos.z);
    if (!this.h.pressing && (Math.hypot(this.h.prev.mx, this.h.prev.mz) < 0.25 || p.speed() < 1.2 || closing <= 0.1)) return;
    // (The assisted standing tackle, less sure than one he went in for, by difficulty: dribble.ts vsHuman.auto.
    // A bump he didn't ask for shouldn't leave him stranded or give away a free kick.)
    if (dist2(p.footX(), p.footZ(), b.pos.x, b.pos.z) < 1.0) this.tryTackle(p, c, vsHuman(this.aiSkill(c.side)).auto, true, false);
  }

  // ---------------------------------------------------------------- penalty shootout

  private startShootout(): void {
    const first = (this.rng.chance(0.5) ? 0 : 1) as Side;
    this.shootout = {
      kicks: [[], []],
      turn: first,
      winner: -1,
      first,
      goal: this.rng.chance(0.5) ? 1 : -1,
      order: [takerOrder(this.bySide[0].filter((p) => !p.sentOff)), takerOrder(this.bySide[1].filter((p) => !p.sentOff))],
      stage: 'intro',
      t: 0,
      taker: -1,
      keeper: -1,
      aimZ: 0,
      aimH: PEN_AIM_H0,
      stick: { x: 0, z: 0 },
      pen: null,
      dive: null,
      post: false,
      last: null,
    };
    this.soStats = structuredClone(this.stats);
    this.phase = 'shootout';
    this.phaseT = 0;
    this.setupShootoutKick();
    this.shootout.stage = 'intro';
  }

  /** Next taker on the spot, keeper on the line, everyone else lined up on halfway. */
  private setupShootoutKick(): void {
    const s = this.shootout!;
    const side = nextTurn(s.kicks, s.first);
    const def = (side === 0 ? 1 : 0) as Side;
    s.turn = side;
    const g = s.goal;
    const order = s.order[side];
    const taker = this.players[order[s.kicks[side].length % order.length]];
    const k = this.bySide[def][0];
    s.taker = taker.idx;
    s.keeper = k.idx;
    s.stage = 'aim';
    s.t = 0;
    s.pen = null;
    s.dive = null;
    s.post = false;
    s.aimZ = 0;
    s.aimH = PEN_AIM_H0;
    const spotX = g * (HALF_L - PEN_SPOT);
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.setState('move');
      p.order = null;
      p.vel.x = p.vel.z = 0;
      p.wantX = p.wantZ = 0;
      p.sprint = false;
      p.running = false;
      p.faceTarget = null;
      p.claiming = false;
      p.y = 0;
      p.vy = 0;
      p.kickT = 0;
      p.kickCooldown = 0;
      if (p === taker) {
        p.pos.x = spotX - g * 0.62;
        p.pos.z = 0;
        p.facing = g > 0 ? 0 : Math.PI;
      } else if (p === k) {
        p.pos.x = g * (HALF_L - 0.3);
        p.pos.z = 0;
        p.facing = g > 0 ? Math.PI : 0;
      } else {
        const q = lineupSpot(p, g);
        p.pos.x = q.x;
        p.pos.z = q.z;
        p.facing = q.facing;
      }
    }
    this.ball.reset(spotX, 0);
    this.ball.owner = taker.idx;
    this.ball.lastTouch = taker.idx;
    this.ball.lastTouchSide = side;
    this.passTarget = -1;
    this.shotClock = 99;
    this.restart = { kind: 'penalty', side, x: spotX, z: 0, taker: taker.idx, wait: 1.1 + this.rng.next() * 0.7 };
    this.stepIn = -1;
    this.runUpFoot = this.rng.chance(0.8) ? 1 : -1;
    this.holdDeadBall();
    if (this.human[side]) this.ctl[side].active = taker.idx;
    if (this.human[def]) this.ctl[def].active = k.idx;
  }

  /** Only the taker, the keeper and the ball are simulated; the line-up just waits. */
  private stepShootout(dt: number, pads: readonly [Pad, Pad]): void {
    const s = this.shootout!;
    s.t += dt;
    if (s.stage === 'intro' && s.t >= INTRO_BEAT) {
      s.stage = 'aim';
      s.t = 0;
      this.events.push({ type: 'whistle', kind: 'short' });
    }
    if (s.stage === 'result' && s.t >= RESULT_BEAT) {
      if (s.winner >= 0) this.finishShootout();
      else {
        this.setupShootoutKick();
        this.events.push({ type: 'whistle', kind: 'short' });
      }
      return;
    }
    const taker = this.players[s.taker];
    const k = this.players[s.keeper];
    for (const side of SIDES) {
      if (!this.human[side]) continue;
      this.h = this.ctl[side];
      this.applyHuman(dt, pads[side], side);
    }
    if (s.stage === 'aim') {
      // AI takers step up after a breath; a human who never shoots gets the kick taken for them.
      const wait = this.human[s.turn] ? HUMAN_WINDOW : this.restart?.wait ?? 1.4;
      // (Out of time, his kick goes at his aim, at the power he has on: humanPenaltyAim.)
      if (!taker.order && s.t > wait) this.shootoutKick(taker, this.human[s.turn] ? this.humanPenaltyAim(s.turn) : aiPenaltyAim(this.rng));
      k.wantX = k.wantZ = 0;
      k.faceTarget = Math.atan2(this.ball.pos.z - k.pos.z, this.ball.pos.x - k.pos.x);
    } else if (s.stage === 'flight' && s.dive && s.t >= s.dive.at && k.state === 'move') {
      const d = s.dive;
      s.dive = null;
      this.commitDive(k, d);
    }
    this.resolveOrders(dt);
    taker.step(dt, this.ball.owner === taker.idx);
    k.step(dt, false);
    this.holdDeadBall();
    this.keepHeldBall();
    this.dribbleControl();
    this.hits.length = 0;
    this.ballPrev.x = this.ball.pos.x;
    this.ballPrev.y = this.ball.pos.y;
    this.ballPrev.z = this.ball.pos.z;
    this.ball.step(dt, this.hits);
    for (const h of this.hits) {
      if (h.kind === 'post') {
        if (s.stage === 'flight') s.post = true;
        this.events.push({ type: 'post', x: h.x, y: h.y, z: h.z, speed: h.speed });
      } else if (h.kind === 'bounce') this.events.push({ type: 'bounce', speed: h.speed });
      else this.events.push({ type: 'net', x: h.x, y: h.y, z: h.z, speed: h.speed });
    }
    if (s.stage === 'flight') {
      this.checkKeeperHands();
      this.judgeKick();
    }
    this.shotClock += dt;
    this.sinceKick += dt;
  }

  /**
   * The human's penalty aim for this frame (in the match or the shootout), on the goal line at x = `gx`: the
   * keys / stick move it (steerPenAim) until `locked` (SHOOT let go, stepping in); a new kick starts it in the
   * middle. Published as his `penAim` for the render. (this.h: the human taking it.)
   */
  private steerPenalty(pad: Pad, dt: number, gx: number, locked: boolean): PenAimState {
    const h = this.h;
    if (h.penSteerOf !== this.restart) {
      h.penSteer = newPenAim();
      h.penSteerOf = this.restart;
      h.penStrike = null;
    }
    const a = h.penSteer;
    // (World z is across the goal at either end; up the goal is the way it's being taken.)
    if (!locked) steerPenAim(a, pad.mz, pad.mx * (Math.sign(gx) || 1), h.padDigital, dt);
    const o = h.penAimBuf;
    o.gx = gx;
    o.z = a.z;
    o.h = a.h;
    o.locked = locked;
    h.penAim = o;
    return a;
  }

  /**
   * The human's in-match penalty: aimed at a point on the goal line (steerPenalty), squared up to it, and let go
   * of SHOOT it's struck there at the power charged (penStrike: penaltyLaunch, as in a shootout). PASS / THROUGH
   * still roll it or chip it along the aim.
   */
  private penaltyInput(
    t: Player, pad: Pad, passP: boolean, throughR: boolean, throughHold: number, shootR: boolean, shootPower: number, dt: number,
  ): void {
    const gx = this.attackDir(t.side) * HALF_L;
    const b = this.ball.pos;
    const locked = !!t.order;
    const a = this.steerPenalty(pad, dt, gx, locked);
    const fx = gx - b.x;
    const fz = a.z - b.z;
    // (Square to the aim; left in the middle, the facing he was set up with.)
    if (!locked) t.facing = Math.abs(fz) > 1e-6 ? Math.atan2(fz, fx) : this.restartAim;
    if (locked || this.phaseT < HUMAN_RESTART_LOCK) return;
    if (shootR) {
      const o = this.order(t, 'shot', fx, fz, shootPower, -1, false);
      if (o) this.h.penStrike = { taker: t.idx, aim: { z: a.z, h: a.h, power: shootPower, placed: true } };
    } else if (passP) this.order(t, 'pass', fx, fz, 0.6, -1, false);
    else if (throughR) this.order(t, 'lob', fx, fz, clamp(throughHold / 0.8, 0.3, 1), -1, false);
  }

  /**
   * `side`'s human's kick when his time runs out without a strike: at his aim point (it starts in the middle), at
   * the power charged so far, or PEN_AUTO_POWER with SHOOT not held.
   */
  private humanPenaltyAim(side: Side): PenAim {
    const h = this.ctl[side];
    const a = h.penSteerOf === this.restart ? h.penSteer : newPenAim();
    const power = h.shootCharge > 0.04 ? clamp(h.shootCharge / SHOOT_BAR, 0.45, 1) : PEN_AUTO_POWER;
    return { z: a.z, h: a.h, power, placed: true };
  }

  /**
   * The human's in-match penalty, struck: the keeper picks his side as it's hit, as in a shootout (keeperGuess
   * with the tell of an aim left by a post, divePlan, commitDive), rather than reacting to its flight as in open
   * play. Staying up in the middle, he leaves it to his hands (the keeper brain takes over). AI takers' penalties
   * never come here, nor a keeper a human controls (online: his own stick dives him).
   */
  private penaltyKeeper(taker: Player): void {
    const k = this.keeperOf(taker.side === 0 ? 1 : 0);
    if (!k || k.sentOff || k.state !== 'move' || this.isHumanControlled(k)) return;
    const keeping = k.stat.keeping / 100;
    const pred = predictCrossing(this.ball, this.attackDir(taker.side) * HALF_L);
    // (The tell is the taker's own aim: his side's, from his pads, the same on both machines.)
    const tell = penaltyTell(this.ctl[taker.side].penSteer.dwell);
    const { dir, read } = keeperGuess(this.rng, keeping, this.keeperBonus(k.side), pred.z, tell);
    const plan = divePlan(dir, pred, this.rng);
    if (!plan) return;
    // (shootoutStrike's timing and miss: he leaves his line after his reaction, sharp when he read it, and knowing
    // the side isn't knowing the spot.)
    const reaction = clamp(0.13 - keeping * 0.06, 0.06, 0.13);
    const at = read ? reaction : Math.max(reaction, pred.t - 0.55);
    const miss = this.rng.gauss() * 0.35 * (1.2 - keeping);
    this.penDive = { k: k.idx, kick: this.kickId, d: { at, z: plan.z + miss, y: plan.y, arrive: pred.t, boost: read ? 3 : 0 } };
  }

  /**
   * The keeper's committed dive on the human's in-match penalty goes at its time (before the keeper brain runs
   * this step, so it is his guess, not a reaction to the flight); dropped once the kick is over or he's busy.
   */
  private stepPenDive(): void {
    const pd = this.penDive;
    if (!pd) return;
    const k = this.players[pd.k];
    if (this.phase !== 'play' || this.kickId !== pd.kick || k.state !== 'move' || this.ball.owner >= 0) {
      this.penDive = null;
      return;
    }
    if (this.sinceKick + 1e-9 < pd.d.at) return;
    this.penDive = null;
    this.commitDive(k, pd.d);
  }

  /**
   * Human taker aims at a point on the goal (steerPenalty) and shoots on release; the stick is also the keeper's
   * dive (the keeper's human's stick when both sides are human).
   */
  private shootoutInput(pad: Pad, shootR: boolean, shootPower: number, stickLen: number, side: Side, dt: number): void {
    const s = this.shootout;
    if (!s) return;
    const keeps = otherSide(s.turn);
    if (side === keeps || !this.human[keeps]) {
      s.stick.x = pad.mx;
      s.stick.z = pad.mz;
    }
    if (side !== s.turn || (s.stage !== 'aim' && s.stage !== 'intro')) return;
    const t = this.players[s.taker];
    this.h.active = t.idx;
    if (stickLen > 0.3) this.h.padDigital = pad.digital ?? isDigitalStick(pad.mx, pad.mz, s.goal > 0 ? 0 : Math.PI);
    else if (pad.digital !== undefined) this.h.padDigital = pad.digital;
    // It stays where it was left.
    const a = this.steerPenalty(pad, dt, s.goal * HALF_L, !!t.order);
    s.aimZ = a.z;
    s.aimH = a.h;
    if (s.stage !== 'aim' || s.t < 0.35 || t.order) return;
    if (shootR) this.shootoutKick(t, { z: a.z, h: a.h, power: shootPower, placed: true });
  }

  private shootoutKick(t: Player, aim: PenAim): void {
    const s = this.shootout!;
    s.pen = aim;
    t.facing = s.goal > 0 ? 0 : Math.PI;
    this.order(t, 'shot', s.goal, 0, aim.power, -1, false);
  }

  /** The ball is struck: the keeper commits (human stick, or the AI's read / guess). */
  private shootoutStrike(): void {
    const s = this.shootout!;
    s.stage = 'flight';
    s.t = 0;
    const k = this.players[s.keeper];
    const keeping = k.stat.keeping / 100;
    const pred = predictCrossing(this.ball, s.goal * HALF_L);
    const st = s.stick;
    const sl = Math.hypot(st.x, st.z);
    const human = this.human[k.side] && sl > 0.3;
    let dir: -1 | 0 | 1;
    let read = false;
    if (human) dir = Math.abs(st.z) / sl > 0.38 ? (st.z > 0 ? 1 : -1) : 0;
    else ({ dir, read } = keeperGuess(this.rng, keeping, this.keeperBonus(k.side), pred.z, this.human[s.turn] ? penaltyTell(this.ctl[s.turn].penSteer.dwell) : 0));
    const plan = divePlan(dir, pred, this.rng);
    if (!plan) {
      s.dive = null;
      return;
    }
    // Commit early, but leave the line late enough to still be in the air when the ball arrives;
    // a keeper who read the taker gets away sharp.
    const reaction = human ? 0.05 : clamp(0.13 - keeping * 0.06, 0.06, 0.13);
    const at = read ? reaction : Math.max(reaction, pred.t - 0.55);
    // Knowing the side isn't knowing the spot: by the keeper's own keeping, whoever picked the side. (The human's
    // dive used to miss by 0.35 m whoever was in goal, two or three times an AI keeper's: with the right side picked
    // he saved fewer than the AI's keeper did from the same guess.)
    const miss = this.rng.gauss() * 0.35 * (1.2 - keeping);
    s.dive = { at, z: plan.z + miss, y: plan.y, arrive: pred.t, boost: read ? 3 : 0 };
  }

  private commitDive(k: Player, d: KeeperDive): void {
    const lateral = d.z - k.pos.z;
    if (Math.abs(lateral) < 0.6) {
      // Down the middle: stand tall and let the hands do it (a hop for a high one).
      if (d.y > 1.9) {
        k.vy = 3.6;
        k.y = 0.01;
      }
      return;
    }
    const keeping = k.stat.keeping / 100;
    const tLeft = Math.max(0.12, d.arrive - d.at);
    const need = Math.max(0, Math.abs(lateral) - 0.85) / tLeft;
    const maxDive = 3.4 + keeping * 1.8 + this.keeperBonus(k.side) * 6 + d.boost;
    k.setState('dive');
    k.diveTravel = Infinity;
    k.vel.z = Math.sign(lateral) * clamp(need * 1.1, 3.2, maxDive);
    k.vel.x = this.attackDir(k.side) * 0.5;
    k.vy = clamp(Math.max(d.y * 2.5 - 0.3, 7.5 * tLeft), 1.5, 5.8);
    k.y = 0.01;
    k.diveDir = Math.sign(lateral) * (Math.cos(k.facing) >= 0 ? 1 : -1);
  }

  /** Settle the kick in flight: in, held, out, bounced back into play, or timed out. */
  private judgeKick(): void {
    const s = this.shootout!;
    const b = this.ball;
    const g = s.goal;
    const hw = GOAL_W / 2;
    const touched = b.lastTouch === s.keeper;
    const past = Math.abs(b.pos.x) > HALF_L + BALL_R && Math.sign(b.pos.x) === g;
    const missHow = (): KickHow =>
      touched ? 'saved' : s.post ? 'post' : Math.abs(b.pos.z) < hw + 0.3 && b.pos.y >= GOAL_H - BALL_R ? 'over' : 'wide';
    let how: KickHow | null = null;
    if (b.inGoal === g || (past && Math.abs(b.pos.z) < hw && b.pos.y < GOAL_H)) how = 'goal';
    else if (b.held) how = 'saved';
    else if (past || Math.abs(b.pos.z) > HALF_W) how = missHow();
    else if ((s.t > 0.15 && b.vel.x * g < -0.3) || s.t > KICK_TIMEOUT) how = missHow();
    if (how) this.endKick(how);
  }

  private endKick(how: KickHow): void {
    const s = this.shootout!;
    const side = s.turn;
    const scored = how === 'goal';
    s.kicks[side].push(scored);
    s.last = { side, taker: s.taker, scored, how };
    s.stage = 'result';
    s.t = 0;
    s.dive = null;
    s.winner = shootoutWinner(s.kicks);
    const taker = this.players[s.taker];
    const k = this.players[s.keeper];
    if (taker.state === 'move') {
      taker.setState(scored ? 'celebrate' : 'dejected');
      taker.celebrate = this.rng.int(4);
    }
    if (scored) {
      this.goalSide = side;
      if (k.state === 'move') k.setState('dejected');
    }
    this.events.push({ type: 'shootoutKick', side, taker: s.taker, scored });
    if (!scored) this.events.push({ type: 'ooh' });
  }

  private finishShootout(): void {
    const s = this.shootout!;
    if (this.soStats) this.stats = this.soStats;
    this.soStats = null;
    this.phase = 'fulltime';
    this.phaseT = 0;
    this.restart = null;
    for (const p of this.players) {
      p.order = null;
      p.wantX = p.wantZ = 0;
    }
    this.events.push({ type: 'whistle', kind: 'end' }, { type: 'fulltime' }, { type: 'shootoutEnd', winner: s.winner as Side });
    // The camera cuts on shootoutEnd, so the two groups are set apart here: the winners spread
    // round the hub on the camera side of halfway (they close in on it in shootoutParty), the losers
    // on a line across the far side, facing away (they trudge a few metres further).
    const winners = this.bySide[s.winner as Side].filter((p) => !p.sentOff);
    const losers = this.bySide[s.winner === 0 ? 1 : 0].filter((p) => !p.sentOff);
    this.partySpots.clear();
    winners.forEach((p, i) => {
      const a = (i / Math.max(1, winners.length)) * Math.PI * 2;
      this.placeFor(p, SO_HUB.x + Math.cos(a) * 6.5, SO_HUB.z + Math.sin(a) * 3.2, Math.atan2(-Math.sin(a), -Math.cos(a)));
      p.setState('celebrate');
      p.celebrate = 4 + this.rng.int(2);
    });
    losers.forEach((p, i) => {
      const x = losers.length > 1 ? -10 + (20 * i) / (losers.length - 1) : 0;
      const z = -10 + (this.rng.next() - 0.5) * 1.6;
      this.partySpots.set(p.idx, { x, z });
      this.placeFor(p, x * 0.9, z + 3, -Math.PI / 2);
      p.setState('dejected');
    });
  }

  /** Stand `p` at (x, z) facing `facing`, at rest. */
  private placeFor(p: Player, x: number, z: number, facing: number): void {
    p.pos.x = x;
    p.pos.z = z;
    p.vel.x = p.vel.z = 0;
    p.facing = facing;
    p.y = p.vy = 0;
    p.kickT = 0;
    p.headerT = 0;
  }

  /** Losing players' spots for the end of a shootout (far side of halfway, spread out). */
  private partySpots = new Map<number, { x: number; z: number }>();

  /** After the winning penalty: the winners pile up at the hub facing the camera, the losers trudge away. */
  private shootoutParty(dt: number): void {
    const s = this.shootout!;
    let i = 0;
    const n = this.bySide[s.winner as Side].filter((p) => !p.sentOff).length;
    for (const p of this.players) {
      if (p.sentOff) {
        this.parkSentOff(p, dt);
        continue;
      }
      p.faceTarget = null;
      if (p.side === s.winner && p.state === 'celebrate') {
        const a = (i++ / Math.max(1, n)) * Math.PI * 2;
        const tx = SO_HUB.x + Math.cos(a) * 2.2;
        const tz = SO_HUB.z + Math.sin(a) * 1.6;
        const dx = tx - p.pos.x;
        const dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        p.wantX = d > 0.6 ? dx / d : 0;
        p.wantZ = d > 0.6 ? dz / d : 0;
        p.sprint = d > 4;
        if (d <= 0.6) p.faceTarget = Math.PI / 2;
      } else if (p.side !== s.winner) {
        const w = this.partySpots.get(p.idx);
        const dx = w ? w.x - p.pos.x : 0;
        const dz = w ? w.z - p.pos.z : 0;
        const d = Math.hypot(dx, dz);
        p.wantX = d > 0.5 ? (dx / d) * 0.35 : 0;
        p.wantZ = d > 0.5 ? (dz / d) * 0.35 : 0;
        p.sprint = false;
        // Heads down, backs to the winners.
        p.faceTarget = -Math.PI / 2;
      } else {
        p.wantX = p.wantZ = 0;
        p.sprint = false;
      }
      p.step(dt, false);
    }
    this.separate();
  }

  drainEvents(): MatchEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
