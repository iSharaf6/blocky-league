/**
 * THE TIFO cut-scene: just before a home kick-off, after the line-up, the lens sweeps along the home end as its fans
 * raise the tifo (render/tifoDesigns.ts), the crowd roaring and singing, then pulls back to the whole end with a solid
 * caption, THE <CLUB> FANS. About TIFO_S, a tap, a click or a button skips it (the tifo is then up at once). The
 * fly-in after it starts deeper in (TIFO_INTRO_FROM), so the wait for PRESS SPACE TO KICK OFF grows by little.
 *
 * When: a big match (a cup tie, the Winter Cup, a final, a derby, the top division, a sold-out top ground) at the
 * player's own home, every time; an ordinary home match at most once a session. Never the tutorial, a first match, a
 * Football Moment, online, a replayed tie or a match brought back after a reload (they skip the intro), and never an
 * away match (the home club's fans raise it; at a big away match they still do, without the cut-scene).
 *
 * The rules and the lens are pure (tests/tifoShow.test.ts); TifoShow runs one for the session.
 */
import type { SceneShot } from '../render/cameraRig';
import { pickTifo, standPoint, standRight, TifoDisplay, type TifoClub, type TifoDesign, type TifoQuality, type TifoRange, type TifoStand } from '../render/tifoDesigns';

/** Seconds on the cut-scene. */
export const TIFO_S = 4;
/** A press this soon after it starts is the line-up's, not a skip. */
export const TIFO_SKIP_GRACE = 0.3;
/** Where in the fly-in (0..1) the picture picks up after the tifo (after the line-up alone it is 0.4). */
export const TIFO_INTRO_FROM = 0.7;

/** What makes a match big for the tifo, beyond a knockout tie (the request's: ui/career.ts). */
export type TifoOccasion = 'cup' | 'winter' | 'final' | 'derby' | 'top';

export interface TifoFacts {
  demo?: boolean;
  tutorial?: boolean;
  firstMatch?: boolean;
  /** A Football Moment or the basics. */
  scenario?: boolean;
  /** Online: both sides human. */
  humanSides?: boolean;
  humanSide: number;
  /** No intro at all (a rematch, a replayed tie, a match brought back after a reload). */
  skipIntro?: boolean;
  knockout?: boolean;
  occasion?: TifoOccasion | null;
  /** Ground size 0..5 and the match's attendance 0..1. */
  level: number;
  attendance: number;
  /** The ground has a stand for it (render/stadium.ts tifoStand). */
  hasStand: boolean;
}

/** A big match: the grand designs, and the cut-scene every time at home. */
export function bigTifoMatch(f: Pick<TifoFacts, 'knockout' | 'occasion' | 'level' | 'attendance'>): boolean {
  return !!f.knockout || !!f.occasion || (f.level >= 5 && f.attendance >= 0.9);
}

let ordinaryShown = false;

/** The cut-scene plays this match. */
export function tifoShowDue(f: TifoFacts): boolean {
  if (f.demo || f.tutorial || f.firstMatch || f.scenario || f.humanSides || f.skipIntro || !f.hasStand) return false;
  if (f.humanSide !== 0) return false;
  return bigTifoMatch(f) || !ordinaryShown;
}

/** The tifo goes up in the stand at all: when the cut-scene plays, and at any big match with a crowd. */
export function tifoDisplayDue(f: TifoFacts): boolean {
  if (f.demo || f.scenario || f.humanSides || !f.hasStand || f.attendance <= 0.05) return false;
  return tifoShowDue(f) || (bigTifoMatch(f) && !f.tutorial && !f.firstMatch);
}

/** The cut-scene has been seen: an ordinary match's counts for the rest of the session. */
export function noteTifoShown(big: boolean): void {
  if (!big) ordinaryShown = true;
}

/** (Tests, and a new session.) */
export function resetTifoSession(): void {
  ordinaryShown = false;
}

