import * as THREE from 'three';
import {
  FLAME, FOIL, GOLD, GOLD_DARK, GOLD_LIT, INK, LIT, PALE, PARTY, STEEL, WOOD, boxes, letters, lum, pair, plate, tube, wheel, type Box,
} from './celebBoxes';
import { VoxelGrid, meshVoxels } from './voxel';

/**
 * What the second five showpieces bring on (render/celebShows.ts says who does what when): the saucer and its beam, the
 * racing car and its podium, the circus cannon, the rock stage, and the wave. Made by CelebProps.prepare() like the
 * first four (render/celebProps.ts: the same materials, sizes and axes). The poses struck with them are in celebPoses.ts.
 */

/** How a prop is made and handed over: CelebProps lends its materials and its bin. */
export interface PropMaker {
  c1: number;
  c2: number;
  word: string;
  /** A shape kept until the end of the match. */
  keep: (g: THREE.BufferGeometry) => THREE.BufferGeometry;
  /** ...drawn in the footballers' own look, or as light. */
  mesh: (g: THREE.BufferGeometry) => THREE.Mesh;
  light: THREE.Material;
  /** Under the props' group, hidden. */
  add: <T extends THREE.Object3D>(o: T) => T;
}

const round = (y0: number, y1: number, r: number, n: number, color: number, fx = 0): Box[] => plate(0, (y0 + y1) / 2, 0, r, n, y1 - y0, color, true, fx);
/** A colour to stand out on `c`: the first of the two that does. */
const over = (c: number, a: number, b: number): number => (Math.abs(lum(a) - lum(c)) > 0.22 ? a : b);
/** A shirt nearly black would be a hole in the picture: lifted a little. */
const lift = (c: number): number => {
  if (lum(c) > 0.14) return c;
  const f = (s: number): number => Math.min(255, ((c >> s) & 255) + 44);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
/** A group whose own tilt comes before the way it faces. */
const turntable = (): THREE.Group => {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  return g;
};

// ------------------------------------------------------------------ BEAM ME UP

/** The saucer (its origin the middle of the hatch under it), its lights, the one who drives it, the glass over them, and the beam. */
export interface UfoProps {
  root: THREE.Group;
  hull: THREE.Mesh;
  rim: THREE.Mesh;
  pilot: THREE.Mesh;
  glass: THREE.Mesh;
  beam: THREE.Mesh;
  antennae: THREE.Mesh;
}

function hullGeometry(c1: number, c2: number): THREE.BufferGeometry {
  return boxes([
    [0, -0.03, 0, 0.74, 0.06, 0.74, 0xb8ffe6, LIT],
    ...round(0, 0.12, 0.66, 5, 0x343c54),
    ...round(0.12, 0.28, 1.15, 9, 0x6a7288),
    ...round(0.28, 0.46, 1.62, 11, 0xaab4c8),
    ...round(0.46, 0.66, 2, 13, lift(c1)),
    ...round(0.66, 0.8, 1.66, 11, 0xdfe5ef),
    ...round(0.8, 0.9, 1.2, 9, over(0xdfe5ef, c2, 0xf6f8fc)),
    ...round(0.9, 1, 0.8, 7, GOLD, FOIL),
  ]);
}

/** Twelve lamps round its rim. */
const rimGeometry = (): THREE.BufferGeometry =>
  boxes(Array.from({ length: 12 }, (_, i): Box => [Math.cos((i / 12) * Math.PI * 2) * 2.02, 0.56, Math.sin((i / 12) * Math.PI * 2) * 2.02, 0.22, 0.2, 0.22, PARTY[i % 6], LIT]));

/** A small green someone with a very big head, the club's scarf on, both hands on the wheel. */
const pilotGeometry = (c1: number): THREE.BufferGeometry => boxes([
  [0, 0.1, 0, 0.3, 0.2, 0.4, 0x58b83a],
  [0, 0.24, 0, 0.44, 0.1, 0.52, lift(c1)],
  [0, 0.54, 0, 0.5, 0.5, 0.84, 0x7ddc4a],
  [0, 0.82, 0, 0.42, 0.06, 0.66, 0x93ec60],
  [0.24, 0.12, 0, 0.06, 0.06, 0.42, INK],
  ...pair([
    [0.262, 0.56, 0.2, 0.03, 0.26, 0.2, 0x14141c],
    [0.284, 0.63, 0.24, 0.02, 0.08, 0.07, 0xffffff],
    [0.24, 0.16, 0.24, 0.12, 0.12, 0.12, 0x7ddc4a],
    [0, 0.95, 0.2, 0.05, 0.2, 0.05, 0x58b83a],
    [0, 1.1, 0.2, 0.14, 0.14, 0.14, 0xff3d8a, LIT],
  ]),
  [0.262, 0.36, 0, 0.03, 0.05, 0.2, 0x2f6a1c],
]);

/** The glass: a light bubble, a shine down one corner. */
const glassGeometry = (): THREE.BufferGeometry => boxes([
  [0, 0.55, 0, 1.08, 1.1, 1.14, 0x1c3a44],
  [0, 1.14, 0, 0.82, 0.08, 0.86, 0x2c5866],
  [0.56, 0.7, -0.4, 0.02, 0.6, 0.1, 0x8ad8e6],
  [0.56, 0.9, -0.24, 0.02, 0.2, 0.08, 0x8ad8e6],
]);

/**
 * Light from the hatch down to the grass (1 m of it, hanging from the origin): eight sides, brighter in the middle. Only
 * the far half of it is ever drawn (its faces look inwards), so it is always behind whoever is in it, never over them.
 */
function shaft(top: number, foot: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], idx: number[] = [];
  const n = 8;
  for (const [a, b, k] of [[top, foot, 0.3], [top * 0.62, foot * 0.55, 0.26]] as const) {
    for (let i = 0; i < n; i++) {
      const p = ((i + 0.5) / n) * Math.PI * 2;
      const q = ((i + 1.5) / n) * Math.PI * 2;
      const o = pos.length / 3;
      pos.push(Math.cos(p) * a, 0, Math.sin(p) * a, Math.cos(q) * a, 0, Math.sin(q) * a, Math.cos(q) * b, -1, Math.sin(q) * b, Math.cos(p) * b, -1, Math.sin(p) * b);
      for (const s of [1, 1, 0.45, 0.45]) col.push(0.35 * k * s * 2, k * s * 2, 0.8 * k * s * 2);
      for (let j = 0; j < 4; j++) nor.push(Math.cos((p + q) / 2), 0, Math.sin((p + q) / 2));
      idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** What he comes back down with: a band, two springs and a green light on each. */
const antennaeGeometry = (): THREE.BufferGeometry => boxes([
  [0, 0.03, 0, 0.16, 0.08, 0.62, INK],
  ...pair([
    [0, 0.13, 0.18, 0.06, 0.13, 0.06, 0xb7ff7a],
    [0, 0.235, 0.22, 0.065, 0.1, 0.06, 0xb7ff7a],
    [0, 0.37, 0.27, 0.2, 0.2, 0.2, 0x6bff3a, LIT],
  ]),
]);

// ------------------------------------------------------------------ VICTORY LAP

/** The car (its origin on the grass under its front axle, which the donut goes round), its axles, the flag, the podium and the bottle. */
export interface CarProps {
  root: THREE.Group;
  body: THREE.Mesh;
  front: THREE.Mesh;
  rear: THREE.Mesh;
  flag: THREE.Mesh;
  podium: THREE.Mesh;
  bottle: THREE.Mesh;
}
/** How much bigger than the men it is drawn; where its rear axle is, where he stands on it and its driver sits (its own m from the front axle); and the podium's steps (model m). */
export const CAR = { size: 1.2, rear: -2.15, frontR: 0.33, rearR: 0.41, standX: -0.02, standY: 0.54, seatX: -1.2, step: 0.98, top: 0.94, second: 0.56, third: 0.36 } as const;

function carGeometry(a: number, b: number): THREE.BufferGeometry {
  const c1 = lift(a);
  const c2 = over(c1, b, PALE);
  return boxes([
    // Floor, tub, nose and the wing on the front of it.
    [-1.2, 0.13, 0, 2.5, 0.08, 1.24, INK],
    [-1.02, 0.36, 0, 1.76, 0.36, 0.56, c1],
    [-0.12, 0.35, 0, 0.56, 0.32, 0.46, c1],
    [0.42, 0.28, 0, 0.56, 0.22, 0.34, c1],
    [0.8, 0.24, 0, 0.24, 0.16, 0.26, c2],
    [-0.36, 0.548, 0, 1.2, 0.03, 0.2, c2],
    [0.86, 0.1, 0, 0.36, 0.06, 1.72, c2],
    // Sides, an engine cover with an airbox over it, and the hole he sits in.
    [-1.62, 0.66, 0, 0.44, 0.3, 0.46, c1],
    [-2.0, 0.56, 0, 0.5, 0.26, 0.36, c1],
    [-1.62, 0.9, 0, 0.34, 0.2, 0.3, c2],
    [-1.44, 0.9, 0, 0.04, 0.12, 0.2, INK],
    [-1.12, 0.545, 0, 0.52, 0.02, 0.42, INK],
    [-0.8, 0.6, 0, 0.08, 0.12, 0.44, 0x9fdcff],
    // The wing on the back.
    [-2.62, 1.06, 0, 0.42, 0.07, 1.36, c2],
    [-2.68, 0.88, 0, 0.26, 0.05, 1.36, c1],
    [-2.5, 0.72, 0, 0.12, 0.66, 0.12, INK],
    [-2.56, 0.34, 0, 0.1, 0.1, 0.18, 0xff3a2a, LIT],
    ...pair([
      [0.86, 0.22, 0.88, 0.42, 0.26, 0.05, c1],
      [-1.38, 0.34, 0.5, 1.2, 0.34, 0.42, c2],
      [-0.77, 0.36, 0.5, 0.03, 0.24, 0.32, INK],
      [-1.4, 0.33, 0.722, 0.8, 0.14, 0.03, c1],
      [-2.62, 0.9, 0.7, 0.52, 0.5, 0.05, c1],
      // Its arms out to the wheels.
      [0.06, 0.36, 0.42, 0.07, 0.05, 0.5, INK],
      [-0.14, 0.28, 0.46, 0.07, 0.05, 0.5, INK],
      [CAR.rear + 0.12, 0.4, 0.42, 0.08, 0.06, 0.5, INK],
      [-0.98, 0.62, 0.36, 0.06, 0.05, 0.22, INK],
      [-0.98, 0.68, 0.5, 0.05, 0.13, 0.17, c2],
    ]),
  ]);
}

/** Both wheels of an axle: fat black tyres, a rim in the club's colour, and a pale mark so their turning shows. */
function axleGeometry(r: number, w: number, z: number, c: number): THREE.BufferGeometry {
  return boxes([
    ...wheel(0, 0, z, r, 7, w, 0x24242c), ...wheel(0, 0, -z, r, 7, w, 0x24242c),
    ...wheel(0, 0, z, r * 0.56, 3, w + 0.05, c), ...wheel(0, 0, -z, r * 0.56, 3, w + 0.05, c),
    ...pair([
      [0, 0, z, 0.1, 0.1, w + 0.09, GOLD],
      [0, r * 0.78, z, 0.09, 0.09, w + 0.03, PALE],
      [0, -r * 0.78, z, 0.09, 0.09, w + 0.03, PALE],
    ]),
  ]);
}

/** The chequered flag, on the arm that waves it: a pole out of his fist and the cloth beside it, rippled. */
function flagGeometry(): THREE.BufferGeometry {
  const list: Box[] = [[0, -0.98, 0, 0.055, 1.5, 0.055, WOOD], [0, -1.76, 0, 0.1, 0.08, 0.1, GOLD]];
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    list.push([0.06 * Math.sin(i * 1.15), -1.62 + j * 0.17, 0.115 + i * 0.17, 0.03, 0.17, 0.17, (i + j) % 2 ? 0x1c1c24 : 0xfbfbf8]);
  }
  return boxes(list);
}

/** Three steps, his in the middle, a number on the front of each. */
function podiumGeometry(a: number, b: number): THREE.BufferGeometry {
  const c1 = lift(a);
  const w = CAR.step;
  const step = (z: number, h: number, c: number, n: string): Box[] => [
    [0, h / 2 - 0.02, z, 1, h - 0.04, w - 0.02, c],
    [0, h - 0.02, z, 1.08, 0.08, w + 0.02 - Math.abs(z) * 0.04, z ? 0xe9edf4 : GOLD, z ? 0 : FOIL],
    ...letters(n, 0.51, h * 0.48, 0.066 * (z ? Math.max(0.72, h) : 1) * 1.1, over(c, 0xfffbe8, 0x24242c)).map((q): Box => [q[0], q[1], q[2] + z, q[3], q[4], q[5], q[6], q[7]]),
  ];
  return boxes([...step(0, CAR.top, c1, '1'), ...step(-w, CAR.second, over(PALE, b, 0x8a93a8), '2'), ...step(w, CAR.third, over(PALE, b, 0x8a93a8), '3')]);
}

/** A bottle of orange pop as long as his arm (fizzy orange, never wine: children play this): the origin where his hands are on it. */
const bottleGeometry = (c1: number): THREE.BufferGeometry => boxes([
  ...round(-0.24, 0.2, 0.17, 5, 0xff8a1e),
  ...round(-0.12, 0.1, 0.182, 5, PALE),
  ...round(-0.04, 0.02, 0.186, 5, over(PALE, lift(c1), 0xff8a1e)),
  ...round(0.2, 0.3, 0.125, 5, 0xffb25a),
  ...round(0.3, 0.42, 0.085, 3, 0xffc98a),
  ...round(0.42, 0.5, 0.1, 3, 0xe8412f),
  [0.19, -0.01, 0, 0.02, 0.13, 0.13, 0xff8a1e],
]);

// ------------------------------------------------------------------ HUMAN CANNONBALL

/** The gun (its origin on the grass under its axle) with its barrel hung on it, the paper hoop, the haystack, and his cape and helmet. */
export interface CannonProps {
  root: THREE.Group;
  wheels: THREE.Mesh;
  barrel: THREE.Mesh;
  hoop: THREE.Mesh;
  paper: THREE.Mesh;
  hay: THREE.Mesh;
  cape: THREE.Mesh;
  helmet: THREE.Mesh;
}
/** Its axle's height, where the barrel hangs, how far up the barrel the muzzle is, the hoop's middle and the hay's top (model m). */
export const GUN = { axle: 0.6, hang: 0.98, muzzle: 1.42, hoopY: 2.56, hoopR: 0.86, hayY: 1.12, hayR: 1.12 } as const;

function carriageGeometry(): THREE.BufferGeometry {
  return boxes([
    [0, GUN.axle, 0, 0.16, 0.16, 1.5, STEEL],
    [-0.62, 0.36, 0, 1.3, 0.18, 0.56, 0x9a5b2a],
    [-1.2, 0.16, 0, 0.36, 0.3, 0.72, WOOD],
    ...pair([
      [-0.1, 0.74, 0.7, 0.9, 0.3, 0.13, 0xb06a32],
      [0, 1.0, 0.7, 0.44, 0.24, 0.12, 0xb06a32],
      [0, 0.99, 0.79, 0.2, 0.2, 0.08, GOLD, FOIL],
    ]),
  ]);
}

/** Its two big wheels: a red rim, the light between the spokes, a gold hub. */
const gunWheels = (): THREE.BufferGeometry => {
  // (A ring lies along x or y: this one is turned on to its axle.)
  const rim = tube(-0.09, 0.09, GUN.axle - 0.2, GUN.axle, 9, (i, q) => ((i + (q > 0 ? 1 : 0)) % 4 === 0 ? 0xffd23a : 0xd8302a));
  const out: Box[] = [];
  for (const z of [-0.94, 0.94]) {
    for (const q of rim) out.push([q[2], q[1], z + q[0], q[5], q[4], q[3], q[6]]);
    out.push([0, 0, z, 0.86, 0.1, 0.1, WOOD], [0, 0, z, 0.1, 0.86, 0.095, WOOD], [0, 0, z, 0.24, 0.24, 0.26, GOLD]);
  }
  return boxes(out);
};

/** The barrel along +x from where it hangs, big enough for a man: bands of gold, a star on each side, a fuse at the back. */
function barrelGeometry(a: number, b: number): THREE.BufferGeometry {
  const c1 = lift(a);
  const c2 = over(c1, b, 0xffd23a);
  const star = (z: number): Box[] => [
    [0.42, 0, z, 0.17, 0.52, 0.04, c2], [0.42, 0.06, z * 1.004, 0.56, 0.15, 0.04, c2], [0.42, -0.06, z * 0.998, 0.36, 0.3, 0.045, c2],
  ];
  return boxes([
    [-0.94, 0, 0, 0.18, 0.26, 0.26, GOLD, FOIL],
    ...plate(-0.76, 0, 0, 0.42, 5, 0.18, c2),
    ...plate(-0.54, 0, 0, 0.6, 7, 0.26, c1),
    ...plate(-0.36, 0, 0, 0.7, 7, 0.12, GOLD, false, FOIL),
    ...tube(-0.3, 1.18, 0.47, 0.62, 7, () => c1),
    ...tube(0.98, 1.1, 0.6, 0.69, 7, () => GOLD, false, FOIL),
    ...tube(1.18, GUN.muzzle, 0.47, 0.74, 7, (i) => (i % 2 ? 0xfbfbf4 : 0xe23a30)),
    ...plate(-0.26, 0, 0, 0.44, 5, 0.06, 0x15151d),
    ...star(0.635), ...star(-0.635),
    // The fuse, curling up behind the last band.
    [-0.62, 0.68, 0, 0.06, 0.2, 0.06, PALE],
    [-0.68, 0.8, 0, 0.14, 0.06, 0.07, PALE],
  ]);
}

/** The hoop on its stand (the origin the middle of it, facing +x), striped, and the paper stretched across it. */
function hoopGeometry(c1: number): THREE.BufferGeometry {
  const r = GUN.hoopR;
  const post = GUN.hoopY - r - 0.16;
  return boxes([
    ...tube(-0.07, 0.07, r, r + 0.18, 13, (i, s) => ((i + (s > 0 ? 1 : 0)) % 2 ? 0xfbfbf4 : lift(c1))),
    [0, -r - 0.17 - post / 2, 0, 0.12, post, 0.12, GOLD, FOIL],
    [0, -GUN.hoopY + 0.06, 0, 0.8, 0.12, 0.8, 0xe23a30],
    [0, -GUN.hoopY + 0.16, 0, 0.5, 0.08, 0.5, 0xfbfbf4],
  ]);
}
const paperGeometry = (): THREE.BufferGeometry => boxes([
  ...plate(0, 0, 0, GUN.hoopR - 0.02, 11, 0.04, 0xfff3d0),
  ...plate(0, 0, 0, 0.52, 7, 0.06, 0xe23a30),
  ...plate(0, 0, 0, 0.3, 5, 0.08, 0xfff3d0),
  ...plate(0, 0, 0, 0.1, 1, 0.1, 0xe23a30),
]);

/** A haystack: a dome of it in rough rounds, no two rows one colour, straws sticking out all over, tied with a red band. */
function hayGeometry(): THREE.BufferGeometry {
  const straw = [0xe0a92c, 0xf0c244, 0xd49a22, 0xf6d468, 0xe8b638];
  const list: Box[] = [];
  const rounds: readonly (readonly [number, number, number])[] = [[0, 0.2, 1], [0.2, 0.36, 1.04], [0.46, 0.62, 0.99], [0.62, 0.78, 0.9], [0.78, 0.92, 0.77], [0.92, 1.04, 0.6], [1.04, GUN.hayY, 0.4]];
  rounds.forEach(([y0, y1, k], j) => {
    round(y0, y1, GUN.hayR * k, k > 0.7 ? 9 : 5, 0).forEach((q, i) => list.push([q[0], q[1], q[2] + (((i * 7 + j * 3) % 3) - 1) * 0.03, q[3], q[4], q[5], straw[(i * 3 + j * 2) % 5]]));
  });
  list.push(...round(0.36, 0.46, GUN.hayR * 1.02, 9, 0xd83a30));
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4;
    const y = 0.083 + ((i * 0.37) % 0.93);
    const r = GUN.hayR * (y < 0.6 ? 1 : 1 - (y - 0.6) * 0.95);
    const c = Math.cos(a), s = Math.sin(a);
    const up = i % 3 === 0;
    list.push([c * r, y, s * r, 0.062 + (up ? 0.1 : 0.34) * Math.abs(c), up ? 0.27 : 0.063, 0.062 + (up ? 0.1 : 0.34) * Math.abs(s), i % 2 ? 0xffe594 : 0xbf8418]);
  }
  return boxes(list);
}

/** His cape, hung from the neck (the origin) down his back: red, a gold hem and a gold star. */
const capeGeometry = (): THREE.BufferGeometry => boxes([
  [0.03, 0.0, 0, 0.1, 0.09, 0.56, GOLD],
  [0, -0.16, 0, 0.05, 0.3, 0.6, 0xe02838],
  [-0.03, -0.43, 0, 0.05, 0.27, 0.7, 0xc81f30],
  [-0.06, -0.68, 0, 0.05, 0.26, 0.8, 0xe02838],
  [-0.08, -0.84, 0, 0.052, 0.08, 0.86, GOLD],
  [-0.065, -0.42, 0, 0.03, 0.3, 0.1, GOLD_LIT],
  [-0.065, -0.4, 0, 0.032, 0.1, 0.32, GOLD_LIT],
]);

/** His crash helmet, on the head's own space (its top at 0.85): the club's colour, a stripe over it, open at the face. */
function helmetGeometry(a: number, b: number): THREE.BufferGeometry {
  const c1 = lift(a);
  const c2 = over(c1, b, PALE);
  return boxes([
    [-0.02, 0.84, 0, 0.92, 0.1, 0.94, c1],
    [-0.02, 0.91, 0, 0.66, 0.06, 0.66, c1],
    [-0.02, 0.945, 0, 0.7, 0.05, 0.2, c2],
    [-0.46, 0.44, 0, 0.07, 0.7, 0.94, c1],
    [0.42, 0.74, 0, 0.1, 0.1, 0.94, c2],
    ...pair([
      [-0.14, 0.445, 0.45, 0.58, 0.68, 0.07, c1],
      [-0.1, 0.36, 0.5, 0.26, 0.26, 0.05, c2],
      [0.27, 0.655, 0.45, 0.24, 0.26, 0.07, c1],
    ]),
  ]);
}

// ------------------------------------------------------------------ ROCK CONCERT

/** The stage (its origin on the grass in the middle of its front edge, +x out to the crowd), the speakers' cones, the pyro, the lights, the guitar. */
export interface RockProps {
  root: THREE.Group;
  stage: THREE.Mesh;
  cones: THREE.Mesh;
  fire: THREE.Mesh;
  beams: THREE.InstancedMesh;
  guitar: THREE.Mesh;
}
/** Its floor, where the star, the drummer and the keyboard player stand on it, where the fire comes out, and the lamps (model m). */
export const GIG = { floor: 0.52, starX: -0.66, drumX: -1.5, drumY: 0.76, drumZ: -1.62, keysX: -1.32, keysZ: 1.7, fireX: -0.3, fireZ: 2.36, half: 2.7, back: -2.4, barY: 3.36 } as const;
export const GIG_BEAMS = 5;

/** The drum kit, round where the drummer stands (GIG.drumX, drumZ). */
function drums(f: number, c1: number): Box[] {
  const skin = 0xfbfbf4;
  const kit: Box[] = [
    [0.36, f + 0.12, 0, 1.3, 0.24, 1.84, STEEL],
    ...plate(0.62, f + 0.6, 0, 0.38, 7, 0.36, c1),
    ...plate(0.81, f + 0.6, 0, 0.31, 5, 0.03, skin),
    ...plate(0.83, f + 0.6, 0, 0.13, 3, 0.03, c1),
    ...pair([
      ...plate(0.56, f + 1.0, 0.26, 0.17, 5, 0.18, c1, true),
      ...plate(0.56, f + 1.105, 0.26, 0.16, 5, 0.03, skin, true),
      ...plate(0.34, f + 0.84, 0.62, 0.2, 5, 0.3, c1, true),
      ...plate(0.34, f + 1.005, 0.62, 0.19, 5, 0.03, skin, true),
      ...plate(0.46, f + 1.46, 0.78, 0.25, 5, 0.035, GOLD, true, FOIL),
      [0.46, f + 0.84, 0.78, 0.04, 1.2, 0.04, 0xaab4c8],
    ]),
  ];
  return kit.map((q): Box => [q[0] + GIG.drumX, q[1], q[2] + GIG.drumZ, q[3], q[4], q[5], q[6], q[7]]);
}

function gigGeometry(a: number, b: number, word: string): THREE.BufferGeometry {
  const c1 = lift(a);
  const c2 = over(INK, b, 0xffd23a);
  const f = GIG.floor;
  const list: Box[] = [
    [-1.19, f / 2 - 0.015, 0, 2.38, f - 0.05, 5.4, 0x2a2a36],
    [-1.2, f - 0.02, 0, 2.42, 0.04, 5.42, 0x4a4f62],
    [0.02, f - 0.09, 0, 0.05, 0.08, 5.44, 0xfff3b8, LIT],
    // The drums on their riser, to one side: the big one's skin faces out with a star on it.
    ...drums(f, c1),
    ...pair([
      // The wall of amps behind, a head on each stack.
      [-2.08, f + 0.44, 1.9, 0.5, 0.86, 1.16, 0x17171f],
      [-2.08, f + 1.31, 1.9, 0.48, 0.84, 1.14, 0x17171f],
      [-2.1, f + 1.87, 1.9, 0.42, 0.26, 1.02, c1],
      [-1.88, f + 1.87, 1.9, 0.03, 0.12, 0.7, c2],
      [-1.835, f + 0.885, 1.9, 0.03, 0.05, 1.18, c1],
      // The frame the lights hang on.
      [-2.36, 1.8, 2.62, 0.14, 3.1, 0.14, 0xaab4c8],
      [-2.36, 0.14, 2.62, 0.4, 0.24, 0.42, STEEL],
    ]),
    [-2.36, GIG.barY, 0, 0.16, 0.16, 5.4, 0xaab4c8],
    // The club's letters up there in lights.
    [-2.35, 2.76, 0, 0.1, 0.96, 2.5, 0x17171f],
    [-2.3, 3.2, 0, 0.05, 0.06, 2.54, GOLD, FOIL],
    [-2.3, 2.32, 0, 0.05, 0.06, 2.54, GOLD, FOIL],
    ...letters(word, -2.29, 2.76, 0.142, lum(c1) > 0.4 ? c1 : 0xffe07a),
    // The keys: a slab on a cross of legs.
    [GIG.keysX + 0.46, f + 0.76, GIG.keysZ, 0.36, 0.12, 1.16, 0xe23a30],
    [GIG.keysX + 0.42, f + 0.835, GIG.keysZ, 0.24, 0.03, 1.06, 0xfbfbf4],
    [GIG.keysX + 0.47, f + 0.855, GIG.keysZ, 0.12, 0.03, 0.9, 0x1c1c24],
    [GIG.keysX + 0.46, f + 0.35, GIG.keysZ + 0.34, 0.07, 0.7, 0.07, 0xaab4c8],
    [GIG.keysX + 0.46, f + 0.35, GIG.keysZ - 0.34, 0.07, 0.7, 0.07, 0xaab4c8],
  ];
  for (let i = 0; i < 9; i++) list.push([0.015, f * 0.42, -2.4 + i * 0.6, 0.05, 0.26, 0.4, i % 2 ? c2 : c1]);
  for (let i = 0; i < GIG_BEAMS; i++) list.push([-2.3, GIG.barY - 0.16, lampZ(i), 0.22, 0.18, 0.22, STEEL], [-2.2, GIG.barY - 0.17, lampZ(i), 0.06, 0.14, 0.16, 0xfff6d8, LIT]);
  return boxes(list);
}
export const lampZ = (i: number): number => -2.2 + (i * 4.4) / (GIG_BEAMS - 1);

/** The four big cones, on the fronts of the amps: they jump on every chord. */
const gigCones = (c1: number): THREE.BufferGeometry => boxes(pair([0.44, 1.31].flatMap((y): Box[] => [
  ...plate(-1.81, GIG.floor + y, 1.9, 0.35, 7, 0.06, 0x4c5266),
  ...plate(-1.78, GIG.floor + y, 1.9, 0.23, 5, 0.06, 0x9aa2b8),
  ...plate(-1.75, GIG.floor + y, 1.9, 0.1, 3, 0.07, lift(c1)),
])));

/** Pyro: a jet at each end of the front of the stage and a smaller one inside it, 1 high from the origin. */
const fireGeometry = (): THREE.BufferGeometry => boxes(pair(([[GIG.fireZ, 1], [GIG.fireZ - 0.62, 0.72]] as const).flatMap(([z, k]): Box[] => [
  [0, 0.12 * k, z, 0.26 * k, 0.24 * k, 0.26 * k, 0xfff6c8, LIT],
  [0.02, 0.36 * k, z, 0.34 * k, 0.26 * k, 0.34 * k, 0xffd23a, FLAME],
  [-0.02, 0.6 * k, z + 0.02, 0.28 * k, 0.24 * k, 0.28 * k, 0xff9a1e, FLAME],
  [0.02, 0.8 * k, z - 0.02, 0.19 * k, 0.2 * k, 0.19 * k, 0xff6a1e, FLAME],
  [0, 0.95 * k, z, 0.1 * k, 0.12 * k, 0.1 * k, 0xff3a1e, FLAME],
])));

/** A V of solid gold, its neck out to his left (-z), the origin where it lies on his belly. */
const guitarGeometry = (): THREE.BufferGeometry => boxes([
  [0, 0, 0.02, 0.1, 0.24, 0.3, GOLD, FOIL],
  [0, 0.13, 0.24, 0.096, 0.16, 0.22, GOLD, FOIL],
  [0, 0.21, 0.42, 0.092, 0.16, 0.18, GOLD_DARK, FOIL],
  [0, -0.13, 0.24, 0.096, 0.16, 0.22, GOLD, FOIL],
  [0, -0.21, 0.42, 0.092, 0.16, 0.18, GOLD_DARK, FOIL],
  [0.05, 0, 0.045, 0.03, 0.13, 0.24, 0xfbfbf4],
  [0.065, 0, 0.02, 0.02, 0.1, 0.035, INK],
  [0.065, 0, 0.1, 0.02, 0.1, 0.035, INK],
  [0.02, 0, -0.44, 0.05, 0.085, 0.64, WOOD],
  [0.05, 0, -0.43, 0.012, 0.05, 0.61, 0xf6e7c0],
  [0.02, 0.04, -0.82, 0.07, 0.2, 0.2, 0xe23a30],
  [0.02, 0.17, -0.86, 0.06, 0.08, 0.1, 0xe23a30],
]);

/** A lamp's beam, 1 m along +y from the lamp, gone at its end (celebProps.ts has the DJ's). */
export type BeamShape = () => THREE.BufferGeometry;

// ------------------------------------------------------------------ SURF'S UP

/** The wave (it runs along its own +z, its face to +x; the origin on the grass under its peak), its foam, the board, two rubber rings, a shark and a fish. */
export interface SurfProps {
  root: THREE.Group;
  wall: THREE.Mesh;
  foam: THREE.Mesh;
  board: THREE.Mesh;
  tubes: [THREE.Mesh, THREE.Mesh];
  shark: THREE.Mesh;
  fish: THREE.Mesh;
}
/** A cell of it (model m), how high its peak is, and how far it reaches ahead of the peak and behind it. */
export const WAVE = { cell: 0.2, top: 2.6, ahead: 3.2, behind: 3 } as const;
const SEA = [0x1a5fc4, 0x2478d8, 0x2f95ea, 0x4db4f4, 0x7fd2fb] as const;
const SPRAY = 0xf6fcff;

/** How high it stands `s` m ahead of its peak, and how far its lip has come over there (0..1). */
export function waveAt(s: number, out: { h: number; curl: number }): void {
  const u = s > 0 ? Math.min(1, s / WAVE.ahead) : Math.min(1, -s / WAVE.behind);
  out.h = s > 0 ? WAVE.top * (1 - 0.86 * u ** 1.25) : WAVE.top * (1 - 0.52 * u ** 1.6);
  out.curl = s > 0 ? Math.max(0, 1 - u * 1.9) : Math.max(0, 1 - u * 1.1);
}

function waveGeometries(): { wall: THREE.BufferGeometry; foam: THREE.BufferGeometry } {
  const c = WAVE.cell;
  const nx = 14, ny = Math.round(WAVE.top / c) + 1, nz = Math.round((WAVE.ahead + WAVE.behind) / c);
  const wall = new VoxelGrid(nx, ny, nz);
  const foam = new VoxelGrid(nx, ny, nz);
  const at = { h: 0, curl: 0 };
  // (Cell x of the face's foot: the origin is under it.)
  const foot = 8;
  for (let k = 0; k < nz; k++) {
    const s = (k + 0.5) * c - WAVE.behind;
    waveAt(s, at);
    const rough = Math.sin(k * 1.7) * 0.5 + Math.sin(k * 0.9 + 1) * 0.5;
    const h = Math.max(1, Math.round(at.h / c + (s < -0.6 ? rough * 0.8 : 0)));
    const broken = s < -1.3;
    for (let y = 0; y < h; y++) {
      const v = h > 1 ? y / (h - 1) : 0;
      // The face: out at its foot, hollow in the middle, and the lip thrown forward over it at the top.
      const hollow = Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.62) * 3.4;
      const lip = v > 0.62 ? ((v - 0.62) / 0.38) ** 1.4 * 7.4 * at.curl : 0;
      const front = Math.round(foot + 1.4 - hollow + lip);
      const thick = Math.max(3, Math.round(6.5 - v * 3.2 + lip * 0.62));
      for (let x = Math.max(0, front - thick); x <= Math.min(nx - 1, front); x++) {
        const face = front - x;
        const crest = y >= h - 1 || (at.curl > 0.25 && v > 0.86 && face <= 1);
        const wash = broken && ((face <= 1 && Math.sin(k * 2.1 + y * 1.3) > -0.72) || y >= h - 3);
        if (crest || wash) {
          foam.set(x, y, k, (x + y + k) % 5 ? SPRAY : 0xcdeeff);
          // (Water behind it, so its hopping never opens a hole.)
          if (face >= 1 && y < h - 1) wall.set(x, y, k, SEA[3]);
          continue;
        }
        // Long streaks up the face, following the water as it is drawn up it.
        const streak = Math.sin(k * 0.95 + y * 0.75) > 0.62;
        const band = Math.min(4, Math.floor(v * 4.2) + (streak ? 1 : 0));
        wall.set(x, y, k, SEA[band]);
      }
    }
    // White water along its foot.
    if (s < 2.4 && Math.sin(k * 1.3) > -0.55) foam.set(Math.min(nx - 1, foot + 2), 0, k, SPRAY);
  }
  const pivot: [number, number, number] = [foot, 0, WAVE.behind / c];
  return { wall: facing(meshVoxels(wall, { scale: c, pivot, faceTint: true })), foam: facing(meshVoxels(foam, { scale: c, pivot, faceTint: true })) };
}

