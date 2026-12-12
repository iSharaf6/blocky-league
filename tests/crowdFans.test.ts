import { describe, expect, it } from 'vitest';
import { CHAR_H } from '../src/render/characters';
import { CROWD_DENSITY, FAN_HAIR, FAN_SCALE, crowdFill, fanGeometry } from '../src/render/crowdFans';

/** Every face of a fan mesh: its axis, which way it faces, its plane, its rectangle, and its hair mask. */
function quads(full: boolean) {
  const g = fanGeometry(full);
  const P = g.getAttribute('position').array as Float32Array;
  const N = g.getAttribute('normal').array as Float32Array;
  const A = g.getAttribute('aPart').array as Float32Array;
  const out: { ax: number; sgn: number; d: number; lo: number[]; hi: number[]; mask: number }[] = [];
  for (let q = 0; q < P.length / 12; q++) {
    const v = [0, 1, 2, 3].map((k) => [P[q * 12 + k * 3], P[q * 12 + k * 3 + 1], P[q * 12 + k * 3 + 2]]);
    const n = [N[q * 12], N[q * 12 + 1], N[q * 12 + 2]];
    const ax = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2;
    const o = [0, 1, 2].filter((i) => i !== ax);
    out.push({
      ax, sgn: Math.sign(n[ax]), d: v[0][ax],
      lo: o.map((i) => Math.min(...v.map((p) => p[i]))), hi: o.map((i) => Math.max(...v.map((p) => p[i]))),
      mask: Math.floor(A[q * 4] / 100),
    });
  }
  return out;
}

describe('crowd fans (render/crowdFans.ts)', () => {
  it.each([true, false])('no two faces a fan shows (any hair style) share a plane and overlap: no z-fighting (full %s)', (full) => {
    const all = quads(full);
    for (const style of Object.values(FAN_HAIR)) {
      const bit = style === 0 ? 0 : 1 << (style - 1);
      const shown = all.filter((t) => t.mask === 0 || (t.mask & bit) !== 0);
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          const a = shown[i];
          const b = shown[j];
          if (a.ax !== b.ax || a.sgn !== b.sgn || Math.abs(a.d - b.d) > 1e-5) continue;
          const ox = Math.min(a.hi[0], b.hi[0]) - Math.max(a.lo[0], b.lo[0]);
          const oy = Math.min(a.hi[1], b.hi[1]) - Math.max(a.lo[1], b.lo[1]);
          expect(ox > 1e-5 && oy > 1e-5, `style ${style}: faces ${i} and ${j}`).toBe(false);
        }
      }
    }
  });

  it('a fan is a small blocky player (about half his height) and stays lean enough for thousands of them', () => {
    expect(FAN_SCALE).toBeGreaterThanOrEqual(0.45);
    expect(FAN_SCALE).toBeLessThanOrEqual(0.6);
    const g = fanGeometry(true);
    g.computeBoundingBox();
    const h = g.boundingBox!.max.y;
    expect(h / CHAR_H).toBeGreaterThan(0.45);
    expect(h / CHAR_H).toBeLessThan(0.6);
    expect(g.getAttribute('position').count).toBeLessThanOrEqual(260);
    expect(fanGeometry(false).getAttribute('position').count).toBeLessThan(g.getAttribute('position').count * 0.7);
  });

  it('the stands fill with the league: a park sparse, the bottom divisions half full, the top flight all but sold out', () => {
    // (matchAttendance x stadiumFill for grounds 0..5: meta/career.ts, render/stadium.ts.)
    const fills = [0.19, 0.34, 0.47, 0.62, 0.78, 0.95].map(crowdFill);
    for (let i = 1; i < fills.length; i++) expect(fills[i]).toBeGreaterThan(fills[i - 1]);
    expect(fills[0]).toBeGreaterThan(0.3);
    expect(fills[0]).toBeLessThan(0.5);
    expect(fills[1]).toBeLessThan(0.65);
    expect(fills[5]).toBeGreaterThan(0.95);
    expect(crowdFill(0.9)).toBeGreaterThan(0.93); // PLAY NOW
    expect(crowdFill(1)).toBe(1); // cup finals
    expect(CROWD_DENSITY.low).toBeLessThan(CROWD_DENSITY.medium);
  });
});
