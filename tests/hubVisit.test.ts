import { describe, expect, it } from 'vitest';
import { drawSeen, markDraw } from '../src/game/scenes/rota';
import { createClub, cupClubs, defaultCareer, newSeason, nextMatch, type CareerState } from '../src/meta/career';
import { CUP_AFTER } from '../src/meta/cup';
import type { SeasonAward } from '../src/meta/awards';
import type { EventCard, EventKind } from '../src/meta/events';
import { CARD_ORDER, CARD_WAITS, HubVisit, LINES_MAX, freshest, isNew, lineOf, seenTile, tellNews, usefulCard } from '../src/meta/hubVisit';
import { addMoment, type StoryMoment } from '../src/meta/story';
import { UNLOCKS } from '../src/meta/week';
import { cupSeasonRow, cupTabHtml, drawToCome } from '../src/ui/cup';
import { roadCard } from '../src/ui/hubInfo';
import { starAward } from '../src/ui/awardsNight';

// This game typechecks against browser types; the wiring checks read the source with Node 22+.
declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');

const kit = { shirt: 0xe8443a, shirt2: 0xffffff, pattern: 'plain' as const, shorts: 0xffffff, socks: 0xe8443a, gk: 0x1fb3a6 };
function club(matchday = 0, played = matchday): CareerState {
  const st = defaultCareer(77);
  st.club = createClub({ name: 'Test Rovers', short: 'TST', kit, formation: '4-4-2' }, 77);
  newSeason(st, 6, 1);
  st.season!.matchday = matchday;
  st.season!.winter = null;
  st.events.played = played;
  st.events.clock = matchday;
  return st;
}
const card = (kind: EventKind, md = 3): EventCard => ({ id: `${kind}${md}`, kind, season: 1, md, title: kind, text: '', icon: 'chat', who: [], choices: [] });

