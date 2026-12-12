import { describe, expect, it } from 'vitest';
import {
  isBannedStripe, isBlueRedPair, isBlueish, isRedish, stripeSafeCrest, stripeSafeKit, stripeSafeSecond,
} from '../src/core/noStripeClash';
import { CREST_PATTERNS, crestPixels, crestRoles, defaultCrest, normalizeCrest, randomCrest, type CrestDesign } from '../src/core/crest';
import { Rng } from '../src/core/rng';
import { KIT_COLORS, PRESET_CLUBS, randomClubSeed } from '../src/meta/data';
import { BOTTOM_DIVISION, PATTERNS, createClub, migrateCareer, newSeason, randomKit } from '../src/meta/career';
import { drawContinental, drawWorld } from '../src/meta/comps';
import { readKit, readsApart } from '../src/game/kitContrast';
import { KIT_DESIGNS, kitDesign, type Cell, type KitDesign } from '../src/render/kitDesigns';
import { netColor } from '../src/render/stadiumStyle';
import { STRIPE_NOTE, crestEditorHandlers, crestEditorHtml, type CrestEditState } from '../src/ui/crestEditor';
import { kitEditorHtml, kitHandlers, type KitPart } from '../src/ui/club';
import { shirtArt } from '../src/ui/menus';
import type { Kit, KitPattern } from '../src/sim/types';

/**
 * NO BLUE AND RED STRIPES (FC Barcelona's trade mark, EU 001526441). The owner: "please do remove any combo of blue
 * and red stripes in the game". No preset, generated club, premium design, editor pick or old save may stripe a
 * blue-family colour next to a red-family one, and the renderers never draw it whatever they are handed.
 */

const C = KIT_COLORS;
const COLOURS = Object.values(KIT_COLORS) as number[];
const kitBanned = (k: Pick<Kit, 'shirt' | 'shirt2' | 'pattern'>) => isBannedStripe([k.shirt, k.shirt2], k.pattern);
const crestBanned = (d: Pick<CrestDesign, 'c1' | 'c2' | 'pattern'>) => isBannedStripe([d.c1, d.c2], d.pattern);
const cellColour = (c: Cell): number => (typeof c === 'number' ? c : c[0]);
/** An element as the handlers read it. */
const el = (v: string) => ({ dataset: { v } }) as unknown as HTMLElement;

describe('blue and red families on the game palette', () => {
  it('the kit palette: sky, blue and navy are blue; red, crimson and maroon are red; nothing else is either', () => {
    const blue = Object.entries(KIT_COLORS).filter(([, c]) => isBlueish(c)).map(([n]) => n).sort();
    const red = Object.entries(KIT_COLORS).filter(([, c]) => isRedish(c)).map(([n]) => n).sort();
    expect(blue).toEqual(['blue', 'navy', 'sky']);
    expect(red).toEqual(['crimson', 'maroon', 'red']);
  });

  it('garnet, claret, maroon and scarlet are red; Barcelona blue is blue; pink, orange, teal, cyan and purple are neither', () => {
    for (const c of [0xa50044, 0x7f1734, 0x800000, 0xdb0030, 0xff2400, 0x9b1b30, 0x5a0f18]) expect(isRedish(c), c.toString(16)).toBe(true);
    for (const c of [0x004d98, 0x1d3c8f, 0x0a1f5c, 0x5cc8f5, 0xa8e4ff]) expect(isBlueish(c), c.toString(16)).toBe(true);
    for (const c of [C.orange, C.pink, 0xff3c9e, 0xff8ad0, C.gold, C.brown]) expect(isRedish(c), c.toString(16)).toBe(false);
    for (const c of [C.teal, 0x3cf7ff, C.purple, 0x8a5cf6, C.grey, C.black, C.white, 0x26262e]) expect(isBlueish(c), c.toString(16)).toBe(false);
  });

  it('banded patterns in blue and red are banned, single shapes are not, and bands repeat round the shirt', () => {
    for (const p of ['stripes', 'hoops', 'halves', 'quarters', 'rays', 'pinstripes']) {
      expect(isBannedStripe([C.navy, C.red], p), p).toBe(true);
      expect(isBannedStripe([C.crimson, C.sky], p), p).toBe(true);
      expect(isBannedStripe([C.red, C.white], p), p).toBe(false);
      expect(isBannedStripe([C.navy, C.gold], p), p).toBe(false);
    }
    for (const p of ['plain', 'sash', 'sleeves', 'chief', 'chevron', 'border']) expect(isBannedStripe([C.navy, C.red], p), p).toBe(false);
    // Three bands repeat: the red one also meets the blue one. Blue and red kept apart by white do not touch.
    expect(isBannedStripe([C.blue, C.white, C.red], 'stripes')).toBe(true);
    expect(isBannedStripe([C.blue, C.white, C.red, C.white], 'stripes')).toBe(false);
  });

  it('a banned kit or crest keeps its colours and becomes a sash; a fine one is handed back untouched', () => {
    const k: Kit = { shirt: C.navy, shirt2: C.red, pattern: 'stripes', shorts: C.navy, socks: C.red, gk: C.lime };
    expect(stripeSafeKit(k)).toEqual({ ...k, pattern: 'sash' });
    const ok: Kit = { ...k, shirt2: C.white };
    expect(stripeSafeKit(ok)).toBe(ok);
    const d: CrestDesign = { shape: 'shield', pattern: 'hoops', emblem: 'lion', c1: C.maroon, c2: C.blue, c3: 0xfbfbf4, banner: true };
    expect(stripeSafeCrest(d)).toEqual({ ...d, pattern: 'sash' });
    expect(stripeSafeSecond(C.navy, C.red)).toBe(0xfbfbf4);
    expect(stripeSafeSecond(C.navy, C.gold)).toBe(C.gold);
  });
});

