/**
 * The 30-day PASS SEASON (v1.2.0: meta/season.ts cycle, meta/pass.ts tickPassSeason): one player's own clock, a fresh
 * 30-tier track every 30 days with two PASS AWARDS, bought once a season, and nothing earned or paid for ever lost.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSave, importSave, normalizeIap, type SaveData } from '../src/core/save';
import {
  AWARD_TIERS, BOOST_DAILY, CYCLE_DAYS, CYCLE_THEMES, SEASON_TIERS, activeTrack, armBoost, boostArmed, boostLeft, claimAllSeason, cycleIndex,
  cycleLabel, journeyList, matchAdvance, normalizeSeason, passDaysLeft, passReward, rollSeason, seasonAdvance, seasonName, seasonOf,
  seasonPending, seasonReward, seasonTheme, seasonTier, seasonTitles, selectCycle, selectJourney, tierXp, type SeasonState,
} from '../src/meta/season';
import {
  AWARD_OWNED_COINS, FREE_TRACK_GEMS, PASS_TRACK_GEMS, buyPassWithGems, claimAllPass, claimPassTier, passActive, passTarget, passTotals,
  syncSeasonGems, tickPassSeason,
} from '../src/meta/pass';
import { cycleAwards } from '../src/meta/passAwards';
import { GEM_PRICES, PASS_GEMS, SEASON_GEMS, addGems, gems } from '../src/meta/gems';
import { grantItem, owns } from '../src/meta/shop';
import { recordMatchMeta } from '../src/meta/mastery';
import { PRODUCT_PASS, applyPurchase, entryOf } from '../src/platform/iap';
import { seasonCard } from '../src/ui/hubInfo';

const DAY = 86_400_000;
/** The player's first load of v1.2.0. */
const T0 = new Date(2026, 11, 13, 12, 0);
const at = (days: number, hours = 0): Date => new Date(T0.getTime() + days * DAY + hours * 3_600_000);
const NONE = { goals: 0, assists: 0, passes: 0, tackles: 0, cleanSheet: false, skills: 0, saves: 0 };

/** A save as v1.1 left it: a Journey with some progress, opened on v1.2.0 at T0. */
function freshSave(): SaveData {
  const save = defaultSave();
  save.season = normalizeSeason({ id: 'journey-03', xp: 500, claimed: [1, 2], titles: [], carry: null, pass: false, passClaimed: [], carryItems: [] });
  return save;
}
function opened(): SaveData {
  const save = freshSave();
  expect(tickPassSeason(save, T0)).toBe(true);
  return save;
}
const cyc = (save: SaveData) => seasonOf(save).cycle!;

afterEach(() => {
  vi.useRealTimers();
});

