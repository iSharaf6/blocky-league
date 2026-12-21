import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CELEBRATION_BEAT, GOAL_SONG_IDS, GoalSongPlayer, PEAK_S, isGoalSong, type GoalSongId, type SongDesk, type SongStage } from '../src/audio/goalSongs';
import { STEPS_BAR, hookIntervals, hookNotes, lineSteps, noteNumber, scoreOf, tune, type Part } from '../src/audio/songScores';
import { SONG_LEVEL, VOICE_LEVEL, type RenderedSong } from '../src/audio/songSynth';
import { Sfx } from '../src/audio/sfx';
import { DECOR_IDS, DECOR_SLOT_OF, PASS_NET_IDS, defaultSave, normalizeDecor } from '../src/core/save';
import { DECOR_BONUS } from '../src/meta/atmosphere';
import { PHONE_PARTS, SLOT_LABEL, equipItem, equippedIn, equippedSlots, grantItem, shopItem, shopItems, soldHere } from '../src/meta/shop';
import celebrationSource from '../src/render/celebration.ts?raw';
import showsSource from '../src/render/celebShows.ts?raw';

/**
 * GOAL SONGS (audio/goalSongs.ts): a cosmetic you hear. The tunes on paper here (they are recorded in the browser), how a
 * song starts, goes round and ends, and what makes it keep quiet.
 */

describe('the shelf', () => {
  it('six songs, in their own slot, saved for ever, on the phones only', () => {
    expect(GOAL_SONG_IDS).toEqual(['songtrumpet', 'songchip', 'songsamba', 'songrock', 'songdisco', 'songdrop']);
    const prices = GOAL_SONG_IDS.map((id) => shopItem('decor', id)!.price);
    expect(prices).toEqual([1500, 1500, 1800, 2000, 2000, 2500]);
    for (const id of GOAL_SONG_IDS) {
      expect(DECOR_SLOT_OF[id], id).toBe('song');
      expect(DECOR_IDS.indexOf(id), id).toBeLessThan(DECOR_IDS.indexOf(PASS_NET_IDS[0]));
      const it = shopItem('decor', id)!;
      expect(it.slot).toBe('song');
      expect(it.blurb.length, id).toBeLessThan(90);
      expect(`${it.name} ${it.blurb}`, id).not.toMatch(/[-–—·●/]/);
      expect(PHONE_PARTS).toContain(`decor:${id}`);
      expect(DECOR_BONUS[id].chants, id).toBe(1);
    }
    expect(soldHere(shopItems(), true).some((i) => i.slot === 'song')).toBe(false);
    expect(SLOT_LABEL.song).toBe('goal song');
    expect(isGoalSong('songdrop')).toBe(true);
    expect(isGoalSong('kickfire')).toBe(false);
    expect(isGoalSong(undefined)).toBe(false);
  });

  it('one is worn at a time, and only one you own', () => {
    const s = defaultSave();
    expect(equipItem(s, 'decor', 'songdisco')).toBe(false);
    grantItem(s, 'decor', 'songdisco');
    grantItem(s, 'decor', 'songrock');
    equipItem(s, 'decor', 'songdisco');
    equipItem(s, 'decor', 'songrock');
    expect(equippedIn(s, 'decor', 'song')).toBe('songrock');
    expect(equippedSlots(s, 'decor').song).toBe('songrock');
    expect(normalizeDecor({ song: 'songrock', pitch: 'songdrop' })).toEqual({ song: 'songrock' });
  });
});

// ------------------------------------------------------------------ the tunes, on paper

/** What every football ground (and every arcade) already sings, as the steps between the notes: none of ours may be one. */
const KNOWN: { readonly [tune: string]: readonly number[] } = {
  sevenNation: [0, 3, -3, -2, -2, -1], kernkraft: [0, 0, 3, -3, -2, 2, 0], saints: [4, 1, 2, -7, 4, 1, 2], canCan: [2, 2, -2, -2, 7, 0, 0, 2, -2],
  oleOle: [5, 0, 0, -1, -2, 3, -3], heyJude: [-3, 0, 3, 2, -7], finalCountdown: [-2, 2, -7], tetris: [-5, 1, 2, -2, -1, -2, 0, 3, 4], chelseaDagger: [2, 2, -4, 4, -2],
  odeToJoy: [0, 1, 2, 0, -2, -1, -2, -2, 0, 2, 2], blueDaBaDee: [1, 2, -7, 5, 3], sandstorm: [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0], samba: [0, -2, 0, -1, 0, -2], freed: [0, 3, 0, -1, -2, 0],
  yankee: [0, 2, 2, -4, 4, -2], entertainer: [1, 1, 8, -8, 8, -8, 8], jingle: [0, 0, 0, 0, 0, 3, -7, 2, 2], funkytown: [0, -2, 2, -5, 0, 5, 5, -1, -4], survive: [-1, 1, 3, -3, -1, -2],
};