/** The caption: THE <NAME> FANS (the club's name, made by anyone, passes the game's name filter when it is made). */
export function tifoCaption(name: string): string {
  return `THE ${name.trim().toUpperCase()} FANS`;
}

/** How high the tifo is (0..1) `k` of the way through the cut-scene: up by two thirds of it. */
export function tifoRaiseAt(k: number): number {
  const v = Math.max(0, Math.min(1, (k - 0.06) / 0.6));
  return v * v * (3 - 2 * v);
}

/** Where along the stand the tifo runs: the whole end, or on the main stand clear of a bought tifo's half. */
export function tifoRange(st: TifoStand, avoid: TifoRange | null): TifoRange {
  const span = st.span - 1;
  if (st.side === 'left' || st.side === 'right') return { a0: -span, a1: span };
  // (The main stand: the middle, as wide as the big match's card display, or off a bought tifo's half.)
  let a0 = -Math.min(span, 16);
  let a1 = Math.min(span, 16);
  if (avoid && a0 < avoid.a1 && a1 > avoid.a0) {
    a0 = Math.max(-span, avoid.a1 + 1);
    a1 = Math.min(span, a0 + 32);
  }
  return a1 - a0 >= 8 ? { a0, a1 } : { a0: -Math.min(span, 16), a1: Math.min(span, 16) };
}

const smooth = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

const P = { x: 0, y: 0, z: 0 };
const pt = (st: TifoStand, along: number, d: number, y: number) => {
  const v = standPoint(st, along, d, y);
  P.x = v.x;
  P.y = v.y;
  P.z = v.z;
  return P;
};

/**
 * The lens `k` (0..1) through the cut-scene: low along the front of the end from the viewer's left to right, looking
 * up at the cards as they go up, then up and back until the whole tifo is in the frame. `aspect`: the picture's.
 */
export function tifoShot(k: number, st: TifoStand, range: TifoRange, out: SceneShot, aspect = 16 / 9): SceneShot {
  const rows = st.rows;
  const mid = rows[Math.floor(rows.length / 2)];
  const back = rows[rows.length - 1];
  const c = (range.a0 + range.a1) / 2;
  const half = (range.a1 - range.a0) / 2;
  const right = standRight(st.side);
  // The sweep, then the pull back.
  const sw = smooth(0, 0.62, k);
  const pull = smooth(0.55, 1, k);
  const runHalf = Math.min(half * 0.6, 22);
  const along = c + right * lerp(-runHalf, runHalf, sw);
  const fov = lerp(40, 38, pull);
  // (Far enough back for the whole width: the horizontal half-angle from the fov and the picture's shape.)
  const tanH = Math.tan(((fov / 2) * Math.PI) / 180) * Math.max(1.2, aspect);
  const farD = Math.min(st.side === 'far' || st.side === 'near' ? 50 : 62, Math.max(26, half / tanH + 6));
  const nearD = 13;
  const d = -lerp(nearD, farD, pull);
  const y = lerp(lerp(2.6, 4.2, sw), Math.min(16, 5 + back.h * 0.5), pull);
  const lens = pt(st, lerp(along, c, pull), d, y);
  out.px = lens.x;
  out.py = lens.y;
  out.pz = lens.z;
  // The aim: a little ahead of the lens along the stand, up at the middle rows; then the middle of the whole end.
  const aimAlong = lerp(along + right * 7, c, pull);
  const aim = pt(st, aimAlong, lerp(mid.d, mid.d * 0.8, pull), lerp(mid.h + 2.2, (mid.h + back.h) / 2 + 1.2, pull));
  out.tx = aim.x;
  out.ty = aim.y;
  out.tz = aim.z;
  out.fov = fov;
  return out;
}

/** The parts of the session the cut-scene drives. */
export interface TifoPorts {
  caption(title: string, line: string): void;
  hideCaption(): void;
  roar(): void;
  chant(): void;
  flashes(n: number): void;
}

/**
 * One match's tifo: its display in the stand, raised by the cut-scene (when it plays) or through the walkout, held
 * up till the kick-off, then lowered and hidden.
 */
