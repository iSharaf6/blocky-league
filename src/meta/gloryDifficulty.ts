import { matchDifficulty } from './career';
import { DIFFICULTY_COIN_FACTOR } from './matchEconomy';

/**
 * ROAD TO GLORY's difficulty, the player's to lower (a player on CrazyGames: "I'm having a bit of trouble figuring out
 * how to change the game difficulty in Road to Glory"; others: "its so fucking hard", "the nemy gk is the best").
 *
 * The default never changes: AUTO (settings.gloryDifficulty -1, or missing) is the division's own level, as it always
 * was (meta/career.ts matchDifficulty: NORMAL in the lower divisions, HARD in the second, LEGEND at the top). A pick
 * is a ceiling: the AI plays at the pick or the division's level, whichever is lower, so a pick never makes a match
 * harder than the division's and never pays more. The coins follow Quick Match's rule (meta/matchEconomy.ts
 * DIFFICULTY_COIN_FACTOR): the level played against the division's own (EASY in a NORMAL division pays 80%).
 * Everyone who never touches it plays and earns exactly as before.
 */

/** AUTO: the division's own level. */
export const GLORY_AUTO = -1;

/** The stored pick made whole: AUTO, or a level 0 (EASY) .. 3 (LEGEND). */
export function gloryPick(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 3 ? raw : GLORY_AUTO;
}

/** The level (DIFFICULTIES index) a match in `division` is played at with this pick. */
export function gloryLevel(division: number, pick: unknown): number {
  const own = matchDifficulty(division);
  const p = gloryPick(pick);
  return p === GLORY_AUTO ? own : Math.min(own, p);
}

/** Is the pick easing this division's matches (the card says so, the coins are scaled)? */
export function gloryEased(division: number, pick: unknown): boolean {
  return gloryLevel(division, pick) < matchDifficulty(division);
}

/** What a match pays with this pick, against the division's own level (1 on AUTO; under 1 when eased). */
export function gloryCoinScale(division: number, pick: unknown): number {
  const own = matchDifficulty(division);
  const lvl = gloryLevel(division, pick);
  if (lvl >= own) return 1;
  return (DIFFICULTY_COIN_FACTOR[lvl] ?? 1) / (DIFFICULTY_COIN_FACTOR[own] ?? 1);
}

/** A match reward scaled for the pick (only its coins; AUTO hands it back untouched). */
export function gloryScaled<T extends { coins: number }>(r: T, division: number, pick: unknown): T {
  const k = gloryCoinScale(division, pick);
  return k >= 1 || r.coins <= 0 ? r : { ...r, coins: Math.round(r.coins * k) };
}

/**
 * The next pick on a tap of the match card's chip: one level easier each tap, down to EASY, then back to AUTO (the
 * division's own level). Stored as AUTO whenever it is the division's own level, so a promotion moves it up with him.
 */
export function nextGloryPick(division: number, pick: unknown): number {
  const lvl = gloryLevel(division, pick);
  return lvl <= 0 ? GLORY_AUTO : lvl - 1;
}
