import { stripeSafeSecond } from '../core/noStripeClash';
import type { SquadSkinId } from '../core/save';
import { FX, type Cell } from './kitDesigns';
import { mix, shade } from './palette';
import { INK, WHITE, fill, partOf, type Put, type SquadKit, type SquadPart, type SquadVariant } from './squadParts';
import type { VoxelGrid } from './voxel';

/**
 * THE SECOND SIX SQUAD SKINS (render/squadSkins.ts says what a squad skin is and asks here for these six): knights,
 * ninjas, pirates, pandas, aliens and skeletons. The same rules: the kit and its number stay the kit's, one big outline
 * no footballer has, and no two men of a side alike (what varies comes from his shirt number).
 *
 * - KNIGHT: a steel helm with the visor pushed up off his own face, a crest of his own on it (a brush, horns, a feather,
 *   a crown, a castle, a duck) and a shield on his back that carries the back of his shirt, number and all.
 * - NINJA: a dark hood with a band in the club's colour, tails flying; under it a fox, a cat, a friendly oni or only two
 *   eyes, and one in a straw hat. A sword's hilt over the shoulder.
 * - PIRATE: hats and scarves over his own face, beards, eyepatches, a hook, a peg leg, a parrot. The captain's hat is
 *   the biggest.
 * - PANDA: a great round head, black ears and eyes, a full belly under the shirt, bamboo in the mouth or headphones on; one
 *   red panda, one asleep on his feet.
 * - ALIEN: a big bulb of a head, one eye or three, lit antennae. The keeper has four more arms painted on his shirt.
 * - SKELETON: a round grinning skull and ribs over the shirt, all of it glowing at night; a flower, a top hat, a bow tie.
 */

type MoreId = Extract<SquadSkinId, 'squadknight' | 'squadninja' | 'squadpirate' | 'squadpanda' | 'squadalien' | 'squadskeleton'>;

interface Skin {
  /** The draws that change a part of him (cached parts are kept under it). */
  key: (v: SquadVariant) => string;
  /** His own skin and hair show (so they are part of the key too). */
  face: boolean;
  /** Headgear looks the captain keeps on over it. */
  hats: 'all' | readonly string[];
  hide: (v: SquadVariant, kit: SquadKit) => number;
  head: (v: SquadVariant, kit: SquadKit, hatted: boolean) => SquadPart;
  torso: (v: SquadVariant, base: VoxelGrid, kit: SquadKit) => SquadPart;
  arm: (v: SquadVariant, side: -1 | 1, base: VoxelGrid, kit: SquadKit) => SquadPart;
  leg: (v: SquadVariant, side: -1 | 1, base: VoxelGrid, kit: SquadKit) => SquadPart;
}

// ------------------------------------------------------------------ brushes

type Has = (x: number, y: number, z: number) => boolean;

/** An egg of cells about (cx, cy, cz). */
function egg(put: Put, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: Cell): void {
  for (let x = Math.floor(cx - rx); x <= cx + rx; x++) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1) put(x, y, z, c);
  }
}

/** Repaint the front of him at (y, z): the cell furthest forward there. */
function faceBrush(put: Put, has: Has): (y: number, z: number, c: Cell) => void {
  return (y, z, c) => {
    for (let x = 14; x >= -5; x--) if (has(x, y, z)) { put(x, y, z, c); return; }
  };
}

/** Both sides of the middle (z 4): `a` cells out to his left and to his right. */
const each = (a: number, f: (z: number, s: -1 | 1) => void): void => { f(4 - a, -1); f(4 + a, 1); };

const far = (a: number, b: number): number => Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
/** The club's own colour that shows against `on`: its shirt's, or its second, or cream when neither does. */
function clubOn(kit: SquadKit, ...on: number[]): number {
  return [kit.shirt, kit.shirt2].find((c) => on.every((o) => far(c, o) > 105)) ?? 0xfbfbf4;
}
/** How light a colour is, 0 to 255. */
const lightOf = (c: number): number => 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
const metal = (c: number): Cell => [c, FX.metal];

/** Across an arm from the inside out: 0 and 1 are the arm, 2 stands off it. */
// (A finger out in front of the hand, x 3, is always on 1 or 2: on 0 it lies in the plane of his chest, and flickers in it.)
const armZ = (side: -1 | 1) => (k: number): number => (side < 0 ? 1 - k : k);
const legZ = (side: -1 | 1) => (k: number): number => (side < 0 ? 2 - k : k);

const HAT_RINGS = ['crown', 'icecrown', 'halo'] as const;

// ------------------------------------------------------------------ knight

/** His plate: bright steel, blue steel, and the black knight's. */
const PLATES = [
  { base: 0xa9b5c6, lite: 0xd8e2ef, dark: 0x5a6576, trim: 0xffc23a },
  { base: 0x7f9ac2, lite: 0xb8cfee, dark: 0x435679, trim: 0xf0904a },
  { base: 0x505a72, lite: 0x9aa6c0, dark: 0x2c3244, trim: 0xffb02e },
] as const;
const plateOf = (v: SquadVariant) => PLATES[v.b % 3];
/** The duck's draw comes first: one or two of a side have one. */
const crestOf = (v: SquadVariant): number => (v.c === 5 ? 5 : v.a);

function knightHead(v: SquadVariant, kit: SquadKit, hatted: boolean): SquadPart {
  const { part, put } = partOf('head');
  const m = plateOf(v);
  const P = metal(m.base), L = metal(m.lite), D = metal(m.dark), T = metal(m.trim);
  // The helm: a steel bell round his head, open at the face. (Under a crown it is lower and has no visor.)
  for (let y = 0; y <= (hatted ? 8 : 9); y++) for (let x = -1; x <= 8; x++) for (let z = -1; z <= 9; z++) {
    const ex = x === -1 || x === 8, ez = z === -1 || z === 9;
    if ((ex && ez) || (y === 9 && (ex || ez))) continue;
    if (x === 8 && y >= 2 && y <= 6 && z >= 1 && z <= 7) continue;
    // (A bright edge round the window, a band over the brow.)
    const edge = x === 8 && (y === 1 || z === 0 || z === 8);
    put(x, y, z, y === 0 ? D : y >= 8 ? L : y === 7 || edge ? T : P);
  }
  if (!hatted) for (let x = 1; x <= 6; x++) for (let z = 1; z <= 7; z++) if (!((x === 1 || x === 6) && (z === 1 || z === 7))) put(x, 10, z, L);
  // His own face, looking out of it: big eyes, a nose, and a mouth or a moustache.
  fill(put, 7, 7, 2, 6, 1, 7, kit.skin);
  each(2, (z, s) => {
    for (const y of [4, 5]) for (const k of [0, 1]) put(7, y, z + s * k, INK);
    put(7, 5, z - (s > 0 ? 0 : 1), WHITE);
    for (const k of [0, 1]) put(7, 6, z + s * k, v.c === 2 ? kit.skin : shade(kit.hair, 0.9));
  });
  put(8, 3, 4, shade(kit.skin, 0.86));
  const lip = shade(kit.skin, 0.62);
  if (v.c === 1 || v.c === 4) {
    // A moustache too big for the helm.
    fill(put, 8, 9, 2, 2, 1, 7, kit.hair);
    each(4, (z) => fill(put, 9, 9, 3, 4, z, z, kit.hair));
  } else if (v.c === 3) {
    // A beard that never fitted inside it.
    fill(put, 8, 9, 2, 2, 1, 7, kit.hair); fill(put, 9, 9, 1, 1, 2, 6, kit.hair); fill(put, 9, 10, 0, 0, 3, 5, kit.hair); put(9, 1, 4, 0x7a1f2c);
  }
  else if (v.c === 2) { fill(put, 7, 7, 2, 2, 4, 4, INK); } else { fill(put, 7, 7, 2, 2, 2, 6, v.c === 0 ? WHITE : lip); each(2, (z, s) => put(7, 3, z + s, lip)); }
  // The visor, pushed up out of the way: a great steel beak over the brow, slits in it, on a bolt at each temple.
  if (!hatted) for (let z = 0; z <= 8; z++) {
    const a = Math.abs(z - 4);
    fill(put, 9, 9, 7, 8, z, z, T);
    if (a <= 3) { fill(put, 10, 11, 8, 8, z, z, D); fill(put, 10, 11, 9, 9, z, z, a % 2 ? INK : P); }
    if (a <= 2) { put(12, 9, z, D); put(12, 10, z, L); }
  }
  for (const z of [-2, 10]) {
    for (let x = 3; x <= 5; x++) for (let y = 5; y <= 7; y++) if (x === 4 || y === 6) put(x, y, z, T);
  }
  if (!hatted) knightCrest(crestOf(v), m, kit, put);
  return part;
}

