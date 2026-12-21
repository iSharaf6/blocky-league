import { CREST_H, CREST_W, FONT_5X7 } from '../../core/crest';
import { stripeSafeKit } from '../../core/noStripeClash';
import { plateSurname } from '../../game/signingUnveil';
import type { Kit } from '../../sim/types';
import { cssHex, shade } from '../palette';
import { inkOn } from '../sceneStage';
import { SHIRT_H, SHIRT_W, shirtCell, trimColour } from '../unveilStage';

/** What the scenes paint by hand: a crest, a shirt on a hook, a name. */

/** His surname as a plate says it: plain capitals. */
export const surname = (name: string): string => plateSurname(name) || 'PLAYER';

export function crestOnto(g: CanvasRenderingContext2D, crest: Int32Array, x0: number, y0: number, w: number, h: number): void {
  const k = Math.max(1, Math.floor(Math.min(w / CREST_W, h / CREST_H)));
  const ox = Math.round(x0 + (w - CREST_W * k) / 2);
  const oy = Math.round(y0 + (h - CREST_H * k) / 2);
  for (let y = 0; y < CREST_H; y++) for (let x = 0; x < CREST_W; x++) {
    const c = crest[y * CREST_W + x];
    if (c < 0) continue;
    g.fillStyle = cssHex(c);
    g.fillRect(ox + x * k, oy + y * k, k, k);
  }
}

/** The back of a shirt on a hook: the club's colours in its pattern, the number big (never blue and red bands: noStripeClash). */
export function shirtBack(g: CanvasRenderingContext2D, kitIn: Kit, number: number, x0: number, y0: number, s: number): void {
  const kit = stripeSafeKit(kitIn);
  const trim = trimColour(kit);
  for (let y = 0; y < SHIRT_H; y++) for (let x = 0; x < SHIRT_W; x++) {
    const cell = shirtCell(x, y);
    if (!cell) continue;
    let c = cell === 3 ? trim : kit.shirt;
    if (cell === 1 && kit.pattern === 'stripes' && ((x - 4) >> 1) % 2 === 1) c = trim;
    else if (cell !== 3 && kit.pattern === 'hoops' && Math.floor((y + 1) / 3) % 2 === 1) c = trim;
    else if (cell !== 3 && kit.pattern === 'halves' && x >= SHIRT_W / 2) c = trim;
    else if (cell === 2 && kit.pattern === 'sleeves') c = trim;
    if (y === SHIRT_H - 1 || (cell === 1 && (x === 4 || x === SHIRT_W - 5) && y > 9)) c = shade(c, 0.84);
    g.fillStyle = cssHex(c);
    g.fillRect(x0 + x * s, y0 + y * s, s, s);
  }
  // (On stripes and hoops the number stands on a patch of the first colour, or it would be lost in them.)
  const digits = String(Math.max(0, Math.round(number)) % 100).split('');
  const w = digits.length * 6 - 1;
  const nx = Math.round((SHIRT_W - w) / 2);
  const ny = 5;
  if (kit.pattern !== 'plain' && kit.pattern !== 'sleeves') {
    g.fillStyle = cssHex(kit.shirt);
    g.fillRect(x0 + (nx - 1) * s, y0 + (ny - 1) * s, (w + 2) * s, 11 * s);
  }
  g.fillStyle = cssHex(inkOn(kit.shirt));
  digits.forEach((d, i) => {
    const rows = FONT_5X7[d] ?? FONT_5X7['0'];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (rows[y][x] === '#') g.fillRect(x0 + (nx + i * 6 + x) * s, y0 + (ny + y) * s, s, s);
  });
}
