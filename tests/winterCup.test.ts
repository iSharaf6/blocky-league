import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSave, importSave, normalizeSettings, type SaveData } from '../src/core/save';
import { isBannedStripe } from '../src/core/noStripeClash';
import {
  BOTTOM_DIVISION, MATCHDAYS, createClub, cupDue, divisionLevel, matchDifficulty, migrateCareer, newSeason, nextMatch, resolveCupTie, resolveMatchday,
  type CareerState,
} from '../src/meta/career';
import { KIT_COLORS } from '../src/meta/data';
import { tryPool } from '../src/meta/comeback';
import { buyItem, equipItem, equippedId, itemTier, owns, shopItem, shopItems } from '../src/meta/shop';
import {
  WINTER_AFTER, WINTER_BALL_WINS, WINTER_FIRST_DAY, WINTER_LAST_DAY, WINTER_PRIZE_TOTAL, WINTER_ROUNDS, WINTER_ROUND_COINS, WINTER_WEATHER,
  defaultWinter, joinWinter, normalizeWinter, readSeasonWinter, resolveWinterTie, winterCountdown, winterDaysLeft, winterDue, winterLive, winterOf,
  winterSchedule,
} from '../src/meta/winterCup';
import { BALL_SKINS } from '../src/render/characters';
import { kitDesign } from '../src/render/kitDesigns';
import { WEATHER_KINDS } from '../src/sim/weather';
import type { Kit } from '../src/sim/types';

const KIT: Kit = { shirt: KIT_COLORS.green, shirt2: KIT_COLORS.white, pattern: 'plain', shorts: KIT_COLORS.white, socks: KIT_COLORS.green, gk: 0 };
const LIVE = '2026-12-20';

/** The fake clock: noon on a local calendar day. */
function at(day: string): void {
  const [y, m, d] = day.split('-').map(Number);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(y, m - 1, d, 12));
}

afterEach(() => {
  vi.useRealTimers();
});

function career(seed = 11): CareerState {
  const st = migrateCareer(null, seed);
  st.club = createClub({ name: 'Frost Town', short: 'FRT', kit: KIT, formation: '4-4-2' }, seed);
  newSeason(st, BOTTOM_DIVISION, 1);
  return st;
}

/**
 * Play the season out (every tie won 2:0, the league too), as ui/career.ts does: whatever nextMatch offers. Returns
 * what was played, in order.
 */
function playSeason(st: CareerState, save: SaveData, winterWins = true): string[] {
  const played: string[] = [];
  for (let guard = 0; guard < 60; guard++) {
    const nm = nextMatch(st);
    if (!nm) break;
    played.push(nm.competition === 'league' ? `L${nm.md + 1}` : `${nm.competition}${nm.cupRound}`);
    if (nm.competition === 'cup') resolveCupTie(st, 2, 0, true);
    else if (nm.competition === 'winter') resolveWinterTie(st, save, winterWins ? 2 : 0, winterWins ? 0 : 2, winterWins);
    else resolveMatchday(st, save, st.season!.matchday, nm.userHome ? 2 : 0, nm.userHome ? 0 : 2);
  }
  return played;
}

