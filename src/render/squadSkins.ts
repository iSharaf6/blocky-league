import { SQUAD_SKIN_IDS, type SquadSkinId } from '../core/save';
import type { PlayerDef } from '../sim/types';
import { FX, type Cell, cellHash } from './kitDesigns';
import { mix, shade } from './palette';
import { VoxelGrid } from './voxel';

/**
 * SQUAD SKINS (meta/shop.ts sells them, core/save.ts SQUAD_SKIN_IDS): the whole side, keeper and all, as something
 * else in every match. The KIT still shows, all of it (shirt, pattern, sleeves, shorts, socks and the number), so the
 * two sides read apart as ever; what changes is the man in it: his head, his hands, his knees, his feet and his outline.
 *
 * - They are voxels in the same six parts every footballer has (render/characters.ts asks for each part here instead of
 *   building its own), cached and shared the same way, in the same two materials: a man is still one or two draws, and
 *   nothing here is ever built, compiled or allocated in mid-match.
 * - The outline is the point. From the gantry a head is a couple of dozen pixels, so each skin has one big thing a
 *   normal player never has: the shark's fin, the dinosaur's snout, the robot's antenna, the astronaut's helmet and
 *   pack, the statue's wings, the round iced biscuit.
 * - No two robots, dinosaurs or gingerbread men alike: what varies comes from his shirt number (squadVariant), so it is
 *   his for good, and eleven different numbers are eleven different men.
 *
 * WHAT RESTS UNDER A SKIN (his own hair, skin and boot colour always do):
 * - robot: hair, headgear, shades and gloves. The boots look stays: his feet are the size of a boot.
 * - astronaut: hair, shades, gloves and boots, and all headgear but the halo, which floats clear of the helmet.
 * - statue: nothing but the boots and gloves. Hair looks are cast in gold; headgear and shades are worn over it.
 * - dinosaur, shark: hair, headgear, shades, gloves and boots.
 * - gingerbread man: hair, shades, gloves and boots, and all headgear but the ice cream hat, made to sit on him.
 * - The captain's armband stays on every one of them.
 *
 * Each part is painted in the coordinates of the part it stands in for (characters.ts): the head's skin cube x 0..8
 * (the face at 8), y 0..8, z 0..8; the torso x 0 (back) .. 4, y 0..6, z 0..7; an arm x 0..2, y 0 (fingertips) .. 4;
 * a leg x 0..1 (toe cap 2), y 0..4. PAD says how far outside that each may reach.
 */

export type { SquadSkinId };

/** The skin `id` names, or null (none worn, or one this build does not know). */
export function squadSkinOf(id: string | undefined): SquadSkinId | null {
  return (SQUAD_SKIN_IDS as readonly string[]).includes(id ?? '') ? (id as SquadSkinId) : null;
}

/** Does this headgear look stay on a captain in this skin (see the list above)? */
export function squadKeepsHeadgear(skin: SquadSkinId, head: string): boolean {
  return skin === 'squadgold' || (skin === 'squadastro' && head === 'halo') || (skin === 'squadginger' && head === 'icecreamhat');
}
export const squadKeepsShades = (skin: SquadSkinId): boolean => skin === 'squadgold';
export const squadKeepsBoots = (skin: SquadSkinId): boolean => skin === 'squadrobot';

/** A part's voxels, and where the part's own (0, 0, 0) is in them. */
export interface SquadPart {
  g: VoxelGrid;
  o: readonly [number, number, number];
}

