/**
 * THE HOME END'S TIFO: the home club's fans raise a choreography before a big kick-off (and a home match's first of
 * the session), shown off by the TIFO cut-scene (game/tifoShow.ts). It takes the STYLE of the great terrace
 * choreographies, never any real club's design, crest, colours or words: everything comes from the home club (its
 * kit, its second colour, its crest as core/crest.ts draws it, player-made ones included, its name and short name),
 * and the only words are the club's names and the approved family-friendly cheers (render/stadium.ts bannerTexts).
 * No pyro, no smoke.
 *
 * The designs (one per match, picked from the match's seed and the club: pickTifo):
 * - mosaic: every row of the end holds up cards; together they make the crest on a burst of the club's colours, the
 *   short name either side, and the front row holds the slogan banner along the rail.
 * - unroll: a giant painted cloth unrolled from the back rows down over the fans, rippling: the club's captain, painted
 *   from his own player model in the club's kit, holding the crest up on two poles to a sunburst, the slogan along its foot.
 * - twotier: the top of the end in sunburst rays or diagonal sweeps of the club's colours round the crest, the bottom
 *   rows spelling the short name in cards.
 * - shirt: the whole end one giant club shirt in its real kit (stripeSafeKit: never blue and red stripes), the crest
 *   on its chest and the 12 for the fans on its front.
 * - scarves: a scarf wall, every fan holding the club's scarf up over his head, swaying.
 * - ticker: a ticker-tape and confetti storm in the club's colours, big crest flags waving across the end.
 * - figure: a giant of the club's captain (his own player model, in the club's kit) raised up out of the back of the
 *   end, the crest held over his head on two poles, the rows below in the club's colours spelling its name.
 *
 * Cheap by design: a design is two to four meshes (or one instanced set), rebuilt nowhere and updated on the CPU only
 * while it is up; once it is lowered at the kick-off the whole group is hidden. Everything sits clear of the seats,
 * the fans and the stand's own faces (the cards 0.78 m in front of the fans' faces, the cloth 2.35 m over the rows):
 * no shared planes.
 */
import * as THREE from 'three';
import { CREST_H, CREST_W, FONT_5X7 } from '../core/crest';
import { stripeSafeSecond } from '../core/noStripeClash';
import type { Kit, PlayerDef } from '../sim/types';
import { Footballer, footballerTopVoxels, HAND_Y, paintFootballerFront, raisedGrips, VU } from './characters';
import { cssHex, mix, shade } from './palette';
import { FRONT_WALL_D } from './stadium';
import { paintShirt, SHIRT_H, SHIRT_W } from './unveilStage';

export const TIFO_DESIGNS = ['mosaic', 'unroll', 'twotier', 'shirt', 'scarves', 'ticker', 'figure'] as const;
export type TifoDesign = (typeof TIFO_DESIGNS)[number];
/** The grand ones, for the big matches (cups, the Winter Cup, derbies, the top division, finals). */
export const GRAND_TIFOS: readonly TifoDesign[] = ['unroll', 'twotier', 'shirt', 'figure', 'mosaic'];
/** An ordinary home match's. */
export const EVERYDAY_TIFOS: readonly TifoDesign[] = ['scarves', 'ticker', 'mosaic'];
export type TifoQuality = 'high' | 'medium' | 'low';

/** The home club, as the tifo needs it. `slogan`: one of the approved cheers (render/stadium.ts bannerTexts). */
export interface TifoClub {
  name: string;
  short: string;
  kit: Kit;
  /** core/crest.ts crestPixels: CREST_W x CREST_H colours, -1 clear. Null: the short name stands in. */
  crest: Int32Array | null;
  slogan: string;
  /** The giant on the cloth and the cut-out: the club's captain (his own look and number). None: FAN_HERO. */
  hero?: PlayerDef;
}

/** The giant when the club names nobody: a fan in the club's shirt with the 12 (the fans' number). */
const FAN_HERO: PlayerDef = {
  id: 'tifo-fan', name: 'FAN', number: 12, role: 'MF',
  stats: { pace: 50, shooting: 50, passing: 50, dribbling: 50, defending: 50, keeping: 10, stamina: 50 },
  look: { skin: 1, hair: 1, hairColor: 0, beard: 0, boots: 0x26262e },
};

/** How far his raised arms lean out from straight up (radians): a V that keeps his hands clear of his head. */
const HERO_LIFT = 0.46;
/** The crest board he holds up (model voxels): its gap over his hair, height, width and the poles' thickness. */
const BOARD = { gap: 1.2, h: 10, w: 19, pole: 0.7 } as const;

/** The stand the tifo goes up in (render/stadium.ts tifoStand): its side, front edge, half-length and row profile. */
export interface TifoStand {
  side: 'far' | 'near' | 'left' | 'right';
  front: number;
  span: number;
  rows: readonly { d: number; h: number; tier: number }[];
}

