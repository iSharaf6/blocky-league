import * as THREE from 'three';
import { FX, type Cell, cellHash } from './kitDesigns';
import { VoxelGrid, meshVoxels } from './voxel';

/**
 * PLAYER LOOKS (meta/shop.ts sells them; core/save.ts LOOK_IDS and LOOK_SLOT_OF): built voxel by voxel like the
 * players themselves, kid-safe and chunky enough to read from the broadcast camera.
 *
 * - Hair (the captain's) is painted into his head (render/characters.ts buildHead) in place of his own style.
 * - Headgear and shades are small meshes of their own in head space (headgearGeometry, shadesGeometry): the
 *   headgear sits on the captain and on whoever you control (render/matchView.ts moves it), the shades appear on
 *   your players while they celebrate.
 * - Boots, keeper gloves, the armband and wristbands are cells painted into the legs and arms.
 * - A squad skin (the whole side as robots, sharks...) is render/squadSkins.ts, which also says which of these rest under it.
 *
 * Head space (characters.ts buildHead): the skin cube is x 0..8 (the face at x 8), y 0..8, z 0..8 in character
 * voxels (VU); hair may reach x and z -2..10 and y up to 13.
 */

const H = 9;
const F = H - 1;
const M = (H - 1) / 2;

/** A head-grid setter: colour (null clears) and fx. */
export type HeadSet = (x: number, y: number, z: number, c: number | null, fx?: number) => void;

const C = (c: Cell): number => (typeof c === 'number' ? c : c[0]);
const X = (c: Cell): number => (typeof c === 'number' ? 0 : c[1]);

// ------------------------------------------------------------------ hair (the captain)

/**
 * Paint premium hair style `id` on a head (its own hair already left off): true when `id` is a hair look. `hair` is
 * the player's own hair colour (for the styles that keep it).
 */
