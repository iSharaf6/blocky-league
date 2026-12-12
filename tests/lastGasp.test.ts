import { describe, expect, it } from 'vitest';
import { LAST_GASP_TITLE, LAST_MINUTE_FROM, inLastMinute, lastGaspOf, tenseOf, type GaspMatch } from '../src/game/lastGasp';

/** A match `secondsIn` into `half` of a 120 s half (89:00 on the clock is 117.33 s), with the score after the goal. */
const at = (half: number, secondsIn: number, score: [number, number], phase = 'goal', shootout?: unknown): GaspMatch => ({
  half, clock: secondsIn, phase, score, cfg: { halfLength: 120 }, shootout,
});
const MIN89 = 120 * LAST_MINUTE_FROM;

describe('LAST GASP trigger rules', () => {
  it('starts the final minute at 89:00 and keeps it through added time, second half only', () => {
    expect(inLastMinute(at(2, MIN89 - 0.05, [0, 0]))).toBe(false);
    expect(inLastMinute(at(2, MIN89, [0, 0]))).toBe(true);
    expect(inLastMinute(at(2, 120, [0, 0]))).toBe(true);
    expect(inLastMinute(at(2, 123.5, [0, 0]))).toBe(true);
    expect(inLastMinute(at(1, 119, [0, 0]))).toBe(false);
    expect(inLastMinute(at(1, 123, [0, 0]))).toBe(false);
    expect(inLastMinute(at(2, 119, [0, 0], 'shootout', { stage: 0 }))).toBe(false);
    expect(inLastMinute({ ...at(2, 1e9, [0, 0]), cfg: { halfLength: Number.MAX_SAFE_INTEGER } })).toBe(false);
  });

  it('calls the goal that takes the lead a LAST GASP winner and the one that levels a LATE EQUALISER, for either side', () => {
    expect(lastGaspOf(at(2, 118, [2, 1]), 0)).toBe('winner');
    expect(lastGaspOf(at(2, 121, [1, 2]), 1)).toBe('winner');
    expect(lastGaspOf(at(2, 118, [1, 1]), 0)).toBe('equaliser');
    expect(lastGaspOf(at(2, 122, [3, 3]), 1)).toBe('equaliser');
    expect(LAST_GASP_TITLE.winner).toBe('LAST GASP!');
    expect(LAST_GASP_TITLE.equaliser).toBe('LATE EQUALISER!');
  });

  it('leaves every other goal alone: too early, a consolation, a lead already won, the first half', () => {
    expect(lastGaspOf(at(2, MIN89 - 0.5, [2, 1]), 0)).toBeNull();
    expect(lastGaspOf(at(2, 118, [1, 3]), 0)).toBeNull();
    expect(lastGaspOf(at(2, 118, [3, 1]), 0)).toBeNull();
    expect(lastGaspOf(at(1, 119, [1, 0]), 0)).toBeNull();
    // A golden goal worth two from one down is a winner; from two down, an equaliser.
    expect(lastGaspOf(at(2, 118, [2, 1]), 0)).toBe('winner');
    expect(lastGaspOf(at(2, 118, [2, 2]), 0)).toBe('equaliser');
  });

  it('keeps the banner words upper case with no separators or emojis', () => {
    for (const t of Object.values(LAST_GASP_TITLE)) {
      expect(t).toBe(t.toUpperCase());
      expect(t).toMatch(/^[A-Z !]+$/);
    }
  });

  it('pulses the clock only in the final minute of live play with a goal or less in it', () => {
    expect(tenseOf(at(2, 118, [1, 1], 'play'))).toBe(true);
    expect(tenseOf(at(2, 118, [0, 1], 'out'))).toBe(true);
    expect(tenseOf(at(2, 121, [2, 1], 'restart'))).toBe(true);
    expect(tenseOf(at(2, 118, [3, 1], 'play'))).toBe(false);
    expect(tenseOf(at(2, 100, [1, 1], 'play'))).toBe(false);
    expect(tenseOf(at(2, 118, [1, 1], 'goal'))).toBe(false);
    expect(tenseOf(at(2, 121, [1, 1], 'fulltime'))).toBe(false);
    expect(tenseOf(at(1, 118, [1, 1], 'play'))).toBe(false);
  });
});