const has = (line: readonly number[], bit: readonly number[]): boolean => line.some((_, i) => bit.every((x, k) => line[i + k] === x));

describe('the tunes', () => {
  it('a hook of two to four bars that a kid can hum: in range, said more than once, big leaps rare', () => {
    for (const id of GOAL_SONG_IDS) {
      const s = scoreOf(id);
      expect(s.hook.length, id).toBeGreaterThanOrEqual(2);
      expect(s.hook.length, id).toBeLessThanOrEqual(4);
      for (const bar of s.hook) expect(lineSteps(bar), `${id} ${bar}`).toBe(STEPS_BAR);
      const n = hookNotes(s);
      // Inside an octave and a bit, and well inside what a phone's speaker plays (over 380 Hz).
      expect(Math.max(...n) - Math.min(...n), id).toBeLessThanOrEqual(15);
      expect(Math.min(...n), id).toBeGreaterThanOrEqual(67);
      expect(Math.max(...n), id).toBeLessThanOrEqual(84);
      // The same rhythm comes back: that is what sticks.
      const beat = s.hook.map((b) => tune(b).map(([at]) => at).join());
      expect(new Set(beat).size, id).toBeLessThan(beat.length);
      expect(hookIntervals(s).filter((d) => Math.abs(d) > 7).length, id).toBeLessThanOrEqual(2);
      // It goes round: the last note to the first is a step or a leap you can sing.
      expect(Math.abs(n[0] - n[n.length - 1]), id).toBeLessThanOrEqual(12);
    }
  });

  it('six different tunes, and none of the ones every ground already knows', () => {
    const lines = GOAL_SONG_IDS.map((id) => hookIntervals(scoreOf(id)));
    for (let i = 0; i < lines.length; i++) {
      for (let k = i + 1; k < lines.length; k++) {
        // No six steps in a row in common: not the same idea twice.
        for (let a = 0; a + 6 <= lines[i].length; a++) expect(has(lines[k], lines[i].slice(a, a + 6)), `${GOAL_SONG_IDS[i]} and ${GOAL_SONG_IDS[k]} at ${a}`).toBe(false);
      }
      // (Five steps in a row in any key would be somebody else's tune.)
      for (const [name, bit] of Object.entries(KNOWN)) {
        const five = Math.min(5, bit.length);
        for (let a = 0; a + five <= bit.length; a++) {
          if (bit.slice(a, a + five).every((x) => x === 0)) continue;
          expect(has(lines[i], bit.slice(a, a + five)), `${GOAL_SONG_IDS[i]} has a piece of ${name}`).toBe(false);
        }
      }
    }
  });

  it('every part fits its length; the pickup leads in, the last word is short and ends on a chord', () => {
    for (const id of GOAL_SONG_IDS) {
      const s = scoreOf(id);
      const step = 60 / s.bpm / 4;
      expect(s.loop.steps, id).toBe(s.hook.length * STEPS_BAR);
      for (const [name, p] of [['pickup', s.pickup], ['loop', s.loop], ['end', s.end]] as [string, Part][]) {
        expect(p.notes.length, `${id} ${name}`).toBeGreaterThan(10);
        for (const n of p.notes) {
          expect(n.at, `${id} ${name}`).toBeGreaterThanOrEqual(0);
          expect(n.at, `${id} ${name} ${n.inst}`).toBeLessThan(p.steps);
          expect(n.len, `${id} ${name}`).toBeGreaterThan(0);
          expect(n.v).toBeGreaterThan(0);
          expect(n.v).toBeLessThanOrEqual(1);
          expect(VOICE_LEVEL[n.inst], n.inst).toBeDefined();
        }
      }
      // Whole beats, so a hook always comes in on one.
      expect(s.pickup.steps % 4, id).toBe(0);
      expect(s.pickup.steps * step, id).toBeGreaterThan(1);
      expect(s.pickup.steps * step, id).toBeLessThan(2);
      expect(s.end.steps * step, id).toBeLessThan(2.1);
      // The last chord: at least three notes at once, held.
      const last = s.end.notes.filter((n) => n.at === s.shout.at && n.len >= 4);
      expect(last.length, id).toBeGreaterThanOrEqual(3);
      expect(s.bpm).toBeGreaterThanOrEqual(110);
      expect(s.bpm).toBeLessThanOrEqual(150);
    }
  });

  it('the mix has room on paper: no beat piles up past what the desk takes, and the tune is on top', () => {
    for (const id of GOAL_SONG_IDS) {
      const s = scoreOf(id);
      for (const p of [s.pickup, s.loop, s.end]) {
        for (let at = 0; at < p.steps; at += 0.5) {
          let sum = 0;
          for (const n of p.notes) if (n.at <= at && at < n.at + Math.max(n.len, 1)) sum += n.v * VOICE_LEVEL[n.inst].level;
          expect(sum, `${id} at ${at}`).toBeLessThan(4.6);
        }
      }
      expect(SONG_LEVEL[id]).toBeGreaterThan(0.3);
      expect(SONG_LEVEL[id]).toBeLessThan(0.7);
      // Every bass is one with overtones: a phone has nothing under 150 Hz.
      const low = s.loop.notes.filter((n) => n.midi < 48 && !['tuba', 'tri', 'sbass', 'rbass', 'dbass', 'reese', 'power', 'timp', 'tom'].includes(n.inst));
      expect(low, id).toEqual([]);
    }
  });

  it('the crowd can sing its part: low enough, inside the bar, one note at a time, OH and LA', () => {
    for (const id of GOAL_SONG_IDS) {
      const s = scoreOf(id);
      expect(s.first).toHaveLength(s.hook.length);
      expect(s.sing).toHaveLength(s.hook.length);
      expect(s.claps).toHaveLength(s.hook.length);
      // By the third bar they are singing; from the second time round they sing every bar.
      expect(s.first[2].length, id).toBeGreaterThan(0);
      for (const bar of s.sing) expect(bar.length, id).toBeGreaterThan(0);
      for (const c of s.claps) {
        expect(c, id).toMatch(/^[x.]{16}$/);
        expect(c.includes('x'), id).toBe(true);
      }
      for (const bar of [...s.first, ...s.sing]) {
        let end = 0;
        for (const [at, len, midi, vowel, on] of bar) {
          expect(at, id).toBeGreaterThanOrEqual(end - 1e-6);
          end = at + len;
          expect(end, id).toBeLessThanOrEqual(STEPS_BAR);
          expect(midi, id).toBeGreaterThanOrEqual(43);
          expect(midi, id).toBeLessThanOrEqual(64);
          expect(['a', 'o', 'ow']).toContain(vowel);
          expect(on === '' || on === 'l').toBe(true);
        }
      }
    }
  });

  it('reads notes', () => {
    expect(noteNumber('A4')).toBe(69);
    expect(noteNumber('F#5')).toBe(78);
    expect(noteNumber('Bb3')).toBe(58);
    expect(tune('C4:2 .:1 E4:3', 4)).toEqual([[4, 2, 60], [7, 3, 64]]);
    expect(() => noteNumber('H2')).toThrow();
  });
});