describe('the clock', () => {
  it('opens on the first load: cycle 0 from now, the XP on it, the clock written to the gem ledger', () => {
    const save = opened();
    const s = seasonOf(save);
    expect(s.cycle).toEqual({ id: 'cycle-0', n: 0, start: T0.getTime(), xp: 0, claimed: [], pass: false, passClaimed: [] });
    expect(s.onCycle).toBe(true);
    expect(activeTrack(s)).toBe(s.cycle);
    expect(save.gems!.claimed).toContain(`passclock:${T0.getTime()}`);
    // The Journey is untouched.
    expect(s.id).toBe('journey-03');
    expect(s.xp).toBe(500);
    expect(s.claimed).toEqual([1, 2]);
    // Again: nothing to do.
    expect(tickPassSeason(save, at(0, 5))).toBe(false);
  });

  it('cycle = floor(days / 30): day 29 is still cycle 0, day 30 opens cycle 1, day 31 is in it', () => {
    const start = T0.getTime();
    expect(cycleIndex(start, at(29, 23))).toBe(0);
    expect(cycleIndex(start, at(30))).toBe(1);
    expect(cycleIndex(start, at(31))).toBe(1);
    const save = opened();
    const s = seasonOf(save);
    expect(passDaysLeft(s, T0)).toBe(30);
    expect(passDaysLeft(s, at(29))).toBe(1);
    expect(rollSeason(s, at(29, 23))).toBe(false);
    expect(s.cycle!.n).toBe(0);
    expect(rollSeason(s, at(30))).toBe(true);
    expect(s.cycle!.n).toBe(1);
    expect(s.cycle!.id).toBe('cycle-1');
    expect(s.cycle!.start).toBe(start);
    expect(passDaysLeft(s, at(30))).toBe(30);
    expect(rollSeason(s, at(31))).toBe(false);
    expect(passDaysLeft(s, at(31))).toBe(29);
  });

  it('never goes back when the device clock is set back, and never shows more than 30 days', () => {
    const save = opened();
    const s = seasonOf(save);
    seasonAdvance(s, 600, at(1));
    rollSeason(s, at(45));
    expect(s.cycle!.n).toBe(1);
    const before = JSON.stringify(s);
    expect(rollSeason(s, at(10))).toBe(false);
    expect(rollSeason(s, at(-400))).toBe(false);
    expect(tickPassSeason(save, at(-400))).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
    expect(passDaysLeft(s, at(-400))).toBe(30);
    expect(passDaysLeft(s, at(10))).toBe(30);
    // Ended exactly at its time: 0, never negative.
    expect(passDaysLeft(s, at(60))).toBe(0);
  });

  it('a long absence opens only the season now running: the missed ones are skipped, the last one carried', () => {
    const save = opened();
    const s = seasonOf(save);
    seasonAdvance(s, tierXp(6), at(2));
    expect(tickPassSeason(save, at(30 * 7 + 4))).toBe(true);
    expect(s.cycle!.n).toBe(7);
    expect(s.cycle!.xp).toBe(0);
    expect(s.ended).toEqual([{ id: 'cycle-0', tier: 6, pass: false }]);
    expect(s.carry?.coins).toBe([1, 2, 3, 4, 5, 6].reduce((n, t) => n + seasonReward(t, 'cycle-0').coins, 0));
    expect(passDaysLeft(s, at(30 * 7 + 4))).toBe(26);
  });

  it('rolls at full time: the match counts for the season now open', () => {
    const save = opened();
    recordMatchMeta(save, NONE, 300, at(5), true);
    expect(cyc(save).xp).toBe(300);
    const { seasonUps } = recordMatchMeta(save, NONE, 250, at(30, 1), true);
    expect(cyc(save).n).toBe(1);
    expect(cyc(save).xp).toBe(250);
    expect(seasonUps).toEqual([1, 2]);
    expect(seasonOf(save).ended).toEqual([{ id: 'cycle-0', tier: 3, pass: false }]);
  });

  it('names each season by itself: SEASON n and a theme in turn', () => {
    expect(cycleLabel('cycle-0')).toBe('SEASON 1');
    expect(cycleLabel('cycle-6')).toBe('SEASON 7');
    expect(seasonName('cycle-1')).toBe(`SEASON 2 ${CYCLE_THEMES[1].name.toUpperCase()}`);
    expect(seasonTheme(`cycle-${CYCLE_THEMES.length}`)).toEqual(CYCLE_THEMES[0]);
    expect(seasonName('journey-03')).toBe('SPRING DERBY JOURNEY');
    for (const th of CYCLE_THEMES) expect(th.name).not.toMatch(/[-·—]/);
    expect(seasonReward(30, 'cycle-1').title).toBe(`${CYCLE_THEMES[1].name} Legend`);
  });
});

