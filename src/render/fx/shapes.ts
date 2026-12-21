import * as THREE from 'three';
import { buildBallGeometry } from '../characters';
import { VoxelGrid, meshVoxels } from '../voxel';

/**
 * The voxel props the cosmetic effects throw about (render/fx/kit.ts draws each kind as one instanced mesh):
 * popcorn, coins, hearts, balloons, rockets, a mirror ball, a trophy... Every shape is built once, lazily, at
 * one metre across its longest side (so a particle's `size` is its size in metres), and shared by every kit.
 *
 * Colours: a shape drawn in greys is TINTED by its particle's colour (the vertex colour multiplies the instance
 * colour), so one heart serves every palette; a shape drawn in real colours (popcorn, a cone, the trophy) is
 * spawned white and keeps them.
 */

/** Shape ids (indices into SHAPES). */
export const SH = {
  cube: 0, kernel: 1, heart: 2, star: 3, sparkle: 4, note: 5, coin: 6, balloon: 7, flake: 8, gem: 9,
  ring: 10, disc: 11, splat: 12, rocket: 13, leaf: 14, flower: 15, bubble: 16, blob: 17, cloud: 18, cone: 19,
  gift: 20, candy: 21, trophy: 22, sun: 23, mirror: 24, beam: 25, pinata: 26, lava: 27, rock: 28, shard: 29,
  print: 30, volcano: 31, pumpkin: 32, football: 33, beachball: 34, cannon: 35, bucket: 36, glow: 37,
  // Club Pass awards (meta/passAwards.ts): goal explosions, then trails.
  ufo: 38, domino: 39, jackbox: 40, paperplane: 41, vine: 42, whale: 43, ghost: 44,
  butterfly: 45, bee: 46, feather: 47,
  // T REX, KRAKEN and CANDY RAIN (goals.ts), then DINO STOMP and FISH SCHOOL (trails.ts).
  rexhead: 48, rexjaw: 49, rexbody: 50, rextail: 51, rexleg: 52, tentacle: 53, kraken: 54,
  gumbase: 55, gumballs: 56, gumglobe: 57, lolly: 58, dinoprint: 59, fish: 60, fishtail: 61, gumball: 62, sprinkle: 63,
} as const;
export type ShapeId = (typeof SH)[keyof typeof SH];

/** How a kind is drawn: solid (unlit, opaque), glass (see-through: bubbles) or light (additive: lasers, bolts). */
export type ShapeMat = 'solid' | 'glass' | 'light';

interface ShapeDef {
  build: () => THREE.BufferGeometry;
  /** Most of this kind alive at once in one kit (a full pool skips a spawn, never allocates). */
  cap: number;
  mat: ShapeMat;
}

// ------------------------------------------------------------------ builders

/** A pixel-art sprite extruded `depth` voxels: rows top to bottom, each char looked up in `pal` ('.' = empty). */
function sprite(rows: readonly string[], pal: { readonly [c: string]: number }, depth = 1, base = false): THREE.BufferGeometry {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const g = new VoxelGrid(w, h, depth);
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      const c = pal[r[i]];
      if (c !== undefined) for (let d = 0; d < depth; d++) g.set(i, h - 1 - j, d, c);
    }
  });
  const m = Math.max(w, h, depth);
  return meshVoxels(g, { scale: 1 / m, pivot: [w / 2, base ? 0 : h / 2, depth / 2], faceTint: true });
}

/** A solid from a function of the cell (null = empty), `n` cells across its longest side. */
function solid(nx: number, ny: number, nz: number, fn: (x: number, y: number, z: number) => number | null, base = false): THREE.BufferGeometry {
  const g = new VoxelGrid(nx, ny, nz);
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const c = fn(x, y, z);
    if (c !== null) g.set(x, y, z, c);
  }
  const m = Math.max(nx, ny, nz);
  return meshVoxels(g, { scale: 1 / m, pivot: [nx / 2, base ? 0 : ny / 2, nz / 2], faceTint: true });
}

/** A ball of radius `r` cells in an n-cube, coloured by `fn` (or null to carve). */
function ball(n: number, r: number, fn: (dx: number, dy: number, dz: number) => number | null): THREE.BufferGeometry {
  const c = (n - 1) / 2;
  return solid(n, n, n, (x, y, z) => {
    const dx = x - c, dy = y - c, dz = z - c;
    return Math.hypot(dx, dy, dz) <= r ? fn(dx, dy, dz) : null;
  });
}

/**
 * A part of a big creature or machine: a solid hung on its own joint (`pivot`, in cells), its sides and back a shade
 * darker than its face (these are drawn unlit, and a big flat-coloured lump needs its corners to show).
 */
function part(nx: number, ny: number, nz: number, pivot: [number, number, number], fn: (x: number, y: number, z: number) => number | null): THREE.BufferGeometry {
  const g = new VoxelGrid(nx, ny, nz);
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const c = fn(x, y, z);
    if (c !== null) g.set(x, y, z, c);
  }
  const geo = meshVoxels(g, { scale: 1 / Math.max(nx, ny, nz), pivot, faceTint: true });
  const n = geo.getAttribute('normal');
  const c = geo.getAttribute('color');
  for (let i = 0; i < n.count; i++) {
    const k = Math.abs(n.getX(i)) > 0.5 ? 0.88 : n.getZ(i) < -0.5 ? 0.82 : 1;
    if (k !== 1) c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return geo;
}

/** The beam: a 1 x 1 cross-section running from its origin 1 m along +z (scaled along z to any length). */
function beam(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3).fill(1);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

const W = 0xffffff;
const L = 0xe4e4e4;
const M = 0xc4c4c4;
const D = 0x9a9a9a;
const tint = { X: L, W, x: M, o: D };