// ------------------------------------------------------------------ playing them

interface Src { at: number; from: number; loop: boolean; loopStart: number; loopEnd: number; stop: number; dur?: number }

/** A stand-in sound engine on a hand moved clock: every source made, everything the crowd was asked for. */
function stage() {
  const t = { now: 10 };
  const srcs: Src[] = [];
  const gains: { value: number; calls: [string, number, number][] }[] = [];
  const crowd: { at: number; notes: number; claps: number; stand: number }[] = [];
  const hushes: number[] = [];
  const ducks: [number, number][] = [];
  let hold = 0;
  let music = true;
  let other = 'off';
  const make = () => ({
    get currentTime() { return t.now; }, sampleRate: 48000,
    createGain() {
      const g = { value: 1, calls: [] as [string, number, number][] };
      gains.push(g);
      const p = {
        get value() { return g.value; }, set value(v: number) { g.value = v; },
        setValueAtTime: (v: number, at: number) => { g.calls.push(['set', v, at]); }, linearRampToValueAtTime: (v: number, at: number) => { g.calls.push(['line', v, at]); g.value = v; },
        setTargetAtTime: (v: number, at: number) => { g.calls.push(['to', v, at]); g.value = v; }, cancelScheduledValues: () => {},
      };
      return { gain: p, connect: (d: unknown) => d };
    },
    createBufferSource() {
      const s: Src & Record<string, unknown> = { at: -1, from: 0, loop: false, loopStart: 0, loopEnd: 0, stop: Infinity, buffer: null, connect: (d: unknown) => d } as never;
      srcs.push(s);
      s.start = (at: number, from = 0, dur?: number) => { s.at = at; s.from = from; s.dur = dur; };
      (s as { stop: unknown }).stop = Infinity;
      const o = s as unknown as Src;
      return new Proxy(s, { get: (x, k) => (k === 'stop' ? (at: number) => { o.stop = at; } : Reflect.get(x, k)), set: (x, k, v) => Reflect.set(x, k, v) });
    },
  });
  let ctx = make();
  const out = {
    songDeck: () => (music ? { ctx, bus: {} } : null),
    songHold: (u: number) => { hold = u; },
    singAlong: (at: number, notes: readonly unknown[], claps: readonly number[], stand: number) => { crowd.push({ at, notes: notes.length, claps: claps.length, stand }); },
    hushSong: (at: number) => { hushes.push(at); },
    duck: (d: number, s: number) => { ducks.push([d, s]); },
    unlock: () => {},
    get musicState() { return other; },
  } as unknown as SongStage;
  return { t, srcs, gains, crowd, hushes, ducks, out, hold: () => hold, mute: (on: boolean) => { music = !on; }, elsewhere: (id: string) => { other = id; }, rebuild: () => { ctx = make(); } };
}