describe('the sweep: nothing in the game stripes blue and red', () => {
  it('every preset club: kit and crest', () => {
    for (const c of PRESET_CLUBS) {
      expect(kitBanned(c.kit), c.short).toBe(false);
      expect(crestBanned(defaultCrest(c.name, c.short, c.kit)), c.short).toBe(false);
    }
  });

  it('Stonehaven United, the hero club: navy with a gold sash, and it reads apart from every preset the old stripes did', () => {
    const sto = PRESET_CLUBS.find((c) => c.short === 'STO')!;
    expect(sto.kit).toEqual({ shirt: C.navy, shirt2: C.gold, pattern: 'sash', shorts: C.navy, socks: C.gold, gk: C.lime });
    const old: Kit = { shirt: C.navy, shirt2: C.red, pattern: 'stripes', shorts: C.navy, socks: C.red, gk: C.lime };
    let apart = 0;
    for (const c of PRESET_CLUBS) {
      if (c === sto) continue;
      if (readsApart(readKit(old), readKit(c.kit))) expect(readsApart(readKit(sto.kit), readKit(c.kit)), c.short).toBe(true);
      if (readsApart(readKit(sto.kit), readKit(c.kit))) apart++;
    }
    expect(apart).toBeGreaterThanOrEqual(4);
    // Its crest: navy and gold, a cream emblem that reads on both.
    const cr = defaultCrest(sto.name, sto.short, sto.kit);
    expect([cr.c1, cr.c2]).toEqual([C.navy, C.gold]);
    expect(cr.c3).toBe(0xfbfbf4);
  });

  it('3,000 generated clubs (league, cups, the Continental and World Club Cups, the SHUFFLE kit) and their crests', () => {
    let clubs = 0;
    let blueRed = 0;
    const check = (name: string, short: string, k: Kit) => {
      clubs++;
      expect(kitBanned(k), `${name} ${k.pattern}`).toBe(false);
      expect(crestBanned(defaultCrest(name, short, k)), name).toBe(false);
      if (isBlueRedPair(k.shirt, k.shirt2)) {
        blueRed++;
        expect(['plain', 'sash', 'sleeves']).toContain(k.pattern);
      }
    };
    for (let seed = 1; seed <= 1000; seed++) {
      const rng = new Rng(seed * 7919);
      const s = randomClubSeed(rng, 30 + (seed % 60));
      check(s.name, s.short, s.kit);
      // No extra draws: always the same eight, so every later club, player and name is as it was.
      const ref = new Rng(seed * 7919);
      for (let i = 0; i < 8; i++) ref.next();
      expect(rng.state()).toBe(ref.state());
    }
    for (let seed = 1; seed <= 1000; seed++) {
      const rng = new Rng(seed * 104729);
      check('Shuffle FC', 'SHU', randomKit(rng));
      const ref = new Rng(seed * 104729);
      for (let i = 0; i < 5; i++) ref.next();
      expect(rng.state()).toBe(ref.state());
    }
    for (let seed = 1; seed <= 140; seed++) {
      const st = migrateCareer(null, seed);
      st.club = createClub({ name: 'Pixel Park', short: 'PIX', kit: { shirt: C.white, shirt2: C.black, pattern: 'plain', shorts: C.black, socks: C.white, gk: 0 }, formation: '4-4-2' }, seed);
      const season = newSeason(st, seed % 2 ? BOTTOM_DIVISION : 1, 1);
      for (const r of season.rivals) check(r.name, r.short, r.kit);
      for (const g of season.cup?.guests ?? []) check(g.name, g.short, g.kit);
      const own = { name: 'Pixel Park', short: 'PIX' };
      for (const c of drawContinental(seed, own, season.rivals).clubs) check(c.name, c.short, c.kit);
      for (const c of drawWorld(seed, own).clubs) check(c.name, c.short, c.kit);
    }
    expect(clubs).toBeGreaterThanOrEqual(3000);
    // The remap really ran: blue and red clubs still come up, in a sash (or plain, or sleeves).
    expect(blueRed).toBeGreaterThan(20);
  });

  it('random crests (the RANDOM button) never stripe blue and red', () => {
    const rng = new Rng(99);
    for (let i = 0; i < 3000; i++) expect(crestBanned(randomCrest(() => rng.next(), COLOURS))).toBe(false);
  });

  it('every premium and Club Pass kit: no blue-family colour anywhere with a red-family one', () => {
    for (const d of Object.values(KIT_DESIGNS)) {
      const cols = new Set<number>([d.shirt, d.shirt2, d.shorts, d.socks, cellColour(d.sock[0]), cellColour(d.sock[1])]);
      for (let x = 0; x <= 4; x++) for (let v = 0; v <= 4; v++) for (let z = 0; z <= 7; z++) cols.add(cellColour(d.body(x, v, z)));
      if (d.sleeve) for (let x = 0; x <= 2; x++) for (let v = 0; v <= 2; v++) for (let z = 0; z <= 1; z++) cols.add(cellColour(d.sleeve(x, v, z)));
      for (const c of [d.collar?.c, d.cuff, d.stripe]) if (c !== undefined) cols.add(cellColour(c));
      const all = [...cols];
      expect(all.some(isBlueish) && all.some(isRedish), d.id).toBe(false);
      expect(kitBanned(d), d.id).toBe(false);
    }
  });

  it('the BIG CREST kit in any club colours: no red cell against a blue one, trims never red on blue', () => {
    for (const a of COLOURS) for (const b of COLOURS) {
      const d = kitDesign('crest', { shirt: a, shirt2: b, pattern: 'plain', shorts: a, socks: a, gk: C.lime }) as KitDesign;
      for (let x = 0; x <= 4; x++) for (let v = 0; v <= 4; v++) for (let z = 0; z <= 7; z++) {
        const c = cellColour(d.body(x, v, z));
        if (v < 4) expect(isBlueRedPair(c, cellColour(d.body(x, v + 1, z))), `${a} ${b}`).toBe(false);
        if (z < 7) expect(isBlueRedPair(c, cellColour(d.body(x, v, z + 1))), `${a} ${b}`).toBe(false);
      }
      for (const t of [d.collar!.c, d.cuff!, d.stripe!, d.sock[1]]) {
        expect(isBlueRedPair(d.shirt, cellColour(t)) || isBlueRedPair(d.shorts, cellColour(t)) || isBlueRedPair(d.socks, cellColour(t))).toBe(false);
      }
    }
  });

  it('every kit editor choice: from any kit, any colour or pattern tap leaves no blue and red stripes', () => {
    const notes: string[] = [];
    for (const a of COLOURS) for (const b of COLOURS) for (const p0 of PATTERNS) {
      const start: Kit = stripeSafeKit({ shirt: a, shirt2: b, pattern: p0, shorts: a, socks: b, gk: 0 });
      // The editor greys exactly the banned patterns.
      const html = kitEditorHtml(start, 'shirt');
      for (const p of PATTERNS) {
        const btn = new RegExp(`class="mc-pat [^"]*"\\s+data-a="pattern" data-v="${p}"`).exec(html)?.[0] ?? '';
        expect(btn.includes(' off'), `${a} ${b} ${p}`).toBe(isBannedStripe([a, b], p));
      }
      for (const part of ['shirt', 'shirt2'] as KitPart[]) {
        for (const c of COLOURS) {
          const k = { ...start };
          kitHandlers(k, { v: part }, () => {}, (m) => notes.push(m)).color(el(String(c)) as HTMLInputElement);
          expect(kitBanned(k)).toBe(false);
        }
      }
      for (const p of PATTERNS) {
        const k = { ...start };
        kitHandlers(k, { v: 'shirt' }, () => {}, (m) => notes.push(m)).pattern(el(p) as HTMLInputElement);
        expect(kitBanned(k)).toBe(false);
        expect(k.pattern).toBe(isBannedStripe([a, b], p) ? start.pattern : p);
      }
    }
    expect(notes.length).toBeGreaterThan(0);
    expect(new Set(notes)).toEqual(new Set([STRIPE_NOTE]));
  });

  it('a colour pick that would stripe blue and red switches the kit to a sash and says why', () => {
    const k: Kit = { shirt: C.navy, shirt2: C.white, pattern: 'stripes', shorts: C.navy, socks: C.white, gk: 0 };
    const notes: string[] = [];
    kitHandlers(k, { v: 'shirt2' }, () => {}, (m) => notes.push(m)).color(el(String(C.red)) as HTMLInputElement);
    expect(k).toMatchObject({ shirt: C.navy, shirt2: C.red, pattern: 'sash' });
    expect(notes).toEqual(['STRIPES NEED ANOTHER COLOUR']);
  });

  it('every crest designer choice and every crest pattern: no blue and red stripes', () => {
    const notes: string[] = [];
    for (const a of COLOURS) for (const b of COLOURS) for (const p0 of CREST_PATTERNS) {
      const start = stripeSafeCrest<CrestDesign>({ shape: 'shield', pattern: p0, emblem: 'ball', c1: a, c2: b, c3: 0xfbfbf4, banner: false });
      for (const col of ['c1', 'c2', 'c3'] as const) for (const c of COLOURS) {
        const s: CrestEditState = { crest: { ...start }, tab: 'color', col };
        crestEditorHandlers(s, () => ({ shirt: a, shirt2: b }), () => {}, (m) => notes.push(m)).ccolor(el(String(c)) as HTMLInputElement);
        expect(crestBanned(s.crest)).toBe(false);
      }
      for (const p of CREST_PATTERNS) {
        const s: CrestEditState = { crest: { ...start }, tab: 'pattern', col: 'c1' };
        crestEditorHandlers(s, () => ({ shirt: a, shirt2: b }), () => {}, (m) => notes.push(m)).cpattern(el(p) as HTMLInputElement);
        expect(crestBanned(s.crest)).toBe(false);
      }
    }
    expect(new Set(notes)).toEqual(new Set([STRIPE_NOTE]));
    // The pattern tab greys the banned fields.
    const html = crestEditorHtml({ crest: { shape: 'shield', pattern: 'sash', emblem: 'ball', c1: C.navy, c2: C.red, c3: 0xfbfbf4, banner: false }, tab: 'pattern', col: 'c1' }, 'Pixel Park', 'PIX');
    for (const p of CREST_PATTERNS) {
      const off = new RegExp(`class="crx-pick off" data-a="cpattern" data-v="${p}"`).test(html);
      expect(off, p).toBe(isBannedStripe([C.navy, C.red], p));
    }
  });
});

