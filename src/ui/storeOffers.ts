import { FIRST_BUY_MULT, type IapProduct } from '../platform/iap';

/** Describe the actual pack. Local prices and per-pack first bonuses do not establish a universal best rate. */
export function gemPackBadge(product: Pick<IapProduct, 'firstBonus' | 'tag' | 'bonusPct'>): string {
  if (product.firstBonus) return `FIRST BUY X${FIRST_BUY_MULT}`;
  if (product.tag === 'BEST VALUE') return 'LARGEST PACK';
  if (product.tag === 'POPULAR' && product.bonusPct > 0) return 'BONUS GEMS';
  return '';
}

/** The number in a store's own price string ("$0.99", "0,99 €", "1.500 ₫", "¥1,500"), or 0 when it can't be read. */
export function priceNumber(price: string): number {
  const s = price.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  // (One or two digits after the last mark are the pennies; three are thousands.)
  const m = /[.,](\d{1,2})$/.exec(s);
  const whole = (m ? s.slice(0, m.index) : s).replace(/[.,]/g, '');
  const n = Number(whole || 0) + (m ? Number(m[1]) / 10 ** m[1].length : 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The gem pack that gives the most gems for the money as it stands now, worked out from the very numbers on the cards:
 * the gems this buy hands over (doubled on a first buy) over the store's own price. '' when a price can't be read.
 */
export function bestGemPack(packs: readonly Pick<IapProduct, 'id' | 'gems' | 'firstBonus' | 'price'>[]): string {
  let best = '';
  let top = 0;
  for (const p of packs) {
    const cost = priceNumber(p.price);
    if (!(cost > 0)) return '';
    const rate = (p.gems * (p.firstBonus ? FIRST_BUY_MULT : 1)) / cost;
    if (rate > top * 1.0001) [best, top] = [p.id, rate];
  }
  return packs.length > 1 ? best : '';
}