describe('the dates (a fake clock, the player\'s local date)', () => {
  it('is off before the first day, on from it to the last day included, and off after', () => {
    at('2026-12-11');
    expect(winterLive()).toBe(false);
    expect(winterDaysLeft()).toBe(0);
    expect(winterCountdown()).toBe('');
    at(WINTER_FIRST_DAY);
    expect(winterLive()).toBe(true);
    expect(winterCountdown()).toBe('27 DAYS LEFT');
    at('2026-12-25');
    expect(winterCountdown()).toBe('14 DAYS LEFT');
    at('2027-01-06');
    expect(winterCountdown()).toBe('2 DAYS LEFT');
    at(WINTER_LAST_DAY);
    expect(winterLive()).toBe(true);
    expect(winterDaysLeft()).toBe(1);
    expect(winterCountdown()).toBe('LAST DAY');
    at('2027-01-08');
    expect(winterLive()).toBe(false);
    expect(winterCountdown()).toBe('');
  });

  it('counts by the calendar day, just before and just after midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 7, 23, 59));
    expect(winterCountdown()).toBe('LAST DAY');
    vi.setSystemTime(new Date(2027, 0, 8, 0, 1));
    expect(winterLive()).toBe(false);
    vi.setSystemTime(new Date(2026, 11, 12, 0, 1));
    expect(winterLive()).toBe(true);
  });

  it('gives a season its cup only while the event is on, and stops offering ties once it is over', () => {
    at('2026-12-11');
    const before = career();
    expect(joinWinter(before)).toBe(false);
    expect(before.season!.winter).toBeUndefined();
    at(LIVE);
    const st = career();
    expect(joinWinter(st)).toBe(true);
    expect(joinWinter(st)).toBe(false);
    resolveMatchday(st, defaultSave(), 0, 1, 0);
    expect(winterDue(st)).toBe(0);
    expect(nextMatch(st)?.competition).toBe('winter');
    // The event ends with a tie due: the league simply goes on.
    at('2027-01-08');
    expect(winterDue(st)).toBe(-1);
    expect(nextMatch(st)?.competition).toBe('league');
    expect(resolveMatchday(st, defaultSave(), 1, 1, 0)).toBe(true);
    expect(joinWinter(career(12))).toBe(false);
  });
});

describe('inside the ROAD TO GLORY season', () => {
  it('draws four generated clubs at the division\'s own level; the ties play at the league\'s own difficulty, in the snow', () => {
    at(LIVE);
    const st = career();
    joinWinter(st);
    const w = st.season!.winter!;
    expect(w.clubs).toHaveLength(WINTER_ROUNDS);
    expect(w.after).toEqual([...WINTER_AFTER]);
    expect(new Set(w.clubs.map((c) => c.short)).size).toBe(WINTER_ROUNDS);
    for (const c of w.clubs) {
      expect(c.level).toBe(divisionLevel(BOTTOM_DIVISION));
      expect(c.short).not.toBe('FRT');
      expect(st.season!.rivals.some((r) => r.name === c.name || r.short === c.short)).toBe(false);
    }
    // (The same season always draws the same cup.)
    const again = career();
    joinWinter(again);
    expect(again.season!.winter).toEqual(w);
    expect(WEATHER_KINDS).toContain(WINTER_WEATHER);
    expect(matchDifficulty(BOTTOM_DIVISION)).toBe(matchDifficulty(st.season!.division));
  });

  it('sits between league matchdays without moving a league fixture or changing the season\'s length', () => {
    at(LIVE);
    const save = defaultSave();
    const plain = career(21);
    const withCup = career(21);
    joinWinter(withCup);
    const fixtures = JSON.stringify(plain.season!.fixtures);
    expect(JSON.stringify(withCup.season!.fixtures)).toBe(fixtures);
    const a = playSeason(plain, defaultSave());
    const b = playSeason(withCup, save);
    // The same league, result for result, and the same 14 matchdays.
    expect(JSON.stringify(withCup.season!.fixtures)).toBe(JSON.stringify(plain.season!.fixtures));
    expect(withCup.season!.matchday).toBe(MATCHDAYS);
    expect(a.filter((x) => x.startsWith('L'))).toEqual(b.filter((x) => x.startsWith('L')));
    expect(b.filter((x) => x.startsWith('L'))).toHaveLength(MATCHDAYS);
    // The four ties came after league matchdays 1, 3, 6 and 10.
    expect(b.filter((x) => x.startsWith('winter'))).toEqual(['winter0', 'winter1', 'winter2', 'winter3']);
    for (let i = 0; i < WINTER_ROUNDS; i++) {
      const at = b.indexOf(`winter${i}`);
      expect(at).toBeGreaterThan(b.indexOf(`L${WINTER_AFTER[i]}`));
      expect(at).toBeLessThan(b.indexOf(`L${WINTER_AFTER[i] + 1}`));
    }
    expect(withCup.season!.winter!.status).toBe('won');
  });

  it('the league can\'t be played over a tie that is due', () => {
    at(LIVE);
    const st = career(5);
    joinWinter(st);
    const save = defaultSave();
    resolveMatchday(st, save, 0, 1, 0);
    expect(winterDue(st)).toBe(0);
    expect(resolveMatchday(st, save, 1, 1, 0)).toBe(false);
    expect(st.season!.matchday).toBe(1);
    expect(nextMatch(st)).toMatchObject({ competition: 'winter', label: 'WINTER CUP LAST 16', cupRound: 0, userHome: true });
  });

  it('a season the event finds part-way gets every round before its last league matchday', () => {
    expect(winterSchedule(0)).toEqual([1, 3, 6, 10]);
    expect(winterSchedule(5)).toEqual([5, 7, 10, 13]);
    expect(winterSchedule(12)).toEqual([12, 13, 13, 13]);
    for (let m = 0; m < MATCHDAYS; m++) for (const a of winterSchedule(m)) expect(a).toBeLessThan(MATCHDAYS);
    at(LIVE);
    const st = career(8);
    st.season!.matchday = MATCHDAYS;
    expect(joinWinter(st)).toBe(false);
  });

  it('a loss knocks you out for the season; a walk off is a 3:0 defeat', () => {
    at(LIVE);
    const st = career(9);
    joinWinter(st);
    const save = defaultSave();
    resolveMatchday(st, save, 0, 1, 0);
    const out = resolveWinterTie(st, save, 1, 1, false, [3, 4])!;
    expect(out).toMatchObject({ round: 1, won: false, coins: 0, champion: false });
    expect(st.season!.winter!.status).toBe('out');
    expect(st.season!.winter!.results[0]).toMatchObject({ my: 1, their: 1, pens: [3, 4], won: false });
    expect(winterDue(st)).toBe(-1);
    expect(resolveWinterTie(st, save, 2, 0, true)).toBeNull();
    const st2 = career(10);
    joinWinter(st2);
    resolveMatchday(st2, save, 0, 1, 0);
    expect(resolveWinterTie(st2, save, 5, 0, true, null, true)).toMatchObject({ won: false });
    expect(st2.season!.winter!.results[0]).toMatchObject({ my: 0, their: 3, forfeit: true });
  });
});