export function paintHair(id: string, S: HeadSet, hair: number): boolean {
  const B = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number, fx = 0) => {
    for (let a = x; a < x + sx; a++) for (let b = y; b < y + sy; b++) for (let d = z; d < z + sz; d++) S(a, b, d, c, fx);
  };
  const cap = (c: number, fx = 0) => B(0, H, 0, H, 1, H, c, fx);
  const fringe = (c: number, fx = 0) => B(F, H - 1, 0, 1, 1, H, c, fx);
  const back = (y0: number, c: number, fx = 0) => B(0, y0, 0, 1, H - y0, H, c, fx);
  const sides = (y0: number, depth: number, c: number, fx = 0) => {
    B(0, y0, 0, depth, H - y0, 1, c, fx);
    B(0, y0, H - 1, depth, H - y0, 1, c, fx);
  };
  switch (id) {
    case 'bun': {
      cap(hair); fringe(hair); back(3, hair); sides(6, 5, hair);
      // The bun: a chunky knot on top, a shade darker underneath.
      B(2, H + 1, M - 1, 3, 2, 3, hair);
      B(2, H + 3, M, 3, 1, 1, hair);
      B(1, H + 1, M - 2, 5, 1, 5, shade(hair, 0.85));
      return true;
    }
    case 'tips': {
      cap(hair); fringe(hair); back(3, hair); sides(6, 4, hair);
      for (let x = 0; x < H; x += 2) {
        for (let z = (x / 2) % 2; z < H; z += 2) {
          S(x, H + 1, z, hair);
          S(x, H + 2, z, 0xbfefff);
        }
      }
      return true;
    }
    case 'mohawk': {
      // Shaved sides (a buzz shadow), then a tall red fin front to back, orange on top.
      B(0, H - 1, 0, H, 1, H, shade(hair, 0.8));
      for (let x = -1; x <= F; x++) {
        const h = x < 1 ? 2 : x > F - 2 ? 2 : 3;
        for (let y = 0; y < h; y++) {
          const c = y === h - 1 ? 0xff8a1a : 0xe8241a;
          S(x, H + y, M - 1, c); S(x, H + y, M, c); S(x, H + y, M + 1, c);
        }
        if (h === 3) S(x, H + 3, M, 0xffd23a);
      }
      return true;
    }
    case 'afro':
    case 'pass09': {
      // A big round afro (or the Club Pass's harvest curls: ginger and a touch smaller), clear of the face.
      const ginger = id === 'pass09';
      const base = ginger ? 0xd8641a : hair;
      const lite = ginger ? 0xf08a3a : shade(hair, 1.35);
      const rx = ginger ? 5.4 : 6.3, ry = ginger ? 4.6 : 5.4;
      for (let x = -2; x <= 10; x++) for (let y = 3; y <= 13; y++) for (let z = -2; z <= 10; z++) {
        const dx = (x - 3.6) / rx, dy = (y - 8.6) / ry, dz = (z - M) / rx;
        if (dx * dx + dy * dy + dz * dz > 1) continue;
        // Keep the face: nothing in front of the forehead line.
        if (x >= 6 && y < H - 0.5 && z >= 0 && z <= F) continue;
        if (x >= 0 && x <= F && y < H && z >= 0 && z <= F && !(x === 0 || z === 0 || z === F || y === H - 1)) continue;
        S(x, y, z, cellHash(x, y, z) < 0.18 ? lite : base);
      }
      return true;
    }
    case 'spikes': {
      // Golden super spikes: a gold cap and six big spikes sweeping up and back. They catch the light.
      const g = [0xffd23a, FX.metal] as const;
      const g2 = [0xe8a82a, FX.metal] as const;
      cap(g2[0], g2[1]); fringe(g[0], g[1]); back(3, g2[0], g2[1]); sides(6, 5, g2[0], g2[1]);
      const spikes: readonly [number, number, number][] = [[3, 1, 3], [3, 7, 3], [6, 2, 3], [6, 6, 3], [4, 4, 4], [1, 4, 3]];
      for (const [sx, sz, n] of spikes) {
        for (let k = 0; k < n; k++) {
          const w = n - k > 1 ? 1 : 0;
          const lean = Math.floor(k * 0.7);
          for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) S(sx - lean + a, H + 1 + k, sz + b, C(k === n - 1 ? g : g2), FX.metal);
        }
      }
      return true;
    }
    case 'flamehair': {
      // Hair made of fire: an orange cap and flickering tongues, red at the root to yellow at the tips.
      cap(0xff8a1a, FX.flicker); fringe(0xff8a1a, FX.flicker); back(4, 0xe8241a, FX.flicker); sides(6, 5, 0xe8241a, FX.flicker);
      for (let x = 0; x < H; x++) {
        for (let z = 0; z < H; z++) {
          const h = 1 + Math.floor(cellHash(x, 3, z) * 3.4) + (x < 4 ? 1 : 0);
          for (let k = 0; k < h; k++) {
            const c = k >= h - 1 ? 0xffd23a : k >= h - 2 ? 0xff8a1a : 0xe8241a;
            S(x - (k > 1 ? 1 : 0), H + 1 + k, z, c, FX.flicker);
          }
        }
      }
      return true;
    }
    case 'pompadour': {
      // Club Pass award: a huge glossy quiff, a smooth roll swept up off the forehead and back over the crown, a shine
      // along the top of the roll and a curl dropping at the front (his own colour, kept clear of the eyes).
      const lite = lighten(hair, 0.42);
      const mid = lighten(hair, 0.16);
      cap(hair); back(3, hair); sides(6, 4, hair);
      const cx = F - 0.6, cy = H + 1.7;
      for (let x = 0; x <= F + 2; x++) {
        for (let y = H; y <= H + 4; y++) {
          for (let z = 1; z <= F - 1; z++) {
            // The ends of the roll are rounded off.
            const end = z === 1 || z === F - 1 ? 0.72 : 1;
            const ex = (x - cx) / (2.9 * end), ey = (y - cy) / (2.3 * end);
            const roll = ex * ex + ey * ey <= 1;
            // Swept back from the roll over the crown, lower towards the back of the head.
            const sweep = x >= 1 && x < cx && y <= H + 1 + (x - 1) * 0.55;
            if (!roll && !sweep) continue;
            const top = roll && ex > -0.2 && ey > 0.45;
            S(x, y, z, top ? lite : roll && ey > 0 ? mid : hair);
          }
        }
      }
      // The curl: off the front of the roll, hanging down to the brow.
      S(F + 2, H, M, hair);
      S(F + 2, H - 1, M, hair);
      S(F + 1, H - 1, M - 1, mid);
      return true;
    }
    default:
      return false;
  }
}

/** Every look id painted as hair. */
export const HAIR_LOOKS: readonly string[] = ['bun', 'tips', 'mohawk', 'afro', 'spikes', 'flamehair', 'pass09', 'pompadour'];

// ------------------------------------------------------------------ headgear and shades (meshes in head space)

type Vox = { x: number; y: number; z: number; c: number; f: number };