type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** How far each part may reach (first cell to last, in the part's own coordinates). */
const PAD: { readonly [k in 'head' | 'torso' | 'arm' | 'leg']: Box } = {
  head: [-5, 0, -4, 14, 15, 12],
  torso: [-7, 0, 0, 5, 6, 7],
  arm: [-3, -2, -2, 3, 4, 3],
  leg: [-1, 0, -1, 4, 4, 3],
};

/** Paint cell (x, y, z) of a part: a colour, or a colour and its fx (null clears it). */
type Put = (x: number, y: number, z: number, c: Cell | null) => void;

function partOf(kind: keyof typeof PAD, base?: VoxelGrid): { part: SquadPart; put: Put; has: (x: number, y: number, z: number) => boolean } {
  const [x0, y0, z0, x1, y1, z1] = PAD[kind];
  const g = new VoxelGrid(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
  const put: Put = (x, y, z, c) => {
    if (c === null) g.set(x - x0, y - y0, z - z0, null);
    else if (typeof c === 'number') g.set(x - x0, y - y0, z - z0, c);
    else g.set(x - x0, y - y0, z - z0, c[0], c[1]);
  };
  if (base) {
    for (let x = 0; x < base.nx; x++) for (let y = 0; y < base.ny; y++) for (let z = 0; z < base.nz; z++) {
      const v = base.get(x, y, z);
      if (v) put(x, y, z, [v & 0xffffff, base.fx(x, y, z)]);
    }
  }
  return { part: { g, o: [-x0, -y0, -z0] }, put, has: (x, y, z) => g.filled(x - x0, y - y0, z - z0) };
}

/** A box of cells, corners included. */
function fill(put: Put, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Cell | null): void {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, c);
}

// ------------------------------------------------------------------ who is who

/** What sets one man of a squad apart from the next: three draws from his number (see squadVariant) and his own hash. */
export interface SquadVariant {
  /** 0..4, 0..4 and 0..5: never all three the same for two different numbers from 0 to 99. */
  a: number;
  b: number;
  c: number;
  /** A colour draw, 0..5, from the man himself. */
  d: number;
}

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * His draw. The number alone settles a, b and c, and any two numbers under 100 differ in at least one of them, so a side
 * in eleven different numbers is eleven different men ("no two are the same"); d comes from who he is.
 */
export function squadVariant(def: Pick<PlayerDef, 'id' | 'number'>): SquadVariant {
  const n = ((Math.round(def.number) % 100) + 100) % 100;
  const a = n % 5;
  const t = Math.floor(n / 5) % 5;
  return { a, b: (t + a * 2) % 5, c: n % 6, d: hashOf(String(def.id)) % 6 };
}

/** One astronaut in five has the midnight visor. */
const midnight = (v: SquadVariant): boolean => v.a === 2;

/** What a part of this man in this skin is cached under: the same string, the same voxels. */
export function squadKey(skin: SquadSkinId, v: SquadVariant): string {
  switch (skin) {
    case 'squadrobot': return `${skin}-${v.a}${v.b}${v.c}${v.d}`;
    case 'squadastro': return `${skin}-${midnight(v) ? 1 : 0}`;
    case 'squadgold': return skin;
    case 'squaddino': return `${skin}-${v.a}${v.b % 3}`;
    case 'squadshark': return `${skin}-${v.a}${v.b % 3}`;
    case 'squadginger': return `${skin}-${v.a}${v.b}${v.c}`;
  }
}

/** The colours a part takes from the kit he is in. */
export interface SquadKit {
  shirt: number;
}

// ------------------------------------------------------------------ colours

const INK = 0x16161c;
const WHITE = 0xffffff;

/** ROBOT: the plate and its lit eyes. */
const PLATE = [0xb4c0ce, 0x5f9ad6, 0xdf7f3a, 0xe8b23a, 0x35b8b0, 0x9a80dc] as const;
const EYES = [0x3cf7ff, 0xffb01f, 0xff4ab0, 0xff5530, 0xfff04a, 0xb88cff] as const;
const DARK_METAL: Cell = [0x4b5361, FX.metal];
/** GOLD: from the deepest shadow of the casting to its polish, and which of them each lock of his hair is. */
const GOLD = [0x7a4a08, 0xb87812, 0xe39c1c, 0xffc23a, 0xffe08a] as const;
const LOCKS = [1, 4, 2] as const;
/** DINO: his hide, and his spikes. */
const HIDE = [0x7a4fd6, 0x5e62e0, 0x9a48cc, 0x6a3fc0, 0x4a7be0] as const;
const SPIKE = [0xffb42e, 0xff7a3a, 0xffd84a] as const;
/** SHARK: back and belly. */
const SHARK = [0x3f86c4, 0x4f7896, 0x2f6fb0, 0x5c6f86, 0x3a93b8] as const;
const BISCUIT = 0xf09c4a;
const CRUST = 0xcb7430;
const ICING = 0xfffaf0;
const COCOA = 0x3a1a10;
const CANE = 0xf0384e;
const SWEETS = [0xff4a7a, 0xffd23a, 0x4ac8ff, 0xb07cff, 0xff8a2b, 0x62e0c0] as const;

/** The colour of his hide where the kit leaves him bare: forearms and knees (characters.ts paints them in the kit's way). */
export function squadHide(skin: SquadSkinId, v: SquadVariant): number {
  switch (skin) {
    case 'squadrobot': return PLATE[v.c];
    case 'squadastro': return 0xf2f4f8;
    case 'squadgold': return GOLD[3];
    case 'squaddino': return HIDE[v.a];
    case 'squadshark': return SHARK[v.a];
    case 'squadginger': return BISCUIT;
  }
}

// ------------------------------------------------------------------ heads

/** His head in this skin. `own` is the head he would have had (his hair, or his hair look): the statue is cast from it. */
export function squadHead(skin: SquadSkinId, v: SquadVariant, kit: SquadKit, own: () => SquadPart, hatted: boolean): SquadPart {
  switch (skin) {
    case 'squadrobot': return robotHead(v);
    case 'squadastro': return astroHead(v, kit);
    case 'squadgold': return goldHead(own(), hatted);
    case 'squaddino': return dinoHead(v);
    case 'squadshark': return sharkHead(v);
    case 'squadginger': return gingerHead(v, hatted);
  }
}

/**
 * ROBOT: a riveted steel box on a dark piston of a neck, a black screen for a face with its eyes lit in it, an antenna.
 * v.a picks the eyes, v.b the antenna (and with it the shape of the head), v.c the plate, v.d the colour of the light.
 */
function robotHead(v: SquadVariant): SquadPart {
  const { part, put } = partOf('head');
  const P: Cell = [PLATE[v.c], FX.metal];
  const L: Cell = [mix(PLATE[v.c], WHITE, 0.45), FX.metal];
  const D: Cell = [shade(PLATE[v.c], 0.62), FX.metal];
  const E: Cell = [EYES[v.d], FX.lit];
  const H: Cell = [mix(EYES[v.d], WHITE, 0.7), FX.lit];
  const S = 0x12161f;
  // The neck, then the box: eleven wide, its upright edges taken off, a dark seam round the jaw.
  fill(put, 2, 6, 0, 0, 1, 7, DARK_METAL);
  const domed = v.b === 1 || v.b === 4;
  for (let y = 1; y <= 9; y++) for (let x = -1; x <= 8; x++) for (let z = -1; z <= 9; z++) {
    const ex = x === -1 || x === 8, ez = z === -1 || z === 9;
    if (ex && ez) continue;
    if (y === 9 && domed && (ex || ez)) continue;
    put(x, y, z, y === 3 && !ex ? D : y === 9 || (domed && y === 8 && (ex || ez)) ? L : P);
  }
  if (domed) for (let x = 1; x <= 6; x++) for (let z = 1; z <= 7; z++) if (!((x === 1 || x === 6) && (z === 1 || z === 7))) put(x, 10, z, L);
  // The screen: black glass a cell proud of the box, round at its corners, the eyes lit in it.
  for (let y = 4; y <= 8; y++) for (let z = 0; z <= 8; z++) if (!((y === 4 || y === 8) && (z === 0 || z === 8))) put(9, y, z, S);
  const eye = (y: number, z: number, c: Cell = E) => put(9, y, z, c);
  switch (v.a) {
    case 0: // two big square eyes
      for (const z of [1, 5]) for (let dz = 0; dz < 3; dz++) for (let y = 5; y <= 7; y++) eye(y, z + dz, y === 7 && dz === 0 ? H : E);
      break;
    case 1: // one bar right across, wrapped round the sides
      for (let z = 0; z <= 8; z++) for (let y = 5; y <= 6; y++) eye(y, z, z === 2 || z === 3 ? H : E);
      for (const z of [-1, 9]) for (let x = 5; x <= 7; x++) for (let y = 5; y <= 6; y++) put(x, y, z, E);
      break;
    case 2: // one great eye
      for (let z = 2; z <= 6; z++) for (let y = 4; y <= 8; y++) if (!((z === 2 || z === 6) && (y === 4 || y === 8))) eye(y, z, z >= 3 && z <= 5 && y >= 5 && y <= 7 ? (z === 4 && y === 6 ? S : H) : E);
      break;
    case 3: // happy: two arches
      for (const z of [0, 5]) { eye(5, z); eye(6, z); eye(7, z + 1); eye(7, z + 2); eye(6, z + 3); eye(5, z + 3); }
      break;
    default: // cross: brows down to the middle
      for (const [z, y] of [[0, 7], [1, 7], [1, 6], [2, 6], [2, 5], [3, 5], [0, 6], [1, 5]] as const) { eye(y, z); eye(y, 8 - z); }
  }
  // The mouth: a grille of dark slots, or a row of lights.
  for (let z = 1; z <= 7; z++) put(8, 2, z, v.a % 2 ? (z % 2 ? E : D) : z % 2 ? INK : L);
  // Bolts for ears.
  for (const [z, out] of [[-2, -3], [10, 11]] as const) {
    for (let x = 3; x <= 5; x++) for (let y = 5; y <= 7; y++) if (x === 4 || y === 6) put(x, y, z, DARK_METAL);
    if (v.b === 3) put(4, 6, out, E);
  }
  // Up on top.
  switch (v.b) {
    case 0: // one tall rod, a big lit bulb on it
      fill(put, 3, 5, 10, 10, 3, 5, DARK_METAL);
      fill(put, 4, 4, 11, 12, 4, 4, L);
      for (let x = 3; x <= 5; x++) for (let y = 12; y <= 14; y++) for (let z = 3; z <= 5; z++) if (Math.abs(x - 4) + Math.abs(y - 13) + Math.abs(z - 4) <= 2) put(x, y, z, E);
      break;
    case 1: // a siren on the dome
      fill(put, 2, 5, 11, 11, 2, 6, DARK_METAL);
      for (let x = 2; x <= 5; x++) for (let z = 2; z <= 6; z++) for (let y = 12; y <= 13; y++) if (y === 12 || (x > 2 && x < 5 && z > 2 && z < 6)) put(x, y, z, y === 13 ? H : E);
      break;
    case 2: // rabbit ears, leaning apart
      for (const s of [-1, 1]) {
        const z = (k: number) => 4 + s * k;
        fill(put, 3, 4, 10, 10, Math.min(z(1), z(2)), Math.max(z(1), z(2)), DARK_METAL);
        put(3, 11, z(2), L); put(3, 12, z(3), L); put(3, 13, z(4), L);
        for (let x = 2; x <= 4; x++) for (let y = 13; y <= 14; y++) put(x, y, z(5), E);
        put(3, 14, z(4), E);
      }
      break;
    case 3: // a steel crest front to back, a lit edge along it
      for (let x = -1; x <= 7; x++) {
        const h = x < 1 ? 11 : x < 3 ? 12 : x < 6 ? 13 : 11;
        for (let y = 10; y <= h; y++) put(x, y, 4, y === h ? E : D);
        put(x, 10, 3, D); put(x, 10, 5, D);
      }
      break;
    default: // a dish, turned to the sky and the front
      fill(put, 3, 4, 11, 11, 4, 4, DARK_METAL);
      for (let z = 1; z <= 7; z++) for (let k = 0; k <= 3; k++) {
        const r = Math.hypot(z - 4, k * 1.5 - 2.4);
        if (r > 3.3) continue;
        put(2 + (r > 2 ? 1 : 0), 11 + k, z, r > 2.2 ? L : P);
      }
      put(4, 12, 4, L); put(5, 12, 4, E);
  }
  return part;
}

/**
 * ASTRONAUT: a great round white helmet with a gold visor right across the front (midnight blue on one man in five), his
 * shirt's colour in a band over the crown, and a comms pod on each ear.
 */
function astroHead(v: SquadVariant, kit: SquadKit): SquadPart {
  const { part, put } = partOf('head');
  const shell = 0xf7f8fb, grey = 0xc3cad6;
  const glass: readonly Cell[] = midnight(v)
    ? [[0x16245f, FX.iri], [0x2447b4, FX.iri], [0x4f86ea, FX.iri]]
    : [[0xd07a12, FX.metal], [0xffac22, FX.metal], [0xffd35c, FX.metal]];
  const CX = 3.6, CY = 4.9, R = 6.35;
  for (let x = -3; x <= 11; x++) for (let y = 0; y <= 12; y++) for (let z = -3; z <= 11; z++) {
    const dx = x - CX, dy = (y - CY) * 1.02, dz = z - 4;
    if (dx * dx + dy * dy + dz * dz > R * R) continue;
    let c: Cell = shell;
    const w = (z - 4) / 5.5, h = (y - 4.7) / 3.7;
    const q = w * w + h * h;
    if (x >= 5 && q <= 1) {
      // The visor: deep at the chin, bright at the brow, one hard slash of the floodlights across it.
      const glint = z >= 0 && z <= 3 && y >= 4 && y <= 6 && z === 7 - y;
      c = glint || (z === 0 && y === 6) ? [0xfffdf2, FX.lit] : y <= 3 ? glass[0] : y <= 6 ? glass[1] : glass[2];
    } else if (x >= 4 && q <= 1.6) c = grey;
    else if (y >= 5 && z >= 3 && z <= 5) c = kit.shirt;
    else if (y === 0) c = grey;
    put(x, y, z, c);
  }
  // The comms pods, a red light on each and a stub of an aerial.
  for (const [z, out] of [[-3, -4], [11, 12]] as const) {
    for (let x = 2; x <= 4; x++) for (let y = 4; y <= 6; y++) put(x, y, z, grey);
    put(3, 5, out, [0xff4030, FX.lit]);
    if (z > 0) { fill(put, 2, 2, 7, 11, z, z, grey); put(2, 12, z, [0xff4030, FX.lit]); }
  }
  return part;
}

/**
 * STATUE: his own head, hair and beard and all, cast in gold and polished (bright at the brow, deep at the chin, the
 * hair cut in locks), with a pair of wings swept back off his temples and a laurel round his brow, which makes way for a
 * crown or a hat.
 */
function goldHead(own: SquadPart, hatted: boolean): SquadPart {
  const { part, put, has } = partOf('head');
  const { g, o } = own;
  const skin = g.get(o[0] + 8, o[1] + 3, o[2] + 1) & 0xffffff;
  for (let x = 0; x < g.nx; x++) for (let y = 0; y < g.ny; y++) for (let z = 0; z < g.nz; z++) {
    const cell = g.get(x, y, z);
    if (!cell) continue;
    const X = x - o[0], Y = y - o[1], Z = z - o[2];
    const c = cell & 0xffffff;
    // (The eyes: polished bronze with a glint, so he still looks back at you.)
    if (X === 8 && Y >= 4 && Y <= 5 && c === INK) put(X, Y, Z, 0x4a2a06);
    else if (X === 8 && Y === 5 && c === WHITE) put(X, Y, Z, [0xfff6d8, FX.lit]);
    else if (c === skin || X > 8) put(X, Y, Z, [Y <= 0 ? GOLD[1] : Y <= 2 ? GOLD[2] : Y <= 6 ? GOLD[3] : GOLD[4], FX.metal]);
    else if (X === 8 && Y <= 3) put(X, Y, Z, [GOLD[1], FX.metal]);
    // The hair (his own, or a hair look): cut in locks from front to back, deep, bright and middling.
    else put(X, Y, Z, [GOLD[LOCKS[(Z + 40 + (Y >> 1)) % 3]], FX.metal]);
  }
  if (!hatted) {
    // The laurel: leaves lying back along the brow, one light, one dark, their tips lifting off.
    const leaf = (x: number, y: number, z: number, light: boolean) => {
      if (has(x, y, z)) return;
      put(x, y, z, [light ? GOLD[4] : GOLD[1], FX.metal]);
    };
    for (let x = 0; x <= 8; x++) for (const z of [-1, 9]) { leaf(x, 6 + (x % 2), z, x % 2 === 1); leaf(x, 7 + (x % 2), z, x % 2 === 0); }
    for (let z = 0; z <= 8; z++) leaf(9, 7 + (z % 2), z, z % 2 === 1);
    put(9, 7, 4, [WHITE, FX.twinkle]);
  }
  // The wings: three feathers each side, long at the top, lifting up and back.
  const feathers = [[-4, 5], [-3, 3], [-1, 1]] as const;
  for (const z of [-2, 10]) {
    fill(put, 0, 2, 3, 6, z < 0 ? -1 : 9, z < 0 ? -1 : 9, [GOLD[2], FX.metal]);
    for (const [tip, y0] of feathers) for (let x = 2; x >= tip; x--) {
      const y = y0 + Math.round((2 - x) * 0.6);
      put(x, y, z, [x === tip ? GOLD[4] : GOLD[3], FX.metal]);
      put(x, y + 1, z, [GOLD[4], FX.metal]);
    }
  }
  return part;
}

/**
 * DINOSAUR: no hood, a T Rex. A deep skull with heavy brows, a long snout full of teeth over an open mouth, a pale
 * throat and a ridge of spikes from the crown down the nape.
 */
function dinoHead(v: SquadVariant): SquadPart {
  const { part, put } = partOf('head');
  const hide = HIDE[v.a], dark = shade(hide, 0.68), lite = mix(hide, WHITE, 0.22);
  const belly = 0xffe6a8, mouth = 0x8a1f38, tongue = 0xff7f92, spike = SPIKE[v.b % 3];
  // The neck and throat.
  fill(put, 0, 5, 0, 2, 1, 7, hide);
  fill(put, 5, 6, 0, 1, 2, 6, belly);
  // The skull: a round-cornered block, bands over the back of it.
  for (let x = -1; x <= 7; x++) for (let y = 2; y <= 10; y++) for (let z = -1; z <= 9; z++) {
    const a = Math.abs(z - 4);
    const edge = (x === -1 || x === 7 ? 1 : 0) + (y === 2 || y === 10 ? 1 : 0) + (a === 5 ? 1 : 0);
    if (edge > 1) continue;
    if (a === 5 && (y < 4 || x > 5)) continue;
    put(x, y, z, (x === 0 || x === 3) && y >= 6 && a >= 1 ? dark : y >= 9 ? lite : hide);
  }
  // The snout: over the open mouth, sloping to the nose, a nostril each side.
  for (let x = 8; x <= 13; x++) {
    const w = x === 13 ? 2 : 3, top = x <= 9 ? 8 : x <= 12 ? 7 : 6;
    for (let y = 4; y <= top; y++) for (let z = 4 - w; z <= 4 + w; z++) put(x, y, z, y === top ? lite : hide);
  }
  for (const z of [2, 6]) { put(12, 8, z, dark); put(13, 6, z, INK); }
  // The mouth behind the teeth, the jaw hanging under it, the teeth both ways.
  fill(put, 7, 8, 2, 3, 1, 7, mouth);
  for (let x = 6; x <= 11; x++) {
    const w = x >= 11 ? 2 : 3;
    fill(put, x, x, 0, 0, 4 - w, 4 + w, belly);
    fill(put, x, x, 1, 1, 4 - w, 4 + w, x > 6 && x < 11 ? mouth : hide);
    put(x, 1, 4 - w, hide); put(x, 1, 4 + w, hide);
  }
  fill(put, 8, 10, 1, 1, 3, 5, tongue);
  for (const x of [8, 10, 12]) for (const z of [1, 7]) put(x, 3, z, WHITE);
  for (const z of [2, 4, 6]) put(13, 3, z, WHITE);
  for (const x of [9, 11]) for (const z of x === 11 ? [2, 6] : [1, 7]) put(x, 2, z, WHITE);
  // The eyes: big, yellow and slit, right at the corners, under brows that jut.
  for (const s of [-1, 1]) {
    const z = (a: number) => 4 + s * a;
    for (let y = 7; y <= 9; y++) {
      const ball = y === 9 ? 0xfff8c8 : 0xffe23a;
      put(8, y, z(3), ball); put(8, y, z(4), INK); put(8, y, z(5), ball);
      put(7, y, z(5), INK); put(6, y, z(5), ball);
    }
    for (let x = 5; x <= 9; x++) { put(x, 10, z(5), dark); put(x, 10, z(4), dark); }
    put(9, 10, z(3), dark); put(8, 10, z(3), dark);
  }
  // The spikes: over the crown and down the nape, big triangles, thick at the root.
  for (const [x, y] of [[4, 11], [0, 11]] as const) {
    for (let d = 0; d < 3; d++) for (let z = 3; z <= 5; z++) put(x + d, y, z, spike);
    put(x, y + 1, 4, spike); put(x + 1, y + 1, 4, spike); put(x, y + 2, 4, spike);
  }
  for (const y of [8, 4]) {
    for (let d = 0; d < 3; d++) for (let z = 3; z <= 5; z++) put(-2, y - d + 1, z, spike);
    put(-3, y + 1, 4, spike); put(-3, y, 4, spike); put(-4, y + 1, 4, spike);
  }
  return part;
}

/**
 * SHARK: a long body of a head coming to a point, blue above and white below, a grin of teeth under the snout, gills,
 * black eyes and a tall dorsal fin swept back over the lot.
 */
function sharkHead(v: SquadVariant): SquadPart {
  const { part, put, has } = partOf('head');
  const back = SHARK[v.a], deep = shade(back, 0.66), belly = 0xf4f8fb, mouth = 0x8a1f38;
  // Row by row from the nape to the nose: how high, how low, how wide.
  const top = [7, 8, 9, 10, 10, 10, 10, 10, 9, 9, 8, 8, 7, 7, 6, 6];
  const low = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 4, 4, 5];
  const wide = [3, 4, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 3, 3, 2, 1];
  for (let i = 0; i < top.length; i++) {
    const x = i - 2;
    for (let y = low[i]; y <= top[i]; y++) for (let z = 4 - wide[i]; z <= 4 + wide[i]; z++) {
      const a = Math.abs(z - 4);
      if (a === wide[i] && wide[i] >= 4 && (y === top[i] || y === low[i])) continue;
      const line = x >= 8 ? 5 : 4;
      put(x, y, z, y >= line ? (y === top[i] ? mix(back, WHITE, 0.12) : back) : belly);
    }
  }
  // The grin: a wide red mouth under the snout, teeth hanging from the lip and standing in the jaw.
  for (let x = 5; x <= 8; x++) for (let y = 1; y <= 2; y++) for (let z = -1; z <= 9; z++) {
    const a = Math.abs(z - 4);
    if (a > (x >= 7 ? 4 : 5)) continue;
    if (x >= 7 || a >= 4) put(x, y, z, mouth);
  }
  fill(put, 8, 8, 0, 0, 1, 7, belly);
  for (let z = 0; z <= 8; z++) put(8, z % 2 ? 1 : 2, z, WHITE);
  for (const z of [-1, 9]) { put(6, 2, z, WHITE); put(5, 1, z, WHITE); }
  for (const z of [1, 3, 5, 7]) put(9, 2, z, WHITE);
  // The eyes, big and black at the corners with a glint in them, a hard brow over each.
  for (const s of [-1, 1]) {
    const z = (a: number) => 4 + s * a;
    for (let x = 5; x <= 7; x++) for (let y = 5; y <= 7; y++) put(x, y, z(5), y === 7 && x === 7 ? WHITE : INK);
    for (let y = 5; y <= 7; y++) put(8, y, z(4), y === 7 ? WHITE : INK);
    for (let x = 4; x <= 8; x++) put(x, 8, z(5), deep);
    // The gills.
    for (const x of [0, 2]) for (let y = 3; y <= 6; y++) put(x, y, z(5), deep);
  }
  // The dorsal fin, thick at the root, swept back to its tip.
  const fin: readonly (readonly [number, number])[] = [[0, 5], [0, 5], [-1, 4], [-1, 3], [-2, 2]];
  fin.forEach(([f0, f1], k) => {
    for (let x = f0; x <= f1; x++) {
      // (A nick out of the back of one fin in three: he has been about a bit.)
      if (v.b % 3 === 1 && k === 2 && x === f0) continue;
      const c = x === f1 ? deep : back;
      put(x, 11 + k, 4, c);
      if (k <= 1) { put(x, 11 + k, 3, c); put(x, 11 + k, 5, c); }
    }
  });
  // Tiger stripes over the back of another.
  if (v.b % 3 === 2) for (const x of [-1, 2, 4]) for (let y = x < 4 ? 7 : 8; y <= 10; y++) for (const z of [-1, 0, 8, 9]) if (has(x, y, z)) put(x, y, z, deep);
  return part;
}