describe('XP goes to one track', () => {
  it('the season by default; an old Journey when picked; never both', () => {
    const save = opened();
    const s = seasonOf(save);
    seasonAdvance(s, 200, at(1));
    expect(s.cycle!.xp).toBe(200);
    expect(s.xp).toBe(500);
    expect(selectJourney(s, 'pass05')).toBe(true);
    expect(s.onCycle).toBeUndefined();
    expect(s.picked).toBe(true);
    seasonAdvance(s, 300, at(2));
    expect(s.xp).toBe(300);
    expect(s.journeys!.pass03.xp).toBe(500);
    expect(s.cycle!.xp).toBe(200);
    expect(selectCycle(s)).toBe(true);
    seasonAdvance(s, 50, at(3));
    expect(s.cycle!.xp).toBe(250);
    expect(s.xp).toBe(300);
    expect(journeyList(s).some((j) => j.active)).toBe(false);
  });

  it('a new season takes over only if the last one was selected (or the player never chose)', () => {
    const save = opened();
    const s = seasonOf(save);
    // On the season: the next one is selected.
    rollSeason(s, at(30));
    expect(s.onCycle).toBe(true);
    // Picked an old Journey: the next season leaves him there.
    selectJourney(s, 'pass07');
    rollSeason(s, at(60));
    expect(s.onCycle).toBeUndefined();
    expect(activeTrack(s).id).toBe('journey-07');
    // Back on the season: the one after follows him again.
    selectCycle(s);
    rollSeason(s, at(90));
    expect(s.onCycle).toBe(true);
    expect(s.cycle!.n).toBe(3);
  });

  it('a paid Journey still to finish keeps the XP on the first load; one tap moves it', () => {
    const save = freshSave();
    save.season!.pass = true;
    tickPassSeason(save, T0);
    const s = seasonOf(save);
    expect(s.onCycle).toBeUndefined();
    expect(s.picked).toBe(true);
    seasonAdvance(s, 100, at(1));
    expect(s.xp).toBe(600);
    expect(s.cycle!.xp).toBe(0);
    // A finished and fully claimed paid Journey hands over to the season.
    const done = freshSave();
    Object.assign(done.season!, { pass: true, xp: tierXp(30), claimed: Array.from({ length: 30 }, (_, i) => i + 1), passClaimed: Array.from({ length: 30 }, (_, i) => i + 1) });
    tickPassSeason(done, T0);
    expect(seasonOf(done).onCycle).toBe(true);
  });
});

describe('old saves and old Journeys', () => {
  it('an old save loads unchanged (no cycle until v1.2.0 opens one) and every Journey stays', () => {
    const old = {
      id: '2026-10', xp: 1500, claimed: [1, 2, 3], titles: ['Frost Cup Rookie'], carry: { id: '2026-09', coins: 40 }, pass: true, passClaimed: [1, 5],
      carryItems: ['kit:pass09'], carryGems: 10, journeys: { pass02: { id: 'journey-02', xp: 4200, claimed: [30], pass: true, passClaimed: [30] } },
    };
    expect(normalizeSeason(old)).toEqual(old);
    const save = defaultSave();
    save.season = normalizeSeason(old);
    tickPassSeason(save, T0);
    const s = seasonOf(save);
    expect({ ...s, cycle: undefined, picked: undefined, onCycle: undefined }).toEqual({ ...old, cycle: undefined, picked: undefined, onCycle: undefined });
    // The paid October pass still progresses when selected (it is, and it has tiers left).
    expect(s.onCycle).toBeUndefined();
    seasonAdvance(s, 100, at(1));
    expect(s.xp).toBe(1600);
    expect(claimPassTier(save, 2).coins).toBe(passReward(2, '2026-10').coins);
    // A permanent Journey never expires, however many seasons go by.
    rollSeason(s, at(400));
    expect(s.xp).toBe(1600);
    expect(s.pass).toBe(true);
    expect(s.journeys!.pass02).toEqual(old.journeys.pass02);
  });

  it('the new fields survive a save and load, and damaged ones are dropped', () => {
    const save = opened();
    const s = seasonOf(save);
    seasonAdvance(s, 400, at(1));
    s.passCredit = 1;
    armBoost(s, '2026-12-14');
    const back = importSave(JSON.stringify(save))!;
    expect(back.season!.cycle).toEqual(s.cycle);
    expect(back.season!.onCycle).toBe(true);
    expect(back.season!.passCredit).toBe(1);
    expect(back.season!.boost).toEqual({ day: '2026-12-14', used: 1, armed: true });
    const bad = normalizeSeason({ ...s, cycle: { n: -1, start: 5 }, onCycle: true, boost: { day: 'x' }, ended: [{ id: '<x>' }], passCredit: 'lots' });
    expect(bad.cycle).toBeUndefined();
    expect(bad.onCycle).toBeUndefined();
    expect(bad.boost).toBeUndefined();
    expect(bad.ended).toBeUndefined();
    expect(bad.passCredit).toBeUndefined();
    // (An id an older build cannot read keeps the season: its Journey starts afresh, the pass season stays.)
    const odd = normalizeSeason({ ...s, id: 'mystery' });
    expect(odd.cycle).toEqual(s.cycle);
  });

  it('a save an older build rewrote (its season fields dropped) finds its clock and its paid season again', () => {
    const save = opened();
    buyWithGems(save, at(2));
    const s = seasonOf(save);
    delete s.cycle; delete s.onCycle; delete s.picked;
    tickPassSeason(save, at(40));
    expect(cyc(save).start).toBe(T0.getTime());
    expect(cyc(save).n).toBe(1);
    expect(cyc(save).pass).toBe(false);
    delete seasonOf(save).cycle;
    tickPassSeason(save, at(5));
    expect(cyc(save).n).toBe(0);
    expect(cyc(save).pass).toBe(true);
  });
});