/** Where along the stand the tifo runs (stand-local, m). */
export interface TifoRange {
  a0: number;
  a1: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

/** LOW graphics: the designs with many moving parts become the card mosaic (the cloth and the card ones stay). */
export function lowTifo(d: TifoDesign): TifoDesign {
  return d === 'scarves' || d === 'ticker' || d === 'figure' ? 'mosaic' : d;
}

/** This match's design: the same for the same match seed and home club, a grand one for a big match. */
export function pickTifo(seed: number, club: string, big: boolean, quality: TifoQuality = 'high'): TifoDesign {
  const list = big ? GRAND_TIFOS : EVERYDAY_TIFOS;
  const d = list[hash(`${club.trim().toUpperCase()}|${seed >>> 0}`) % list.length];
  return quality === 'low' ? lowTifo(d) : d;
}

/** Sunburst rays or diagonal sweeps for the two-tier choreo (by the same seed). */
export function tifoSweeps(seed: number, club: string): boolean {
  return (hash(`${club.trim().toUpperCase()}|sweep|${seed >>> 0}`) & 1) === 1;
}

/** The world point of stand-local (along, d out from the stand's front edge, height y). */
export function standPoint(st: TifoStand, along: number, d: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  const f = st.front + d;
  switch (st.side) {
    case 'far': return out.set(along, y, -f);
    case 'near': return out.set(along, y, f);
    case 'left': return out.set(-f, y, along);
    default: return out.set(f, y, along);
  }
}

/** +1 when the viewer's left-to-right (looking at the stand from the pitch) runs up `along`, -1 when down it. */
export function standRight(side: TifoStand['side']): 1 | -1 {
  return side === 'far' || side === 'right' ? 1 : -1;
}

/** The turn (about y) that faces a thing built looking down +z towards the pitch from this stand. */
function faceRot(side: TifoStand['side']): number {
  return side === 'far' ? 0 : side === 'near' ? Math.PI : side === 'left' ? Math.PI / 2 : -Math.PI / 2;
}

// ------------------------------------------------------------------ painting

const CREAM = 0xfbfbf4;
const INK = 0x26262e;
const GOLD = 0xffd23a;
/** Canvas pixels per card (a card is a seat wide and a row tall). */
const CELL = 8;

function lum(hex: number): number {
  return (((hex >> 16) & 255) * 0.3 + ((hex >> 8) & 255) * 0.59 + (hex & 255) * 0.11) / 255;
}

/** The club's two colours for bands and rays: the second never makes a blue and red stripe with the first, and reads off it. */
export function tifoColours(kit: Kit): { c1: number; c2: number; ink: number } {
  const c1 = kit.shirt;
  let c2 = stripeSafeSecond(c1, kit.shirt2);
  if (Math.abs(lum(c1) - lum(c2)) < 0.16) c2 = lum(c1) > 0.55 ? INK : CREAM;
  const ink = lum(c1) > 0.62 ? INK : CREAM;
  return { c1, c2, ink };
}

const BANG = ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'];
const SPACE = ['.....', '.....', '.....', '.....', '.....', '.....', '.....'];

function glyph(ch: string): readonly string[] {
  return ch === '!' ? BANG : ch === ' ' ? SPACE : FONT_5X7[ch] ?? SPACE;
}

/** A line of the crest's 5 x 7 pixel capitals, centred on (cx, cy), `cell` px a dot, edged in `edge` when given. */
function text5(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, cell: number, color: number, edge?: number): void {
  const s = text.toUpperCase();
  const w = (s.length * 6 - 1) * cell;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - (7 * cell) / 2);
  const dots = (draw: (x: number, y: number) => void) => {
    [...s].forEach((ch, i) => {
      const gl = glyph(ch);
      for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (gl[y][x] === '#') draw(x0 + (i * 6 + x) * cell, y0 + y * cell);
    });
  };
  if (edge !== undefined) {
    const e = Math.max(1, Math.round(cell * 0.35));
    g.fillStyle = cssHex(edge);
    dots((x, y) => g.fillRect(x - e, y - e, cell + 2 * e, cell + 2 * e));
  }
  g.fillStyle = cssHex(color);
  dots((x, y) => g.fillRect(x, y, Math.ceil(cell), Math.ceil(cell)));
}

/** The dot size that fits `text` in w x h px. */
function fit5(text: string, w: number, h: number): number {
  return Math.max(1, Math.min(w / Math.max(1, text.length * 6 - 1), h / 7));
}