/** What stands on his helm. */
function knightCrest(kind: number, m: (typeof PLATES)[number], kit: SquadKit, put: Put): void {
  // (A dark shirt gives way to its second colour: a navy plume is lost against the stand.)
  const two = stripeSafeSecond(kit.shirt, kit.shirt2), second = far(kit.shirt, two) > 60 ? two : WHITE, dim = lightOf(kit.shirt) < 60 && lightOf(second) > 60;
  const T = metal(m.trim), A = dim ? second : kit.shirt, B = dim ? kit.shirt : second;
  // (All but the brush and the feather have a horse's tail in the club's colour down the back.)
  if (kind !== 0 && kind !== 2) {
    fill(put, -2, -1, 9, 9, 3, 5, T);
    fill(put, -2, -2, 6, 8, 3, 5, A); fill(put, -3, -2, 3, 5, 3, 5, B); fill(put, -3, -3, 2, 2, 3, 5, A); fill(put, -3, -3, 4, 5, 3, 5, A);
  }
  switch (kind) {
    case 0: { // a brush from the brow, over the crown and down his back
      for (let x = -5; x <= 7; x++) {
        const top = x < -3 ? 10 : x < -1 ? 13 : x < 5 ? 15 : x < 7 ? 14 : 12;
        const low = x < -3 ? 4 : x < -1 ? 5 : x < 0 ? 10 : 11;
        for (let y = low; y <= top; y++) for (let z = 3; z <= 5; z++) put(x, y, z, Math.floor((x + 6) / 2) % 3 === 2 ? B : A);
      }
      fill(put, 0, 7, 10, 10, 3, 5, T);
      break;
    }
    case 1: // two great horns
      each(6, (z, s) => {
        fill(put, 2, 5, 6, 9, z, z, T);
        fill(put, 3, 4, 7, 9, z + s, z + s, 0xf6ead0);
        fill(put, 3, 4, 8, 12, z + s * 2, z + s * 2, 0xf6ead0);
        fill(put, 3, 4, 12, 14, z + s, z + s, 0xfffaf0);
        put(3, 9, z + s * 2, 0xd8c49a); put(4, 9, z + s * 2, 0xd8c49a); put(3, 11, z + s * 2, 0xd8c49a); put(4, 11, z + s * 2, 0xd8c49a);
      });
      break;
    case 2: { // one enormous feather, curling back
      fill(put, 2, 4, 10, 11, 3, 5, T);
      const spine = [[4, 12], [3, 13], [2, 14], [0, 14], [-2, 13], [-3, 11], [-4, 9], [-5, 7], [-5, 5]] as const;
      spine.forEach(([x, y], i) => fill(put, x, x + 1, y, y + 1, 3, 5, i > 6 || i === 3 ? B : A));
      break;
    }
    case 3: // the king's own crown on it
      for (let x = 0; x <= 7; x++) for (let z = 0; z <= 8; z++) {
        const rim = x === 0 || x === 7 || z === 0 || z === 8;
        if (!rim || ((x === 0 || x === 7) && (z === 0 || z === 8))) continue;
        const spike = (x === 7 || x === 0) ? z % 3 === 1 : x % 3 === 0;
        fill(put, x, x, 10, spike ? 13 : 11, z, z, metal(spike ? 0xffe08a : 0xffc23a));
        if (spike) put(x, 11, z, [A, FX.lit]);
      }
      fill(put, 1, 6, 10, 11, 1, 7, A);
      fill(put, 2, 5, 12, 12, 2, 6, A);
      fill(put, 3, 4, 13, 13, 3, 5, B);
      break;
    case 4: // a castle, its flag flying
      for (let x = 1; x <= 6; x++) for (let z = 1; z <= 7; z++) {
        const rim = x === 1 || x === 6 || z === 1 || z === 7;
        for (let y = 10; y <= 12; y++) put(x, y, z, (y + ((x + z) >> 1)) % 2 ? 0xd9cdb4 : 0xc4b698);
        if (rim && (x + z) % 2 === 0) put(x, 13, z, 0xe6dcc6);
      }
      fill(put, 6, 6, 10, 11, 4, 4, 0x3a2a1c);
      for (const z of [2, 6]) put(6, 11, z, INK);
      fill(put, 3, 3, 13, 15, 4, 4, 0x6b4a2a);
      for (let x = -1; x <= 2; x++) for (const y of [14, 15]) if (x > -1 || y === 15) put(x, y, 4, A);
      break;
    default: // a duck. Nobody asks him about it.
      egg(put, 3, 11.6, 4, 3.3, 2, 2.6, 0xffd23a);
      egg(put, 4.6, 13.6, 4, 1.9, 1.9, 1.9, 0xffd23a);
      fill(put, 7, 8, 13, 13, 3, 5, 0xff8a1f);
      for (const z of [2, 6]) put(6, 14, z, INK);
      for (const x of [-1, 0]) fill(put, x, x, 12, 12 - x, 3, 5, 0xffd23a);
      for (const z of [1, 7]) fill(put, 1, 3, 12, 12, z, z, 0xf0b01e);
  }
}

function knightTorso(v: SquadVariant, base: VoxelGrid, kit: SquadKit): SquadPart {
  const { part, put } = partOf('torso', base);
  const m = plateOf(v);
  // The shield: steel round the edge, the back of his shirt on it, number and all, and a point at the bottom.
  for (let y = 0; y <= 6; y++) {
    const [z0, z1] = y >= 2 ? [-1, 8] : y === 1 ? [0, 7] : [2, 5];
    for (let z = z0; z <= z1; z++) {
      const rim = z === z0 || z === z1 || y === 0;
      put(-1, y, z, rim ? metal(y >= 5 ? m.lite : m.trim) : y >= 2 ? [base.get(0, y, z) & 0xffffff, base.fx(0, y, z)] : kit.shirt);
    }
  }
  return part;
}

function knightArm(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  const m = plateOf(v), Z = armZ(side);
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, metal(m.base)); put(x, 0, z, metal(m.dark)); }
  // (A flared cuff, and a plate over the knuckles.)
  for (let x = 0; x <= 3; x++) put(x, 1, Z(2), metal(m.lite));
  put(3, 1, Z(1), metal(m.lite)); for (const z of [0, 1]) put(-1, 1, z, metal(m.lite));
  return part;
}

function knightLeg(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  const m = plateOf(v), Z = legZ(side);
  for (let z = 0; z <= 2; z++) {
    for (let x = 0; x <= 1; x++) { put(x, 3, z, metal(m.base)); put(x, 1, z, metal(m.base)); }
    for (let x = 0; x <= 2; x++) put(x, 0, z, metal(x === 2 ? m.lite : m.dark));
  }
  put(2, 3, 1, metal(m.trim)); put(3, 0, 1, metal(m.lite)); put(0, 3, Z(3), metal(m.trim));
  return part;
}

// ------------------------------------------------------------------ ninja

const CLOTH = [0x2b3350, 0x43305e, 0x1f4650] as const;
const clothOf = (v: SquadVariant): number => CLOTH[v.b % 3];
const WRAP = 0xe4dac4;

