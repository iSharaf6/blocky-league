import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnClock, TopRate, drawingSurface, matchRate } from '../src/platform/ownClock';

describe("the match on the screen's own clock", () => {
  it('asks the shell for its beat once, and to stop it once', () => {
    const ask = vi.fn();
    const c = new OwnClock(ask);
    c.want(0);
    c.want(60);
    c.want(60);
    c.want(0);
    expect(ask.mock.calls).toEqual([[60], [0]]);
  });

  it('spaces the pictures evenly however unevenly the beats are heard', () => {
    const c = new OwnClock(() => {});
    c.want(60);
    const late = [0, 6, 1, 9, 0, 4, 12, 2];
    const at = late.map((l, i) => c.beat(50_000 + i * 16.667, 1000 + i * 16.667 + l)!);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeCloseTo(16.667, 3);
  });

  it('comes back to the page\'s time after a stall, and never runs backwards', () => {
    const c = new OwnClock(() => {});
    c.want(60);
    const a = c.beat(0, 1000)!;
    const b = c.beat(16, 1400)!;
    expect(b).toBe(1400);
    const d = c.beat(500, 1410)!;
    expect(d).toBeGreaterThanOrEqual(b);
    expect(b).toBeGreaterThan(a);
  });

  it('leaves the drawing to the page when the beats stop, or before they start', () => {
    const c = new OwnClock(() => {});
    expect(c.beating(0)).toBe(false);
    c.want(60);
    expect(c.beating(10)).toBe(false);
    c.beat(0, 20);
    expect(c.beating(30)).toBe(true);
    expect(c.beating(400)).toBe(false);
  });

  it('turns off a beat left running from before the page was loaded again', () => {
    const ask = vi.fn();
    const c = new OwnClock(ask);
    expect(c.beat(5, 5)).toBe(null);
    expect(ask).toHaveBeenCalledWith(0);
  });
});

describe('what the game draws on', () => {
  afterEach(() => vi.unstubAllGlobals());
  const canvas = (out: unknown) => ({ transferControlToOffscreen: vi.fn(() => out) }) as unknown as HTMLCanvasElement & { transferControlToOffscreen: ReturnType<typeof vi.fn> };
  const web = (gl: unknown) => vi.stubGlobal('OffscreenCanvas', class { getContext() { return gl; } });

  it('is handed over where the web view can draw 3D on one', () => {
    web({ getExtension: () => null });
    const out = {};
    expect(drawingSurface(canvas(out))).toBe(out);
  });

  it('stays the canvas itself, never handed over, where it cannot', () => {
    const c = canvas({});
    expect(drawingSurface(c)).toBe(c);
    web(null);
    expect(drawingSurface(c)).toBe(c);
    expect(c.transferControlToOffscreen).not.toHaveBeenCalled();
  });
});

describe('how many pictures a second a match gets', () => {
  const p = (lowPower: boolean, thermal: 0 | 1 | 2 | 3, hz = 60) => ({ lowPower, thermal, hz });

  it('is 60 where iOS holds the page to 30: Low Power Mode, or a hot phone', () => {
    for (const x of [p(true, 0), p(true, 2), p(false, 2), p(true, 0, 120), p(false, 2, 120)]) expect(matchRate(x, false)).toBe(60);
  });

  it("is all a faster screen has while the phone is at ease, and the page's own 60 on the others", () => {
    expect(matchRate(p(false, 0, 120), false)).toBe(120);
    expect(matchRate(p(false, 0, 120), true)).toBe(0);
    expect(matchRate(p(false, 1), false)).toBe(0);
  });

  it('asks nothing extra of a phone at its hottest', () => {
    for (const lpm of [false, true]) expect(matchRate(p(lpm, 3, 120), false)).toBe(0);
  });

  it('gives up a fast screen for the match when the phone cannot keep up, not for one hitch', () => {
    const play = (t: TopRate, secs: number, fps: number) => { for (let i = 0; i < secs * fps; i++) t.frame(1 / fps, 120); };
    const t = new TopRate();
    play(t, 20, 118);
    t.frame(0.2, 120);
    play(t, 10, 118);
    expect(t.topped).toBe(false);
    play(t, 7, 90);
    expect(t.topped).toBe(true);
    t.reset();
    expect(t.topped).toBe(false);
  });
});
