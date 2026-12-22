/**
 * The Blocky League game logo as crisp inline SVG, with no font dependency:
 *
 *  - the WORDMARK: "BLOCKY" (cream) over "LEAGUE" (yellow) in Silkscreen Bold's own pixel grid (the glyph bitmaps
 *    below were read back from the game's Silkscreen 700 face, one cell = one font pixel), with the title
 *    screen's dark outline and chunky drop;
 *  - the MARK: the SQUARE BALL, a football that is a block (the app's icon), as flat shapes with its own ink outline;
 *  - the LOCKUPS: horizontal (mark left, wordmark right), stacked (mark above), and the mark alone.
 *
 * Everything is in "cell" units (one Silkscreen pixel) and scales to any size; the wordmark is crispEdges so
 * its rects stay hard. The store icons and covers (store-assets/) are rendered from these same functions, so
 * the in-game title and the store art are one logo. See docs/BRAND.md.
 */

export const LOGO_INK = '#26262e';
export const LOGO_CREAM = '#fbfbf4';
export const LOGO_YELLOW = '#ffd23a';
export const LOGO_SKY = '#5cc8f5';

/** Silkscreen Bold, 5 cells tall, as read from the font ('.' clear, 'X' ink; ink columns only). */
const GLYPHS: Record<string, readonly string[]> = {
  B: ['XXXX.', 'XX.XX', 'XXXXX', 'XX.XX', 'XXXX.'],
  L: ['XX..', 'XX..', 'XX..', 'XX..', 'XXXX'],
  O: ['.XXX.', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.'],
  C: ['.XXX.', 'XX.XX', 'XX...', 'XX.XX', '.XXX.'],
  K: ['XX.XX', 'XXX..', 'XX...', 'XXX..', 'XX.XX'],
  Y: ['XX..XX', '.XXXX.', '..XX..', '..XX..', '..XX..'],
  E: ['XXXX', 'XX..', 'XXXX', 'XX..', 'XXXX'],
  A: ['.XXX.', 'XX.XX', 'XXXXX', 'XX.XX', 'XX.XX'],
  G: ['.XXXX', 'XX...', 'XX.XX', 'XX.XX', '.XXX.'],
  U: ['XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.'],
};
const CAP = 5;
/** Silkscreen's natural letter gap (one cell of side bearing on each side). */
const GAP = 2;

interface Rect { x: number; y: number; w: number; h: number }

/** Horizontal runs of ink for a word, as cell rects with the word's left edge at 0. Width = the ink width. */
function wordRects(word: string): { rects: Rect[]; width: number } {
  const rects: Rect[] = [];
  let x = 0;
  for (const ch of word) {
    const rows = GLYPHS[ch];
    if (!rows) throw new Error(`gameLogo: no glyph for "${ch}"`);
    rows.forEach((row, y) => {
      let start = -1;
      for (let i = 0; i <= row.length; i++) {
        const on = i < row.length && row[i] === 'X';
        if (on && start < 0) start = i;
        if (!on && start >= 0) { rects.push({ x: x + start, y, w: i - start, h: 1 }); start = -1; }
      }
    });
    x += rows[0].length + GAP;
  }
  return { rects, width: x - GAP };
}

const WORD_1 = wordRects('BLOCKY');
const WORD_2 = wordRects('LEAGUE');
/** Cells between the two lines' cap boxes (the title screen's line-height 0.86 gives ~1.9). */
const LINE_GAP = 2;
/** Wordmark ink box in cells. */
export const WORDMARK_CELLS = { w: Math.max(WORD_1.width, WORD_2.width), h: CAP * 2 + LINE_GAP };

export interface WordmarkStyle {
  /** Outline thickness in cells (the title's dark edge). */
  outline?: number;
  /** Drop (extrusion below) in cells. */
  drop?: number;
  ink?: string;
  top?: string;
  bottom?: string;
}
const WORD_STYLE: Required<WordmarkStyle> = { outline: 0.25, drop: 0.75, ink: LOGO_INK, top: LOGO_CREAM, bottom: LOGO_YELLOW };

function rectsSvg(rects: Rect[], dx: number, dy: number, grow: number, fill: string): string {
  let s = `<g fill="${fill}">`;
  for (const r of rects) s += `<rect x="${r.x + dx - grow}" y="${r.y + dy - grow}" width="${r.w + grow * 2}" height="${r.h + grow * 2}"/>`;
  return s + '</g>';
}

/**
 * The wordmark's SVG body (no <svg> wrapper), in cell units with the ink box's top-left at (0, 0): the two lines
 * centred on each other, each as a dark outline + drop layer under the coloured ink.
 */
export function wordmarkBody(style: WordmarkStyle = {}): string {
  const st = { ...WORD_STYLE, ...style };
  const cx1 = (WORDMARK_CELLS.w - WORD_1.width) / 2;
  const cx2 = (WORDMARK_CELLS.w - WORD_2.width) / 2;
  const y2 = CAP + LINE_GAP;
  // Shadow layer: the outline grown around every rect, plus the same shape pushed down by the drop in quarter-cell
  // steps, so the drop reads as a solid slab under each letter (like the title's stacked text-shadows).
  const shadow = (rects: Rect[], dx: number, dy: number) => {
    const steps = Math.max(1, Math.ceil(st.drop / 0.25));
    let out = '';
    for (let i = 0; i <= steps; i++) out += rectsSvg(rects, dx, dy + (st.drop * i) / steps, st.outline, st.ink);
    return out;
  };
  return shadow(WORD_1.rects, cx1, 0) + shadow(WORD_2.rects, cx2, y2) + rectsSvg(WORD_1.rects, cx1, 0, 0, st.top) + rectsSvg(WORD_2.rects, cx2, y2, 0, st.bottom);
}

/** Outer box of the wordmark including outline and drop, in cells: [x, y, w, h] relative to the ink box origin. */
export function wordmarkBox(style: WordmarkStyle = {}): [number, number, number, number] {
  const st = { ...WORD_STYLE, ...style };
  return [-st.outline, -st.outline, WORDMARK_CELLS.w + st.outline * 2, WORDMARK_CELLS.h + st.outline * 2 + st.drop];
}

/** The wordmark alone as an <svg>, `heightPx` tall (outline and drop included). */
export function wordmarkSvg(heightPx: number, style: WordmarkStyle = {}, cls = 'bl-wordmark'): string {
  const [bx, by, bw, bh] = wordmarkBox(style);
  const w = Math.round((heightPx * bw) / bh);
  return `<svg class="${cls}" width="${w}" height="${heightPx}" viewBox="${bx} ${by} ${bw} ${bh}" shape-rendering="crispEdges" role="img" aria-label="Blocky League">${wordmarkBody(style)}</svg>`;
}

// ------------------------------------------------------------------------------------------------ the mark

/**
 * The SQUARE BALL: a football that is a block, the owner's own drawing (22 Dec 2026), as shapes in that drawing's
 * pixels. One ink silhouette, then the panels by face: the top brightest, the front cream, the side in shade. The
 * ink left between them is the seams, the patches and the outline, so it needs no other outline on any background.
 */
const BALL_INK = '#14151c';
const BALL_FACES: readonly { fill: string; d: string }[] = [
  { fill: BALL_INK, d: 'M310 222 868 132 1011 228 1116 822 963 1047 333 1130 224 1047 117 450Z' },
  { // top
    fill: '#ffffff',
    d: 'M325 247 469 222 446 280 273 391 206 377ZM451 288 554 307 527 367 313 399 285 394Z' +
      'M701 252 834 305 721 341 538 366 563 307ZM687 187 858 158 978 239 896 322 706 244Z',
  },
  { // front
    fill: '#fffdf5',
    d: 'M311 414 525 384 541 539 377 687 183 661 171 592 274 539ZM536 382 712 358 779 484 887 515 899 596 744 656 552 536Z' +
      'M186 674 378 699 456 878 386 973 230 919ZM743 669 902 609 943 852 801 936 699 851Z' +
      'M465 885 692 859 794 945 767 1047 450 1089 394 981Z',
  },
  { // side
    fill: '#cdced1',
    d: 'M988 257 1026 482 974 611 915 594 904 515 907 336ZM917 606 972 622 1084 779 1090 812 984 972Z',
  },
];
/** The silhouette's bounding box [x, y, w, h]. */
const BALL_BOX: readonly [number, number, number, number] = [117, 132, 999, 998];

/** The mark's SVG body (no wrapper) and its bounding box [x, y, w, h]. */
export function markBody(): { body: string; box: readonly [number, number, number, number] } {
  return { body: BALL_FACES.map((f) => `<path fill="${f.fill}" d="${f.d}"/>`).join(''), box: BALL_BOX };
}

/** The mark alone as an <svg>, `sizePx` tall. */
export function markSvg(sizePx: number, cls = 'bl-mark'): string {
  const { body, box } = markBody();
  const w = Math.round((sizePx * box[2]) / box[3]);
  return `<svg class="${cls}" width="${w}" height="${sizePx}" viewBox="${box.join(' ')}" aria-hidden="true">${body}</svg>`;
}

export type LogoLockup = 'horizontal' | 'stacked' | 'mark';

export interface LockupOptions {
  /** Stacked lockup: the mark's width as a fraction of the wordmark's (0.6 for store art; the title uses less). */
  markWidth?: number;
}

/**
 * A full lockup as an <svg>, `heightPx` tall:
 *  - 'horizontal': the mark on the left at the wordmark's height, a 2-cell gap, the wordmark;
 *  - 'stacked': the mark above the wordmark, both centred;
 *  - 'mark': the mark alone.
 */
export function logoSvg(kind: LogoLockup, heightPx: number, style: WordmarkStyle = {}, cls = 'bl-logo', lock: LockupOptions = {}): string {
  if (kind === 'mark') return markSvg(heightPx, cls);
  const { vb, markT, wordT } = lockupLayout(kind, style, lock);
  const w = Math.round((heightPx * vb[2]) / vb[3]);
  return `<svg class="${cls}" width="${w}" height="${heightPx}" viewBox="${vb.join(' ')}" role="img" aria-label="Blocky League">` +
    `<g transform="${markT}">${markBody().body}</g>` +
    `<g transform="${wordT}" shape-rendering="crispEdges">${wordmarkBody(style)}</g></svg>`;
}

/** A lockup's size in wordmark cells [w, h]: at a whole multiple of 4 px per cell every letter edge is on a pixel. */
export function lockupCells(kind: Exclude<LogoLockup, 'mark'>, style: WordmarkStyle = {}, lock: LockupOptions = {}): [number, number] {
  const { vb } = lockupLayout(kind, style, lock);
  return [vb[2], vb[3]];
}

function lockupLayout(kind: Exclude<LogoLockup, 'mark'>, style: WordmarkStyle, lock: LockupOptions): { vb: [number, number, number, number]; markT: string; wordT: string } {
  const [wx, wy, ww, wh] = wordmarkBox(style);
  const [mx, my, mw, mh] = markBody().box;
  let vb: [number, number, number, number];
  let markT: string;
  let wordT: string;
  // The wordmark's outer box always starts on a whole cell of the lockup (the gap under / beside the mark is
  // rounded up to one), so at a whole number of pixels per cell every letter edge lands on a pixel (store art).
  if (kind === 'horizontal') {
    const scale = wh / mh; // mark as tall as the wordmark's outer box
    const mW = mw * scale;
    const at = Math.ceil(mW + GAP);
    vb = [0, 0, at + ww, wh];
    markT = `translate(${(at - GAP - mW) / 2 - mx * scale} ${-my * scale}) scale(${scale})`;
    wordT = `translate(${at - wx} ${-wy})`;
  } else {
    const scale = (ww * (lock.markWidth ?? 0.6)) / mw;
    const mW = mw * scale, mH = mh * scale;
    const at = Math.ceil(mH + 1.5);
    vb = [0, 0, ww, at + wh];
    markT = `translate(${(ww - mW) / 2 - mx * scale} ${(at - 1.5 - mH) / 2 - my * scale}) scale(${scale})`;
    wordT = `translate(${-wx} ${at - wy})`;
  }
  return { vb, markT, wordT };
}