/** Without the faces nobody ever sees: its back (the lens is always in front of it) and the ones on the grass. */
function facing(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('normal');
  const p = g.getAttribute('position');
  const all = g.index!.array;
  const keep: number[] = [];
  for (let i = 0; i < all.length; i += 3) {
    const v = all[i];
    if (n.getX(v) < -0.5 || (n.getY(v) < -0.5 && p.getY(v) < 0.01)) continue;
    keep.push(all[i], all[i + 1], all[i + 2]);
  }
  g.setIndex(keep);
  return g;
}

/** A board, its nose to +x, the origin under his feet: the club's two colours down it. */
function boardGeometry(a: number, b: number): THREE.BufferGeometry {
  const c1 = lift(a);
  const c2 = over(c1, b, PALE);
  return boxes([
    [0, -0.04, 0, 1.3, 0.08, 0.52, c2],
    [0.76, -0.03, 0, 0.24, 0.08, 0.4, c2],
    [0.94, -0.01, 0, 0.16, 0.08, 0.24, c1],
    [-0.74, -0.035, 0, 0.2, 0.08, 0.4, c2],
    [0.02, 0.006, 0, 1.68, 0.02, 0.12, c1],
    [0.3, 0.004, 0, 0.14, 0.022, 0.5, c1],
    [0.52, 0.004, 0, 0.09, 0.022, 0.5, c1],
    [-0.6, -0.17, 0, 0.18, 0.2, 0.05, INK],
  ]);
}

