import { beforeEach, describe, expect, it } from 'vitest';
import {
  TIFO_S, bigTifoMatch, noteTifoShown, resetTifoSession, tifoCaption, tifoDisplayDue, tifoRaiseAt, tifoRange, tifoShot, tifoShowDue,
  type TifoFacts,
} from '../src/game/tifoShow';
import { EVERYDAY_TIFOS, GRAND_TIFOS, TIFO_DESIGNS, lowTifo, pickTifo, tifoColours, type TifoStand } from '../src/render/tifoDesigns';
import { BANNER_TEMPLATES, bannerTexts } from '../src/render/stadium';
import { isBlueRedPair } from '../src/core/noStripeClash';
import { HALF_L, HALF_W } from '../src/sim/constants';

const home = (over: Partial<TifoFacts> = {}): TifoFacts => ({
  humanSide: 0, level: 3, attendance: 0.7, hasStand: true, ...over,
});

describe('the tifo design', () => {
  it('is the same for the same match seed and club, and spreads over the designs', () => {
    expect(pickTifo(1234, 'Harbour Town', true)).toBe(pickTifo(1234, 'harbour town ', true));
    const seen = new Set<string>();
    for (let s = 0; s < 400; s++) seen.add(pickTifo(s * 7919, 'Harbour Town', true));
    expect([...seen].sort()).toEqual([...GRAND_TIFOS].sort());
    const everyday = new Set<string>();
    for (let s = 0; s < 400; s++) everyday.add(pickTifo(s * 7919, 'Harbour Town', false));
    expect([...everyday].sort()).toEqual([...EVERYDAY_TIFOS].sort());
  });

  it('gives the big matches the grand ones and covers every design between them', () => {
    for (let s = 0; s < 200; s++) {
      expect(GRAND_TIFOS).toContain(pickTifo(s, 'Mill Lane', true));
      expect(EVERYDAY_TIFOS).toContain(pickTifo(s, 'Mill Lane', false));
    }
    expect(new Set([...GRAND_TIFOS, ...EVERYDAY_TIFOS]).size).toBe(TIFO_DESIGNS.length);
  });

  it('is a simple one on LOW graphics', () => {
    for (let s = 0; s < 200; s++) expect(['mosaic', 'unroll', 'twotier', 'shirt']).toContain(pickTifo(s, 'Mill Lane', s % 2 === 0, 'low'));
    expect(lowTifo('scarves')).toBe('mosaic');
    expect(lowTifo('figure')).toBe('mosaic');
    expect(lowTifo('ticker')).toBe('mosaic');
  });

  it('never lays blue and red in bands, whatever the kit', () => {
    const blues = [0x1f4fd8, 0x2230d6, 0x3a72ff, 0x0b2a8a];
    const reds = [0xd8283a, 0xa50044, 0xe8443a, 0x8a1020];
    for (const a of blues) for (const b of reds) {
      for (const [s1, s2] of [[a, b], [b, a]]) {
        const { c1, c2 } = tifoColours({ shirt: s1, shirt2: s2, pattern: 'stripes', shorts: 0, socks: 0, gk: 0 });
        expect(isBlueRedPair(c1, c2)).toBe(false);
      }
    }
  });

  it('says only the approved family-friendly cheers', () => {
    const allowed = BANNER_TEMPLATES.map((t) => new RegExp(`^${t.replace('!', '\\!').replace(/NAME|SHORT/g, '[A-Z0-9 ]+')}$`));
    for (const [name, short] of [['Harbour Town', 'HAR'], ['A', 'A'], ['Very Long Club Name United', 'VLC']]) {
      const [a, b] = bannerTexts(name, short, 'Away', 'AWY');
      for (const s of [a, b]) expect(allowed.some((re) => re.test(s))).toBe(true);
    }
    expect(tifoCaption('Harbour Town ')).toBe('THE HARBOUR TOWN FANS');
  });
});