function ninjaHead(v: SquadVariant, kit: SquadKit): SquadPart {
  const { part, put } = partOf('head');
  const cloth = clothOf(v), lite = mix(cloth, WHITE, 0.16), deep = shade(cloth, 0.7), club = clubOn(kit, cloth);
  // The hood, drawn tight: a band in the club's colour round the brow.
  for (let y = 0; y <= 10; y++) for (let x = -1; x <= 8; x++) for (let z = -1; z <= 9; z++) {
    const ex = x === -1 || x === 8, ez = z === -1 || z === 9;
    if ((ex && ez) || ((y === 10 || y === 0) && (ex || ez)) || (v.a === 4 && y > 8)) continue;
    put(x, y, z, y === 7 ? club : y > 8 ? lite : (x === 2 || x === 5) && ez && y < 7 ? deep : cloth);
  }
  // The knot at the back, and its two tails lifting off him as he runs.
  const tail = shade(club, 0.84);
  fill(put, -2, -2, 6, 8, 3, 5, club);
  each(1, (z, s) => { fill(put, -2, -2, 4, 5, Math.min(z, z + s), Math.max(z, z + s), club); fill(put, -3, -3, 1, 4, Math.min(z + s, z + s * 2), Math.max(z + s, z + s * 2), tail); });
  if (v.a === 0 || v.a === 4) {
    // Nothing but the eyes: a strip of his own face, brows down.
    fill(put, 8, 8, 4, 6, 0, 8, kit.skin);
    each(1, (z, s) => {
      for (let k = 0; k < 3; k++) for (const y of [4, 5]) put(8, y, z + s * k, k === 1 ? INK : WHITE);
      put(8, 6, z, INK); put(8, 6, z + s, INK); put(9, 7, z + s * 2, INK); put(9, 7, z + s * 3, INK); put(9, 6, z + s, INK);
    });
    fill(put, 9, 9, 1, 3, 2, 6, lite);
    fill(put, 9, 9, 2, 2, 1, 7, lite);
  }
  if (v.a === 4) {
    // The straw hat, wide as his shoulders.
    const R = [7.6, 6.4, 4.8, 3.2, 1.5];
    R.forEach((r, k) => {
      for (let x = -4; x <= 12; x++) for (let z = -4; z <= 12; z++) {
        const q = Math.hypot(x - 3.6, z - 4);
        if (q > r) continue;
        put(x, 8 + k, z, k === 1 ? club : q > r - 1 ? 0xf2d27e : 0xd9ac50);
      }
    });
  }
  if (v.a === 1 || v.a === 2) animalMask(v, put);
  if (v.a === 3) oniMask(put);
  return part;
}

/** A painted mask over the hood: the fox (white, red marks) or the cat (cream, a patch over one eye). */
function animalMask(v: SquadVariant, put: Put): void {
  const fox = v.a === 1;
  const face = fox ? 0xfffaf2 : 0xfff0d2, mark = fox ? 0xe8303a : 0xff9a3c;
  for (let y = 1; y <= 8; y++) for (let z = -1; z <= 9; z++) {
    const a = Math.abs(z - 4);
    if (a > (y <= 1 ? 2 : y === 2 ? 3 : y === 3 ? 4 : 5) || (y === 8 && a > 4)) continue;
    put(9, y, z, !fox && z > 5 && y >= 4 ? mark : face);
    if (a === 5) put(8, y, z, face);
  }
  // The ears: tall, the inside of them bright.
  each(4, (z, s) => {
    for (let k = 0; k <= 4; k++) for (let w = 0; w <= 3 - Math.floor(k * 0.75); w++) {
      const q = z + s - s * w;
      fill(put, 5, 7, 9 + k, 9 + k, q, q, face);
      if (w > 0 && w < 3 - Math.floor(k * 0.75) && k < 3) put(8, 9 + k, q, fox ? mark : 0xff9ab0);
      else put(8, 9 + k, q, k === 4 ? mark : face);
    }
  });
  each(1, (z, s) => {
    if (fox) {
      // Long shut eyes, laughing, and the red stripes on his cheeks.
      put(9, 5, z + s, INK); put(9, 6, z + s * 2, INK); put(9, 5, z + s * 3, INK); put(9, 6, z + s * 1, INK); put(9, 6, z + s * 3, INK); put(9, 7, z + s * 4, INK);
      put(9, 3, z + s * 3, mark); put(9, 4, z + s * 4, mark); put(9, 2, z + s * 2, mark);
    } else {
      for (let k = 1; k <= 3; k++) for (let y = 4; y <= 6; y++) put(9, y, z + s * k, k === 2 ? INK : 0x5fe06a);
      put(9, 6, z + s * 1, WHITE);
      // (Whiskers.)
      for (const y of [2, 4]) for (let k = 4; k <= 6; k++) put(9, y - (k > 5 && y === 2 ? 1 : 0) + (k > 5 && y === 4 ? 1 : 0), z + s * k, 0x6a5240);
    }
  });
  if (fox) {
    fill(put, 10, 10, 2, 4, 3, 5, face); fill(put, 11, 12, 2, 3, 3, 5, face); fill(put, 12, 12, 3, 3, 3, 5, INK); fill(put, 10, 11, 2, 2, 3, 5, mark);
    for (const [y, z] of [[8, 4], [7, 4], [8, 3], [8, 5]] as const) put(9, y, z, mark);
  } else {
    fill(put, 10, 10, 2, 3, 2, 6, WHITE); put(10, 3, 4, 0xff7f92); put(10, 1, 4, 0xff7f92); put(10, 2, 4, 0x6a5240);
    for (const z of [0, 2]) put(9, 8, z, mark);
  }
}

/** The oni: red and horned, and very pleased to see you. */
function oniMask(put: Put): void {
  const red = 0xf0403c, gold = 0xffd23a;
  for (let y = 0; y <= 8; y++) for (let z = -1; z <= 9; z++) {
    const a = Math.abs(z - 4);
    if ((a === 5 && (y < 2 || y > 7)) || (y === 0 && a > 3)) continue;
    put(9, y, z, red);
    if (a === 5) put(8, y, z, red);
  }
  each(3, (z, s) => {
    fill(put, 6, 8, 9, 11, Math.min(z, z + s), Math.max(z, z + s), gold);
    fill(put, 7, 8, 12, 12, z + (s > 0 ? 0 : -1), z + (s > 0 ? 1 : 0), gold);
    put(8, 13, z + s, 0xfff2b0); put(8, 14, z + s, 0xfff2b0); put(7, 13, z + s, 0xfff2b0);
    // Round eyes, and a brow like a brush over each.
    for (let k = -1; k <= 1; k++) for (let y = 4; y <= 6; y++) put(9, y, z + s * k, WHITE);
    put(9, 5, z, INK); put(9, 5, z - s, INK); put(9, 4, z, INK); put(9, 4, z - s, INK);
    // (High in the middle and low at the ends: delighted, never cross.)
    fill(put, 10, 10, 8, 8, Math.min(z - s, z), Math.max(z - s, z), INK); put(10, 9, z - s, INK); put(10, 7, z + s, INK); put(10, 8, z + s, INK); put(10, 7, z + s * 2, INK);
    put(10, 3, z + s, 0xff9a8a);
  });
  egg(put, 10.4, 3.6, 4, 1.2, 1.2, 1.4, 0xff6a58);
  // The grin, two gold tusks standing up in it.
  fill(put, 9, 9, 1, 2, 1, 7, WHITE);
  for (const z of [2, 4, 6]) put(9, 1, z, 0xd8d0c4);
  each(4, (z) => { put(9, 3, z, INK); put(9, 2, z, INK); });
  each(3, (z) => fill(put, 10, 10, 1, 3, z, z, gold));
}

function ninjaTorso(v: SquadVariant, base: VoxelGrid, kit: SquadKit): SquadPart {
  const { part, put } = partOf('torso', base);
  const cloth = clothOf(v);
  const belt = clubOn(kit, base.get(4, 4, 6) & 0xffffff, base.get(4, 0, 3) & 0xffffff);
  // The belt, knotted behind, its ends streaming.
  for (let x = 0; x <= 4; x++) for (let z = 0; z <= 7; z++) if (x === 0 || x === 4 || z === 0 || z === 7) put(x, 1, z, belt);
  fill(put, -2, -1, 0, 1, 3, 4, belt);
  const end = shade(belt, 0.84);
  for (const [z, s] of [[3, -1], [4, 1]] as const) {
    for (const [x, y, k] of [[-3, 1, 0], [-3, 1, 1], [-4, 1, 1]] as const) put(x, y, z + s * k, belt);
    for (const [x, y, k] of [[-4, 0, 1], [-5, 0, 1], [-6, 0, 1], [-6, 0, 2]] as const) put(x, y, z + s * k, end);
  }
  // The sword: its sheath down the edge of his back, clear of the number, the hilt up over his right shoulder (and on
  // the ones with nothing else to show, a second over the left).
  const gold = metal(0xffc23a), dark = shade(cloth, 0.62);
  for (const s of v.a === 0 ? [1, -1] : [1]) {
    const Z = (z: number) => (s > 0 ? z : 7 - z);
    if (s > 0) for (let y = 0; y <= 6; y++) for (const z of y < 4 ? [7, 8] : [8, 9]) put(-1, y, z, y === 1 || y === 5 ? belt : dark);
    fill(put, -2, 0, 7, 7, Math.min(Z(10), Z(12)), Math.max(Z(10), Z(12)), gold);
    for (let k = 0; k < 5; k++) for (const z of k < 2 ? [11, 12] : [12, 13]) put(-1, 8 + k, Z(z), k === 4 ? gold : (k + z) % 2 ? dark : belt);
  }
  return part;
}

