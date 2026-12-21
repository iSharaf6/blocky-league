import { describe, expect, it } from 'vitest';
import { normalizeSettings } from '../src/core/save';
import {
  HOLD_S, SceneClock, SceneGate, bounce, bump, cuesIn, cutFor, easeIn, easeOut, nextSceneMode, overshoot, ring, sceneDecision, sceneMode, smooth, type SceneScript,
} from '../src/game/scenes/core';
import { rotaRecent, rotaTake } from '../src/game/scenes/rota';
import { SCRIPTS, SoldVisit, farewell, soldScript, type ScriptId } from '../src/game/scenes/scripts';
import { MOOD_WAS, SUITS, TALK_LABEL, TALK_STYLES, TALK_SUITS_LIFT, giveTalk, moodFor, talkMood, talkReady } from '../src/game/scenes/talk';
import { createClub, defaultCareer, newSeason } from '../src/meta/career';
import { moraleOf, TALK_LIFT } from '../src/meta/morale';

const ids = Object.keys(SCRIPTS) as ScriptId[];

function career() {
  const st = defaultCareer(7);
  st.club = createClub({ name: 'Test Rovers', short: 'TST', kit: { shirt: 0xe8443a, shirt2: 0xfbfbf4, pattern: 'plain', shorts: 0xfbfbf4, socks: 0xe8443a, gk: 0x2fae5a }, formation: '4-4-2' }, 7);
  newSeason(st, 7, 1);
  return st;
}

describe('how big a goodbye', () => {
  const others = [60, 58, 57, 55, 54, 53, 52, 51, 50, 50, 49, 48, 47, 46, 45];
  const bye = (rating: number, apps: number, goals = 0, captain = false, most = 20) => farewell({ rating, apps, goals, captain }, others, most);
  it('nobody weeps for a man they never saw play, however good he is', () => {
    expect(bye(75, 0)).toBe('reserve');
    expect(bye(40, 0)).toBe('reserve');
    expect(bye(75, 2)).toBe('reserve');
  });
  it('a regular gets a clap, a star or the captain the street', () => {
    expect(bye(48, 14)).toBe('regular');
    expect(bye(48, 3, 2)).toBe('regular');
    expect(bye(60, 14)).toBe('star');
    expect(bye(48, 14, 12)).toBe('star');
    expect(bye(48, 41)).toBe('star');
    expect(bye(48, 8, 0, true)).toBe('star');
  });
  it('before a ball has been kicked the best of them still get a clap', () => {
    expect(bye(60, 0, 0, false, 0)).toBe('regular');
    expect(bye(50, 0, 0, true, 0)).toBe('regular');
    expect(bye(45, 0, 0, false, 0)).toBe('reserve');
  });
});

