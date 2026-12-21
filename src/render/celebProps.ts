import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ShopCelebrationId } from '../core/save';
import { clamp, wrapAngle } from '../core/math';
import { VU, charMaterial, kitFxMaterial, tickKitFx, type FootballerRig } from './characters';
import { SH, shapeGeometry, type ShapeId } from './fx/shapes';
import { BoxBuilder, VoxelGrid, meshVoxels } from './voxel';

/**
 * What the showpiece celebrations bring on with them (render/celebration.ts says who does what when): the jetpack, the
 * decks and speakers, the golden throne, the T Rex, and the smoke, confetti and rings of sound round them; and the
 * poses the footballers strike with them, set on their joints after the ordinary pose.
 *
 * Every prop is made by prepare(), hidden, before the match begins, so World.warmShaders draws it once then
 * (render/warm.ts) and nothing is built in the middle of a goal. They wear the footballers' own two materials, and the
 * smoke and the lights the very ones the goal explosions use: no shader here is new to the match.
 *
 * Sizes: the props a man touches are in his own model metres (he stands 1.65 tall) and scaled with him, so his hands
 * are where the handles are on every screen. Forward is +x, up +y, his left -z, as in characters.ts.
 */

/** A box of a prop: its middle, its size, its colour and (where it glows or glints) its kit material (characters.ts). */
type Box = readonly [x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, fx?: number];

const GOLD = 0xffbe22;
const GOLD_LIT = 0xffe07a;
const GOLD_DARK = 0xc98512;
const VELVET = 0xc4142c;
const WOOD = 0x7a4a24;
const INK = 0x20202a;
const STEEL = 0x5a5f70;
const PALE = 0xf4f1e6;
/** The kit materials used here: gold foil, always lit, flames. */
const FOIL = 1;
const LIT = 4;
const FLAME = 6;

/** The lights of the party, a colour a beam. */
export const PARTY = [0xff3d8a, 0x28c8ff, 0xffd23a, 0x5bf06a, 0xb06cff, 0xff8a2b] as const;

/** Boxes as one shape (the kit material's channel on it when any of them, or `fx`, asks for it). */
function boxes(list: readonly Box[], fx = list.some((b) => !!b[7])): THREE.BufferGeometry {
  const b = new BoxBuilder();
  for (const q of list) b.box(q[0], q[1], q[2], q[3], q[4], q[5], q[6]);
  const g = b.build();
  if (fx) {
    const a = new Float32Array(list.length * 24);
    list.forEach((q, i) => a.fill(q[7] ?? 0, i * 24, i * 24 + 24));
    g.setAttribute('aFx', new THREE.BufferAttribute(a, 1));
  }
  return g;
}

/** Each box and its twin on the other side (z mirrored). */
const pair = (list: readonly Box[]): Box[] => list.flatMap((q): Box[] => [q, [q[0], q[1], -q[2], q[3], q[4], q[5], q[6], q[7]]]);

/** A chunky round plate as rows of boxes: `r` its radius, `n` rows (odd), standing (facing +x) or lying (facing up). */
function plate(x: number, y: number, z: number, r: number, n: number, depth: number, color: number, lying = false, fx = 0): Box[] {
  const out: Box[] = [];
  const cell = (2 * r) / n;
  for (let i = 0; i < n; i++) {
    const v = (i - (n - 1) / 2) * cell;
    const w = 2 * Math.max(1, Math.round((Math.sqrt(Math.max(0, r * r - v * v)) / cell) * 2) / 2) * cell;
    out.push(lying ? [x + v, y, z, cell, depth, w, color, fx] : [x, y + v, z, depth, cell, w, color, fx]);
  }
  return out;
}

/** Letters a man reads from in front of the desk (3 x 5 pixels a letter), as lit boxes standing proud of x. */
const FONT: { readonly [c: string]: string } = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010', 9: '010101011001110',
};
function letters(word: string, x: number, y: number, px: number, color: number): Box[] {
  const w = [...word.toUpperCase()].filter((c) => FONT[c]).slice(0, 4);
  const out: Box[] = [];
  const cols = w.length * 4 - 1;
  w.forEach((c, i) => {
    for (let j = 0; j < 15; j++) {
      if (FONT[c][j] !== '1') continue;
      // (Read from in front, left to right is from his left to his right: +z to -z.)
      out.push([x, y + (2 - Math.floor(j / 3)) * px, ((cols - 1) / 2 - (i * 4 + (j % 3))) * px, 0.03, px, px, color, LIT]);
    }
  });
  return out;
}

const lum = (c: number): number => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;

// ------------------------------------------------------------------ smoke, confetti, rings

/** Bits alive at once, and rings. */
const BITS = 110;
const RINGS = 5;

/**
 * A few dozen unlit lumps drawn in one go: smoke, confetti, turf, or (the other one) flat rings of sound. Everything is
 * allocated when it is made; when it is full the oldest makes way.
 */