/** The T REX's hide, stripes, belly, teeth and claws, and the inside of its mouth. */
const REX = { hide: 0xe0702c, lit: 0xf08a42, stripe: 0x9a3a18, belly: 0xffe2b0, tooth: 0xfffdf4, mouth: 0x8a1c34, tongue: 0xff7a92, eye: 0xffe83a, dark: 0x241a20 } as const;
/** The KRAKEN's skin, its dark back, the pale underside and the suckers. */
const KRAK = { skin: 0x9a45d8, back: 0x6f2bb0, lit: 0xb868f0, under: 0xe9b4f6, sucker: 0xfff0f8, dark: 0x1f1430 } as const;
/** Gumballs and lollipops. */
const SWEETS = [0xff3c7e, 0xffd23a, 0x2fb4ff, 0x5fdc4a, 0xff8a2b, 0xb06cff, 0xffffff] as const;

// ------------------------------------------------------------------ the shapes

const SHAPES: readonly ShapeDef[] = [
  // cube
  { cap: 1100, mat: 'solid', build: () => solid(1, 1, 1, () => W) },
  // kernel: a popped kernel, cream puffs round a golden husk.
  {
    cap: 180, mat: 'solid', build: () => solid(4, 4, 4, (x, y, z) => {
      const d = Math.hypot(x - 1.5, y - 1.5, z - 1.5);
      if (d > 2.1 || (x + y * 3 + z * 7) % 5 === 0 && d > 1.6) return null;
      return y === 0 && x === 1 && z === 2 ? 0xe8b04a : (x + y + z) % 3 === 0 ? 0xfff4d6 : (x * y + z) % 4 === 0 ? 0xf6e2b0 : 0xfffaf0;
    }),
  },
  // heart
  { cap: 90, mat: 'solid', build: () => sprite(['.XX.XX.', 'XWXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], tint, 2) },
  // star
  { cap: 260, mat: 'solid', build: () => sprite(['...X...', '..XWX..', 'XXXWXXX', '.XXXXX.', '..XXX..', '.XX.XX.', 'XX...XX'], tint, 2) },
  // sparkle: a four-point twinkle.
  { cap: 160, mat: 'solid', build: () => sprite(['...X...', '...X...', '..XWX..', 'XXWWWXX', '..XWX..', '...X...', '...X...'], tint, 1) },
  // note: a quaver.
  { cap: 50, mat: 'solid', build: () => sprite(['..XX..', '..X.X.', '..X..X', '..X...', '..X...', 'XXX...', 'XXX...', '.X....'], tint, 2) },
  // coin: a thick disc with a rim and a struck mark.
  {
    cap: 160, mat: 'solid', build: () => solid(7, 7, 2, (x, y) => {
      const d = Math.hypot(x - 3, y - 3);
      if (d > 3.3) return null;
      if (d > 2.4) return 0xc7970f;
      return x === 3 && y >= 2 && y <= 4 ? 0xe0b23a : x === 2 && y === 4 ? 0xfff3b0 : 0xffd23a;
    }),
  },
  // balloon: an egg with a highlight, the knot and a bit of string (pivot at the middle of the egg).
  {
    cap: 50, mat: 'solid', build: () => solid(5, 9, 5, (x, y, z) => {
      if (y <= 1) return x === 2 && z === 2 ? (y === 0 ? M : D) : null;
      if (y === 2) return x === 2 && z === 2 ? M : null;
      const e = ((x - 2) / 2.5) ** 2 + ((y - 5.6) / 3.3) ** 2 + ((z - 2) / 2.5) ** 2;
      if (e > 1) return null;
      return x === 1 && y === 7 && z <= 2 ? W : L;
    }),
  },
  // flake
  { cap: 240, mat: 'solid', build: () => sprite(['X..X..X', '.X.X.X.', '..XWX..', 'XXWWWXX', '..XWX..', '.X.X.X.', 'X..X..X'], tint, 1) },
  // gem: a cut diamond, table up.
  {
    cap: 100, mat: 'solid', build: () => solid(7, 6, 7, (x, y, z) => {
      const r = [0.6, 1.4, 2.3, 3.2, 3.2, 2.2][y];
      const d = Math.abs(x - 3) + Math.abs(z - 3) * 0.9;
      if (d > r * 1.15) return null;
      if (y >= 4) return (x + z) % 2 ? W : 0xdff6ff;
      return (x + z + y) % 2 ? 0xb8ecff : 0xd6f5ff;
    }),
  },
  // ring: a hoop in the sprite plane (flat on the ground or facing the lens).
  {
    cap: 56, mat: 'solid', build: () => solid(24, 24, 1, (x, y) => {
      // (A thin band: a shockwave many metres across mustn't become a wall.)
      const d = Math.hypot(x - 11.5, y - 11.5);
      return d >= 10.4 && d <= 11.9 ? W : null;
    }),
  },
  // disc: a scorch mark, a puddle, a dance floor tile.
  { cap: 30, mat: 'solid', build: () => solid(10, 10, 1, (x, y) => (Math.hypot(x - 4.5, y - 4.5) <= 4.9 ? ((x * 7 + y * 3) % 5 ? L : M) : null)) },
  // splat
  { cap: 70, mat: 'solid', build: () => sprite(['...X.....', '.XXXX..X.', 'XXXXXX...', '.XXXWXXX.', 'XXXWXXXX.', '.XXXXXX..', '..XXXXXX.', 'X..XX....', '.....X...'], tint, 1) },
  // rocket: along +z (it flies nose first), stick at the back.
  {
    cap: 16, mat: 'solid', build: () => solid(3, 3, 10, (x, y, z) => {
      const c = x === 1 && y === 1;
      if (z <= 1) return c ? 0x8a5a36 : null;
      if (z === 2) return c ? 0x6a6a72 : null;
      if (z >= 9) return c ? W : null;
      if (z === 8) return x === 1 || y === 1 ? W : null;
      return z === 5 ? W : L;
    }),
  },
  // leaf
  { cap: 240, mat: 'solid', build: () => sprite(['....XX', '..XXXo', '.XXXoX', 'XXXoX.', 'XXoX..', 'o.....'], tint, 1) },
  // flower: petals, a heart and a stem (pivot at the stem's foot).
  { cap: 90, mat: 'solid', build: () => sprite(['.X.X.', 'XXXXX', '.XYX.', 'XXXXX', '.X.X.', '..G..', '.GG..', '..G..'], { X: W, Y: 0xffd23a, G: 0x6fcf4a }, 1, true) },
  // bubble (drawn see-through)
  { cap: 80, mat: 'glass', build: () => ball(6, 2.9, (dx, dy, dz) => (dx < -0.5 && dy > 0.5 && dz > 0 ? W : M)) },
  // blob: a round lump (puffs, snowballs, slime, water).
  { cap: 320, mat: 'solid', build: () => ball(5, 2.4, (dx, dy) => (dy > 0.8 && dx < 0 ? W : L)) },
  // cloud
  {
    cap: 30, mat: 'solid', build: () => solid(12, 6, 6, (x, y, z) => {
      const a = Math.hypot(x - 3, y - 2, z - 2.5) <= 2.4;
      const b = Math.hypot(x - 6, y - 3, z - 2.5) <= 3;
      const c = Math.hypot(x - 9, y - 2, z - 2.5) <= 2.3;
      return a || b || c ? (y <= 1 ? 0xd6dde6 : W) : null;
    }),
  },
  // cone: a training cone (pivot at its base).
  {
    cap: 36, mat: 'solid', build: () => solid(5, 6, 5, (x, y, z) => {
      if (y === 0) return 0xd86a1a;
      const r = [0, 2, 1.6, 1.2, 0.9, 0.5][y];
      if (Math.max(Math.abs(x - 2), Math.abs(z - 2)) > r) return null;
      return y === 3 ? W : 0xff8a2b;
    }, true),
  },
  // gift: a box with a ribbon cross and a bow.
  {
    cap: 50, mat: 'solid', build: () => solid(5, 7, 5, (x, y, z) => {
      if (y >= 5) return y === 5 ? ((x === 1 || x === 3) && z === 2 ? W : null) : (x === 0 || x === 4) && z === 2 ? W : null;
      return x === 2 || z === 2 ? W : 0xb4b4b4;
    }),
  },
  // candy: a wrapped sweet.
  { cap: 100, mat: 'solid', build: () => sprite(['X.XXX.X', 'XXXWXXX', 'X.XXX.X'], tint, 2) },
  // trophy: a gold cup with handles on a plinth (pivot at its base).
  {
    cap: 3, mat: 'solid', build: () => solid(9, 11, 9, (x, y, z) => {
      const dx = x - 4, dz = z - 4;
      const r = Math.hypot(dx, dz);
      if (y <= 1) return Math.max(Math.abs(dx), Math.abs(dz)) <= 3 ? (y === 0 ? 0x5a3a20 : 0x7a5236) : null;
      if (y <= 4) return r <= (y === 2 ? 1.6 : 0.8) ? 0xe0b23a : null;
      if (y <= 10) {
        const cup = r <= [0, 0, 0, 0, 0, 2, 2.6, 3, 3.3, 3.5, 3.6][y];
        const hollow = y === 10 && r < 2.6;
        const handle = Math.abs(dz) < 0.6 && Math.abs(dx) === 4 && y >= 6 && y <= 9 && y !== 6;
        if ((cup && !hollow) || handle) return x <= 3 && y >= 7 && z <= 4 ? 0xfff0b0 : 0xffc23a;
        if (y === 10 && hollow) return null;
      }
      return null;
    }, true),
  },
  // sun: a happy voxel sun (the rays are separate particles).
  {
    cap: 6, mat: 'solid', build: () => solid(11, 11, 2, (x, y, z) => {
      const d = Math.hypot(x - 5, y - 5);
      if (d > 5.3) return null;
      if (z === 1 && ((x === 3 || x === 7) && y === 6)) return 0x26262e;
      if (z === 1 && ((y === 3 && x >= 4 && x <= 6) || (y === 4 && (x === 3 || x === 7)))) return 0x8a3a10;
      if (z === 1 && y === 4 && (x === 2 || x === 8)) return 0xff8a8a;
      return d > 4.3 ? 0xff9a1f : 0xffd23a;
    }),
  },
  // mirror: the disco ball's tiles.
  { cap: 3, mat: 'solid', build: () => ball(8, 3.9, (dx, dy, dz) => [W, 0xc9d1dc, 0x9aa3b2, 0xe8eef6][(Math.round(dx + 9) + Math.round(dy + 9) * 2 + Math.round(dz + 9)) % 4]) },
  // beam (additive light)
  { cap: 110, mat: 'light', build: beam },
  // pinata: a striped paper star.
  {
    cap: 3, mat: 'solid', build: () => {
      const rows = ['....X....', '....X....', '...XXX...', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '..XXXXX..', '.XXX.XXX.', 'XX.....XX'];
      const stripes = [0xff5c9e, 0xffd23a, 0x3cf7ff, 0x7ae05a, 0xff8a2b, 0xb08cff, 0xff5c9e, 0xffd23a, 0x3cf7ff];
      const pal: { [c: string]: number } = {};
      return sprite(rows.map((r, j) => r.replace(/X/g, String.fromCharCode(65 + j))), (() => {
        stripes.forEach((c, j) => (pal[String.fromCharCode(65 + j)] = c));
        return pal;
      })(), 3);
    },
  },
  // lava: a glowing lump with a dark crust.
  {
    cap: 100, mat: 'solid', build: () => solid(4, 4, 4, (x, y, z) => {
      const d = Math.hypot(x - 1.5, y - 1.5, z - 1.5);
      if (d > 2.1) return null;
      return d < 1.2 ? 0xffe45c : (x + y * 2 + z) % 3 === 0 ? 0x4a2a1e : 0xff7a1a;
    }),
  },
  // rock
  {
    cap: 80, mat: 'solid', build: () => solid(5, 5, 5, (x, y, z) => {
      const d = Math.hypot(x - 2, (y - 2) * 1.15, z - 2);
      if (d > 2.4 || (x + z * 3 + y * 5) % 7 === 0 && d > 1.8) return null;
      return (x + y + z) % 3 === 0 ? 0x5a4a44 : (x * z) % 3 === 0 ? 0x7a6a62 : 0x6a5a52;
    }),
  },
  // shard: a sliver of ice.
  { cap: 200, mat: 'solid', build: () => solid(2, 5, 1, (x, y) => (y === 4 && x === 1 ? null : y >= 3 ? W : x === 0 ? L : M)) },
  // print: a boot print (flat on the grass).
  { cap: 50, mat: 'solid', build: () => sprite(['.XX', 'XXX', 'XXX', 'XX.', '...', 'XX.', 'XX.'], tint, 1) },
  // volcano: a cone with lava in the crater and down one side (pivot at its base).
  {
    cap: 2, mat: 'solid', build: () => solid(11, 7, 11, (x, y, z) => {
      const r = 5.3 - y * 0.62;
      const dx = x - 5, dz = z - 5;
      const d = Math.hypot(dx, dz);
      if (d > r) return null;
      if (y >= 5 && d < 1.3) return 0xffd23a;
      if (y === 6 && d < 2.2) return 0xff7a1a;
      if (dx > 0 && Math.abs(dz) < 0.7 && d > r - 1.2) return 0xff9a1f;
      return (x + y + z) % 3 === 0 ? 0x5a3a20 : 0x7a5236;
    }, true),
  },
  // pumpkin
  {
    cap: 16, mat: 'solid', build: () => solid(7, 6, 7, (x, y, z) => {
      if (y === 5) return x === 3 && z === 3 ? 0x3c8a2a : null;
      const e = ((x - 3) / 3.4) ** 2 + ((y - 2.3) / 2.6) ** 2 + ((z - 3) / 3.4) ** 2;
      if (e > 1) return null;
      return (Math.round(Math.atan2(z - 3, x - 3) * 2.5) & 1) === 0 ? 0xff8a2b : 0xe8661a;
    }),
  },
  // football: the match ball's own look.
  { cap: 60, mat: 'solid', build: () => buildBallGeometry(0.5, 'classic') },
  // beachball
  { cap: 16, mat: 'solid', build: () => buildBallGeometry(0.5, 'beach') },
  // cannon: a confetti cannon, muzzle along +z.
  {
    cap: 4, mat: 'solid', build: () => solid(4, 4, 7, (x, y, z) => {
      const r = Math.hypot(x - 1.5, y - 1.5);
      if (r > 2) return null;
      if (z === 6 && r < 1.1) return 0x26262e;
      return z === 2 || z === 5 ? 0xec4a3e : z === 0 ? 0x9a9a9a : W;
    }),
  },
  // bucket: a striped popcorn bucket heaped with kernels (pivot at its base).
  {
    cap: 2, mat: 'solid', build: () => solid(9, 11, 9, (x, y, z) => {
      const dx = x - 4, dz = z - 4;
      const r = Math.hypot(dx, dz);
      if (y <= 7) {
        if (r > 2.6 + y * 0.22) return null;
        return (Math.round(Math.atan2(dz, dx) * 2.2) & 1) === 0 ? 0xec4a3e : 0xfbfbf4;
      }
      const top = 4.2 - (y - 7) * 1.25;
      if (r > top) return null;
      return (x + y + z) % 3 === 0 ? 0xf6e2b0 : 0xfffaf0;
    }, true),
  },
  // glow: a soft round light (additive: flashes, the star's core). Smooth, not voxel: light has no edges.
  {
    cap: 40, mat: 'light', build: () => {
      const g = new THREE.IcosahedronGeometry(0.5, 2);
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
      return g;
    },
  },

  // ---------------------------------------------------------------- Club Pass awards (meta/passAwards.ts)

  // ufo: a flying saucer (real colours): a glass dome on a silver hull, a band of rim lights round its widest
  // part (they turn as it spins) and the tractor lamp underneath.
  {
    cap: 3, mat: 'solid', build: () => solid(15, 7, 15, (x, y, z) => {
      const dx = x - 7, dz = z - 7;
      const r = Math.hypot(dx, dz);
      switch (y) {
        case 0: return r <= 1.6 ? 0xd8ffb0 : r <= 2.7 ? 0x8a93a3 : null;
        case 1: return r <= 1.6 ? 0x9cff6a : r <= 5 ? 0x9aa3b2 : null;
        case 2: {
          if (r > 7.3) return null;
          if (r <= 6.2) return 0xb4bcc8;
          const sector = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 12) % 12;
          return sector % 2 ? 0xdde3ec : [0xfff23c, 0x3cf7ff, 0xff3cf0][(sector / 2) % 3];
        }
        case 3: return r <= 6.3 ? (r > 5.3 ? 0xc8d0dc : 0xe6ebf2) : null;
        case 4: return r <= 3.2 ? 0x8fe3ff : r <= 4.6 ? 0xf2f5fa : null;
        case 5: return r <= 3 ? (dx < -0.5 && dz > 0.5 ? 0xe6fbff : 0x8fe3ff) : null;
        default: return r <= 2 ? 0xb8f0ff : null;
      }
    }),
  },
  // domino: a giant domino (real colours), four and five, standing on its foot (pivot at its base) and toppling
  // along its +z.
  {
    cap: 40, mat: 'solid', build: () => {
      const rows = ['.WWW.', 'WKWKW', 'WWWWW', 'WKWKW', 'WWWWW', 'WKKKW', 'WWWWW', 'WKWKW', 'WWKWW', 'WKWKW', '.WWW.'];
      return solid(5, 11, 2, (x, y) => {
        const c = rows[10 - y][x];
        return c === '.' ? null : c === 'K' ? 0x26262e : 0xfbfbf4;
      }, true);
    },
  },
  // jackbox: the jack-in-the-box's spring buddy (real colours): a round green head with big googly eyes, rosy
  // cheeks and a grin on a silver coil. Pivot at the coil's foot; the face looks along +z.
  {
    cap: 3, mat: 'solid', build: () => solid(11, 19, 11, (x, y, z) => {
      const dx = x - 5, dz = z - 5;
      const r = Math.hypot(dx, dz);
      if (y <= 8) {
        if (y === 0) return r <= 2.6 ? 0x8a93a3 : null;
        if (y === 8) return r <= 1.5 ? 0xaab2c0 : null;
        if (y % 3 === 0) return null;
        return r >= 1.6 && r <= 2.9 ? (y % 3 === 1 ? 0xe4e8f0 : 0xb4bcc8) : null;
      }
      // Googly eyes: white ovals standing proud of the face, the pupils rolled different ways.
      for (const ex of [3, 7]) {
        if (z >= 9 && Math.hypot(x - ex, y - 14.5) <= 1.6) return (x === 2 && y === 14) || (x === 8 && y === 15) ? 0x26262e : 0xffffff;
      }
      const dy = y - 13.4;
      if (Math.hypot(dx, dy, dz) > 4.9) return null;
      if (dz > 0 && Math.hypot(dx, dy, dz + 1.2) > 4.9) {
        if ((y === 11 && x >= 3 && x <= 7) || (y === 12 && (x === 2 || x === 8))) return 0x26262e;
        if (y === 10 && x >= 4 && x <= 6) return 0xff6a9a;
        if (y === 12 && (x === 1 || x === 9)) return 0xff9ab8;
      }
      return dy > 2.5 && dx < 0 ? 0xa8f07a : dy < -3 ? 0x5cc84a : 0x7ae05a;
    }, true),
  },
  // paperplane: a folded paper dart (tinted), nose along +z (it flies nose first), the fold under it and the
  // wing tips turned up.
  {
    cap: 40, mat: 'solid', build: () => solid(9, 3, 12, (x, y, z) => {
      const ax = Math.abs(x - 4);
      if (ax > (4.6 * (11 - z)) / 11 + 0.01) return null;
      if (y === 0) return ax === 0 && z >= 1 && z <= 9 ? M : null;
      if (y === 1) return ax >= 3 ? null : ax === 0 ? L : W;
      return ax >= 3 ? W : null;
    }),
  },
  // vine: a length of beanstalk (real colours), a fat stem twisted with lighter stripes; stacked turning, a stalk.
  {
    cap: 80, mat: 'solid', build: () => solid(6, 4, 6, (x, y, z) => {
      const dx = x - 2.5, dz = z - 2.5;
      if (Math.hypot(dx, dz) > 2.9) return null;
      const band = (Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 6) + y) % 3;
      return band === 0 ? 0x5cd870 : band === 1 ? 0x3cc15a : 0x2a8a3a;
    }),
  },
  // whale: a big friendly whale (real colours), nose along +z: a blue back, a pale grooved belly, a smile, a
  // blowhole, flippers, and its tail swept up into the flukes.
  {
    cap: 3, mat: 'solid', build: () => solid(11, 10, 22, (x, y, z) => {
      const dx = x - 5, ax = Math.abs(dx);
      const FIN = 0x2a6ad0;
      if (z <= 2) {
        const fy = 7.5 + (2 - z) * 0.9;
        if (Math.abs(y - fy) > 0.6) return null;
        return z === 2 ? (ax <= 2.5 ? FIN : null) : z === 1 ? (ax <= 4 ? FIN : null) : ax >= 2 && ax <= 5 ? FIN : null;
      }
      const body = (dx / 4.4) ** 2 + ((y - 4.5) / 4.2) ** 2 + ((z - 13.5) / 8.5) ** 2 <= 1;
      const ty = 4.6 + (6 - z) * 0.7;
      const tail = z <= 6 && Math.hypot(dx, y - ty) <= 0.9 + (z - 2) * 0.4;
      const fin = ax >= 3 && (y === 1 || y === 2) && z >= 11 && z <= 13 && !(z === 13 && ax === 5);
      if (!body && !tail && !fin) return null;
      if (fin && !body) return FIN;
      if (z >= 17 && y === 3) return 0x1c3f86;
      if (z === 16 && y === 4 && ax >= 3) return 0x1c3f86;
      if (ax >= 3 && (z === 17 || z === 18) && (y === 5 || y === 6)) return z === 18 && y === 5 ? 0x1a1a2a : 0xffffff;
      if (ax >= 3 && (z === 14 || z === 15) && y === 4) return 0xff9ab8;
      if (dx === 0 && y === 8 && z === 15) return 0x1c3f86;
      if (y <= 2 && z >= 8) return z >= 12 && y <= 1 && z % 2 === 0 ? 0x86c9ef : 0xa8e4ff;
      return y >= 7 && z >= 12 ? 0x4f95f2 : 0x2f7be8;
    }),
  },
  // ghost: a friendly little ghost (tinted, drawn facing the lens): a round head, big dark eyes, rosy cheeks, a
  // tiny smile and a wavy hem.
  {
    cap: 24, mat: 'solid', build: () => sprite(
      ['...XXX...', '.XXXXXXX.', 'XXXXXXXXX', 'XXKKXKKXX', 'XXKKXKKXX', 'XXKKXKKXX', 'XpXXXXXpX', 'XXXKXKXXX', 'xxxxKxxxx', 'xxxxxxxxx', 'xx.xxx.xx', 'x...x...x'],
      { X: W, x: L, K: 0x26262e, p: 0xffb4c8 }, 2),
  },
  // butterfly: ONE wing (tinted), flat, its root on the pivot (the grid's left half is empty) so a pair of them
  // flaps about the body: the forewing ahead (+z), the hindwing behind, a dark spot on each and the body down the root.
  {
    cap: 60, mat: 'solid', build: () => {
      const rows = ['.EEEE', 'BFFFE', 'BFSFE', 'BFFE.', 'BEE..', 'BFFE.', 'BFSE.', '.EE..'];
      const col: { readonly [c: string]: number } = { E: M, F: W, S: 0x5a5068, B: 0x34303c };
      return solid(10, 1, 8, (x, _y, z) => (x < 5 ? null : col[rows[7 - z][x - 5]] ?? null));
    },
  },
  // bee: a chunky striped bee (real colours), nose along +z, two little white wings up top and a sting.
  {
    cap: 40, mat: 'solid', build: () => solid(7, 6, 8, (x, y, z) => {
      const K = 0x26262e, Y = 0xffd23a, WING = 0xeef6ff;
      if (y === 4) return (z === 3 || z === 4) && (x === 1 || x === 2 || x === 4 || x === 5) ? WING : null;
      if (y === 5) return z >= 2 && z <= 4 && (x <= 1 || x >= 5) ? WING : null;
      if (z === 0) return x === 3 && y === 1 ? K : null;
      if (z === 7) {
        if (x < 2 || x > 4 || y < 1) return null;
        return y === 3 && x !== 3 ? W : K;
      }
      if (x < 1 || x > 5 || ((x === 1 || x === 5) && (y === 0 || y === 3))) return null;
      return z % 2 ? K : Y;
    }),
  },
  // feather: a soft vane (tinted) round a darker quill, tip along +x, two little splits in the vane.
  {
    cap: 60, mat: 'solid', build: () => {
      const hw = [0, 0, 0.6, 1.2, 1.7, 2, 2, 2, 1.8, 1.4, 1, 0.5];
      return solid(12, 1, 5, (x, _y, z) => {
        const d = Math.abs(z - 2);
        if (d > hw[x] || (x === 6 && z === 0) || (x === 8 && z === 4)) return null;
        return d === 0 ? M : d >= Math.floor(hw[x]) ? L : W;
      });
    },
  },

  // ---------------------------------------------------------------- the T REX (real colours), nose along +z

  // Every part of it is drawn at one voxel size (goals.ts REX_V), each hung on its own joint.
  // rexhead: the skull and upper jaw on the neck joint: a deep square snout, heavy brows, yellow eyes, fangs.
  {
    cap: 4, mat: 'solid', build: () => part(8, 9, 14, [4, 3.5, 1.5], (x, y, z) => {
      const ax = Math.abs(x - 3.5);
      const hw = z <= 9 ? 3.5 : 2.5;
      if (ax > hw) return null;
      if (y === 0) {
        const edge = ax === hw && z >= 5 && z % 2 === 1;
        return edge || (z === 13 && (x === 2 || x === 5)) ? REX.tooth : null;
      }
      if (z <= 1) return ax <= 2.5 && y >= 1 && y <= 6 ? (y >= 6 ? REX.stripe : REX.hide) : null;
      if (y === 1 && ax < hw && z < 13) return REX.mouth;
      if (y <= 3) return y === 1 ? REX.lit : REX.hide;
      if (y === 4) {
        if (z === 13) return ax === 1.5 ? REX.dark : REX.lit;
        return z >= 8 ? (z % 3 === 0 ? REX.stripe : REX.lit) : REX.hide;
      }
      if (z > 8) return y === 5 && z >= 12 && ax === 1.5 ? REX.lit : null;
      if (ax === 3.5 && (y === 5 || y === 6) && (z === 5 || z === 6 || z === 7)) return z === 6 || z === 7 && y === 6 ? REX.dark : REX.eye;
      if (y === 5) return REX.hide;
      if (y === 6) return z === 8 && ax < 2 ? null : REX.hide;
      // The brows stand proud over the eyes, the crown between them striped.
      if (y === 7) return ax >= 2.5 && z >= 4 ? REX.stripe : z <= 6 ? (z % 3 === 0 ? REX.stripe : REX.lit) : null;
      return ax === 2.5 && z >= 4 && z <= 6 ? REX.stripe : null;
    }),
  },
  // rexjaw: the lower jaw on its hinge: a row of teeth between the upper ones, a pink tongue.
  {
    cap: 4, mat: 'solid', build: () => part(8, 4, 12, [4, 2.5, 1], (x, y, z) => {
      const ax = Math.abs(x - 3.5);
      const hw = z <= 7 ? 3.5 : 2.5;
      if (ax > hw) return null;
      if (y === 0) return ax <= 2.5 && z >= 1 && z <= 10 ? REX.belly : null;
      if (y === 1) return ax === hw || z === 11 ? REX.hide : REX.mouth;
      if (z <= 2) return ax === hw ? REX.hide : null;
      if (y === 2) {
        if (ax <= 1.5 && z <= 9) return REX.tongue;
        return (ax === hw && z % 2 === 0) || (z === 11 && ax === 1.5) ? REX.tooth : null;
      }
      return null;
    }),
  },
  // rexbody: hips, chest and neck on the hip joint: striped down the back, a pale belly, two silly little arms.
  {
    cap: 4, mat: 'solid', build: () => part(10, 18, 16, [5, 4.5, 6.5], (x, y, z) => {
      const dx = x - 4.5, ax = Math.abs(dx);
      const e = (cy: number, cz: number, rx: number, ry: number, rz: number): boolean => (dx / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1;
      const in3 = e(4.5, 6, 4.7, 4.9, 5) || e(10, 8.4, 4.2, 4.6, 4.2) || e(14.6, 9.6, 3.3, 3.8, 3.2);
      if (!in3) {
        // An arm: elbow, hand, two claws.
        if (ax === 3.5 && y === 10 && (z === 12 || z === 13)) return REX.hide;
        if (ax === 3.5 && y === 9 && z === 14) return REX.hide;
        if ((ax === 3.5 && y === 9 && z === 15) || (ax === 2.5 && y === 9 && z === 14)) return REX.tooth;
        return null;
      }
      const mid = y < 7 ? 6 + y * 0.2 : 7.4 + (y - 7) * 0.3;
      if (z >= mid + 2 && ax <= 2.5) return y % 3 === 0 ? 0xf0c98e : REX.belly;
      if (z <= mid + 0.5 && y % 4 <= 1 && (z <= mid - 1.5 || ax > 2)) return REX.stripe;
      return z < mid - 2 ? REX.lit : REX.hide;
    }),
  },
  // rextail: a thick tail on its root (at the front of the grid), tapering back and up.
  {
    cap: 4, mat: 'solid', build: () => part(7, 9, 18, [3.5, 3.5, 17], (x, y, z) => {
      const t = (17 - z) / 17;
      const r = 3.4 * (1 - t) + 0.75;
      const cy = 3 + t * t * 4.2;
      if (Math.hypot(x - 3, y - cy) > r) return null;
      if (y < cy - r * 0.35) return REX.belly;
      return z % 4 === 0 ? REX.stripe : y > cy + r * 0.3 ? REX.lit : REX.hide;
    }),
  },
  // rexleg: a big drumstick on the hip joint, a thin shin and a three-clawed foot.
  {
    cap: 8, mat: 'solid', build: () => part(5, 11, 9, [2.5, 9, 3.5], (x, y, z) => {
      const dx = x - 2;
      if (y >= 5) return (dx / 2.6) ** 2 + ((y - 7.6) / 3.3) ** 2 + ((z - 3.2) / 3.4) ** 2 <= 1 ? (y % 4 <= 1 && z <= 3 ? REX.stripe : REX.hide) : null;
      if (y >= 2) return Math.abs(dx) <= 1 && z >= 6 - y && z <= 7.5 - y * 0.75 ? REX.hide : null;
      if (z >= 7) return y === 0 && x % 2 === 0 ? REX.tooth : null;
      if (y === 1) return z >= 2 && z <= 5 ? REX.lit : null;
      return z >= 1 ? REX.hide : null;
    }),
  },

  // ---------------------------------------------------------------- the KRAKEN (real colours)

  // tentacle: one length of arm, +y along it, the pale underside and its suckers on +z. A chain of them is a tentacle.
  {
    cap: 110, mat: 'solid', build: () => part(5, 5, 6, [2.5, 2.5, 2.5], (x, y, z) => {
      if (z === 5) return ((x === 1 || x === 0) && (y === 1 || y === 2)) || ((x === 3 || x === 4) && (y === 3 || y === 4)) ? KRAK.sucker : null;
      if ((x === 0 || x === 4) && z === 0) return null;
      if (z === 4) return KRAK.under;
      if (z === 0) return y % 3 === 1 && x === 2 ? KRAK.lit : KRAK.back;
      return (x === 0 || x === 4) && z === 2 && y === 3 ? KRAK.lit : KRAK.skin;
    }),
  },
  // kraken: its great domed head, spotted on top, two big grumpy eyes looking along +z (pivot at its base).
  {
    cap: 3, mat: 'solid', build: () => part(14, 13, 13, [7, 0, 6], (x, y, z) => {
      const dx = x - 6.5, ax = Math.abs(dx);
      // The eyes: white, a big dark pupil with a glint, a heavy lid sloping down to the middle.
      if (ax >= 1.5 && ax <= 4.5 && z >= 10 && z <= 11) {
        const lid = 6 + Math.floor((ax - 1.5) * 0.7);
        if (y >= 2 && y <= lid && !((ax === 1.5 || ax === 4.5) && y === 2)) {
          if (y === lid) return KRAK.back;
          if (z === 11 && ax <= 3.5 && ax >= 2.5 && y >= 3 && y <= 5) return x % 7 === 3 && y === 5 ? 0xffffff : KRAK.dark;
          return 0xffffff;
        }
      }
      const r = ((dx) / 6.9) ** 2 + ((y - 5) / 7.6) ** 2 + ((z - 5.4) / 5.8) ** 2;
      if (r > 1) return null;
      if (y >= 7 && ((x * 3 + z * 5 + y) % 9 === 0 || (x + z * 2) % 11 === 0)) return KRAK.lit;
      return y >= 11 ? KRAK.lit : y <= 1 ? KRAK.back : KRAK.skin;
    }),
  },

  // ---------------------------------------------------------------- CANDY RAIN

  // gumbase: the gumball machine's red foot (real colours, front along +z, pivot at its base): a chrome plate with the
  // coin slot and the handle, and the little flap the gumball comes out of.
  {
    cap: 3, mat: 'solid', build: () => part(13, 13, 14, [6.5, 0, 6.5], (x, y, z) => {
      const ax = Math.abs(x - 6), az = Math.abs(z - 6);
      const RED = 0xe8283c, DEEP = 0xb01a30, CHROME = 0xe6ebf2, STEEL = 0x9aa3b2;
      if (y >= 11) return Math.hypot(ax, az) <= (y === 11 ? 5.4 : 4.6) ? (y === 11 ? DEEP : CHROME) : null;
      const h = y <= 1 ? 6 : y <= 3 ? 5 : y <= 8 ? 4 : 5;
      // The handle: a chrome bar standing off the plate.
      if (z >= h + 7) return z === h + 7 && y >= 6 && y <= 7 && ax <= 1 && (ax <= 1) ? STEEL : null;
      if (ax > h || az > h || (ax === h && az === h)) return null;
      if (z === 6 + h && y >= 4 && y <= 8 && ax <= 2) return y === 8 && ax === 0 ? 0x26262e : CHROME;
      if (z >= 5 + h && y >= 2 && y <= 3 && ax <= 1) return y === 3 ? STEEL : 0x26262e;
      return y <= 1 ? DEEP : ax === h || y === 9 ? DEEP : RED;
    }),
  },
  // gumballs: the heap inside the globe, every ball its own colour (real colours, a glint of glass down one side).
  {
    cap: 3, mat: 'solid', build: () => {
      const n = 15, c = (n - 1) / 2;
      return part(n, n, n, [n / 2, n / 2, n / 2], (x, y, z) => {
        if (y > 10 || Math.hypot(x - c, y - c, z - c) > 7.4) return null;
        // (Three cells to a ball, dark in the gaps between them.)
        const i = (x / 3) | 0, j = (y / 3) | 0, k = (z / 3) | 0;
        const gap = Math.abs((x % 3) - 1) + Math.abs((y % 3) - 1) + Math.abs((z % 3) - 1);
        const col = SWEETS[Math.floor(Math.abs(Math.sin(i * 12.99 + j * 78.23 + k * 37.72)) * 4375.8) % 6];
        if (gap < 3) return col;
        return (((col >> 16) * 0.5) << 16) | ((((col >> 8) & 255) * 0.5) << 8) | ((col & 255) * 0.5);
      });
    },
  },
  // gumglobe: the glass over the heap (see-through): the empty top of the globe.
  {
    cap: 3, mat: 'glass', build: () => ball(14, 7, (dx, dy, dz) => (dy < 3 ? null : dx < -1 && dz > 1 && dy < 5.5 ? W : 0xc9ecff)),
  },
  // lolly: a big swirly lollipop on a stick (real colours; pivot at the stick's foot).
  {
    cap: 40, mat: 'solid', build: () => solid(11, 19, 2, (x, y) => {
      const dx = x - 5, dy = y - 13;
      const d = Math.hypot(dx, dy);
      if (d > 5.4) return y < 9 && x === 5 ? 0xfff6e0 : null;
      if (d < 0.8) return 0xffffff;
      const band = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2) + d * 0.075) * 6 + 6) % 6;
      return band % 2 ? 0xffffff : [0xff3c7e, 0xffc21f, 0x2fb4ff][band >> 1];
    }, true),
  },

  // ---------------------------------------------------------------- the trails' props

  // dinoprint: a three-toed print, claws and all (tinted, flat on the grass, toes ahead).
  { cap: 40, mat: 'solid', build: () => sprite(['......o......', '.....XXX.....', 'o....XXX....o', 'XX...XXX...XX', 'XXX..XXX..XXX', '.XXX.XXX.XXX.', '..XXXXXXXXX..', '...XXXXXXX...', '...XXXXXXX...', '....XXXXX....', '....XXXXX....', '.....XXX.....'], { X: W, o: M }, 1) },
  // fish: a plump little fish (tinted), nose along +z, a fin on its back. Hung on the joint of its tail, so body and
  // tail wag against each other from one spot.
  {
    cap: 40, mat: 'solid', build: () => part(5, 8, 9, [2.5, 3.5, 0.5], (x, y, z) => {
      const dx = x - 2;
      if (y >= 6) return dx === 0 && z >= 3 && z <= 6 - (y - 6) * 2 ? D : null;
      const e = (dx / 2.2) ** 2 + ((y - 3) / 3.1) ** 2 + ((z - 4.2) / 4.6) ** 2;
      if (e > 1) return Math.abs(dx) === 2 && y === 2 && (z === 3 || z === 2) ? D : null;
      if (Math.abs(dx) >= 1 && z === 6 && y === 4) return 0x16161e;
      if (z === 5 || z === 2) return M;
      return y <= 1 ? W : L;
    }),
  },
  // fishtail: the tail fin (tinted), its root on the joint.
  {
    cap: 40, mat: 'solid', build: () => part(1, 7, 4, [0.5, 3.5, 4], (_x, y, z) => {
      const h = [3, 3, 2, 1][z];
      const d = Math.abs(y - 3);
      if (d > h || (z === 0 && d < 1)) return null;
      return z === 0 ? D : M;
    }),
  },
  // gumball: a smooth round sweet with a glint (tinted): CANDY RAIN and SPRINKLES.
  { cap: 130, mat: 'solid', build: () => ball(6, 3, (dx, dy, dz) => (dy > 1 && dx < 0 && dz > 0 ? W : dy < -2 ? M : L)) },
  // sprinkle: one of the hundreds and thousands (tinted): a little rod with rounded ends, along +z (its emitter
  // stretches it; built short, it is a third fewer faces, and there are dozens about on every sprint).
  { cap: 130, mat: 'solid', build: () => solid(3, 3, 5, (x, y, z) => ((z === 0 || z === 4) && x !== 1 && y !== 1 ? null : W)) },
];

export const SHAPE_COUNT = SHAPES.length;

const geoCache: (THREE.BufferGeometry | null)[] = new Array(SHAPE_COUNT).fill(null);
/** Lowest point of each shape at size 1 (how far above the grass its origin sits when it rests there). */
const floorOf = new Float32Array(SHAPE_COUNT).fill(NaN);

export function shapeGeometry(id: ShapeId): THREE.BufferGeometry {
  let g = geoCache[id];
  if (!g) {
    g = SHAPES[id].build();
    g.computeBoundingBox();
    floorOf[id] = -(g.boundingBox?.min.y ?? -0.5);
    geoCache[id] = g;
  }
  return g;
}

/** Metres from a size-1 shape's origin down to its lowest point. */
export function shapeFloor(id: ShapeId): number {
  if (Number.isNaN(floorOf[id])) shapeGeometry(id);
  return floorOf[id];
}

export function shapeCap(id: ShapeId): number {
  return SHAPES[id].cap;
}

export function shapeMat(id: ShapeId): ShapeMat {
  return SHAPES[id].mat;
}
