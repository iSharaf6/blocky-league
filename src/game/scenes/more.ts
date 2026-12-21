/**
 * TWELVE MORE SHORT SCENES (the owner: "more cutscenes the merrier", "just make sure they're polished"): a first day, a
 * cup draw, a derby face off, a hat trick ball, a first shirt, a hospital visit, a new contract, a crisis meeting, a lap
 * of honour, a snowball fight, pre season on the beach and deadline day.
 *
 * Here: each one's clock (the marks its stage, render/scenes/more*.ts, lands on), what is heard on them, and WHEN one
 * plays: which of them the club's own state asks for, and how seldom (rota.ts). No drawing and no DOM: the tests read it
 * (tests/scenesMore.test.ts). ui/scenesMore.ts runs them. Presentation only: nothing here pays a coin.
 */
import type { CueId, SceneCut } from './core';
import { drawSeen, markDraw, rotaAllows, rotaRecent, rotaSeen } from './rota';
import { HALF_SEASON, nextMatch, type CareerState, type NextMatch } from '../../meta/career';
import type { EventCard, EventChoice } from '../../meta/events';
import type { GrowPlayer } from '../../meta/growth';
import { windowOpen } from '../../meta/market';
import { isDerby } from '../../meta/story';

/** FIRST DAY: the van, the bang, the keys, the snap, and the gates. */
export const FIRST = {
  stop: 1.2, bang: 1.4, out: 1.85, meet: 2.85, drop: 3.2, key: 4.2, snap: 4.7, creak: 5.5, fall: 6.05, cheer: 6.5, end: 8.0,
} as const;

/** THE CUP DRAW, from the tap that picks a ball: out of the bowl, caught, cracked open, and his face. */
export const DRAW = { fly: 0.42, catch: 0.85, open: 1.5, look: 1.95, end: 4.4 } as const;
export type DrawTone = 'easy' | 'hard' | 'rival';

/**
 * THE FACE OFF: in they step, foreheads meet, and the stare begins. `blinkFrom`..`blinkTo`: when he may blink (seeded by
 * the match), `window` how long after it a tap still counts, `out` how long whatever comes of it is acted.
 */
export const FACE = { step: 0.1, bump: 0.95, ask: 1.35, blinkFrom: 2.35, blinkTo: 3.6, window: 0.95, out: 2.5 } as const;
export type StareEnd = 'won' | 'early' | 'missed';
/** What a tap `t` seconds in is worth when he blinks at `blink`. Null: too early to count at all (the stare is not on). */
export function stareTap(t: number, blink: number): StareEnd | null {
  if (t < FACE.ask) return null;
  return t < blink ? 'early' : t <= blink + FACE.window ? 'won' : null;
}

/** THE HAT TRICK BALL: up his shirt and past the referee, signed by everyone, and off to bed with it. */
export const HAT = { look: 0.1, stuff: 0.75, walk: 1.0, pat: 2.15, cutB: 2.7, sign: 2.9, last: 4.15, cutC: 4.65, kick: 5.95, end: 7.6 } as const;

/** THE FIRST SHIRT: unrolled, over his head, a head pops out, a step, a trip, silence, and up he gets. */
export const SHIRT = { unroll: 0.35, open: 0.85, over: 1.35, down: 1.62, pop: 2.2, walk: 2.6, trip: 3.2, flat: 3.5, thumb: 4.3, up: 4.75, turn: 5.45, end: 7.2 } as const;

/** THE HOSPITAL VISIT: a basket as big as the man under it, a face on the plaster, and the wrong hook to hang it on. */
export const WARD = { knock: 0.2, come: 1.55, draw: 1.75, drawn: 2.75, hook: 3.05, drop: 3.45, top: 3.72, still: 4.25, laugh: 4.95, end: 7.0 } as const;

/** THE NEW CONTRACT: a pen like a caber, a name in one long wobble, a flourish, and the chairman's face. */
export const PEN = { lift: 0.25, up: 0.85, sign: 1.15, signed: 2.75, wind: 2.95, flick: 3.2, splat: 3.38, blink: 3.95, grin: 4.65, shake: 5.0, flash: 5.45, end: 6.8 } as const;

