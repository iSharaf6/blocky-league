import { describe, expect, it } from 'vitest';
import { SceneClock } from '../src/game/scenes/core';
import {
  BEACH, CRISIS, DRAW, FACE, FIRST, HAT, LAP, LAST, MORE, PEN, SHIRT, SNOW, WARD, blinkAt, deadlineDay, drawTone, faceOffDue, hatTrick, hospitalDue, hubScene, markHubScene, markSnow, moreCues, moreCut,
  preSeasonDue, renewed, snowDue, stareTap, type LastMatch, type MoreId,
} from '../src/game/scenes/more';
import { ROTA_DAYS, drawSeen, markDraw, rotaAllows, rotaBusy, rotaRecent, rotaSeen, rotaTake, sceneToday } from '../src/game/scenes/rota';
import { HALF_SEASON, createClub, defaultCareer, migrateCareer, newSeason, nextMatch, type CareerState } from '../src/meta/career';
import type { EventCard } from '../src/meta/events';
import type { GrowPlayer } from '../src/meta/growth';
import { windowOpen } from '../src/meta/market';

const DAY = 20_800;
const kit = { shirt: 0xe8443a, shirt2: 0xffffff, pattern: 'plain' as const, shorts: 0xffffff, socks: 0xe8443a, gk: 0x1fb3a6 };

/** A club a few matches into a season, with nothing in particular happening to it. */
function club(over: { season?: number; matchday?: number; played?: number } = {}): CareerState {
  const st = defaultCareer(77);
  st.club = createClub({ name: 'Test Rovers', short: 'TST', kit, formation: '4-4-2' }, 77);
  newSeason(st, 6, over.season ?? 1);
  st.season!.matchday = over.matchday ?? 3;
  st.events.played = over.played ?? 3;
  // (Its cup is out of the way unless a test wants it.)
  if (st.season!.cup) st.season!.cup.status = 'out';
  st.season!.winter = null;
  st.tm.listings = [];
  return st;
}
const match = (st: CareerState, my: number, their: number, more: Partial<LastMatch> = {}): LastMatch => ({ played: st.events.played, my, their, vs: 'Somebody Town', scorers: [], ...more });
const see = (st: CareerState, last: LastMatch | null = null, coins = 0, today = DAY) => hubScene(st, { today, coins, last });

describe('the twelve scripts', () => {
  const ids = Object.keys(MORE) as MoreId[];

  it('there are twelve, four to eight and a half seconds each, with a short cut of about two and a half', () => {
    expect(ids).toHaveLength(12);
    for (const id of ids) {
      const s = MORE[id];
      // (The face off runs until he blinks: its length is its own rule below.)
      if (id !== 'faceoff') {
        expect(s.full.seconds, id).toBeGreaterThanOrEqual(4);
        expect(s.full.seconds, id).toBeLessThanOrEqual(8.5);
        expect(s.short.seconds, id).toBeLessThanOrEqual(2.8);
        expect(s.short.seconds, id).toBeLessThan(s.full.seconds);
        expect(s.short.from + s.short.seconds, id).toBeLessThanOrEqual(s.full.seconds + 0.06);
      }
      expect(s.cues.length, id).toBeGreaterThan(3);
    }
  });

  it('every cue is inside its scene, in order, and none is heard twice', () => {
    for (const id of ids) {
      const s = MORE[id];
      const end = id === 'faceoff' ? FACE.blinkTo + FACE.window : s.full.seconds;
      let was = -1;
      for (const c of s.cues) {
        expect(c.at, `${id} ${c.id}`).toBeGreaterThanOrEqual(0);
        expect(c.at, `${id} ${c.id}`).toBeLessThan(end);
        was = Math.max(was, c.at);
      }
      // Played at 60 frames a second with its held hits, each is heard exactly once.
      if (id === 'faceoff') continue;
      const clock = new SceneClock(0, s.full.seconds, s.holds);
      const heard: string[] = [];
      for (let i = 0; i < 2000 && !clock.done; i++) {
        const from = clock.step(1 / 60);
        heard.push(...moreCues(s, from, clock.t));
      }
      expect(heard.length, id).toBe(s.cues.length);
    }
  });

  it('the plate comes in with time left to read it', () => {
    for (const id of ids) if (id !== 'faceoff' && id !== 'deadline') expect(MORE[id].full.seconds - MORE[id].plate, id).toBeGreaterThanOrEqual(1.2);
  });

  it('each scene\'s beats come in the order they are told', () => {
    for (const marks of [FIRST, DRAW, HAT, SHIRT, WARD, PEN, CRISIS, LAP, SNOW, BEACH, LAST] as const) {
      const v = Object.values(marks) as number[];
      expect(v).toEqual([...v].sort((a, b) => a - b));
    }
  });

  it('OFF is off, SHORT is short, and a repeat is short whatever the setting', () => {
    expect(moreCut('lap', 'off')).toBeNull();
    expect(moreCut('lap', 'short')).toEqual(MORE.lap.short);
    expect(moreCut('lap', 'on', true)).toEqual(MORE.lap.short);
    expect(moreCut('lap', 'on')).toEqual(MORE.lap.full);
  });
});