function ninjaArm(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  const cloth = clothOf(v);
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, WRAP); put(x, 0, z, cloth); }
  put(3, 0, armZ(side)(1), cloth);
  return part;
}

function ninjaLeg(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  const cloth = clothOf(v), Z = legZ(side);
  for (let z = 0; z <= 2; z++) for (let x = 0; x <= 2; x++) { put(x, 0, z, cloth); if (x < 2) { put(x, 3, z, cloth); put(x, 1, z, WRAP); } }
  // (Split toes.)
  put(2, 0, Z(1), null); put(3, 0, Z(0), cloth); put(3, 0, Z(2), cloth);
  return part;
}

// ------------------------------------------------------------------ pirate

const GOLD_COIN: Cell = [0xffc23a, FX.metal];
const HAT_BLACK = 0x2b2c38, HAT_BROWN = 0x7a4a26, LEATHER = 0x6b4226;
const PARROTS = [
  { body: 0xf0402e, wing: 0xffd23a, tip: 0x2fb45a, tail: 0xf0402e },
  { body: 0x3cc85a, wing: 0xffd23a, tip: 0xff8a2b, tail: 0x2a9a48 },
  { body: 0x2f9be8, wing: 0xffd23a, tip: 0xfbfbf4, tail: 0x2f7be8 },
] as const;
const hooked = (v: SquadVariant): boolean => v.c % 3 === 0;
const pegged = (v: SquadVariant): boolean => v.c === 4;
const parroted = (v: SquadVariant): boolean => v.a === 4 || (v.b === 4 && v.a === 1);
const spyglass = (v: SquadVariant, kit: SquadKit): boolean => v.c === 3 && v.a !== 4 && !kit.captain;

function pirateHead(v: SquadVariant, kit: SquadKit): SquadPart {
  const { part, put } = partOf('head');
  const skin = kit.skin, hair = kit.hair, dark = shade(hair, 0.78);
  // (His own beard may be the colour of his face: then it is darker.)
  const beard = far(hair, skin) < 60 ? shade(hair, 0.6) : hair, plait = mix(beard, WHITE, 0.16);
  fill(put, 0, 8, 0, 8, 0, 8, skin);
  // Long hair down his neck.
  fill(put, -1, 0, 0, 8, 0, 8, hair);
  for (const z of [0, 8]) fill(put, 0, 3, 1, 8, z, z, hair);
  for (let z = 0; z <= 8; z += 2) put(-1, 0, z, dark);
  // The eyes, one of them under a patch as often as not, or behind a spyglass.
  const patch = v.c % 2 === 0;
  each(1, (z, s) => {
    if (patch && s < 0) {
      for (let k = 0; k <= 2; k++) for (let y = 4; y <= 6; y++) if (!(y === 4 && k !== 1)) put(9, y, z + s * k, INK);
      put(8, 7, z, INK);
      return;
    }
    for (const y of [4, 5]) for (const k of [1, 2]) put(8, y, z + s * k, INK);
    put(8, 5, z + (s > 0 ? 1 : -2), WHITE);
    for (let k = 0; k <= 2; k++) put(8, 6, z + s * k, beard);
  });
  if (patch) { for (let z = 4; z <= 8; z++) put(9, 7, z, INK); }
  if (spyglass(v, kit)) {
    fill(put, 9, 10, 4, 6, 5, 7, GOLD_COIN); fill(put, 11, 12, 4, 6, 5, 7, LEATHER); fill(put, 13, 13, 4, 6, 5, 7, GOLD_COIN); put(14, 5, 6, 0x9fe8ff);
  }
  put(9, 3, 4, shade(skin, 0.88));
  // A gold ring in his left ear (the parrot is by the other).
  put(3, 3, -1, GOLD_COIN); put(3, 2, -1, GOLD_COIN); put(4, 2, -1, GOLD_COIN);
  // The beard.
  const kind = kit.captain ? 0 : v.b;
  const grin = (y: number, z0: number, z1: number) => { for (let z = z0; z <= z1; z++) put(8, y, z, z === z0 + 1 ? GOLD_COIN : WHITE); };
  if (kind === 0 || kind === 2) {
    // The great one: ear to ear, off the end of his chin.
    for (let y = 0; y <= 3; y++) for (let z = 0; z <= 8; z++) if (y < 3 || Math.abs(z - 4) > 2) put(8, y, z, beard);
    for (let y = 0; y <= 2; y++) for (let z = 1; z <= 7; z++) put(9, y, z, beard);
    fill(put, 10, 10, 0, 1, 2, 6, beard); for (const z of [3, 5]) put(10, 0, z, plait);
    fill(put, 9, 9, 2, 2, 3, 5, 0x7a1f2c); put(9, 2, 4, 0xfffaf0);
    for (const z of [2, 6]) { put(10, 2, z, beard); put(11, 0, z, kind === 2 ? 0xe8303a : GOLD_COIN); }
  } else if (kind === 1 || kind === 4) {
    // A moustache curled up at the ends, a tuft on his chin.
    fill(put, 9, 9, 2, 2, 1, 7, beard); each(4, (z) => { put(9, 3, z, beard); put(9, 4, z, beard); });
    fill(put, 9, 9, 0, 0, 3, 5, beard); put(10, 0, 4, beard);
    grin(1, 2, 6);
  } else {
    // Stubble, and a grin with a tooth of gold in it.
    for (let y = 0; y <= 2; y++) for (let z = 0; z <= 8; z++) if ((y + z) % 2) put(8, y, z, mix(skin, beard, 0.4));
    fill(put, 8, 8, 1, 1, 1, 7, INK); grin(2, 1, 7);
  }
  // What he has on his head.
  if (kit.captain) pirateHat(put, HAT_BLACK, kit, 2);
  else if (v.a === 1 || v.a === 3) scarf(put, v.a === 1 ? kit.shirt : 0xe8303a, v.a === 1 ? stripeSafeSecond(kit.shirt, kit.shirt2) : WHITE);
  else pirateHat(put, v.a === 0 ? HAT_BLACK : v.a === 4 ? HAT_BROWN : hatClub(kit), kit, v.a === 2 ? 1 : 0);
  return part;
}

/** The club's colour for a hat with a white skull on it: black when the club is all in white. */
const hatClub = (kit: SquadKit): number => [kit.shirt, kit.shirt2].find((c) => lightOf(c) < 170) ?? HAT_BLACK;