/** A small voxel mesh from cells given in head space (so it sits on the head when added to it). */
function headMesh(cells: Vox[], vu: number): THREE.BufferGeometry {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const v of cells) {
    x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); z0 = Math.min(z0, v.z);
    x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); z1 = Math.max(z1, v.z);
  }
  const g = new VoxelGrid(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
  for (const v of cells) g.set(v.x - x0, v.y - y0, v.z - z0, v.c, v.f);
  return meshVoxels(g, { scale: vu, pivot: [H / 2 - x0, -y0, H / 2 - z0] });
}

/**
 * Only the faces of a closed hat that can ever be seen: what lies inside his head is dropped (a hood and a helmet are
 * built solid), and so is the patch under his chin, which would share a plane with the head's own.
 */
function outsideOnly(geo: THREE.BufferGeometry, vu: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const old = geo.getIndex()!;
  const e = 1e-4;
  const half = (H / 2) * vu + e;
  const keep: number[] = [];
  // (Six indices to a face, its four corners in a row: render/voxel.ts meshVoxels. The cells right
  // at the edge of the opening stay: a sliver of them shows round his face.)
  for (let q = 0; q * 6 < old.count; q++) {
    let inside = true;
    let under = true;
    for (let k = q * 4; k < q * 4 + 4; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = Math.abs(pos.getZ(k));
      const over = Math.abs(x) <= half && z <= half;
      inside &&= over && x <= half - vu && z <= half - vu && y >= -e && y <= H * vu + e;
      under &&= over && Math.abs(y) <= e;
    }
    if (!inside && !under) keep.push(q);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.getAttribute(name);
    const n = a.itemSize;
    const data = new Float32Array(keep.length * 4 * n);
    keep.forEach((q, i) => data.set((a.array as Float32Array).subarray(q * 4 * n, (q + 1) * 4 * n), i * 4 * n));
    out.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  }
  const idx: number[] = [];
  keep.forEach((q, i) => {
    for (let k = 0; k < 6; k++) idx.push(old.getX(q * 6 + k) - q * 4 + i * 4);
  });
  out.setIndex(idx);
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}

/** A ring of cells round the head at row `y`, `out` voxels outside the skin cube. */
function ring(out: Vox[], y: number, r: number, cell: (x: number, z: number, i: number) => Cell | null): void {
  let i = 0;
  for (let x = -r; x <= F + r; x++) {
    for (let z = -r; z <= F + r; z++) {
      if (x !== -r && x !== F + r && z !== -r && z !== F + r) continue;
      const c = cell(x, z, i++);
      if (c !== null) out.push({ x, y, z, c: C(c), f: X(c) });
    }
  }
}

/** Points rising from a crown band (the corners and the middle of each side). */
function points(out: Vox[], y: number, r: number, h: number, c: Cell, tip: Cell): void {
  const spots: readonly [number, number][] = [[-r, -r], [-r, F + r], [F + r, -r], [F + r, F + r], [-r, M], [F + r, M], [M, -r], [M, F + r]];
  for (const [x, z] of spots) {
    for (let k = 1; k <= h; k++) out.push({ x, y: y + k, z, c: C(k === h ? tip : c), f: X(k === h ? tip : c) });
  }
}

/**
 * A dinosaur hood: his face looks out of its open mouth. Rust like the Dino kit, a pale lip, teeth over the brow and
 * under the chin, two big eyes on top and spikes over the crown and down the back.
 */
