import { describe, expect, it } from 'vitest';
import { howMany, pageSpots } from '../src/ui/pager';

const at = (s: { page: number; row: number; col: number }) => `${s.page}:${s.row},${s.col}`;

describe('pages instead of long scrolling (ui/pager.ts)', () => {
  it('fills a page left to right, then the next, and leaves nothing out', () => {
    const s = pageSpots(Array.from({ length: 14 }, () => ({})), 3, 2);
    expect(s.map(at).slice(0, 8)).toEqual(['0:0,0', '0:0,1', '0:0,2', '0:1,0', '0:1,1', '0:1,2', '1:0,0', '1:0,1']);
    expect(s).toHaveLength(14);
    expect(s[13].page).toBe(2);
  });
  it('starts a page for each named part, and never shows two parts on one', () => {
    const s = pageSpots([{ sec: 'A' }, { sec: 'A' }, { sec: 'B' }, { sec: 'B' }, { sec: 'C', fresh: true }], 3, 2);
    expect(s.map((x) => x.page)).toEqual([0, 0, 1, 1, 2]);
  });
  it('gives a wide or tall item its room without covering another, in order', () => {
    const s = pageSpots([{ w: 2, h: 2 }, {}, {}, {}, { w: 3 }], 3, 2);
    expect(s.map(at)).toEqual(['0:0,0', '0:0,2', '0:1,2', '1:0,0', '1:1,0']);
    const used = new Set<string>();
    for (const x of s) for (let y = 0; y < x.h; y++) for (let c = 0; c < x.w; c++) { const k = `${x.page}:${x.row + y},${x.col + c}`; expect(used.has(k)).toBe(false); used.add(k); }
  });
  it('an item wider than the page takes the page, not forever', () => {
    expect(pageSpots([{ w: 9, h: 9 }, {}], 2, 2).map(at)).toEqual(['0:0,0', '1:0,0']);
    expect(pageSpots([], 3, 2)).toEqual([]);
  });
  it('fits as many as there is room for, one at the least', () => {
    expect(howMany(358, 104, 8)).toBe(3);
    expect(howMany(50, 104, 8)).toBe(1);
    expect(howMany(320, 104, 4)).toBe(3);
  });
});
