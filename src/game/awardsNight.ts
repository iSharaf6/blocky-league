/**
 * AWARDS NIGHT (the owner picked it: "Awards night ceremony" and a season review): at the end of a Road to Glory
 * season, before the awards card, a short show on the pitch at night.
 *
 * - THE SEASON REVIEW (REVIEW_S, a tap skips it): the lens drifts over the lit stage while four cards come in: the
 *   final position (and the promotion or the drop), your top scorer, your biggest win, your league record.
 * - Then each award (AWARD_S each, building to PLAYER OF THE SEASON): the trophy rises on its pedestal under the
 *   spotlights, the winner walks out in his own club's kit to the mark, picks it up and lifts it, the confetti comes
 *   down and the crowd roars. His name plate says what he won ("GOLDEN BOOT", "9 MENSAH", "24 GOALS"); yours are lit.
 * - TAP or SPACE skips to the next, SKIP ALL (or Escape) goes straight to the card.
 *
 * Presentation only: it reads the season that has ended and changes nothing in it (no rule, reward or result). This
 * file is the running order, the clock and where everyone is at a moment, with no drawing in it, so the tests can
 * check it (render/awardsStage.ts draws it, ui/awardsNight.ts runs it).
 */
import { plainName } from '../core/displayName';
import { AWARD_NAMES, awardStat, type AwardKind, type SeasonAward } from '../meta/awards';
import { DIVISION_NAMES, YOU, leagueClubs, leagueTable, type CareerState } from '../meta/career';
import { seasonResults } from '../meta/board';
import { seasonTopScorer } from '../meta/life';

/** Seconds on the season review, and on each award. */
export const REVIEW_S = 6;
export const AWARD_S = 4.6;

/** The running order: the smaller prizes first, building to the big one. */
export const CEREMONY_ORDER: readonly AwardKind[] = ['young', 'glove', 'assists', 'boot', 'pots'];

export type Beat = { kind: 'review' } | { kind: 'award'; award: SeasonAward; i: number; n: number };

/** The show's beats: the review (when asked for), then every award in CEREMONY_ORDER (one of a kind each). */
export function nightBeats(awards: readonly SeasonAward[], review = true): Beat[] {
  const rank = (k: AwardKind): number => {
    const i = CEREMONY_ORDER.indexOf(k);
    return i < 0 ? CEREMONY_ORDER.length : i;
  };
  const list = awards.filter((a, i) => awards.findIndex((b) => b.kind === a.kind) === i).sort((a, b) => rank(a.kind) - rank(b.kind));
  const out: Beat[] = review ? [{ kind: 'review' }] : [];
  list.forEach((award, i) => out.push({ kind: 'award', award, i, n: list.length }));
  return out;
}

export function beatSeconds(b: Beat): number {
  return b.kind === 'review' ? REVIEW_S : AWARD_S;
}

/**
 * The show's clock: which beat is on and how far through it. tick() runs it on, next() is a tap (on to the next beat,
 * or the end after the last), skipAll() is SKIP ALL. Once done it stays done.
 */
export class NightClock {
  i = 0;
  t = 0;
  done: boolean;

  constructor(readonly beats: readonly Beat[]) {
    this.done = beats.length === 0;
  }

  get beat(): Beat | null {
    return this.done ? null : this.beats[this.i] ?? null;
  }

  /** 0..1 through the beat on. */
  get k(): number {
    const b = this.beat;
    return b ? Math.min(1, this.t / beatSeconds(b)) : 1;
  }

  /** Run `dt` seconds on. True when a new beat started (or the show ended). */
  tick(dt: number): boolean {
    if (this.done) return false;
    this.t += Math.max(0, dt);
    const b = this.beats[this.i];
    if (this.t < beatSeconds(b)) return false;
    this.next();
    return true;
  }

  next(): void {
    if (this.done) return;
    this.t = 0;
    this.i++;
    if (this.i >= this.beats.length) this.done = true;
  }

  skipAll(): void {
    this.done = true;
    this.t = 0;
  }
}

// ------------------------------------------------------------------ the season review