/** A hat with its brim turned up on three sides, a skull on the front of it. `size` 1 has a feather, 2 is the captain's. */
function pirateHat(put: Put, felt: number, kit: SquadKit, size: number): void {
  const big = size === 2, up = big ? 1 : 0, lite = mix(felt, WHITE, 0.14);
  // The brim: from the middle of his back out to two corners in front, turned up all round and edged with gold.
  const back = big ? -5 : -4, front = big ? 11 : 10, most = big ? 8 : 6;
  for (let x = back; x < front; x++) {
    const a = Math.min(most, Math.round(1 + ((x - back) / (front - back)) * most));
    fill(put, x, x, big ? 9 : 8, 10, 4 - a, 4 + a, felt);
    each(a, (z) => put(x, 10, z, GOLD_COIN));
  }
  // The crown of it, a band round it in the club's colour.
  for (let x = 0; x <= 7; x++) for (let z = 0; z <= 8; z++) if (Math.hypot(x - 3.5, z - 4) <= 3.7) { put(x, 12, z, lite); put(x, 11, z, kit.shirt === felt ? WHITE : kit.shirt); }
  // The great flap across the front, highest in the middle.
  for (let z = 4 - most; z <= 4 + most; z++) {
    const a = Math.abs(z - 4);
    const top = (a <= 2 ? 13 : a <= 4 ? 12 : 11) + up - (a > 6 ? 1 : 0);
    fill(put, front, front, 8, top - 1, z, z, felt);
    put(front, top, z, GOLD_COIN);
  }
  // The skull, a cell proud of it: friendly, two teeth.
  const X = front + 1, y0 = 8;
  fill(put, X, X, y0 + 1, y0 + 3 + up, 3 - up, 5 + up, WHITE); fill(put, X, X, y0, y0, 3, 5, WHITE); put(X, y0, 4, INK);
  put(X, y0 + 2, 3, INK); put(X, y0 + 2, 5, INK);
  each(4 + up, (z) => { put(X, y0, z, WHITE); put(X, y0 + 3, z, WHITE); });
  // The feather, lying back over it.
  if (size) {
    const f = far(kit.shirt, felt) > 120 ? kit.shirt : 0xfff4e0;
    for (const [x0, x1, y] of [[3, 8, 12], [-3, 3, 13]] as const) fill(put, x0, x1, y + up, y + up, 8, 9, f);
  }
}

/** A spotted scarf tied behind, two ends down his back. */
function scarf(put: Put, main: number, spot0: number): void {
  const spot = far(main, spot0) > 90 ? spot0 : WHITE;
  for (let y = 7; y <= 10; y++) for (let x = -1; x <= 9; x++) for (let z = -1; z <= 9; z++) {
    const ex = x === -1 || x === 9, ez = z === -1 || z === 9;
    if ((ex && ez) || (y === 10 && (ex || ez)) || (y === 7 && x === 9 && z % 2 === 0)) continue;
    put(x, y, z, y > 7 && (x + z * 2 + y * 3 + 40) % 5 === 0 ? spot : y === 7 ? shade(main, 0.82) : main);
  }
  fill(put, -3, -2, 6, 8, 3, 5, main);
  each(2, (z, s) => { fill(put, -3, -3, 3, 6, z, z, main); fill(put, -4, -4, 1, 4, z + s, z + s, shade(main, 0.86)); put(-4, 1, z + s, spot); });
}

function pirateTorso(v: SquadVariant, base: VoxelGrid, kit: SquadKit): SquadPart {
  const { part, put } = partOf('torso', base);
  // A broad belt with a gold buckle.
  for (let x = 0; x <= 4; x++) for (let z = 0; z <= 7; z++) if (x === 0 || x === 4 || z === 0 || z === 7) put(x, 1, z, LEATHER);
  fill(put, 5, 5, 0, 2, 3, 5, GOLD_COIN); put(5, 1, 4, LEATHER);
  if (parroted(v) && !kit.captain) {
    // The parrot, on his right shoulder and looking where he is going, a long tail down behind.
    const c = PARROTS[v.b % 3];
    fill(put, -2, 0, 7, 9, 9, 11, c.body);
    fill(put, -1, 1, 10, 11, 9, 11, c.body); put(0, 12, 10, c.wing);
    fill(put, 2, 2, 10, 11, 10, 10, 0x2b2c38);
    for (const z of [9, 11]) put(1, 11, z, WHITE);
    put(0, 8, 10, c.wing);
    fill(put, -2, 0, 8, 9, 12, 12, c.wing); fill(put, -2, -1, 7, 7, 12, 12, c.tip);
    fill(put, -3, -3, 4, 8, 10, 11, c.tail); fill(put, -3, -3, 4, 5, 10, 11, c.tip);
  }
  return part;
}

function pirateArm(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  if (side < 0 || !hooked(v)) return part;
  // The hook: a leather cup, and the steel curling forward out of it.
  const S = metal(0xe2e8f0);
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, LEATHER); put(x, 0, z, null); }
  for (const z of [0, 1]) put(1, 0, z, S);
  for (const [x, y] of [[1, -1], [1, -2], [2, -2], [3, -2], [3, -1], [3, 0]] as const) put(x, y, 1, S);
  return part;
}

function pirateLeg(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  const Z = legZ(side);
  if (side < 0 && pegged(v)) {
    // The peg: a wooden cup under the knee, and a stick.
    for (let y = 0; y <= 2; y++) for (let x = 0; x <= 2; x++) for (let z = 0; z <= 2; z++) put(x, y, z, null);
    fill(put, 0, 1, 2, 2, 0, 2, 0xa8743e); fill(put, 0, 1, 0, 1, 1, 1, 0xc98f52); fill(put, 0, 1, 0, 0, 1, 1, 0x5a3820);
    return part;
  }
  // Sea boots, turned over at the top, a buckle on each.
  for (let z = 0; z <= 2; z++) for (let x = 0; x <= 2; x++) { put(x, 0, z, x === 2 ? 0x543220 : LEATHER); if (x < 2) put(x, 1, z, LEATHER); }
  for (let z = 0; z <= 2; z++) { put(-1, 1, z, 0x8a5a36); put(2, 1, z, 0x8a5a36); }
  for (let x = 0; x <= 1; x++) put(x, 1, Z(3), 0x8a5a36);
  put(3, 0, 1, GOLD_COIN);
  return part;
}

// ------------------------------------------------------------------ panda

const FUR = 0xfaf7f0, PATCH = 0x2a2a34;
/** One of a side is red (his number ends in 9), one is asleep on his feet (in 3). */
const redPanda = (v: SquadVariant): boolean => v.a === 4 && v.c % 2 === 1;
const sleepy = (v: SquadVariant): boolean => v.a === 3 && v.c % 2 === 1;
const RUST = 0xe0662a, RUST_DARK = 0x6a2c1a, CREAM = 0xfff2dc;

