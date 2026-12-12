import * as THREE from 'three';
import { clamp } from '../core/math';
import { CHAR_SCALE, HEAD_VOXELS, VU, headGrid } from './characters';
import type { VoxelGrid } from './voxel';

/**
 * THE CROWD'S PEOPLE: every fan is built to the same proportions as a footballer. The head is the
 * player's own head grid (render/characters.ts headGrid: the same eyes with their white glint, nose, ears, mouth, hair
 * styles and beards), greedily meshed so thousands of them stay cheap, and recoloured per fan (skin, hair, a cap or a
 * beanie in the club's colours). The body is the player's proportions: legs, a shirt or a jacket over it, arms with hands,
 * a scarf; some sit on a seat and get up when it matters.
 *
 * Each fan has a way of supporting (the pose): arms up at the big moments, a clapper, a pointer, a scarf held out; every
 * one bobs at its own speed and phase, turns its head to follow the ball, opens its mouth to roar at a goal and puts its
 * hands up to its head when a chance goes begging. In a big match a home section holds up cards: the club's crest.
 *
 * The stand spacing allows for wider shoulders and an animated crowd at the larger scale.
 */

/** Standing spectator scale relative to the base player model. */
export const FAN_SCALE = 0.84;
/** One fan voxel, metres. */
export const FAN_U = VU * CHAR_SCALE * FAN_SCALE;
/** The width of a place in the stands, including room for animated shoulders and arms. */
export const FAN_SEAT_PITCH = 1.18;

/**
 * How full the stands look (share of seats taken) for a match's attendance times its ground's fill (stadiumFill):
 * a Sunday-league park about 4 in 10, the bottom divisions half to two thirds, the top flight and the big matches
 * (cup finals, PLAY NOW) all but sold out.
 */
export function crowdFill(attendance: number): number {
  const a = clamp(attendance, 0, 1);
  return clamp(1 - 0.75 * Math.pow(1 - a, 1.25), 0, 1);
}

/** Fans drawn per graphics quality. */
export const CROWD_DENSITY = { high: 1, medium: 0.8, low: 0.35 } as const;
export type CrowdQuality = keyof typeof CROWD_DENSITY;
/** At most this many fans per graphics quality (a full top-flight bowl seats about 4,300 at FAN_SEAT_PITCH). */
export const CROWD_MAX = { high: 6000, medium: 3000, low: 1500 } as const;
/** Fans drawn in full (modelled head, hands, seat) near the camera, per quality; the rest are the far crowd. */
export const CROWD_NEAR = { high: 320, medium: 140, low: 0 } as const;
/** How near (m) to the camera a fan must be to be drawn in full. */
export const CROWD_NEAR_R = 26;

/** Ways of supporting (the aPose attribute). */
export const FAN_POSE = { cheer: 0, clap: 1, point: 2, scarf: 3 } as const;

/** The head variants: a player's hair style and beard (characters.ts), or short hair under a cap or a beanie. */
export const FAN_HEADS: readonly { hair: number; beard: number; hat?: 'cap' | 'beanie'; weight: number }[] = [
  { hair: 0, beard: 0, weight: 16 }, // short
  { hair: 1, beard: 0, weight: 10 }, // buzz
  { hair: 2, beard: 0, weight: 3 }, // mohawk
  { hair: 3, beard: 0, weight: 7 }, // afro
  { hair: 4, beard: 0, weight: 9 }, // long
  { hair: 5, beard: 1, weight: 6 }, // bald, stubble
  { hair: 6, beard: 0, weight: 2 }, // spiky (its spikes are many faces: rarer)
  { hair: 7, beard: 0, weight: 5 }, // bun
  { hair: 0, beard: 2, weight: 8 }, // short, full beard
  { hair: 1, beard: 0, hat: 'cap', weight: 14 },
  { hair: 0, beard: 0, hat: 'beanie', weight: 12 },
];

// Part codes (aPart). Colours come from the fan's attributes; the vertex colour carries the shading.
const P_SHIRT = 0; // shirt, or the jacket over it (torso and sleeves)
const P_SKIN = 1;
const P_HAIR = 2;
const P_LEGS = 3;
const P_FIXED = 4; // its own colour (eyes, eye whites, a headband): the vertex colour is the colour
const P_COLLAR = 5; // the club shirt at the jacket's open neck
const P_CLUB = 6; // scarf and hat: the club colour
const P_WHITE = 7; // scarf bands, the beanie's turn-up
const P_SEAT = 8;
const P_MOUTH = 9; // opens (dark) when he roars
const P_SHOE = 10;

// Moving pieces (aMove): 1 left arm, 2 right arm, 3 thighs, 4 shins.
// Shown only for some fans (aShow bits): 1 a seat (sitters), 2 a scarf worn, 4 a scarf held out.

/** Shoulder pivot (voxels): the arms hang a little clear of the torso so they never cut the head or ears going up. */
const PIVOT_X = 5.6;
const PIVOT_Y = 11.5;
/** A sitter sits this much lower (voxels) and a stander who has a seat stands this far forward of it. */
const SIT_DROP = 3;
const STAND_FWD = 2;

type V3 = readonly [number, number, number];

class FanBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  part: number[] = [];
  move: number[] = [];
  show: number[] = [];
  idx: number[] = [];

  /** One face: corner p, edges a then b (counter-clockwise seen from outside), normal n, in voxels; colour rgb (linear). */
  quad(p: V3, a: V3, b: V3, n: V3, code: number, rgb: V3, move = 0, show = 0, unit = FAN_U): void {
    const base = this.pos.length / 3;
    // Baked voxel shading: tops brightest, the face to the pitch next, sides, back, undersides.
    const s = n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.62 : n[2] > 0.5 ? 0.95 : n[2] < -0.5 ? 0.78 : 0.85;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      this.pos.push((p[0] + a[0] * u + b[0] * v) * unit, (p[1] + a[1] * u + b[1] * v) * unit, (p[2] + a[2] * u + b[2] * v) * unit);
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(rgb[0] * s, rgb[1] * s, rgb[2] * s);
      this.part.push(code);
      this.move.push(move);
      this.show.push(show);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A box (voxels) with only the faces named: F front (+z, to the pitch), B back, L, R, T top, D underside. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: string, code: number, move = 0, show = 0, k = 1): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const c: V3 = [k, k, k];
    if (faces.includes('F')) this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], code, c, move, show);
    if (faces.includes('B')) this.quad([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], code, c, move, show);
    if (faces.includes('R')) this.quad([x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], code, c, move, show);
    if (faces.includes('L')) this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], code, c, move, show);
    if (faces.includes('T')) this.quad([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], code, c, move, show);
    if (faces.includes('D')) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], code, c, move, show);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    // (Part, moving piece, shown-for bits in one attribute: a fan uses 13 of WebGL's 16 attribute slots.)
    const bits: number[] = [];
    for (let i = 0; i < this.part.length; i++) bits.push(this.part[i], this.move[i], this.show[i]);
    g.setAttribute('aBits', new THREE.Float32BufferAttribute(bits, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * A fan's body, feet at the origin, facing +z: the player's proportions (legs 5, torso 7, arms 5 with 2-voxel hands),
 * a jacket's open collar, a scarf worn (and one held out between the hands), and the seat a sitter sits on.
 */
export function fanBodyGeometry(full: boolean): THREE.BufferGeometry {
  const b = new FanBuilder();
  // Separate legs and shoes give standing supporters the same silhouette as players.
  // Keep the cheaper combined legs in the low quality crowd.
  if (full) {
    for (const side of [-1, 1]) {
      const x = side * 1.9;
      b.box(x - 1.45, 0, -1.5, x + 1.45, 0.9, 1.8, 'FBLRT', P_SHOE, 4);
      b.box(x - 1.35, 0.9, -1, x + 1.35, 2, 1.05, 'FBLR', P_LEGS, 4);
      b.box(x - 1.45, 2, -1, x + 1.45, 5, 1.05, 'FBLR', P_LEGS, 3);
    }
  } else {
    b.box(-3.3, 0, -1, 3.3, 2, 1, 'FBLR', P_LEGS, 4);
    b.box(-3.5, 2, -1, 3.5, 5, 1, 'FBLRT', P_LEGS, 3);
  }
  // Torso: its front cut round the open collar (a jacket shows the club shirt at the neck).
  const tw = 4.25;
  b.box(-tw, 5, -2.5, tw, 12, 2.5, 'BLR', P_SHIRT);
  const front = (x0: number, x1: number, y0: number, y1: number, code: number) =>
    b.quad([x0, y0, 2.5], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, 1], code, [1, 1, 1]);
  front(-tw, tw, 5, 10, P_SHIRT);
  front(-tw, -1.5, 10, 12, P_SHIRT);
  front(-1.5, 1.5, 10, 12, P_COLLAR);
  front(1.5, tw, 10, 12, P_SHIRT);
  for (const [s, mv] of [[-1, 1], [1, 2]] as const) {
    const x0 = Math.min(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    const x1 = Math.max(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    if (full) {
      b.box(x0, 8.5, -1.5, x1, PIVOT_Y, 1.5, 'FBLRT', P_SHIRT, mv);
      b.box(x0, 6.5, -1.5, x1, 8.5, 1.5, 'FBLRD', P_SKIN, mv);
    } else b.box(x0, 6.5, -1.5, x1, PIVOT_Y, 1.5, 'FBLRTD', P_SHIRT, mv);
  }
  if (full) {
    // A scarf worn: round the neck (under the head) and one end down the chest, white-tipped.
    b.box(-4.45, 11, -2.75, 4.45, 12, 2.75, 'FBLR', P_CLUB, 0, 2);
    b.box(1.2, 8, 2.5, 2.6, 11, 2.85, 'FLR', P_CLUB, 0, 2);
    b.box(1.2, 7, 2.5, 2.6, 8, 2.85, 'FLRD', P_WHITE, 0, 2);
    // A scarf held out in front of the chest, between the fists: club colour and white bands.
    const xs = [-6.2, -2, 2, 6.2];
    for (let i = 0; i < 3; i++) {
      const faces = `FBTD${i === 0 ? 'L' : ''}${i === 2 ? 'R' : ''}`;
      b.box(xs[i], 10.3, 4.6, xs[i + 1], 11.4, 5.3, faces, i % 2 ? P_WHITE : P_CLUB, 0, 4);
    }
    // A seat (sitters): the pan under him and a back behind him, in the stand's colour.
    b.box(-4, 0, -2.8, 4, 1, 0.8, 'FLRT', P_SEAT, 0, 1);
    b.box(-4, 1, -3.6, 4, 6, -2.8, 'FBLRT', P_SEAT, 0, 1);
  }
  return b.build();
}

// Marker colours the head grid is painted with, so each voxel can be told apart (and shaded) after meshing.
const SKIN_MARK = 0xc86432;
const HAIR_MARK = 0x3264c8;
const HAT_MARK = 0x64c832;
const WHITE_MARK = 0xf6f4ec;

/** Classify a grid colour: a marker times a shade factor (characters.ts shade), or a colour of its own. */
function classify(hex: number): { part: number; k: number; rgb: V3 } {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const bl = hex & 255;
  const near = (a: number, b: number) => Math.abs(a - b) <= 3;
  const lin = (k: number) => Math.pow(k, 2.2);
  if (r > bl && near(g * 2, r) && near(bl * 2, g)) {
    const k = r / 200;
    return { part: k < 0.8 ? P_MOUTH : P_SKIN, k: lin(k), rgb: [lin(k), lin(k), lin(k)] };
  }
  if (bl > r && near(r * 2, g) && near(g * 2, bl)) return { part: P_HAIR, k: lin(bl / 200), rgb: [lin(bl / 200), lin(bl / 200), lin(bl / 200)] };
  if (g > r && near(r * 2, g) && near(bl * 2, r)) return { part: P_CLUB, k: lin(g / 200), rgb: [lin(g / 200), lin(g / 200), lin(g / 200)] };
  if (hex === WHITE_MARK) return { part: P_WHITE, k: 1, rgb: [1, 1, 1] };
  const c = new THREE.Color(hex);
  return { part: P_FIXED, k: 1, rgb: [c.r, c.g, c.b] };
}

/**
 * Greedy-mesh a head grid: every exposed face, merged into the largest rectangles of one colour (a player's head is
 * hundreds of voxel faces; a fan's is a few dozen quads). No undersides (nobody looks up at a fan's chin), the face
 * turned from +x to +z, the neck at 12 voxels.
 */
function meshHead(g: VoxelGrid, b: FanBuilder): void {
  const n = [g.nx, g.ny, g.nz];
  const piv = [HEAD_VOXELS / 2 + 2, -12, HEAD_VOXELS / 2 + 2];
  const toFan = (p: number[]): V3 => [-(p[2] - piv[2]), p[1] - piv[1], p[0] - piv[0]];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    for (const s of [1, -1]) {
      if (d === 1 && s < 0) continue;
      const mask = new Int32Array(n[u] * n[v]);
      for (let x = 0; x < n[d]; x++) {
        mask.fill(0);
        const c = [0, 0, 0];
        for (let j = 0; j < n[v]; j++) {
          for (let i = 0; i < n[u]; i++) {
            c[d] = x; c[u] = i; c[v] = j;
            const val = g.get(c[0], c[1], c[2]);
            if (!val) continue;
            c[d] = x + s;
            if (g.filled(c[0], c[1], c[2])) continue;
            mask[i + j * n[u]] = val & 0xffffff | 0x1000000;
          }
        }
        for (let j = 0; j < n[v]; j++) {
          for (let i = 0; i < n[u];) {
            const m = mask[i + j * n[u]];
            if (!m) { i++; continue; }
            let w = 1;
            while (i + w < n[u] && mask[i + w + j * n[u]] === m) w++;
            let h = 1;
            grow: while (j + h < n[v]) {
              for (let k = 0; k < w; k++) if (mask[i + k + (j + h) * n[u]] !== m) break grow;
              h++;
            }
            for (let hh = 0; hh < h; hh++) for (let k = 0; k < w; k++) mask[i + k + (j + hh) * n[u]] = 0;
            const p = [0, 0, 0]; p[d] = x + (s > 0 ? 1 : 0); p[u] = i; p[v] = j;
            const du = [0, 0, 0]; du[u] = w;
            const dv = [0, 0, 0]; dv[v] = h;
            const nn = [0, 0, 0]; nn[d] = s;
            const p0 = toFan(p);
            const a = toFan([p[0] + du[0], p[1] + du[1], p[2] + du[2]]);
            const bb = toFan([p[0] + dv[0], p[1] + dv[1], p[2] + dv[2]]);
            const ea: V3 = [a[0] - p0[0], a[1] - p0[1], a[2] - p0[2]];
            const eb: V3 = [bb[0] - p0[0], bb[1] - p0[1], bb[2] - p0[2]];
            const nf: V3 = [-nn[2], nn[1], nn[0]];
            const cl = classify(m & 0xffffff);
            // (u x v is +d: counter-clockwise for the + side, the other way round for the - side.)
            if (s > 0) b.quad(p0, ea, eb, nf, cl.part, cl.rgb);
            else b.quad(p0, eb, ea, nf, cl.part, cl.rgb);
          }
        }
      }
    }
  }
}

/** One head variant's mesh (FAN_HEADS), neck at the fan's shoulders. */
export function fanHeadGeometry(variant: number): THREE.BufferGeometry {
  const b = new FanBuilder();
  meshHead(fanHeadGrid(variant), b);
  return b.build();
}

/**
 * THE FAR CROWD (level of detail): every fan past the near ring around the camera is one merged mesh of 21 quads,
 * the same body (legs, torso, arms with the hands at their ends, a scarf worn or held out) and a head that is one box
 * painted from his head grid (the same eyes, glint, nose, mouth, ears, hair, cap or beanie, as a flat picture on each
 * face). One draw for the whole far crowd; the full faces are drawn only for the few fans close to the camera.
 */
export function fanFarGeometry(): THREE.BufferGeometry {
  const b = new FanBuilder();
  b.box(-3.3, 0, -1, 3.3, 5, 1, 'FLR', P_LEGS, 3);
  const tw = 4.25;
  b.box(-tw, 5, -2.5, tw, 12, 2.5, 'FLRT', P_SHIRT);
  for (const [s, mv] of [[-1, 1], [1, 2]] as const) {
    const x0 = Math.min(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    const x1 = Math.max(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    b.box(x0, 6.5, -1.5, x1, PIVOT_Y, 1.5, s < 0 ? 'FBL' : 'FBR', P_SHIRT, mv);
    b.box(x0, 6.5, -1.5, x1, PIVOT_Y, 1.5, 'D', P_SKIN, mv);
  }
  // The scarf: worn (its front at the neck) or held out in front of the chest.
  b.box(-4.45, 11, 2.5, 4.45, 12, 2.75, 'F', P_CLUB, 0, 2);
  b.box(-6.2, 10.3, 4.6, 6.2, 11.4, 5.3, 'FT', P_CLUB, 0, 4);
  // The head: a unit box (move 5), sized and painted per head variant in the shader (fanHeadAtlas).
  const unit = (p: V3, a: V3, bb: V3, n: V3) => b.quad(p, a, bb, n, P_SKIN, [1, 1, 1], 5, 0, 1);
  unit([0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  unit([1, 0, 1], [0, 0, -1], [0, 1, 0], [1, 0, 0]);
  unit([0, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]);
  unit([0, 1, 1], [1, 0, 0], [0, 0, -1], [0, 1, 0]);
  return b.build();
}

/** Atlas cell size (texels) of one face of one head variant, and the atlas (4 faces x every variant, one row). */
const ATLAS_CELL = 16;
export interface HeadAtlas {
  tex: THREE.DataTexture;
  /** Each variant's head box (fan voxels): its corners. */
  min: THREE.Vector3[];
  max: THREE.Vector3[];
}
let atlasCache: HeadAtlas | null = null;

/**
 * The far heads' paint: each variant's head grid seen straight on from the front, both sides and the top, one texel
 * per voxel. A texel holds the part (red: skin, hair, a fixed colour, the club, white, the mouth; 255 nothing there)
 * and its shade (green), so every fan's own skin, hair and club colours fill it in the shader.
 */
export function fanHeadAtlas(): HeadAtlas {
  if (atlasCache) return atlasCache;
  const W = ATLAS_CELL * 4 * FAN_HEADS.length;
  const data = new Uint8Array(W * ATLAS_CELL * 4);
  for (let i = 0; i < W * ATLAS_CELL; i++) data[i * 4] = 255;
  const min: THREE.Vector3[] = [];
  const max: THREE.Vector3[] = [];
  const C = HEAD_VOXELS / 2 + 2;
  FAN_HEADS.forEach((_, v) => {
    const g = fanHeadGrid(v);
    // The box: the head cube and its hair, not the nose, ears or a cap's peak (they are painted on).
    let x0 = 2, z0 = 2, z1 = 2 + HEAD_VOXELS - 1, y1 = HEAD_VOXELS - 1;
    for (let x = 0; x < g.nx; x++) for (let y = 0; y < g.ny; y++) for (let z = 0; z < g.nz; z++) {
      const c = g.get(x, y, z);
      if (!c) continue;
      const part = classify(c & 0xffffff).part;
      if (part === P_SKIN || part === P_MOUTH || part === P_FIXED || x >= 2 + HEAD_VOXELS) continue;
      x0 = Math.min(x0, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); y1 = Math.max(y1, y);
    }
    const x1 = 2 + HEAD_VOXELS - 1;
    min.push(new THREE.Vector3(C - (z1 + 1), 12, x0 - C));
    max.push(new THREE.Vector3(C - z0, 12 + y1 + 1, x1 + 1 - C));
    const put = (face: number, s: number, t: number, hex: number | null) => {
      if (!hex) return;
      const cl = classify(hex & 0xffffff);
      const k = cl.part === P_FIXED ? 0.2126 * cl.rgb[0] + 0.7152 * cl.rgb[1] + 0.0722 * cl.rgb[2] : cl.k;
      const o = ((v * 4 + face) * ATLAS_CELL + s + t * W) * 4;
      data[o] = cl.part * 20;
      data[o + 1] = Math.round(clamp(k, 0, 1) * 255);
      data[o + 3] = 255;
    };
    const first = (xs: number[], ys: number[], zs: number[]) => {
      for (const x of xs) for (const y of ys) for (const z of zs) { const c = g.get(x, y, z); if (c) return c; }
      return null;
    };
    const down = (a: number, b: number) => Array.from({ length: a - b + 1 }, (_, i) => a - i);
    const up = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const wx = z1 - z0 + 1, wy = y1 + 1, wz = x1 - x0 + 1;
    for (let s = 0; s < Math.max(wx, wz); s++) {
      for (let t = 0; t < Math.max(wy, wz); t++) {
        // Front (+z: grid +x), from in front. s along the fan's +x (grid -z), t up.
        if (s < wx && t < wy) put(0, s, t, first(down(g.nx - 1, 0), [t], [z1 - s]));
        // Right (+x: grid -z) and left (-x: grid +z), s along the fan's +z (grid +x), t up.
        if (s < wz && t < wy) put(1, s, t, first([x0 + s], [t], up(0, g.nz - 1)));
        if (s < wz && t < wy) put(2, s, t, first([x0 + s], [t], down(g.nz - 1, 0)));
        // Top (+y), from above: s along the fan's +x, t along its +z.
        if (s < wx && t < wz) put(3, s, t, first([x0 + t], down(g.ny - 1, 0), [z1 - s]));
      }
    }
  });
  const tex = new THREE.DataTexture(data, W, ATLAS_CELL, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  atlasCache = { tex, min, max };
  return atlasCache;
}

/** A head variant's voxel grid (marker colours: see classify). */
function fanHeadGrid(variant: number): VoxelGrid {
  const v = FAN_HEADS[variant];
  const g = headGrid({ skin: 0, hair: v.hair, hairColor: 0, beard: v.beard, boots: 0 }, undefined, { skin: SKIN_MARK, hair: HAIR_MARK });
  const H = HEAD_VOXELS;
  const O = 2;
  if (v.hat === 'cap') {
    // A cap: the crown over the top two rows, a peak forward over the brow.
    for (let x = O; x < O + H; x++) for (let z = O; z < O + H; z++) for (const y of [H - 1, H]) g.set(x, y, z, HAT_MARK);
    for (let y = H + 1; y < g.ny; y++) for (let x = 0; x < g.nx; x++) for (let z = 0; z < g.nz; z++) g.set(x, y, z, null);
    for (let x = O + H; x < O + H + 2; x++) for (let z = O + 1; z < O + H - 1; z++) g.set(x, H - 1, z, HAT_MARK);
  } else if (v.hat === 'beanie') {
    // A beanie down to the brows, a white turn-up, a bobble on top.
    for (let y = H - 3; y <= H; y++) {
      for (let x = O - 1; x <= O + H; x++) {
        for (let z = O - 1; z <= O + H; z++) {
          const inX = x >= O && x < O + H;
          const inZ = z >= O && z < O + H;
          if (y === H ? inX && inZ : inX && inZ ? false : (inX || x === O - 1 || x === O + H) && (inZ || z === O - 1 || z === O + H) && (inX || inZ)) {
            g.set(x, y, z, y === H - 3 ? WHITE_MARK : HAT_MARK);
          }
        }
      }
    }
    for (let y = H + 1; y < g.ny; y++) for (let x = 0; x < g.nx; x++) for (let z = 0; z < g.nz; z++) g.set(x, y, z, null);
    for (let x = O + 3; x < O + 6; x++) for (let z = O + 3; z < O + 6; z++) g.set(x, H + 1, z, HAT_MARK);
  }
  return g;
}

/** sRGB hex to a linear GLSL vec3 (instance colours and the fan attributes are linear). */
function glslColor(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

export interface CrowdUniforms {
  uTime: { value: number };
  uHypeHome: { value: number };
  uHypeAway: { value: number };
  /** Hands to heads after a chance goes begging, per side (0..1, decays). */
  uMissHome: { value: number };
  uMissAway: { value: number };
  /** The card display up (0..1): kick-off of a big match. */
  uCards: { value: number };
  /** The ball (world), for the heads to follow. */
  uBall: { value: THREE.Vector3 };
  /**
   * The tifo's stretch of the stand (render/tifoDesigns.ts TifoDisplay.zone: x0, x1, z0, z1 in the stadium's space)
   * and how far it is up (0..1): the fans under it keep still and lower their flags and cards, so nothing they hold
   * pokes through the cards, the cloth or the scarves.
   */
  uTifoBox: { value: THREE.Vector4 };
  uTifoOn: { value: number };
  /**
   * The same for a bought stadium style's cloth over the fans (render/stadiumStyle.ts: the giant tifo, the surfing
   * flag as it passes): its stretch and whether it is there (0 or 1).
   */
  uCoverBox: { value: THREE.Vector4 };
  uCoverOn: { value: number };
}

export function crowdUniforms(): CrowdUniforms {
  return {
    uTime: { value: 0 }, uHypeHome: { value: 0.1 }, uHypeAway: { value: 0.1 },
    uMissHome: { value: 0 }, uMissAway: { value: 0 }, uCards: { value: 0 }, uBall: { value: new THREE.Vector3() },
    uTifoBox: { value: new THREE.Vector4() }, uTifoOn: { value: 0 }, uCoverBox: { value: new THREE.Vector4() }, uCoverOn: { value: 0 },
  };
}

/** The cloth zones' soft edge (m): see tifoCover. */
export const ZONE_EDGE = 1.2;

/** A cloth zone's cover at (x, z) (CPU twin of TIFO_ZONE_GLSL's inZone, for things the decor moves itself). */
export function zoneCover(b: { readonly x: number; readonly y: number; readonly z: number; readonly w: number }, x: number, z: number): number {
  const ramp = (a: number, c: number, v: number) => (v <= a ? 0 : v >= c ? 1 : ((v - a) / (c - a)) ** 2 * (3 - 2 * ((v - a) / (c - a))));
  return ramp(b.x - ZONE_EDGE, b.x, x) * (1 - ramp(b.y, b.y + ZONE_EDGE, x)) * ramp(b.z - ZONE_EDGE, b.z, z) * (1 - ramp(b.w, b.w + ZONE_EDGE, z));
}

/**
 * GLSL (its uniforms with it: bind them with bindTifoZone): how far this instance is under a cloth (0..1), the
 * pre-match tifo's (uTifoOn inside uTifoBox) or a bought style's (uCoverOn inside uCoverBox), by its place.
 */
export const TIFO_ZONE_GLSL = /* glsl */ `
  uniform vec4 uTifoBox;
  uniform float uTifoOn;
  uniform vec4 uCoverBox;
  uniform float uCoverOn;
  // (A soft edge, ${ZONE_EDGE} m: a cloth moving along the stand calms the fans and lowers their flags as it nears.)
  float inZone(vec4 b, vec2 p) {
    return smoothstep(b.x - ${ZONE_EDGE.toFixed(2)}, b.x, p.x) * (1.0 - smoothstep(b.y, b.y + ${ZONE_EDGE.toFixed(2)}, p.x))
      * smoothstep(b.z - ${ZONE_EDGE.toFixed(2)}, b.z, p.y) * (1.0 - smoothstep(b.w, b.w + ${ZONE_EDGE.toFixed(2)}, p.y));
  }
  float tifoCover() {
    vec2 p = instanceMatrix[3].xz;
    return max(uTifoOn * inZone(uTifoBox, p), uCoverOn * inZone(uCoverBox, p));
  }
`;

/** Bind TIFO_ZONE_GLSL's uniforms (shared: one write moves every material that reads them). */
export function bindTifoZone(uniforms: Record<string, THREE.IUniform>, u: CrowdUniforms): void {
  uniforms.uTifoBox = u.uTifoBox;
  uniforms.uTifoOn = u.uTifoOn;
  uniforms.uCoverBox = u.uCoverBox;
  uniforms.uCoverOn = u.uCoverOn;
}

/** Per-fan state (body and head share it, so a head moves with its body): hype, the bob, the arms, sitting. */
const FAN_STATE = /* glsl */ `
  // aFan: phase, pose + 4 x clothing, sitter + 2 x card holder. aCols: skin, hair, club, jacket (packed sRGB).
  float fPhase = aFan.x;
  float fPose = mod(aFan.y, 4.0);
  float fCloth = floor(aFan.y / 4.0 + 0.01);
  float fSit = mod(aFan.z, 2.0);
  float fCard = floor(aFan.z / 2.0 + 0.01);
  float fPart = aBits.x;
  float fMove = aBits.y;
  float fShow = aBits.z;
  // (Colours are unpacked only where a vertex needs one: see the colour step.)
  float hype = aTeam < 0.5 ? uHypeHome : aTeam < 1.5 ? uHypeAway : (uHypeHome + uHypeAway) * 0.5;
  // (Under the tifo: no jumping and arms down, so no head, hand or card comes up through the cards, the cloth or
  // the scarves held over them.)
  float calm = 1.0 - tifoCover();
  float miss = (aTeam < 0.5 ? uMissHome : aTeam < 1.5 ? uMissAway : 0.0) * calm;
  float pose = fPose;
  float cards = uCards * fCard * calm;
  float rate = 5.0 + fract(fPhase * 7.31) * 3.0;
  float hop = max(0.0, sin(uTime * rate + fPhase * 6.2831));
  float joins = step(fract(fPhase * 3.77), 0.25 + hype * 0.75);
  float th = 0.3 + 0.45 * fract(fPhase * 5.13);
  float excite = joins * smoothstep(th, th + 0.12, hype) * (1.0 - cards) * calm;
  float sit = fSit * (1.0 - smoothstep(th - 0.08, th + 0.06, hype)) * (1.0 - cards);
  float still = max(max(sit, cards), 1.0 - calm);
  // Idle: every fan sways at his own speed and phase (no two in step).
  float idleRate = 0.7 + fract(fPhase * 17.3) * 0.9;
  float idle = sin(uTime * idleRate + fPhase * 40.0);
  float bob = hop * hop * mix(0.02, 0.42, hype) * joins * (1.0 - still) + idle * 0.012;
  // Arms: (phi out to the side, psi forward and up) per pose, then the moments override.
  float act = smoothstep(0.16, 0.3, hype) * calm;
  float phiL = 0.06, psiL = 0.05 * idle, phiR = 0.06, psiR = 0.05 * idle;
  if (pose > 0.5 && pose < 1.5) { // clapper
    float clap = 0.5 + 0.5 * sin(uTime * (8.0 + 5.0 * hype) + fPhase * 20.0);
    psiL = psiR = mix(psiL, 1.25, act);
    phiL = phiR = mix(0.06, 0.03 + 0.1 * clap, act);
  } else if (pose > 1.5 && pose < 2.5) { // pointer
    psiR = mix(psiR, 2.0 + 0.08 * idle, act);
    phiR = mix(phiR, 0.12, act);
  } else if (pose > 2.5) { // scarf held out
    psiL = psiR = 1.45;
    phiL = phiR = 0.08;
  }
  float scarfOut = pose > 2.5 ? (1.0 - excite) * (1.0 - miss) * (1.0 - cards) * (1.0 - sit) : 0.0;
  float up = max(excite, cards);
  psiL = mix(psiL, cards > 0.5 ? 2.6 : 2.4 + 0.35 * hop, up); psiR = mix(psiR, cards > 0.5 ? 2.6 : 2.4 + 0.35 * hop, up);
  phiL = mix(phiL, 0.24, up); phiR = mix(phiR, 0.24, up);
  psiL = mix(psiL, 2.85, miss); psiR = mix(psiR, 2.85, miss);
  phiL = mix(phiL, 0.23, miss); phiR = mix(phiR, 0.23, miss);
  float sitNow = sit * (1.0 - miss);
  float busyArms = clamp(max(max(up, miss), max(scarfOut, (pose > 0.5 && pose < 2.5) ? act : 0.0)), 0.0, 1.0);
  // Stood up from a seat: a step forward of it.
  float standFwd = fSit * (1.0 - sitNow) * ${(STAND_FWD * FAN_U).toFixed(5)};
  float drop = sitNow * ${(SIT_DROP * FAN_U).toFixed(5)};
`;

const FAN_ATTRS = /* glsl */ `
  attribute vec3 aBits;
  attribute float aTeam;
  attribute vec4 aFan;
  attribute vec4 aCols;
  attribute float aSeat;
  vec3 unpackC(float c) {
    float r = floor(c / 65536.0);
    float g = floor((c - r * 65536.0) / 256.0);
    float b = c - r * 65536.0 - g * 256.0;
    return pow(vec3(r, g, b) / 255.0, vec3(2.2));
  }
  uniform float uTime;
  uniform float uHypeHome;
  uniform float uHypeAway;
  uniform float uMissHome;
  uniform float uMissAway;
  uniform float uCards;
  uniform vec3 uBall;
  ${TIFO_ZONE_GLSL}
  vec3 fanArm(vec3 v, float side, float phi, float psi) {
    float a = side * phi;
    float c = cos(a), s = sin(a);
    v.xy = vec2(v.x * c - v.y * s, v.x * s + v.y * c);
    float c2 = cos(psi), s2 = sin(psi);
    v.yz = vec2(v.y * c2 + v.z * s2, -v.y * s2 + v.z * c2);
    return v;
  }
  vec3 rotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
  vec3 rotX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
`;

/**
 * The fans' material: `true` the near heads, `false` the near bodies, `'far'` the far crowd (body and painted head in
 * one mesh: fanFarGeometry). Colours per part from the fan's attributes; the body bends (arms, a sitter's legs) and
 * bobs; the head follows the ball unless his arms are up. A far fan drawn near (aNear) folds away.
 */
export function fanMaterial(u: CrowdUniforms, head: boolean | 'far'): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const U = FAN_U.toFixed(5);
  const far = head === 'far';
  const atlas = far ? fanHeadAtlas() : null;
  const n = FAN_HEADS.length;
  const headTurn = (only: string) => `
        float yaw = 0.0;
        float nod = 0.0;
        if (${only}) {
          vec3 wFan = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 ld = transpose(mat3(instanceMatrix)) * (uBall - wFan);
          yaw = (clamp(atan(ld.x, ld.z), -0.5, 0.5) * 0.85 + 0.12 * sin(uTime * 0.31 + fPhase * 50.0)) * (1.0 - busyArms);
          nod = 0.22 * miss - 0.12 * excite + 0.03 * idle;
        }`;
  const bodyNormal = `
        float side = fMove < 0.5 ? 0.0 : fMove < 1.5 ? -1.0 : fMove < 2.5 ? 1.0 : 0.0;
        if (side != 0.0) objectNormal = fanArm(objectNormal, side, side < 0.0 ? phiL : phiR, side < 0.0 ? psiL : psiR);
        if (fMove > 2.5 && fMove < 3.5) objectNormal = rotX(objectNormal, -sitNow * 1.5708);`;
  const bodyMove = `
        if (side != 0.0) {
          vec3 piv = vec3(side * ${(PIVOT_X * FAN_U).toFixed(5)}, ${(PIVOT_Y * FAN_U).toFixed(5)}, 0.0);
          transformed = fanArm(transformed - piv, side, side < 0.0 ? phiL : phiR, side < 0.0 ? psiL : psiR) + piv;
        }
        // A sitter: thighs forward from the hip, shins hanging from the knee in front of the seat.
        if (fMove > 2.5 && fMove < 3.5) {
          vec3 hip = vec3(0.0, 5.0 * ${U}, 0.0);
          transformed = rotX(transformed - hip, -sitNow * 1.5708) + hip;
        }
        if (fMove > 3.5) transformed += vec3(0.0, sitNow * ${SIT_DROP.toFixed(1)} * ${U}, sitNow * 1.9 * ${U});
        // Some pieces only for some fans: the seat (sitters), a scarf worn, the scarf held out.
        float isSeat = step(0.5, fShow) * step(fShow, 1.5);
        float hide = 0.0;
        if (fShow > 3.5) hide = step(scarfOut, 0.5);
        else if (fShow > 1.5) hide = 1.0 - max(step(1.5, fCloth), step(2.5, fPose));
        else if (fShow > 0.5) hide = step(fSit, 0.5);
        // Seated lower, a stander a step forward of his seat (which stays put); everyone bobs.
        if (hide > 0.5) transformed = vec3(0.0);
        else transformed += (1.0 - isSeat) * vec3(0.0, bob - drop, standFwd);`;
  const headMove = `
        vec3 neck = vec3(0.0, 12.0 * ${U}, 0.0);
        transformed = rotY(rotX(transformed - neck, nod), yaw) + neck;
        transformed += vec3(0.0, bob - drop, standFwd);`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    if (atlas) {
      sh.uniforms.uFaceAtlas = { value: atlas.tex };
      sh.uniforms.uHeadMin = { value: atlas.min };
      sh.uniforms.uHeadMax = { value: atlas.max };
    }
    const farDecl = far ? `
  attribute float aNear;
  uniform vec3 uHeadMin[${n}];
  uniform vec3 uHeadMax[${n}];
  varying vec2 vFaceUv;
  varying vec3 vSkin;
  varying vec3 vHair;
  varying vec3 vClub;
  varying vec3 vMouth;` : '';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${FAN_ATTRS}${farDecl}`)
      .replace(
        '#include <color_vertex>',
        `${FAN_STATE}
        float tk = fract(fPhase * 13.7);
        vec3 legC = tk < 0.4 ? ${glslColor(0x34466b)} : tk < 0.7 ? ${glslColor(0x26272d)} : tk < 0.88 ? ${glslColor(0x5b5e66)} : ${glslColor(0x7d6e52)};
        #ifdef USE_INSTANCING_COLOR
          vec3 shirtC = instanceColor.rgb;
        #else
          vec3 shirtC = vec3(1.0);
        #endif
        // fCloth: 0 shirt, 1 jacket, 2 shirt and scarf, 3 jacket and scarf. One colour unpacked per vertex.
        float pt = fPart;
        vec3 pc;
        if (pt < 0.5) pc = (fCloth > 0.5 && fCloth < 1.5) || fCloth > 2.5 ? unpackC(aCols.w) : shirtC;
        else if (pt < 1.5) pc = unpackC(aCols.x);
        else if (pt < 2.5) pc = unpackC(aCols.y);
        else if (pt < 3.5) pc = legC;
        else if (pt < 4.5) pc = vec3(1.0);
        else if (pt < 5.5) pc = shirtC;
        else if (pt < 6.5) pc = unpackC(aCols.z);
        else if (pt < 7.5) pc = ${glslColor(0xf6f4ec)};
        else if (pt < 8.5) pc = unpackC(aSeat);
        else if (pt < 9.5) pc = mix(unpackC(aCols.x), ${glslColor(0x5a1c1c)} * 2.0, max(excite, 0.0));
        else pc = ${glslColor(0x292631)};
        vColor = vec4(color * pc, 1.0);${far ? `
        vFaceUv = vec2(-1.0);
        vSkin = vec3(0.0); vHair = vec3(0.0); vClub = vec3(0.0); vMouth = vec3(0.0);
        if (fMove > 4.5) {
          vSkin = unpackC(aCols.x); vHair = unpackC(aCols.y); vClub = unpackC(aCols.z);
          vMouth = mix(vSkin, ${glslColor(0x5a1c1c)} * 2.0, max(excite, 0.0));
          vColor = vec4(color, 1.0);
        }` : ''}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        ${far ? `${headTurn('fMove > 4.5')}${bodyNormal}
        if (fMove > 4.5) objectNormal = rotY(rotX(objectNormal, nod), yaw);` : head ? `${headTurn('true')}
        objectNormal = rotY(rotX(objectNormal, nod), yaw);` : bodyNormal}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${far ? `
        if (fMove > 4.5) {
          // The painted head: the unit box sized to this fan's head variant, its faces mapped into the atlas.
          int hv = int(aFan.w + 0.5);
          vec3 bmin = uHeadMin[hv];
          vec3 ext = uHeadMax[hv] - bmin;
          float fc = normal.y > 0.5 ? 3.0 : normal.z > 0.5 ? 0.0 : normal.x > 0.5 ? 1.0 : 2.0;
          vec2 st = fc > 2.5 ? position.xz : fc < 0.5 ? position.xy : position.zy;
          vec2 sz = fc > 2.5 ? ext.xz : fc < 0.5 ? ext.xy : ext.zy;
          vFaceUv = (vec2((aFan.w * 4.0 + fc) * ${ATLAS_CELL.toFixed(1)}, 0.0) + st * sz) / vec2(${(ATLAS_CELL * 4 * n).toFixed(1)}, ${ATLAS_CELL.toFixed(1)});
          transformed = (bmin + position * ext) * ${U};
          ${headMove}
        } else {${bodyMove}
        }
        if (aNear > 0.5) transformed = vec3(0.0);` : head ? headMove : bodyMove}`,
      );
    if (far) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
  uniform sampler2D uFaceAtlas;
  varying vec2 vFaceUv;
  varying vec3 vSkin;
  varying vec3 vHair;
  varying vec3 vClub;
  varying vec3 vMouth;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (vFaceUv.x >= 0.0) {
          vec4 tx = texture2D(uFaceAtlas, vFaceUv);
          float code = floor(tx.r * 255.0 / 20.0 + 0.5);
          if (code > 10.5) discard;
          vec3 pc = code < 1.5 ? vSkin : code < 2.5 ? vHair : code > 5.5 && code < 6.5 ? vClub
            : code > 6.5 && code < 7.5 ? ${glslColor(0xf6f4ec)} : code > 8.5 && code < 9.5 ? vMouth : vec3(1.0);
          diffuseColor.rgb *= pc * tx.g;
        }`);
    }
  };
  mat.customProgramCacheKey = () => (far ? 'crowd-fan-far' : head ? 'crowd-fan-head' : 'crowd-fan-body');
  return mat;
}

/** The card sits in front of the fan's raised hands and stays clear of the larger head. */
export function fanCardGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(FAN_SEAT_PITCH - 0.02, 0.8, 0.02);
  g.rotateX(-0.35);
  g.translate(0, 1.59, 0.55);
  return g;
}

/** The cards' material: up (and the colour showing) only while the display is on. */
export function fanCardMaterial(u: CrowdUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCards = u.uCards;
    bindTifoZone(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uCards;\n${TIFO_ZONE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // (Lowered under the tifo, out of the cloth's and the cards' way.)
        float up = uCards * (1.0 - tifoCover());
        transformed.y -= (1.0 - up) * 0.5;
        if (up < 0.02) transformed = vec3(0.0);`);
  };
  mat.customProgramCacheKey = () => 'crowd-cards';
  return mat;
}

/**
 * The card display (a big match's kick-off): which colour each card in a section shows, the club's crest in the
 * middle (core/crest.ts crestPixels: 26 x 30, -1 clear) on its shirt colour, a white frame round it. `cols` x `rows`
 * seats, row 0 the front. Plain colours only: no bands, so never a blue and red stripe.
 */
export function cardColor(crest: Int32Array | null, shirt: number, col: number, row: number, cols: number, rows: number): number {
  const cw = Math.max(4, Math.round(rows * 26 / 30));
  const c0 = Math.floor((cols - cw) / 2);
  const inX = col - c0;
  const r = rows - 1 - row;
  if (crest && inX >= 0 && inX < cw) {
    const px = Math.min(25, Math.floor(((inX + 0.5) / cw) * 26));
    const py = Math.min(29, Math.floor(((r + 0.5) / rows) * 30));
    const v = crest[py * 26 + px];
    if (v >= 0) return v;
  }
  if (col === 0 || col === cols - 1 || row === 0 || row === rows - 1) return 0xf6f4ec;
  return shirt;
}
