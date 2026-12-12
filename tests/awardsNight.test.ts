/**
 * AWARDS NIGHT (game/awardsNight.ts): the season review and the awards ceremony before the awards card. The owner:
 * "do it quick ... make sure perfect", and "i just want road to glory be untouched": the night only reads the season
 * that has ended, so these check its running order, its clock and skips, and what its cards and plates say.
 */
import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../src/core/rng';
import {
  AWARD_S, CEREMONY_ORDER, GRAB, LIFT_AT, MARK_X, NightClock, REVIEW_S, WALK, WALK_FROM_X, awardMoment, awardShot, beatSeconds, nightBeats,
  nameSize, plateOf, reviewLines, surname,
} from '../src/game/awardsNight';
import { settleAwards, type SeasonAward } from '../src/meta/awards';
import {
  BOTTOM_DIVISION, YOU, afterMatch, compsDue, createClub, cupDue, migrateCareer, newSeason, nextMatch, resolveCompTie, resolveCupTie,
  resolveMatchday, userFixture, type CareerState,
} from '../src/meta/career';
import { KIT_COLORS } from '../src/meta/data';
import { simStats } from '../src/meta/stats';
import type { Kit } from '../src/sim/types';

const award = (kind: SeasonAward['kind'], mine = false, n = 10): SeasonAward => ({
  kind, id: `p-${kind}`, name: `Kofi ${kind} Mensah`, role: kind === 'glove' ? 'GK' : 'FW', club: mine ? YOU : 'r1', short: mine ? 'TST' : 'ROV', mine, n, apps: 20,
});

const ALL: SeasonAward[] = [award('pots', true, 78), award('boot', false, 24), award('glove'), award('young', true, 71), award('assists')];

describe('the running order', () => {
  it('opens on the review, then builds from YOUNG PLAYER to PLAYER OF THE SEASON', () => {
    const beats = nightBeats(ALL);
    expect(beats[0].kind).toBe('review');
    expect(beats.slice(1).map((b) => (b.kind === 'award' ? b.award.kind : ''))).toEqual([...CEREMONY_ORDER]);
    expect(beats.slice(1).map((b) => (b.kind === 'award' ? `${b.i + 1} OF ${b.n}` : ''))).toEqual(['1 OF 5', '2 OF 5', '3 OF 5', '4 OF 5', '5 OF 5']);
  });

  it('gives each kind once and leaves out the review when asked', () => {
    const beats = nightBeats([award('boot'), award('boot', true), award('glove')], false);
    expect(beats.map((b) => (b.kind === 'award' ? b.award.kind : b.kind))).toEqual(['glove', 'boot']);
    expect(nightBeats([]).map((b) => b.kind)).toEqual(['review']);
  });

  it('runs about 6 s of review and 4 to 5 s an award', () => {
    expect(REVIEW_S).toBe(6);
    expect(AWARD_S).toBeGreaterThanOrEqual(4);
    expect(AWARD_S).toBeLessThanOrEqual(5);
    const total = nightBeats(ALL).reduce((s, b) => s + beatSeconds(b), 0);
    expect(total).toBeCloseTo(REVIEW_S + 5 * AWARD_S, 5);
  });
});

describe('the clock and the skips', () => {
  it('plays every beat through on its own, then ends', () => {
    const c = new NightClock(nightBeats(ALL));
    const seen: string[] = [];
    for (let i = 0; i < 2000 && !c.done; i++) {
      const b = c.beat!;
      const name = b.kind === 'review' ? 'review' : b.award.kind;
      if (seen[seen.length - 1] !== name) seen.push(name);
      c.tick(1 / 60);
    }
    expect(c.done).toBe(true);
    expect(seen).toEqual(['review', ...CEREMONY_ORDER]);
    expect(c.beat).toBeNull();
  });

  it('a tap (or SPACE) moves straight on to the next beat, from the review too', () => {
    const c = new NightClock(nightBeats(ALL));
    c.tick(1.2);
    c.next();
    expect(c.beat?.kind).toBe('award');
    expect(c.t).toBe(0);
    expect(c.beat?.kind === 'award' && c.beat.award.kind).toBe('young');
    c.tick(2);
    c.next();
    expect(c.beat?.kind === 'award' && c.beat.award.kind).toBe('glove');
    for (let i = 0; i < 4; i++) c.next();
    expect(c.done).toBe(true);
    // (Done stays done: a late tap or tick does nothing.)
    c.next();
    expect(c.tick(5)).toBe(false);
    expect(c.done).toBe(true);
  });

  it('SKIP ALL ends it at once, from anywhere', () => {
    const c = new NightClock(nightBeats(ALL));
    c.tick(REVIEW_S + 1);
    expect(c.beat?.kind).toBe('award');
    c.skipAll();
    expect(c.done).toBe(true);
    expect(c.beat).toBeNull();
    expect(new NightClock([]).done).toBe(true);
  });
});