/** THE CRISIS MEETING: a leak, a drawing, faces coming up one by one, hands in, and the sun. */
export const CRISIS = { drip1: 0.55, door: 0.9, pin: 1.9, cut: 2.15, back: 3.35, lift: 3.55, hands: 4.35, plink: 5.15, hup: 5.75, end: 7.4 } as const;

/** THE LAP OF HONOUR: up on their shoulders, a flag as big as the box, and a gust of wind. */
export const LAP = { wide: 2.5, gust: 3.7, off: 3.95, grab: 4.75, pull: 5.35, end: 7.2 } as const;

/** THE SNOWBALL FIGHT: a war, a truce, a very cold manager, and then they all see you. */
export const SNOW = { hit1: 1.5, hit2: 1.78, hit3: 2.02, hush: 2.1, turn: 2.95, grin: 3.55, see: 4.1, wind: 4.75, throw: 5.25, splat: 5.62, wipe: 5.95, end: 7.8 } as const;

/** PRE SEASON: keep ups, a volley, a crab, and a deckchair. */
export const BEACH = { volley: 1.25, land: 1.85, peep: 2.1, grab: 2.55, run: 2.85, whistle: 4.45, snap: 4.85, crabWin: 6.0, end: 8.0 } as const;

/** DEADLINE DAY: every phone at once, paper everywhere, and a fax machine that likes ties. Then the clock, and it is up to you. */
export const LAST = { rings: 0.15, slam: 1.3, tie: 2.25, tug: 2.7, snip: 3.65, cut: 4.45, ask: 5.1 } as const;

// ------------------------------------------------------------------ what each one is, how long, and what is heard

export type MoreId =
  | 'firstday' | 'cupdraw' | 'faceoff' | 'hattrick' | 'firstshirt' | 'hospital' | 'contract' | 'crisis' | 'lap' | 'snow' | 'preseason' | 'deadline';

/** The sounds only these scenes make (audio/sfx.ts moreSound), beside the player's own cues. */
export type MoreSound =
  | 'motor' | 'bang' | 'jingle' | 'snap' | 'creak' | 'roll' | 'sting' | 'sneeze' | 'scribble' | 'snore' | 'rip' | 'beep' | 'hoist' | 'drip'
  | 'snow' | 'splat' | 'gull' | 'claws' | 'phones' | 'fax' | 'tick' | 'camera' | 'heart' | 'murmur' | 'wind';
export type MoreCueId = CueId | MoreSound;

export interface MoreScript {
  full: SceneCut;
  short: SceneCut;
  cues: readonly { at: number; id: MoreCueId }[];
  /** The hits the picture is held on (core.ts SceneClock). */
  holds?: readonly number[];
  /** When its plate comes in. */
  plate: number;
}

const F = FIRST, H = HAT, W = WARD, P = PEN, X = CRISIS, L = LAP, N = SNOW, E = BEACH;

