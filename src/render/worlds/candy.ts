import { mix, shade, vivid } from '../palette';
import { Burst, Clay, ballOf, hash2, hills, land, type Shape, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { cloud, spot } from './props';

/**
 * CANDY LAND: iced ground the colour of mint ice cream, lollipop trees, gumdrop bushes, a street of gingerbread houses,
 * a chocolate river with a wafer bridge, scoops of ice cream for hills, candyfloss in a pink sky. A cake as tall as a
 * block of flats stands behind the far stand with its candles lit, and gummy bears the size of houses sit round the
 * ground: score and they jump, and the cake goes off like a party popper.
 */
const ICING = [0xc9f2d4, 0xb9ebc8, 0xd8f7dd] as const;
const SWEETS = [0xff4f93, 0xffc52e, 0x3fc6f0, 0xff8a2b, 0x9b5cf0, 0x5ccc4a] as const;
const WHITE = 0xfffaf4;
const GINGER = 0xc07a40;
const CHOC = 0x6a3a22;
const RIVER_Z = -99;

const out = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 8) - 108);
/** The scoops: ice cream hills round the edge of the land. */
const SCOOPS: readonly (readonly [number, number, number, number])[] = [
  [-150, -168, 52, 0xffb3d0], [-70, -262, 66, 0xfff0c2], [46, -238, 58, 0xc8a07a], [176, -170, 60, 0xffb3d0], [214, -50, 44, 0xbdf0d0],
  [-206, -60, 48, 0xfff0c2], [-190, 62, 42, 0xc8a07a], [196, 74, 46, 0xfff0c2], [-90, 176, 40, 0xbdf0d0], [70, 190, 48, 0xffb3d0], [-10, 214, 40, 0xc8a07a],
];
function scoop(x: number, z: number): { y: number; c: number } | null {
  let best: { y: number; c: number } | null = null;
  for (const [cx, cz, r, c] of SCOOPS) {
    const d = Math.hypot(x - cx, z - cz);
    if (d >= r) continue;
    const y = Math.sqrt(1 - (d / r) ** 2) * r * 0.86;
    if (!best || y > best.y) best = { y, c };
  }
  return best;
}
const river = (x: number, z: number) => Math.abs(z - RIVER_Z - Math.sin(x * 0.028) * 7);
function height(x: number, z: number): number {
  const rv = river(x, z);
  if (rv < 9) return -1.5;
  const d = out(x, z);
  const s = scoop(x, z);
  const y = Math.min(1, d / 50) * hills(x, z, 58, 3) * 7;
  return Math.round(Math.max(y, s ? s.y : 0) / 1.3) * 1.3 - 0.1;
}

/** A gummy bear sitting up, 14 cells wide: see-through bright, its belly paler. */
function bearClay(c: number): Clay {
  const g = new Clay(14, 20, 12);
  const hi = mix(c, 0xffffff, 0.34);
  const f = (x: number, y: number, z: number) => (z > 7 && Math.hypot(x - 6.5, (y - 6) * 0.9) < 3.4 ? hi : c);
  g.ball(7, 6, 5.4, 5, 5.9, 4.4, f);
  g.ball(7, 13.8, 5.8, 4.3, 4, 3.9, c);
  for (const s of [-1, 1]) {
    g.ball(7 + s * 3.4, 17.6, 5.4, 1.7, 1.7, 1.2, c);
    g.ball(7 + s * 3.4, 17.6, 6.4, 0.9, 0.9, 0.9, hi);
    g.limb([7 + s * 4.4, 9, 6], [7 + s * 4.6, 6.6, 9.4], 1.8, 1.5, c);
    g.limb([7 + s * 3.4, 1.7, 5.5], [7 + s * 4.2, 1.7, 9.6], 1.9, 1.8, c);
    g.ball(7 + s * 4.2, 2, 10.8, 1.2, 1.2, 0.9, hi);
  }
  g.ball(7, 12.6, 9, 1.8, 1.5, 1.2, hi);
  for (const [x, y, k] of [[5, 14, 0x3a2030], [8, 14, 0x3a2030], [6, 13, 0x3a2030], [7, 13, 0x3a2030]] as const) for (let z = 11; z > 5; z--) if (g.filled(x, y, z)) { g.set(x, y, z, k); break; }
  return g;
}