function dinoHood(out: Vox[]): void {
  const put = (x: number, y: number, z: number, c: Cell) => out.push({ x, y, z, c: C(c), f: X(c) });
  const hide = (x: number, y: number, z: number): number => {
    const k = (x + z + 40 + ((y >> 1) % 2) * 2) % 4;
    return y % 2 === 0 ? (k === 0 ? 0xf0a03c : k === 2 ? 0x9c4a1a : 0xc96a2a) : 0xc96a2a;
  };
  // The hood itself, solid (what is inside his head never shows, and has no faces to draw).
  for (let y = 0; y <= H + 1; y++) {
    for (let x = -1; x <= F; x++) {
      for (let z = -1; z <= H; z++) {
        const edge = z === -1 || z === H;
        if (y === H + 1 && (edge || x === -1)) continue;
        if (x === F && !edge && y < 7) continue;
        put(x, y, z, x === F && edge && y < 8 ? 0xf6dfae : hide(x, y, z));
      }
    }
  }
  // The snout over the brow, its nostrils, and the teeth hanging from it.
  for (let x = F + 1; x <= F + 2; x++) {
    for (let y = 7; y <= H; y++) {
      for (let z = 0; z <= F; z++) {
        if (x === F + 2 && (z === 0 || z === F)) continue;
        if (y === H && x === F + 2 && (z < 2 || z > F - 2)) continue;
        put(x, y, z, y === 7 ? 0xf6dfae : x === F + 2 && y === 8 && (z === 2 || z === F - 2) ? 0x3a1a0c : hide(x, y, z));
      }
    }
  }
  for (const z of [1, M, F - 1]) put(F + 2, 6, z, 0xffffff);
  for (const z of [0, F]) put(F + 1, 6, z, 0xffffff);
  // The bottom jaw under the chin, two teeth standing up from it.
  for (let x = F + 1; x <= F + 2; x++) for (let z = 1; z < F; z++) put(x, 0, z, 0xf6dfae);
  for (const z of [1, F - 1]) put(F + 2, 1, z, 0xffffff);
  // The eyes: yellow, a black slit and a glint, under heavy lids.
  for (const z0 of [0, F - 2]) {
    for (let z = z0; z < z0 + 3; z++) {
      for (let x = F - 3; x <= F - 1; x++) for (let y = H + 2; y <= H + 4; y++) {
        const front = x === F - 1;
        const mid = z === z0 + 1;
        put(x, y, z, y === H + 4 || !front ? hide(x, y, z) : mid ? 0x16161c : y === H + 3 && z === z0 ? 0xffffff : 0xffe03a);
      }
    }
  }
  // Room at the back for a bun, then the spikes: over the crown and down the back.
  for (let y = 7; y <= H; y++) for (let z = M - 1; z <= M + 1; z++) put(-2, y, z, hide(-2, y, z));
  for (const [x, y] of [[2, H + 2], [3, H + 2], [2, H + 3], [-3, 9], [-3, 8], [-4, 9], [-2, 5], [-2, 4], [-3, 5], [-2, 2], [-2, 1], [-3, 2]] as const) put(x, y, M, 0xffe08a);
}

/**
 * An old brass diving helmet: a round bell with a big round window his face looks out of, its rim proud and riveted, a
 * smaller port each side, a bolted collar and a valve on top.
 */
function diverHelm(out: Vox[]): void {
  const put = (x: number, y: number, z: number, c: Cell) => out.push({ x, y, z, c: C(c), f: X(c) });
  const brass: Cell = [0xcc9022, FX.metal];
  const dark: Cell = [0x8a5a14, FX.metal];
  const lite: Cell = [0xffdc80, FX.metal];
  const CY = 4;
  // The bell's half width at row y: straight up past the brow, then a dome with room in it for the biggest afro.
  const half = (y: number): number => (y <= H ? 6.5 : 6.5 * Math.sqrt(1 - ((y - 8.9) / 5.7) ** 2));
  for (let y = 0; y <= H + 4; y++) {
    const r3 = half(y) ** 3;
    for (let x = -2; x <= F + 2; x++) {
      for (let z = -2; z <= F + 2; z++) {
        const a = Math.abs(x - M), b = Math.abs(z - M);
        if (a * a * a + b * b * b > r3) continue;
        // The window: open right to his face.
        if (x >= F && Math.hypot(y - CY, z - M) < 3.65) continue;
        // The side ports: dark sea glass.
        const port = Math.hypot(y - CY, x - M) < 1.6 && b > 5;
        put(x, y, z, port ? (y === CY + 1 ? 0x8ff0ea : 0x16606a) : y === H ? dark : brass);
      }
    }
  }
  // The rims, a cell proud of the bell, a rivet every other step round the big one.
  for (let y = 0; y <= 9; y++) {
    for (let k = -1; k <= F + 1; k++) {
      const q = Math.hypot(y - CY, k - M);
      if (q >= 3.65 && q < 4.75) put(F + 3, y, k, (y + k) % 3 === 0 ? dark : lite);
      if (q >= 1.6 && q < 2.75) for (const z of [-3, F + 3]) put(k, y, z, lite);
    }
  }
  // The valve on top.
  for (let x = M - 1; x <= M + 1; x++) for (let z = M - 1; z <= M + 1; z++) put(x, H + 5, z, lite);
  put(M, H + 6, M, dark);
}

