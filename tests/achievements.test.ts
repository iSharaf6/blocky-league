import { describe, expect, it } from 'vitest';
import { BASICS_STEPS } from '../src/core/onboarding';
import { defaultSave, importSave, recordShowtime, xpAt, type SaveData } from '../src/core/save';
import { ACHIEVEMENTS, achievementProgress } from '../src/meta/achievements';
import { BOTTOM_DIVISION, createClub, migrateCareer, newSeason, type CareerState } from '../src/meta/career';
import { KIT_COLORS } from '../src/meta/data';
import { addFeats, FEATS, matchFeats, normalizeFeats, type FeatMatch } from '../src/meta/feats';
import { PARTS } from '../src/meta/ground';
import { legacyNeed } from '../src/meta/legacy';
import { MASTERY_THRESHOLDS, MASTERY_TRACKS, masteryOf } from '../src/meta/mastery';
import { MOMENTS } from '../src/meta/moments';
import { RUN_ROUNDS } from '../src/meta/run';
import type { Kit } from '../src/sim/types';

/** Game Center achievements (meta/achievements.ts): what App Store Connect will hold, read straight off the save. */

const KIT: Kit = { shirt: KIT_COLORS.blue, shirt2: KIT_COLORS.white, pattern: 'plain', shorts: KIT_COLORS.white, socks: KIT_COLORS.blue, gk: 0 };
function newCareer(): CareerState {
  const st = migrateCareer(null, 7);
  st.club = createClub({ name: 'Test Town', short: 'TST', kit: KIT, formation: '4-4-2' }, 7);
  newSeason(st, BOTTOM_DIVISION, 1);
  return st;
}
const pct = (save: SaveData, id: string) => achievementProgress(save).find((a) => a.id === id)?.percent ?? 0;

describe('Game Center achievements', () => {
  it('fit Apple\'s rules: unique ids of letters, digits, dots and underscores, 1 to 100 points each, 1000 at most in all', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.id).toMatch(/^[A-Za-z0-9._]+$/);
      expect(a.points).toBeGreaterThanOrEqual(1);
      expect(a.points).toBeLessThanOrEqual(100);
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.target).toBeGreaterThan(0);
    }
    const total = ACHIEVEMENTS.reduce((n, a) => n + a.points, 0);
    expect(total).toBe(900);
    expect(ACHIEVEMENTS).toHaveLength(78);
    expect(new Set(ACHIEVEMENTS.map((a) => a.title)).size).toBe(78);
  });

  it('read as plain sentences, with no dashes, dots between words or slashes', () => {
    for (const a of ACHIEVEMENTS) {
      for (const t of [a.title, a.how, a.done]) expect(t, a.id).not.toMatch(/[\u2013\u2014\u00b7/]| - /);
      expect(a.title.length, a.id).toBeLessThanOrEqual(24);
      expect(a.how, a.id).toMatch(/\.$/);
      expect(a.done, a.id).toMatch(/\.$/);
      expect(a.how, a.id).not.toMatch(/\b(buy|purchase|ad|ads)\b/i);
    }
  });

  it('pay few gems: what the first 21 always paid, and little on top', () => {
    const gems = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)!.gems;
    expect([gems('bl.ach.first_win'), gems('bl.ach.wins_50'), gems('bl.ach.streak_5'), gems('bl.ach.run_champion'), gems('bl.ach.finisher.5')]).toEqual([5, 15, 10, 20, 20]);
    expect(ACHIEVEMENTS.reduce((n, a) => n + a.gems, 0)).toBeLessThanOrEqual(380);
  });

  it('each has its picture, and there are no others', () => {
    const pics = Object.keys(import.meta.glob('../store-assets/game-center/*.png')).map((p) => p.split('/').pop()!.slice(0, -4));
    expect(pics.sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
  });

  it('a fresh save has earned nothing', () => {
    expect(achievementProgress(defaultSave()).filter((a) => a.percent >= 100)).toEqual([]);
  });

  it('wins, streaks and levels count up as percentages, and stop at 100', () => {
    const save = defaultSave();
    save.record.won = 1;
    expect(pct(save, 'bl.ach.first_win')).toBe(100);
    expect(pct(save, 'bl.ach.wins_50')).toBe(2);
    save.record.won = 80;
    expect(pct(save, 'bl.ach.wins_50')).toBe(100);
    save.progress.bestStreak = 3;
    expect(pct(save, 'bl.ach.streak_5')).toBe(60);
  });

  it('mastery tiers I, III and V complete at their thresholds', () => {
    const save = defaultSave();
    const m = masteryOf(save);
    m.counts.finisher = MASTERY_THRESHOLDS.finisher[0];
    save.mastery = m;
    expect(pct(save, 'bl.ach.finisher.1')).toBe(100);
    expect(pct(save, 'bl.ach.finisher.3')).toBeLessThan(100);
    m.counts.finisher = MASTERY_THRESHOLDS.finisher[4];
    expect(pct(save, 'bl.ach.finisher.5')).toBe(100);
    expect(pct(save, 'bl.ach.keeper.1')).toBe(0);
  });

  it('a cleared Club Run and three stars on every Moment are earned', () => {
    const save = defaultSave();
    expect(pct(save, 'bl.ach.run_champion')).toBe(0);
    save.run = { ...(save.run ?? ({} as NonNullable<SaveData['run']>)), best: 3, cleared: 0 } as NonNullable<SaveData['run']>;
    expect(pct(save, 'bl.ach.run_champion')).toBe(Math.floor((3 / RUN_ROUNDS) * 100));
    save.run = { ...save.run, cleared: 1 };
    expect(pct(save, 'bl.ach.run_champion')).toBe(100);
    save.moments = Object.fromEntries(MOMENTS.map((mo) => [mo.id, 3]));
    expect(pct(save, 'bl.ach.moments_all')).toBe(100);
  });

  it('every one can be earned: a career with everything done in it earns all 78', () => {
    const save = defaultSave();
    save.record = { ...save.record, won: 250, goalsFor: 500 };
    save.progress = { ...save.progress, bestStreak: 10, stars: 100, xp: xpAt(30) };
    save.onboarding = { basics: BASICS_STEPS, firstGoal: true, unlockSeen: true };
    addFeats(save, FEATS);
    for (let i = 0; i < 9; i++) addFeats(save, ['cleanSheet']);
    for (const m of ['quick', 'blitz', 'career', 'run'] as const) recordShowtime(save, m, 'S', 100);
    save.moments = Object.fromEntries(MOMENTS.map((mo) => [mo.id, 3]));
    save.run!.cleared = 3;
    save.comeback!.streak.best = 7;
    save.shop!.owned = Array.from({ length: 10 }, (_, i) => `ball:x${i}`);
    const m = masteryOf(save);
    for (const k of MASTERY_TRACKS) m.counts[k] = MASTERY_THRESHOLDS[k][7];
    save.mastery = m;
    // A real career state, with its trophies, ground, academy player and Hall of Fame filled in.
    const c = newCareer();
    c.history = [{ season: 1, division: 1, position: 1, outcome: 'promoted', cup: 3, continental: 3, world: 3 }];
    c.legacy.trebles = 1;
    c.legacy.gen = 1;
    c.legacy.points = legacyNeed(5);
    c.legacy.legends = [{ key: '0:c1', name: 'A. Legend', role: 'FW', club: 'Testers', apps: 100, goals: 100, season: 1, why: '100 GOALS' }];
    for (const p of PARTS) c.ground.built[p.id] = p.steps.length;
    (c.club!.squad[0] as { academy?: boolean }).academy = true;
    c.story.rival = { name: 'Rivals', short: 'RIV', kit: KIT, formation: c.club!.formation, met: 1, won: 1, drawn: 0, lost: 0 };
    save.career = c;
    const got = new Map(achievementProgress(save).map((a) => [a.id, a.percent]));
    expect(ACHIEVEMENTS.filter((a) => got.get(a.id) !== 100).map((a) => a.id)).toEqual([]);
  });

  it('a cup counts the day it is lifted, before the season is over', () => {
    const save = defaultSave();
    const c = newCareer();
    save.career = c;
    expect(pct(save, 'bl.ach.club_made')).toBe(100);
    expect(pct(save, 'bl.ach.cup')).toBe(0);
    c.season!.cup!.status = 'won';
    expect(pct(save, 'bl.ach.cup')).toBe(100);
  });
});

