/**
 * PASS AWARDS (meta/passAwards.ts): forty pass-only cosmetics, two headlining each 30-day pass. Every one is a real
 * shop item (meta/shop.ts) that only the pass hands over: never sold for coins, never a deal, a bundle, a set, a try,
 * a streak or welcome prize or a store product; every kit among them clean of blue and red stripes; and every id
 * appended to its save list, so nothing anyone already owns moves.
 */
import { describe, expect, it } from 'vitest';
import {
  AWARD_BALL_IDS, AWARD_CELEBRATION_IDS, AWARD_DECOR_IDS, AWARD_GOAL_FX_IDS, AWARD_KIT_IDS, AWARD_LOOK_IDS, AWARD_TRAIL_IDS, BALL_LOOK_IDS,
  BALL_SKIN_IDS, CELEBRATION_IDS, CELEBRATION_LOOK_IDS, SHOP_CELEBRATION_IDS, DECOR_IDS, DECOR_SLOT_OF, EVENT_BALL_IDS, GOAL_FX_IDS, KIT_IDS, LOOK_IDS, LOOK_SLOT_OF,
  PASS_IDS, TRAIL_IDS, defaultSave, normalizeSettings,
} from '../src/core/save';
import { isBannedStripe, isBlueRedPair, isBlueish, isRedish } from '../src/core/noStripeClash';
import { AWARD_CYCLE_SPAN, PASS_AWARDS, cycleAwards } from '../src/meta/passAwards';
import {
  BUNDLES, ITEM_TIER_NAMES, SHOP_CATS, affordable, buyItem, dailyDeal, featuredShelf, grantItem, itemTier, nextDeal, owns, shopItem, shopItems,
} from '../src/meta/shop';
import { STREAK_ITEMS, WELCOME_WEEK, tryPool } from '../src/meta/comeback';
import { CATALOGUE } from '../src/platform/iap';
import { KIT_DESIGNS, type Cell } from '../src/render/kitDesigns';
import { BALL_LOOK, BALL_SKINS } from '../src/render/characters';
import { GOAL_SHOWS } from '../src/render/fx/goals';
import { TRAILS } from '../src/render/fx/trails';
import { KICKOFF_SHOWS } from '../src/render/fx/stadiumFx';
import { HAIR_LOOKS, bootCell, gloveCell, headgearGeometry, isHeadgear, shadesGeometry } from '../src/render/looks';

const key = (a: { cat: string; id: string }): string => `${a.cat}:${a.id}`;
const cellColour = (c: Cell): number => (typeof c === 'number' ? c : c[0]);