describe('the renderers never draw it, whatever they are handed', () => {
  it('a banned crest is drawn as its sash, in every shape', () => {
    for (const p of CREST_PATTERNS) {
      const d: CrestDesign = { shape: 'classic', pattern: p, emblem: 'star', c1: C.navy, c2: C.red, c3: 0xfbfbf4, banner: true };
      const safe = stripeSafeCrest(d);
      expect([...crestPixels(d, 'STO', 'Stonehaven United')]).toEqual([...crestPixels(safe, 'STO', 'Stonehaven United')]);
      expect([...crestRoles(d, 'STO')]).toEqual([...crestRoles(safe, 'STO')]);
    }
  });

  it('a banned kit is drawn as its sash on the flat shirt art', () => {
    for (const p of ['stripes', 'hoops', 'halves'] as KitPattern[]) {
      const k: Kit = { shirt: C.navy, shirt2: C.red, pattern: p, shorts: C.navy, socks: C.red, gk: C.lime };
      expect(shirtArt(k, 4)).toBe(shirtArt({ ...k, pattern: 'sash' }, 4));
    }
    const rw: Kit = { shirt: C.red, shirt2: C.white, pattern: 'stripes', shorts: C.white, socks: C.red, gk: C.green };
    expect(shirtArt(rw, 4)).not.toBe(shirtArt({ ...rw, pattern: 'sash' }, 4));
  });

  it('club-stripe nets never run blue and red', () => {
    for (let z = -3.66; z <= 3.66; z += 0.1) expect(netColor('netclub', C.navy, C.red, 0, 1, z)).not.toBe(C.red);
    expect(new Set(Array.from({ length: 80 }, (_, i) => netColor('netclub', C.red, C.white, 0, 1, -3.66 + i * 0.0915)))).toEqual(new Set([C.red, C.white]));
  });
});

