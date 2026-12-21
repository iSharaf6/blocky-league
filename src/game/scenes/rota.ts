/**
 * HOW OFTEN a short scene plays (every builder's scenes share this): a scene is a treat, so an OPTIONAL one (a hat trick
 * ball, a hospital visit...) never comes straight after another scene, never at two matches running, and never the same
 * one again within three days. Scenes that answer something the player just did (a sale, a team talk, a cup won) always
 * play, and only leave their mark here. Which event may show one at all is the caller's business (SceneGate).
 *
 * The memory lives with the club, in the career's own `events.last` (a number a key, already saved, read back and
 * trimmed by meta/events.ts): `scene:<id>` is the day it last played, `scene:any` and `scene:opt` how many matches the
 * club had played then. No clock ever runs on a player: a scene missed is simply not shown.
 */
import type { CareerState } from '../../meta/career';

/** The same scene again: not before this many days have gone. */
export const ROTA_DAYS = 3;
/** Matches between one optional scene and the next. */
export const ROTA_MATCHES = 2;

const ANY = 'scene:any';
const OPT = 'scene:opt';
const key = (id: string): string => `scene:${id}`;

/** Today as a whole number, a day apart by the player's own calendar. */
export function sceneToday(now: Date = new Date()): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}

/** That same scene played in the last few days (its short cut, or another take, then). A clock set back is not "recent". */
export function rotaRecent(state: CareerState, id: string, today: number): boolean {
  const at = state.events.last[key(id)];
  return at !== undefined && today >= at && today - at < ROTA_DAYS;
}

/** Has it ever played for this club? */
export function rotaSeen(state: CareerState, id: string): boolean {
  return state.events.last[key(id)] !== undefined;
}

/** May an optional scene play now? */
export function rotaAllows(state: CareerState, id: string, today: number): boolean {
  if (rotaRecent(state, id, today)) return false;
  const { played, last } = state.events;
  const any = last[ANY];
  const opt = last[OPT];
  if (any !== undefined && any <= played && played - any < 1) return false;
  return opt === undefined || opt > played || played - opt >= ROTA_MATCHES;
}

/**
 * A scene has played since the club's last match, so the next kick off has had its story: no press conference and no
 * face off on top of it (meta/press.ts pressDue asks this; the rota says it to every optional scene above).
 */
export function rotaBusy(state: CareerState): boolean {
  return state.events.last[ANY] === state.events.played;
}

// ------------------------------------------------------------------ the cup draw

/**
 * Which cup round's draw you have seen (season and round in one number). meta/cup.ts decides the whole bracket on day
 * one; until its draw is made nobody is told who it is: the FIXTURES, the CUPS tab and the hub say so (ui/cup.ts).
 */
const DRAWN = 'scene:drawn';
const drawStamp = (state: CareerState, round: number): number => (state.season?.number ?? 0) * 20 + round;

export function drawSeen(state: CareerState, round: number): boolean {
  const at = state.events.last[DRAWN];
  // (A later round's draw means the earlier ones were made. Nobody draws a final: it is whoever else came through.)
  return round >= 2 || (at !== undefined && at >= drawStamp(state, round) && at < drawStamp(state, 0) + 20);
}

/** The draw has been made in front of you (or its scene is off, or could not play): from now on everybody knows. */
export function markDraw(state: CareerState, round: number): void {
  state.events.last[DRAWN] = drawStamp(state, round);
}

/** A scene has played (whichever kind). `optional`: one of those that had to ask rotaAllows first. */
export function rotaTake(state: CareerState, id: string, today: number, optional = false): void {
  const { played, last } = state.events;
  last[key(id)] = today;
  last[ANY] = played;
  if (optional) last[OPT] = played;
}
