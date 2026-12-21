/**
 * The owner on his phone: "a lot of excessive scrolling... extremely hard to find what you're looking for". Every screen
 * but the shop's shows itself whole: lists are tiles in pages (ui/pager.ts), what matters first (docs/UX.md section 11).
 */
import { describe, expect, it } from 'vitest';
import { BOTTOM_DIVISION, YOU, createClub, migrateCareer, newSeason, type CareerState } from '../src/meta/career';
import { KIT_COLORS } from '../src/meta/data';
import { applyMatchStat, blankStat } from '../src/meta/stats';
import { fixtureTile } from '../src/ui/cup';
import { clubTabHtml, compPages, seasonStripHtml } from '../src/ui/forever';
import { defaultStatsUi, rankSquad, statsTab } from '../src/ui/squadStats';
import type { Kit } from '../src/sim/types';

// This game typechecks against browser types; the source checks read files with Node 22+.
declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');

const KIT: Kit = { shirt: KIT_COLORS.green, shirt2: KIT_COLORS.white, pattern: 'plain', shorts: KIT_COLORS.white, socks: KIT_COLORS.green, gk: 0 };
function career(): CareerState {
  const st = migrateCareer(null, 41);
  st.club = createClub({ name: 'Page Park', short: 'PGE', kit: KIT, formation: '4-4-2' }, 41);
  newSeason(st, BOTTOM_DIVISION, 1);
  return st;
}

describe('nothing on these screens scrolls down', () => {
  it('no list of theirs is a scrolling pane', () => {
    for (const f of ['club', 'squadStats', 'market', 'glory', 'career', 'forever', 'cup', 'winterCup', 'moments', 'run', 'awards']) {
      expect(readFileSync(`src/ui/${f}.ts`, 'utf8'), f).not.toMatch(/class="[^"]*\bpane-scroll\b/);
    }
    // (menus.ts: the settings, how to play, half time, full time, tactics and unlocks.)
    expect(readFileSync('src/ui/menus.ts', 'utf8')).not.toMatch(/class="[^"]*\bpane-scroll\b/);
  });

  it('every pager has a key of its own, so its page is remembered', () => {
    for (const f of ['club', 'squadStats', 'market', 'glory', 'career', 'forever', 'moments']) {
      const src = readFileSync(`src/ui/${f}.ts`, 'utf8');
      for (const m of src.matchAll(/class="[^"]*\bpgr\b[^"]*"([^>]*)>/g)) expect(m[0], f).toContain('data-key="');
    }
  });
});

describe('MY CLUB > STATS', () => {
  it('ranks the squad by the number picked, whoever needed fewer games first when level', () => {
    const st = career();
    const sq = st.club!.squad;
    const play = (i: number, goals: number, times = 1) => { for (let n = 0; n < times; n++) applyMatchStat(sq[i], { ...blankStat(sq[i].id, true, 90), goals: n ? 0 : goals, rating: 6 + goals }, 1); };
    play(9, 2, 3);
    play(10, 2, 2);
    play(3, 0, 5);
    expect(rankSquad(st, st.club!, 'season', 'goals').slice(0, 2).map((p) => p.id)).toEqual([sq[10].id, sq[9].id]);
    expect(rankSquad(st, st.club!, 'season', 'apps')[0].id).toBe(sq[3].id);
    expect(rankSquad(st, st.club!, 'season', 'goals')).toHaveLength(sq.length);
  });

  it('opens on the big four and the club\'s figures; a player asked for opens on his own numbers', () => {
    const st = career();
    const best = statsTab(st, st.club!, defaultStatsUi(st.club!));
    for (const w of ['TOP SCORER', 'MOST ASSISTS', 'MOST GAMES', 'BEST RATING', 'PLAYED', 'WON', 'SCORED', 'CLEAN SHEETS']) expect(best).toContain(w);
    const ui = defaultStatsUi(st.club!, st.club!.squad[4].id);
    expect(ui.view).toBe('players');
    const his = statsTab(st, st.club!, ui);
    expect(his).toContain('ss-row');
    expect(his.match(/data-a="spick"/g)).toHaveLength(st.club!.squad.length);
    expect(his).toMatch(/ss-row r-\w+ sel/);
  });
});

describe('ROAD TO GLORY > CLUB', () => {
  it('is a tile for each part with its one number, and a tap opens that part with a way back', () => {
    const st = career();
    const html = clubTabHtml(st);
    const ids = [...html.matchAll(/data-a="part" data-v="(\w+)"/g)].map((m) => m[1]);
    for (const id of ['soon', 'board', 'academy', 'mood', 'story', 'legacy', 'records', 'hall']) expect(ids).toContain(id);
    expect(ids.length).toBeLessThanOrEqual(10);
    for (const id of ids) {
      const open = clubTabHtml(st, id);
      expect(open, id).toContain('data-a="part" data-v=""');
      expect(open, id).toContain('cr-rows');
      expect(open, id).not.toContain('fv-tile');
    }
    // THIS SEASON under the next match goes straight to the board.
    expect(seasonStripHtml(st)).toContain('data-part="board"');
  });

  it('cups: a page each, and a fixture tile says when, where, who and how it went', () => {
    const st = career();
    expect(compPages(st).map((p) => p.name)).toEqual(['CONTINENTAL CUP']);
    const t = fixtureTile({ tag: 'MD3', venue: 'A', who: 'Cobbleford', kit: KIT, score: '1:2', res: 'w', md: 2, aria: 'Matchday 3' });
    expect(t).toMatch(/^<button class="fx-tile/);
    expect(t).toContain('data-v="2"');
    expect(t).toContain('fx-sc w');
    expect(fixtureTile({ tag: 'QF', venue: '?', who: 'BLOCKY CUP', next: true, aria: 'x' })).toMatch(/^<div class="fx-tile .*next".*data-pg-here.*NEXT/);
    expect(st.season!.fixtures.filter((f) => f.home === YOU || f.away === YOU)).toHaveLength(14);
  });
});