/** A lollipop: a stick and a swirled disc, broad side towards the ground. */
function lolly(s: Shape, x: number, y: number, z: number, h: number, a: number, b: number, rot: number): void {
  const R = h > 8 ? 6 : 4;
  const g = new Clay(R * 2 + 1, R * 2 + 1, 2);
  for (let i = 0; i < R * 2 + 1; i++) for (let j = 0; j < R * 2 + 1; j++) {
    const dx = i - R, dy = j - R, d = Math.hypot(dx, dy);
    if (d > R + 0.3) continue;
    const arm = (Math.atan2(dy, dx) / 6.283) * 2 + (d / R) * 1.3;
    for (let k = 0; k < 2; k++) g.set(i, j, k, arm - Math.floor(arm) < 0.5 ? a : b);
  }
  const k = (h * 0.52) / (R * 2 + 1);
  s.at(x, y, z, () => {
    s.box(0, h * 0.3, 0, h * 0.045, h * 0.62, h * 0.045, WHITE);
    s.at(0, h * 0.74, 0, () => s.clay(g, k, [R + 0.5, R + 0.5, 1]), 0, [1, 1, 2.2]);
  }, rot);
}
/** A gumdrop dusted with sugar. */
function gumdrop(s: Shape, x: number, y: number, z: number, r: number, c: number): void {
  const pale = mix(c, 0xffffff, 0.3);
  s.box(x, y + r * 0.28, z, r * 2, r * 0.56, r * 2, c, { top: pale });
  s.box(x, y + r * 0.8, z, r * 1.6, r * 0.55, r * 1.6, mix(c, 0xffffff, 0.08), { top: pale });
  s.box(x, y + r * 1.24, z, r * 1.05, r * 0.4, r * 1.05, mix(c, 0xffffff, 0.16), { top: mix(c, 0xffffff, 0.45) });
}
/** A candy cane, its hook towards `rot`. */
function cane(s: Shape, x: number, y: number, z: number, h: number, c: number, rot: number): void {
  const w = h * 0.1;
  const n = 8;
  s.at(x, y, z, () => {
    for (let i = 0; i < n; i++) s.box(0, (i + 0.5) * (h * 0.8 / n), 0, w, h * 0.8 / n, w, i % 2 ? c : WHITE);
    for (const [dx, dy, k] of [[0.06, 0.84, 0], [0.16, 0.92, 1], [0.28, 0.92, 0], [0.37, 0.84, 1], [0.38, 0.74, 0]] as const) s.box(dx * h, dy * h, 0, w * 1.15, w * 1.15, w, k ? c : WHITE);
  }, rot);
}
function icecream(s: Shape, x: number, y: number, z: number, h: number, i: number): void {
  // Dropped upside down, melting, its cone in the air.
  const c = [0xffb3d0, 0xfff0c2, 0xc8a07a, 0xbdf0d0][i % 4];
  s.at(x, y, z, () => s.clay(ballOf(4, c, 0.8), h * 0.075, [4, 1, 4]));
  s.box(x, y + 0.2, z, h * 0.75, 0.5, h * 0.68, mix(c, 0xffffff, 0.25));
  for (let k = 0; k < 6; k++) s.box(x, y + h * (0.42 + k * 0.1), z, h * 0.46 * (1 - k / 6.4), h * 0.105, h * 0.46 * (1 - k / 6.4), k % 2 ? 0xe0a85a : 0xc98d42);
}