export const MORE: { readonly [k in MoreId]: MoreScript } = {
  firstday: {
    full: { seconds: F.end, from: 0 }, short: { seconds: 2.6, from: F.creak - 0.1 }, plate: F.cheer + 0.3, holds: [F.bang, F.drop, F.snap, F.fall],
    cues: [
      { at: 0.02, id: 'motor' }, { at: F.stop - 0.2, id: 'squeak' }, { at: F.bang, id: 'bang' }, { at: F.bang + 0.12, id: 'gasp' }, { at: F.bang + 0.7, id: 'flop' }, { at: F.out - 0.1, id: 'creak' },
      { at: F.out + 0.3, id: 'applause' }, { at: F.meet - 0.45, id: 'jingle' }, { at: F.drop, id: 'clang' }, { at: F.drop + 0.04, id: 'jingle' }, { at: F.key + 0.05, id: 'jingle' }, { at: F.snap, id: 'snap' },
      { at: F.snap + 0.3, id: 'groan' }, { at: F.creak, id: 'creak' }, { at: F.fall, id: 'thud' }, { at: F.fall + 0.1, id: 'hope' }, { at: F.cheer, id: 'roar' }, { at: F.cheer + 0.05, id: 'fanfare' },
    ],
  },
  /** (Its clock starts at the tap on a ball: before that the bowl waits for you.) */
  cupdraw: {
    full: { seconds: DRAW.end, from: 0 }, short: { seconds: 2.4, from: DRAW.open - 0.3 }, plate: DRAW.look + 0.35, holds: [DRAW.catch, DRAW.look],
    cues: [{ at: 0.03, id: 'pop' }, { at: DRAW.fly, id: 'whoosh' }, { at: DRAW.catch, id: 'clap1' }, { at: DRAW.catch + 0.05, id: 'roll' }, { at: DRAW.open, id: 'snap' }, { at: DRAW.open + 0.05, id: 'whip' }],
  },
  faceoff: {
    full: { seconds: 0, from: 0 }, short: { seconds: 0, from: FACE.bump - 0.2 }, plate: 0.7, holds: [FACE.bump],
    cues: [{ at: 0.02, id: 'murmur' }, { at: FACE.bump, id: 'thud' }, { at: FACE.ask, id: 'heart' }, { at: FACE.ask + 0.62, id: 'heart' }, { at: FACE.ask + 1.2, id: 'heart' }, { at: FACE.ask + 1.72, id: 'heart' }, { at: FACE.ask + 2.2, id: 'heart' }, { at: FACE.ask + 2.64, id: 'heart' }, { at: FACE.ask + 3.06, id: 'heart' }],
  },
  hattrick: {
    full: { seconds: H.end, from: 0 }, short: { seconds: 2.1, from: H.kick - 0.5 }, plate: H.cutC + 0.35, holds: [H.stuff, H.kick],
    cues: [
      { at: 0.02, id: 'murmur' }, { at: H.stuff, id: 'pop' }, { at: H.walk + 0.1, id: 'squeak' }, { at: H.pat, id: 'clap1' }, { at: H.cutB, id: 'cheer' },
      { at: H.sign + 0.05, id: 'scribble' }, { at: H.sign + 0.39, id: 'scribble' }, { at: H.sign + 0.73, id: 'scribble' }, { at: H.sign + 1.07, id: 'scribble' }, { at: H.last + 0.05, id: 'laugh' },
      { at: H.cutC + 0.1, id: 'snore' }, { at: H.kick, id: 'kick' }, { at: H.kick + 0.85, id: 'flop' }, { at: H.kick + 1.05, id: 'snore' },
    ],
  },
  firstshirt: {
    full: { seconds: SHIRT.end, from: 0 }, short: { seconds: 2.5, from: SHIRT.trip - 0.1 }, plate: SHIRT.up + 0.35, holds: [SHIRT.pop, SHIRT.flat],
    cues: [
      { at: SHIRT.unroll, id: 'whip' }, { at: SHIRT.open - 0.05, id: 'flop' }, { at: SHIRT.over, id: 'whoosh' }, { at: SHIRT.down + 0.12, id: 'squeak' }, { at: SHIRT.pop, id: 'pop' }, { at: SHIRT.pop + 0.12, id: 'applause' },
      { at: SHIRT.trip, id: 'whip' }, { at: SHIRT.flat, id: 'thud' }, { at: SHIRT.flat + 0.1, id: 'gasp' }, { at: SHIRT.thumb, id: 'pop' }, { at: SHIRT.up, id: 'roar' }, { at: SHIRT.up + 0.05, id: 'hope' },
    ],
  },
  hospital: {
    full: { seconds: W.end, from: 0 }, short: { seconds: 2.6, from: W.hook }, plate: W.laugh + 0.1, holds: [W.top],
    cues: [
      { at: 0.1, id: 'beep' }, { at: 1.0, id: 'beep' }, { at: W.knock + 0.1, id: 'clunk' }, { at: W.draw + 0.05, id: 'scribble' }, { at: W.draw + 0.55, id: 'scribble' }, { at: 1.9, id: 'beep' }, { at: W.hook, id: 'clunk' },
      { at: W.drop, id: 'hoist' }, { at: W.top, id: 'thud' }, { at: W.top + 0.06, id: 'gasp' }, { at: W.top + 0.35, id: 'beep' }, { at: W.top + 0.7, id: 'beep' }, { at: W.laugh, id: 'pop' }, { at: W.laugh + 0.22, id: 'laugh' },
    ],
  },
  contract: {
    full: { seconds: P.end, from: 0 }, short: { seconds: 2.5, from: P.wind - 0.05 }, plate: P.shake + 0.3, holds: [P.splat],
    cues: [
      { at: P.lift, id: 'whip' }, { at: P.up, id: 'squeak' }, { at: P.sign, id: 'scribble' }, { at: P.sign + 0.45, id: 'scribble' }, { at: P.sign + 0.9, id: 'scribble' }, { at: P.signed - 0.38, id: 'scribble' },
      { at: P.flick - 0.04, id: 'whoosh' }, { at: P.splat, id: 'splat' }, { at: P.splat + 0.12, id: 'gasp' }, { at: P.blink + 0.22, id: 'tick' }, { at: P.blink + 0.5, id: 'tick' }, { at: P.grin, id: 'laugh' },
      { at: P.shake + 0.02, id: 'coins' }, { at: P.flash, id: 'camera' }, { at: P.flash + 0.12, id: 'applause' },
    ],
  },
  crisis: {
    full: { seconds: X.end, from: 0 }, short: { seconds: 2.5, from: X.hands - 0.1 }, plate: X.hup + 0.35, holds: [X.plink, X.hup],
    cues: [
      { at: 0.02, id: 'wind' }, { at: X.drip1, id: 'drip' }, { at: X.door - 0.15, id: 'creak' }, { at: X.drip1 + 1.1, id: 'drip' }, { at: X.pin - 0.15, id: 'whip' }, { at: X.cut, id: 'hope' },
      { at: X.hands, id: 'clap1' }, { at: X.hands + 0.12, id: 'clap1' }, { at: X.hands + 0.22, id: 'clap1' }, { at: X.plink, id: 'drip' }, { at: X.plink + 0.12, id: 'laugh' }, { at: X.hup, id: 'roar' }, { at: X.hup + 0.03, id: 'fanfare' },
    ],
  },
  lap: {
    full: { seconds: L.end, from: 0 }, short: { seconds: 2.6, from: L.gust - 0.4 }, plate: L.pull + 0.15, holds: [L.grab],
    cues: [
      { at: 0.02, id: 'roar' }, { at: 0.05, id: 'trophy' }, { at: 1.7, id: 'cheer' }, { at: L.gust - 0.1, id: 'wind' }, { at: L.off, id: 'whoosh' }, { at: L.off + 0.12, id: 'gasp' }, { at: L.grab, id: 'thud' },
      { at: L.pull + 0.3, id: 'laugh' }, { at: L.pull + 0.5, id: 'applause' },
    ],
  },
  snow: {
    full: { seconds: N.end, from: 0 }, short: { seconds: 2.7, from: N.wind - 0.05 }, plate: N.wipe + 0.6, holds: [N.hit3, N.splat],
    cues: [
      { at: 0.1, id: 'whoosh' }, { at: 0.3, id: 'laugh' }, { at: 0.72, id: 'snow' }, { at: 0.92, id: 'snow' }, { at: 1.2, id: 'snow' }, { at: N.hit1, id: 'snow' }, { at: N.hit2, id: 'snow' }, { at: N.hit3, id: 'splat' },
      { at: N.hush + 0.08, id: 'gasp' }, { at: N.turn - 0.2, id: 'wind' }, { at: N.grin, id: 'tick' }, { at: N.see, id: 'sting' }, { at: N.throw, id: 'whoosh' }, { at: N.throw + 0.08, id: 'whoosh' }, { at: N.splat, id: 'splat' },
      { at: N.splat + 0.55, id: 'laugh' },
    ],
  },
  preseason: {
    full: { seconds: E.end, from: 0 }, short: { seconds: 2.2, from: E.crabWin - 0.2 }, plate: E.crabWin + 0.55, holds: [E.volley, E.snap],
    cues: [
      { at: 0.02, id: 'gull' }, { at: 0.05, id: 'wind' }, { at: E.volley, id: 'kick' }, { at: E.land, id: 'flop' }, { at: E.peep, id: 'pop' }, { at: E.grab, id: 'claws' }, { at: E.run, id: 'claws' }, { at: E.run + 0.25, id: 'gasp' },
      { at: E.run + 0.55, id: 'claws' }, { at: E.run + 1.0, id: 'gull' }, { at: E.whistle, id: 'whistle' }, { at: E.snap, id: 'snap' }, { at: E.snap + 0.36, id: 'thud' }, { at: E.crabWin + 0.45, id: 'claws' }, { at: E.crabWin + 0.6, id: 'laugh' },
    ],
  },
  deadline: {
    full: { seconds: LAST.ask, from: 0 }, short: { seconds: LAST.ask - LAST.cut + 0.05, from: LAST.cut - 0.05 }, plate: LAST.ask, holds: [LAST.slam, LAST.snip],
    cues: [
      { at: 0.03, id: 'phones' }, { at: LAST.rings + 0.42, id: 'clunk' }, { at: LAST.rings + 0.82, id: 'clunk' }, { at: 0.95, id: 'phones' }, { at: LAST.slam, id: 'thud' }, { at: LAST.slam + 0.05, id: 'whoosh' }, { at: LAST.tie - 0.1, id: 'fax' },
      { at: LAST.tie + 0.1, id: 'gasp' }, { at: LAST.tug + 0.2, id: 'fax' }, { at: LAST.snip, id: 'rip' }, { at: LAST.snip + 0.03, id: 'whip' }, { at: LAST.snip + 0.2, id: 'fax' }, { at: LAST.cut + 0.05, id: 'tick' }, { at: LAST.cut + 0.35, id: 'tick' },
    ],
  },
};

