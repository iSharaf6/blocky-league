/**
 * CLUB PASS AWARDS: the 40 pass-only looks that headline the 30-day Club Pass, two a cycle (meta/pass.ts hands them
 * over). Every one is a real shop item (meta/shop.ts: `pass: true`, price 0, tier PASS AWARD), never sold for coins,
 * never in a daily deal or a set, and given nowhere else. Their ids are appended to the core/save.ts id lists.
 */
import type { ShopCat } from './shop';

export interface PassAward { cat: ShopCat; id: string; name: string }

/**
 * In cycle order: awards 2c and 2c+1 headline cycle c (always two different categories, a big look and a second
 * one). Append-only like the save's id lists: never reorder or rename (a cycle's awards must never change).
 */
export const PASS_AWARDS: readonly PassAward[] = [
  { cat: 'kit', id: 'circuit', name: 'CIRCUIT BOARD' }, { cat: 'goalfx', id: 'ufo', name: 'UFO ABDUCTION' },
  { cat: 'celebration', id: 'bowling', name: 'BOWLING STRIKE' }, { cat: 'ball', id: 'puffer', name: 'PUFFER FISH' },
  { cat: 'trail', id: 'butterfly', name: 'BUTTERFLIES' }, { cat: 'decor', id: 'flagpinwheel', name: 'PINWHEEL FLAGS' },
  { cat: 'goalfx', id: 'dominoes', name: 'DOMINO RUN' }, { cat: 'look', id: 'propeller', name: 'PROPELLER CAP' },
  { cat: 'kit', id: 'paintsplat', name: 'PAINT SPLAT' }, { cat: 'trail', id: 'fireflies', name: 'FIREFLIES' },
  { cat: 'ball', id: 'ladybird', name: 'LADYBIRD' }, { cat: 'decor', id: 'kickballoons', name: 'HOT AIR BALLOONS' },
  { cat: 'goalfx', id: 'jackbox', name: 'JACK IN THE BOX' }, { cat: 'look', id: 'jetboots', name: 'JET BOOTS' },
  { cat: 'kit', id: 'scales', name: 'DRAGON SCALES' }, { cat: 'celebration', id: 'leapfrog', name: 'LEAPFROG' },
  { cat: 'trail', id: 'helix', name: 'DOUBLE HELIX' }, { cat: 'ball', id: 'yarn', name: 'BALL OF YARN' },
  { cat: 'goalfx', id: 'planes', name: 'PAPER PLANES' }, { cat: 'decor', id: 'netweb', name: 'WEB NETS' },
  { cat: 'kit', id: 'halftone', name: 'HALFTONE' }, { cat: 'look', id: 'bearpaws', name: 'BEAR PAWS' },
  { cat: 'ball', id: 'peppermint', name: 'PEPPERMINT' }, { cat: 'trail', id: 'rings', name: 'CLOUD RINGS' },
  { cat: 'goalfx', id: 'beanstalk', name: 'BEANSTALK' }, { cat: 'decor', id: 'mowwaves', name: 'MOWN WAVES' },
  { cat: 'celebration', id: 'shoulders', name: 'SHOULDER HIGH' }, { cat: 'kit', id: 'argyle', name: 'ARGYLE' },
  { cat: 'look', id: 'cybervisor', name: 'CYBER VISOR' }, { cat: 'trail', id: 'bees', name: 'BUSY BEES' },
  { cat: 'goalfx', id: 'whale', name: 'WHALE BREACH' }, { cat: 'ball', id: 'robo', name: 'ROBO BALL' },
  { cat: 'kit', id: 'patchwork', name: 'PATCHWORK' }, { cat: 'decor', id: 'lightfairy', name: 'FAIRY LIGHTS' },
  { cat: 'look', id: 'pompadour', name: 'POMPADOUR' }, { cat: 'trail', id: 'feathers', name: 'FEATHERS' },
  { cat: 'goalfx', id: 'ghosts', name: 'GHOST PARADE' }, { cat: 'ball', id: 'monster', name: 'FUZZY MONSTER' },
  { cat: 'kit', id: 'topo', name: 'CONTOUR MAP' }, { cat: 'decor', id: 'tifobeach', name: 'BEACH BALLS' },
];

/** How many cycles before the awards come round again (two a cycle). */
export const AWARD_CYCLE_SPAN = PASS_AWARDS.length / 2;

/** The two awards that headline 30-day pass cycle `cycle` (any integer; deterministic; repeats every 20 cycles). */
export function cycleAwards(cycle: number): readonly [PassAward, PassAward] {
  const n = AWARD_CYCLE_SPAN;
  const c = Number.isFinite(cycle) ? Math.trunc(cycle) : 0;
  const i = ((c % n) + n) % n;
  return [PASS_AWARDS[2 * i], PASS_AWARDS[2 * i + 1]] as const;
}