function house(w: WorldBuild, x: number, y: number, z: number, k: number, i: number, rot: number): void {
  const { still, glow } = w.parts;
  const both = (fn: () => void) => still.at(x, y, z, () => glow.at(x, y, z, fn, rot, k), rot, k);
  const trim = SWEETS[i % 6], other = SWEETS[(i + 2) % 6];
  both(() => {
    still.box(0, 2.6, 0, 8, 5.2, 6.4, i % 3 === 1 ? shade(GINGER, 0.86) : GINGER);
    still.box(0, 0.3, 0, 8.6, 0.6, 7, WHITE);
    // The gable ends, stepped, and an iced roof whose edge has run.
    for (let q = 0; q < 5; q++) still.box(0, 5.4 + q * 0.62, 0, 8 - q * 1.55, 0.64, 6.4, i % 3 === 1 ? shade(GINGER, 0.86) : GINGER);
    for (const sx of [-1, 1]) {
      still.box(sx * 2.45, 7, 0, 6.5, 0.7, 7.8, WHITE, { rotZ: -sx * 0.66, top: mix(trim, 0xffffff, 0.72) });
      for (let q = 0; q < 6; q++) {
        if (q < 4) still.box(sx * 4.95, 4.75 - (hash2(i, q) > 0.5 ? 0.3 : 0), -2.9 + q * 1.95, 0.5, 0.9 + hash2(q, i) * 0.7, 1, WHITE);
        if (q % 2 === i % 2) still.at(sx * (1.3 + (q % 3) * 1.25), 8.1 - (q % 3) * 0.98, -2.6 + Math.floor(q / 3) * 2.9 + (q % 2) * 1.2, () => still.box(0, 0.25, 0, 0.8, 0.5, 0.8, SWEETS[(q + i) % 6]), 0, 1, 0, -sx * 0.66);
      }
    }
    still.box(0, 9.15, 0, 1, 0.7, 8, trim);
    still.box(2.4, 9, -1.6, 1.3, 3, 1.3, 0xffffff, { top: trim });
    for (let q = 0; q < 3; q++) still.box(2.4, 8.2 + q, -1.6, 1.36, 0.4, 1.36, trim);
    // Door, windows with the light on, candy canes either side, buttons up the front.
    still.box(0, 1.7, 3.3, 1.9, 3.2, 0.3, CHOC, { top: WHITE });
    still.box(0, 3.45, 3.36, 2.5, 0.5, 0.4, WHITE);
    glow.box(0.5, 1.6, 3.5, 0.3, 0.3, 0.1, 0xffd23a);
    for (const sx of [-1, 1]) {
      glow.box(sx * 2.6, 2.7, 3.24, 1.6, 1.6, 0.16, 0xffd873);
      still.box(sx * 2.6, 2.7, 3.36, 0.2, 1.7, 0.1, WHITE);
      still.box(sx * 2.6, 2.7, 3.36, 1.7, 0.2, 0.1, WHITE);
      still.box(sx * 2.6, 1.7, 3.4, 2, 0.35, 0.5, other);
      for (let q = 0; q < 5; q++) still.box(sx * 1.35, 0.5 + q * 0.64, 3.6, 0.42, 0.64, 0.42, q % 2 ? trim : WHITE);
      glow.box(sx * 4.05, 2.8, 0, 0.12, 1.5, 1.6, 0xffd873);
    }
    glow.box(0, 6.4, 3.26, 1.2, 1.2, 0.1, 0xffe9a8);
  });
}

