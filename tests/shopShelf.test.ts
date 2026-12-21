import { describe, expect, it } from 'vitest';
import { DECOR_SLOTS, LOOK_SLOTS } from '../src/core/save';
import { shopItem, shopItems, type ShopItem } from '../src/meta/shop';
import { TO_GET, YOURS, kindOf, kindWord, kindsOf, shelfOrder } from '../src/ui/shopShelf';
import { bestGemPack, priceNumber } from '../src/ui/storeOffers';

declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');

const none = (): boolean => false;
const sold = (cat: Parameters<typeof shopItems>[0]): ShopItem[] => shopItems(cat).filter((x) => !x.pass);

describe('the shop shows one kind at a time (docs/UX.md section 11)', () => {
  it('every slot that has a look in it has a chip, and every look is under exactly one of them', () => {
    for (const cat of ['look', 'decor'] as const) {
      const all = sold(cat);
      const kinds = kindsOf(cat, all, none);
      expect(kinds.reduce((n, k) => n + k.total, 0)).toBe(all.length);
      expect(new Set(kinds.map((k) => k.id)).size).toBe(kinds.length);
      for (const it of all) expect(kinds.some((k) => k.id === kindOf(it, none))).toBe(true);
    }
    // (The squad skins were on sale with no chip of their own.)
    expect(kindsOf('look', sold('look'), none)[0].id).toBe('squad');
  });

  it('chip words are short, in capitals, with no hyphens or slashes', () => {
    for (const slot of [...LOOK_SLOTS, ...DECOR_SLOTS]) expect(kindWord(slot)).toMatch(/^[A-Z ]{3,9}$/);
  });

  it('a kind nobody has named yet still gets a chip, and leads', () => {
    const fake = { ...shopItem('decor', 'netglow')!, slot: 'blimp' } as unknown as ShopItem;
    const kinds = kindsOf('decor', [...sold('decor'), fake], none);
    expect(kinds[0]).toMatchObject({ id: 'blimp', label: 'BLIMP', total: 1 });
  });

  it('kits and balls split into TO GET and YOURS, and an empty half is not offered', () => {
    const kits = sold('kit');
    const mine = (it: ShopItem): boolean => it.price === 0;
    expect(kindsOf('kit', kits, mine).map((k) => k.id)).toEqual([TO_GET, YOURS]);
    expect(kindOf(kits.find(mine)!, mine)).toBe(YOURS);
    expect(kindsOf('kit', kits, () => true).map((k) => k.id)).toEqual([YOURS]);
    expect(kindsOf('goalfx', sold('goalfx'), none)).toEqual([]);
  });

  it('counts what is owned', () => {
    const squad = kindsOf('look', sold('look'), (it) => it.id === 'squadrobot').find((k) => k.id === 'squad')!;
    expect(squad.have).toBe(1);
    expect(squad.total).toBeGreaterThanOrEqual(6);
  });
});

describe('a shelf is in the order he shops it', () => {
  const kits = sold('kit');
  const mine = (it: ShopItem): boolean => it.id === 'club' || it.id === 'galaxy';
  const worn = (it: ShopItem): boolean => it.id === 'club';

  it("today's deal, then the best first, then what only playing earns, then his own with the worn one before the rest", () => {
    const pass = shopItems('kit').find((x) => x.pass)!;
    const order = shelfOrder([...kits, pass], mine, worn, 'kit:zigzag').map((x) => x.id);
    expect(order[0]).toBe('zigzag');
    expect(order.slice(-2)).toEqual(['club', 'galaxy']);
    expect(order[order.length - 3]).toBe(pass.id);
    const prices = order.slice(1, -3).map((id) => shopItem('kit', id)!.price);
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
  });

  it('drops nothing and leaves the list it was given alone', () => {
    const before = kits.map((x) => x.id);
    expect(shelfOrder(kits, mine, worn).map((x) => x.id).sort()).toEqual([...before].sort());
    expect(kits.map((x) => x.id)).toEqual(before);
  });
});

describe('the best gem pack is worked out from the numbers on the cards', () => {
  it('reads a price however the store writes it', () => {
    expect(priceNumber('$0.99')).toBeCloseTo(0.99);
    expect(priceNumber('US$19.99')).toBeCloseTo(19.99);
    expect(priceNumber('0,99 €')).toBeCloseTo(0.99);
    expect(priceNumber('1.234,50 kr')).toBeCloseTo(1234.5);
    expect(priceNumber('¥1,500')).toBe(1500);
    expect(priceNumber('25.000 ₫')).toBe(25000);
    expect(priceNumber('FREE')).toBe(0);
  });

  it('names the most gems for the money as it stands, and nothing when a price is not a number', () => {
    const p = (id: string, gems: number, price: string, firstBonus = false) => ({ id, gems, price, firstBonus });
    expect(bestGemPack([p('a', 100, '$0.99'), p('b', 3000, '$19.99')])).toBe('b');
    // (A small pack doubled on its first buy beats the big one bought before: then it is the best, and says so.)
    expect(bestGemPack([p('a', 100, '$0.99', true), p('b', 3000, '$19.99')])).toBe('a');
    expect(bestGemPack([p('a', 100, 'SOON'), p('b', 3000, '$19.99')])).toBe('');
    expect(bestGemPack([p('a', 100, '$0.99')])).toBe('');
  });
});

describe('nothing in the shop, the store or the badges scrolls', () => {
  const read = (f: string): string => readFileSync(`src/ui/${f}`, 'utf8');
  it('no list is a scrolling pane, and no box in their styles may scroll', () => {
    for (const f of ['shop.ts', 'badges.ts']) expect(read(f), f).not.toContain('pane-scroll');
    for (const f of ['shop.css', 'store.css', 'badges.css']) expect(read(f), f).not.toMatch(/overflow(-[xy])?:\s*(auto|scroll)/);
  });
  it('a jump to a set, a deal or a look turns to its page', () => {
    const shop = read('shop.ts');
    expect(shop).toContain('if (revealPick) forgetPage(pageKey());');
    expect(shop).toMatch(/seeset: [\s\S]{0,260}lastKind\.featured = 'sets';[\s\S]{0,120}revealPick = true;/);
    expect(shop).toMatch(/const goItem = [\s\S]{0,160}aim\(cat, id\);/);
  });
});