function buyWithGems(save: SaveData, now: Date): void {
  addGems(save, GEM_PRICES.clubPass, 'test');
  expect(buyPassWithGems(save, now).ok).toBe(true);
}

describe('buying the pass, once a season', () => {
  it('gems buy this season\'s pass; the next season sells it again', () => {
    const save = opened();
    expect(passActive(save, at(1))).toBe(false);
    buyWithGems(save, at(1));
    expect(cyc(save).pass).toBe(true);
    expect(passActive(save, at(1))).toBe(true);
    expect(save.gems!.claimed).toContain('cyclepass:0');
    addGems(save, GEM_PRICES.clubPass, 'test');
    expect(buyPassWithGems(save, at(2))).toEqual({ ok: false, reason: 'maxed', short: 0 });
    // The Journey was not given a pass.
    expect(seasonOf(save).pass).toBe(false);
    rollSeason(seasonOf(save), at(30));
    expect(passActive(save, at(30))).toBe(false);
    const before = gems(save);
    expect(buyPassWithGems(save, at(31)).ok).toBe(true);
    expect(gems(save)).toBe(before - GEM_PRICES.clubPass);
    expect(cyc(save).n).toBe(1);
    expect(cyc(save).pass).toBe(true);
  });

  it('a store purchase pays the season it was bought in, or the next one if that ended first; a second is never lost', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(3));
    const save = opened();
    expect(passTarget(save)).toBe('cycle-0');
    const entry = entryOf(PRODUCT_PASS)!;
    // Bought in season 1 and approved while it is still open: season 1.
    expect(applyPurchase(save, entry, 'tx-a', false, 'cycle-0')!.pass).toBe(true);
    expect(cyc(save).pass).toBe(true);
    // Ordered in season 1, approved after it ended: the season now open.
    vi.setSystemTime(at(31));
    expect(applyPurchase(save, entry, 'tx-b', false, 'cycle-0')!.pass).toBe(true);
    expect(cyc(save).n).toBe(1);
    expect(cyc(save).pass).toBe(true);
    // (Season 1 reached no tier: nothing of it to pay.)
    expect(seasonOf(save).ended).toBeUndefined();
    // Paid again while this season's is on (a restore, another device): it waits for the next season.
    expect(applyPurchase(save, entry, 'tx-c', false, 'cycle-1')!.pass).toBe(true);
    expect(seasonOf(save).passCredit).toBe(1);
    vi.setSystemTime(at(61));
    tickPassSeason(save);
    expect(cyc(save).n).toBe(2);
    expect(cyc(save).pass).toBe(true);
    expect(seasonOf(save).passCredit).toBeUndefined();
    // The same transaction never pays twice.
    expect(applyPurchase(save, entry, 'tx-c', false, 'cycle-1')).toBeNull();
    expect(normalizeIap({ pendingPass: 'cycle-2' }).pendingPass).toBe('cycle-2');
  });
});