/**
 * GINGERBREAD MAN: a big round biscuit of a head, a line of white icing round the edge of it front and back and a zigzag
 * piped along the rim between (what you see of him as he runs across the picture), a face iced on by hand, a heart on the
 * back of him and something sweet on top. v.a picks the topping, v.b the eyes, v.c the mouth: no two of a side come out of
 * the oven alike.
 */
function gingerHead(v: SquadVariant, hatted: boolean): SquadPart {
  const { part, put, has } = partOf('head');
  // (Under the ice cream hat he is a smaller biscuit, all of him inside its brim.)
  const R = hatted ? 5.3 : 6.35, CY = hatted ? 4.4 : 5.6, top = hatted ? 8 : 12;
  const off = (y: number, z: number) => Math.hypot(z - 4, y - CY);
  for (let y = 0; y <= top; y++) for (let z = -3; z <= 11; z++) {
    const q = off(y, z);
    if (q > R) continue;
    // How far along the zigzag the rim is here: five of them to the round, 3 cells either way of the middle.
    const s = (Math.atan2(z - 4, y - CY) / (Math.PI * 2)) * 5 + 5;
    const zig = 4 + (Math.abs((s % 1) - 0.5) * 4 - 1) * 2.6;
    for (let x = 0; x <= 8; x++) {
      const flat = x === 0 || x === 8;
      // (The edges of the biscuit are rounded off, front and back.)
      if (flat && q > R - 0.85) continue;
      put(x, y, z, flat && q > R - 1.6 ? ICING : q > R - 1.1 ? (Math.abs(x - zig) < 0.8 ? ICING : CRUST) : BISCUIT);
    }
  }
  // A heart iced on the back of him (never orange on a biscuit).
  const heart = v.c === 4 ? SWEETS[0] : SWEETS[v.c];
  for (const [y, z0, z1] of [[3, 2, 3], [3, 5, 6], [2, 1, 7], [1, 1, 7], [0, 2, 6], [-1, 3, 5], [-2, 4, 4]] as const) {
    fill(put, -1, -1, Math.round(CY) - 1 + y, Math.round(CY) - 1 + y, z0, z1, y > 1 && z0 < 3 && z1 < 4 ? WHITE : heart);
  }
  // The face, piped on a cell proud of the biscuit.
  const F = 9, E = CY > 5 ? 6 : 5;
  const dot = (y: number, z: number, c: Cell) => put(F, y, z, c);
  for (const z of [1, 6]) {
    const right = z > 4;
    if (v.b === 2 || (v.b === 3 && right)) {
      // Laughing (or winking): an arch, a cell wider than the other eyes.
      const w = right ? 5 : 1;
      dot(E, w, COCOA); dot(E + 1, w + 1, COCOA); dot(E, w + 2, COCOA);
      continue;
    }
    for (let a = 0; a < 2; a++) for (let b = 0; b < (v.b === 1 ? 3 : 2); b++) dot(E + b, z + a, v.b === 4 ? SWEETS[(v.c + 2) % 6] : v.b === 1 ? ICING : COCOA);
    // (A pupil in the big iced eyes, looking in; a glint in the others.)
    if (v.b === 1) { dot(E, z + (right ? 0 : 1), COCOA); dot(E + 1, z + (right ? 0 : 1), COCOA); } else dot(E + 1, z, WHITE);
  }
  // (Rosy cheeks, a gumdrop of a nose, and the mouth.)
  dot(E - 2, 0, 0xff8a8a); dot(E - 2, 8, 0xff8a8a);
  dot(E - 1, 4, SWEETS[v.c]);
  const M = E - 3;
  const RED = 0x7a1f2c, PINK = 0xff7f92;
  const mouths: readonly (readonly (readonly [z: number, y: number, c?: Cell])[])[] = [
    [[1, 1], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 1]],
    [[2, 1], [6, 1], [3, 1, RED], [4, 1, RED], [5, 1, RED], [3, 0], [4, 0, PINK], [5, 0]],
    [[2, 0], [3, 0], [4, 0], [5, 0], [6, 1], [7, 1]],
    [[3, 1], [4, 1], [5, 1], [3, 0, RED], [4, 0, RED], [5, 0, RED]],
    [[1, 1], [2, 0], [3, 1], [4, 0], [5, 1], [6, 0], [7, 1]],
    [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [5, 0, PINK]],
  ];
  for (const [z, y, c] of mouths[v.c]) dot(M + y, z, c ?? ICING);
  if (!hatted) gingerTop(v, put, has);
  return part;
}

