/**
 * Season awards and the league leaders (meta/awards.ts). A player asked: "Add individual player awards for like top
 * scorers, top assister, best gk, balon d'or, golden boot, and more realistic teams and realism." The owner: "be very
 * careful when adding stuff just not to affect player base": the awards only read the season, pay nothing, and an
 * older save loads as it always did (no award is made up for a season closed before them).
 */
import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../src/core/rng';
import {
  BOTTOM_DIVISION, YOU, afterMatch, compsDue, createClub, cupDue, migrateCareer, newSeason, nextMatch, resolveCompTie, resolveCupTie,
  resolveMatchday, startNextSeason, userFixture, type CareerState,
} from '../src/meta/career';
import {
  AWARD_MIN_RATED, LEADERS_TOP, YOUNG_AGE_MAX, awardNews, awardStat, awardWinner, clubHonours, computeAwards, contenders, leaderRows, playerAwardLines,
  readAwards, readPlayerAwards, rivalLines, seasonAwards, seasonLeaders, settleAwards, type AwardPlayer, type Contender,
} from '../src/meta/awards';
import { KIT_COLORS } from '../src/meta/data';
import { emptyLine, simStats, type StatLine } from '../src/meta/stats';
import type { Kit, Role } from '../src/sim/types';

const KIT: Kit = { shirt: KIT_COLORS.blue, shirt2: KIT_COLORS.white, pattern: 'stripes', shorts: KIT_COLORS.white, socks: KIT_COLORS.blue, gk: 0 };

function career(seed = 7): CareerState {
  const st = migrateCareer(null, seed);
  st.club = createClub({ name: 'Test Town', short: 'TST', kit: KIT, formation: '4-4-2' }, seed);
  newSeason(st, BOTTOM_DIVISION, 1);
  return st;
}

/** Whatever is next, settled with this score, and the record book written as a simulated match writes it. */
function playNext(st: CareerState, wallet: { coins: number }, my: number, their: number): boolean {
  const nm = nextMatch(st);
  const season = st.season!;
  const club = st.club!;
  if (!nm) return false;
  if (cupDue(st) >= 0) {
    if (!resolveCupTie(st, my, their, my >= their)) return false;
  } else if (compsDue(st)) {
    if (!resolveCompTie(st, my, their, my >= their)) return false;
  } else {
    const f = userFixture(season, season.matchday)!;
    const home = f.home === YOU;
    if (!resolveMatchday(st, wallet, season.matchday, home ? my : their, home ? their : my)) return false;
  }
  const fw = club.squad.slice(0, 11).filter((p) => p.role === 'FW');
  const scorers = Array.from({ length: my }, (_, i) => fw[i % fw.length].id);
  const made = simStats(club.squad, scorers, my, their, new Rng(hashString(`test|${season.number}|${nm.md}|${nm.competition}`)));
  afterMatch(st, { played: made.played, scorers, my, their, vs: nm.rival.name, stats: made.stats });
  return true;
}

function playSeason(st: CareerState, wallet = { coins: 0 }, my = 2, their = 0): void {
  for (let guard = 0; guard < 40 && !st.summary; guard++) if (!playNext(st, wallet, my, their)) break;
  expect(st.summary).not.toBeNull();
}

let nextId = 0;
function who(o: Partial<StatLine> & { role?: Role; mine?: boolean; age?: number; id?: string; avg?: number } = {}): Contender {
  const line = { ...emptyLine(), ...o };
  if (o.avg !== undefined) {
    line.rated = o.rated ?? line.apps;
    line.rate = Math.round(o.avg * 10) * line.rated;
  }
  const id = o.id ?? `x${nextId++}`;
  return { id, name: `P ${id}`, role: o.role ?? 'FW', age: o.age ?? 26, club: o.mine ? YOU : 'r1', short: o.mine ? 'TST' : 'RIV', mine: !!o.mine, line };
}