/** The cues between two moments (`from` excluded, `to` included). */
export function moreCues(s: MoreScript, from: number, to: number): MoreCueId[] {
  return s.cues.filter((c) => c.at > from && c.at <= to).map((c) => c.id);
}

/** How long this one is on screen in this mode (null: not at all). `quick`: the short cut whatever the setting. */
export function moreCut(id: MoreId, mode: 'on' | 'short' | 'off', quick = false): SceneCut | null {
  return mode === 'off' ? null : mode === 'short' || quick ? MORE[id].short : MORE[id].full;
}

// ------------------------------------------------------------------ when one plays

/** Your last match, as the hub needs it (ui/scenesMore.ts notes it at full time; gone when the game is closed). */
export interface LastMatch {
  /** Matches the club had played once it was over: a note from any other match is stale. */
  played: number;
  my: number;
  their: number;
  /** Who it was against. */
  vs: string;
  /** Squad ids, one per goal of yours. */
  scorers: readonly string[];
}

export type HubScene =
  | { id: 'firstday' }
  | { id: 'cupdraw'; round: number }
  | { id: 'lap'; why: 'derby' | 'streak' }
  | { id: 'hattrick'; who: string; goals: number }
  | { id: 'crisis' }
  | { id: 'deadline' };

/** The last window's deadline day is remembered, so it only ever comes once (as a drawn round is: rota.ts). */
const LASTDAY = 'scene:lastday';
const stamp = (state: CareerState, k: number): number => (state.season?.number ?? 0) * 20 + k;