/**
 * Somebody dropped a cone on him: a pink scoop squashed over his hair and dripping down it, sprinkles, and the wafer
 * cone standing point up on top.
 */
function iceCreamHat(out: Vox[]): void {
  const put = (x: number, y: number, z: number, c: Cell) => out.push({ x, y, z, c: C(c), f: X(c) });
  const ice = (x: number, y: number, z: number): number => {
    const h = cellHash(x, y, z);
    if (h > 0.86) return [0xffe14a, 0x7ff0d8, 0xffffff, 0xb07cff][Math.floor(h * 100) % 4];
    return y >= H + 1 && x + z < 6 ? 0xffb4da : 0xff86c0;
  };
  // The scoop: a fat dome, round at the corners.
  for (let y = H; y <= H + 2; y++) {
    const r = [6.0, 6.0, 5.4][y - H];
    for (let x = -1; x <= F + 1; x++) for (let z = -1; z <= F + 1; z++) {
      const a = Math.abs(x - M), b = Math.abs(z - M);
      if (a * a * a + b * b * b <= r ** 3) put(x, y, z, ice(x, y, z));
    }
  }
  // The drips, all round the edge, each its own length (short over the eyes).
  ring(out, 8, 1, (x, z) => ((x === -1 || x === F + 1) && (z === -1 || z === F + 1) ? null : 0xff86c0));
  for (let k = 0; k <= F; k++) {
    const len = [2, 0, 1, 3, 1, 0, 2, 1, 3][k];
    for (const [x, z, max] of [[F + 1, k, 1], [k, -1, 3], [F - k, F + 1, 3], [-1, F - k, 4]] as const) {
      for (let n = 1; n <= Math.min(len, max); n++) put(x, 8 - n, z, 0xff86c0);
    }
  }
  // (A fat drip down the back, over a bun if he has one.)
  for (let y = 6; y <= H; y++) for (let z = M - 1; z <= M + 1; z++) if (y > 6 || z === M) put(-2, y, z, 0xff86c0);
  // The cone, point up, golden wafer squares (the Candy kit's shorts are the same) with a pale rim round its mouth.
  for (let k = 0; k < 8; k++) {
    const r = [4.3, 3.2, 3.2, 2.3, 2.3, 1.5, 1.5, 0.5][k];
    for (let x = 0; x <= F; x++) for (let z = 0; z <= F; z++) {
      if (Math.hypot(x - M, z - M) <= r) put(x, H + 3 + k, z, k === 0 ? 0xffe0a0 : (x + z + k) % 2 === 0 ? 0xf6c272 : 0xdb9a48);
    }
  }
}

const geoCache = new Map<string, THREE.BufferGeometry | null>();