describe('the TIFO cut-scene', () => {
  beforeEach(() => resetTifoSession());

  it('plays at every big home match', () => {
    for (const big of [{ knockout: true }, { occasion: 'derby' as const }, { occasion: 'top' as const }, { level: 5, attendance: 0.95 }]) {
      const f = home(big);
      expect(bigTifoMatch(f)).toBe(true);
      expect(tifoShowDue(f)).toBe(true);
      noteTifoShown(true);
      expect(tifoShowDue(f)).toBe(true);
    }
  });

  it('plays at most once a session at an ordinary home match', () => {
    const f = home();
    expect(bigTifoMatch(f)).toBe(false);
    expect(tifoShowDue(f)).toBe(true);
    noteTifoShown(false);
    expect(tifoShowDue(f)).toBe(false);
    expect(tifoDisplayDue(f)).toBe(false);
    // (A big one still plays after it.)
    expect(tifoShowDue(home({ knockout: true }))).toBe(true);
  });

  it('never plays in the tutorial, a first match, a moment, online, without an intro, away, or with no stand', () => {
    const big = { knockout: true };
    expect(tifoShowDue(home({ ...big, tutorial: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, firstMatch: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, scenario: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, humanSides: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, skipIntro: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, demo: true }))).toBe(false);
    expect(tifoShowDue(home({ ...big, hasStand: false }))).toBe(false);
    expect(tifoShowDue(home({ ...big, humanSide: 1 }))).toBe(false);
    expect(tifoShowDue(home({ ...big, humanSide: -1 }))).toBe(false);
    // The tutorial's own match shows no tifo at all; a big away match's home fans still raise theirs.
    expect(tifoDisplayDue(home({ ...big, tutorial: true }))).toBe(false);
    expect(tifoDisplayDue(home({ ...big, humanSide: 1 }))).toBe(true);
    expect(tifoDisplayDue(home({ ...big, scenario: true }))).toBe(false);
    expect(tifoDisplayDue(home({ humanSide: 1 }))).toBe(false);
  });

  it('raises the tifo in the first two thirds and frames the stand from the pitch', () => {
    expect(tifoRaiseAt(0)).toBe(0);
    expect(tifoRaiseAt(0.7)).toBe(1);
    expect(TIFO_S).toBeGreaterThanOrEqual(3.5);
    expect(TIFO_S).toBeLessThanOrEqual(4.5);
    const rows = Array.from({ length: 11 }, (_, i) => ({ d: i * 0.86, h: 0.9 + i * 0.56, tier: 1 }));
    const ends: TifoStand[] = [
      { side: 'left', front: HALF_L + 6.2, span: HALF_W + 4, rows },
      { side: 'far', front: HALF_W + 5.6, span: HALF_L + 5, rows },
    ];
    for (const st of ends) {
      const range = tifoRange(st, null);
      for (let k = 0; k <= 1; k += 0.05) {
        const s = tifoShot(k, st, range, { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 30 });
        // The lens over the grass in front of the stand, never in it; the aim at the stand.
        expect(Math.abs(s.px)).toBeLessThan(HALF_L + 2);
        expect(Math.abs(s.pz)).toBeLessThan(HALF_W + 2);
        expect(s.py).toBeGreaterThan(1.5);
        const lensOut = st.side === 'left' ? -s.px : -s.pz;
        const aimOut = st.side === 'left' ? -s.tx : -s.tz;
        expect(aimOut).toBeGreaterThan(lensOut);
      }
    }
  });

  it('keeps clear of a bought tifo on the main stand', () => {
    const rows = [{ d: 0, h: 0.9, tier: 1 }];
    const st: TifoStand = { side: 'far', front: HALF_W + 5.6, span: HALF_L + 5, rows };
    const r = tifoRange(st, { a0: -30, a1: -2 });
    expect(r.a0).toBeGreaterThanOrEqual(-1);
    expect(r.a1 - r.a0).toBeGreaterThanOrEqual(8);
    const end = tifoRange({ ...st, side: 'left', span: HALF_W + 4 }, null);
    expect(end.a1 - end.a0).toBeGreaterThan(60);
  });
});