describe('one interruption a visit to the hub', () => {
  it('the first to ask gets it, and the next visit has one again', () => {
    const v = new HubVisit();
    v.begin();
    expect([v.free, v.take(), v.take(), v.free]).toEqual([true, true, false, false]);
    v.begin();
    expect(v.take()).toBe(true);
    // (A forfeit's scene, or a final lost, is already on its way over it.)
    v.begin(true);
    expect(v.take()).toBe(false);
  });

  it('every way back from a match starts one, and every scene, opening and card asks it first (ui/career.ts)', () => {
    const src = readFileSync('src/ui/career.ts', 'utf8');
    expect(src).toMatch(/function returnToCareer\([^)]*busy = false\): void \{\s+visit\.begin\(busy\);/);
    expect(src).toMatch(/if \(!visit\.free\) \{\s+hub\(\);\s+return;\s+\}/);
    expect(src).toContain('if (opened && visit.free) stood = playStandOpen(');
    expect(src).toContain('if (usefulCard(st) && visit.take()) answer();');
    // (No card of any kind with nothing on it but an OK.)
    for (const f of ['career', 'forever', 'glory', 'awards']) expect(readFileSync(`src/ui/${f}.ts`, 'utf8'), f).not.toMatch(/GREAT!|>OK<\/button>`;|playAwardsCard|playMoments/);
  });

  it('the main menu keeps the same rule: the unlocks, the welcome offer and the gift that opens by itself share one visit (main.ts)', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).toMatch(/if \(ob\.firstGoal && !ob\.unlockSeen && menuVisit\.take\(\)\)/);
    expect(src).toMatch(/if \(starter && menuVisit\.take\(\)\)/);
    expect(src).toContain('comeback.hubOpening(menuVisit.free)');
    expect(src).toMatch(/atMenu = false;\n {2}menuVisit\.begin\(\);/);
  });

  it('the most useful card first, whichever came first; the rest keep, and none waits for ever', () => {
    const st = club(3);
    expect(usefulCard(st)).toBeNull();
    st.events.queue = [card('community'), card('sponsor'), card('contract')];
    expect(usefulCard(st)!.kind).toBe('contract');
    st.events.queue = [card('community'), card('sponsor')];
    expect(usefulCard(st)!.kind).toBe('sponsor');
    expect(st.events.queue).toHaveLength(2);
    st.events.queue = [card('community', 1), card('sponsor', 1 + CARD_WAITS)];
    st.season!.matchday = 1 + CARD_WAITS;
    expect(usefulCard(st)!.kind).toBe('community');
    expect(CARD_ORDER[0]).toBe('injury');
    expect(new Set(CARD_ORDER).size).toBe(14);
  });
});

describe('news with nothing to answer', () => {
  const win = (my: number, vs: string): StoryMoment => ({ kind: 'record', icon: 'trophy', title: 'CLUB RECORD', text: `BIGGEST WIN EVER: ${my}:0 AGAINST ${vs}` });

  it('is a line or two and a NEW on the tile, and then it is told', () => {
    const st = club(3);
    addMoment(st, { kind: 'academy', icon: 'bolt', title: 'NEW: STAFF', text: 'HIRE AN ASSISTANT COACH IN MY CLUB' });
    addMoment(st, win(4, 'A'));
    addMoment(st, win(5, 'B'));
    addMoment(st, { kind: 'board', icon: 'star', title: 'OBJECTIVE DONE', text: 'FINISH TOP 2', coins: 200 });
    const lines = tellNews(st);
    expect(lines).toEqual(['OBJECTIVE DONE: FINISH TOP 2 +200 COINS', 'CLUB RECORD: BIGGEST WIN EVER: 5:0 AGAINST B']);
    expect(lines.length).toBeLessThanOrEqual(LINES_MAX);
    expect(st.story.moments).toEqual([]);
    expect(isNew(st, 'staff')).toBe(true);
    expect(isNew(st, 'squad')).toBe(false);
    expect(seenTile(st, 'staff')).toBe(true);
    expect(isNew(st, 'staff')).toBe(false);
    expect(seenTile(st, 'staff')).toBe(false);
    expect(tellNews(st)).toEqual([]);
  });

  it('adds several objectives into one line, and keeps an opening that still wants its scene', () => {
    const st = club(3);
    addMoment(st, { kind: 'board', icon: 'star', title: 'OBJECTIVE DONE', text: 'A', coins: 150 });
    addMoment(st, { kind: 'board', icon: 'star', title: 'OBJECTIVE DONE', text: 'B', coins: 200 });
    addMoment(st, { kind: 'build', icon: 'flag', title: 'NOW OPEN', text: 'THE SHOP IS READY FOR MATCHDAY' });
    expect(tellNews(st, (m) => m.kind === 'build')).toEqual(['2 OBJECTIVES DONE: +350 COINS']);
    expect(st.story.moments.map((m) => m.kind)).toEqual(['build']);
    expect(isNew(st, 'stadium')).toBe(true);
  });

  it('every feature that opens has its tile (the sim is its own button)', () => {
    for (const u of UNLOCKS) {
      const st = club(3);
      addMoment(st, { kind: 'academy', icon: u.icon, title: `NEW: ${u.title}`, text: u.text });
      expect(lineOf(st.story.moments[0])).toBe(`NEW ${u.title}: ${u.text}`);
      tellNews(st);
      expect((['squad', 'train', 'staff', 'stadium'] as const).filter((t) => isNew(st, t)).length, u.id).toBe(u.id === 'sim' ? 0 : 1);
    }
  });

  it('the same record twice is the last one', () => {
    expect(freshest([win(4, 'A'), win(5, 'B')])).toEqual([win(5, 'B')]);
    const top = (n: string): StoryMoment => ({ kind: 'record', icon: 'ball', title: 'CLUB RECORD', text: `${n} IS YOUR ALL TIME TOP SCORER` });
    expect(freshest([top('A'), win(4, 'A'), top('B')])).toEqual([win(4, 'A'), top('B')]);
  });
});

describe('who you drew in the cup is nobody\'s business before the draw', () => {
  const rivalOf = (st: CareerState): string => cupClubs(st).get(nextMatch(st)!.rival.id)!.name;

  it('from matchday 1 the fixtures, the bracket and the hub card show a question and when, and never a name', () => {
    const st = club(0);
    const cup = st.season!.cup!;
    const clubs = cupClubs(st);
    const due = club(CUP_AFTER[0]);
    const name = rivalOf(due);
    const short = nextMatch(due)!.rival.short;
    expect(drawToCome(st, cup, 0)).toBe(true);
    const row = cupSeasonRow(cup, 0, clubs, false, drawToCome(st, cup, 0));
    expect(row).toContain('DRAW AFTER MATCHDAY 4');
    expect(row).toContain('cup-who');
    const tab = cupTabHtml(st);
    expect(tab).toContain('DRAW AFTER MATCHDAY 4');
    for (const c of clubs.values()) if (c.name !== 'Test Rovers' && c.short !== 'TST') expect(tab, c.name).not.toContain(`>${c.short}<`);
    // The tie is up next, and the balls are still in the bowl: the main hub does not say it either.
    const road = roadCard(due);
    expect(road.kind === 'next' && road.undrawn).toBe(true);
    expect(JSON.stringify(road)).not.toContain(name.toUpperCase());
    // The draw is made: from now on everybody knows.
    markDraw(due, 0);
    expect(drawSeen(due, 0)).toBe(true);
    const c2 = due.season!.cup!;
    expect(cupSeasonRow(c2, 0, cupClubs(due), true, drawToCome(due, c2, 0))).not.toContain('DRAW AFTER');
    expect(cupTabHtml(due)).toContain(short);
    const after = roadCard(due);
    expect(after.kind === 'next' && after.rival.name).toBe(name.toUpperCase());
    // (The semi final's is still to come.)
    expect(drawToCome(due, c2, 1)).toBe(true);
  });

  it('once you are out of it there is nothing left to hide', () => {
    const st = club(0);
    st.season!.cup!.status = 'out';
    expect(drawToCome(st, st.season!.cup!, 0)).toBe(false);
  });
});

describe('the season\'s end', () => {
  it('two scenes at most before START, one after it, and no card over the summary (ui/career.ts)', () => {
    const src = readFileSync('src/ui/career.ts', 'utf8');
    expect(src).toContain('const ENDING_MAX = 2;');
    expect(src).toMatch(/if \(!endingLeft\(st\)\) seasonSummary\(app, st\);\s+else if \(playSeasonEnd\(/);
    expect(src).toMatch(/endingLeft\(st\) && sceneMode\(app\.save\.settings\.scenes\) === 'on' && night\(star\)\) ending\.n\+\+/);
    const summary = src.slice(src.indexOf('function seasonSummary('), src.indexOf('// Dev builds only'));
    expect(summary).not.toContain('playEvents');
    expect(summary).toMatch(/playPreSeason\(app, st, .*\n\s+if \(sceneActive\(\)\) visit\.take\(\);/);
  });

  it('the one winner it shows by itself is yours if you have one, the biggest prize first', () => {
    const a = (kind: SeasonAward['kind'], mine: boolean): SeasonAward => ({ kind, mine, id: kind, name: kind, short: 'X', club: 'x', role: 'FW' }) as unknown as SeasonAward;
    expect(starAward([a('boot', false), a('pots', false), a('young', true)])!.kind).toBe('young');
    expect(starAward([a('boot', true), a('pots', true), a('young', true)])!.kind).toBe('pots');
    expect(starAward([a('boot', false), a('pots', false)])!.kind).toBe('pots');
    expect(starAward([])).toBeUndefined();
  });
});