/** A rubber ring lying at the origin, striped. */
const tubeGeometry = (c: number): THREE.BufferGeometry => boxes([
  ...tube(-0.13, 0.13, 0.32, 0.64, 9, (i, s) => ((Math.floor(i / 2) + (s > 0 ? 1 : 0)) % 2 ? 0xfbfbf4 : c), true),
  ...tube(0.13, 0.19, 0.4, 0.56, 7, (i, s) => ((Math.floor(i / 2) + (s > 0 ? 1 : 0)) % 2 ? 0xfbfbf4 : c), true),
]);

/**
 * A shark for a hat, on the head's own space from the brow up (0): big eyes and a row of teeth over his own, a flipper out
 * either side, and a fin, which is all that shows of the man while he is under the grass.
 */
const sharkGeometry = (): THREE.BufferGeometry => {
  const B = 0x4f8fd4, D = 0x356cae, W = 0xf6fafd;
  return boxes([
    [-0.04, 0.12, 0, 0.92, 0.26, 0.9, B],
    [0.5, 0.13, 0, 0.26, 0.2, 0.74, B],
    [0.68, 0.14, 0, 0.16, 0.15, 0.46, D],
    [-0.02, 0.3, 0, 0.66, 0.12, 0.62, B],
    // The fin, stepped back like a sail.
    [-0.06, 0.45, 0, 0.62, 0.2, 0.15, D],
    [-0.13, 0.62, 0, 0.46, 0.16, 0.14, D],
    [-0.195, 0.76, 0, 0.31, 0.14, 0.13, D],
    [-0.255, 0.87, 0, 0.17, 0.1, 0.12, D],
    // Teeth right round the front over his eyes.
    ...[-0.28, -0.1, 0.1, 0.28].map((z): Box => [0.585, -0.02, z, 0.08, 0.13, 0.11, W]),
    ...pair([
      [0.36, -0.03, 0.43, 0.1, 0.12, 0.075, W],
      [0.36, 0.32, 0.27, 0.18, 0.24, 0.24, W],
      [0.455, 0.33, 0.25, 0.03, 0.13, 0.12, INK],
      [-0.06, 0.1, 0.6, 0.36, 0.09, 0.32, D],
      [-0.12, 0.1, 0.83, 0.22, 0.085, 0.16, D],
    ]),
  ]);
};