/** Three or more of yours by one man: who, and how many (the most, if two of them did it). */
export function hatTrick(scorers: readonly string[]): { who: string; goals: number } | null {
  const n = new Map<string, number>();
  for (const id of scorers) n.set(id, (n.get(id) ?? 0) + 1);
  let best: { who: string; goals: number } | null = null;
  for (const [who, goals] of n) if (goals >= 3 && goals > (best?.goals ?? 0)) best = { who, goals };
  return best;
}

/** The last league match before the window shuts, with something to do about it: coins for somebody, or an offer waiting. */
export function deadlineDay(state: CareerState, coins: number): boolean {
  const md = state.season?.matchday;
  if (md === undefined || !windowOpen(md) || windowOpen(md + 1)) return false;
  return state.tm.sales.some((s) => s.offers.length > 0) || state.tm.listings.some((l) => l.asking <= coins);
}

/**
 * The scene the hub opens with, if any: at most one, the rarest first, and only ever about something that has just
 * happened (its event is already saved). Null for an ordinary day, which most of them are.
 */
export function hubScene(state: CareerState, now: { today: number; coins: number; last: LastMatch | null }): HubScene | null {
  const { season, club, events, story } = state;
  if (!season || !club || state.summary) return null;
  // (The first time the gates open: a career's very first look at its hub.)
  if (season.number === 1 && season.matchday === 0 && events.played === 0 && !state.history.length && !rotaSeen(state, 'firstday')) return { id: 'firstday' };
  const nm = nextMatch(state);
  // The draw comes with the tie: the quarter final and the semi final (nobody draws a final).
  if (nm?.competition === 'cup' && nm.cupRound < 2 && !drawSeen(state, nm.cupRound)) return { id: 'cupdraw', round: nm.cupRound };
  const free = (id: MoreId): boolean => rotaAllows(state, id, now.today);
  const last = now.last && now.last.played === events.played ? now.last : null;
  if (last) {
    const won = last.my > last.their;
    if (won && free('lap')) {
      if (last.vs === story.rival?.name) return { id: 'lap', why: 'derby' };
      if (story.form.length >= 5 && story.form.every((f) => f === 'W')) return { id: 'lap', why: 'streak' };
    }
    const hat = hatTrick(last.scorers);
    if (hat && free('hattrick') && club.squad.some((p) => p.id === hat.who)) return { id: 'hattrick', ...hat };
    if (!won && story.form.length >= 5 && !story.form.includes('W') && free('crisis')) return { id: 'crisis' };
  }
  if (deadlineDay(state, now.coins) && events.last[LASTDAY] !== stamp(state, season.matchday) && free('deadline')) return { id: 'deadline' };
  return null;
}