function pandaHead(v: SquadVariant, kit: SquadKit, hatted: boolean): SquadPart {
  const { part, put, has } = partOf('head');
  const red = redPanda(v), nap = sleepy(v);
  const fur = red ? RUST : FUR, ear = red ? RUST : PATCH;
  // A great round head with cheeks on it.
  egg(put, 3.6, 5, 4, 5.3, 5.6, 6.4, fur);
  each(4, (z) => egg(put, 5, 3.2, z, 3.4, 2.7, 2.6, red ? CREAM : fur));
  // The ears.
  each(5, (z, s) => {
    egg(put, 2.6, 10.6, z, 1.7, 2.3, 2.3, ear);
    egg(put, 4.1, 10.4, z - s * 0.2, 0.9, 1.3, 1.3, red ? CREAM : 0x4a4a58);
    if (red) fill(put, 2, 3, 12, 12, z - 1, z + 1, CREAM);
  });
  const f = faceBrush(put, has);
  // The muzzle.
  egg(put, 8.4, 2.6, 4, 2.1, 1.9, 2.5, red ? CREAM : WHITE);
  // The patches, sloping down and out, an eye shining in each (or shut).
  each(2, (z, s) => {
    const patch = red ? RUST_DARK : PATCH;
    const at = (list: readonly (readonly [number, number])[], c: Cell) => { for (const [y, k] of list) f(y, z + s * k, c); };
    if (red) {
      at([[8, 0], [8, 1], [9, 0]], CREAM); at([[4, 2], [3, 2], [2, 3], [3, 3]], patch);
      if (!nap) at([[5, 0], [5, 1], [6, 0], [6, 1]], INK);
    } else at([[7, 0], [7, 1], [6, -1], [6, 0], [6, 1], [6, 2], [5, -1], [5, 0], [5, 1], [5, 2], [4, 0], [4, 1], [4, 2], [4, 3], [3, 1], [3, 2], [3, 3]], patch);
    if (nap) at([[5, -1], [4, 0], [4, 1], [5, 2]], WHITE);
    else if (red) at([[6, s > 0 ? 0 : 1]], WHITE);
    else { at([[6, 0], [6, 1], [5, 0], [5, 1]], WHITE); at([[5, 0], [5, 1], [6, s > 0 ? 1 : 0]], INK); }
    if (v.b % 2 && !nap) f(2, z + s * 3, 0xff9aa8);
  });
  fill(put, 10, 11, 3, 3, 3, 5, INK); put(10, 4, 4, INK);
  // What he is up to: bamboo across his mouth, a tongue out, a leaf on his head, or fast asleep.
  if (nap) {
    // A bubble at his nose and a nightcap in the club's colours, its end over his ear.
    egg(put, 12.3, 2.6, 5.4, 1.7, 1.7, 1.7, 0xbfeaff); put(13, 3, 5, WHITE);
    if (!hatted) {
      const cap = clubOn(kit, FUR), cuff = 0xfff4e0;
      for (let k = 0; k <= 4; k++) egg(put, 3 - k * 0.7, 10 + k, 4 + k * 0.7, 4.6 - k * 0.8, 0.9, 4.6 - k * 0.8, k === 0 ? cuff : k === 3 ? cuff : cap);
      fill(put, -2, 0, 12, 14, 7, 10, cap); fill(put, -2, 0, 10, 11, 9, 11, cap); egg(put, -1, 8.6, 11, 1.5, 1.5, 1.5, cuff);
    }
  } else if (red || v.a === 0 || v.a === 2) {
    for (let z = -4; z <= 12; z++) fill(put, 11, 11, 1, 2, z, z, (z + 40) % 4 === 0 ? 0x3f9a34 : 0x86d84a);
    each(7, (z, s) => { fill(put, 10, 12, 3, 3, z, z, 0x3cb043); put(11, 4, z, 0x5fd052); put(11, 4, z + s, 0x5fd052); put(11, 0, z, 0x3cb043); put(12, 1, z - s, 0x5fd052); });
  } else {
    fill(put, 10, 10, 1, 1, 3, 5, INK); fill(put, 11, 11, 0, 1, 4, 5, 0xff7f92);
    if (v.a === 4) {
      // Headphones in the club's colour, nodding along.
      const c = clubOn(kit, FUR, PATCH);
      for (let y = 6; y <= 12; y++) for (let z = -4; z <= 12; z++) {
        const q = Math.hypot((y - 5) / 6.1, (z - 4) / 7.1);
        if (q > 0.92 && q <= 1.06) put(5, y, z, c);
      }
      each(7, (z, s) => { fill(put, 3, 7, 3, 6, z, z, shade(c, 0.7)); fill(put, 4, 6, 3, 6, z + s, z + s, c); });
    } else if (!hatted) { fill(put, 3, 3, 11, 12, 4, 4, 0x3f9a34); each(1, (z, s) => { fill(put, 2, 4, 13, 13, z, z, 0x5fd052); fill(put, 3, 5, 13, 13, z + s, z + s, 0x3cb043); put(3, 14, z + s * 2, 0x5fd052); }); }
  }
  return part;
}

function pandaTorso(v: SquadVariant, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('torso', base);
  const red = redPanda(v);
  // The belly: his shirt round it, riding up off a strip of fur.
  const cell = (y: number, z: number): Cell => [base.get(4, y, z) & 0xffffff, base.fx(4, y, z)];
  for (let y = 2; y <= 4; y++) for (let z = 1; z <= 6; z++) put(5, y, z, cell(y, z));
  for (let y = 2; y <= 3; y++) for (let z = 2; z <= 5; z++) put(6, y, z, cell(y, z));
  for (let z = 2; z <= 5; z++) put(5, 1, z, red ? CREAM : FUR);
  if (red) {
    // A tail as long as he is, ringed.
    for (let k = 1; k <= 7; k++) {
      const w = k <= 1 || k >= 7 ? 0 : 1;
      fill(put, -k, -k, k > 4 ? 1 : 0, k > 4 ? 2 : 1, 3 - w, 4 + w, k === 7 ? RUST_DARK : k % 2 ? RUST : CREAM);
    }
  } else { fill(put, -1, -1, 0, 1, 3, 4, FUR); put(-2, 1, 3, FUR); put(-2, 1, 4, FUR); }
  return part;
}

function pandaArm(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  const c = redPanda(v) ? RUST_DARK : PATCH;
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, c); put(x, 0, z, c); }
  const Z = armZ(side);
  put(3, 0, Z(1), c); put(3, 1, Z(1), c); put(1, 0, Z(2), c); put(1, 1, Z(2), c);
  put(1, -1, 0, c); put(1, -1, 1, c); put(2, -1, 0, c); put(2, -1, 1, c);
  return part;
}

function pandaLeg(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  const c = redPanda(v) ? RUST_DARK : PATCH, Z = legZ(side);
  for (let z = 0; z <= 2; z++) for (let x = 0; x <= 3; x++) { put(x, 0, z, x === 3 && z === 1 ? 0xffa8b4 : c); if (x < 2) { put(x, 1, z, c); put(x, 3, z, c); } }
  for (let x = 0; x <= 2; x++) put(x, 0, Z(3), c);
  return part;
}

// ------------------------------------------------------------------ alien

/** Green, teal and violet, each in two shades. */
const SLIME = [0x4fd858, 0x24c8b4, 0xa768f2, 0x35c47c, 0x2ab4d8, 0xc65cf0] as const;
const TIPS = [0xfff04a, 0xff5cc8, 0x5cf4ff, 0xffa02e, 0xfff04a] as const;