function cake(w: WorldBuild, x: number, z: number): { x: number; y: number; z: number }[] {
  const { still, glow } = w.parts;
  const TIERS = [[34, 19, 0xff9cc4, WHITE], [25.5, 17, 0xfff3cf, vivid(w.club.shirt)], [17.5, 15, 0x9fe6ee, WHITE], [10, 12, 0xffb347, vivid(w.club.shirt2)]] as const;
  let y = 0;
  const flames: { x: number; y: number; z: number }[] = [];
  still.box(x, 0.5, z, 82, 1.4, 82, 0xe8e4f2, { top: 0xffffff });
  TIERS.forEach(([r, h, c, ice], t) => {
    const n = Math.round(r / 1.7);
    const slab = (yy: number, hh: number, col: number, k: number) => still.at(x, yy, z, () => still.clay(new Clay(n * 2, 1, n * 2).ball(n, 0.5, n, n, 9, n, col), (r * k) / n, [n, 0, n]), 0, [1, hh / ((r * k) / n), 1]);
    slab(y + 1, h * 0.46, c, 1);
    slab(y + 1 + h * 0.46, h * 0.1, ice, 1.03);
    slab(y + 1 + h * 0.56, h * 0.44, c, 1);
    slab(y + 1 + h * 0.94, h * 0.1, WHITE, 1.05);
    // Icing run down over the edge, a pearl on every other drip.
    const m = Math.round(r * 0.95);
    for (let i = 0; i < m; i++) {
      const a = (i / m) * 6.283;
      const l = h * (0.14 + hash2(i, t) * 0.22);
      still.box(x + Math.cos(a) * r * 1.02, y + 1 + h * 0.96 - l / 2, z + Math.sin(a) * r * 1.02, 2, l, 2, WHITE, { rotY: -a });
      if (i % 2 === 0) still.box(x + Math.cos(a) * r * 1.05, y + 2.1, z + Math.sin(a) * r * 1.05, 2.1, 2.1, 2.1, SWEETS[(i / 2 + t) % 6], { rotY: -a });
    }
    y += h;
    const cn = [10, 8, 6, 5][t];
    for (let i = 0; i < cn; i++) {
      const a = (i / cn) * 6.283 + t * 0.4;
      const q = t === 3 ? 6 : r - 3.4;
      const px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
      for (let k = 0; k < 4; k++) still.box(px, y + 1.8 + k * 1.3, pz, 1.5, 1.3, 1.5, k % 2 ? WHITE : SWEETS[(i + t) % 6]);
      glow.move('bob', { speed: 9 + i, phase: i * 2, weight: 0.16, pivot: [px, y + 7.6, pz] }, () => {
        glow.box(px, y + 7.5, pz, 1.4, 2, 1.4, 0xffb02e);
        glow.box(px, y + 7.9, pz, 0.6, 1.8, 0.6, 0xfff1a8);
      });
      flames.push({ x: px, y: y + 8, z: pz });
    }
  });
  still.at(x, y + 5.4, z, () => still.clay(ballOf(4, 0xff2f4f), 1.35, [4, 4, 4]));
  still.box(x + 0.9, y + 13, z, 0.9, 6, 0.9, 0x5aa03a, { rotZ: -0.3 });
  return flames;
}

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky } = w.parts;
  const { site, rng, club } = w;
  const CELL = 8;
  const H = (x: number, z: number) => height(Math.floor(x / CELL) * CELL + CELL / 2, Math.floor(z / CELL) * CELL + CELL / 2);
  land(still, 240, CELL, height, (x, z, y) => {
    if (river(x, z) < 9) return null;
    const s = scoop(x, z);
    if (s && y > 2 && Math.abs(Math.round(s.y / 1.3) * 1.3 - 0.1 - y) < 0.1) {
      const drip = y > s.y * 0.5 && hash2(Math.floor(x / 16), Math.floor(z / 16), 4) > 0.86;
      return drip ? CHOC : shade(s.c, 0.97 + hash2(x, z, 3) * 0.06);
    }
    if (river(x, z) < 14) return 0xffe9c8;
    return ICING[(Math.floor((x + z) / 24) & 1) + (hash2(Math.floor(x / 16), Math.floor(z / 16), 6) > 0.84 ? 1 : 0)];
  }, (x, z, y) => { const s = scoop(x, z); return s && y > 2 ? shade(s.c, 0.86) : river(x, z) < 20 ? 0xd8a86a : 0x9fd8b4; });
  land(still, 420, 20, (x, z) => Math.round((hills(x, z, 90, 8) * 26) / 4) * 4, (x, z) => (hills(x, z, 60, 2) > 0.5 ? 0xffd6e6 : 0xd8f3e0), () => 0xf0b8d0, 240);

  // ---- the chocolate river: slabs of light and dark running along it, marshmallows riding on it
  for (let x = -236; x < 236; x += 8) {
    const z = RIVER_Z + Math.sin(x * 0.028) * 7;
    for (let k = 0; k < 3; k++) glow.move('pulse', { speed: 1.5, phase: -x * 0.09 + k * 1.9, weight: 0.24, pivot: [x, -0.9, z] }, () => glow.box(x, -0.95, z + (k - 1) * 6.6, 8.1, 0.3, 6.7, k === 1 ? 0x7e4527 : 0x6f3a20));
  }
  for (let i = 0; i < 11; i++) {
    const z = RIVER_Z + ((i % 3) - 1) * 3.4;
    live.move('slide', { speed: 3.4, reach: 232, pivot: [i * 42 - 230, -0.1, z] }, () => live.box(i * 42 - 230, 0.1, z, 3, 2.1, 3, i % 2 ? 0xffd0e0 : WHITE, { rotY: i }));
  }
  for (const bx of [-34, 78]) {
    const z = RIVER_Z + Math.sin(bx * 0.028) * 7;
    for (let k = -4; k <= 4; k++) still.box(bx, 1.4 + (1 - (k / 4) ** 2) * 2.6, z + k * 2.9, 7, 0.8, 3, k % 2 ? 0xe0a85a : 0xc98d42, { top: k % 2 ? 0xecbd72 : 0xd89c50 });
    for (const s of [-1, 1]) for (const k of [-12, 0, 12]) cane(still, bx + s * 3.6, k ? 0 : 3.6, z + k, 5, club.shirt, s > 0 ? 0 : Math.PI);
  }

  // ---- the cake, the street of houses, the bears
  const flames = cake(w, -46, -152);
  const HOUSES: readonly (readonly [number, number, number])[] = [[108, -76, 1.9], [130, -58, 1.6], [128, -88, 2.2], [-112, -72, 1.9], [-132, -52, 1.7], [16, -82, 1.5], [46, -84, 1.6], [116, 40, 1.8], [138, 22, 2], [-116, 30, 1.9], [-138, 8, 1.7], [-40, 92, 1.4], [30, 96, 1.4]];
  HOUSES.forEach(([x, z, k], i) => { if (site.clear(x, z, 6)) house(w, x, H(x, z), z, k, i, Math.atan2(-x, -z - 6)); });
  const BEARS: readonly (readonly [number, number, number, number])[] = [[96, -112, 1.65, 0], [-104, -106, 1.5, 4], [148, -112, 1.4, 1], [-112, 66, 1.05, 5], [112, 74, 1.05, 2], [4, 118, 0.9, 3]];
  BEARS.forEach(([x, z, k, c], i) => {
    if (!site.clear(x, z, 9)) return;
    const y = Math.max(0, H(x, z));
    live.move('jump', { speed: 4.4 + (i % 3) * 0.35, phase: i * 0.9, weight: 15, pivot: [x, y, z] }, () => live.at(x, y, z, () => live.clay(bearClay(SWEETS[c]), k, [7, 0, 6]), Math.atan2(-x, -z)));
  });

  // ---- sweets everywhere else
  const sweet = (x: number, z: number, k: number, i: number) => {
    const y = site.clear(x, z, 0) ? H(x, z) : 0;
    if (y < -1) return;
    const a = SWEETS[i % 6];
    const rot = Math.atan2(-x, -z) + (hash2(i, 8) - 0.5) * 0.8;
    const q = i % 8;
    if (q < 3) lolly(still, x, y, z, 5.4 * k, a, WHITE, rot);
    else if (q < 5) gumdrop(still, x, y, z, 1.35 * k, a);
    else if (q === 5) cane(still, x, y, z, 4.4 * k, a, rot);
    else if (q === 6) icecream(still, x, y, z, 4 * k, i);
    else {
      // A wrapped sweet lying where it fell.
      still.at(x, y + 0.8 * k, z, () => {
        still.box(0, 0, 0, 2 * k, 1.5 * k, 1.5 * k, a, { top: mix(a, 0xffffff, 0.35) });
        still.box(0, 0, 0, 0.5 * k, 1.56 * k, 1.56 * k, WHITE);
        for (const s of [-1, 1]) still.box(s * 1.5 * k, 0, 0, 0.8 * k, 1.1 * k, 1.8 * k, mix(a, 0xffffff, 0.2));
      }, rot);
    }
  };
  site.belt(site.level < 2 ? 5.2 : 4.7, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 96);
    sweet(x, z, low ? 0.72 : 0.95 + rng.next() * 0.35 + row * 0.14, i);
  });
  site.scatter(site.level < 3 ? 44 : 54, [-172, 172, -190, 165], 10.5, (x, z, i) => Math.abs(z - 70) > 6 && sweet(x, z, site.low(x, z) ? 1.25 : 1.7 + rng.next() * 1.5, i));

  // ---- along the boards, and icing dripping off every roof with a sweet on the end of it
  site.verge(2.9, (x, z, rot, i) => {
    if (i % 3 === 0) cane(still, x, 0, z, 1.7, SWEETS[(i / 3) % 6], rot + (i % 2 ? Math.PI : 0));
    else if (i % 3 === 1) gumdrop(still, x, 0, z, 0.52, SWEETS[i % 6]);
    else lolly(still, x, 0, z, 1.9, SWEETS[(i + 2) % 6], WHITE, rot);
  });
  site.eaves(1.7, (x, y, z, rot, i) => still.at(x, y, z, () => {
    const l = 0.5 + hash2(i, 3) * 1.5;
    still.box(0, 0, 0, 1.75, 0.5, 0.5, WHITE);
    still.box(0, -l / 2, 0, 0.95, l, 0.42, WHITE);
    if (i % 4 === 0) still.box(0, -l - 0.35, 0, 0.8, 0.8, 0.5, SWEETS[(i / 4) % 6]);
  }, rot));

  // ---- a little train puffing along behind the near side: engine, tender, trucks of sweets, liquorice rails
  const TZ = 70;
  for (const q of [-1, 1]) still.box(0, 0.12, TZ + q * 1.5, 330, 0.4, 0.4, 0x3a2430);
  for (let x = -160; x <= 160; x += 5) still.box(x, 0, TZ, 1.2, 0.24, 4.6, (x / 5) % 2 ? 0xe0a85a : 0xc98d42);
  for (let i = 0; i < 6; i++) live.move('slide', { speed: 9, reach: 160, weight: 0, pivot: [40 - i * 7.6, 0.2, TZ] }, () => live.at(40 - i * 7.6, 0.2, TZ, () => {
    const c = SWEETS[(i + 3) % 6];
    if (i === 0) {
      live.box(0.9, 2.2, 0, 4, 2.6, 2.8, vivid(club.shirt), { top: mix(vivid(club.shirt), 0xffffff, 0.3) });
      live.box(-2, 3.4, 0, 2.4, 4.6, 3.2, vivid(club.shirt2));
      live.box(-2, 6, 0, 3, 0.6, 3.8, WHITE);
      live.box(2, 4.4, 0, 1.1, 2.2, 1.1, 0xffd23a, { top: CHOC });
      live.box(3.1, 1.8, 0, 0.4, 1.6, 1.6, 0xffd23a);
    } else {
      live.box(0, 1.9, 0, 6, 1.8, 3, c, { top: WHITE });
      for (let q = 0; q < 4; q++) live.box(-1.8 + q * 1.2, 3.2, (q % 2 ? 1 : -1) * 0.7, 1.4, 1.4, 1.4, SWEETS[(q + i) % 6]);
    }
    for (const sx of [-1.8, 1.8]) for (const sz of [-1.5, 1.5]) live.box(sx, 0.75, sz, 1.5, 1.5, 0.5, CHOC);
  }));

  // ---- the sky: candyfloss, a rainbow, a smiling sweet of a sun
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * 6.283 + hash2(i, 2) * 0.3;
    const r = 250 + hash2(i, 4) * 90;
    sky.move('orbit', { speed: 0.004, pivot: [0, 0, 0] }, () => sky.at(Math.cos(a) * r, 74 + hash2(i, 5) * 74, Math.sin(a) * r, () => cloud(sky, 0, 0, 0, 46 + hash2(i, 6) * 40, i % 3 === 0 ? 0xbfe6ff : i % 3 === 1 ? 0xffc2de : 0xffe0ee, i), Math.PI / 2 - a));
  }
  const BOW = [0xff6a8a, 0xffab4a, 0xffe45a, 0x7fe08a, 0x6fc8ff, 0xb48cff] as const;
  BOW.forEach((c, k) => {
    for (let i = 0; i < 30; i++) {
      const a0 = (i / 30) * Math.PI, a1 = ((i + 1) / 30) * Math.PI;
      const r0 = 190 - k * 9, r1 = r0 - 9;
      const p = (r: number, a: number): [number, number, number] => [70 + Math.cos(a) * r, -26 + Math.sin(a) * r, -380];
      sky.quad([p(r0, a0), p(r0, a1), p(r1, a1), p(r1, a0)], mix(c, 0xffd9e2, 0.3));
    }
  });
  spot(sky, 2.4, 0.7, 600, 54, 0xfff2b0);
  spot(sky, 2.4, 0.7, 602, 84, 0xffdca8);

  const sprinkles: Spark[] = [];
  flames.forEach((f, i) => {
    for (let k = 0; k < 7; k++) {
      const a = i * 1.7 + k * 0.9;
      sprinkles.push({ at: [f.x, f.y, f.z], v: [Math.cos(a) * (4 + k * 2.4), 24 + (k % 4) * 9, Math.sin(a) * (4 + k * 2.4)], delay: (i % 10) * 0.05 + (k > 3 ? 0.45 : 0), life: 2.4 + (k % 3) * 0.4, size: 1.8 + (k % 3) * 0.7, g: 15, drag: 0.7, color: [...SWEETS, WHITE, vivid(club.shirt)][(i + k) % 8] });
    }
  });
  const party = w.burst(new Burst(sprinkles));
  return { goal: () => party.fire() };
}