describe('nothing earned is lost', () => {
  it('reached but unclaimed tiers of an ended season carry over and are claimed exactly once', () => {
    const save = opened();
    const s = seasonOf(save);
    buyWithGems(save, at(1));
    seasonAdvance(s, tierXp(16), at(2));
    expect(claimAllSeason(s)).toBeGreaterThan(0);
    syncSeasonGems(save);
    seasonAdvance(s, tierXp(20) - tierXp(16), at(3));
    const award = cycleAwards(0)[0];
    // The pass tiers were never claimed, nor free tiers 17 to 20.
    expect(owns(save, award.cat, award.id)).toBe(false);
    const free = [17, 18, 19, 20].reduce((n, t) => n + seasonReward(t, 'cycle-0').coins, 0);
    const pass = Array.from({ length: 20 }, (_, i) => passReward(i + 1, 'cycle-0').coins).reduce((a, b) => a + b, 0);
    rollSeason(s, at(30));
    expect(s.carry).toEqual({ id: 'cycle-0', coins: free + pass });
    expect(s.carryItems).toEqual([`${award.cat}:${award.id}`]);
    expect(seasonTitles(s)).toContain(`${CYCLE_THEMES[0].name} Star`);
    // The gems of the tiers it reached: paid once, by the receipt of each.
    const g0 = gems(save);
    const paid = syncSeasonGems(save);
    // (Free tier 10's were paid with its claim; tier 20's, and pass tiers 3, 8, 13 and 18, are paid now.)
    expect(paid).toBe(SEASON_GEMS[20] + PASS_GEMS[3] + PASS_GEMS[8] + PASS_GEMS[13] + PASS_GEMS[18]);
    expect(gems(save)).toBe(g0 + paid);
    expect(syncSeasonGems(save)).toBe(0);
    expect(s.ended).toBeUndefined();
    // CLAIM ALL takes the coins and the look once.
    const coins = claimAllSeason(s) + claimAllPass(save).coins;
    expect(coins).toBe(free + pass);
    expect(owns(save, award.cat, award.id)).toBe(true);
    expect(claimAllSeason(s) + claimAllPass(save).coins).toBe(0);
    expect(seasonPending(s)).toBe(0);
  });

  it('the season\'s gems never pay for the next season\'s pass', () => {
    expect(FREE_TRACK_GEMS + PASS_TRACK_GEMS).toBeLessThan(GEM_PRICES.clubPass / 3);
    const save = opened();
    buyWithGems(save, at(1));
    const before = gems(save);
    seasonAdvance(seasonOf(save), tierXp(30), at(2));
    claimAllSeason(seasonOf(save));
    claimAllPass(save);
    syncSeasonGems(save);
    expect(gems(save) - before).toBe(FREE_TRACK_GEMS + PASS_TRACK_GEMS);
    expect(gems(save) - before).toBeLessThan(GEM_PRICES.clubPass);
    expect(passTotals('cycle-0').gems).toBe(PASS_TRACK_GEMS);
  });
});

describe('the two PASS AWARDS', () => {
  it('are handed over at their tiers, the top one with its coins', () => {
    const save = opened();
    const [a, b] = cycleAwards(0);
    expect(AWARD_TIERS).toEqual([15, 30]);
    expect(passReward(15, 'cycle-0')).toEqual({ coins: 0, item: { cat: a.cat, id: a.id }, award: true });
    expect(passReward(30, 'cycle-0')).toEqual({ coins: 1800, item: { cat: b.cat, id: b.id }, award: true });
    expect(passReward(15, 'cycle-1').item).toEqual({ cat: cycleAwards(1)[0].cat, id: cycleAwards(1)[0].id });
    // Without the pass: nothing.
    seasonAdvance(seasonOf(save), tierXp(30), at(1));
    expect(claimPassTier(save, 15)).toEqual({ coins: 0, items: [] });
    buyWithGems(save, at(1));
    expect(claimPassTier(save, 15)).toEqual({ coins: 0, items: [`${a.cat}:${a.id}`] });
    expect(owns(save, a.cat, a.id)).toBe(true);
    expect(claimPassTier(save, 30)).toEqual({ coins: 1800, items: [`${b.cat}:${b.id}`] });
    expect(claimPassTier(save, 30)).toEqual({ coins: 0, items: [] });
    // Their totals: the two awards, and a Journey's coins with three more tiers' worth.
    const totals = passTotals('cycle-0');
    expect(totals.items.map((it) => `${it.cat}:${it.id}`)).toEqual([`${a.cat}:${a.id}`, `${b.cat}:${b.id}`]);
    expect(totals.coins).toBe(passTotals('2026-10').coins + 80 + 100 + 150);
  });

  it('one already owned (they come round again after 20 seasons) pays coins instead', () => {
    const save = opened();
    const [a] = cycleAwards(0);
    grantItem(save, a.cat, a.id);
    buyWithGems(save, at(1));
    seasonAdvance(seasonOf(save), tierXp(15), at(1));
    expect(claimPassTier(save, 15)).toEqual({ coins: AWARD_OWNED_COINS, items: [] });
  });
});