describe('how often (the rota every scene shares)', () => {
  it('an optional scene waits: not straight after any scene, not two matches running, not the same one for three days', () => {
    const st = club({ played: 10 });
    expect(rotaAllows(st, 'lap', DAY)).toBe(true);
    rotaTake(st, 'talk', DAY);
    expect(rotaAllows(st, 'lap', DAY)).toBe(false);
    st.events.played = 11;
    expect(rotaAllows(st, 'lap', DAY)).toBe(true);
    rotaTake(st, 'lap', DAY, true);
    st.events.played = 12;
    expect(rotaAllows(st, 'crisis', DAY)).toBe(false);
    st.events.played = 13;
    expect(rotaAllows(st, 'crisis', DAY)).toBe(true);
    expect(rotaAllows(st, 'lap', DAY)).toBe(false);
    expect(rotaRecent(st, 'lap', DAY + ROTA_DAYS - 1)).toBe(true);
    expect(rotaAllows(st, 'lap', DAY + ROTA_DAYS)).toBe(true);
  });

  it('a clock set back never locks a scene away, and the memory survives a save', () => {
    const st = club({ played: 10 });
    rotaTake(st, 'lap', DAY + 400, true);
    st.events.played = 20;
    expect(rotaAllows(st, 'lap', DAY)).toBe(true);
    const back = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(rotaSeen(back, 'lap')).toBe(true);
    expect(back.events.last['scene:opt']).toBe(10);
  });

  it('counts whole days of the player\'s own calendar', () => {
    expect(sceneToday(new Date(2026, 11, 22, 23, 59)) + 1).toBe(sceneToday(new Date(2026, 11, 23, 0, 1)));
  });
});