/** What is on top of a gingerbread man, or missing from him. */
function gingerTop(v: SquadVariant, put: Put, has: (x: number, y: number, z: number) => boolean): void {
  switch (v.a) {
    case 0: { // a bite out of him, tooth marks and all, pale inside
      const bites = [[11.6, 9.4, 3.2], [8.2, 11.2, 2.2], [12.4, 5.8, 2]] as const;
      const gone = (y: number, z: number) => bites.some(([by, bz, br]) => Math.hypot(y - by, z - bz) < br);
      for (let x = -1; x <= 9; x++) for (let y = 4; y <= 13; y++) for (let z = 3; z <= 12; z++) if (gone(y, z)) put(x, y, z, null);
      for (let x = 0; x <= 8; x++) for (let y = 4; y <= 13; y++) for (let z = 3; z <= 12; z++) {
        if (has(x, y, z) && (gone(y + 1, z) || gone(y, z + 1))) put(x, y, z, 0xf7cf98);
      }
      break;
    }
    case 1: // a whirl of icing and a cherry
      for (let k = 0; k < 3; k++) {
        const r = [3.3, 2.3, 1.2][k];
        for (let x = 0; x <= 8; x++) for (let z = 0; z <= 8; z++) if (Math.hypot(x - 4, z - 4) <= r) put(x, 12 + k, z, (x + z + k) % 4 === 0 ? 0xffc4dc : ICING);
      }
      fill(put, 4, 4, 15, 15, 4, 4, 0xe8243a);
      break;
    // (These two front to back: he is seen from the side more than from the front.)
    case 2: // three gumdrops over his crown
      for (const [i, x] of [0, 3, 6].entries()) {
        const c = SWEETS[(v.c + i * 2 + 1) % 6];
        fill(put, x, x + 2, 12, 13, 3, 5, c);
        fill(put, x + 1, x + 1, 14, 14, 4, 4, mix(c, WHITE, 0.5));
      }
      break;
    case 3: // a candy cane stuck in the top of him
      for (let k = 0; k < 4; k++) fill(put, 2, 3, 12 + k, 12 + k, 4, 5, k % 2 ? WHITE : CANE);
      for (let k = 0; k < 2; k++) fill(put, 4 + k * 2, 5 + k * 2, 15, 15, 4, 5, k % 2 ? WHITE : CANE);
      fill(put, 6, 7, 14, 14, 4, 5, CANE);
      break;
    default: // a mop of iced curls with sprinkles in it
      for (let x = 0; x <= 8; x++) for (let z = -1; z <= 9; z++) {
        const h = Math.hypot(x - 4, z - 4) * 0.8;
        if (h > 3.7) continue;
        const s = cellHash(x, 7, z);
        for (let y = 9; y <= (h > 3 ? 11 : 12); y++) put(x, y, z, y >= 11 && s > 0.8 ? SWEETS[Math.floor(s * 60) % 6] : (x + z) % 2 && y === 12 ? 0xf0e4d8 : ICING);
      }
  }
}