function alienHead(v: SquadVariant, _kit: SquadKit, hatted: boolean): SquadPart {
  const { part, put, has } = partOf('head');
  const skin = SLIME[v.c], dark = shade(skin, 0.68), lite = mix(skin, WHITE, 0.3), tip: Cell = [TIPS[v.b], FX.lit];
  // A bulb: a narrow chin, a great swollen crown.
  const wide = [2.6, 3.2, 3.8, 4.5, 5.2, 5.8, 6.2, 6.4, 6.3, 5.8, 4.8, 3.2], deep = [2.6, 3.1, 3.6, 4, 4.5, 4.9, 5.1, 5.2, 5.1, 4.7, 3.9, 2.6];
  const spots = [[0, 9, 1.5, 1.9], [-1, 6, 6.5, 1.7], [4, 11, 5, 1.6], [2, 5, -1.5, 1.6], [2, 8, 10, 1.7], [-1, 3, 2.6, 1.2]] as const;
  for (let y = 0; y < wide.length; y++) for (let x = -2; x <= 9; x++) for (let z = -3; z <= 11; z++) {
    if (((x - 3.6) / deep[y]) ** 2 + ((z - 4) / wide[y]) ** 2 > 1) continue;
    put(x, y, z, spots.some(([sx, sy, sz, r]) => Math.hypot(x - sx, y - sy, z - sz) <= r) ? dark : y >= 10 ? lite : skin);
  }
  const f = faceBrush(put, has);
  /** An eyeball standing out of his face: white, a pupil, a glint. */
  const eye = (y: number, z: number, r: number, iris: number) => {
    let x = 0;
    for (let q = 12; q >= 0; q--) if (has(q, Math.round(y), Math.round(z))) { x = q; break; }
    egg(put, x, y, z, 1.5, r, r, WHITE);
    const p = Math.max(0, Math.round(r) - 1);
    for (let a = -p; a <= p; a++) for (let b = -p; b <= p; b++) if (p < 2 || Math.abs(a) + Math.abs(b) < 4) f(Math.round(y) + a, Math.round(z) + b, Math.max(Math.abs(a), Math.abs(b)) < Math.max(1, p) ? INK : iris);
    f(Math.round(y) + Math.max(1, p), Math.round(z) - Math.max(1, p) + (p > 1 ? 1 : 0), WHITE);
  };
  const iris = [0x3a7bff, 0xff7a2b, 0x8a3cf0, 0xffb01f, 0x2fb45a, 0xff4a7a][v.d];
  switch (v.a) {
    case 0: eye(6, 4, 3.3, iris); break; // one, enormous
    case 1: eye(5, 1.4, 1.9, iris); eye(5, 6.6, 1.9, iris); eye(8.4, 4, 1.9, iris); break; // three, in a triangle
    case 2: // two great black almonds
      each(2, (z, s) => { for (const [y, k] of [[4, 0], [5, 0], [5, 1], [5, -1], [6, 0], [6, 1], [6, 2], [7, 1], [7, 2], [7, 3], [6, 3], [8, 2], [8, 3], [5, 2], [4, 1]] as const) f(y, z + s * k, INK); for (const [y, k] of [[7, 1], [6, 0]] as const) f(y, z + s * k, WHITE); });
      break;
    case 3: // three in a row, all looking at different things
      eye(6, 0.4, 1.8, iris); eye(6, 7.6, 1.8, iris); eye(6.4, 4, 2.2, iris); break;
    default: // one big, one small
      eye(6.2, 1.6, 2.7, iris); eye(5.4, 7, 1.7, iris);
  }
  // The mouth.
  switch (v.b) {
    case 0: for (let z = 2; z <= 6; z++) f(1, z, INK); f(2, 1, INK); f(2, 7, INK); f(1, 3, WHITE); break;
    case 1: fill(put, 7, 7, 1, 2, 3, 5, 0x8a1f38); f(1, 4, 0xff7f92); break;
    case 2: for (let z = 2; z <= 6; z++) f(1, z, z % 2 ? WHITE : INK); break;
    case 3: for (let z = 2; z <= 6; z++) f(1, z, INK); f(0, 5, 0xff7f92); f(0, 4, 0xff7f92); break;
    default: f(1, 3, INK); f(1, 4, INK); f(1, 5, INK); f(2, 6, INK);
  }
  // Ears like little trumpets on some.
  if (v.b % 2) each(6, (z, s) => { fill(put, 3, 4, 4, 6, z, z, skin); fill(put, 3, 4, 4, 7, z + s, z + s, dark); put(5, 5, z + s, lite); });
  // The antennae, their ends alight.
  const ball = (x: number, y: number, z: number, r = 1.5) => egg(put, x, y, z, r, r, r, tip);
  const stalk = (list: readonly (readonly [number, number, number])[]) => { for (const [x, y, z] of list) { put(x, y, z, dark); put(x + 1, y, z, dark); } };
  if (hatted) return part;
  switch (v.b) {
    case 0: case 3: // two, leaning apart
      each(2, (z, s) => { stalk([[3, 11, z + s], [3, 12, z + s * 2]]); ball(3.5, 13.6, z + s * 3, 1.8); });
      break;
    case 1: // one, hung over his nose like a lantern
      stalk([[3, 12, 4], [3, 13, 4], [4, 14, 4], [6, 14, 4], [8, 14, 4]]); fill(put, 9, 9, 13, 14, 4, 4, dark); ball(10, 11.8, 4, 1.8);
      break;
    case 2: // three, in a row down his crown
      for (const [x, h] of [[7, 12], [3, 13], [-1, 12]] as const) { fill(put, x, x, 9, h, 4, 4, dark); ball(x, h + 1.4, 4, 1.5); }
      break;
    default: // his brain is showing, and two short ones out of it
      for (let x = -1; x <= 8; x++) for (let z = -1; z <= 9; z++) for (let y = 9; y <= 12; y++) {
        const q = Math.hypot((x - 3.6) / 4.9, (z - 4) / 5.6);
        if (q > (y === 12 ? 0.62 : y === 11 ? 0.88 : 1)) continue;
        put(x, y, z, z === 4 && y > 9 ? 0xd84a86 : y === 9 ? lite : (x + 2 * z + y * 3 + 40) % 5 === 0 ? 0xe45c98 : 0xff94c0);
      }
      each(3, (z, s) => { fill(put, 3, 3, 12, 13, z, z, dark); ball(3, 14.4, z + s * 0.6, 1.4); });
  }
  return part;
}

function alienTorso(v: SquadVariant, base: VoxelGrid, kit: SquadKit): SquadPart {
  const { part, put } = partOf('torso', base);
  if (!kit.keeper) return part;
  // Four more arms, painted across the front of his shirt, every hand open for the ball.
  const skin = SLIME[v.c], palm = mix(skin, WHITE, 0.45), dark = shade(skin, 0.68);
  for (const [y, s] of [[5, 1], [3, 1]] as const) for (const left of [true, false]) {
    const Z = (k: number) => (left ? k : 7 - k);
    put(5, y, Z(0), dark); put(5, y, Z(1), skin); put(5, y - (s > 0 ? 0 : 1), Z(2), palm); put(5, y + 1, Z(2), palm); put(6, y, Z(2), palm);
  }
  return part;
}

function alienArm(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  const skin = SLIME[v.c], lite = mix(skin, WHITE, 0.45), Z = armZ(side);
  // Three long fingers, a pale pad on the end of each.
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, skin); put(x, 0, z, skin); }
  for (const x of [0, 2]) { put(x, -1, Z(1), skin); put(x, -2, Z(1), lite); }
  put(3, 0, Z(1), skin); put(3, -1, Z(1), lite);
  return part;
}

function alienLeg(v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  const skin = SLIME[v.c], lite = mix(skin, WHITE, 0.45), Z = legZ(side);
  for (let z = 0; z <= 2; z++) for (let x = 0; x <= 2; x++) { put(x, 0, z, skin); if (x < 2) put(x, 3, z, skin); }
  for (const z of [0, 2]) put(3, 0, z, lite);
  put(2, 0, Z(3), lite); put(2, 0, Z(1), null);
  return part;
}

// ------------------------------------------------------------------ skeleton

const BONE_HEX = 0xfaf5de;
/**
 * At night the edges of his bones glow mint and the rest is plain bone under the floodlights: with all of it lit, on a real
 * phone his skull was one flat white shape (22 December 2026).
 */
const BONE: Cell = BONE_HEX;
const BONE_DIM: Cell = 0xc8c39e;
const LIT_BONE: Cell = [0xb4ecc4, FX.glow];
const SOCKET = 0x1c1a2a;

