/**
 * NO BLUE AND RED STRIPES. FC Barcelona's trade mark (EU 001526441) is blue and garnet stripes; the owner: "please do
 * remove any combo of blue and red stripes in the game". So no kit, crest, flag, tifo, net or banner ever lays a
 * blue-family colour in bands next to a red-family colour, whatever made it (a preset, a generated club, the kit or
 * crest editor, a premium design, an old save). A sash, sleeves or a plain shirt in blue and red is fine; stripes,
 * hoops, halves, quarters and rays are not.
 *
 * Pure: no DOM, nothing from three. Every remap here is deterministic and draws no random numbers, so a generated club
 * keeps its name, players and colours and only its pattern changes.
 */

/** A colour as HSL: hue in degrees (0..360), saturation and lightness 0..1. */
export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hslOf(hex: number): Hsl {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

/**
 * Blue family: sky, royal, navy and midnight blues (hue 185..255). Teal and cyan (under 185) and purple (over 255) are
 * not; nor is anything too grey (slate, ink), too dark to have a colour, or nearly white.
 */
export function isBlueish(hex: number): boolean {
  const { h, s, l } = hslOf(hex);
  return s >= 0.22 && l >= 0.08 && l <= 0.88 && h >= 185 && h <= 255;
}

/**
 * Red family: red, scarlet, crimson, garnet, claret and maroon (hue 340..20, and a dark 320..340 for the garnets).
 * Orange (from about 20) is not, and nor are pinks: a light colour at a pink hue, or anything pale.
 */
export function isRedish(hex: number): boolean {
  const { h, s, l } = hslOf(hex);
  if (s < 0.35 || l < 0.1 || l > 0.68) return false;
  return h >= 340 || h <= 20 || (h >= 320 && l <= 0.5);
}

/** One blue-family and one red-family colour, either way round. */
export function isBlueRedPair(a: number, b: number): boolean {
  return (isBlueish(a) && isRedish(b)) || (isRedish(a) && isBlueish(b));
}

/**
 * Patterns that lay their colours side by side in bands: kit stripes, hoops and halves (two wide bands), and the
 * crest's stripes, hoops, halves, quarters and sunburst rays, plus the names a future design might use. A sash, a top
 * band (chief), a chevron, a border, sleeves and plain are single shapes on a field, not stripes.
 */
export const BANDED_PATTERNS: ReadonlySet<string> = new Set([
  'stripes', 'hoops', 'halves', 'quarters', 'rays', 'pinstripes', 'pinstripe', 'bars', 'bands', 'checks', 'checker',
]);

/** The pattern a banned stripe becomes, on kits and crests alike: a sash keeps both colours. */
export const SAFE_PATTERN = 'sash';

/**
 * Does this striped pattern put a blue-family colour next to a red-family one? `colours` are the bands in order; they
 * repeat (stripes go round the shirt), so the last band also touches the first. A pattern that isn't banded never
 * does.
 */
export function isBannedStripe(colours: readonly number[], pattern: string): boolean {
  if (!BANDED_PATTERNS.has(pattern)) return false;
  const n = colours.length;
  if (n < 2) return false;
  for (let i = 0; i < n; i++) if (isBlueRedPair(colours[i], colours[(i + 1) % n])) return true;
  return false;
}

/** A kit (or anything with a shirt, a second colour and a pattern) that never stripes blue and red: banned ones wear a sash. */
export function stripeSafeKit<K extends { shirt: number; shirt2: number; pattern: string }>(k: K): K {
  return isBannedStripe([k.shirt, k.shirt2], k.pattern) ? { ...k, pattern: SAFE_PATTERN } : k;
}

/** A crest design that never stripes blue and red: a banned field pattern becomes a sash. */
export function stripeSafeCrest<C extends { c1: number; c2: number; pattern: string }>(c: C): C {
  return isBannedStripe([c.c1, c.c2], c.pattern) ? { ...c, pattern: SAFE_PATTERN } : c;
}

const CREAM = 0xfbfbf4;
const INK = 0x26262e;

/**
 * The second colour for club-colour art drawn in bands (tifo cloth, nets, corner flags, the seats, flag waves): `b`, or
 * cream (ink on a pale first colour) when `a` and `b` are blue and red.
 */
export function stripeSafeSecond(a: number, b: number): number {
  if (!isBlueRedPair(a, b)) return b;
  return hslOf(a).l > 0.7 ? INK : CREAM;
}