/** It is about to play: never the same one again, whatever becomes of it on screen. */
export function markHubScene(state: CareerState, s: HubScene): void {
  if (s.id === 'cupdraw') markDraw(state, s.round);
  if (s.id === 'deadline') state.events.last[LASTDAY] = stamp(state, state.season?.matchday ?? 0);
}

/**
 * The derby's face off. The reporters have the first derby of a season (meta/press.ts always comes to a derby); the
 * second is settled in the tunnel, and only then, so the two never come one after the other. `press`: are the reporters
 * coming to this match (meta/press.ts pressDue)?
 */
export function faceOffDue(state: CareerState, nm: NextMatch | null, today: number, press: boolean): boolean {
  if (!nm || nm.competition !== 'league' || !isDerby(state, nm.rival.id)) return false;
  if (press && nm.md < HALF_SEASON) return false;
  return rotaAllows(state, 'faceoff', today);
}

/** When he blinks: somewhere in the middle of the stare, different every derby. */
export function blinkAt(seed: number): number {
  const u = ((Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) % 1000) / 1000;
  return FACE.blinkFrom + u * (FACE.blinkTo - FACE.blinkFrom);
}

/** How the draw looks from here, by the two sides' ratings and whether you know them. */
export function drawTone(mine: number, theirs: number, rival: boolean): DrawTone {
  return rival ? 'rival' : theirs >= mine + 2 ? 'hard' : 'easy';
}

/** An answer that gives a player a new deal: who, and how long the deal he signs is (the years its button said). A loyal man staying on with no new deal signs nothing. */
export function renewed(card: EventCard, choice: EventChoice): { who: string; years: number } | null {
  if (card.kind !== 'contract' || /^NO /.test(choice.label)) return null;
  for (const fx of choice.fx) if (fx.t === 'renew') return { who: fx.who, years: Math.max(1, Math.round(fx.years)) };
  return null;
}

/**
 * The hospital visit answers the INJURY card, never the other way round: the news first, what you do about it, and then
 * the basket, if he is still out for two matches or more (healed at once, there is nobody to visit).
 */
export function hospitalDue(state: CareerState, card: EventCard, today: number): { who: string; weeks: number } | null {
  if (card.kind !== 'injury') return null;
  const p = state.club?.squad.find((q) => q.id === card.who[0]);
  const weeks = p ? Math.round((p as GrowPlayer).inj ?? 0) : 0;
  return p && weeks >= 2 && rotaAllows(state, 'hospital', today) ? { who: p.id, weeks } : null;
}

/** Snow on the training pitch: December and January by the player's own calendar, once a season. */
export function snowDue(state: CareerState, today: number, month: number): boolean {
  if ((month !== 11 && month !== 0) || !state.season || state.events.last['scene:snowed'] === stamp(state, 0)) return false;
  return rotaAllows(state, 'snow', today);
}
export function markSnow(state: CareerState): void {
  state.events.last['scene:snowed'] = stamp(state, 0);
}

/** A new season: the beach, unless they were there this week. */
export function preSeasonDue(state: CareerState, today: number): boolean {
  return !!state.club && (state.season?.number ?? 0) > 1 && !rotaRecent(state, 'preseason', today);
}