export type ReviewTone = 'up' | 'down' | 'champ' | 'stay' | 'plain';

export interface ReviewLine {
  label: string;
  value: string;
  note: string;
  tone: ReviewTone;
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH');
  return `${n}${s}`;
}

/** A surname, upper case, through plainName ("Kofi Mensah" is MENSAH). */
export function surname(name: string): string {
  const parts = plainName(name).trim().split(/\s+/);
  return (parts[parts.length - 1] || plainName(name)).toUpperCase();
}

/**
 * The review's cards, from the season that has ended (st.summary, st.season): the final position with what it
 * meant, your top scorer, your biggest win and your league record. A card with nothing to say is left out.
 */
export function reviewLines(st: CareerState): ReviewLine[] {
  const sum = st.summary;
  if (!sum) return [];
  const out: ReviewLine[] = [];
  // (As the summary says it: up to, down to, staying in the division next season; a title names the one it won.)
  const div = (d: number): string => DIVISION_NAMES[d] || 'LEAGUE';
  const [note, tone]: [string, ReviewTone] = sum.champion
    ? [`CHAMPIONS OF THE ${div(sum.division)}`, 'champ']
    : sum.outcome === 'promoted'
      ? [`PROMOTED TO THE ${div(sum.nextDivision)}`, 'up']
      : sum.outcome === 'relegated'
        ? [`RELEGATED TO THE ${div(sum.nextDivision)}`, 'down']
        : [`STAYING IN THE ${div(sum.nextDivision)}`, 'stay'];
  out.push({ label: 'FINAL POSITION', value: ordinal(sum.position), note, tone });
  const scorer = seasonTopScorer(st);
  if (scorer && scorer.goals > 0) {
    const p = st.club?.squad.find((q) => q.name === scorer.name);
    out.push({ label: 'TOP SCORER', value: `${p ? `${p.number} ` : ''}${surname(scorer.name)}`, note: `${scorer.goals} ${scorer.goals === 1 ? 'GOAL' : 'GOALS'}`, tone: 'plain' });
  }
  const res = seasonResults(st).filter((r) => !r.forfeit);
  const best = res.reduce<(typeof res)[number] | null>((b, r) => (r.my - r.their > (b ? b.my - b.their : 0) ? r : b), null);
  if (best) {
    const names = new Map(leagueClubs(st).map((c) => [c.id, c.name]));
    const vs = names.get(best.vs);
    out.push({ label: 'BIGGEST WIN', value: `${best.my}:${best.their}`, note: vs ? `AGAINST ${plainName(vs).toUpperCase()}` : 'IN ANY GAME', tone: 'plain' });
  }
  const row = leagueTable(st).find((r) => r.id === YOU);
  if (row) out.push({ label: 'LEAGUE RECORD', value: `${row.W}W ${row.D}D ${row.L}L`, note: `GOALS ${row.GF}:${row.GA}`, tone: 'plain' });
  return out;
}

/** When (s into the review) card `i` comes in. */
export function reviewCardAt(i: number): number {
  return 0.25 + i * 1.05;
}

// ------------------------------------------------------------------ an award's name plate

/** The plate's name size for `name` (the pixel face is wide): '' as it is, 'l1' a size down, 'l2' two (never cut). */
export function nameSize(name: string): '' | 'l1' | 'l2' {
  const n = name.length;
  return n > 16 ? 'l2' : n > 11 ? 'l1' : '';
}

export interface Plate {
  title: string;
  name: string;
  stat: string;
  club: string;
  mine: boolean;
}

/** "GOLDEN BOOT", "9 MENSAH", "24 GOALS", and whose he is. `number`: his shirt number, when known. */
export function plateOf(a: SeasonAward, number?: number): Plate {
  return {
    title: AWARD_NAMES[a.kind],
    name: `${number !== undefined && number > 0 ? `${number} ` : ''}${surname(a.name)}`,
    stat: awardStat(a),
    club: a.mine ? 'YOUR PLAYER' : a.short.toUpperCase(),
    mine: a.mine,
  };
}