/** The headgear look `id` as a mesh geometry in head space (null: not a headgear look). Cached. */
export function headgearGeometry(id: string, vu: number): THREE.BufferGeometry | null {
  const key = `head|${id}|${vu}`;
  if (geoCache.has(key)) return geoCache.get(key)!;
  const v: Vox[] = [];
  switch (id) {
    case 'headband': {
      ring(v, 6, 1, () => [0xff3c9e, FX.glow]);
      ring(v, 7, 1, (x) => (x === F + 1 ? [0xffffff, 0] : [0xff3c9e, FX.glow]));
      // Two tails at the back.
      for (const z of [M - 1, M + 1]) for (let k = 0; k < 3; k++) v.push({ x: -2 - k, y: 6 - (k >> 1), z, c: 0xff3c9e, f: FX.glow });
      break;
    }
    case 'sweatband':
      ring(v, 6, 1, (x, z) => [0xec4a3e, 0xfbfbf4, 0x2f7be8][(x + z + 30) % 3]);
      break;
    case 'halo': {
      for (let x = -2; x <= 10; x++) for (let z = -2; z <= 10; z++) {
        const d = Math.hypot(x - M, z - M);
        if (d >= 4.2 && d <= 5.6) v.push({ x, y: 13, z, c: 0xffe45c, f: FX.lit });
      }
      break;
    }
    case 'icecrown':
      ring(v, H, 0, (x, z) => [(x + z) % 2 ? 0xd6f3ff : 0x8fd8ff, FX.iri]);
      points(v, H, 0, 3, [0xd6f3ff, FX.iri], [0xffffff, FX.iri]);
      break;
    case 'crown': {
      ring(v, H, 0, () => [0xffc23a, FX.metal]);
      ring(v, H + 1, 0, (x, z) => ((x === M || z === M) && (x === 0 || x === F || z === 0 || z === F) ? [0xec4a3e, FX.lit] : [0xffd23a, FX.metal]));
      points(v, H + 1, 0, 2, [0xffd23a, FX.metal], [0xfff0b0, FX.metal]);
      // A blue gem on the front.
      v.push({ x: F + 1, y: H + 1, z: M, c: 0x2f7be8, f: FX.lit });
      break;
    }
    case 'pass01': {
      // Bobble hat: blue and white stripes, a big white pom pom.
      for (let y = 6; y <= H + 1; y++) {
        const r = y >= H + 1 ? -1 : 1;
        if (r < 0) {
          for (let x = 0; x <= F; x++) for (let z = 0; z <= F; z++) v.push({ x, y, z, c: 0x2f7be8, f: 0 });
        } else ring(v, y, y >= H ? 0 : 1, () => (y <= 7 ? 0xfbfbf4 : y % 2 ? 0x2f7be8 : 0x5cc8f5));
      }
      for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) for (let y = H + 2; y <= H + 4; y++) v.push({ x, y, z, c: 0xffffff, f: 0 });
      break;
    }
    case 'pass03':
      ring(v, 8, 1, (x, z, i) => (i % 3 === 0 ? 0xff8ad0 : i % 3 === 1 ? 0xffd23a : (x + z) % 2 ? 0xfbfbf4 : 0x5ab84a));
      ring(v, 9, 1, (_x, _z, i) => (i % 4 === 0 ? 0xff8ad0 : null));
      break;
    case 'pass07': {
      ring(v, 6, 1, () => 0xe8241a);
      for (let x = F + 2; x <= F + 4; x++) for (let z = 0; z <= F; z++) v.push({ x, y: 6, z, c: x === F + 4 ? 0xfbfbf4 : 0xe8241a, f: 0 });
      break;
    }
    case 'pass12': {
      // A red festive hat with a white band, the tip flopped to one side with a white bobble.
      ring(v, 7, 1, () => 0xfbfbf4);
      for (let y = 8; y <= 12; y++) {
        const shrink = y - 8;
        const lean = Math.floor(shrink / 2);
        for (let x = shrink; x <= F - shrink; x++) for (let z = shrink + lean; z <= F - shrink + lean; z++) {
          if (x === shrink || x === F - shrink || z === shrink + lean || z === F - shrink + lean || y === 12) v.push({ x, y, z, c: 0xd8241a, f: 0 });
        }
      }
      for (let x = 3; x <= 5; x++) for (let z = 6; z <= 8; z++) v.push({ x, y: 13, z, c: 0xffffff, f: 0 });
      break;
    }
    case 'propeller': {
      // Club Pass award: a beanie in four bright panels with a peak at the front, and a two blade propeller on a
      // little stalk on top. It sits over any hair the game draws (his own reaches row H + 1, inside the band at
      // r 1), and the mesh is built a touch over size (below) so no face of it lies in a face of the hair under it.
      const panel = (x: number, z: number): number => [0xffd23a, 0x2bb5a8, 0xff5ca8, 0xff8a2b][(x < M ? 0 : 1) + (z < M ? 0 : 2)];
      ring(v, H + 1, 1, (x, z) => panel(x, z));
      for (let x = -1; x <= F + 1; x++) for (let z = -1; z <= F + 1; z++) v.push({ x, y: H + 2, z, c: panel(x, z), f: 0 });
      for (let x = 0; x <= F; x++) for (let z = 0; z <= F; z++) v.push({ x, y: H + 3, z, c: panel(x, z), f: 0 });
      // The peak, sticking out over the face.
      for (let x = F + 2; x <= F + 3; x++) for (let z = 1; z < F; z++) v.push({ x, y: H + 1, z, c: 0x2bb5a8, f: 0 });
      // Hub and blades on top (each blade two cells wide and five long, twisted a cell at the tip so it reads as a
      // propeller, not a bar).
      v.push({ x: M, y: H + 4, z: M, c: 0xffc23a, f: FX.metal });
      for (let k = 1; k <= 5; k++) {
        for (const w of [0, 1]) {
          v.push({ x: M + k, y: H + 4, z: M - w + (k > 3 ? 1 : 0), c: k === 5 ? 0xfff0b0 : 0xffd23a, f: 0 });
          v.push({ x: M - k, y: H + 4, z: M + w - (k > 3 ? 1 : 0), c: k === 5 ? 0xffd2ee : 0xff5ca8, f: 0 });
        }
      }
      const geo = headMesh(v, vu * 1.03);
      geoCache.set(key, geo);
      return geo;
    }
    case 'dinohood':
    case 'diverhelm':
    case 'icecreamhat': {
      if (id === 'dinohood') dinoHood(v);
      else if (id === 'diverhelm') diverHelm(v);
      else iceCreamHat(v);
      // (A touch over size, like the beanie, and a hair lower: worn over any hair without sharing a face with it.)
      const geo = outsideOnly(headMesh(v, vu * 1.03), vu * 1.03).translate(0, -0.05 * vu, 0);
      geoCache.set(key, geo);
      return geo;
    }
    default:
      geoCache.set(key, null);
      return null;
  }
  const geo = headMesh(v, vu);
  geoCache.set(key, geo);
  return geo;
}