// ------------------------------------------------------------------ torso, arms, legs

/** His torso: the kit's own (`base`), and what this skin hangs on it. */
export function squadTorso(skin: SquadSkinId, v: SquadVariant, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('torso', base);
  switch (skin) {
    case 'squadastro':
      // The pack: white on a dark base, on his back below the helmet, and on the back of it the back of his shirt again,
      // pattern, number and all.
      for (let x = -3; x <= -1; x++) for (let y = 0; y <= 5; y++) for (let z = 0; z <= 7; z++) {
        if (x === -3 && (y === 5 || y === 0) && (z === 0 || z === 7)) continue;
        put(x, y, z, y === 0 ? 0x5b6576 : x === -2 ? 0xc3cad6 : 0xf7f8fb);
      }
      for (let y = 1; y <= 5; y++) for (let z = 0; z <= 7; z++) put(-4, y, z, [base.get(0, y + 1, z) & 0xffffff, base.fx(0, y + 1, z)]);
      break;
    case 'squaddino': {
      const hide = HIDE[v.a], dark = shade(hide, 0.68), spike = SPIKE[v.b % 3];
      // The tail: out of the back of his shorts, thick, then lifting to a blunt tip (low, clear of the number).
      for (let k = 1; k <= 6; k++) {
        const w = k <= 2 ? 2 : k <= 4 ? 1 : 0;
        fill(put, -k, -k, k <= 4 ? 0 : 1, k <= 4 ? 1 : 2, 3 - w, 4 + w, k % 2 === 0 ? dark : hide);
      }
      for (const k of [2, 4]) fill(put, -k, -k, 2, 2, 3, 4, spike);
      break;
    }
    case 'squadginger':
      // Gumdrop buttons down his front.
      for (const [i, y] of [5, 3].entries()) fill(put, 5, 5, y, y, 3, 4, SWEETS[(v.c + i * 2 + 1) % 6]);
      break;
    default:
  }
  return part;
}