describe('old saves', () => {
  /** A career save as an older build wrote it, with the club, its crest and a rival in blue and red stripes (or not). */
  function oldSave(pattern: 'stripes' | 'sash', crestPattern: 'quarters' | 'sash') {
    const st = migrateCareer(null, 11);
    st.club = createClub({ name: 'Pixel Park', short: 'PIX', kit: { shirt: C.white, shirt2: C.black, pattern: 'plain', shorts: C.black, socks: C.white, gk: 0 }, formation: '4-3-3' }, 11);
    newSeason(st, BOTTOM_DIVISION, 1);
    const raw = JSON.parse(JSON.stringify(st));
    raw.club.kit = { shirt: C.navy, shirt2: C.crimson, pattern, shorts: C.navy, socks: C.crimson, gk: C.lime };
    raw.club.crest = { shape: 'kite', pattern: crestPattern, emblem: 'eagle', c1: C.crimson, c2: C.blue, c3: 0xffc23a, banner: true };
    raw.season.rivals[2].kit = { shirt: C.sky, shirt2: C.maroon, pattern: pattern === 'stripes' ? 'hoops' : 'sash', shorts: C.white, socks: C.sky, gk: C.orange };
    return raw;
  }

  it('a saved club, crest and rival in blue and red stripes load as a sash in the same colours, and nothing else changes', () => {
    const got = migrateCareer(oldSave('stripes', 'quarters'), 1);
    expect(got.club!.kit).toEqual({ shirt: C.navy, shirt2: C.crimson, pattern: 'sash', shorts: C.navy, socks: C.crimson, gk: C.lime });
    expect(got.club!.crest).toEqual({ shape: 'kite', pattern: 'sash', emblem: 'eagle', c1: C.crimson, c2: C.blue, c3: 0xffc23a, banner: true });
    expect(got.season!.rivals[2].kit).toEqual({ shirt: C.sky, shirt2: C.maroon, pattern: 'sash', shorts: C.white, socks: C.sky, gk: C.orange });
    // Everything else is exactly what the same save with sashes already in it loads as.
    expect(got).toEqual(migrateCareer(oldSave('sash', 'sash'), 1));
  });

  it('idempotent: loading the migrated save again changes nothing', () => {
    const once = migrateCareer(oldSave('stripes', 'quarters'), 1);
    const twice = migrateCareer(JSON.parse(JSON.stringify(once)), 1);
    expect(twice).toEqual(once);
  });

  it('a saved crest in any banded blue and red field becomes a non-stripe one; other crests are kept as they were', () => {
    const fb = defaultCrest('Pixel Park', 'PIX', { shirt: C.white, shirt2: C.black });
    for (const p of CREST_PATTERNS) {
      const raw = { shape: 'shield', pattern: p, emblem: 'lion', c1: C.navy, c2: C.red, c3: 0xfbfbf4, banner: false };
      const got = normalizeCrest(raw, fb);
      expect(crestBanned(got), p).toBe(false);
      expect(got.pattern).toBe(isBannedStripe([C.navy, C.red], p) ? 'sash' : p);
      expect(normalizeCrest({ ...raw, c2: C.white }, fb).pattern).toBe(p);
    }
  });
});