function skullHead(v: SquadVariant, kit: SquadKit, hatted: boolean): SquadPart {
  const { part, put, has } = partOf('head');
  const lo = hatted ? 0 : -1, hi = hatted ? 8 : 9, top = hatted ? 8 : 11;
  // The cranium, as round as it can be; cheekbones; a jaw set in under them.
  for (let y = 3; y <= top; y++) for (let x = lo; x <= 8; x++) for (let z = lo; z <= hi; z++) {
    const dx = Math.abs(x - (hatted ? 4 : 3.5)) / (hatted ? 4.7 : 5), dy = Math.max(0, y - 6) / (hatted ? 3.4 : 5.7), dz = Math.abs(z - 4) / (hatted ? 4.7 : 5.45);
    if (dx ** 3 + dy ** 3 + dz ** 3 > (hatted ? 1.4 : 1.22)) continue;
    const ez = z === lo || z === hi;
    // (Hollow at the temples: room for the arms of a pair of shades.)
    if (ez && ((y === 5 || y === 6) && x >= 4 || (y === 3 && x < 5))) continue;
    put(x, y, z, BONE);
  }
  fill(put, 1, 7, 0, 2, 1, 7, BONE);
  fill(put, 0, 1, 0, 2, 2, 6, BONE_DIM);
  // Every edge of it glows: what juts out two ways at once.
  const edges: [number, number, number][] = [];
  for (let x = lo; x <= 8; x++) for (let y = 3; y <= top; y++) for (let z = lo; z <= hi; z++) {
    if (!has(x, y, z)) continue;
    const bare = (has(x - 1, y, z) && has(x + 1, y, z) ? 0 : 1) + (has(x, y + 1, z) ? 0 : 1) + (has(x, y, z - 1) && has(x, y, z + 1) ? 0 : 1);
    if (bare > 1) edges.push([x, y, z]);
  }
  // And the seams of it, zigzag down the back and over the ears (what you see of him as he runs away).
  const zig = (k: number) => [0, 1, 0, -1][(k + 40) % 4];
  for (const [x, y, z] of edges) put(x, y, z, LIT_BONE);
  for (let y = 3; y < top; y++) for (let x = lo; x <= 8; x++) if (has(x, y, 4 + zig(y))) { put(x, y, 4 + zig(y), BONE_DIM); break; }
  for (let y = 7; y <= top; y++) for (const s of [-1, 1]) for (let z = s < 0 ? lo : hi; z !== 4; z -= s) if (has(3 + zig(y), y, z)) { put(3 + zig(y), y, z, BONE_DIM); break; }
  fill(put, 0, 0, 0, 0, 3, 5, LIT_BONE); fill(put, 0, 0, 2, 2, 3, 5, LIT_BONE);
  // Eyes: great round holes, a light in each of them.
  each(1, (z, s) => {
    const wink = v.c === 4 && s > 0;
    if (wink) { for (let k = 0; k <= 2; k++) put(8, k === 1 ? 6 : 5, z + s * k, SOCKET); return; }
    for (let k = 0; k <= 3; k++) for (let y = 4; y <= 7; y++) if (!((k === 0 || k === 3) && (y === 4 || y === 7))) put(8, y, z + s * k, SOCKET);
    const p: Cell = [[0xffffff, 0x7dffcf, 0xffe14a, 0xff86c0, 0xffffff, 0x7de0ff][v.c], FX.lit];
    put(8, 5, z + s, p); put(8, 6, z + s, p); if (v.c === 3) { put(8, 5, z + s * 2, p); put(8, 6, z + s * 2, p); }
  });
  // (No nose. A small heart of a hole where it was.)
  put(8, 4, 4, SOCKET);
  each(4, (z) => put(8, 3, z, [0xff8a9a, FX.glow]));
  // The teeth, a grin of them, one gold or one gone.
  for (let z = 1; z <= 7; z++) { put(8, 2, z, z % 2 ? LIT_BONE : SOCKET); put(8, 1, z, SOCKET); put(8, 0, z, z > 1 && z < 7 ? (z % 2 ? SOCKET : LIT_BONE) : null); }
  each(4, (z) => put(8, 2, z, SOCKET));
  if (v.b === 1) put(8, 2, 3, [0xffc23a, FX.lit]);
  if (v.b === 3) put(8, 2, 5, SOCKET);
  if (hatted) return part;
  // What he has dressed up in.
  switch (v.a) {
    case 0: { // a flower behind one ear
      const petal = [0xff5ca8, 0xffd23a, 0xff7a3a, 0xb07cff, 0xff5ca8, 0x4ac8ff][v.c], heart = petal === 0xffd23a ? 0xff7a3a : 0xffe14a;
      for (let x = 1; x <= 7; x++) for (let y = 5; y <= 11; y++) {
        const q = Math.hypot(x - 4, y - 8);
        const lobe = 2.7 + 0.9 * Math.cos(5 * Math.atan2(x - 4, y - 8));
        if (q <= lobe) { put(x, y, 10, petal); if (q <= 1.1) put(x, y, 11, heart); else if (q > 1.5) put(x, y, 11, petal); }
      }
      put(3, 4, 10, 0x3cb043); put(2, 4, 10, 0x3cb043); put(2, 4, 11, 0x5fd052);
      break;
    }
    case 1: { // a top hat, a band on it in the club's colour
      const felt = 0x30304a;
      for (let x = -2; x <= 10; x++) for (let z = -2; z <= 10; z++) {
        const q = Math.hypot(x - 4, z - 4);
        if (q <= 6.6) { if (q > 3 || !has(x, 11, z)) put(x, 11, z, felt); }
        if (q <= 4.3) for (let y = 12; y <= 15; y++) put(x, y, z, y === 12 ? clubOn(kit, felt) : y === 15 ? mix(felt, WHITE, 0.14) : felt);
      }
      break;
    }
    case 2: { // a bow tie bigger than his jaw
      const silk = clubOn(kit, BONE_HEX, SOCKET);
      fill(put, 9, 10, 0, 1, 3, 5, shade(silk, 0.8));
      each(2, (z, s) => { fill(put, 9, 10, 0, 1, z, z, silk); fill(put, 9, 10, 0, 2, Math.min(z + s, z + s * 3), Math.max(z + s, z + s * 3), silk); put(11, 1, z + s * 2, mix(silk, WHITE, 0.4)); });
      break;
    }
    case 3: { // a mohawk in the club's colour
      const dye = clubOn(kit, BONE_HEX);
      for (let x = -3; x <= 8; x++) {
        const h = [9, 12, 13, 14, 15, 15, 15, 15, 14, 14, 13, 12][x + 3];
        fill(put, x, x, x < -1 ? 6 : 10, h, 3, 5, x % 3 === 0 ? mix(dye, WHITE, 0.35) : dye);
      }
      break;
    }
    default: { // a party hat, a bobble on it
      const card = clubOn(kit, BONE_HEX), dot = 0xffe14a;
      for (let k = 0; k <= 3; k++) { const r = 4.2 - k * 1.05; for (let x = 0; x <= 8; x++) for (let z = 0; z <= 8; z++) if (Math.hypot(x - 4, z - 4) <= r) put(x, 11 + k, z, (x + z * 2 + k) % 4 === 0 ? dot : card); }
      egg(put, 4, 15, 4, 1.5, 1.2, 1.5, 0xff5ca8);
    }
  }
  return part;
}

function skullTorso(_v: SquadVariant, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('torso', base);
  // The breastbone and three pairs of ribs, painted over his shirt.
  fill(put, 5, 5, 2, 6, 3, 4, BONE_DIM);
  for (const [y, w] of [[6, 2], [4, 3], [2, 2]] as const) for (const s of [0, 1]) for (let k = 1; k <= w; k++) put(5, y, s ? 4 + k : 3 - k, LIT_BONE);
  return part;
}

function skullArm(_v: SquadVariant, side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('arm', base);
  const Z = armZ(side);
  // A bare bone of a forearm, and three fingers.
  for (let x = 0; x <= 2; x++) for (const z of [0, 1]) { put(x, 1, z, x === 1 ? LIT_BONE : null); put(x, 0, z, LIT_BONE); }
  for (const x of [0, 2]) put(x, -1, Z(1), LIT_BONE);
  put(3, 0, Z(1), LIT_BONE);
  return part;
}

function skullLeg(_v: SquadVariant, _side: -1 | 1, base: VoxelGrid): SquadPart {
  const { part, put } = partOf('leg', base);
  for (let z = 0; z <= 2; z++) {
    for (let x = 0; x <= 1; x++) { put(x, 3, z, z === 1 ? LIT_BONE : null); put(x, 1, z, z === 1 ? LIT_BONE : null); }
    for (let x = 0; x <= 2; x++) put(x, 0, z, x === 2 && z === 1 ? LIT_BONE : BONE);
  }
  put(2, 3, 1, LIT_BONE); put(3, 0, 0, LIT_BONE); put(3, 0, 2, LIT_BONE);
  return part;
}

// ------------------------------------------------------------------ the six

const HALO = ['halo'] as const;
const abc = (v: SquadVariant): string => `${v.a}${v.b}${v.c}`;

export const MORE: { readonly [k in MoreId]: Skin } = {
  squadknight: { key: abc, face: true, hats: HAT_RINGS, hide: (v) => plateOf(v).base, head: knightHead, torso: knightTorso, arm: knightArm, leg: knightLeg },
  squadninja: { key: (v) => `${v.a}${v.b % 3}`, face: true, hats: [], hide: clothOf, head: ninjaHead, torso: ninjaTorso, arm: ninjaArm, leg: ninjaLeg },
  squadpirate: { key: abc, face: true, hats: [], hide: (_v, kit) => kit.skin, head: pirateHead, torso: pirateTorso, arm: pirateArm, leg: pirateLeg },
  squadpanda: { key: abc, face: false, hats: HALO, hide: (v) => (redPanda(v) ? RUST_DARK : PATCH), head: pandaHead, torso: pandaTorso, arm: pandaArm, leg: pandaLeg },
  squadalien: { key: (v) => `${abc(v)}${v.d}`, face: false, hats: HALO, hide: (v) => SLIME[v.c], head: alienHead, torso: alienTorso, arm: alienArm, leg: alienLeg },
  squadskeleton: { key: abc, face: false, hats: 'all', hide: () => BONE_HEX, head: skullHead, torso: skullTorso, arm: skullArm, leg: skullLeg },
};

export function moreSkin(skin: SquadSkinId): skin is MoreId {
  return skin in MORE;
}