describe('the forty pass awards', () => {
  it('are exactly forty, all different, in every category', () => {
    expect(PASS_AWARDS).toHaveLength(40);
    expect(new Set(PASS_AWARDS.map(key)).size).toBe(40);
    // (An id is unique across categories too: the shop's owned keys and the save lists never mix two up.)
    expect(new Set(PASS_AWARDS.map((a) => a.id)).size).toBe(40);
    for (const cat of SHOP_CATS) expect(PASS_AWARDS.some((a) => a.cat === cat), cat).toBe(true);
    // Every look slot and stadium slot that has one, at least five of each player and stadium kind.
    expect(PASS_AWARDS.filter((a) => a.cat === 'look').length).toBeGreaterThanOrEqual(5);
    expect(PASS_AWARDS.filter((a) => a.cat === 'decor').length).toBeGreaterThanOrEqual(5);
  });

  it('have names in capitals, with no hyphens, middle dots, dashes or emoji, and a blurb each', () => {
    for (const a of PASS_AWARDS) {
      expect(a.name, key(a)).toBe(a.name.toUpperCase());
      expect(a.name, key(a)).toMatch(/^[A-Z ]+$/);
      expect(a.name.length, key(a)).toBeLessThanOrEqual(18);
      const it = shopItem(a.cat, a.id)!;
      expect(it.name).toBe(a.name);
      expect(it.blurb.length, key(a)).toBeGreaterThan(10);
      expect(it.blurb, key(a)).not.toMatch(/[·–—•-]|\p{Extended_Pictographic}/u);
    }
  });

  it('each is a real shop item: pass only, no price, its own PASS AWARD tier, granted and then owned', () => {
    for (const a of PASS_AWARDS) {
      const it = shopItem(a.cat, a.id);
      expect(it, key(a)).toBeDefined();
      expect(it!.pass, key(a)).toBe(true);
      expect(it!.award, key(a)).toBe(true);
      expect(it!.price, key(a)).toBe(0);
      expect(it!.event, key(a)).toBeUndefined();
      expect(itemTier(it!)).toBe('award');
      if (a.cat === 'look') expect(it!.slot).toBe(LOOK_SLOT_OF[a.id as keyof typeof LOOK_SLOT_OF]);
      if (a.cat === 'decor') expect(it!.slot).toBe(DECOR_SLOT_OF[a.id as keyof typeof DECOR_SLOT_OF]);
      const save = defaultSave();
      expect(owns(save, a.cat, a.id), key(a)).toBe(false);
      expect(grantItem(save, a.cat, a.id), key(a)).toBe(true);
      expect(owns(save, a.cat, a.id), key(a)).toBe(true);
    }
    expect(ITEM_TIER_NAMES.award).toBe('PASS AWARD');
    // (The twelve monthly Club Pass looks keep their own tier.)
    expect(itemTier(shopItem('kit', 'pass01')!)).toBe('season');
  });

  it('are never sold: not for coins, not a deal, a bundle, a featured set, a free try, a streak or welcome prize or a store product', () => {
    const awards = new Set(PASS_AWARDS.map(key));
    const rich = defaultSave();
    rich.coins = 10_000_000;
    for (const a of PASS_AWARDS) {
      const r = buyItem(rich, a.cat, a.id);
      expect(r.ok, key(a)).toBe(false);
      if (!r.ok) expect(r.reason).toBe('pass');
    }
    expect(rich.coins).toBe(10_000_000);
    expect(affordable(rich).some((it) => awards.has(key(it)))).toBe(false);
    expect(tryPool(rich).some((it) => awards.has(key(it)))).toBe(false);
    for (const b of BUNDLES) for (const p of b.parts) expect(awards.has(key(p)), `${b.id} ${key(p)}`).toBe(false);
    for (const e of CATALOGUE) for (const p of e.items) expect(awards.has(key(p)), e.id).toBe(false);
    for (const p of Object.values(STREAK_ITEMS)) expect(awards.has(key(p))).toBe(false);
    for (const w of WELCOME_WEEK) if (w?.item) expect(awards.has(key(w.item))).toBe(false);
    // A year of daily deals (and the paid next deal), and a year of featured shelves.
    const day0 = Date.UTC(2026, 11, 13);
    for (let d = 0; d < 366; d++) {
      const day = new Date(day0 + d * 86_400_000).toISOString().slice(0, 10);
      const save = defaultSave();
      const deal = dailyDeal(save, day);
      if (deal) expect(awards.has(key(deal.item)), day).toBe(false);
      const next = nextDeal(save, day);
      if (next) expect(awards.has(key(next.item)), day).toBe(false);
      for (const it of featuredShelf(day).items) expect(awards.has(key(it)), day).toBe(false);
    }
  });

  it('rotate two at a time, always two kinds, never repeating within twenty passes', () => {
    expect(AWARD_CYCLE_SPAN).toBe(20);
    const seen = new Set<string>();
    for (let c = 0; c < 20; c++) {
      const [a, b] = cycleAwards(c);
      expect(a.cat, `cycle ${c}`).not.toBe(b.cat);
      seen.add(key(a));
      seen.add(key(b));
    }
    // Twenty passes hand over all forty, each once.
    expect(seen.size).toBe(40);
    for (let c = 0; c < 200; c++) {
      // Deterministic, and every window of twenty in a row is all forty.
      expect(cycleAwards(c)).toEqual(cycleAwards(c));
      expect(cycleAwards(c + 20)).toEqual(cycleAwards(c));
      const win = new Set<string>();
      for (let k = 0; k < 20; k++) for (const a of cycleAwards(c + k)) win.add(key(a));
      expect(win.size).toBe(40);
    }
    // Any whole number works (and odd input never throws).
    expect(cycleAwards(-1)).toEqual(cycleAwards(19));
    expect(cycleAwards(1e9)).toEqual(cycleAwards(1e9 % 20));
    expect(cycleAwards(3.7)).toEqual(cycleAwards(3));
    expect(cycleAwards(Number.NaN)).toEqual(cycleAwards(0));
    expect(cycleAwards(0)[0]).toBe(PASS_AWARDS[0]);
  });

  it('every award kit is its own design with no blue and red anywhere in it, and no banded stripes of them', () => {
    const kits = PASS_AWARDS.filter((a) => a.cat === 'kit');
    expect(kits.map((a) => a.id)).toEqual([...AWARD_KIT_IDS]);
    for (const { id } of kits) {
      const d = KIT_DESIGNS[id];
      expect(d, id).toBeDefined();
      const cols = new Set<number>([d.shirt, d.shirt2, d.shorts, d.socks, cellColour(d.sock[0]), cellColour(d.sock[1])]);
      for (let x = 0; x <= 4; x++) for (let v = 0; v <= 4; v++) for (let z = 0; z <= 7; z++) {
        const c = cellColour(d.body(x, v, z));
        cols.add(c);
        // Neighbouring cells never put blue against red.
        if (v < 4) expect(isBlueRedPair(c, cellColour(d.body(x, v + 1, z))), id).toBe(false);
        if (z < 7) expect(isBlueRedPair(c, cellColour(d.body(x, v, z + 1))), id).toBe(false);
      }
      if (d.sleeve) for (let x = 0; x <= 2; x++) for (let v = 0; v <= 2; v++) for (let z = 0; z <= 1; z++) cols.add(cellColour(d.sleeve(x, v, z)));
      if (d.shortsCell) for (let x = 0; x <= 4; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 7; z++) cols.add(cellColour(d.shortsCell(x, y, z)));
      for (const c of [d.collar?.c, d.cuff, d.stripe]) if (c !== undefined) cols.add(cellColour(c));
      const all = [...cols];
      expect(all.some(isBlueish) && all.some(isRedish), id).toBe(false);
      expect(isBannedStripe([d.shirt, d.shirt2], d.pattern), id).toBe(false);
      expect(isBannedStripe([d.shirt, d.shirt2, d.shorts, d.socks], 'stripes'), id).toBe(false);
    }
  });

  it('every award has its renderer: goal shows, trails, balls, celebrations, looks and the stadium', () => {
    for (const a of PASS_AWARDS) {
      switch (a.cat) {
        case 'goalfx': expect(GOAL_SHOWS[a.id as keyof typeof GOAL_SHOWS], a.id).toBeDefined(); break;
        case 'trail': expect(TRAILS[a.id as keyof typeof TRAILS], a.id).toBeDefined(); break;
        case 'ball':
          expect(BALL_SKINS as readonly string[]).toContain(a.id);
          expect(BALL_LOOK[a.id as keyof typeof BALL_LOOK], a.id).toBeDefined();
          break;
        case 'celebration': {
          // (A celebration is a setting: picking one survives a reload.)
          const s = normalizeSettings({ celebration: a.id });
          expect(s.celebration, a.id).toBe(a.id);
          break;
        }
        case 'kit': expect(KIT_DESIGNS[a.id], a.id).toBeDefined(); break;
        case 'look': {
          const slot = LOOK_SLOT_OF[a.id as keyof typeof LOOK_SLOT_OF];
          if (slot === 'hair') expect(HAIR_LOOKS).toContain(a.id);
          else if (slot === 'head') expect(isHeadgear(a.id) && headgearGeometry(a.id, 0.1) !== null, a.id).toBe(true);
          else if (slot === 'shades') expect(shadesGeometry(a.id, 0.1), a.id).not.toBeNull();
          else if (slot === 'boots') expect(bootCell(a.id, 0, 0), a.id).not.toBeNull();
          else if (slot === 'gloves') expect(gloveCell(a.id, 0, 0, 0), a.id).not.toBeNull();
          else throw new Error(`${a.id}: no look slot`);
          break;
        }
        case 'decor':
          if (DECOR_SLOT_OF[a.id as keyof typeof DECOR_SLOT_OF] === 'kickoff') expect(KICKOFF_SHOWS[a.id as keyof typeof KICKOFF_SHOWS], a.id).toBeDefined();
          break;
      }
    }
  });

  it('are appended to the save lists, never reordering an id anyone already owns', () => {
    // (Each list ends with its awards, in order, right after what was there before them.)
    const tail = <T>(list: readonly T[], awards: readonly T[], before: T) => {
      expect(list.slice(-awards.length)).toEqual([...awards]);
      expect(list[list.length - awards.length - 1]).toBe(before);
    };
    tail(GOAL_FX_IDS, AWARD_GOAL_FX_IDS, 'pass12');
    tail(TRAIL_IDS, AWARD_TRAIL_IDS, 'pass12');
    tail(KIT_IDS, AWARD_KIT_IDS, 'pass12');
    tail(LOOK_IDS, AWARD_LOOK_IDS, 'pass12');
    tail(BALL_LOOK_IDS, AWARD_BALL_IDS, EVENT_BALL_IDS[EVENT_BALL_IDS.length - 1]);
    // (The shop's own celebrations stand between the ladder's and these: saves keep ids, never places.)
    tail<string>(CELEBRATION_LOOK_IDS, AWARD_CELEBRATION_IDS, SHOP_CELEBRATION_IDS[SHOP_CELEBRATION_IDS.length - 1]);
    expect(DECOR_IDS.slice(-AWARD_DECOR_IDS.length)).toEqual([...AWARD_DECOR_IDS]);
    // The unlock ladder's balls and the ladder's celebrations are untouched (they end where they always did).
    expect(BALL_SKIN_IDS[BALL_SKIN_IDS.length - 1]).toBe('diamond');
    expect(BALL_LOOK_IDS.slice(0, BALL_SKIN_IDS.length)).toEqual([...BALL_SKIN_IDS]);
    expect(CELEBRATION_LOOK_IDS.slice(0, CELEBRATION_IDS.length)).toEqual([...CELEBRATION_IDS]);
    expect(PASS_IDS[PASS_IDS.length - 1]).toBe('pass12');
    // Every award id is in its category's list, and its list is what the shop sells from.
    const lists: { [cat: string]: readonly string[] } = {
      goalfx: GOAL_FX_IDS, trail: TRAIL_IDS, kit: KIT_IDS, look: LOOK_IDS, decor: DECOR_IDS, ball: BALL_LOOK_IDS, celebration: CELEBRATION_LOOK_IDS,
    };
    for (const a of PASS_AWARDS) {
      expect(lists[a.cat], key(a)).toContain(a.id);
      expect(shopItems(a.cat).some((it) => it.id === a.id), key(a)).toBe(true);
    }
  });
});