describe('feats (what a match was)', () => {
  const base: FeatMatch = {
    won: true, my: 2, their: 1, best: 1, headers: 0, longGoals: 0, skillGoals: 0, behind: 0, lastGasp: false, shootout: false, blitz: false,
    difficulty: 1, weather: 'clear', timeOfDay: 'day',
  };
  it('a plain win in the dry is only that', () => expect(matchFeats(base)).toEqual(['dry']));
  it('a loss keeps its goals but none of a win\'s feats', () => {
    expect(matchFeats({ ...base, won: false, my: 3, their: 4, best: 3, headers: 1, behind: 2, lastGasp: true, difficulty: 3, timeOfDay: 'night' })).toEqual(['hatTrick', 'header']);
  });
  it('a comeback from two down is both comebacks; from one down only the first', () => {
    expect(matchFeats({ ...base, behind: 2 })).toEqual(['comeback', 'comeback2', 'dry']);
    expect(matchFeats({ ...base, behind: 1 })).toEqual(['comeback', 'dry']);
  });
  it('big wins, clean sheets, Legend, Blitz, shootouts, weather and night', () => {
    expect(matchFeats({ ...base, my: 5, their: 0, difficulty: 3, blitz: true, weather: 'blizzard', timeOfDay: 'night' }))
      .toEqual(['cleanSheet', 'bigWin', 'blitz', 'legend', 'legendClean', 'snow', 'night']);
    expect(matchFeats({ ...base, my: 1, their: 1, shootout: true, weather: 'drizzle' })).toEqual(['shootout', 'rain']);
    expect(matchFeats({ ...base, my: 5, their: 1 })).toEqual(['dry']);
  });
  it('counts survive a save and load, and a damaged blob is made whole', () => {
    const save = defaultSave();
    addFeats(save, ['hatTrick', 'dry']);
    addFeats(save, ['hatTrick']);
    const back = importSave(JSON.stringify(save))!;
    expect(back.feats).toEqual({ hatTrick: 2, dry: 1 });
    expect(normalizeFeats({ hatTrick: -3, dry: 'x', snow: 2.7, nope: 4 })).toEqual({ snow: 2 });
    expect(normalizeFeats([1])).toEqual({});
    expect(importSave(JSON.stringify(defaultSave()))!.feats).toBeUndefined();
  });
});
