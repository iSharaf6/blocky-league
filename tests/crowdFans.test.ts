import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CHAR_H } from '../src/render/characters';
import {
  CROWD_DENSITY, FAN_HEADS, FAN_SCALE, TIFO_ZONE_GLSL, ZONE_EDGE, bindTifoZone, cardColor, crowdFill, crowdUniforms, fanBodyGeometry,
  fanHeadGeometry, zoneCover,
} from '../src/render/crowdFans';
import { isBannedStripe } from '../src/core/noStripeClash';

/** Every face of a mesh: its axis, which way it faces, its plane and its rectangle. */
function quads(g: THREE.BufferGeometry) {
  const P = g.getAttribute('position').array as Float32Array;
  const N = g.getAttribute('normal').array as Float32Array;
  const out: { ax: number; sgn: number; d: number; lo: number[]; hi: number[] }[] = [];
  for (let q = 0; q < P.length / 12; q++) {
    const v = [0, 1, 2, 3].map((k) => [P[q * 12 + k * 3], P[q * 12 + k * 3 + 1], P[q * 12 + k * 3 + 2]]);
    const n = [N[q * 12], N[q * 12 + 1], N[q * 12 + 2]];
    const ax = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2;
    const o = [0, 1, 2].filter((i) => i !== ax);
    out.push({
      ax, sgn: Math.sign(n[ax]), d: v[0][ax],
      lo: o.map((i) => Math.min(...v.map((p) => p[i]))), hi: o.map((i) => Math.max(...v.map((p) => p[i]))),
    });
  }
  return out;
}

/** Pairs of faces that share a plane, face the same way and overlap: they would z-fight. */
function clashes(g: THREE.BufferGeometry): number {
  const all = quads(g);
  let n = 0;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (a.ax !== b.ax || a.sgn !== b.sgn || Math.abs(a.d - b.d) > 1e-5) continue;
      const ox = Math.min(a.hi[0], b.hi[0]) - Math.max(a.lo[0], b.lo[0]);
      const oy = Math.min(a.hi[1], b.hi[1]) - Math.max(a.lo[1], b.lo[1]);
      if (ox > 1e-5 && oy > 1e-5) n++;
    }
  }
  return n;
}

describe('crowd fans (render/crowdFans.ts)', () => {
  it.each([true, false])('a fan body (every piece shown at once) has no two faces sharing a plane and overlapping (full %s)', (full) => {
    expect(clashes(fanBodyGeometry(full))).toBe(0);
  });

  it.each(FAN_HEADS.map((_, i) => i))('head variant %i is the player head grid, merged: no overlapping faces, a few dozen quads', (v) => {
    const g = fanHeadGeometry(v);
    expect(clashes(g)).toBe(0);
    const verts = g.getAttribute('position').count;
    expect(verts).toBeGreaterThan(40);
    expect(verts).toBeLessThanOrEqual(v === 6 ? 760 : 340);
  });

  it('a standing fan is close to the base player height', () => {
    expect(FAN_SCALE).toBeGreaterThanOrEqual(0.8);
    expect(FAN_SCALE).toBeLessThanOrEqual(0.9);
    const g = fanHeadGeometry(0);
    g.computeBoundingBox();
    const h = g.boundingBox!.max.y;
    expect(h / CHAR_H).toBeGreaterThan(0.8);
    expect(h / CHAR_H).toBeLessThan(0.9);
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

  it('the card display is the club crest on its shirt colour in a white frame, never a blue and red band', () => {
    const crest = new Int32Array(26 * 30).fill(-1);
    for (let i = 0; i < 26 * 30; i++) if ((i % 26) > 8 && (i % 26) < 17) crest[i] = 0xffd23a;
    const cols = 37;
    const rows = 14;
    const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cardColor(crest, 0xc8102e, c, r, cols, rows)));
    expect(grid[0][0]).toBe(0xf6f4ec);
    expect(grid[7][3]).toBe(0xc8102e);
    expect(grid[7][18]).toBe(0xffd23a);
    // No row reads as bands of blue and red (the shirt red here, the frame white, the crest gold).
    for (const row of grid) expect(isBannedStripe(row, 'stripes')).toBe(false);
  });
  it('a cloth over the fans (the pre-match tifo, a bought giant tifo, the surfing flag) calms them in its zone, softly at its edge', () => {
    // x0, x1, z0, z1 (the stadium's x and z).
    const box = { x: -5, y: 5, z: -40, w: -36 };
    expect(zoneCover(box, 0, -38)).toBe(1);
    expect(zoneCover(box, 5 + ZONE_EDGE + 0.01, -38)).toBe(0);
    expect(zoneCover(box, 0, -40 - ZONE_EDGE - 0.01)).toBe(0);
    const edge = zoneCover(box, 5 + ZONE_EDGE / 2, -38);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
    // The shader reads both zones, and one binding shares them with every crowd material (fans, flags, cards).
    expect(TIFO_ZONE_GLSL).toContain('uTifoBox');
    expect(TIFO_ZONE_GLSL).toContain('uCoverBox');
    const u = crowdUniforms();
    const bound: Record<string, { value: unknown }> = {};
    bindTifoZone(bound, u);
    expect(bound.uTifoOn).toBe(u.uTifoOn);
    expect(bound.uCoverBox).toBe(u.uCoverBox);
  });
});
