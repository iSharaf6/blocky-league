import { CREST_H, CREST_W, crestFor, crestPixels, type CrestDesign } from '../core/crest';
import type { Kit } from '../sim/types';

/**
 * A club's pixel crest as inline SVG (core/crest.ts draws it: a shape, a field pattern, an emblem and an optional
 * banner). Your own club's is the one you designed; every other club's comes from its name and colours.
 *
 * The crest is CREST_W x CREST_H cells in a 13 x 15 box, so `px` is the size of two cells (the same box the old 13 x 15
 * crest filled: nothing around it moves). Cells of one colour in a row are merged into one rect.
 */
export function crestDesignSvg(d: CrestDesign, short: string, name: string, px = 3, cls = ''): string {
  const p = crestPixels(d, short, name);
  let rects = '';
  for (let y = 0; y < CREST_H; y++) {
    let x = 0;
    while (x < CREST_W) {
      const c = p[y * CREST_W + x];
      if (c < 0) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < CREST_W && p[y * CREST_W + x + w] === c) w++;
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="#${c.toString(16).padStart(6, '0')}"/>`;
      x += w;
    }
  }
  return `<svg class="crest-svg${cls ? ` ${cls}` : ''}" width="${(CREST_W / 2) * px}" height="${(CREST_H / 2) * px}" viewBox="0 0 ${CREST_W} ${CREST_H}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

/** The crest of the club called `name` (`short`, in `kit`), `px` to two cells: see crestDesignSvg. */
export function crestSvg(name: string, short: string, kit: Kit, px = 3): string {
  return crestDesignSvg(crestFor(name, short, kit), short, name, px);
}

/** The crest of a club not drawn yet: a shield with a question on it. */
export function mysteryCrest(px = 16): string {
  return `<svg class="cup-who" viewBox="0 0 11 12" width="${px}" height="${Math.round((px * 12) / 11)}" shape-rendering="crispEdges" role="img" aria-label="Not drawn yet"><path d="M0 0h11v8H10v1H9v1H8v1H7v1H4v-1H3v-1H2V9H1V8H0z" fill="#26262e"/><path d="M1 1h9v7H9v1H8v1H7v1H4v-1H3V9H2V8H1z" fill="#ffd23a"/><path d="M4 2h3v1H4zM7 3h1v2H7zM6 5h1v1H6zM5 6h1v1H5zM5 8h1v1H5zM3 3h1v1H3z" fill="#26262e"/></svg>`;
}
