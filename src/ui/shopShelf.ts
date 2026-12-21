/**
 * What the shop's shelves show and in what order (ui/shop.ts draws them): a long list is split into kinds, one chip
 * each, and only one kind is on screen at a time, so nothing has to be hunted for down a page of everything.
 */
import { PHONE_PARTS, SLOT_LABEL, itemKey, type ShopCat, type ShopItem } from '../meta/shop';

export interface Kind {
  id: string;
  /** The chip's word: capitals, short, no hyphens. */
  label: string;
  have: number;
  total: number;
}

/** The kinds of the slot categories, the biggest show first. One not named here is new: it leads. */
const ORDER: { readonly [cat: string]: readonly string[] } = {
  look: ['squad', 'head', 'hair', 'boots', 'shades', 'arm', 'gloves'],
  decor: ['world', 'song', 'kickoff', 'mascot', 'lights', 'tifo', 'net', 'pitch', 'flags', 'seats'],
};
const WORD: { readonly [slot: string]: string } = {
  squad: 'SQUADS', hair: 'HAIR', head: 'HATS', arm: 'ARMBANDS', boots: 'BOOTS', gloves: 'GLOVES', shades: 'SHADES',
  world: 'WORLDS', song: 'SONGS', pitch: 'PITCH', net: 'NETS', flags: 'FLAGS', seats: 'SEATS', tifo: 'CROWD', kickoff: 'SHOWS', lights: 'LIGHTS', mascot: 'MASCOTS',
};
/** The two halves of a category without slots (kits, balls). */
export const TO_GET = 'get';
export const YOURS = 'mine';

type Mine = (it: ShopItem) => boolean;

export const kindWord = (slot: string): string => WORD[slot] ?? ((SLOT_LABEL as { [k: string]: string | undefined })[slot] ?? slot).toUpperCase();

/** The kind `it` is listed under (undefined: its category has none, the goals). */
export function kindOf(it: ShopItem, mine: Mine): string | undefined {
  if (it.slot) return it.slot;
  return it.cat === 'kit' || it.cat === 'ball' ? (mine(it) ? YOURS : TO_GET) : undefined;
}

/** A category's chips: every slot that has something in it, or TO GET and YOURS. Empty ones stay out. */
export function kindsOf(cat: ShopCat, items: readonly ShopItem[], mine: Mine): Kind[] {
  const have = items.filter(mine).length;
  if (cat === 'kit' || cat === 'ball') {
    return [
      { id: TO_GET, label: 'TO GET', have: 0, total: items.length - have },
      { id: YOURS, label: 'YOURS', have, total: have },
    ].filter((k) => k.total > 0);
  }
  const order = ORDER[cat] ?? [];
  const slots = [...new Set(items.map((x) => x.slot as string | undefined).filter((x): x is string => !!x))];
  return slots.sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((id) => {
    const of = items.filter((x) => x.slot === id);
    return { id, label: kindWord(id), have: of.filter(mine).length, total: of.length };
  });
}

/**
 * The order on a shelf: today's deal, then what he can still get, the best (dearest) first and the newest before an
 * older one at the same price, then what only playing earns, then what he owns, the one he wears before the rest.
 */
export function shelfOrder(items: readonly ShopItem[], mine: Mine, worn: Mine, deal = ''): ShopItem[] {
  const rank = (it: ShopItem): number => (mine(it) ? (worn(it) ? 3 : 4) : itemKey(it.cat, it.id) === deal ? 0 : it.pass ? 2 : 1);
  const age = (it: ShopItem): number => PHONE_PARTS.indexOf(itemKey(it.cat, it.id));
  return [...items].sort((a, b) => rank(a) - rank(b) || b.price - a.price || age(b) - age(a));
}