describe('the prizes and the coins', () => {
  it('the ball for 2 tie wins in all, the kit for lifting the cup; small coins for each round won', () => {
    at(LIVE);
    const save = defaultSave();
    const wallet = save.coins;
    const st = career(31);
    joinWinter(st);
    resolveMatchday(st, save, 0, 1, 0);
    const first = resolveWinterTie(st, save, 2, 0, true)!;
    expect(first).toMatchObject({ round: 1, won: true, coins: WINTER_ROUND_COINS[0], ball: false });
    expect(owns(save, 'ball', 'winter')).toBe(false);
    const coinsBefore = save.coins;
    playSeason(st, save);
    const tot = winterOf(save);
    expect(tot.wins).toBe(WINTER_ROUNDS);
    expect(tot.cups).toBe(1);
    expect(tot.coins).toBe(WINTER_PRIZE_TOTAL);
    expect(WINTER_PRIZE_TOTAL).toBe(375);
    expect(owns(save, 'ball', 'winter')).toBe(true);
    expect(owns(save, 'kit', 'winter')).toBe(true);
    expect(st.season!.winter!.celebrated).toBe(false);
    // (The round's coins are paid by the match's reward at full time, ui/career.ts: the rules only count them.)
    expect(save.coins - coinsBefore).toBeGreaterThanOrEqual(0);
    expect(wallet).toBe(defaultSave().coins);
    expect(WINTER_BALL_WINS).toBe(2);
  });

  it('the prizes are never sold: not for coins, not on a deal, not as a free try, and hidden in the shop until earned', () => {
    const s = defaultSave();
    s.coins = 1e6;
    for (const cat of ['ball', 'kit'] as const) {
      const it = shopItem(cat, 'winter')!;
      expect(it.pass).toBe(true);
      expect(it.event).toBe('WINTER CUP');
      expect(it.price).toBe(0);
      expect(itemTier(it)).toBe('event');
      expect(owns(s, cat, 'winter')).toBe(false);
      expect(buyItem(s, cat, 'winter')).toMatchObject({ ok: false });
      expect(equipItem(s, cat, 'winter')).toBe(false);
    }
    expect(tryPool(s).some((it) => it.id === 'winter')).toBe(false);
    expect(shopItems().filter((i) => i.event).map((i) => `${i.cat}:${i.id}`).sort()).toEqual(['ball:winter', 'kit:winter']);
    expect(BALL_SKINS).toContain('winter');
  });

  it('the Winter kit is snow white and ice with a snowflake, never blue and red stripes', () => {
    const k = kitDesign('winter')!;
    expect(k.pattern).toBe('plain');
    expect(isBannedStripe([k.shirt, k.shirt2], k.pattern)).toBe(false);
    const rgb = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    expect(Math.min(...rgb(k.shirt))).toBeGreaterThan(230);
    for (const c of [k.shirt, k.shirt2, k.shorts, k.socks, k.ink]) {
      const [r, g, b] = rgb(c);
      expect(r > g + 40 && r > b + 40).toBe(false);
    }
  });
});