/** The shades look `id` as a mesh geometry in head space (null: not a shades look). Cached. */
export function shadesGeometry(id: string, vu: number): THREE.BufferGeometry | null {
  const key = `shades|${id}|${vu}`;
  if (geoCache.has(key)) return geoCache.get(key)!;
  // Lenses over the eyes (rows 4 and 5, each eye 3 wide round z 2 and 6), the bar along the brow (row 6).
  const looks: { [k: string]: { frame: Cell; lens: (z: number, y: number) => Cell | null } } = {
    shades: { frame: 0x16161c, lens: (z, y) => (y === 5 && (z === 1 || z === 5) ? 0xffffff : 0x26262e) },
    // A five-point star over each eye.
    shadestar: {
      frame: [0xff5cb0, FX.lit],
      lens: (z, y) => {
        const dz = Math.abs(z - (z <= 3 ? 2 : 6));
        return y === 4 || (y === 5 && dz === 0) || (y === 3 && dz === 1) ? [0xff5cb0, FX.lit] : null;
      },
    },
    shadegold: { frame: [0xffc23a, FX.metal], lens: (z, y) => [y === 5 && (z === 1 || z === 5) ? 0xfff0b0 : 0xffd23a, FX.metal] },
    pass04: { frame: 0xfbfbf4, lens: (z) => [0xec4a3e, 0xff8a2a, 0xffd23a, 0xffd23a, 0x3cc15a, 0x2f7be8, 0x8a5cf6][z - 1] ?? 0x2f7be8 },
    pass06: { frame: 0xfbfbf4, lens: (z, y) => [y === 5 && (z === 1 || z === 5) ? 0xffd2a8 : 0xff8a2b, FX.metal] },
    // Club Pass award: one wraparound visor (see below), a lit scan line across violet glass.
    cybervisor: { frame: [0xc8d0dc, FX.metal], lens: (_z, y) => (y === 5 ? [0x3cf7ff, FX.lit] : [0x6a2ec8, FX.iri]) },
  };
  const L = looks[id];
  if (!L) {
    geoCache.set(key, null);
    return null;
  }
  const v: Vox[] = [];
  const x = F + 1;
  for (let z = 0; z <= F; z++) v.push({ x, y: 6, z, c: C(L.frame), f: X(L.frame) });
  v.push({ x, y: 5, z: M, c: C(L.frame), f: X(L.frame) });
  for (const zc of [2, 6]) {
    for (let z = zc - 1; z <= zc + 1; z++) {
      for (const y of id === 'shadestar' ? [3, 4, 5] : [4, 5]) {
        const c = L.lens(z, y);
        if (c !== null) v.push({ x, y, z, c: C(c), f: X(c) });
      }
    }
  }
  if (id === 'cybervisor') {
    // One piece of glass right across (between the eyes and out to the edges), wrapping back round both sides.
    for (const z of [0, M, F]) for (const y of [4, 5]) {
      const c = L.lens(z, y)!;
      v.push({ x, y, z, c: C(c), f: X(c) });
    }
    for (let ax = 5; ax <= F; ax++) for (const y of [4, 5]) {
      const c = L.lens(0, y)!;
      v.push({ x: ax, y, z: -1, c: C(c), f: X(c) });
      v.push({ x: ax, y, z: H, c: C(c), f: X(c) });
    }
  }
  // The arms back over the ears.
  for (let ax = 4; ax <= F; ax++) {
    v.push({ x: ax, y: 6, z: -1, c: C(L.frame), f: X(L.frame) });
    v.push({ x: ax, y: 6, z: H, c: C(L.frame), f: X(L.frame) });
  }
  const geo = headMesh(v, vu);
  geoCache.set(key, geo);
  return geo;
}