/** The fish that comes down last, across the top of his head. */
const fishGeometry = (): THREE.BufferGeometry => boxes([
  [0, 0.13, 0.02, 0.2, 0.26, 0.5, 0xff8a2b],
  [0, 0.13, 0.32, 0.16, 0.18, 0.14, 0xffa94a],
  [0, 0.03, 0.02, 0.16, 0.05, 0.42, 0xffe0a8],
  [0, 0.13, -0.3, 0.12, 0.13, 0.16, 0xff8a2b],
  [0, 0.24, -0.42, 0.08, 0.16, 0.14, 0xe0601a],
  [0, 0.03, -0.42, 0.08, 0.16, 0.14, 0xe0601a],
  [0, 0.3, 0.02, 0.06, 0.12, 0.24, 0xe0601a],
  [0, 0.13, 0.1, 0.206, 0.262, 0.07, 0xfbfbf4],
  [0.105, 0.18, 0.28, 0.02, 0.1, 0.1, 0xfbfbf4],
  [0.115, 0.18, 0.29, 0.02, 0.05, 0.05, INK],
  [-0.105, 0.18, 0.28, 0.02, 0.1, 0.1, 0xfbfbf4],
  [-0.115, 0.18, 0.29, 0.02, 0.05, 0.05, INK],
]);