/** The arm on `side` (-1 his left, 1 his right): the kit's own (`base`), its forearm and hand in this skin. */
export function squadArm(skin: SquadSkinId, v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  // (Across the arm from the inside out: 0 and 1 are the arm, 2 stands off it, away from his body.)
  const Z = (k: number) => (side < 0 ? 1 - k : k);
  const both = (x: number, y: number, c: Cell | null) => { put(x, y, 0, c); put(x, y, 1, c); };
  switch (skin) {
    case 'squadrobot': {
      const P: Cell = [PLATE[v.c], FX.metal];
      // A thin dark wrist, then a grip of two fingers.
      for (const x of [0, 2]) both(x, 1, null);
      both(1, 1, DARK_METAL);
      for (let x = 0; x < 3; x++) both(x, 0, P);
      both(0, -1, DARK_METAL); both(2, -1, DARK_METAL);
      break;
    }
    case 'squadastro':
      // The white of the suit, and a fat dark glove.
      for (let x = 0; x < 3; x++) { both(x, 1, 0xf2f4f8); both(x, 0, 0x5b6576); put(x, 0, Z(2), 0x5b6576); }
      break;
    case 'squadgold':
      // (And his cuffs with them.)
      for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) both(x, y, [[GOLD[3], GOLD[2], GOLD[4]][y], FX.metal]);
      break;
    case 'squaddino': {
      const hide = HIDE[v.a];
      for (let x = 0; x < 3; x++) { both(x, 1, hide); both(x, 0, hide); }
      put(3, 0, Z(1), hide);
      for (const x of [0, 2]) put(x, -1, Z(1), 0xfff6de);
      put(3, -1, Z(0), 0xfff6de);
      break;
    }
    case 'squadshark': {
      const back = SHARK[v.a], deep = shade(back, 0.66);
      // A flat fin for a hand, swept back and out.
      for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) both(x, y, back);
      for (let y = -2; y <= 1; y++) for (let x = -3; x <= 2 + Math.min(0, y); x++) {
        if (x >= -1 - (1 - y) * 0.7) put(x, y, Z(1), x <= -2 || y === -2 ? deep : back);
      }
      break;
    }
    case 'squadginger':
      for (let x = 0; x < 3; x++) { put(x, 1, Z(0), x % 2 ? BISCUIT : ICING); put(x, 1, Z(1), x % 2 ? ICING : BISCUIT); both(x, 0, BISCUIT); }
      break;
  }
  return part;
}