const BEAT = 0.5;
const song = (id: GoalSongId, beat = BEAT): RenderedSong => {
  const step = beat / 4;
  const s = scoreOf(id);
  const hook = 0.02 + s.pickup.steps * step;
  return {
    id, buffer: {} as AudioBuffer, beat, step, from: 0.02, hook, loopFrom: hook + beat, loopTo: hook + beat + 64 * step,
    endFrom: hook + 70 * step, endLen: s.end.steps * step + 0.9,
  };
};

async function player(id: GoalSongId, celebration?: string) {
  const s = stage();
  const made: [GoalSongId, number | undefined][] = [];
  const desk: SongDesk = { record: async (x, _rate, beat) => { made.push([x, beat]); return song(x, beat); }, score: scoreOf };
  const p = new GoalSongPlayer(s.out, async () => desk);
  p.begin(id, celebration);
  await vi.advanceTimersByTimeAsync(0);
  /** Move both clocks on. */
  const run = async (secs: number) => {
    for (let k = 0; k < Math.round(secs / 0.1); k++) {
      s.t.now += 0.1;
      await vi.advanceTimersByTimeAsync(100);
    }
  };
  return { ...s, p, made, run };
}

describe('a goal with a song', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the hook lands on the celebration\'s big moment, the pickup before it, one voice going round', async () => {
    for (const cel of ['classic', 'backflip', 'throne', 'trexride', 'cannon']) {
      const { p, srcs, t } = await player('songtrumpet', cel);
      expect(p.goal(0, 0)).toBe(true);
      expect(srcs).toHaveLength(1);
      const [s] = srcs;
      const rec = song('songtrumpet');
      const hook = s.at + (rec.hook - rec.from);
      // On the moment, or as soon after it as the pickup allows; the roar has the first instant to itself.
      expect(hook - t.now, cel).toBeGreaterThanOrEqual(PEAK_S[cel] - 0.001);
      expect(hook - t.now, cel).toBeLessThan(Math.max(PEAK_S[cel] + 0.1, 0.25 + rec.hook));
      expect(s.at - t.now, cel).toBeGreaterThanOrEqual(0.199);
      expect(s.loop).toBe(true);
      expect(s.loopEnd - s.loopStart).toBeCloseTo(64 * rec.step, 6);
      p.stop();
    }
    // A goal explosion holds the celebration back: the song waits with it.
    const { p, srcs, t } = await player('songtrumpet', 'classic');
    p.goal(1.1, 0);
    expect(srcs[0].at + song('songtrumpet').hook - 0.02 - t.now).toBeCloseTo(1.1 + 0.05 + PEAK_S.classic, 3);
    p.stop();
  });

  it('DJ DROP and ROCKSTAR are played at their own beat, and the hook is on the drop and on the chord', async () => {
    expect(celebrationSource).toMatch(/const DJT = \{[^}]*drop: 2\.38, beat: 0\.43 \}/);
    expect(showsSource).toMatch(/const RK = \{[^}]*chord: 2\.42,/);
    expect(showsSource).toMatch(/const RK_BEAT = 0\.46;/);
    expect(CELEBRATION_BEAT).toEqual({ djdrop: 0.43, rockstar: 0.46 });
    for (const [cel, at] of [['djdrop', 2.38], ['rockstar', 2.42]] as const) {
      const { p, srcs, t, made } = await player('songdrop', cel);
      expect(made).toEqual([['songdrop', CELEBRATION_BEAT[cel]]]);
      p.goal(0, 0);
      const rec = song('songdrop', CELEBRATION_BEAT[cel]);
      expect(srcs[0].at + rec.hook - rec.from - t.now).toBeCloseTo(at + 0.05, 3);
      p.stop();
    }
  });

  it('goes round for as long as the goal is on, softer under the replay, and its last word is on the beat', async () => {
    const { p, srcs, t, run, gains, hushes, crowd } = await player('songsamba');
    p.goal(0, 0);
    const hook = srcs[0].at + song('songsamba').hook - 0.02;
    await run(4);
    p.follow(true, false, false);
    expect(gains[0].value).toBe(1);
    p.follow(true, true, false);
    expect(gains[0].value).toBeLessThan(0.8);
    await run(5);
    expect(p.playing?.ending).toBe(false);
    p.follow(false, false, false);
    expect(p.playing?.ending).toBe(true);
    expect(srcs).toHaveLength(2);
    const last = srcs[1];
    const beats = (last.at - hook) / BEAT;
    expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6);
    expect(last.at - t.now).toBeGreaterThan(0);
    expect(last.at - t.now).toBeLessThanOrEqual(BEAT + 0.03);
    // The loop is let go as the last word starts, never before, and the crowd turns with it.
    expect(srcs[0].stop).toBeGreaterThan(last.at);
    expect(srcs[0].stop).toBeLessThan(last.at + 0.15);
    expect(hushes[hushes.length - 1]).toBeCloseTo(last.at, 6);
    expect(crowd[crowd.length - 1].at).toBeCloseTo(last.at + 6 * BEAT / 4, 6);
    // ...and then there is nothing: no timer, no hold on the ground.
    await run(4);
    expect(p.playing).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the crowd: claps from the start, singing by the third bar, every bar after; from whichever stand is yours', async () => {
    const { p, srcs, run, crowd } = await player('songdisco');
    p.goal(0, 1);
    const hook = srcs[0].at + song('songdisco').hook - 0.02;
    await run(13);
    expect(crowd.length).toBeGreaterThanOrEqual(5);
    crowd.forEach((c, i) => {
      expect(c.at).toBeCloseTo(hook + i * 4 * BEAT, 6);
      expect(c.claps, `bar ${i}`).toBeGreaterThan(0);
      expect(c.stand).toBe(1);
      if (i === 2 || i >= 4) expect(c.notes, `bar ${i}`).toBeGreaterThan(0);
    });
    p.stop();
  });

  it('skipped before a note of it: silence. Skipped in the pickup: the last word, on the beat', async () => {
    const a = await player('songrock', 'throne');
    a.p.goal(0, 0);
    a.p.follow(false, false, false);
    expect(a.srcs).toHaveLength(1);
    expect(a.srcs[0].stop).toBeLessThanOrEqual(a.srcs[0].at);
    const b = await player('songrock');
    b.p.goal(0, 0);
    await b.run(1);
    b.p.follow(false, false, false);
    expect(b.srcs).toHaveLength(2);
    b.p.stop();
  });

  it('paused: quiet at once. Back with the goal still on: into the hook. Back with it over: nothing', async () => {
    const { p, srcs, run } = await player('songchip');
    p.goal(0, 0);
    await run(3);
    p.follow(true, true, true);
    expect(Number.isFinite(srcs[0].stop)).toBe(true);
    await run(3);
    expect(srcs).toHaveLength(1);
    p.follow(true, true, false);
    expect(srcs).toHaveLength(2);
    expect(srcs[1].from).toBeCloseTo(song('songchip').hook, 6);
    p.follow(true, true, true);
    p.follow(false, false, false);
    expect(srcs).toHaveLength(2);
    expect(p.playing).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('MUSIC off: no song, and one already playing goes; a context built again (a phone call) lets it go too', async () => {
    const a = await player('songdrop');
    a.mute(true);
    expect(a.p.goal(0, 0)).toBe(false);
    a.mute(false);
    expect(a.p.goal(0, 0)).toBe(true);
    await a.run(1);
    a.mute(true);
    await a.run(0.2);
    expect(a.p.playing).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const b = await player('songdrop');
    b.p.goal(0, 0);
    await b.run(1);
    b.rebuild();
    await b.run(0.2);
    expect(b.p.playing).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives way to the match\'s other music: a change on the touchline, the break', async () => {
    const { p, run, elsewhere, srcs } = await player('songrock');
    p.goal(0, 0);
    await run(3);
    p.follow(false, false, false);
    elsewhere('halftime');
    await run(0.2);
    expect(p.playing).toBeNull();
    expect(srcs.every((s) => Number.isFinite(s.stop))).toBe(true);
    // (The shop's preview plays over the menu's own loop, turned right down.)
    elsewhere('menu');
    p.preview('songrock');
    await vi.advanceTimersByTimeAsync(0);
    await run(1);
    expect(p.playing?.preview).toBe(true);
    p.stopPreview();
  });

  it('no song worn, or not recorded yet: the goal keeps its ordinary music', async () => {
    const s = stage();
    const p = new GoalSongPlayer(s.out, async () => null);
    p.begin(undefined);
    expect(p.goal(0, 0)).toBe(false);
    p.begin('songdrop');
    expect(p.goal(0, 0)).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.goal(0, 0)).toBe(false);
    expect(p.preview('kickfire')).toBe(false);
    p.end();
  });

  it('two goals in a row, the match thrown away: never two songs, nothing left on', async () => {
    const { p, srcs, run } = await player('songtrumpet');
    p.goal(0, 0);
    await run(2);
    p.goal(0, 0);
    expect(srcs).toHaveLength(2);
    expect(Number.isFinite(srcs[0].stop)).toBe(true);
    p.end();
    expect(srcs.every((s) => Number.isFinite(s.stop))).toBe(true);
    expect(p.playing).toBeNull();
    expect(p.goal(0, 0)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('THE SHOP: a tap plays it once round and its last word, the menu out of the way; another tap, or leaving, stops it', async () => {
    const { p, srcs, run, ducks, made } = await player('songtrumpet');
    expect(p.preview('songdisco')).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.playing).toMatchObject({ id: 'songdisco', preview: true });
    expect(ducks[0][0]).toBeLessThan(0.1);
    // (The next one on the shelf is being recorded already.)
    expect(made.map((m) => m[0])).toEqual(['songtrumpet', 'songdisco', 'songdrop']);
    // (A match's frames never touch it.)
    p.follow(false, false, false);
    expect(p.playing).not.toBeNull();
    await run(9.5);
    const rec = song('songdisco');
    expect(srcs).toHaveLength(2);
    expect(srcs[1].at).toBeCloseTo(srcs[0].at + rec.hook - rec.from + (rec.loopTo - rec.loopFrom), 6);
    await run(4);
    expect(p.playing).toBeNull();
    // Tapped twice quickly: the second one only.
    p.preview('songchip');
    p.preview('songdrop');
    await vi.advanceTimersByTimeAsync(0);
    expect(p.playing).toMatchObject({ id: 'songdrop' });
    p.stopPreview();
    expect(p.playing).toBeNull();
    expect(srcs.every((s) => Number.isFinite(s.stop))).toBe(true);
    expect(ducks[ducks.length - 1]).toEqual([1, 0]);
    // Straight from the shop into a match: the preview does not follow you in, not even one still being recorded.
    p.preview('songdisco');
    await vi.advanceTimersByTimeAsync(0);
    p.preview('songsamba');
    p.begin('songtrumpet');
    await vi.advanceTimersByTimeAsync(0);
    expect(p.playing).toBeNull();
    // Tapped, and gone before it was recorded.
    const q = await player('songtrumpet');
    q.p.preview('songrock');
    q.p.stopPreview();
    await vi.advanceTimersByTimeAsync(0);
    expect(q.srcs).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ------------------------------------------------------------------ in the real sound engine

/** A WebAudio stand-in that counts what is made (tests/crowdMusic.test.ts has the same one). */
function fakeAudio() {
  const made = { osc: 0, src: 0, clock: 1 };
  const param = () => ({ value: 1, setValueAtTime() { return this; }, setTargetAtTime() { return this; }, exponentialRampToValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, cancelScheduledValues() { return this; } });
  const node = () => ({
    connect: (d: unknown) => d, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {}, gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(),
    threshold: param(), ratio: param(), knee: param(), attack: param(), release: param(), detune: param(), type: '', buffer: null as unknown, loop: false, normalize: true,
  });
  class Ctx {
    state = 'running';
    sampleRate = 4000;
    destination = node();
    get currentTime() { return made.clock; }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    createGain() { return node(); }
    createDynamicsCompressor() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { made.osc++; return node(); }
    createPeriodicWave() { return {}; }
    createBufferSource() { made.src++; return node(); }
    createConvolver() { return node(); }
    createStereoPanner() { return node(); }
    createBuffer(ch: number, len: number) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { length: len, getChannelData: (i: number) => data[i] };
    }
  }
  return { made, Ctx };
}

describe('the ground around it', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function engine() {
    const { made, Ctx } = fakeAudio();
    vi.stubGlobal('window', { AudioContext: Ctx, addEventListener() {}, setInterval: () => 1, setTimeout: () => 1 });
    vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' });
    const s = new Sfx();
    s.unlock();
    s.setStadium(5, 1);
    s.setAmbienceActive(true);
    return { s, made };
  }

  it('the roar leaves its horn, claps and fanfare to the song; without one they are all there', () => {
    const { s, made } = engine();
    const cost = (sung: boolean): [number, number] => {
      const a = { ...made };
      s.goal(0, sung);
      return [made.osc - a.osc, made.src - a.src];
    };
    const [hornOsc, clapSrc] = cost(false);
    const [osc, src] = cost(true);
    expect(hornOsc - osc).toBe(3);
    expect(clapSrc - src).toBe(9);
    const stings = () => s.debugState().stings as number;
    const before = stings();
    s.songHold(5);
    s.sting('goal');
    s.sting('studio');
    expect(stings()).toBe(before);
    expect(s.debugState().forced).toBeNull();
    made.clock = 6;
    s.sting('goal');
    expect(stings()).toBe(before + 1);
  });

  it('the crowd joins in with its own voices, a couple of dozen at the very most with the song; CROWD off, none', () => {
    const { s, made } = engine();
    const line = scoreOf('songdrop').sing[0].map((n) => [n[0] * 0.12, n[1] * 0.12, n[2], n[3], n[4]] as const);
    let a = { ...made };
    s.singAlong(1.2, line, [0, 0.5, 1, 1.5], 0, 1);
    const voices = made.osc - a.osc + (made.src - a.src) + 2;
    expect(made.osc - a.osc).toBeGreaterThanOrEqual(6);
    expect(voices).toBeLessThanOrEqual(24);
    s.hushSong(2);
    s.crowdOn = false;
    a = { ...made };
    s.singAlong(3, line, [0], 0, 1);
    expect(made).toEqual(a);
    // MUSIC off: there is no deck to play on.
    expect(s.songDeck()).not.toBeNull();
    s.setMusic(false);
    expect(s.songDeck()).toBeNull();
    expect(s.songDeck(true)).toBeNull();
  });
});