export class TifoShow {
  readonly display: TifoDisplay;
  readonly plays: boolean;
  readonly big: boolean;
  private t = -1;
  private age = 0;
  private k = 0;
  private cued = 0;

  constructor(
    club: TifoClub, readonly stand: TifoStand, avoid: TifoRange | null, facts: TifoFacts, quality: TifoQuality, seed: number,
    private readonly ports: TifoPorts,
  ) {
    this.big = bigTifoMatch(facts);
    this.plays = tifoShowDue(facts);
    const range = tifoRange(stand, avoid);
    // (Dev only: window.__tifoForce picks the design, for the screenshots of every one. Never in a build.)
    const forced = import.meta.env?.DEV && typeof window !== 'undefined' ? (window as { __tifoForce?: TifoDesign }).__tifoForce : undefined;
    this.display = new TifoDisplay(forced ?? pickTifo(seed, club.name, this.big, quality), club, stand, range, quality, seed);
    this.club = club;
  }

  private readonly club: TifoClub;

  /** The cut-scene is on. */
  get on(): boolean {
    return this.t >= 0;
  }

  get design(): string {
    return this.display.design;
  }

  /** Dev: where it is. */
  get state(): { design: string; on: boolean; t: number; raise: number; done: boolean; plays: boolean } {
    return { design: this.display.design, on: this.on, t: +this.t.toFixed(2), raise: +this.k.toFixed(2), done: this.display.done, plays: this.plays };
  }

  /** The cut-scene is due and hasn't played yet. */
  get pending(): boolean {
    return this.plays && !this.shown && !this.display.done;
  }

  start(): void {
    this.t = 0;
    this.age = 0;
    this.cued = 0;
    this.shown = true;
    noteTifoShown(this.big);
    this.ports.roar();
  }

  /**
   * A frame of the cut-scene: `skip` is a fresh press. Returns true when it is over (run out or skipped); the lens
   * is written to `shot`.
   */
  step(dt: number, skip: boolean, shot: SceneShot, aspect: number): boolean {
    this.t += dt;
    this.age += dt;
    const k = Math.min(1, this.t / TIFO_S);
    this.k = Math.max(this.k, tifoRaiseAt(k));
    // The crowd: a roar as it starts, the end singing as the cards go up, the phones flashing; the caption on the pull back.
    if (this.cued === 0 && this.t > 0.5) {
      this.cued = 1;
      this.ports.chant();
    }
    if (this.cued === 1 && this.t > 1.2) {
      this.cued = 2;
      this.ports.flashes(18);
    }
    if (this.cued === 2 && this.t > 1.7) {
      this.cued = 3;
      this.ports.caption(tifoCaption(this.club.name), this.club.slogan);
      this.ports.flashes(12);
    }
    tifoShot(k, this.stand, this.display.range, shot, aspect);
    if ((skip && this.age > TIFO_SKIP_GRACE) || this.t >= TIFO_S) {
      this.end();
      return true;
    }
    return false;
  }

  /** Over: the tifo is up (all of it, if skipped), the caption goes. */
  end(): void {
    if (this.t < 0) return;
    this.t = -1;
    this.k = 1;
    this.ports.hideCaption();
  }

  /**
   * Every frame: `up` while the pre-match is on (the walkout, the fly-in, the kick-off not yet taken). Outside the
   * cut-scene it rises over 2.4 s (a big away match's, with no cut-scene) and comes down over 1.2 s after the kick.
   */
  frame(dt: number, time: number, up: boolean): void {
    if (this.display.done) return;
    if (!this.on) {
      // (A match with the cut-scene to come keeps it down till then.)
      if (up && !this.pending) this.k = Math.min(1, this.k + dt / 2.4);
      else if (!up) this.k = Math.max(0, this.k - dt / 1.2);
    }
    this.display.setRaise(this.k);
    this.display.update(dt, time);
  }

  private shown = false;

  /** Gone for good (a restored match, the session's end). */
  dispose(): void {
    this.display.dispose();
  }
}
