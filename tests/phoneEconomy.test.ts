import { describe, expect, it } from 'vitest';
import { defaultSave } from '../src/core/save';
import { BOTTOM_DIVISION } from '../src/meta/career';
import { GEM_PRICES, addGems, gems } from '../src/meta/gems';
import { buySignaturePiece, signatureMissing, signaturePrice, signatureSets } from '../src/meta/pass';
import {
  SEASON_TIERS, activeTrack, claimAllSeason, openCycle, seasonAdvance, seasonOf, seasonTier, spillJourney, tierXp, unclaimedTiers, xpCounts,
} from '../src/meta/season';
import { FREE_AD_COINS, FREE_AD_COINS_TOP, freeAdCoins, owns } from '../src/meta/shop';

const NOW = new Date(2026, 11, 21, 12);

describe('XP past the last tier of the 30-day season', () => {
  const full = () => {
    const save = defaultSave();
    const s = seasonOf(save, NOW);
    openCycle(s, NOW);
    s.onCycle = true;
    return { save, s };
  };

  it('goes to the Journey, to the last point: none is wasted', () => {
    const { s } = full();
    const before = s.xp;
    const top = tierXp(SEASON_TIERS);
    const ups = seasonAdvance(s, top + 250, NOW);
    expect(ups).toHaveLength(SEASON_TIERS);
    expect(s.cycle!.xp).toBe(top);
    expect(s.xp).toBe(before + 250);
    expect(activeTrack(s)).toBe(s.cycle);
  });

  it('moves on to the next Journey when one is done, and its rewards can all still be claimed', () => {
    const { s } = full();
    const top = tierXp(SEASON_TIERS);
    seasonAdvance(s, top * 2, NOW);
    expect(seasonTier(s.xp)).toBe(SEASON_TIERS);
    const first = s.id;
    // Not claimed yet: it keeps its place, and the next one fills all the same.
    const next = spillJourney(s)!;
    seasonAdvance(s, 300, NOW);
    expect(s.id).toBe(first);
    expect(s.journeys![next].xp).toBe(300);
    expect(unclaimedTiers(s)).toHaveLength(SEASON_TIERS);
    expect(claimAllSeason(s)).toBeGreaterThan(0);
    seasonAdvance(s, 100, NOW);
    expect(s.id).not.toBe(first);
    expect(s.xp).toBe(400);
    expect(s.onCycle).toBe(true);
  });

  it('is never offered a boost that would earn nothing', () => {
    const { s } = full();
    expect(xpCounts(s)).toBe(true);
    for (let i = 0; i < 14; i++) { seasonAdvance(s, tierXp(SEASON_TIERS), NOW); claimAllSeason(s); }
    expect(spillJourney(s)).toBeNull();
    expect(xpCounts(s)).toBe(false);
    expect(() => seasonAdvance(s, 500, NOW)).not.toThrow();
  });
});

describe('gems buy one signature piece', () => {
  it('for good, at its price, never twice, and the rest of the set then costs less', () => {
    const save = defaultSave();
    const set = signatureSets()[0];
    expect(buySignaturePiece(save, set.id, 0)).toMatchObject({ ok: false, reason: 'no-gems' });
    addGems(save, 1000, 'test');
    const had = gems(save);
    const all = signaturePrice(save, set);
    expect(buySignaturePiece(save, set.id, 0)).toMatchObject({ ok: true, price: GEM_PRICES.signaturePiece });
    expect(gems(save)).toBe(had - GEM_PRICES.signaturePiece);
    expect(owns(save, set.items[0].cat, set.items[0].id)).toBe(true);
    expect(buySignaturePiece(save, set.id, 0)).toMatchObject({ ok: false, reason: 'maxed' });
    expect(gems(save)).toBe(had - GEM_PRICES.signaturePiece);
    expect(signatureMissing(save, set)).toHaveLength(5);
    expect(signaturePrice(save, set)).toBeLessThan(all);
    // Six by themselves are dearer than the six together: the set is the better deal, as its card says.
    expect(6 * GEM_PRICES.signaturePiece).toBeGreaterThan(GEM_PRICES.signatureCollection);
  });
});

describe("a watched ad's coins in the phone apps", () => {
  it('grow with the league, from what the web pays to the top', () => {
    expect(freeAdCoins(BOTTOM_DIVISION)).toBe(FREE_AD_COINS);
    expect(freeAdCoins(1)).toBe(FREE_AD_COINS_TOP);
    for (let d = 1; d < BOTTOM_DIVISION; d++) expect(freeAdCoins(d)).toBeGreaterThan(freeAdCoins(d + 1));
  });
});