// ------------------------------------------------------------------ an award on the stage (where everyone is)

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number): number => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** The stage: its top (m), where the winner comes on (stage left) and the mark he stops on, the trophy's pedestal. */
export const STAGE_Y = 0.32;
export const WALK_FROM_X = -4.4;
export const MARK_X = 0;
export const MARK_Z = 0.15;
export const PEDESTAL = { x: 0.78, z: 0.55, top: STAGE_Y + 0.82 } as const;
/** Moments through an award (0..1): the trophy rises, he walks, he takes it, he lifts it (the confetti and the roar). */
export const TROPHY_IN = [0, 0.16] as const;
export const WALK = [0.06, 0.44] as const;
export const GRAB = [0.46, 0.56] as const;
export const LIFT_AT = 0.62;

export interface AwardMoment {
  /** The winner's feet, his facing (0 faces the lens, + turns him to screen right), his walking speed (m/s). */
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** The award pose's own progress (render/characters.ts CELEB.award: receive 0.15..0.4, lift 0.45..0.72), or -1 walking. */
  pose: number;
  /** The trophy: 0..1 risen on its pedestal, 0..1 from the pedestal into his hands. */
  rise: number;
  grab: number;
  /** The lift has happened (confetti, the roar). */
  lifted: boolean;
}

export function awardMoment(k: number, out: AwardMoment = { x: 0, z: 0, yaw: 0, speed: 0, pose: -1, rise: 0, grab: 0, lifted: false }): AwardMoment {
  const w = smooth(WALK[0], WALK[1], k);
  out.x = lerp(WALK_FROM_X, MARK_X, w);
  out.z = MARK_Z;
  const walking = k > WALK[0] && k < WALK[1] - 0.02;
  out.speed = walking ? 1.9 : 0;
  // Walking to screen right, then round to the lens as he arrives.
  out.yaw = lerp(Math.PI / 2, 0, smooth(WALK[1] - 0.08, WALK[1] + 0.04, k));
  out.pose = k < WALK[1] ? -1 : lerp(0.12, 0.76, smooth(GRAB[0] - 0.02, LIFT_AT + 0.08, k));
  out.rise = smooth(TROPHY_IN[0], TROPHY_IN[1], k);
  out.grab = smooth(GRAB[0], GRAB[1], k);
  out.lifted = k >= LIFT_AT;
  return out;
}

export interface Shot {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
}

export const newShot = (): Shot => ({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 30 });

/**
 * The lens on an award at `k`: wide on the stage as he walks on (following him a little), then pushing in to the lift.
 * He stands right of centre: his name plate has the bottom left. `wide`: the frame's width over its height.
 */
export function awardShot(k: number, walkerX: number, wide: number, out: Shot = newShot()): Shot {
  const push = smooth(WALK[1] - 0.1, LIFT_AT + 0.2, k);
  // (A very wide, short frame, a phone on its side, has the plate and the top bar taking more of its height: the
  // lens a step further back keeps the lifted trophy clear of both.)
  const back = wide > 2.2 ? 1.08 : 1;
  const follow = lerp(walkerX, MARK_X, smooth(0.2, WALK[1], k));
  out.px = lerp(follow * 0.4 - 1.1, -0.5, push);
  out.py = lerp(2.4, 1.8, push);
  out.pz = lerp(10.8, 7.4, push) * back;
  out.tx = lerp(follow * 0.6 - 0.9, -0.95, push);
  out.ty = lerp(1.3, 1.5, push);
  out.tz = 0;
  out.fov = 30;
  return out;
}

/**
 * The review's lens at `k`: a slow drift round and in on the empty stage, the trophies glinting on their table, low
 * enough that the home end fills everything behind (the stage sits right of the review's cards).
 */
export function reviewShot(k: number, out: Shot = newShot()): Shot {
  const e = smooth(0, 1, k);
  out.px = lerp(5.2, 2.2, e);
  out.py = lerp(2.9, 1.9, e);
  out.pz = lerp(12.5, 8.8, e);
  out.tx = lerp(-2.4, -2.2, e);
  out.ty = lerp(2.0, 1.75, e);
  out.tz = -0.6;
  out.fov = 34;
  return out;
}