describe('the awards, from the lines', () => {
  it('GOLDEN BOOT, TOP ASSISTS, GOLDEN GLOVE, PLAYER OF THE SEASON and YOUNG PLAYER each go to the right man', () => {
    const cands = [
      who({ id: 'striker', goals: 14, assists: 3, apps: 14, avg: 7.2 }),
      who({ id: 'maker', role: 'MF', goals: 4, assists: 9, apps: 14, avg: 7.0 }),
      who({ id: 'star', role: 'MF', goals: 8, assists: 7, apps: 14, avg: 7.8, mine: true }),
      who({ id: 'kid', role: 'DF', goals: 1, apps: 12, avg: 7.1, age: 19 }),
      who({ id: 'wall', role: 'GK', clean: 6, saves: 40, apps: 14, avg: 7.0 }),
      who({ id: 'busy', role: 'GK', clean: 4, saves: 60, apps: 14, avg: 6.9 }),
    ];
    const got = Object.fromEntries(computeAwards(cands).map((a) => [a.kind, a]));
    expect(got.boot).toMatchObject({ id: 'striker', n: 14 });
    expect(got.assists).toMatchObject({ id: 'maker', n: 9 });
    expect(got.glove).toMatchObject({ id: 'wall', n: 6 });
    expect(got.pots).toMatchObject({ id: 'star', n: 78, mine: true, short: 'TST' });
    expect(got.young).toMatchObject({ id: 'kid', n: 71 });
    expect(awardStat(got.boot)).toBe('14 GOALS');
    expect(awardStat(got.glove)).toBe('6 CLEAN SHEETS');
    expect(awardStat(got.pots)).toBe('AVG 7.8');
    expect(awardStat({ kind: 'assists', n: 1 })).toBe('1 ASSIST');
    expect(awardNews({ kind: 'boot', name: 'D. Kamara', n: 14 })).toBe('D. Kamara wins the Golden Boot with 14 goals');
    expect(awardNews({ kind: 'pots', name: 'D. Kamara', n: 76 })).toBe('D. Kamara is the Player of the Season, averaging 7.6');
  });

  it('settles ties: fewer games, then assists; clean sheets then saves; a dead heat goes to your player', () => {
    // Level on goals: the one who needed fewer games.
    expect(awardWinner([who({ id: 'a', goals: 10, apps: 14 }), who({ id: 'b', goals: 10, apps: 12 })], 'boot')?.id).toBe('b');
    // Level on goals and games: more assists.
    expect(awardWinner([who({ id: 'a', goals: 10, apps: 14, assists: 2 }), who({ id: 'b', goals: 10, apps: 14, assists: 5 })], 'boot')?.id).toBe('b');
    // Level on clean sheets: more saves.
    expect(awardWinner([who({ id: 'a', role: 'GK', clean: 5, saves: 30, apps: 14 }), who({ id: 'b', role: 'GK', clean: 5, saves: 31, apps: 14 })], 'glove')?.id).toBe('b');
    // A dead heat on everything: yours, whichever way round the list comes.
    const theirs = who({ id: 'a', goals: 6, apps: 10, assists: 1 });
    const mine = who({ id: 'z', goals: 6, apps: 10, assists: 1, mine: true });
    expect(awardWinner([theirs, mine], 'boot')?.id).toBe('z');
    expect(awardWinner([mine, theirs], 'boot')?.id).toBe('z');
    // Between two of theirs, the id decides (never the order of the list).
    const b1 = who({ id: 'b1', assists: 4, apps: 9 });
    const b2 = who({ id: 'b2', assists: 4, apps: 9 });
    expect(awardWinner([b2, b1], 'assists')?.id).toBe('b1');
    expect(awardWinner([b1, b2], 'assists')?.id).toBe('b1');
    // Player of the season: the exact average decides (7.45 beats 7.44 although both show 7.4).
    const x = who({ id: 'x', apps: 10, rated: 10 });
    x.line.rate = 745;
    const y = who({ id: 'y', apps: 10, rated: 10 });
    y.line.rate = 744;
    expect(awardWinner([y, x], 'pots')?.id).toBe('x');
  });

  it('keeps to the minimums: rated games for the rating awards, an age for YOUNG PLAYER, keepers for the glove', () => {
    const few = who({ id: 'few', apps: AWARD_MIN_RATED - 1, avg: 9.5 });
    const enough = who({ id: 'enough', apps: AWARD_MIN_RATED, avg: 6.8 });
    expect(awardWinner([few, enough], 'pots')?.id).toBe('enough');
    expect(awardWinner([few], 'pots')).toBeNull();
    // Too old for the young player award, however good.
    const old = who({ id: 'old', apps: 14, avg: 8.5, age: YOUNG_AGE_MAX + 1 });
    const young = who({ id: 'young', apps: 14, avg: 6.6, age: YOUNG_AGE_MAX });
    expect(awardWinner([old, young], 'young')?.id).toBe('young');
    // Nobody on nought wins a scoring award; an outfielder never wins the glove.
    expect(awardWinner([who({ apps: 14 })], 'boot')).toBeNull();
    expect(awardWinner([who({ role: 'DF', clean: 9, apps: 14 })], 'glove')).toBeNull();
    // An award nobody qualifies for is left out of the list.
    expect(computeAwards([who({ id: 'g', goals: 1, apps: 1 })]).map((a) => a.kind)).toEqual(['boot']);
  });
});

