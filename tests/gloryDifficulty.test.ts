/**
 * A player on CrazyGames: "I'm having a bit of trouble figuring out how to change the game difficulty in Road to Glory".
 * ROAD TO GLORY's AI level is now on the next-match card (a chip: a tap one level easier) and in SETTINGS (ROAD TO
 * GLORY AI). The default never moves (AUTO: the division's own level), a pick only ever eases the AI, and the coins
 * follow Quick Match's rule (meta/matchEconomy.ts DIFFICULTY_COIN_FACTOR): nobody can earn more than before.
 */
import { describe, expect, it } from 'vitest';
import { BOTTOM_DIVISION, TOP_DIVISION, matchDifficulty } from '../src/meta/career';
import { GLORY_AUTO, gloryCoinScale, gloryEased, gloryLevel, gloryPick, gloryScaled, nextGloryPick } from '../src/meta/gloryDifficulty';
import { DIFFICULTY_COIN_FACTOR, standardCoinReward } from '../src/meta/matchEconomy';
import { defaultSave } from '../src/core/save';

declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');

const divisions = Array.from({ length: BOTTOM_DIVISION - TOP_DIVISION + 1 }, (_, i) => TOP_DIVISION + i);

describe('Road to Glory difficulty', () => {
  it('AUTO (a new save, an old save) plays every division at its own level and pays exactly as before', () => {
    const s = defaultSave();
    expect(s.settings.gloryDifficulty).toBeUndefined();
    for (const d of divisions) {
      for (const pick of [undefined, GLORY_AUTO, 'x', 7, 1.5, -3]) {
        expect(gloryLevel(d, pick)).toBe(matchDifficulty(d));
        expect(gloryCoinScale(d, pick)).toBe(1);
        expect(gloryEased(d, pick)).toBe(false);
      }
      const r = { coins: 420, label: 'WIN BONUS' };
      expect(gloryScaled(r, d, undefined)).toBe(r);
    }
  });

  it('a pick is a ceiling: never harder than the division, never paying more', () => {
    for (const d of divisions) {
      const own = matchDifficulty(d);
      for (let p = 0; p <= 3; p++) {
        expect(gloryLevel(d, p)).toBe(Math.min(own, p));
        expect(gloryCoinScale(d, p)).toBeLessThanOrEqual(1);
        expect(gloryEased(d, p)).toBe(p < own);
      }
    }
  });

  it('the coins follow Quick Match: the level played against the division own level', () => {
    expect(DIFFICULTY_COIN_FACTOR).toEqual([0.8, 1, 1.25, 1.45]);
    // (Quick Match pays by the same table: unchanged.)
    expect(standardCoinReward(2, 1, 0).coins).toBe(Math.round((110 + 24) * 0.8));
    const bottom = BOTTOM_DIVISION;
    expect(matchDifficulty(bottom)).toBe(1);
    expect(gloryCoinScale(bottom, 0)).toBeCloseTo(0.8);
    expect(matchDifficulty(TOP_DIVISION)).toBe(3);
    expect(gloryCoinScale(TOP_DIVISION, 0)).toBeCloseTo(0.8 / 1.45);
    expect(gloryCoinScale(TOP_DIVISION, 2)).toBeCloseTo(1.25 / 1.45);
    expect(gloryScaled({ coins: 1000, label: 'WIN BONUS' }, bottom, 0)).toEqual({ coins: 800, label: 'WIN BONUS' });
    // Nothing to scale on a walk-off or a settled fixture.
    expect(gloryScaled({ coins: 0, label: 'MATCH ALREADY SETTLED' }, bottom, 0).coins).toBe(0);
  });

  it('the card chip goes one level easier a tap, down to EASY, then back to AUTO', () => {
    expect(nextGloryPick(BOTTOM_DIVISION, GLORY_AUTO)).toBe(0);
    expect(nextGloryPick(BOTTOM_DIVISION, 0)).toBe(GLORY_AUTO);
    const seen: number[] = [];
    let p: number = GLORY_AUTO;
    for (let i = 0; i < 4; i++) {
      p = nextGloryPick(TOP_DIVISION, p);
      seen.push(p);
    }
    expect(seen).toEqual([2, 1, 0, GLORY_AUTO]);
    expect(gloryPick(2)).toBe(2);
    expect(gloryPick(null)).toBe(GLORY_AUTO);
  });

  it('every Road to Glory match starts at the pick and pays through it; the card and SETTINGS show it', () => {
    const career = readFileSync('src/ui/career.ts', 'utf8');
    expect(career).not.toContain('difficulty: matchDifficulty(');
    expect(career.match(/difficulty: gloryLevel\((division|TOP_DIVISION), pick\)/g)).toHaveLength(3);
    expect(career.match(/gloryScaled\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(career.match(/\$\{diffChip\(app, (season\.division|division|TOP_DIVISION)\)\}/g)).toHaveLength(3);
    const menus = readFileSync('src/ui/menus.ts', 'utf8');
    expect(menus).toContain('<button data-k="gloryDifficulty"></button>');
    expect(menus).toContain("gloryDifficulty: 'ROAD TO GLORY AI'");
  });
});