// ------------------------------------------------------------------ made and worn

export interface Built2 {
  ufolift?: UfoProps;
  racecar?: CarProps;
  cannon?: CannonProps;
  rockstar?: RockProps;
  surfwave?: SurfProps;
}
export type Show2 = keyof Built2;

/** Make what `id` needs into `out`, hidden. `beam`: a lamp's beam (celebProps.ts beamCone). */
export function makeProps2(id: Show2, m: PropMaker, out: Built2, beam: BeamShape): void {
  const { c1, c2 } = m;
  const solid = (g: THREE.BufferGeometry): THREE.Mesh => m.mesh(m.keep(g));
  const glow = (g: THREE.BufferGeometry): THREE.Mesh => {
    const o = new THREE.Mesh(m.keep(g), m.light);
    o.renderOrder = 3;
    return o;
  };
  if (id === 'ufolift') {
    const root = m.add(turntable());
    const hull = solid(hullGeometry(c1, c2));
    const rim = solid(rimGeometry());
    const pilot = solid(pilotGeometry(c1));
    pilot.position.y = 0.98;
    const glass = glow(glassGeometry());
    glass.position.y = 1;
    const beam_ = glow(shaft(0.62, 1.5));
    beam_.visible = false;
    root.add(hull, rim, pilot, glass);
    // (The beam stays straight up and down however the saucer rocks.)
    m.add(beam_);
    const antennae = m.add(solid(antennaeGeometry()));
    out.ufolift = { root, hull, rim, pilot, glass, beam: beam_, antennae };
  } else if (id === 'racecar') {
    const root = m.add(turntable());
    const body = solid(carGeometry(c1, c2));
    const rims = over(0x24242c, c2, over(0x24242c, c1, PALE));
    const front = solid(axleGeometry(CAR.frontR, 0.34, 0.72, rims));
    front.position.y = CAR.frontR;
    const rear = solid(axleGeometry(CAR.rearR, 0.44, 0.76, rims));
    rear.position.set(CAR.rear, CAR.rearR, 0);
    root.add(body, front, rear);
    const flag = m.add(solid(flagGeometry()));
    const podium = m.add(solid(podiumGeometry(c1, c2)));
    const bottle = m.add(solid(bottleGeometry(c1)));
    out.racecar = { root, body, front, rear, flag, podium, bottle };
  } else if (id === 'cannon') {
    const root = m.add(turntable());
    const wheels = solid(gunWheels());
    wheels.position.y = GUN.axle;
    const barrel = solid(barrelGeometry(c1, c2));
    barrel.position.y = GUN.hang;
    root.add(solid(carriageGeometry()), wheels, barrel);
    const hoop = m.add(solid(hoopGeometry(c1)));
    const paper = solid(paperGeometry());
    hoop.add(paper);
    const hay = m.add(solid(hayGeometry()));
    const cape = m.add(solid(capeGeometry()));
    const helmet = m.add(solid(helmetGeometry(c1, c2)));
    out.cannon = { root, wheels, barrel, hoop, paper, hay, cape, helmet };
  } else if (id === 'rockstar') {
    const root = m.add(turntable());
    const stage = solid(gigGeometry(c1, c2, m.word));
    const cones = solid(gigCones(c1));
    const fire = solid(fireGeometry());
    fire.castShadow = false;
    fire.position.set(GIG.fireX, GIG.floor, 0);
    const beams = new THREE.InstancedMesh(m.keep(beam()), m.light, GIG_BEAMS);
    beams.frustumCulled = false;
    beams.renderOrder = 3;
    const c = new THREE.Color();
    for (let i = 0; i < GIG_BEAMS; i++) beams.setColorAt(i, c.set(PARTY[i]));
    beams.visible = false;
    root.add(stage, cones, fire, beams);
    const guitar = m.add(solid(guitarGeometry()));
    out.rockstar = { root, stage, cones, fire, beams, guitar };
  } else {
    const root = m.add(turntable());
    const w = waveGeometries();
    const wall = solid(w.wall);
    const foam = solid(w.foam);
    foam.castShadow = false;
    root.add(wall, foam);
    const board = m.add(solid(boardGeometry(c1, c2)));
    board.rotation.order = 'YZX';
    const tubes: [THREE.Mesh, THREE.Mesh] = [m.add(solid(tubeGeometry(0xff3d5a))), m.add(solid(tubeGeometry(0xffb21e)))];
    const shark = m.add(solid(sharkGeometry()));
    const fish = m.add(solid(fishGeometry()));
    out.surfwave = { root, wall, foam, board, tubes, shark, fish };
  }
}

/** The instanced things of the five: their own buffers go with them. */
export function dropProps2(b: Built2): void {
  b.rockstar?.beams.dispose();
}