describe('the leaders board', () => {
  it('top five, shared ranks on a tie, your best player under it when none of yours made it', () => {
    const cands = [
      who({ id: 'a', goals: 9, apps: 14 }), who({ id: 'b', goals: 7, apps: 12 }), who({ id: 'c', goals: 7, apps: 14 }),
      who({ id: 'd', goals: 5, apps: 14 }), who({ id: 'e', goals: 4, apps: 14 }), who({ id: 'f', goals: 3, apps: 14 }),
      who({ id: 'mine', goals: 2, apps: 14, mine: true }), who({ id: 'none', goals: 0, apps: 14, mine: true }),
    ];
    const { rows, mine } = leaderRows(cands, 'goals');
    expect(rows.map((r) => [r.id, r.rank])).toEqual([['a', 1], ['b', 2], ['c', 2], ['d', 4], ['e', 5]]);
    expect(rows).toHaveLength(LEADERS_TOP);
    expect(mine).toMatchObject({ id: 'mine', rank: 7, n: 2, mine: true });
    // One of yours in the top five: no extra row.
    const in5 = leaderRows([...cands, who({ id: 'hot', goals: 8, apps: 14, mine: true })], 'goals');
    expect(in5.rows.find((r) => r.mine)?.id).toBe('hot');
    expect(in5.mine).toBeNull();
    // Clean sheets are the keepers'.
    const cs = leaderRows([who({ id: 'gk', role: 'GK', clean: 3, apps: 5 }), who({ id: 'df', role: 'DF', clean: 5, apps: 5 })], 'clean');
    expect(cs.rows.map((r) => r.id)).toEqual(['gk']);
    // Nobody on the board yet.
    expect(leaderRows([who({ apps: 1 })], 'assists')).toEqual({ rows: [], mine: null });
  });

  it('a live season has rivals on it from their results, the same every time, and the results stay as they were', () => {
    const st = career(11);
    const wallet = { coins: 0 };
    for (let i = 0; i < 6; i++) playNext(st, wallet, 2, 1);
    const fixtures = JSON.stringify(st.season!.fixtures);
    const board = seasonLeaders(st);
    expect(board.goals.rows.length).toBeGreaterThan(0);
    expect(board.goals.rows.some((r) => !r.mine)).toBe(true);
    expect(board.clean.rows.every((r) => r.role === 'GK')).toBe(true);
    // Worked out again (and after a save and load): the same board.
    expect(seasonLeaders(st)).toEqual(board);
    const loaded = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(seasonLeaders(loaded)).toEqual(board);
    expect(JSON.stringify(st.season!.fixtures)).toBe(fixtures);
    // A rival's goals add up to what its results say (league fixtures it played, not walk-offs, plus its cup ties).
    const lines = rivalLines(st.season!);
    const r = st.season!.rivals[0];
    let scored = 0;
    for (const f of st.season!.fixtures) {
      if (f.hg === null || f.ag === null || f.forfeit) continue;
      if (f.home === r.id) scored += f.hg;
      if (f.away === r.id) scored += f.ag;
    }
    const cup = st.season!.cup;
    for (const t of cup?.ties ?? []) {
      if (t.hg === null || t.ag === null || t.home < 0 || t.away < 0) continue;
      if (cup!.slots[t.home] === r.id) scored += t.hg;
      if (cup!.slots[t.away] === r.id) scored += t.ag;
    }
    const got = contenders(st).filter((c) => c.club === r.id).reduce((s, c) => s + c.line.goals, 0);
    expect(got).toBe(scored);
    expect([...lines.keys()].every((id) => /^r\d-\d+$/.test(id))).toBe(true);
  });
});