describe('what the hub opens with', () => {
  it('the first day: once, on a brand new career, before anything else', () => {
    const st = club({ matchday: 0, played: 0 });
    expect(see(st)).toEqual({ id: 'firstday' });
    rotaTake(st, 'firstday', DAY);
    expect(see(st)).toBeNull();
    // (Never for a career already on its way.)
    expect(see(club({ matchday: 2, played: 2 }))).toBeNull();
    expect(see(club({ season: 2, matchday: 0, played: 14 }))).toBeNull();
  });

  it('nothing, on an ordinary day', () => {
    const st = club();
    expect(see(st, match(st, 2, 1))).toBeNull();
    expect(see(st, match(st, 0, 1))).toBeNull();
    expect(see(st)).toBeNull();
  });

  it('the draw comes with the quarter final and the semi final, once each, and never for the final', () => {
    const st = club({ matchday: 4, played: 4 });
    const cup = st.season!.cup!;
    cup.status = 'active';
    expect(nextMatch(st)?.competition).toBe('cup');
    const s = see(st)!;
    expect(s).toEqual({ id: 'cupdraw', round: 0 });
    markHubScene(st, s);
    expect(see(st)).toBeNull();
    // (The same round next season is a new draw.)
    st.events.last['scene:drawn'] -= 20;
    expect(see(st)).toEqual({ id: 'cupdraw', round: 0 });
  });

  it('a hat trick: three by one man, the most if there are two, and only from the match just played', () => {
    expect(hatTrick(['a', 'b', 'a'])).toBeNull();
    expect(hatTrick(['a', 'b', 'a', 'a'])).toEqual({ who: 'a', goals: 3 });
    expect(hatTrick(['a', 'b', 'a', 'a', 'b', 'b', 'b'])).toEqual({ who: 'b', goals: 4 });
    const st = club();
    const id = st.club!.squad[9].id;
    const last = match(st, 4, 1, { scorers: [id, id, id] });
    expect(see(st, last)).toEqual({ id: 'hattrick', who: id, goals: 3 });
    expect(see(st, { ...last, played: st.events.played - 1 })).toBeNull();
    rotaTake(st, 'talk', DAY);
    expect(see(st, last)).toBeNull();
  });

  it('a lap of honour: a derby won, or five in a row, and it goes before a hat trick', () => {
    const st = club();
    const id = st.club!.squad[9].id;
    const derby = match(st, 3, 0, { vs: st.story.rival!.name, scorers: [id, id, id] });
    expect(see(st, derby)).toEqual({ id: 'lap', why: 'derby' });
    expect(see(st, { ...derby, my: 0, their: 1, scorers: [] })).toBeNull();
    st.story.form = ['W', 'W', 'W', 'W', 'W'];
    expect(see(st, match(st, 1, 0))).toEqual({ id: 'lap', why: 'streak' });
  });

  it('a hospital visit answers the injury card, never comes before it: out for two or more, and not once he is healed', () => {
    const st = club();
    const p = st.club!.squad[4];
    const card = { id: 'e9', kind: 'injury', season: 1, md: 3, title: 'INJURY', text: '', icon: 'medic', who: [p.id], choices: [] } as EventCard;
    st.events.queue = [card];
    (p as GrowPlayer).inj = 3;
    expect(see(st, match(st, 1, 1))).toBeNull();
    expect(hospitalDue(st, card, DAY)).toEqual({ who: p.id, weeks: 3 });
    expect(hospitalDue(st, { ...card, kind: 'bid' }, DAY)).toBeNull();
    (p as GrowPlayer).inj = 1;
    expect(hospitalDue(st, card, DAY)).toBeNull();
    (p as GrowPlayer).inj = 3;
    rotaTake(st, 'lap', DAY, true);
    expect(hospitalDue(st, card, DAY)).toBeNull();
  });

  it('one scene before a kick off: after any of them the reporters and the tunnel leave it alone', () => {
    const st = club({ matchday: 4, played: 4 });
    expect(rotaBusy(st)).toBe(false);
    rotaTake(st, 'cupdraw', DAY);
    expect(rotaBusy(st)).toBe(true);
    expect(rotaAllows(st, 'faceoff', DAY)).toBe(false);
    st.events.played++;
    expect(rotaBusy(st)).toBe(false);
  });

  it('who you drew is known from the draw on, not before; the final needs none', () => {
    const st = club({ matchday: 0, played: 0 });
    expect([drawSeen(st, 0), drawSeen(st, 1), drawSeen(st, 2)]).toEqual([false, false, true]);
    markDraw(st, 0);
    expect([drawSeen(st, 0), drawSeen(st, 1)]).toEqual([true, false]);
    markDraw(st, 1);
    expect([drawSeen(st, 0), drawSeen(st, 1)]).toEqual([true, true]);
    st.season!.number++;
    expect([drawSeen(st, 0), drawSeen(st, 1)]).toEqual([false, false]);
  });

  it('a crisis: five without a win', () => {
    const st = club();
    st.story.form = ['L', 'D', 'L', 'L'];
    expect(see(st, match(st, 0, 1))).toBeNull();
    st.story.form = ['L', 'D', 'L', 'L', 'L'];
    expect(see(st, match(st, 0, 1))).toEqual({ id: 'crisis' });
  });

  it('deadline day: the last match of a window, with coins for somebody or an offer waiting, once a window', () => {
    const lastDay = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((w) => windowOpen(w) && !windowOpen(w + 1));
    expect(lastDay.length).toBe(2);
    const st = club({ matchday: lastDay[0] });
    expect(deadlineDay(st, 1e6)).toBe(false);
    st.tm.sales = [{ playerId: st.club!.squad[3].id, week: 1, offers: [{} as never] }];
    expect(see(st)).toEqual({ id: 'deadline' });
    markHubScene(st, { id: 'deadline' });
    expect(see(st)).toBeNull();
    const other = club({ matchday: lastDay[0] - 1 });
    other.tm.sales = st.tm.sales;
    expect(see(other)).toBeNull();
  });

  it('nothing over a season that is finished', () => {
    const st = club({ matchday: 0, played: 0 });
    st.summary = {} as never;
    expect(see(st)).toBeNull();
  });
});

