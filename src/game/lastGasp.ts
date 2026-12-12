import type { Side } from '../sim/types';

/**
 * LAST GASP! (the owner picked "Last-minute drama"): a goal in the final minute of the second half, 89:00 on the clock
 * and on through the added time, that wins the match or draws it level gets the dramatic version of the goal's show:
 * a hold and a short slow motion as the ball hits the net, the lens pushing in on it, a big banner (LAST GASP! for the
 * winner, LATE EQUALISER! for the leveller), the crowd going up louder and for longer, and the replay's goal-line shot
 * slowed right down as the ball crosses the line. game/matchSession.ts runs it; ui/lastGasp.ts draws the banner and
 * the clock chip's TENSION pulse.
 *
 * Presentation only: these rules read the sim and never write to it, and the slow motion is the session's own
 * presentation pace (how fast it steps the sim on screen, against the AI only), never the sim's clock or its step.
 * There is no extra time to cover: a cup tie level at full time goes straight to penalties (MatchConfig.knockout), so
 * the second half's last minute is the last minute there is.
 */
export type LastGaspKind = 'winner' | 'equaliser';

/** What the rules read: a Match, or a test's plain object. */
export interface GaspMatch {
  half: number;
  clock: number;
  phase: string;
  score: readonly number[];
  cfg: { halfLength: number };
  shootout?: unknown;
}

/** The final minute starts at this share of the second half: 89:00 on the clock (a 45 minute half on screen). */
export const LAST_MINUTE_FROM = 44 / 45;

/** The banner's words (capitals, no separators: docs/UX.md). */
export const LAST_GASP_TITLE: Readonly<Record<LastGaspKind, string>> = { winner: 'LAST GASP!', equaliser: 'LATE EQUALISER!' };

/** The impact's hold (60 Hz frames: the ordinary goal's is HIT_STOP.goal, 3). */
export const GASP_HOLD = 6;
/** The live slow motion after the hold: this long (s, real time) at this pace; a press ends it at once. */
export const GASP_SLOW_S = 0.9;
export const GASP_SLOW_RATE = 0.3;
/** The replay's goal-line shot plays at this pace from GASP_REPLAY_FROM s before the ball crosses the line to GASP_REPLAY_TO s after. */
export const GASP_REPLAY_RATE = 0.22;
export const GASP_REPLAY_FROM = 0.45;
export const GASP_REPLAY_TO = 0.4;
/** The scorers' fans stay on their feet this long (s; an ordinary goal's is 5). */
export const GASP_HYPE_S = 8;
/**
 * The banner's time on screen (s, real time): over the wide shot of the ball in the net, going as the lens cuts to the
 * scorer (never across his close-up) once it has been up GASP_BANNER_MIN_S, and GASP_BANNER_S at the most.
 */
export const GASP_BANNER_S = 2.4;
export const GASP_BANNER_MIN_S = 1.2;

/** The second half's final minute (89:00 on, added time included): never a shootout, never an endless half. */
export function inLastMinute(m: GaspMatch): boolean {
  const hl = m.cfg.halfLength;
  if (m.half !== 2 || m.shootout || !(hl > 0) || !Number.isFinite(hl) || hl >= Number.MAX_SAFE_INTEGER) return false;
  return m.clock >= hl * LAST_MINUTE_FROM;
}

/**
 * `side` has just scored (m.score already counts the goal, as it does when the 'goal' event is read): a last-gasp
 * winner (one up now), a late equaliser (level now), or neither (still behind, or further ahead).
 */
export function lastGaspOf(m: GaspMatch, side: Side): LastGaspKind | null {
  if (!inLastMinute(m)) return null;
  const mine = m.score[side];
  const theirs = m.score[side === 0 ? 1 : 0];
  if (mine === theirs + 1) return 'winner';
  if (mine === theirs) return 'equaliser';
  return null;
}

/**
 * The clock chip's TENSION pulse: the final minute while the ball can still be played or restarted (not through a
 * goal's celebration, the break or the whistle), with a goal or less in it either way.
 */
export function tenseOf(m: GaspMatch): boolean {
  if (m.phase !== 'play' && m.phase !== 'out' && m.phase !== 'restart' && m.phase !== 'kickoff') return false;
  if (!inLastMinute(m)) return false;
  return Math.abs(m.score[0] - m.score[1]) <= 1;
}