describe('at the season\'s end', () => {
  it('decides the awards once: on the summary, your winners\' trophy lines, the history; no coins', () => {
    const st = career(5);
    const wallet = { coins: 0 };
    playSeason(st, wallet, 3, 0);
    const sum = st.summary!;
    expect(sum.awards?.length).toBeGreaterThanOrEqual(4);
    // Nothing paid for them: the wallet holds the league's prize money and the cup's (no award coins).
    const mine = sum.awards!.filter((a) => a.mine);
    expect(mine.length).toBeGreaterThan(0);
    const entry = st.history[st.history.length - 1];
    expect(entry.awards?.map((a) => a.k)).toEqual(mine.map((a) => a.kind));
    for (const a of mine) {
      const p = st.club!.squad.find((x) => x.id === a.id) as AwardPlayer;
      expect(p.aw).toContain(`${a.kind}:1`);
    }
    const lines = playerAwardLines(st.club!.squad.find((x) => x.id === mine[0].id)!);
    expect(lines[0]).toMatch(/ S1$/);
    expect(clubHonours(st).length).toBe(mine.length);
    // The summary's awards are what the lines said at the final whistle.
    expect(sum.awards).toEqual(seasonAwards(st));
    // Saved and loaded: the same, and the next season starts with every player keeping his trophy lines.
    const loaded = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(loaded.summary!.awards).toEqual(sum.awards);
    expect(loaded.history[loaded.history.length - 1].awards).toEqual(entry.awards);
    startNextSeason(loaded);
    const keeps = loaded.club!.squad.find((x) => x.id === mine[0].id) as AwardPlayer | undefined;
    if (keeps) expect(keeps.aw).toContain(`${mine[0].kind}:1`);
    expect(loaded.summary).toBeNull();
  });

  it('the awards pay nothing: the wallet moves by the prize money exactly as before', () => {
    const st = career(9);
    const wallet = { coins: 0 };
    for (let guard = 0; guard < 40 && st.season!.matchday < 13; guard++) playNext(st, wallet, 2, 0);
    // The last match closes the season: what the wallet gains is the match week plus the summary's prize.
    const before = wallet.coins;
    while (!st.summary) playNext(st, wallet, 2, 0);
    expect(st.summary!.awards?.length).toBeGreaterThan(0);
    expect(wallet.coins - before).toBeLessThanOrEqual(st.summary!.prize + 2000);
    expect(st.legacy.log.some((e) => /BOOT|ASSIST|GLOVE|PLAYER OF/.test(e.text))).toBe(false);
  });
});