/** The leg on `side`: the kit's own (`base`), its knee and foot in this skin. */
export function squadLeg(skin: SquadSkinId, v: SquadVariant, side: -1 | 1, base: VoxelGrid, bootLook: boolean): SquadPart {
  const { part, put } = partOf('leg', base);
  const Z = (k: number) => (side < 0 ? 2 - k : k);
  switch (skin) {
    case 'squadrobot': {
      const P: Cell = [PLATE[v.c], FX.metal];
      // The knee is one dark piston, and there is another down the middle of a steel shin (the top of the sock stays his kit's).
      for (let x = 0; x < 2; x++) for (let z = 0; z < 3; z++) put(x, 3, z, z === 1 ? DARK_METAL : null);
      for (let x = 0; x < 2; x++) for (let z = 0; z < 3; z++) put(x, 1, z, z === 1 ? DARK_METAL : P);
      if (!bootLook) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) put(x, 0, z, x === 2 && z === 1 ? [EYES[v.d], FX.lit] : P);
      break;
    }
    case 'squadastro': {
      // Moon boots: two rows high, a cell bigger all round, on a thick dark sole.
      for (let x = -1; x <= 3; x++) for (let k = 0; k <= 3; k++) {
        if ((x === -1 || x === 3) && k === 3) continue;
        put(x, 0, Z(k), 0x5b6576);
        if (x < 3) put(x, 1, Z(k), 0xf2f4f8);
      }
      break;
    }
    case 'squadgold':
      for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
        put(x, 0, z, [x === 2 ? GOLD[4] : GOLD[2], FX.metal]);
        if (x < 2) { put(x, 3, z, [GOLD[3], FX.metal]); put(x, 2, z, [GOLD[1], FX.metal]); }
      }
      break;
    case 'squaddino':
      for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) put(x, 0, z, HIDE[v.a]);
      for (const z of [0, 2]) put(3, 0, z, 0xfff6de);
      break;
    case 'squadshark': {
      const back = SHARK[v.a];
      for (let x = 0; x < 4; x++) for (let k = 0; k <= 2; k++) put(x, 0, Z(k), x === 3 ? shade(back, 0.66) : back);
      break;
    }
    case 'squadginger':
      for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) { put(x, 0, z, x === 2 ? CRUST : BISCUIT); if (x < 2) put(x, 1, z, (x + z) % 2 ? BISCUIT : ICING); }
      break;
  }
  return part;
}
