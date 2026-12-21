import { describe, expect, it } from 'vitest';
import { RecoveryGuard, RECOVERY_TRIES } from '../src/game/matchRecovery';
import { FULL_POWER, PaceWatch, STRAIN_FPS, StrainWatch, QUICK_RETURN_MS, Trip, quickReturn, readPower, saverWanted, skipFrame } from '../src/platform/device';
import { ResolutionGovernor, resolutionLimits } from '../src/render/world';

const run = (g: ResolutionGovernor, secs: number, dt: (i: number) => number): number[] => {
  const changes: number[] = [];
  for (let t = 0, i = 0; t < secs; i++) {
    const d = dt(i);
    t += d;
    const r = g.frame(d, 0.004, true);
    if (r !== null) changes.push(r);
  }
  return changes;
};

describe('the power state the shell sends', () => {
  it('reads it, and assumes full power from anything it does not know', () => {
    expect(readPower({ lowPower: true, thermal: 1 })).toEqual({ lowPower: true, thermal: 1 });
    expect(readPower({ thermal: 9 })).toEqual({ lowPower: false, thermal: 3 });
    for (const v of [undefined, null, 'x', { lowPower: 'yes', thermal: NaN }]) expect(readPower(v)).toEqual(FULL_POWER);
  });

  it('goes lighter in Low Power Mode or when the phone is hot, not when it is only warm', () => {
    expect(saverWanted({ lowPower: true, thermal: 0 })).toBe(true);
    expect(saverWanted({ lowPower: false, thermal: 2 })).toBe(true);
    expect(saverWanted({ lowPower: false, thermal: 1 })).toBe(false);
  });
});

describe('Low Power Mode on, then off', () => {
  const iphone = () => resolutionLimits('high', 3, 852, 393, 4096);

  it('a steady 30 is its pace, not a slow phone: no pixels go', () => {
    const l = iphone();
    const g = new ResolutionGovernor(l.max, l.floor);
    expect(run(g, 60, (i) => (i % 9 === 0 ? 0.035 : 0.0333))).toEqual([]);
  });

  it('off again: full sharpness at once, not one step every ten seconds', () => {
    const l = iphone();
    const g = new ResolutionGovernor(l.max, l.floor);
    run(g, 20, (i) => (i % 2 ? 0.0667 : 0.0333));
    const full = iphone();
    g.reset(full.max, full.floor);
    expect(g.ratio).toBe(2);
    expect(run(g, 20, () => 1 / 60)).toEqual([]);
    expect(Math.round(1 / g.pace)).toBe(60);
  });

  it('a web view still held at 30 afterwards is put back on screen, twice at most, and only when nothing is live', () => {
    const w = new PaceWatch();
    const secs = (s: number, hz: number, calm: boolean) => {
      let kicks = 0;
      for (let t = 0; t < s; t += 1 / hz) if (w.frame(1 / hz, hz, calm)) kicks++;
      return kicks;
    };
    // Never armed: a slow phone is left alone.
    expect(secs(20, 30, true)).toBe(0);
    w.arm();
    expect(secs(20, 30, false)).toBe(0);
    expect(secs(20, 30, true)).toBe(2);
    // One quick frame on the way is not "back".
    w.arm();
    expect(w.frame(1 / 60, 60, true)).toBe(false);
    expect(secs(20, 30, true)).toBe(2);
    // Back at the screen's pace: done.
    w.arm();
    expect(secs(1, 60, true)).toBe(0);
    expect(secs(20, 30, true)).toBe(0);
  });
});

describe('frames dropping, whatever the reason', () => {
  const play = (w: StrainWatch, secs: number, fps: number) => { for (let t = 0; t < secs; t += 1 / fps) w.frame(1 / fps); return w.on; };

  it('puts the lighter picture on within a few seconds, at 10 frames a second or at 20', () => {
    for (const fps of [10, 20]) {
      const w = new StrainWatch();
      expect(play(w, 10, 60)).toBe(false);
      expect(play(w, 5, fps), `${fps}`).toBe(true);
    }
  });

  it('leaves a steady 30 alone, and one hitch', () => {
    const w = new StrainWatch();
    expect(STRAIN_FPS).toBeLessThan(30);
    expect(play(w, 120, 30)).toBe(false);
    w.frame(0.9);
    expect(play(w, 5, 30)).toBe(false);
  });

  it('does not flick on and off: it stays until the phone has kept up for a good while', () => {
    const w = new StrainWatch();
    play(w, 5, 12);
    expect(play(w, 20, 60)).toBe(true);
    expect(play(w, 40, 60)).toBe(false);
  });
});

describe('leaving the app and coming back', () => {
  it('one leave and one return per trip, however many events say so', () => {
    const t = new Trip();
    expect(t.back(5)).toBeNull();
    expect(t.leave(1000)).toBe(true);
    expect(t.leave(1010)).toBe(false);
    expect(t.away).toBe(true);
    expect(t.back(4000)).toBe(3000);
    expect(t.back(4001)).toBeNull();
    expect(t.away).toBe(false);
  });

  it('carries straight on after a short while away, or with a match to finish', () => {
    const now = 1_800_000_000_000;
    expect(quickReturn(String(now - 60_000), now, false)).toBe(true);
    expect(quickReturn(String(now - QUICK_RETURN_MS - 1), now, false)).toBe(false);
    expect(quickReturn(String(now - 9 * QUICK_RETURN_MS), now, true)).toBe(true);
    // A first launch, a broken value, a clock that went backwards: the title, as ever.
    for (const v of [null, '', 'soon', String(now + 60_000)]) expect(quickReturn(v, now, false)).toBe(false);
  });

  it('a saved match that keeps taking the app down is dropped, one that comes back is not', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const g = new RecoveryGuard(store);
    for (let i = 0; i < RECOVERY_TRIES; i++) expect(g.start()).toBe(true);
    expect(g.start()).toBe(false);
    // (The count starts again for the next match.)
    expect(g.start()).toBe(true);
    g.survived();
    for (let i = 0; i < 5; i++) {
      expect(g.start()).toBe(true);
      g.survived();
    }
    // No storage at all: never in the way.
    const none = new RecoveryGuard({ getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } });
    expect(none.start()).toBe(true);
    expect(() => none.survived()).not.toThrow();
  });
});

describe('the menus draw every other frame', () => {
  it('halves a 60 Hz and quarters a 120 Hz screen, and never touches live play or a 30 Hz one', () => {
    const drawn = (hz: number, live: boolean, still = false) => {
      let n = 0;
      let last = 0;
      for (let i = 1; i <= hz; i++) {
        const now = (i * 1000) / hz;
        if (skipFrame(now - last, live, still)) continue;
        last = now;
        n++;
      }
      return n;
    };
    expect(drawn(60, true)).toBe(60);
    expect(drawn(60, false)).toBe(30);
    expect(drawn(120, false)).toBe(30);
    expect(drawn(30, false)).toBe(30);
    // A paused match: a still picture, a few draws a second, and full speed the moment it is live.
    expect(drawn(60, false, true)).toBeLessThanOrEqual(6);
    expect(drawn(60, true, true)).toBe(60);
  });
});