describe('saves', () => {
  it('a career with a Winter Cup comes back whole, and an older season (none) loads as before', () => {
    at(LIVE);
    const save = defaultSave();
    const st = career(41);
    const old = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(old.season!.winter).toBeUndefined();
    expect(JSON.stringify(old.season!.fixtures)).toBe(JSON.stringify(st.season!.fixtures));
    joinWinter(st);
    resolveMatchday(st, save, 0, 1, 0);
    resolveWinterTie(st, save, 1, 0, true);
    const back = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(back.season!.winter).toEqual(st.season!.winter);
    expect(readSeasonWinter(JSON.parse(JSON.stringify(st.season!.winter)))).toEqual(st.season!.winter);
  });

  it('a damaged season cup reads as none, and is not drawn again that season', () => {
    at(LIVE);
    const st = career(42);
    const raw = JSON.parse(JSON.stringify(st));
    raw.season.winter = { event: 'winter2026', clubs: 'x' };
    const back = migrateCareer(raw, 1);
    expect(back.season!.winter).toBeNull();
    expect(joinWinter(back)).toBe(false);
    expect(back.season!.matchday).toBe(st.season!.matchday);
  });

  it('the event\'s totals are additive in the save: an old save has none, a stored one comes back', () => {
    const old = defaultSave() as unknown as Record<string, unknown>;
    delete old.winter;
    const loaded = importSave(JSON.stringify(old))!;
    expect(loaded.winter).toBeUndefined();
    const s = defaultSave();
    winterOf(s).wins = 3;
    expect(importSave(JSON.stringify(s))!.winter).toEqual(s.winter);
    expect(normalizeWinter({ event: 'summer2027', wins: 9 })).toEqual(defaultWinter());
    expect(normalizeWinter({ event: 'winter2026', wins: -3, cups: 'x' })).toEqual(defaultWinter());
    // An equipped Winter ball survives a reload.
    expect(normalizeSettings({ ...defaultSave().settings, ballSkin: 'winter' }).ballSkin).toBe('winter');
  });

  it('prizes earned are kept after the event', () => {
    at(LIVE);
    const save = defaultSave();
    const st = career(43);
    joinWinter(st);
    playSeason(st, save);
    equipItem(save, 'ball', 'winter');
    at('2027-02-01');
    const back = importSave(JSON.stringify(save))!;
    expect(owns(back, 'ball', 'winter')).toBe(true);
    expect(owns(back, 'kit', 'winter')).toBe(true);
    expect(equippedId(back, 'ball')).toBe('winter');
    expect(cupDue(st)).toBe(-1);
  });
});