class Lumps {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private n = 0;
  private next = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  /** Fields a lump: place 0..2, speed 3..5, size 6..8, growth 9, age 10, life 11, turn 12..14, spin 15..17, pull 18, drag 19. */
  private static readonly F = 20;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number) {
    this.p = new Float32Array(cap * Lumps.F);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 1;
    for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, this.c.set(0xffffff));
    this.clear();
  }

  clear(): void {
    this.n = this.next = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  get live(): number {
    return this.n;
  }

  /** One more at (x, y, z), moving (vx, vy, vz), a cube `size` m across, for `life` s. Its row is returned, to be tuned with set(). */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: number): number {
    const i = this.n < this.cap ? this.n++ : (this.next = (this.next + 1) % this.cap);
    const p = this.p;
    const o = i * Lumps.F;
    p[o] = x; p[o + 1] = y; p[o + 2] = z;
    p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz;
    p[o + 6] = p[o + 7] = p[o + 8] = size;
    p[o + 9] = 0; p[o + 10] = 0; p[o + 11] = life;
    p[o + 12] = p[o + 13] = p[o + 14] = p[o + 15] = p[o + 16] = p[o + 17] = p[o + 18] = p[o + 19] = 0;
    this.mesh.setColorAt(i, this.c.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
    return i;
  }

  /** ...which way it lies and turns, how fast it grows (m/s), falls (m/s^2) and slows (1/s). */
  set(i: number, rx: number, ry: number, rz: number, spin: number, grow = 0, pull = 0, drag = 0): void {
    const p = this.p;
    const o = i * Lumps.F;
    p[o + 12] = rx; p[o + 13] = ry; p[o + 14] = rz;
    p[o + 15] = spin; p[o + 16] = spin * 0.7; p[o + 17] = -spin * 0.5;
    p[o + 9] = grow; p[o + 18] = pull; p[o + 19] = drag;
  }

  /** ...and a flat one (confetti, a clod): its thickness as a share of its size. */
  flat(i: number, k: number, w = 1): void {
    const o = i * Lumps.F;
    this.p[o + 7] *= k;
    this.p[o + 8] *= w;
  }

  update(dt: number): void {
    const p = this.p;
    const F = Lumps.F;
    for (let i = 0; i < this.n; i++) {
      const o = i * F;
      p[o + 10] += dt;
      if (p[o + 10] >= p[o + 11]) {
        // (Gone: the last one takes its place.)
        const last = --this.n;
        if (i !== last) {
          p.copyWithin(o, last * F, last * F + F);
          const col = this.mesh.instanceColor!.array as Float32Array;
          col.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.mesh.instanceColor!.needsUpdate = true;
        }
        i--;
        continue;
      }
      const k = Math.max(0, 1 - p[o + 19] * dt);
      p[o + 3] *= k;
      p[o + 5] *= k;
      p[o + 4] = p[o + 4] * k - p[o + 18] * dt;
      p[o] += p[o + 3] * dt;
      p[o + 1] += p[o + 4] * dt;
      p[o + 2] += p[o + 5] * dt;
      if (p[o + 18] > 0 && p[o + 1] < 0.03) {
        p[o + 1] = 0.03;
        p[o + 3] = p[o + 4] = p[o + 5] = p[o + 15] = p[o + 16] = p[o + 17] = 0;
        p[o + 12] = p[o + 14] = 0;
      }
      p[o + 12] += p[o + 15] * dt;
      p[o + 13] += p[o + 16] * dt;
      p[o + 14] += p[o + 17] * dt;
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (let i = 0; i < this.n; i++) {
      const o = i * F;
      const u = p[o + 10] / p[o + 11];
      // In over the first tenth, out over the last third.
      const k = Math.min(1, u * 10 + 0.35) * Math.min(1, (1 - u) * 3);
      const g = p[o + 9] * p[o + 10];
      this.e.set(p[o + 12], p[o + 13], p[o + 14]);
      this.q.setFromEuler(this.e);
      this.v.set(p[o], p[o + 1], p[o + 2]);
      this.s.set((p[o + 6] + g) * k, (p[o + 7] + (p[o + 7] === p[o + 6] ? g : 0)) * k, (p[o + 8] + g) * k);
      this.mesh.setMatrixAt(i, this.m4.compose(this.v, this.q, this.s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A thin hoop lying flat, 1 m across: twelve bars round a circle. */
function hoop(): THREE.BufferGeometry {
  const b = new BoxBuilder();
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.box(Math.cos(a) * 0.47, 0, Math.sin(a) * 0.47, 0.05, 0.05, 0.27, 0xffffff, { rotY: -a });
  }
  return b.build();
}

/** A beam of light: a square cone from its lamp (the origin) 1 m along +y, bright at the lamp and gone at its end. */
function beamCone(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const a = 0.018;
  const b = 0.105;
  const ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
  for (let i = 0; i < 4; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % 4];
    const o = pos.length / 3;
    pos.push(p[0] * a, 0, p[1] * a, q[0] * a, 0, q[1] * a, q[0] * b, 1, q[1] * b, p[0] * b, 1, p[1] * b);
    for (const k of [0.95, 0.95, 0, 0]) col.push(k, k, k);
    for (let j = 0; j < 4; j++) nor.push((p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------ the props

/** JETPACK: two tanks in the club's colours on his back, straps down his front, and the flames under it. */
export interface JetProps {
  pack: THREE.Mesh;
  flames: THREE.Mesh;
}

function jetGeometry(c1: number, c2: number): THREE.BufferGeometry {
  return boxes([
    ...pair([
      // A tank: its bell, body, two bands, shoulder and nose.
      [-0.34, -0.01, 0.15, 0.17, 0.1, 0.17, INK],
      [-0.34, 0.26, 0.15, 0.24, 0.44, 0.24, c1],
      [-0.34, 0.11, 0.15, 0.262, 0.05, 0.262, PALE],
      [-0.34, 0.4, 0.15, 0.262, 0.05, 0.262, GOLD],
      [-0.34, 0.52, 0.15, 0.17, 0.08, 0.17, c2],
      [-0.34, 0.6, 0.15, 0.08, 0.08, 0.08, VELVET],
      // A fin out to the side, and the strap down his chest.
      [-0.36, 0.09, 0.315, 0.14, 0.2, 0.05, VELVET],
      [0.205, 0.29, 0.17, 0.034, 0.46, 0.08, INK],
    ]),
    // The frame between them, against his shirt.
    [-0.215, 0.275, 0, 0.05, 0.39, 0.32, STEEL],
    // The buckle.
    [0.21, 0.2, 0, 0.03, 0.07, 0.26, INK],
    [0.222, 0.2, 0, 0.04, 0.12, 0.12, GOLD],
  ]);
}

/** One flame under each bell, hanging down from the origin: white hot, yellow, orange, a red tip. */
const flameGeometry = (): THREE.BufferGeometry => boxes(pair([
  [0, -0.05, 0.15, 0.15, 0.1, 0.15, 0xfff6c8, LIT],
  [0, -0.18, 0.15, 0.19, 0.16, 0.19, 0xffd23a, FLAME],
  [0, -0.34, 0.15, 0.14, 0.16, 0.14, 0xff8a1e, FLAME],
  [0, -0.48, 0.15, 0.08, 0.12, 0.08, 0xff4a1e, FLAME],
]));

/** DJ DROP: the desk he stands behind, its two platters, the speakers with their cones, his headphones and the lights. */
export interface DjProps {
  root: THREE.Group;
  desk: THREE.Mesh;
  platters: [THREE.Mesh, THREE.Mesh];
  speakers: THREE.Mesh;
  cones: THREE.Mesh;
  phones: THREE.Mesh;
  beams: THREE.InstancedMesh;
}
/** Where the platters sit on the desk (+-z), the speakers stand and their lamps are (model m from his feet). */
export const DJ = { deckX: 0.52, deckY: 0.6, deckZ: 0.42, spkZ: 1.52, spkX: -0.05, lampY: 1.62, lampZ: 0.17 } as const;
export const BEAMS = 6;

function deskGeometry(c1: number, c2: number, word: string): THREE.BufferGeometry {
  const lit = lum(c1) > 0.62 ? 0xff2f7e : 0xfff3b8;
  return boxes([
    [0.52, 0.26, 0, 0.44, 0.58, 1.62, INK],
    [0.52, 0.565, 0, 0.56, 0.05, 1.78, STEEL],
    // Its front in the club's colour, edged, the club's letters lit up on it.
    [0.75, 0.27, 0, 0.04, 0.44, 1.5, c1],
    [0.757, 0.515, 0, 0.05, 0.04, 1.6, GOLD],
    [0.757, 0.03, 0, 0.05, 0.04, 1.6, GOLD],
    ...letters(word, 0.78, 0.275, 0.064, lit),
    ...pair([
      [0.757, 0.27, 0.69, 0.046, 0.43, 0.1, c2],
      // A pad under each platter, its arm, and the faders by it.
      [0.52, 0.597, 0.42, 0.46, 0.016, 0.5, 0x3a3e4e],
      [0.7, 0.63, 0.63, 0.05, 0.05, 0.05, PALE],
      [0.62, 0.65, 0.61, 0.2, 0.02, 0.03, PALE],
    ]),
    // The mixer in the middle: its knobs lit.
    [0.52, 0.612, 0, 0.4, 0.045, 0.24, 0x14141c],
    ...[0, 1, 2, 3].flatMap((i): Box[] => [[0.4 + i * 0.08, 0.645, 0.055, 0.04, 0.03, 0.04, PARTY[i], LIT], [0.4 + i * 0.08, 0.645, -0.055, 0.04, 0.03, 0.04, PARTY[(i + 2) % 6], LIT]]),
  ]);
}

/** A record: black, a groove, the club's label and a white mark, so its turning shows. Lying at the origin. */
const platterGeometry = (c1: number): THREE.BufferGeometry => boxes([
  ...plate(0, 0.012, 0, 0.2, 7, 0.024, 0x16161c, true),
  ...plate(0, 0.02, 0, 0.13, 5, 0.022, 0x2e2e3a, true),
  ...plate(0, 0.027, 0, 0.07, 3, 0.022, c1, true),
  [0.12, 0.031, 0, 0.1, 0.012, 0.035, PALE],
]);

/** Both speakers, each a cabinet edged in the club's colour with a pair of lamps on top, standing on the origin's plane. */
function speakerGeometry(c1: number, c2: number): THREE.BufferGeometry {
  const z = DJ.spkZ;
  const x = DJ.spkX;
  return boxes(pair([
    [x, 0.7, z, 0.5, 1.4, 0.72, INK],
    [x + 0.24, 0.7, z + 0.325, 0.05, 1.3, 0.05, c1],
    [x + 0.24, 0.7, z - 0.325, 0.05, 1.3, 0.05, c1],
    [x + 0.24, 1.36, z, 0.054, 0.05, 0.74, c1],
    [x + 0.24, 0.04, z, 0.054, 0.05, 0.74, c1],
    [x + 0.24, 0.755, z, 0.046, 0.04, 0.6, c2],
    // The lamp bar, and a lamp either end of it.
    [x, 1.43, z, 0.16, 0.06, 0.56, STEEL],
    [x, 1.52, z + DJ.lampZ, 0.18, 0.13, 0.18, STEEL],
    [x, 1.52, z - DJ.lampZ, 0.18, 0.13, 0.18, STEEL],
    [x, 1.6, z + DJ.lampZ, 0.13, 0.05, 0.13, 0xfff6d8, LIT],
    [x, 1.6, z - DJ.lampZ, 0.13, 0.05, 0.13, 0xfff6d8, LIT],
  ]));
}

/** The cones of both speakers, standing on the cabinets' fronts: they jump out on the beat. */
function coneGeometry(c1: number): THREE.BufferGeometry {
  const f = DJ.spkX + 0.25;
  const cap = lum(c1) < 0.2 ? PALE : c1;
  return boxes(pair([
    ...plate(f + 0.015, 0.4, DJ.spkZ, 0.27, 7, 0.05, 0x3c4052),
    ...plate(f + 0.035, 0.4, DJ.spkZ, 0.19, 5, 0.05, 0x8c93a8),
    ...plate(f + 0.06, 0.4, DJ.spkZ, 0.09, 3, 0.06, cap),
    ...plate(f + 0.015, 1.05, DJ.spkZ, 0.21, 5, 0.05, 0x3c4052),
    ...plate(f + 0.035, 1.05, DJ.spkZ, 0.13, 3, 0.05, 0x8c93a8),
    ...plate(f + 0.06, 1.05, DJ.spkZ, 0.06, 1, 0.06, cap),
  ]));
}

/** His headphones, on the head's own space: a cup over each ear and the band over his hair. */
const phonesGeometry = (c1: number): THREE.BufferGeometry => boxes([
  ...pair([
    [0, 0.32, 0.465, 0.24, 0.3, 0.11, INK],
    [0, 0.32, 0.54, 0.17, 0.22, 0.05, lum(c1) < 0.2 ? GOLD : c1],
    [0, 0.6, 0.462, 0.1, 0.52, 0.06, STEEL],
  ]),
  [0, 0.882, 0, 0.12, 0.06, 0.99, INK],
]);

/** GOLDEN THRONE: the litter his mates carry (the throne on its platform, the rails their hands are on) and his crown. */
export interface ThroneProps {
  root: THREE.Group;
  litter: THREE.Mesh;
  crown: THREE.Mesh;
}
/** The carriers' marks under it (+-x, +-z), its seat, where he sits along it, and how high a rail is (model m). */
export const LITTER = { x: 0.62, z: 0.56, seat: 2.38, sitX: -0.1, rail: 1.2, half: 1.32 } as const;

function litterGeometry(c1: number, c2: number): THREE.BufferGeometry {
  const list: Box[] = [
    // The rails (a hand on each), capped in gold, and the posts up to the platform.
    ...pair([0.14, 0.98].flatMap((z): Box[] => [
      [0, LITTER.rail, z, 2.44, 0.09, 0.09, WOOD],
      [1.26, LITTER.rail, z, 0.1, 0.13, 0.13, GOLD, FOIL],
      [-1.26, LITTER.rail, z, 0.1, 0.13, 0.13, GOLD, FOIL],
      [1.1, 1.5, z, 0.08, 0.58, 0.08, GOLD_DARK, FOIL],
      [-1.1, 1.5, z, 0.08, 0.58, 0.08, GOLD_DARK, FOIL],
    ])),
    // The platform: gold round the edge, a carpet, a fringe hanging off both sides.
    [0, 1.84, 0, 2.4, 0.12, 2.16, WOOD],
    [0, 1.915, 0, 2.36, 0.03, 2.1, VELVET],
    [1.23, 1.85, 0, 0.08, 0.2, 2.34, GOLD, FOIL],
    [-1.23, 1.85, 0, 0.08, 0.2, 2.34, GOLD, FOIL],
    [0, 1.85, 1.12, 2.38, 0.2, 0.08, GOLD, FOIL],
    [0, 1.85, -1.12, 2.38, 0.2, 0.08, GOLD, FOIL],
    ...pair(Array.from({ length: 9 }, (_, i): Box => [-1.04 + i * 0.26, 1.7 - (i % 2) * 0.02, 1.12, 0.16, 0.12 + (i % 2) * 0.04, 0.05, i % 2 ? c2 : c1])),
    // The throne: the seat, a cushion, arms with a padded rest and a gold knob at the front of each.
    [-0.29, 2.09, 0, 0.66, 0.34, 0.72, GOLD, FOIL],
    [-0.26, 2.32, 0, 0.64, 0.12, 0.66, VELVET],
    ...pair([
      [-0.29, 2.24, 0.415, 0.62, 0.62, 0.11, GOLD, FOIL],
      [-0.31, 2.57, 0.415, 0.54, 0.05, 0.09, VELVET],
      [0.03, 2.59, 0.415, 0.14, 0.14, 0.15, GOLD_LIT, FOIL],
      [0.06, 1.995, 0.415, 0.12, 0.12, 0.14, GOLD_LIT, FOIL],
    ]),
    // Its back, tall enough to frame him, crowned, with a pillar and a jewel either side.
    [-0.72, 2.95, 0, 0.14, 2.05, 1.06, GOLD, FOIL],
    [-0.645, 3.05, 0, 0.03, 1.5, 0.84, VELVET],
    [-0.72, 4.02, 0, 0.13, 0.12, 0.78, GOLD_LIT, FOIL],
    [-0.72, 4.12, 0, 0.12, 0.1, 0.46, GOLD, FOIL],
    [-0.72, 4.24, 0, 0.11, 0.16, 0.18, 0xe5203c, LIT],
    ...pair([
      [-0.72, 3.0, 0.61, 0.18, 2.17, 0.16, GOLD_DARK, FOIL],
      [-0.72, 4.12, 0.61, 0.22, 0.1, 0.22, GOLD_LIT, FOIL],
      [-0.72, 4.24, 0.61, 0.15, 0.15, 0.15, 0x2fb4ff, LIT],
      [-0.638, 3.85, 0.3, 0.035, 0.06, 0.06, GOLD_LIT, FOIL],
    ]),
  ];
  return boxes(list);
}

/** His crown: a band of gold, a point at every corner and side, red velvet inside and a jewel on each face. */
const crownGeometry = (): THREE.BufferGeometry => {
  const r = 0.3;
  const list: Box[] = [
    [r, 0.09, 0, 0.07, 0.18, 0.67, GOLD, FOIL], [-r, 0.09, 0, 0.07, 0.18, 0.67, GOLD, FOIL],
    [0, 0.09, r, 0.53, 0.18, 0.07, GOLD, FOIL], [0, 0.09, -r, 0.53, 0.18, 0.07, GOLD, FOIL],
    [0, 0.07, 0, 0.53, 0.1, 0.53, VELVET],
  ];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) list.push([x * r, 0.26, z * r, 0.075, 0.16, 0.075, GOLD_LIT, FOIL], [x * r, 0.37, z * r, 0.05, 0.06, 0.05, PALE, FOIL]);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    list.push([x * r, 0.29, z * r, 0.075, 0.22, 0.075, GOLD_LIT, FOIL], [x * r, 0.44, z * r, 0.09, 0.09, 0.09, x ? 0xe5203c : 0x2fb4ff, LIT]);
    list.push([x * (r + 0.04), 0.09, z * (r + 0.04), 0.05, 0.09, 0.09, x ? 0x2fb4ff : 0xe5203c, LIT]);
  }
  return boxes(list);
};

/**
 * T REX RIDE: the goal explosion's own T Rex (render/fx/shapes.ts), with a body made to run and carry a man. One cell of
 * it is 1 in here and REX.v m in the match; the root stands on the grass under its hips.
 */
export interface RexProps {
  root: THREE.Group;
  /** Its hips: the body pitches here, and carries the head, arms and tail. */
  hips: THREE.Group;
  body: THREE.Mesh;
  arms: THREE.Mesh;
  head: THREE.Mesh;
  jaw: THREE.Mesh;
  tail: THREE.Mesh;
  legs: [THREE.Mesh, THREE.Mesh];
}
/** Its cell (m), how high its hips are, where its rider sits from them, and how far it reaches ahead and behind (cells). */
export const REX = { v: 0.15, hip: 9, seatX: 3.1, seatY: 6.55, neckX: 10.6, neckY: 6.8, nose: 23, rump: 20, side: 5 } as const;
const HIDE = { hide: 0xe0702c, lit: 0xf08a42, stripe: 0x9a3a18, belly: 0xffe2b0, tooth: 0xfffdf4, tack: 0x5a2f18 } as const;

/** One of the explosion's parts, turned to face +x, in cells (`cells`: its longest side), any extra boxes with it. */
function rexPart(id: ShapeId, cells: number, extra: readonly Box[] = []): THREE.BufferGeometry {
  const g = shapeGeometry(id).clone().rotateY(Math.PI / 2).scale(cells, cells, cells);
  if (!extra.length) return g;
  const e = boxes(extra, false);
  const out = mergeGeometries([g, e])!;
  g.dispose();
  e.dispose();
  return out;
}

function rexBodyGeometry(c1: number, c2: number): THREE.BufferGeometry {
  const g = new VoxelGrid(19, 15, 9);
  const inE = (x: number, y: number, z: number, cx: number, cy: number, rx: number, ry: number, rz: number): boolean =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - 4) / rz) ** 2 <= 1;
  for (let x = 0; x < 19; x++) for (let y = 0; y < 15; y++) for (let z = 0; z < 9; z++) {
    if (!(inE(x, y, z, 5, 4.6, 5.3, 4.9, 4.4) || inE(x, y, z, 10.8, 5.6, 4.9, 4.4, 3.9) || inE(x, y, z, 14.4, 8.8, 3.6, 4.2, 2.8))) continue;
    const across = Math.abs(z - 4);
    const under = y <= 2 || (x >= 11 && y - (x - 11) * 0.75 <= 2.4);
    let c: number = under && across <= 3 ? HIDE.belly : HIDE.hide;
    if (!under && x % 4 <= 1 && (y >= 7 || (y >= 5 && across >= 3))) c = HIDE.stripe;
    else if (!under && y >= 6) c = HIDE.lit;
    g.set(x, y, z, c);
  }
  const hide = meshVoxels(g, { scale: 1, pivot: [5.5, 5.1, 4.5], faceTint: true });
  // The saddle: a blanket in the club's colours over its back, a leather seat on it, and a bar to hold on to.
  const tack = boxes([
    [3.1, 5.28, 0, 5.2, 0.62, 5.7, c1],
    [3.1, 5.72, 0, 3.7, 0.55, 3.3, HIDE.tack],
    [3.1, 6.2, 0, 3.1, 0.6, 2.9, 0x7a4426],
    [0.95, 6.6, 0, 0.7, 1.9, 3.1, HIDE.tack],
    [0.95, 7.65, 0, 0.8, 0.3, 3.3, GOLD],
    [5.75, 7.3, 0, 0.55, 3.4, 0.6, HIDE.tack],
    [5.75, 9.1, 0, 0.6, 0.6, 2.7, GOLD],
    ...pair([
      [3.1, 3.95, 3.72, 5.1, 1.5, 1.95, c1],
      [3.1, 1.95, 4.78, 5, 3.3, 0.36, c1],
      [3.1, 0.2, 4.8, 5.3, 0.6, 0.5, GOLD],
      // A band of the second colour down the flap, and the girth under it.
      [3.1, 2.05, 4.84, 1.5, 2.9, 0.36, c2],
      [3.1, -2.1, 4.62, 0.9, 4.2, 0.3, HIDE.tack],
    ]),
  ], false);
  const out = mergeGeometries([hide, tack])!;
  hide.dispose();
  tack.dispose();
  return out;
}

/** Its two silly little arms, hung off the chest (the origin), two claws each. */
const rexArmsGeometry = (): THREE.BufferGeometry => boxes(pair([
  [0.6, -0.9, 3.5, 1.1, 2.2, 1.1, HIDE.hide],
  [1.7, -1.75, 3.5, 1.7, 0.95, 0.95, HIDE.lit],
  [2.9, -1.6, 3.24, 0.8, 0.4, 0.35, HIDE.tooth],
  [2.9, -1.95, 3.76, 0.8, 0.4, 0.35, HIDE.tooth],
]));

/** The bridle on its head: a band round the snout and a strap back past the eye, studded. */
const BRIDLE: readonly Box[] = [
  [9.2, 1.7, 0, 0.84, 0.5, 6.7, 0xc4142c],
  ...pair([
    [9.2, -0.5, 3.2, 0.9, 4.4, 0.4, 0xc4142c],
    [9.2, 0.1, 3.42, 1.4, 1.4, 0.4, GOLD],
    [3.9, 0.1, 4.2, 9.4, 0.8, 0.4, 0xc4142c],
  ]),
];

// ------------------------------------------------------------------ all of them

type Built = { jetpack?: JetProps; djdrop?: DjProps; throne?: ThroneProps; trexride?: RexProps };

/** Every prop of the showpieces, all under one group in the match's own space. */
export class CelebProps {
  readonly group = new THREE.Group();
  /** Smoke, confetti and clods, and rings of sound (made with the first prop). */
  bits: Lumps | null = null;
  rings: Lumps | null = null;
  /** The club's two colours and its letters: on the smoke, the saddle blanket, the desk. */
  c1 = 0xe5342f;
  c2 = 0xfbfbf4;
  word = '';
  /** Drawn on a see-through canvas (the SHOP's stage): the lights add to the page behind it and never darken it. */
  overPage = false;
  private built: Built = {};
  private solid: THREE.MeshBasicMaterial | null = null;
  private light: THREE.MeshBasicMaterial | null = null;
  private readonly own: THREE.BufferGeometry[] = [];
  /** What he wears (a pack, headphones, a crown), taken back off him when it ends. */
  private readonly worn: THREE.Object3D[] = [];

  constructor() {
    this.group.name = 'celebration props';
    // (The kit material on a plain mesh is a look of its own: here from the start, hidden, so it is drawn with the rest
    // before the match even when a showpiece is only picked half way through one.)
    const swatch = this.mesh(this.keep(boxes([[0, 0, 0, 0.1, 0.1, 0.1, GOLD, FOIL]])));
    swatch.visible = false;
    this.group.add(swatch);
  }

  /** The club's colours and letters (before anything is made). */
  dress(c1: number, c2: number, word: string): void {
    this.c1 = c1;
    this.c2 = c2;
    this.word = word;
  }

  private keep(g: THREE.BufferGeometry): THREE.BufferGeometry {
    this.own.push(g);
    return g;
  }

  private mesh(g: THREE.BufferGeometry): THREE.Mesh {
    const m = new THREE.Mesh(g, g.getAttribute('aFx') ? kitFxMaterial : charMaterial);
    m.castShadow = true;
    m.receiveShadow = false;
    return m;
  }

  /** Make what celebration `id` needs, hidden (a celebration with no props, or one already made: nothing to do). */
  prepare(id: string | undefined): void {
    if (id !== 'jetpack' && id !== 'djdrop' && id !== 'throne' && id !== 'trexride') return;
    if (this.built[id as ShopCelebrationId]) return;
    if (!this.bits) {
      // (The goal explosions' own two looks: render/fx/kit.ts.)
      this.solid = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
      this.light = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
      if (this.overPage) {
        this.light.blending = THREE.CustomBlending;
        this.light.blendSrc = THREE.SrcAlphaFactor;
        this.light.blendDst = THREE.OneFactor;
        this.light.blendSrcAlpha = THREE.ZeroFactor;
        this.light.blendDstAlpha = THREE.OneFactor;
      }
      this.bits = new Lumps(this.keep(boxes([[0, 0, 0, 1, 1, 1, 0xffffff]])), this.solid, BITS);
      this.rings = new Lumps(this.keep(hoop()), this.solid, RINGS);
      this.group.add(this.bits.mesh, this.rings.mesh);
    }
    const { c1, c2 } = this;
    const add = <T extends THREE.Object3D>(o: T): T => {
      o.visible = false;
      this.group.add(o);
      return o;
    };
    if (id === 'jetpack') {
      const pack = add(this.mesh(this.keep(jetGeometry(c1, c2))));
      const flames = this.mesh(this.keep(flameGeometry()));
      flames.castShadow = false;
      flames.position.set(-0.34, -0.05, 0);
      pack.add(flames);
      this.built.jetpack = { pack, flames };
    } else if (id === 'djdrop') {
      const root = add(new THREE.Group());
      const desk = this.mesh(this.keep(deskGeometry(c1, c2, this.word)));
      const pg = this.keep(platterGeometry(c1));
      const platters: [THREE.Mesh, THREE.Mesh] = [this.mesh(pg), this.mesh(pg)];
      platters.forEach((m, i) => m.position.set(DJ.deckX, DJ.deckY + 0.006, i ? DJ.deckZ : -DJ.deckZ));
      const speakers = this.mesh(this.keep(speakerGeometry(c1, c2)));
      const cones = this.mesh(this.keep(coneGeometry(c1)));
      const beams = new THREE.InstancedMesh(this.keep(beamCone()), this.light!, BEAMS);
      beams.frustumCulled = false;
      beams.renderOrder = 3;
      const c = new THREE.Color();
      for (let i = 0; i < BEAMS; i++) beams.setColorAt(i, c.set(PARTY[i]));
      beams.visible = false;
      root.add(desk, ...platters, speakers, cones, beams);
      const phones = add(this.mesh(this.keep(phonesGeometry(c1))));
      this.built.djdrop = { root, desk, platters, speakers, cones, phones, beams };
    } else if (id === 'throne') {
      const root = add(new THREE.Group());
      const litter = this.mesh(this.keep(litterGeometry(c1, c2)));
      root.add(litter);
      const crown = add(this.mesh(this.keep(crownGeometry())));
      this.built.throne = { root, litter, crown };
    } else {
      const root = add(new THREE.Group());
      const hips = new THREE.Group();
      hips.position.y = REX.hip;
      const body = this.mesh(this.keep(rexBodyGeometry(c1, c2)));
      const arms = this.mesh(this.keep(rexArmsGeometry()));
      arms.position.set(9.4, 0.4, 0);
      const head = this.mesh(this.keep(rexPart(SH.rexhead, 14, BRIDLE)));
      head.position.set(REX.neckX, REX.neckY, 0);
      const jaw = this.mesh(this.keep(rexPart(SH.rexjaw, 12)));
      jaw.position.set(0.4, -3, 0);
      head.add(jaw);
      const tail = this.mesh(this.keep(rexPart(SH.rextail, 18)));
      tail.position.set(-3.6, 0.3, 0);
      hips.add(body, arms, head, tail);
      const lg = this.keep(rexPart(SH.rexleg, 11));
      const legs: [THREE.Mesh, THREE.Mesh] = [this.mesh(lg), this.mesh(lg)];
      legs.forEach((m, i) => m.position.set(0, REX.hip, i ? 3.4 : -3.4));
      root.add(hips, ...legs);
      this.built.trexride = { root, hips, body, arms, head, jaw, tail, legs };
    }
  }

  get jet(): JetProps { return this.built.jetpack!; }
  get dj(): DjProps { return this.built.djdrop!; }
  get throne(): ThroneProps { return this.built.throne!; }
  get rex(): RexProps { return this.built.trexride!; }

  /** The party's lights: a beam out of each lamp and two off the desk, fanning up and over, a colour round every beat. */
  sweep(t: number, power: number, beat: number): void {
    const b = this.dj.beams;
    b.visible = power > 0;
    if (!b.visible) return;
    const len = 5.2 * (0.7 + 0.3 * power);
    for (let i = 0; i < BEAMS; i++) {
      const side = i % 2 ? 1 : -1;
      if (i < 4) this.v.set(DJ.spkX, DJ.lampY, side * (DJ.spkZ + (i < 2 ? DJ.lampZ : -DJ.lampZ)));
      else this.v.set(0.6, 0.62, side * 0.84);
      const a = side * (i < 2 ? 0.62 : i < 4 ? 0.2 : 0.42) + 0.5 * Math.sin(t * 3.4 + i * 1.7);
      const f = 0.3 * Math.sin(t * 2.3 + i);
      this.w.set(Math.sin(f), Math.cos(a) * Math.cos(f), Math.sin(a)).normalize();
      this.q.setFromUnitVectors(this.y, this.w);
      b.setMatrixAt(i, this.m4.compose(this.v, this.q, this.s.set(len * power, len, len * power)));
      if (beat !== this.beat) b.setColorAt(i, this.c.set(PARTY[(i + beat) % BEAMS]));
    }
    b.instanceMatrix.needsUpdate = true;
    if (beat !== this.beat && b.instanceColor) b.instanceColor.needsUpdate = true;
    this.beat = beat;
  }
  private beat = -1;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly y = new THREE.Vector3(0, 1, 0);
  private readonly c = new THREE.Color();

  /** Put on him what he wears for `id` (still hidden: the choreography shows it). */
  mount(id: string, j: FootballerRig): void {
    if (this.worn.length) return;
    if (id === 'jetpack') this.wear(this.jet.pack, j.torso);
    else if (id === 'djdrop') {
      this.wear(this.dj.phones, j.head);
      // (The band clears tall hair and a hat.)
      this.dj.phones.userData.k = Math.max(1, (topOf(j.head) + 0.04) / 0.85);
    } else if (id === 'throne') {
      this.wear(this.throne.crown, j.head);
      this.throne.crown.position.set(0, topOf(j.head) + 0.004, 0);
    }
  }

  private wear(o: THREE.Object3D, on: THREE.Object3D): void {
    on.add(o);
    this.worn.push(o);
  }

  /** Step the smoke, confetti and rings (and the gold's glint). */
  update(dt: number): void {
    tickKitFx();
    this.bits?.update(dt);
    this.rings?.update(dt);
  }

  /** Everything off the pitch at once: nothing of a showpiece is drawn after this. */
  hide(): void {
    for (const o of this.worn) this.group.add(o);
    this.worn.length = 0;
    for (const o of this.group.children) o.visible = false;
    if (this.built.djdrop) this.built.djdrop.beams.visible = false;
    this.bits?.clear();
    this.rings?.clear();
  }

  dispose(): void {
    this.hide();
    this.group.removeFromParent();
    for (const g of this.own) g.dispose();
    this.own.length = 0;
    this.bits?.mesh.dispose();
    this.rings?.mesh.dispose();
    this.built.djdrop?.beams.dispose();
    this.solid?.dispose();
    this.light?.dispose();
    this.built = {};
    this.bits = this.rings = null;
    this.solid = this.light = null;
    this.group.clear();
  }
}

/** The top of his hair (or his hat) in his head's own space. */
function topOf(head: THREE.Object3D): number {
  let top = 0.75;
  const see = (o: THREE.Object3D, k: number): void => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g?.getAttribute('position')) return;
    if (!g.boundingBox) g.computeBoundingBox();
    top = Math.max(top, g.boundingBox!.max.y * k + (o === head ? 0 : o.position.y));
  };
  see(head, 1);
  for (const c of head.children) if (c.visible) see(c, c.scale.y);
  return Math.min(top, 1.35);
}

// ------------------------------------------------------------------ the poses

/** What a man does with his joints in a showpiece, over his ordinary pose (0: just that). */
export const ACT = {
  none: 0, whistle: 1, leap: 2, ride: 3, rear: 4, whoop: 5, sit: 6, sitCheer: 7, carry: 8, scratch: 9, hush: 10, drop: 11,
  groove: 12, jump: 13, ignite: 14, fly: 15, flail: 16, hero: 17, point: 18, duck: 19, shield: 20, bow: 21, scatter: 22, beckon: 23,
} as const;
export type Act = (typeof ACT)[keyof typeof ACT];

/** The channels a pose sets: hips x y z, then hips, torso, head, left arm, right arm, left leg, right leg turns (x y z each). */
export const JOINT_N = 24;
const HIP_Y = 5 * VU;
const BP = 0, BR = 3, TR = 6, HR = 9, AL = 12, AR = 15, LL = 18, LR = 21;

export function readJoints(j: FootballerRig, out: Float32Array): void {
  out[0] = j.body.position.x; out[1] = j.body.position.y; out[2] = j.body.position.z;
  turn(j.body, out, BR); turn(j.torso, out, TR); turn(j.head, out, HR);
  turn(j.armL, out, AL); turn(j.armR, out, AR); turn(j.legL, out, LL); turn(j.legR, out, LR);
}
function turn(o: THREE.Object3D, out: Float32Array, i: number): void {
  out[i] = o.rotation.x; out[i + 1] = o.rotation.y; out[i + 2] = o.rotation.z;
}

export function writeJoints(j: FootballerRig, v: Float32Array): void {
  j.body.position.set(v[0], v[1], v[2]);
  j.body.rotation.set(v[BR], v[BR + 1], v[BR + 2]);
  j.torso.rotation.set(v[TR], v[TR + 1], v[TR + 2]);
  j.head.rotation.set(v[HR], v[HR + 1], v[HR + 2]);
  j.armL.rotation.set(v[AL], v[AL + 1], v[AL + 2]);
  j.armR.rotation.set(v[AR], v[AR + 1], v[AR + 2]);
  j.legL.rotation.set(v[LL], v[LL + 1], v[LL + 2]);
  j.legR.rotation.set(v[LR], v[LR + 1], v[LR + 2]);
}

/** `to` seen `k` of the way from `from` (angles the short way round), into `out`. */
export function mixJoints(out: Float32Array, from: Float32Array, to: Float32Array, k: number): void {
  for (let i = 0; i < JOINT_N; i++) out[i] = i < BR ? from[i] + (to[i] - from[i]) * k : from[i] + wrapAngle(to[i] - from[i]) * k;
}

/** The same pose struck the other way round, left for right (which way he looks and twists stays as it was asked for). */
export function flipJoints(p: Float32Array): void {
  p[BR] = -p[BR]; p[BR + 1] = -p[BR + 1]; p[TR] = -p[TR]; p[HR] = -p[HR];
  swap(p, AL, AR);
  swap(p, LL, LR);
}
function swap(p: Float32Array, l: number, r: number): void {
  for (let i = 0; i < 3; i++) {
    const a = p[l + i];
    p[l + i] = i < 2 ? -p[r + i] : p[r + i];
    p[r + i] = i < 2 ? -a : a;
  }
}

function set3(p: Float32Array, i: number, x: number, y: number, z: number): void {
  p[i] = x; p[i + 1] = y; p[i + 2] = z;
}

/**
 * Act `a` over the pose in `p` (his ordinary one: whatever the act does not say, his running legs for one, stays his).
 * `t` is the show's clock, `u` and `v` the act's own two numbers. A hanging arm is 0 and +z lifts it forward and up
 * (characters.ts iconic() has the rest of the axes).
 */
export function actPose(a: Act, p: Float32Array, t: number, u: number, v: number): void {
  switch (a) {
    case ACT.whistle:
      // Two fingers in his mouth, the other arm calling it over.
      set3(p, AR, -0.95, 0, 2.3);
      set3(p, AL, -0.75 + 0.3 * Math.sin(t * 15), 0, 2.45);
      set3(p, TR, 0, 0, 0.12);
      set3(p, HR, 0, 0, 0.12);
      break;
    case ACT.beckon:
      set3(p, AR, 0.5, 0, 1.9 + 0.5 * Math.sin(t * 14));
      set3(p, AL, 0.9, 0, 0.5);
      set3(p, HR, 0, u, 0.05);
      break;
    case ACT.leap: {
      // Up and over (u 0..1), arms flung wide and legs split. v: how far he turns over on the way.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, v * Math.PI * 2 * (0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1))));
      set3(p, TR, 0, 0, -0.2 * s);
      set3(p, HR, 0, 0, 0.1);
      set3(p, AL, -0.5 - 0.5 * s, 0, 2.5);
      set3(p, AR, 0.5 + 0.5 * s, 0, 2.5);
      set3(p, LL, 0.5 * s, 0, 0.9 * s);
      set3(p, LR, -0.5 * s, 0, -0.7 * s);
      break;
    }
    case ACT.ride:
    case ACT.rear:
    case ACT.whoop: {
      // Astride it, a hand on the bar and the other whirling over his head (ride); thrown back, his fist in the air
      // (rear); both arms up (whoop). u: how far his mount is pitched, v: the bounce of its stride (-1..1).
      const up = a === ACT.rear ? 1 : 0;
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, u);
      set3(p, TR, 0, 0, (a === ACT.ride ? 0.06 : 0) - u * (up ? 0.35 : 0.8) + v * 0.12);
      set3(p, HR, a === ACT.ride ? 0.1 * Math.sin(t * 9) : 0, 0, 0.06 - v * 0.1 + up * 0.14);
      set3(p, LL, 1.16, 0, 0.5);
      set3(p, LR, -1.16, 0, 0.5);
      if (a === ACT.whoop) set3(p, AL, -0.85 - 0.2 * Math.sin(t * 11), 0, 2.75);
      else set3(p, AL, 0, -0.62, 1.3 + u * 0.4);
      if (a === ACT.ride) set3(p, AR, 0.95 + 0.5 * Math.sin(t * 11), 0, 2.55 + 0.45 * Math.cos(t * 11));
      else set3(p, AR, 0.75 + 0.2 * Math.sin(t * 13), 0, 2.8);
      break;
    }
    case ACT.sit:
    case ACT.sitCheer: {
      // Sat on his throne, his legs out over the edge. A hand on its arm and a slow wave of the other (u: which way he
      // looks); or both arms up.
      const wave = Math.sin(t * 6.2);
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, 0.03);
      set3(p, TR, 0, u * 0.25, 0.02);
      set3(p, HR, 0.07 * wave, u, 0.04);
      set3(p, LL, 0.12, 0, 1.42);
      set3(p, LR, -0.12, 0, 1.42);
      if (a === ACT.sit) {
        set3(p, AL, 0.12, 0, 1.12);
        set3(p, AR, 0.95 + 0.42 * wave, 0, 2.6);
      } else {
        set3(p, AL, -0.85 - 0.2 * wave, 0, 2.8);
        set3(p, AR, 0.85 + 0.2 * wave, 0, 2.8);
      }
      break;
    }
    case ACT.carry:
      // Both hands on the rails over his head, his legs walking under him. u: how deep he dips.
      p[BP + 1] -= 0.2 * u;
      set3(p, TR, 0, 0, -0.04);
      set3(p, HR, 0, 0, 0.05);
      set3(p, AL, -0.12, 0, Math.PI - 0.12);
      set3(p, AR, 0.12, 0, Math.PI - 0.12);
      if (u > 0.05) {
        p[LL] += 0.45 * u; p[LL + 2] += 0.5 * u;
        p[LR] -= 0.45 * u; p[LR + 2] -= 0.4 * u;
      }
      break;
    case ACT.scratch:
      // One hand working the record (u -1..1), the other holding a headphone to his ear, nodding along (v).
      set3(p, BP, 0, HIP_Y - 0.03 * v, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0.12 * u, -0.12);
      set3(p, HR, -0.2, -0.1, 0.05 - 0.22 * v);
      set3(p, AL, 0.02, 0, 2.62);
      set3(p, AR, -0.02, 0.02 + 0.3 * u, 1.12 + 0.1 * u);
      break;
    case ACT.hush:
      // The beat of quiet before the drop: stock still, head down, one arm straight up.
      set3(p, BP, 0, HIP_Y - 0.07, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, -0.16);
      set3(p, HR, 0, 0, -0.3);
      set3(p, AL, 0, -0.05, 1.12);
      set3(p, AR, 0.62, 0, 3.0);
      set3(p, LL, 0.2, 0, 0.2);
      set3(p, LR, -0.2, 0, -0.1);
      break;
    case ACT.drop: {
      // Off the ground with it (u 0..1 through the beat): a hand to his ear, the other pumping, knees up.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, 0);
      set3(p, TR, 0, 0, -0.1 * s);
      set3(p, HR, -0.12, 0, 0.1 * s - 0.2 * (1 - s));
      set3(p, AL, 0.02, 0, 2.62);
      set3(p, AR, 0.45, 0, 1.9 + 1 * s);
      set3(p, LL, 0.4 * s, 0, 0.7 * s);
      set3(p, LR, -0.4 * s, 0, -0.5 * s);
      break;
    }
    case ACT.groove:
      // Feeling it build: lower and lower (u), a nod on every beat (v), arms pushing down. v < 0: stock still.
      set3(p, BP, 0, HIP_Y - 0.19 * u - 0.03 * Math.max(0, v), 0);
      set3(p, TR, 0, 0, -0.42 * u);
      set3(p, HR, 0, 0, 0.42 * u - 0.2 * Math.max(0, v));
      set3(p, AL, 0.55 * u + 0.1, 0, 0.75 + 0.25 * v);
      set3(p, AR, -0.55 * u - 0.1, 0, 0.75 + 0.25 * v);
      set3(p, LL, 0.32 * u, 0, 0.42 * u);
      set3(p, LR, -0.32 * u, 0, -0.3 * u);
      break;
    case ACT.jump: {
      // Up with everyone else (u 0..1 through the beat): arms thrown up, legs kicked apart.
      const s = Math.sin(Math.PI * clamp(u, 0, 1));
      set3(p, BP, 0, HIP_Y - 0.08 * (1 - s), 0);
      set3(p, TR, 0, 0, -0.2 * (1 - s));
      set3(p, HR, 0, 0, 0.18);
      set3(p, AL, -0.35 - 0.35 * s, 0, 1.7 + 1.1 * s);
      set3(p, AR, 0.35 + 0.35 * s, 0, 1.7 + 1.1 * s);
      set3(p, LL, 0.55 * s, 0, 0.35 * s);
      set3(p, LR, -0.55 * s, 0, -0.45 * s);
      break;
    }
    case ACT.ignite: {
      // Down on his haunches with the thing shaking on his back (u: how deep, v: how hard it shakes).
      const q = Math.sin(t * 58) * v;
      set3(p, BP, 0.012 * q, HIP_Y - 0.2 * u, 0.012 * q);
      set3(p, BR, 0.03 * q, 0, 0);
      set3(p, TR, 0, 0, -0.45 * u);
      set3(p, HR, 0, 0.05 * q, 0.5 * u);
      set3(p, AL, 0.75 * u, 0, -0.75 * u);
      set3(p, AR, -0.75 * u, 0, -0.75 * u);
      set3(p, LL, 0.34 * u, 0, 0.45 * u);
      set3(p, LR, -0.34 * u, 0, -0.32 * u);
      break;
    }
    case ACT.fly:
      // Flat out behind one fist, his whole body along the way he is going (u: the turn of it), feet together.
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0, 0, u);
      set3(p, TR, 0, 0, 0);
      set3(p, HR, 0, 0, 0.3);
      set3(p, AL, 0.5, 0, -0.35);
      set3(p, AR, 0.3, 0, 3.0);
      set3(p, LL, 0.06, 0, -0.2 + 0.16 * Math.sin(t * 24));
      set3(p, LR, -0.06, 0, -0.2 - 0.16 * Math.sin(t * 24));
      break;
    case ACT.flail: {
      // It coughs: arms windmilling, legs running on nothing, tipping every way (u: how far over he goes).
      set3(p, BP, 0, HIP_Y, 0);
      set3(p, BR, 0.5 * u * Math.sin(t * 9.5), 0, 0.42 * u * Math.sin(t * 7.3 + 1));
      set3(p, TR, 0, 0, 0.1);
      set3(p, HR, 0.2 * u * Math.sin(t * 8), 0, 0.15);
      set3(p, AL, 0.4 * Math.sin(t * 19) - 0.2, 0, 1.7 + 1.2 * Math.sin(t * 19 + 1.2));
      set3(p, AR, -0.4 * Math.sin(t * 19) + 0.2, 0, 1.7 - 1.2 * Math.sin(t * 19 + 1.2));
      set3(p, LL, 0.15, 0, 0.9 * Math.sin(t * 21));
      set3(p, LR, -0.15, 0, -0.9 * Math.sin(t * 21));
      break;
    }
    case ACT.hero: {
      // Down on one knee, a fist on the grass and his head bowed (u 0), then the head comes up and the fist with it (1).
      set3(p, BP, 0, HIP_Y - 0.185, 0);
      set3(p, BR, 0, 0, -0.1);
      set3(p, LR, -0.22, 0, 1.3);
      set3(p, LL, 0.16, 0, -1.3);
      set3(p, TR, 0, 0, -0.62 + 0.66 * u);
      set3(p, HR, 0, 0, -0.35 + 0.5 * u);
      set3(p, AR, 0.1 + 0.75 * u, 0, 0.72 + 2.15 * u + 0.14 * u * Math.sin(t * 12));
      set3(p, AL, 1.05 - 0.55 * u, 0, -0.7 + 0.6 * u);
      break;
    }
    case ACT.point:
      // Pointing at him up there, following him round (u: how high he is, rad), the other hand to his head.
      set3(p, TR, 0, 0, 0.12 * u);
      set3(p, HR, 0, 0, clamp(u * 0.75, -0.3, 0.7));
      set3(p, AR, 0.5, 0, Math.PI / 2 + clamp(u, -0.4, 1.2));
      set3(p, AL, -0.35, 0, 2.2);
      break;
    case ACT.duck: {
      // Down, hands over his head, as he comes over (u: how deep).
      p[BP + 1] -= 0.2 * u;
      set3(p, TR, 0, 0, -0.75 * u);
      set3(p, HR, 0, 0, -0.1 * u);
      set3(p, AL, 0.18, 0, 2.7 * u);
      set3(p, AR, -0.18, 0, 2.7 * u);
      p[LL] += 0.4 * u; p[LL + 2] += 0.5 * u;
      p[LR] -= 0.4 * u; p[LR + 2] -= 0.35 * u;
      break;
    }
    case ACT.shield:
      // An arm across his face against the blast, leaning away from it.
      set3(p, TR, 0, 0, 0.3 * u);
      set3(p, HR, 0, 0, -0.1);
      set3(p, AR, 0, 0.75, 1.75);
      set3(p, AL, 0.7, 0, -0.2);
      p[LL + 2] += 0.35 * u; p[LR + 2] -= 0.35 * u;
      break;
    case ACT.bow: {
      // All hail: arms up, then right down to the grass, and again.
      const k = 0.5 - 0.5 * Math.cos(t * 5.4 + u);
      p[BP + 1] -= 0.04 * k;
      set3(p, TR, 0, 0, 0.12 - 1.15 * k);
      set3(p, HR, 0, 0, 0.1 - 0.1 * k);
      set3(p, AL, -0.45, 0, 2.85 - 0.5 * k);
      set3(p, AR, 0.45, 0, 2.85 - 0.5 * k);
      p[LL + 2] += 0.12 * k; p[LR + 2] -= 0.12 * k;
      break;
    }
    case ACT.scatter:
      // Get out of the way: arms waving over his head as he goes.
      set3(p, AL, -0.5 - 0.45 * Math.sin(t * 17), 0, 2.7);
      set3(p, AR, 0.5 - 0.45 * Math.sin(t * 17), 0, 2.7);
      set3(p, HR, 0, u, 0.1);
      break;
    default:
      break;
  }
}