// ------------------------------------------------------------------ cells painted into the legs and arms

/** A boot cell (leg row 0: x 0..1 the boot, x 2 the toe cap) for boots look `id`, or null (his own boots). */
export function bootCell(id: string | undefined, x: number, z: number): Cell | null {
  switch (id) {
    case 'bootneon': return x === 2 ? [0x3cf7ff, FX.glow] : z === 1 ? [0x3cf7ff, FX.glow] : [0xff3c9e, FX.glow];
    case 'bootgold': return [x === 2 ? 0xfff0b0 : 0xffc23a, FX.metal];
    case 'bootlight': return x === 2 ? [0xff3cf0, FX.lit] : z === 1 ? [0x3cf7ff, FX.lit] : [0xeaf8ff, FX.glow];
    case 'pass02': return x === 2 ? [0xffd23a, FX.metal] : 0x7a5236;
    case 'pass10': return x === 2 ? [0x3cf7ff, FX.glow] : [0x8a55d8, FX.glow];
    // Club Pass award: chrome with a lit stripe, and a jet nozzle at the heel that flickers like a flame.
    case 'jetboots': return x === 0 ? [z === 1 ? 0xffd23a : 0xff8a1a, FX.flicker] : x === 2 ? [0xe6ecf2, FX.metal] : z === 1 ? [0x3cf7ff, FX.glow] : [0xb8c0cc, FX.metal];
    default: return null;
  }
}

/** A keeper glove cell (arm rows 0..1, the hands) for gloves look `id`, or null (the kit's own gloves). */
export function gloveCell(id: string | undefined, x: number, y: number, z: number): Cell | null {
  switch (id) {
    case 'glovepro': return y === 1 ? 0x26262e : x === 0 ? 0xffd23a : 0xf6f4ec;
    case 'glovefire': return y === 0 ? [(x + z) % 2 ? 0xffd23a : 0xff8a1a, FX.flicker] : [0xe8241a, FX.flicker];
    case 'glovegold': return [y === 1 ? 0xe8a82a : 0xffd23a, FX.metal];
    case 'pass08': return y === 1 ? 0xfbfbf4 : 0x1fb3a6;
    case 'pass11': return [y === 0 ? 0xffd23a : 0xff9a1f, FX.lit];
    // Club Pass award: shaggy brown fur, a pink paw pad on the palm and cream claws at the fingertips.
    case 'bearpaws': return y === 0 ? (x === 2 ? 0xfff4d6 : x === 1 ? 0xff9ac4 : 0x7a4a26) : (x + z) % 2 ? 0x7a4a26 : 0x9a6a3e;
    default: return null;
  }
}

/** An armband cell (the captain's left sleeve, one row) for armband look `id`, or null. */
export function armbandCell(id: string | undefined, x: number, z: number): Cell | null {
  switch (id) {
    case 'armband': return x === 1 && z === 0 ? 0x26262e : 0xffd23a;
    case 'armrainbow': return [0xec4a3e, 0xff8a2a, 0xffd23a, 0x3cc15a, 0x2f7be8, 0x8a5cf6][(x * 2 + z) % 6];
    case 'armgold': return [x === 1 ? 0xfff0b0 : 0xffc23a, FX.metal];
    case 'pass05': return x === 1 && z === 0 ? 0xfbfbf4 : [0xffc23a, FX.metal];
    default: return null;
  }
}

/** A wristband cell (the captain's cuffs) for headgear look `id` (only the sweatband set has them), or null. */
export function wristCell(id: string | undefined, x: number, z: number): Cell | null {
  return id === 'sweatband' ? [0xec4a3e, 0xfbfbf4, 0x2f7be8][(x + z) % 3] : null;
}

/** Which slot a look id fills, as far as building goes (hair is painted, headgear and shades are meshes). */
export function isHeadgear(id: string | undefined): boolean {
  return !!id && ['headband', 'sweatband', 'halo', 'icecrown', 'crown', 'pass01', 'pass03', 'pass07', 'pass12', 'propeller', 'dinohood', 'diverhelm', 'icecreamhat'].includes(id);
}

/** 0xRRGGBB moved `k` (0..1) of the way to white: a shine that shows even on black hair. */
function lighten(c: number, k: number): number {
  const ch = (v: number) => Math.round(v + (255 - v) * k);
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
}

function shade(c: number, k: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}