describe('PASS BOOST', () => {
  it('three a day, one waiting at a time, doubling the next match\'s pass XP only', () => {
    const save = opened();
    const s: SeasonState = seasonOf(save);
    const day = '2026-12-14';
    expect(boostLeft(s, day)).toBe(BOOST_DAILY);
    expect(armBoost(s, day)).toBe(true);
    expect(armBoost(s, day)).toBe(false);
    expect(boostLeft(s, day)).toBe(2);
    // A drill or a moment never uses it.
    recordMatchMeta(save, NONE, 100, at(1), false);
    expect(boostArmed(s)).toBe(true);
    expect(s.cycle!.xp).toBe(100);
    const { boosted } = recordMatchMeta(save, NONE, 100, at(1), true);
    expect(boosted).toBe(true);
    expect(s.cycle!.xp).toBe(300);
    expect(boostArmed(s)).toBe(false);
    // The match after is normal.
    expect(matchAdvance(s, 100, at(1)).boosted).toBe(false);
    expect(s.cycle!.xp).toBe(400);
    expect(armBoost(s, day)).toBe(true);
    matchAdvance(s, 10, at(1));
    expect(armBoost(s, day)).toBe(true);
    matchAdvance(s, 10, at(1));
    expect(boostLeft(s, day)).toBe(0);
    expect(armBoost(s, day)).toBe(false);
    // A new day: three more. A clock set back to an earlier day: none.
    expect(boostLeft(s, '2026-12-15')).toBe(BOOST_DAILY);
    expect(boostLeft(s, '2026-12-13')).toBe(0);
    expect(armBoost(s, '2026-12-13')).toBe(false);
    // The level XP is the caller's and is never doubled (recordMatchMeta only moves the pass track).
    expect(save.progress.xp).toBe(0);
  });
});

describe('the selected track drives the claims', () => {
  it('CLAIM ALL takes the season and the selected Journey together; single tiers come from the selected track', () => {
    const save = opened();
    const s = seasonOf(save);
    seasonAdvance(s, tierXp(3), at(1));
    selectJourney(s, 'pass03');
    seasonAdvance(s, 0, at(1));
    // Journey journey-03 had 500 XP (tiers 1 to 5 reached, 1 and 2 claimed).
    expect(seasonTier(s.xp)).toBe(5);
    expect(seasonPending(s)).toBe(3 + 3);
    const coins = claimAllSeason(s);
    const expected = [3, 4, 5].reduce((n, t) => n + seasonReward(t, 'journey-03').coins, 0) + [1, 2, 3].reduce((n, t) => n + seasonReward(t, 'cycle-0').coins, 0);
    expect(coins).toBe(expected);
    expect(seasonPending(s)).toBe(0);
    expect(SEASON_TIERS).toBe(30);
    expect(CYCLE_DAYS).toBe(30);
  });
});

describe('the hub tile', () => {
  it('shows the season, its tier, its days left and its pass; an old Journey shows no countdown', () => {
    const save = opened();
    seasonAdvance(seasonOf(save), tierXp(4) + 10, at(1));
    const card = seasonCard(save, true, at(1, 2));
    expect(card).toMatchObject({ season: 'SEASON 1', name: CYCLE_THEMES[0].name, days: 29, tier: 4, pass: false, offer: true });
    buyWithGems(save, at(1));
    expect(seasonCard(save, true, at(1)).offer).toBe(false);
    selectJourney(seasonOf(save), 'pass03');
    const old = seasonCard(save, true, at(1));
    expect(old.season).toBeUndefined();
    expect(old.days).toBe(0);
    expect(old.tier).toBe(5);
    // (The pass on sale is the season's, whichever track is selected.)
    expect(old.pass).toBe(true);
  });
});