/** The crest centred on (cx, cy), `cell` px a pixel, on a cream plate when asked; the short name when there is none. */
function crestAt(g: CanvasRenderingContext2D, club: TifoClub, cx: number, cy: number, cell: number, plate = false): void {
  const w = CREST_W * cell;
  const h = CREST_H * cell;
  if (plate) {
    g.fillStyle = cssHex(CREAM);
    g.beginPath();
    g.arc(cx, cy, Math.max(w, h) * 0.62, 0, Math.PI * 2);
    g.fill();
  }
  const cr = club.crest;
  if (!cr) {
    const s = club.short.slice(0, 4);
    text5(g, s, cx, cy, fit5(s, w, h), club.kit.shirt, CREAM);
    return;
  }
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  for (let y = 0; y < CREST_H; y++) {
    for (let x = 0; x < CREST_W; x++) {
      const c = cr[y * CREST_W + x];
      if (c < 0) continue;
      g.fillStyle = cssHex(c);
      g.fillRect(Math.floor(x0 + x * cell), Math.floor(y0 + y * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

/** Rays of the two colours out of (cx, cy): `n` of them, each a band (never blue and red: tifoColours). */
function sunburst(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, a: number, b: number, turn = 0): void {
  for (let i = 0; i < n; i++) {
    const t0 = turn + (i / n) * Math.PI * 2;
    const t1 = turn + ((i + 1) / n) * Math.PI * 2;
    g.fillStyle = cssHex(i % 2 ? a : b);
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(t0) * r, cy + Math.sin(t0) * r);
    g.lineTo(cx + Math.cos(t1) * r, cy + Math.sin(t1) * r);
    g.closePath();
    g.fill();
  }
}

/** Diagonal sweeps: wide bands of the two colours leaning across, a thin cream seam between. */
function sweeps(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number, b: number): void {
  const band = Math.max(12, h * 0.9);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let i = -3, k = 0; x + i * band < x + w + h; i++, k++) {
    const x0 = x + i * band;
    g.fillStyle = cssHex(k % 2 ? a : b);
    g.beginPath();
    g.moveTo(x0, y + h);
    g.lineTo(x0 + band, y + h);
    g.lineTo(x0 + band + h, y);
    g.lineTo(x0 + h, y);
    g.closePath();
    g.fill();
    g.fillStyle = cssHex(CREAM);
    g.beginPath();
    g.moveTo(x0, y + h);
    g.lineTo(x0 + band * 0.08, y + h);
    g.lineTo(x0 + band * 0.08 + h, y);
    g.lineTo(x0 + h, y);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** Small four-point stars scattered over a field (a cream twinkle in the background). */
function stars(g: CanvasRenderingContext2D, w: number, h: number, color: number, every: number, seed: number): void {
  g.fillStyle = cssHex(color);
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let y = every / 2; y < h; y += every) {
    for (let x = every / 2; x < w; x += every) {
      const px = Math.round(x + (rnd() - 0.5) * every * 0.6);
      const py = Math.round(y + (rnd() - 0.5) * every * 0.6);
      const r = Math.max(1, Math.round(every * 0.08));
      g.fillRect(px - r, py - 3 * r, 2 * r, 6 * r);
      g.fillRect(px - 3 * r, py - r, 6 * r, 2 * r);
    }
  }
}

/** A seam between the cards: a row of cards reads as cards, not as a printed sheet. */
function cardSeams(g: CanvasRenderingContext2D, cols: number, rows: number): void {
  g.fillStyle = 'rgba(0,0,0,0.13)';
  for (let c = 1; c < cols; c++) g.fillRect(c * CELL, 0, 1, rows * CELL);
  g.fillStyle = 'rgba(255,255,255,0.07)';
  for (let r = 0; r < rows; r++) g.fillRect(0, r * CELL, cols * CELL, 1);
}

/**
 * The club's captain, painted face on from his own player model (render/characters.ts) in the club's kit, both arms
 * up in a V, the crest held over his head on two poles: the cloth's art. His boots on `foot` at `cx`, `h` px from
 * them to the board's top.
 */
function paintGiant(g: CanvasRenderingContext2D, club: TifoClub, cx: number, foot: number, h: number): void {
  const hero = club.hero ?? FAN_HERO;
  const top = footballerTopVoxels(hero, club.kit);
  const cell = h / (top + BOARD.gap + BOARD.h);
  const boardB = foot - (top + BOARD.gap) * cell;
  // The poles first (his hands close round them), then him, then the board on them.
  const hands = raisedGrips(cx, foot, cell, HERO_LIFT);
  g.fillStyle = cssHex(POLE);
  for (const p of [hands.l, hands.r]) g.fillRect(Math.round(p.x - (BOARD.pole * cell) / 2), Math.round(boardB), Math.max(2, Math.round(BOARD.pole * cell)), Math.round(p.y - boardB));
  paintFootballerFront(g, hero, club.kit, cx, foot, cell, HERO_LIFT);
  const bw = BOARD.w * cell;
  const bh = BOARD.h * cell;
  g.fillStyle = cssHex(INK);
  g.fillRect(Math.round(cx - bw / 2 - cell * 0.4), Math.round(boardB - bh - cell * 0.4), Math.ceil(bw + cell * 0.8), Math.ceil(bh + cell * 0.8));
  g.fillStyle = cssHex(CREAM);
  g.fillRect(Math.round(cx - bw / 2), Math.round(boardB - bh), Math.ceil(bw), Math.ceil(bh));
  crestAt(g, club, cx, boardB - bh / 2, ((bh * 0.84) / CREST_H));
}

/** The poles' wood. */
const POLE = 0x8a5a32;

/** A canvas `w` x `h` px. */
function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(w));
  c.height = Math.max(8, Math.round(h));
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
}

export type MosaicArt = 'crest' | 'twotier' | 'shirt' | 'name';

/**
 * The card mosaic's picture, a card a CELL: `cols` cards across, `rows` rows (the top row first). `split`: rows from the
 * top in the upper part of a two-tier picture.
 */
export function paintMosaic(art: MosaicArt, club: TifoClub, cols: number, rows: number, split: number, sweepsOn = false): HTMLCanvasElement {
  const W = cols * CELL;
  const H = rows * CELL;
  const { c, g } = canvas(W, H);
  const { c1, c2, ink } = tifoColours(club.kit);
  const short = club.short.toUpperCase().slice(0, 6);
  const sideText = (cx: number, room: number, color: number, edge: number) => {
    if (room < H * 0.9) return;
    text5(g, short, cx, H / 2, fit5(short, room * 0.82, H * 0.62), color, edge);
  };
  if (art === 'crest') {
    sunburst(g, W / 2, H / 2, Math.hypot(W, H), 28, c1, shade(c1, 0.8));
    g.fillStyle = cssHex(c2);
    g.fillRect(0, 0, W, CELL);
    g.fillRect(0, H - CELL, W, CELL);
    const cell = (H * 0.84) / CREST_H;
    crestAt(g, club, W / 2, H / 2, cell, true);
    const room = W / 2 - CREST_W * cell * 0.8;
    sideText(W / 4 - (CREST_W * cell) / 5, room, c2, ink);
    sideText((3 * W) / 4 + (CREST_W * cell) / 5, room, c2, ink);
  } else if (art === 'twotier') {
    const top = Math.max(1, Math.min(rows - 1, split)) * CELL;
    if (sweepsOn) sweeps(g, 0, 0, W, top, c1, c2);
    else sunburst(g, W / 2, top, Math.hypot(W, top) * 1.1, 22, c1, c2, Math.PI);
    const cell = Math.min((top * 0.9) / CREST_H, (W * 0.3) / CREST_W);
    crestAt(g, club, W / 2, top - (CREST_H * cell) / 2 - CELL * 0.3, cell, true);
    g.fillStyle = cssHex(c2);
    g.fillRect(0, top, W, H - top);
    g.fillStyle = cssHex(CREAM);
    g.fillRect(0, top, W, Math.max(2, CELL / 3));
    const name = short;
    text5(g, name, W / 2, top + (H - top) / 2, fit5(name, W * 0.86, (H - top) * 0.8), c1, ink === CREAM && lum(c2) > 0.6 ? INK : CREAM);
  } else if (art === 'shirt') {
    g.fillStyle = cssHex(mix(c2, CREAM, lum(c2) > 0.5 ? 0.2 : 0));
    g.fillRect(0, 0, W, H);
    stars(g, W, H, lum(c2) > 0.6 ? c1 : CREAM, Math.max(12, H / 3), hash(club.name));
    const sh = canvas(SHIRT_W * 12, SHIRT_H * 12);
    paintShirt(sh.g, club.kit, 12, club.crest ?? new Int32Array(CREST_W * CREST_H).fill(-1));
    const sc = (H * 0.98) / sh.c.height;
    const sw = sh.c.width * sc;
    g.drawImage(sh.c, Math.round(W / 2 - sw / 2), Math.round(H * 0.01), Math.round(sw), Math.round(sh.c.height * sc));
    const room = W / 2 - sw / 2;
    const bg = lum(c2) > 0.6 ? c1 : CREAM;
    sideText(room / 2, room, bg, lum(bg) > 0.6 ? INK : c1);
    sideText(W - room / 2, room, bg, lum(bg) > 0.6 ? INK : c1);
  } else {
    // The name in cards, over colour blocks of the club's two colours.
    const block = Math.max(CELL * 6, Math.round(W / 8 / CELL) * CELL);
    for (let x = 0, k = 0; x < W; x += block, k++) {
      g.fillStyle = cssHex(k % 2 ? c1 : c2);
      g.fillRect(x, 0, block, H);
    }
    const name = club.name.toUpperCase().length <= 14 ? club.name.toUpperCase() : short;
    text5(g, name, W / 2, H / 2, fit5(name, W * 0.9, H * 0.7), CREAM, INK);
  }
  cardSeams(g, cols, rows);
  return c;
}

/** The unrolled cloth: `w` x `h` m, painted at a fixed px a metre. */
export function paintCloth(club: TifoClub, w: number, h: number): HTMLCanvasElement {
  const ppm = Math.min(24, 1400 / Math.max(w, h));
  const W = w * ppm;
  const H = h * ppm;
  const { c, g } = canvas(W, H);
  const { c1, c2, ink } = tifoColours(club.kit);
  sunburst(g, W / 2, H * 0.62, Math.hypot(W, H), 36, c1, c2);
  // A cream halo behind the giant, then the giant, then the slogan on a band along the foot.
  g.fillStyle = cssHex(mix(CREAM, c1, 0.15));
  g.beginPath();
  g.arc(W / 2, H * 0.5, H * 0.46, 0, Math.PI * 2);
  g.fill();
  const band = H * 0.2;
  paintGiant(g, club, W / 2, H - band, H - band - H * 0.04);
  g.fillStyle = cssHex(c1);
  g.fillRect(0, H - band, W, band);
  g.fillStyle = cssHex(c2);
  g.fillRect(0, H - band, W, Math.max(2, band * 0.1));
  g.fillRect(0, H - Math.max(2, band * 0.1), W, Math.max(2, band * 0.1));
  text5(g, club.slogan, W / 2, H - band / 2, fit5(club.slogan, W * 0.8, band * 0.62), ink === CREAM ? CREAM : INK, ink === CREAM ? INK : CREAM);
  // Small club crests in the top corners.
  const cell = (H * 0.2) / CREST_H;
  crestAt(g, club, W * 0.08, H * 0.16, cell, true);
  crestAt(g, club, W * 0.92, H * 0.16, cell, true);
  return c;
}

/** The slogan banner held along the front: the cheer between crests, repeated to the banner's length. */
export function paintBanner(club: TifoClub, lengthM: number, heightM: number): HTMLCanvasElement {
  const H = 56;
  const W = Math.min(4096, Math.round((H * lengthM) / heightM));
  const { c, g } = canvas(W, H);
  const { c1, c2, ink } = tifoColours(club.kit);
  g.fillStyle = cssHex(c1);
  g.fillRect(0, 0, W, H);
  g.fillStyle = cssHex(c2);
  g.fillRect(0, 0, W, 5);
  g.fillRect(0, H - 5, W, 5);
  const cell = 5;
  const tw = (club.slogan.length * 6 - 1) * cell;
  const crestW = (CREST_W * (H - 14)) / CREST_H;
  const period = tw + crestW + 60;
  const n = Math.max(1, Math.floor(W / period));
  const step = W / n;
  for (let i = 0; i < n; i++) {
    const x = step * i + step / 2;
    crestAt(g, club, x - tw / 2 - crestW / 2 - 14, H / 2, (H - 14) / CREST_H, false);
    text5(g, club.slogan, x + crestW / 2, H / 2, cell, ink === CREAM ? CREAM : INK);
  }
  return c;
}

/** The scarf: the club's colour with bars of its second at both ends, the short name in the middle, a fringe. */
export function paintScarf(club: TifoClub, swap = false): HTMLCanvasElement {
  const { c, g } = canvas(96, 18);
  const cc = tifoColours(club.kit);
  const [c1, c2] = swap ? [cc.c2, cc.c1] : [cc.c1, cc.c2];
  g.fillStyle = cssHex(c1);
  g.fillRect(0, 0, 96, 18);
  g.fillStyle = cssHex(c2);
  for (const x of [4, 10, 82, 88]) g.fillRect(x, 0, 4, 18);
  g.fillStyle = cssHex(CREAM);
  for (let y = 1; y < 18; y += 3) {
    g.fillRect(0, y, 2, 1);
    g.fillRect(94, y, 2, 1);
  }
  const s = club.short.toUpperCase().slice(0, 5);
  text5(g, s, 48, 9, Math.min(2, fit5(s, 62, 14)), c2);
  return c;
}

/** A waving flag: the two colours in halves, the crest on a cream disc. */
export function paintFlag(club: TifoClub): HTMLCanvasElement {
  const { c, g } = canvas(96, 64);
  const { c1, c2 } = tifoColours(club.kit);
  g.fillStyle = cssHex(c1);
  g.fillRect(0, 0, 48, 64);
  g.fillStyle = cssHex(c2);
  g.fillRect(48, 0, 48, 64);
  crestAt(g, club, 48, 32, 1.6, true);
  return c;
}

function texture(c: HTMLCanvasElement, nearest = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (nearest) {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------ the display

/** Cards: this far in front of a fan's face (the big match's crest cards are 0.55: no shared plane), from 1.22 m up. */
const CARD_OUT = 0.78;
const CARD_Y = 1.22;
/** The cloth: this high over each row's step. */
const CLOTH_Y = 2.35;

const smooth01 = (v: number): number => {
  const k = v < 0 ? 0 : v > 1 ? 1 : v;
  return k * k * (3 - 2 * k);
};

interface Part {
  update(k: number, dt: number, time: number): void;
}

/**
 * One tifo, built for one match: add `group` to the scene, call `setRaise` (0 down .. 1 up) and `update` each frame
 * while it is shown. Hidden (and nothing updated) once lowered: `done`.
 */
export class TifoDisplay {
  readonly group = new THREE.Group();
  readonly design: TifoDesign;
  readonly range: TifoRange;
  private parts: Part[] = [];
  private disposables: { dispose(): void }[] = [];
  private k = 0;
  private wasUp = false;
  done = false;
  /**
   * The stretch of the stand it covers (the stadium's x and z), for the crowd (render/stadium.ts watchTifo): the fans
   * there keep still and lower their own flags and cards while it is up, so nothing pokes through it.
   */
  readonly zone: { x0: number; x1: number; z0: number; z1: number };

  constructor(design: TifoDesign, readonly club: TifoClub, readonly stand: TifoStand, range: TifoRange, quality: TifoQuality, seed: number) {
    this.design = quality === 'low' ? lowTifo(design) : design;
    this.range = range;
    this.group.name = 'tifo';
    {
      const back = stand.rows.length ? stand.rows[stand.rows.length - 1].d + 2 : 2;
      const a = standPoint(stand, range.a0 - 0.6, -0.5, 0);
      const b = standPoint(stand, range.a1 + 0.6, back, 0);
      this.zone = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) };
    }
    const rows = stand.rows;
    const split = rows.some((r) => r.tier === 2) ? rows.filter((r) => r.tier === 2).length : Math.ceil(rows.length * 0.55);
    const segs = quality === 'low' ? 6 : quality === 'medium' ? 12 : 20;
    switch (this.design) {
      case 'mosaic':
        this.mosaic('crest', split, segs);
        this.banner();
        break;
      case 'twotier':
        this.mosaic('twotier', split, segs, tifoSweeps(seed, club.name));
        break;
      case 'shirt':
        this.mosaic('shirt', split, segs);
        break;
      case 'unroll':
        this.cloth(quality === 'low' ? 10 : 22);
        break;
      case 'scarves':
        this.scarves();
        this.banner();
        break;
      case 'ticker':
        this.mosaic('name', split, segs, false, 0.5);
        this.flags();
        this.confetti(quality === 'medium' ? 260 : 520, seed);
        break;
      case 'figure':
        this.mosaic('name', split, segs, false, 0.55);
        this.figure();
        this.banner();
        break;
    }
    this.group.visible = false;
  }

  /** Up (1) or down (0); the parts go up in their own order. */
  setRaise(k: number): void {
    this.k = k < 0 ? 0 : k > 1 ? 1 : k;
  }

  get raise(): number {
    return this.k;
  }

  /** How far the crowd under it is cleared (0..1): from the first moment it starts up until it is lowered away. */
  get cover(): number {
    return this.done ? 0 : smooth01(this.k / 0.12);
  }

  update(dt: number, time: number): void {
    if (this.done) return;
    if (this.k > 0) {
      this.wasUp = true;
      this.group.visible = true;
    } else if (this.wasUp) {
      // Lowered after the kick-off: gone for the rest of the match, nothing more to draw or update.
      this.group.visible = false;
      this.done = true;
      return;
    } else {
      this.group.visible = false;
      return;
    }
    for (const p of this.parts) p.update(this.k, dt, time);
  }

  dispose(): void {
    this.done = true;
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.parts.length = 0;
  }

  private keep<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  /** The rows' fan spots: each row's depth for a fan's feet, its step height, the depth to the next row. */
  private rowSpots(): { d: number; h: number; step: number; tier: number }[] {
    const rows = this.stand.rows;
    return rows.map((r, i) => {
      const next = rows[i + 1];
      const step = next && next.tier === r.tier ? next.d - r.d : i > 0 ? r.d - rows[i - 1].d : 0.86;
      return { d: r.d + step * 0.45, h: r.h, step, tier: r.tier };
    });
  }

  /**
   * The card mosaic: a strip of cards in front of each row's faces, the rows stepping up the stand like the cards
   * held up in it, the picture across them. They go up front row first, from the middle out. `fromRow`: rows above
   * this share of the stand (from the front) only, so the figure's art has the back rows.
   */
  private mosaic(art: MosaicArt, split: number, segs: number, sweepsOn = false, upTo = 1): void {
    const spots = this.rowSpots();
    const n = Math.max(1, Math.round(spots.length * upTo));
    const rows = spots.slice(0, n);
    const { a0, a1 } = this.range;
    const cols = Math.max(4, Math.round((a1 - a0) / 1.18));
    const pic = paintMosaic(art, this.club, cols, rows.length, Math.min(split, rows.length - 1), sweepsOn);
    const tex = this.keep(texture(pic));
    const mat = this.keep(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    const st = this.stand;
    const right = standRight(st.side);
    const vPer = segs + 1;
    const verts = rows.length * vPer * 2;
    const pos = new Float32Array(verts * 3);
    const nor = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const bottom = new Float32Array(verts * 3);
    const top = new Float32Array(verts * 3);
    const delay = new Float32Array(verts);
    const idx: number[] = [];
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const out = standPoint(st, 0, -1, 0, new THREE.Vector3()).sub(standPoint(st, 0, 0, 0, new THREE.Vector3())).normalize();
    rows.forEach((r, i) => {
      const h = Math.max(0.5, r.step * (r.tier === 2 ? 0.81 : 0.65)) + 0.22;
      const v0 = i / rows.length;
      const v1 = (i + 1) / rows.length;
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const along = right > 0 ? a0 + (a1 - a0) * u : a1 - (a1 - a0) * u;
        const base = (i * vPer + j) * 2;
        standPoint(st, along, r.d - CARD_OUT, r.h + CARD_Y, p);
        standPoint(st, along, r.d - CARD_OUT + 0.15, r.h + CARD_Y + h, q);
        // (The bottom vertex of the pair stays; the top one rises from it, to `top`.)
        p.toArray(bottom, base * 3);
        q.toArray(top, (base + 1) * 3);
        p.toArray(pos, base * 3);
        p.toArray(pos, (base + 1) * 3);
        out.toArray(nor, base * 3);
        out.toArray(nor, (base + 1) * 3);
        uv.set([u, v0, u, v1], base * 2);
        const dl = (i / Math.max(1, rows.length - 1)) * 0.42 + Math.abs(u - 0.5) * 2 * 0.28;
        delay[base] = delay[base + 1] = dl;
        if (j < segs) {
          const a = base, b = base + 1, c = base + 2, d = base + 3;
          idx.push(a, c, b, b, c, d);
        }
      }
    });
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    let last = -1;
    this.parts.push({
      update: (k) => {
        if (k === last) return;
        last = k;
        for (let v = 0; v < verts; v += 2) {
          const r = smooth01((k - delay[v]) / 0.3);
          // The top edge flips up from the bottom one (a card turned up from the lap), leaning out as it comes.
          for (let c = 0; c < 3; c++) {
            const b = bottom[v * 3 + c];
            const t = top[(v + 1) * 3 + c];
            pos[(v + 1) * 3 + c] = b + (t - b) * r + out.getComponent(c) * (1 - r) * r * 0.9;
          }
        }
        attr.needsUpdate = true;
      },
    });
  }

  /** The slogan banner, held up by the front row along the rail (in front of the stand's own front wall). */
  private banner(): void {
    const st = this.stand;
    const r0 = st.rows[0];
    const { a0, a1 } = this.range;
    const len = (a1 - a0) * 0.86;
    const tall = 1.05;
    const tex = this.keep(texture(paintBanner(this.club, len, tall), false));
    const mat = this.keep(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    const geo = this.keep(new THREE.PlaneGeometry(len, tall));
    const mesh = new THREE.Mesh(geo, mat);
    // (In front of the stand's front wall, whose face is FRONT_WALL_D out: 0.12 m proud of it, clear of the rail
    // banner hung 0.06 proud of it.)
    standPoint(st, (a0 + a1) / 2, -FRONT_WALL_D - 0.12, r0.h - 0.02 + tall / 2, mesh.position);
    mesh.rotation.y = faceRot(st.side);
    this.group.add(mesh);
    const y0 = mesh.position.y;
    this.parts.push({
      update: (k) => {
        const r = smooth01(k / 0.35);
        mesh.scale.y = Math.max(0.001, r);
        mesh.position.y = y0 - (tall / 2) * (1 - r);
      },
    });
  }

  /** The giant cloth, unrolled from the back rows down to the front, rippling, a roll at its unrolling edge. */
  private cloth(segs: number): void {
    const st = this.stand;
    const spots = this.rowSpots();
    const { a0, a1 } = this.range;
    const w = a1 - a0;
    const first = spots[0];
    const last = spots[spots.length - 1];
    const slopeLen = Math.hypot(last.d - first.d, last.h - first.h);
    const tex = this.keep(texture(paintCloth(this.club, w, slopeLen), false));
    const mat = this.keep(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    const right = standRight(st.side);
    const n = spots.length;
    const vPer = segs + 1;
    const pos = new Float32Array(n * vPer * 3);
    const home = new Float32Array(n * vPer * 3);
    const uv = new Float32Array(n * vPer * 2);
    const s = new Float32Array(n * vPer);
    const idx: number[] = [];
    const p = new THREE.Vector3();
    spots.forEach((r, i) => {
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const along = right > 0 ? a0 + w * u : a1 - w * u;
        const k = i * vPer + j;
        standPoint(st, along, r.d - 0.2, r.h + CLOTH_Y, p);
        p.toArray(home, k * 3);
        p.toArray(pos, k * 3);
        uv.set([u, i / Math.max(1, n - 1)], k * 2);
        // 0 at the top (the back row) .. 1 at the front.
        s[k] = 1 - i / Math.max(1, n - 1);
        if (i < n - 1 && j < segs) {
          const a = k, b = k + 1, c = k + vPer, d = k + vPer + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    });
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    // The roll: a fat tube of cloth along the unrolling edge.
    const { c2 } = tifoColours(this.club.kit);
    const rollGeo = this.keep(new THREE.CylinderGeometry(0.42, 0.42, w, 10, 1));
    const rollMat = this.keep(new THREE.MeshLambertMaterial({ color: shade(c2, 0.92) }));
    const roll = new THREE.Mesh(rollGeo, rollMat);
    // (A cylinder stands up y: laid along the stand.)
    if (st.side === 'far' || st.side === 'near') roll.rotation.z = Math.PI / 2;
    else roll.rotation.x = Math.PI / 2;
    this.group.add(roll);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const out = standPoint(st, 0, -1, 0, new THREE.Vector3()).sub(standPoint(st, 0, 0, 0, new THREE.Vector3())).normalize();
    const tmp = new THREE.Vector3();
    let frame = 0;
    this.parts.push({
      update: (k, _dt, time) => {
        // Down the stand over 85% of the raise, then rippling as the fans under it push it up and down.
        const unroll = smooth01(k / 0.85);
        const amp = 0.1 + 0.25 * (1 - Math.abs(unroll - 0.5) * 2);
        // (The ripple is a few cm a frame: every other frame is plenty.)
        if (++frame % 2 && unroll >= 1 && k >= 1) return;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j <= segs; j++) {
            const kk = i * vPer + j;
            const sv = s[kk];
            // A row the roll hasn't reached is held at the roll.
            const at = Math.min(sv, unroll);
            const fi = (1 - at) * (n - 1);
            const i0 = Math.floor(fi);
            const i1 = Math.min(n - 1, i0 + 1);
            const f = fi - i0;
            const a = (i0 * vPer + j) * 3;
            const b = (i1 * vPer + j) * 3;
            tmp.set(home[a] + (home[b] - home[a]) * f, home[a + 1] + (home[b + 1] - home[a + 1]) * f, home[a + 2] + (home[b + 2] - home[a + 2]) * f);
            // (Pushed up from below, never down: the cloth stays over the fans' heads, CLOTH_Y up.)
            const wave = (0.5 + 0.5 * Math.sin(time * 2.1 + j * 0.9 + i * 0.7)) * amp + (0.5 + 0.5 * Math.sin(time * 1.3 - j * 0.4)) * amp * 0.5;
            tmp.y += sv <= unroll ? wave : 0;
            pos[kk * 3] = tmp.x;
            pos[kk * 3 + 1] = tmp.y;
            pos[kk * 3 + 2] = tmp.z;
          }
        }
        attr.needsUpdate = true;
        if (frame % 6 === 0) geo.computeVertexNormals();
        // The roll sits at the edge, gone once it is all down.
        const fi = (1 - unroll) * (n - 1);
        const i0 = Math.floor(fi);
        const i1 = Math.min(n - 1, i0 + 1);
        const f = fi - i0;
        const mid = Math.floor(segs / 2);
        const a = (i0 * vPer + mid) * 3;
        const b = (i1 * vPer + mid) * 3;
        roll.position.set(home[a] + (home[b] - home[a]) * f, home[a + 1] + (home[b + 1] - home[a + 1]) * f + 0.1, home[a + 2] + (home[b + 2] - home[a + 2]) * f);
        roll.position.addScaledVector(out, 0.15);
        roll.visible = unroll < 0.995;
      },
    });
  }

  /**
   * A scarf over every fan's head, held out in both hands end to end along the row, so each row is a band of the
   * club's colours (alternate rows the other way round: never blue and red, tifoColours), swaying as it goes up.
   */
  private scarves(): void {
    const st = this.stand;
    const spots = this.rowSpots();
    const { a0, a1 } = this.range;
    const geo = this.keep(new THREE.BoxGeometry(1.16, 0.42, 0.03));
    const per = Math.max(2, Math.floor((a1 - a0) / 1.18));
    const step = (a1 - a0) / per;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const at = new THREE.Vector3();
    const p = new THREE.Vector3();
    const rot = faceRot(st.side);
    for (const parity of [0, 1]) {
      const rows = spots.filter((_, i) => i % 2 === parity);
      if (!rows.length) continue;
      const mat = this.keep(new THREE.MeshLambertMaterial({ map: this.keep(texture(paintScarf(this.club, parity === 1))) }));
      const count = rows.length * per;
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.frustumCulled = false;
      this.group.add(im);
      const base: { x: number; y: number; z: number; ph: number; dl: number }[] = [];
      rows.forEach((r) => {
        const i = spots.indexOf(r);
        for (let j = 0; j < per; j++) {
          // (Over his head, a hand's breadth in front of his face: clear of his hat and the next row's. Every other
          // scarf 4 cm further forward: neighbours swaying into each other never share a plane.)
          standPoint(st, a0 + (j + 0.5) * step, r.d - 0.12 - (j % 2) * 0.04, r.h, p);
          base.push({ x: p.x, y: p.y, z: p.z, ph: (i * 0.71 + j * 0.37) % (Math.PI * 2), dl: (i / spots.length) * 0.5 + Math.abs(j / per - 0.5) * 0.3 });
        }
      });
      this.parts.push({
        update: (k, _dt, time) => {
          for (let i = 0; i < count; i++) {
            const b = base[i];
            const r = smooth01((k - b.dl) / 0.25);
            // Lifted from the chest (1.3 m) to over the head (2.25 m), swaying side to side once up.
            at.set(b.x, b.y + 1.3 + 0.95 * r, b.z);
            e.set(0, rot, Math.sin(time * 2.4 + b.ph) * 0.12 * r);
            q.setFromEuler(e);
            m.compose(at, q, one);
            im.setMatrixAt(i, m);
          }
          im.instanceMatrix.needsUpdate = true;
        },
      });
    }
  }

  /** Big crest flags across the end, waved on poles. */
  private flags(): void {
    const st = this.stand;
    const spots = this.rowSpots();
    const { a0, a1 } = this.range;
    const tex = this.keep(texture(paintFlag(this.club)));
    const flagMat = this.keep(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    const flagGeo = this.keep(new THREE.PlaneGeometry(1.7, 1.13));
    flagGeo.translate(0.88, 0, 0);
    const poleGeo = this.keep(new THREE.BoxGeometry(0.06, 2.8, 0.06));
    const poleMat = this.keep(new THREE.MeshLambertMaterial({ color: 0x8a5a36 }));
    const at: { x: number; y: number; z: number; ph: number }[] = [];
    const p = new THREE.Vector3();
    for (let i = spots.length - 1; i >= Math.floor(spots.length * 0.5); i -= 2) {
      const r = spots[i];
      for (let a = a0 + 2.5 + (i % 4 === 1 ? 2.2 : 0); a < a1 - 2; a += 4.4) {
        // (The pole held up in front of his face, between his row and the one in front: never through a fan.)
        standPoint(st, a, r.d - 0.43, r.h, p);
        at.push({ x: p.x, y: p.y, z: p.z, ph: (a * 0.53 + i) % 6.28 });
      }
    }
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, at.length);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, at.length);
    flags.frustumCulled = poles.frustumCulled = false;
    this.group.add(flags, poles);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3();
    const rot = faceRot(st.side);
    this.parts.push({
      update: (k, _dt, time) => {
        const r = smooth01((k - 0.15) / 0.5);
        at.forEach((f, i) => {
          // Raised up out of the crowd, then waved round the pole in big sweeps.
          const y = f.y - 1.2 + 2.0 * r;
          v.set(f.x, y + 0.9, f.z);
          e.set(0, rot + Math.sin(time * 2.6 + f.ph) * 0.9, 0.08 * Math.sin(time * 5 + f.ph));
          q.setFromEuler(e);
          m.compose(v.set(f.x, y + 2.3, f.z), q, one);
          flags.setMatrixAt(i, m);
          q.identity();
          m.compose(v.set(f.x, y + 1.4, f.z), q, one);
          poles.setMatrixAt(i, m);
        });
        flags.instanceMatrix.needsUpdate = true;
        poles.instanceMatrix.needsUpdate = true;
      },
    });
  }

  /** Ticker tape and confetti in the club's colours, falling over the end while the tifo is up. */
  private confetti(n: number, seed: number): void {
    const st = this.stand;
    const spots = this.rowSpots();
    const { a0, a1 } = this.range;
    const geo = this.keep(new THREE.PlaneGeometry(0.2, 0.12));
    const mat = this.keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.frustumCulled = false;
    this.group.add(im);
    const { c1, c2 } = tifoColours(this.club.kit);
    const cols = [c1, c2, CREAM, GOLD, c1, CREAM];
    let s = seed >>> 0 || 7;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const col = new THREE.Color();
    const top = spots[spots.length - 1];
    const pt = { along: new Float32Array(n), d: new Float32Array(n), y: new Float32Array(n), vy: new Float32Array(n), ph: new Float32Array(n), floor: new Float32Array(n) };
    const spawn = (i: number, anyY: boolean) => {
      const row = spots[Math.floor(rnd() * spots.length)];
      pt.along[i] = a0 + rnd() * (a1 - a0);
      pt.d[i] = row.d - 1.2 + rnd() * 1.4;
      // (Gone into the crowd at the fans' heads, never falling through their faces.)
      pt.floor[i] = row.h + 1.85;
      pt.y[i] = anyY ? row.h + 1.9 + rnd() * (top.h + 9 - row.h) : top.h + 7 + rnd() * 4;
      pt.vy[i] = 1.1 + rnd() * 1.3;
      pt.ph[i] = rnd() * 6.28;
    };
    for (let i = 0; i < n; i++) {
      spawn(i, true);
      im.setColorAt(i, col.setHex(cols[i % cols.length]));
    }
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3();
    this.parts.push({
      update: (k, dt, time) => {
        const live = Math.round(n * smooth01((k - 0.2) / 0.4));
        im.count = live;
        if (!live) return;
        const step = Math.min(0.05, dt);
        for (let i = 0; i < live; i++) {
          pt.y[i] -= pt.vy[i] * step;
          if (pt.y[i] < pt.floor[i]) spawn(i, false);
          const ph = pt.ph[i] + time * 3.1;
          standPoint(st, pt.along[i] + Math.sin(ph) * 0.35, pt.d[i] + Math.cos(ph * 0.7) * 0.2, pt.y[i], v);
          e.set(ph, ph * 0.6, ph * 0.3);
          q.setFromEuler(e);
          m.compose(v, q, one);
          im.setMatrixAt(i, m);
        }
        im.instanceMatrix.needsUpdate = true;
      },
    });
  }

  /**
   * A giant of the club's captain hoisted up out of the upper rows (just behind the cards): the match's own player
   * model (render/characters.ts Footballer, its shared geometry and material) in the club's kit, his arms turned up
   * in a V holding the crest board over his head on two poles, as tall as the stand allows under its roof.
   */
  private figure(): void {
    const st = this.stand;
    const spots = this.rowSpots();
    const back = spots[spots.length - 1];
    // (He stands on the row behind the cards' last: the mosaic takes the front 55%.)
    const row = spots[Math.min(spots.length - 2, Math.max(1, Math.ceil(spots.length * 0.55)))];
    const { a0, a1 } = this.range;
    // (From the fans' knees there to about 3.4 m over the back row, the roof's clear.)
    const H = Math.min(10, Math.max(4.5, back.h + 3.4 - (row.h + 0.5)));
    const hero = this.club.hero ?? FAN_HERO;
    const top = footballerTopVoxels(hero, this.club.kit);
    // The player, his arms turned up about his shoulders as raisedGrips paints them on the cloth. No shadow (nothing
    // more for the shadow pass), never posed: he is only rocked as a whole.
    const fb = this.keep(new Footballer(hero, this.club.kit, false));
    fb.group.traverse((o) => (o.castShadow = false));
    fb.group.scale.setScalar(1);
    const rig = fb.rig;
    rig.armL.rotation.x = Math.PI - HERO_LIFT;
    rig.armR.rotation.x = -(Math.PI - HERO_LIFT);
    // Model space (forward +x, up +y, metres at one voxel = VU): the player, the poles and the board.
    const model = new THREE.Group();
    model.add(fb.group);
    model.updateMatrixWorld(true);
    const mat = (c: number) => this.keep(new THREE.MeshLambertMaterial({ color: c }));
    const box = (x: number, y: number, z: number, d: number, h: number, w: number, m: THREE.Material) => {
      const b = new THREE.Mesh(this.keep(new THREE.BoxGeometry(d * VU, h * VU, w * VU)), m);
      b.position.set(x * VU, y * VU, z * VU);
      model.add(b);
    };
    const boardB = top + BOARD.gap;
    const boardY = boardB + BOARD.h / 2;
    // The poles: from inside each hand (a voxel in from its end) up into the board.
    const wood = mat(POLE);
    for (const arm of [rig.armL, rig.armR]) {
      const p = arm.localToWorld(new THREE.Vector3(0, HAND_Y + VU, 0)).divideScalar(VU);
      const len = boardB + 2 - p.y;
      box(p.x, p.y + len / 2, p.z, BOARD.pole, len, BOARD.pole, wood);
    }
    // The board: an ink frame behind a cream slab 1.4 voxels deep (no shared faces; the poles end well inside it),
    // the crest on its face half a voxel proud (all of it still apart once he is squashed front to back below).
    box(-0.4, boardY, 0, 1, BOARD.h + 0.8, BOARD.w + 0.8, mat(INK));
    box(0, boardY, 0, 1.4, BOARD.h, BOARD.w, mat(CREAM));
    const crestC = canvas(CREST_W * 6, CREST_H * 6);
    crestAt(crestC.g, this.club, crestC.c.width / 2, crestC.c.height / 2, 6);
    const crestTex = this.keep(texture(crestC.c));
    const ch = BOARD.h * 0.84;
    const face = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(((ch * CREST_W) / CREST_H) * VU, ch * VU)),
      this.keep(new THREE.MeshLambertMaterial({ map: crestTex, transparent: true, alphaTest: 0.5 })),
    );
    face.rotation.y = Math.PI / 2;
    face.position.set(1.2 * VU, boardY * VU, 0);
    model.add(face);
    // Sized to H from his boots to the board's top, turned to face +z (the stand's front, as faceRot expects).
    const sc = H / ((boardB + BOARD.h) * VU);
    model.scale.setScalar(sc);
    model.rotation.y = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(model);
    // (A cut-out a metre deep: its front 0.5 m behind the last row of cards, its back among the fans it hides.)
    // (Squashed front to back so his front, the hair's fringe or the board, stays 0.55 m from his middle, as the
    // cut-out always stood: clear of the cards in front.)
    const turn = new THREE.Group();
    const front = new THREE.Box3().setFromObject(model).max.z;
    g.scale.z = Math.min(0.55, 0.55 / Math.max(0.01, front));
    turn.add(g);
    turn.rotation.y = faceRot(st.side);
    const home = standPoint(st, (a0 + a1) / 2, row.d - 0.1, row.h + 0.5, new THREE.Vector3());
    turn.position.copy(home);
    this.group.add(turn);
    this.parts.push({
      update: (k, _dt, time) => {
        // Hoisted up out of the rows (the stand hides him till then), then rocked side to side.
        const r = smooth01((k - 0.25) / 0.6);
        turn.position.y = home.y - H * 0.95 * (1 - r);
        g.rotation.z = Math.sin(time * 1.7) * 0.05 * r;
        turn.visible = r > 0.001;
      },
    });
  }
}