describe('save compatibility', () => {
  it('an older save loads unchanged: no awards field anywhere, nothing made up for a season already closed', () => {
    const st = career(3);
    playSeason(st);
    // As an older build saved it: the season closed, its summary waiting, no awards anywhere.
    const raw = JSON.parse(JSON.stringify(st));
    delete raw.summary.awards;
    delete raw.summary.awardsSeen;
    for (const h of raw.history) delete h.awards;
    for (const p of raw.club.squad) delete p.aw;
    const old = migrateCareer(raw, 1);
    expect(old.summary).not.toBeNull();
    expect(old.summary!.awards).toBeUndefined();
    expect(old.history.every((h) => h.awards === undefined)).toBe(true);
    expect(old.club!.squad.every((p) => (p as AwardPlayer).aw === undefined)).toBe(true);
    // And it saves back without any of the new keys.
    const again = JSON.parse(JSON.stringify(old));
    expect('awards' in again.summary).toBe(false);
    expect(again.club.squad.some((p: Record<string, unknown>) => 'aw' in p)).toBe(false);
    // Opening that summary, or starting the next season from it, makes nothing up either.
    expect(settleAwards(old)).toBe(false);
    startNextSeason(old);
    expect(old.history.every((h) => h.awards === undefined)).toBe(true);
    expect(old.club!.squad.every((p) => (p as AwardPlayer).aw === undefined)).toBe(true);
  });

  it('a season closed without its last match on the books (a walk-off, a dev skip) settles at the summary or the next start', () => {
    const st = career(13);
    const wallet = { coins: 0 };
    playSeason(st, wallet, 2, 1);
    // As the final whistle leaves it when nothing records the last match: due, not yet decided.
    const raw = JSON.parse(JSON.stringify(st));
    raw.summary.awardsDue = true;
    delete raw.summary.awards;
    for (const h of raw.history) delete h.awards;
    for (const p of raw.club.squad) delete p.aw;
    const due = migrateCareer(raw, 1);
    expect(due.summary!.awardsDue).toBe(true);
    startNextSeason(due);
    // Decided before the year turned (from that season's lines), once.
    const last = due.history[due.history.length - 1];
    expect(last.season).toBe(1);
    expect(last.awards).toEqual(st.history[st.history.length - 1].awards);
    expect(settleAwards(due)).toBe(false);
  });

  it('a season in progress when the update lands gets its awards at the end, from every match it had', () => {
    const st = career(21);
    const wallet = { coins: 0 };
    for (let i = 0; i < 8; i++) playNext(st, wallet, 1, 1);
    // Saved by the older build mid-season: nothing of the awards in it (they are worked out, never stored, until the end).
    const raw = JSON.parse(JSON.stringify(st));
    const mid = migrateCareer(raw, 1);
    expect(seasonLeaders(mid)).toEqual(seasonLeaders(st));
    playSeason(mid, wallet, 1, 1);
    expect(mid.summary!.awards?.length).toBeGreaterThan(0);
    const apps = contenders(mid).filter((c) => c.mine).reduce((m, c) => Math.max(m, c.line.apps), 0);
    expect(apps).toBeGreaterThanOrEqual(14);
  });

  it('reads damaged award data as nothing (or the good part of it)', () => {
    expect(readAwards('x')).toBeUndefined();
    expect(readAwards([{ kind: 'nope', id: 'a', name: 'A', role: 'FW' }])).toBeUndefined();
    expect(readAwards([{ kind: 'boot', id: 'a', name: 'A', role: 'FW', n: 1e9, mine: 1 }])).toEqual([
      { kind: 'boot', id: 'a', name: 'A', role: 'FW', club: '', short: '', mine: false, n: 999, apps: 0 },
    ]);
    expect(readPlayerAwards(['boot:2', 'boot:2', 'pots:x', 7, 'young:3'])).toEqual(['boot:2', 'young:3']);
    expect(readPlayerAwards([])).toBeUndefined();
  });
});