const day: WorldMood = {
  skyTop: 0xff9ccc, skyMid: 0xffc6de, skyBottom: 0xfff0d2, fog: 0xffd9e2, near: 240, far: 600, hemi: 0xffe4f2, ground: 0xd8c0b8,
  land: [1.02, 1, 1.02], glow: 1, lawn: [0.86, 0.88, 2.6], stand: [1.04, 0.98, 1.02],
};
export const CANDY: WorldDef = {
  sound: 'cake',
  moods: {
    day,
    sunset: { ...day, heaven: [1, 0.86, 0.9], skyTop: 0x9a5cf0, skyMid: 0xff7ab8, skyBottom: 0xffc27a, fog: 0xffa8a0, land: [0.94, 0.92, 1.1], lawn: [0.88, 0.88, 1.5], stand: [1, 0.96, 1.06] },
    night: { ...day, heaven: [0.5, 0.4, 0.74], skyTop: 0x1c0f4a, skyMid: 0x4a1f7a, skyBottom: 0x8a3a90, fog: 0x4c2472, hemi: 0x9a7ae0, ground: 0x4a3a5a, land: [0.3, 0.27, 0.46], glow: 1.12, lawn: [0.84, 0.94, 2.05] },
  },
  motes: { n: 84, size: [0.12, 0.17], vy: [-1.7, -0.9], drift: [0.4, 0.15], wander: 0.8, colors: SWEETS, alpha: 0.95, stretch: 3.4 },
  weather: () => 'clear',
  build,
  arrive: { px: 118, py: 50, pz: 146, tx: -16, ty: 36, tz: -74, fov: 42 },
  goalShot: (_gx, s, o) => { o.px = 20; o.py = 27; o.pz = 78; o.tx = -14 + s * 3; o.ty = 33 + s; o.tz = -86; o.fov = 54; },
};