describe('the clock of every scene', () => {
  it('runs three to six seconds whole, and under two and a half short', () => {
    for (const id of ids) {
      const s = SCRIPTS[id];
      expect(s.full.seconds, id).toBeGreaterThanOrEqual(3);
      expect(s.full.seconds, id).toBeLessThanOrEqual(6);
      expect(s.short.seconds, id).toBeLessThanOrEqual(2.5);
      expect(s.short.seconds, id).toBeGreaterThanOrEqual(1);
      // (The short cut is a piece of the whole one.)
      expect(s.short.from + s.short.seconds, id).toBeLessThanOrEqual(s.full.seconds + 1e-9);
    }
    expect(soldScript('star').full.seconds).toBeGreaterThan(soldScript('regular').full.seconds);
    expect(soldScript('reserve').full.seconds).toBe(soldScript('regular').full.seconds);
    for (const c of soldScript('reserve').cues) expect(c.at).toBeLessThan(soldScript('reserve').full.seconds);
    expect(SCRIPTS.sold.short.seconds).toBeCloseTo(1.2);
  });

  it('is heard from the start to the finish, and in its short cut too', () => {
    for (const id of ids) {
      const s = SCRIPTS[id];
      expect(s.cues.length, id).toBeGreaterThanOrEqual(4);
      for (const c of s.cues) {
        expect(c.at, `${id} ${c.id}`).toBeGreaterThanOrEqual(0);
        expect(c.at, `${id} ${c.id}`).toBeLessThan(s.full.seconds);
      }
      expect(Math.min(...s.cues.map((c) => c.at)), id).toBeLessThan(1);
      expect(cuesIn(s.cues, s.short.from - 1e-4, s.short.from + s.short.seconds).length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives each cue once, whatever the frames', () => {
    const s = SCRIPTS.forfeit;
    let n = 0;
    let t = -1e-4;
    while (t < s.full.seconds) {
      const next = t + 0.037;
      n += cuesIn(s.cues, t, next).length;
      t = next;
    }
    expect(n).toBe(s.cues.length);
  });
});

describe('its clock', () => {
  it('holds on each hit, loses none of its cues, and stops at the end', () => {
    for (const step of [1 / 120, 1 / 60, 1 / 30, 0.1]) for (const id of ids) {
      const s = SCRIPTS[id] as SceneScript;
      const c = new SceneClock(0, s.full.seconds, s.holds);
      let heard = 0;
      let spent = 0;
      while (!c.done && spent < 20) {
        const was = c.step(step);
        spent += step;
        heard += cuesIn(s.cues, was, c.t).length;
      }
      expect(c.t, id).toBe(s.full.seconds);
      expect(heard, `${id} at ${step}`).toBe(s.cues.length);
      expect(spent, id).toBeGreaterThanOrEqual(s.full.seconds + (s.holds?.length ?? 0) * HOLD_S - 1e-6);
      expect(spent, id).toBeLessThan(s.full.seconds + (s.holds?.length ?? 0) * HOLD_S + step * 2);
    }
  });
});

describe('when a scene plays', () => {
  const ready = { renderer: true, lost: false, busy: false };
  it('once an event, never without a picture to draw it on, never when switched off', () => {
    const g = new SceneGate();
    expect(sceneDecision(g, 'a', 'on', ready)).toBeNull();
    expect(sceneDecision(g, 'a', 'on', ready)).toBe('seen');
    expect(sceneDecision(g, 'b', 'on', { ...ready, renderer: false })).toBe('no-renderer');
    // (Not owed later.)
    expect(sceneDecision(g, 'b', 'on', ready)).toBe('seen');
    expect(sceneDecision(g, 'c', 'short', { ...ready, lost: true })).toBe('context-lost');
    expect(sceneDecision(g, 'd', 'on', { ...ready, busy: true })).toBe('busy');
    expect(sceneDecision(g, 'e', 'off', ready)).toBe('off');
    expect(sceneDecision(g, 'e', 'on', ready)).toBeNull();
    expect(sceneDecision(g, '', 'on', ready)).toBe('seen');
  });

  it('whole, short or not at all, as Settings says', () => {
    const s = SCRIPTS.sold;
    expect(cutFor(s, 'on')).toBe(s.full);
    expect(cutFor(s, 'short')).toBe(s.short);
    expect(cutFor(s, 'on', true)).toBe(s.short);
    expect(cutFor(s, 'off', true)).toBeNull();
    expect(sceneMode(undefined)).toBe('on');
    expect([nextSceneMode('on'), nextSceneMode('short'), nextSceneMode('off')]).toEqual(['short', 'off', 'on']);
    expect(normalizeSettings({}).scenes).toBe('on');
    expect(normalizeSettings({ scenes: 'short' }).scenes).toBe('short');
    expect(normalizeSettings({ scenes: 'loud' }).scenes).toBe('on');
  });

  it('plays only the first sale of a visit whole', () => {
    const v = new SoldVisit();
    expect(v.sale(0)).toBe(false);
    expect(v.sale(5_000)).toBe(true);
    expect(v.sale(60_000)).toBe(true);
    v.leave();
    expect(v.sale(61_000)).toBe(false);
    expect(v.sale(61_000 + SoldVisit.REST_MS + 1)).toBe(false);
  });

  it('remembers the days since it last played', () => {
    const st = career();
    expect(rotaRecent(st, 'sold', 100)).toBe(false);
    rotaTake(st, 'sold', 100);
    expect(rotaRecent(st, 'sold', 101)).toBe(true);
    expect(rotaRecent(st, 'sold', 104)).toBe(false);
    expect(rotaRecent(st, 'sold:star', 101)).toBe(false);
  });
});

describe('the team talk', () => {
  const calm = { morale: 60, form: ['D'], mine: 60, theirs: 60, knockout: false };
  it('reads the room', () => {
    expect(moodFor({ ...calm, morale: 30 })).toBe('sad');
    expect(moodFor({ ...calm, form: ['W', 'L', 'L'] })).toBe('sad');
    expect(moodFor({ ...calm, knockout: true })).toBe('nervous');
    expect(moodFor({ ...calm, theirs: 66 })).toBe('nervous');
    expect(moodFor({ ...calm, form: ['W', 'W'], theirs: 55 })).toBe('sleepy');
    expect(new Set(Object.values(SUITS)).size).toBe(3);
    const st = career();
    expect(['sleepy', 'nervous', 'sad']).toContain(talkMood(st, null));
  });

  it('is worth what it always was whatever you say, and a little more when it suits them', () => {
    for (const style of TALK_STYLES) for (const mood of ['sleepy', 'nervous', 'sad'] as const) {
      const st = career();
      expect(talkReady(st)).toBe(true);
      const was = moraleOf(st.club!.squad[3]);
      const r = giveTalk(st, style, mood)!;
      expect(r.lift).toBeGreaterThanOrEqual(TALK_LIFT);
      expect(r.suits).toBe(SUITS[mood] === style);
      expect(r.extra).toBe(r.suits ? TALK_SUITS_LIFT : 0);
      expect(moraleOf(st.club!.squad[3])).toBe(Math.min(100, was + r.lift + r.extra));
      expect(st.events.talk).toBe(true);
      // Never twice for the same wait.
      expect(talkReady(st)).toBe(false);
      expect(giveTalk(st, style, mood)).toBeNull();
    }
  });

  it('says it in plain capitals', () => {
    for (const s of [...Object.values(TALK_LABEL), ...Object.values(MOOD_WAS)]) expect(s).toMatch(/^[A-Z ]+$/);
  });
});

describe('the easing', () => {
  it('starts and ends where it says', () => {
    for (const f of [smooth, easeOut, easeIn, bounce, overshoot]) {
      expect(f(1, 2, 0.5)).toBeCloseTo(0);
      expect(f(1, 2, 3)).toBeCloseTo(1);
    }
    expect(bump(1, 1, 1.5)).toBeCloseTo(1);
    expect(bump(1, 1, 0.9) + bump(1, 1, 2.1)).toBe(0);
    expect(ring(1, 0.5)).toBe(0);
    expect(Math.abs(ring(1, 4))).toBeLessThan(1e-6);
  });
});
