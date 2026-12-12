import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { crewOperator } from '../src/render/pitchsideCrew';

/** Every face of a quad geometry: its axis, which way it faces, its plane, its rectangle and its colour. */
function quads(g: THREE.BufferGeometry) {
  const P = g.getAttribute('position').array;
  const N = g.getAttribute('normal').array;
  const C = g.getAttribute('color').array;
  const out: { ax: number; sgn: number; d: number; lo: number[]; hi: number[]; col: string }[] = [];
  for (let i = 0; i + 11 < P.length; i += 12) {
    const ax = Math.abs(N[i]) > 0.5 ? 0 : Math.abs(N[i + 1]) > 0.5 ? 1 : 2;
    const o = [0, 1, 2].filter((k) => k !== ax);
    const v = [0, 3, 6, 9].map((k) => [P[i + k], P[i + k + 1], P[i + k + 2]]);
    out.push({
      ax, sgn: Math.sign(N[i + ax]), d: v[0][ax], col: [C[i], C[i + 1], C[i + 2]].map((c) => c.toFixed(3)).join(),
      lo: o.map((k) => Math.min(...v.map((p) => p[k]))), hi: o.map((k) => Math.max(...v.map((p) => p[k]))),
    });
  }
  return out;
}

describe('the pitchside camera crew (render/pitchsideCrew.ts)', () => {
  it.each([[false, -1], [false, 1], [true, -1], [true, 1]])('no two faces of different colours lie within 1 cm of one plane (video %s, hand %i)', (video, hand) => {
    for (let skin = 0; skin < 3; skin++) {
      const { boxes, head } = crewOperator({ skin, hair: skin * 2, hairColor: skin, beard: skin % 3, boots: 0 }, 0x32a0ea, video as boolean, hand as number);
      const all = [...quads(boxes), ...quads(head)];
      let fights = 0;
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i];
          const b = all[j];
          if (a.ax !== b.ax || a.sgn !== b.sgn || a.col === b.col || Math.abs(a.d - b.d) >= 0.01 - 1e-6) continue;
          const ox = Math.min(a.hi[0], b.hi[0]) - Math.max(a.lo[0], b.lo[0]);
          const oy = Math.min(a.hi[1], b.hi[1]) - Math.max(a.lo[1], b.lo[1]);
          if (ox > 1e-5 && oy > 1e-5) fights++;
        }
      }
      expect(fights).toBe(0);
    }
  });
});