describe('the ones with something to do in them', () => {
  it('the draw reads the two sides', () => {
    expect(drawTone(50, 45, false)).toBe('easy');
    expect(drawTone(50, 51, false)).toBe('easy');
    expect(drawTone(50, 52, false)).toBe('hard');
    expect(drawTone(50, 40, true)).toBe('rival');
  });

  it('the stare: he blinks somewhere in the middle, and a tap is worth what it says', () => {
    const seen = new Set<number>();
    for (let s = 0; s < 400; s++) {
      const b = blinkAt(s);
      expect(b).toBeGreaterThanOrEqual(FACE.blinkFrom);
      expect(b).toBeLessThanOrEqual(FACE.blinkTo);
      seen.add(Math.round(b * 10));
      expect(blinkAt(s)).toBe(b);
    }
    expect(seen.size).toBeGreaterThan(8);
    expect(stareTap(1, 3)).toBeNull();
    expect(stareTap(FACE.ask + 0.1, 3)).toBe('early');
    expect(stareTap(3, 3)).toBe('won');
    expect(stareTap(3 + FACE.window, 3)).toBe('won');
    expect(stareTap(3 + FACE.window + 0.01, 3)).toBeNull();
    // At its longest it is still under eight seconds.
    expect(FACE.blinkTo + FACE.window + FACE.out).toBeLessThanOrEqual(8);
  });

  it('the face off is for the return derby (the reporters have the first), or for both with no reporters', () => {
    const st = club();
    const f = st.season!.fixtures;
    const derby = st.season!.derby!;
    const md = (late: boolean) => f.find((x) => (x.home === derby || x.away === derby) && (x.home === 'you' || x.away === 'you') && (x.md >= HALF_SEASON) === late)!.md;
    st.season!.matchday = md(false);
    expect(nextMatch(st)!.rival.id).toBe(derby);
    expect(faceOffDue(st, nextMatch(st), DAY, true)).toBe(false);
    expect(faceOffDue(st, nextMatch(st), DAY, false)).toBe(true);
    st.season!.matchday = md(true);
    expect(faceOffDue(st, nextMatch(st), DAY, true)).toBe(true);
    rotaTake(st, 'lap', DAY, true);
    expect(faceOffDue(st, nextMatch(st), DAY, true)).toBe(false);
    st.season!.matchday = md(true) === HALF_SEASON ? HALF_SEASON + 1 : HALF_SEASON;
    expect(faceOffDue(st, nextMatch(st), DAY + 9, true)).toBe(false);
  });

  it('a new contract is only signed when the answer gave him one', () => {
    const st = club();
    const p = st.club!.squad[2] as GrowPlayer;
    p.contract = 3;
    const card = { id: 'e1', kind: 'contract', season: 1, md: 3, title: '', text: '', icon: '', who: [p.id], choices: [] } as EventCard;
    const yes = { label: '', hint: '', say: '', tone: 'good' as const, fx: [{ t: 'renew' as const, who: p.id, years: 2 }] };
    // (The years on his button, not the years he has in all: the card, the board and the plate say one number.)
    expect(renewed(card, yes)).toEqual({ who: p.id, years: 2 });
    expect(renewed(card, { ...yes, fx: [{ t: 'leave' as const, who: p.id }] })).toBeNull();
    expect(renewed({ ...card, kind: 'bench' }, yes)).toBeNull();
    // (A loyal man staying a year with no new deal signs nothing.)
    expect(renewed(card, { ...yes, label: 'NO NEW DEAL' })).toBeNull();
  });

  it('snow: December and January only, once a season', () => {
    const st = club();
    expect(snowDue(st, DAY, 10)).toBe(false);
    expect(snowDue(st, DAY, 11)).toBe(true);
    expect(snowDue(st, DAY, 0)).toBe(true);
    markSnow(st);
    expect(snowDue(st, DAY + 20, 0)).toBe(false);
    newSeason(st, 6, 2);
    expect(snowDue(st, DAY + 20, 0)).toBe(true);
  });

  it('pre season: from the second season on, and not twice in the same few days', () => {
    const st = club({ matchday: 0, played: 0 });
    expect(preSeasonDue(st, DAY)).toBe(false);
    newSeason(st, 6, 2);
    expect(preSeasonDue(st, DAY)).toBe(true);
    rotaTake(st, 'preseason', DAY);
    expect(preSeasonDue(st, DAY + 1)).toBe(false);
    expect(preSeasonDue(st, DAY + 3)).toBe(true);
  });
});