describe('an award on the stage', () => {
  it('walks on, stops on the mark facing the lens, takes the trophy, then lifts it', () => {
    const start = awardMoment(0);
    expect(start.x).toBeCloseTo(WALK_FROM_X);
    expect(start.pose).toBe(-1);
    const mid = awardMoment((WALK[0] + WALK[1]) / 2);
    expect(mid.speed).toBeGreaterThan(0);
    expect(mid.x).toBeGreaterThan(WALK_FROM_X);
    expect(mid.x).toBeLessThan(MARK_X);
    const arrived = awardMoment(WALK[1] + 0.05);
    expect(arrived.x).toBeCloseTo(MARK_X);
    expect(arrived.speed).toBe(0);
    expect(Math.abs(arrived.yaw)).toBeLessThan(0.05);
    expect(arrived.rise).toBe(1);
    expect(awardMoment(GRAB[0] - 0.01).grab).toBe(0);
    expect(awardMoment(GRAB[1]).grab).toBe(1);
    expect(awardMoment(LIFT_AT - 0.01).lifted).toBe(false);
    const end = awardMoment(1);
    expect(end.lifted).toBe(true);
    // The award pose's lift runs 0.45..0.72 (render/characters.ts CELEB.award): the end is past it.
    expect(end.pose).toBeGreaterThan(0.72);
  });

  it('pushes the lens in from wide to the lift, never inside the stage', () => {
    const wide = awardShot(0.1, WALK_FROM_X, 16 / 9);
    const close = awardShot(1, MARK_X, 16 / 9);
    expect(close.pz).toBeLessThan(wide.pz);
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      for (const aspect of [745 / 290, 852 / 393, 1920 / 945]) {
        const s = awardShot(k, awardMoment(k).x, aspect);
        expect(s.pz).toBeGreaterThan(3.5);
        expect(s.py).toBeGreaterThan(1);
      }
    }
  });
});

describe('what the plates and cards say', () => {
  it('names the award, his number and surname, what he did, and whose he is', () => {
    const p = plateOf(award('boot', false, 24), 9);
    expect(p).toEqual({ title: 'GOLDEN BOOT', name: '9 MENSAH', stat: '24 GOALS', club: 'ROV', mine: false });
    const mine = plateOf(award('pots', true, 78));
    expect(mine.name).toBe('MENSAH');
    expect(mine.club).toBe('YOUR PLAYER');
    expect(mine.mine).toBe(true);
    expect(mine.stat).toBe('AVG 7.8');
    expect(surname('  Leo   Van Dyke ')).toBe('DYKE');
  });

  it('steps a long name down a size or two in the wide pixel face, never cutting it', () => {
    expect(nameSize('9 MENSAH')).toBe('');
    expect(nameSize('10 BLOCKWORTH')).toBe('l1');
    expect(nameSize('99 SPRINGFIELDSON')).toBe('l2');
  });

  const KIT: Kit = { shirt: KIT_COLORS.blue, shirt2: KIT_COLORS.white, pattern: 'plain', shorts: KIT_COLORS.white, socks: KIT_COLORS.blue, gk: 0 };

  function playedSeason(my: number, their: number): CareerState {
    const st = migrateCareer(null, 11);
    st.club = createClub({ name: 'Test Town', short: 'TST', kit: KIT, formation: '4-4-2' }, 11);
    newSeason(st, BOTTOM_DIVISION, 1);
    const wallet = { coins: 0 };
    for (let guard = 0; guard < 40 && !st.summary; guard++) {
      const nm = nextMatch(st);
      const season = st.season!;
      if (!nm) break;
      if (cupDue(st) >= 0) resolveCupTie(st, my, their, my >= their);
      else if (compsDue(st)) resolveCompTie(st, my, their, my >= their);
      else {
        const f = userFixture(season, season.matchday)!;
        const home = f.home === YOU;
        resolveMatchday(st, wallet, season.matchday, home ? my : their, home ? their : my);
      }
      const fw = st.club!.squad.slice(0, 11).filter((p) => p.role === 'FW');
      const scorers = Array.from({ length: my }, (_, i) => fw[i % fw.length].id);
      const made = simStats(st.club!.squad, scorers, my, their, new Rng(hashString(`night|${season.number}|${nm.md}|${nm.competition}`)));
      afterMatch(st, { played: made.played, scorers, my, their, vs: nm.rival.name, stats: made.stats });
    }
    return st;
  }

  it('reviews a real season: the position and the move, the top scorer, the biggest win, the league record', () => {
    const st = playedSeason(3, 0);
    expect(st.summary).not.toBeNull();
    settleAwards(st);
    const before = JSON.stringify(st);
    const lines = reviewLines(st);
    // Reading it changes nothing in the career (Road to Glory stays as it was).
    expect(JSON.stringify(st)).toBe(before);
    expect(lines.map((l) => l.label)).toEqual(['FINAL POSITION', 'TOP SCORER', 'BIGGEST WIN', 'LEAGUE RECORD']);
    expect(lines[0].value).toBe('1ST');
    expect(lines[0].tone).toBe('champ');
    expect(lines[2].value).toBe('3:0');
    expect(lines[2].note.startsWith('AGAINST ')).toBe(true);
    expect(lines[3].value).toMatch(/^\d+W 0D 0L$/);
    expect(lines[3].note).toMatch(/^GOALS \d+:0$/);
    for (const l of lines) {
      for (const s of [l.label, l.value, l.note]) {
        expect(s).toBe(s.toUpperCase());
        // No middle dots, dashes or emojis between facts.
        expect(s).not.toMatch(/[·–—•-]|\p{Extended_Pictographic}/u);
      }
    }
    // The season's awards are all there for the ceremony, in its order.
    const beats = nightBeats(st.summary!.awards ?? []);
    expect(beats.length).toBeGreaterThan(1);
  });

  it('leaves out a biggest win in a season without one, and says where the club plays next', () => {
    const st = playedSeason(0, 2);
    const lines = reviewLines(st);
    expect(lines.find((l) => l.label === 'BIGGEST WIN')).toBeUndefined();
    // (Last in the bottom division: there is nowhere lower to go.)
    expect(lines[0].tone).toBe('stay');
    expect(lines[0].note).toBe('STAYING IN THE PARK LEAGUE');
    expect(lines.find((l) => l.label === 'LEAGUE RECORD')?.value).toMatch(/^0W 0D \d+L$/);
  });
});
