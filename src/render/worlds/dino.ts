import { mix, shade } from '../palette';
import { Burst, Clay, hash2, hills, land, type Shape, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { cloud, spot } from './props';

/**
 * LOST ISLAND: jungle, palms and giant ferns round a clearing, the sea beyond, and over it all a volcano, smoking, with
 * two slow rivers of lava down it. Long necks walk by behind the far stand, their heads over its roof; three horns graze,
 * big winged reptiles wheel overhead. Score, and the volcano goes up.
 */
const GRASSY = [0x6fae45, 0x7bbb4c, 0x64a03f] as const;
const LEAF = [0x3f9a3a, 0x55b142, 0x2f8640, 0x78c24a] as const;
const TRUNK = 0x9a6b40;
const LAVA = [0xff5a1a, 0xff8a1f, 0xffc23a] as const;
/** The volcano: over the middle of the far stand's roof, a little to the right. */
const V = { x: 34, z: -262, r: 150, h: 142, mouth: 19 };

const out = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 8) - 106);
/** The lava's two ways down: compass angles on the cone. */
const FLOWS = [1.86, 1.12] as const;
function cone(x: number, z: number): { y: number; d: number; flow: number } | null {
  const dx = x - V.x, dz = z - V.z;
  const d = Math.hypot(dx, dz);
  if (d >= V.r) return null;
  const a = Math.atan2(dz, dx);
  const rough = 1 + 0.14 * Math.sin(a * 5 + 1) + 0.08 * Math.sin(a * 11 + d * 0.05);
  const t = d / (V.r * rough);
  let y = t >= 1 ? 0 : V.h * (1 - t) ** 1.45 * 1.12;
  if (d < V.mouth) y = V.h * 0.77;
  let flow = 9;
  for (const f of FLOWS) {
    const wind = f + Math.sin(d * 0.055 + f * 3) * 0.16;
    flow = Math.min(flow, Math.abs(Math.atan2(Math.sin(a - wind), Math.cos(a - wind))) * d);
  }
  if (flow < 7 && d >= V.mouth && y > 5) y -= 2.5;
  return { y: Math.min(y, V.h * 0.86), d, flow };
}
function height(x: number, z: number): number {
  const d = out(x, z);
  const c = cone(x, z);
  // (The island ends in a beach and the sea beyond, but not where the mountain stands.)
  const shore = Math.hypot(x * 0.9, z + 30) - 205 - Math.sin(Math.atan2(z, x) * 5) * 14;
  let y = Math.min(1, d / 45) * (hills(x, z, 52, 2) * 11 - 1.5 + hills(x, z, 19, 3) * 3);
  if (shore > -26) y = Math.min(y, Math.max(-3, -shore * 0.12));
  if (c) y = Math.max(y, c.y);
  return Math.round(y / 1.5) * 1.5 - 0.1;
}

function palm(s: Shape, x: number, y: number, z: number, h: number, i: number): void {
  const lean = (hash2(i, 1) - 0.5) * 0.9, dir = hash2(i, 2) * 6.283;
  const n = 4;
  let px = x, pz = z;
  s.move('sway', { speed: 0.9, phase: i, weight: (_x, yy) => (yy / h) ** 2 * 0.45, pivot: [x, y, z] }, () => {
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      px = x + Math.cos(dir) * lean * h * t * t * 0.5;
      pz = z + Math.sin(dir) * lean * h * t * t * 0.5;
      const w = h * 0.075 * (1.35 - t * 0.6);
      s.box(px, y + h * t, pz, w, h / n + 0.1, w, k % 2 ? TRUNK : shade(TRUNK, 0.86));
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283 + i;
      const l = h * 0.4;
      const c = LEAF[(k + i) % 4];
      s.at(px, y + h, pz, () => {
        s.box(l * 0.36, l * 0.08, 0, l * 0.75, l * 0.07, l * 0.3, c, { rotZ: 0.25, top: mix(c, 0xe8f07a, 0.22) });
        s.box(l * 0.93, -l * 0.08, 0, l * 0.62, l * 0.07, l * 0.24, shade(c, 0.93), { rotZ: -0.75, top: mix(c, 0xe8f07a, 0.14) });
      }, a);
    }
    s.box(px, y + h * 0.95, pz, h * 0.15, h * 0.08, h * 0.13, 0x7a4a26);
  });
}
/** A fern as big as a car: fronds curling out from the middle. */
function fern(s: Shape, x: number, y: number, z: number, k: number, i: number): void {
  s.at(x, y, z, () => {
    for (let q = 0; q < 6; q++) {
      const c = LEAF[(q + i) % 4];
      s.at(0, 0, 0, () => {
        s.box(0.55 * k, 0.6 * k, 0, 1.2 * k, 0.14 * k, 0.56 * k, c, { rotZ: 0.75, top: mix(c, 0xd8f07a, 0.2) });
        s.box(1.42 * k, 0.8 * k, 0, 1.1 * k, 0.14 * k, 0.42 * k, c, { rotZ: -0.45, top: mix(c, 0xd8f07a, 0.32) });
      }, (q / 6) * 6.283 + i);
    }
  });
}
/** A jungle tree: a buttressed trunk under flat slabs of leaves, creepers hanging. */
function jungle(s: Shape, x: number, y: number, z: number, h: number, i: number): void {
  const c = LEAF[i % 4];
  s.box(x, y + h * 0.3, z, h * 0.09, h * 0.62, h * 0.09, 0x7a5a3a);
  for (let q = 0; q < 3; q++) s.box(x + Math.cos(q * 2.1 + i) * h * 0.07, y + h * 0.06, z + Math.sin(q * 2.1 + i) * h * 0.07, h * 0.07, h * 0.14, h * 0.07, 0x6a4c30);
  for (let q = 0; q < 5; q++) {
    const a = q * 2.4 + i, r = q === 4 ? 0 : h * 0.2;
    const w = h * (q === 4 ? 0.46 : 0.36);
    s.box(x + Math.cos(a) * r, y + h * (0.56 + q * 0.085), z + Math.sin(a) * r, w, h * 0.13, w, shade(c, 0.88 + q * 0.05), { top: mix(c, 0xd8f07a, 0.1 + q * 0.05) });
  }
  for (let q = 0; q < 3; q++) s.box(x + Math.cos(q * 2 + i) * h * 0.27, y + h * 0.44, z + Math.sin(q * 2 + i) * h * 0.27, 0.22, h * 0.24, 0.22, 0x5a9a3a);
}
function flower(s: Shape, x: number, y: number, z: number, k: number, c: number): void {
  s.box(x, y + 0.5 * k, z, 0.14 * k, 1 * k, 0.14 * k, 0x4a9a3a);
  for (const [dx, dz] of [[0.34, 0], [-0.34, 0], [0, 0.34], [0, -0.34]] as const) s.box(x + dx * k, y + 1.02 * k, z + dz * k, 0.42 * k, 0.16 * k, 0.42 * k, c);
  s.box(x, y + 1.1 * k, z, 0.32 * k, 0.24 * k, 0.32 * k, 0xffe25a);
}

/** A long neck side on, nose towards +x, body on its feet: 38 cells long, 30 high. The four legs are left off (they walk). */
function neckClay(c: number, belly: number): Clay {
  const g = new Clay(46, 33, 9);
  const dark = shade(c, 0.86);
  const paint = (x: number, y: number) => (y < 10 && x > 9 && x < 26 ? belly : (x * 3 + y * 5) % 17 < 3 ? dark : c);
  g.ball(17, 13, 4.5, 9.4, 5.4, 4.4, paint);
  g.limb([10, 13, 4.5], [0.5, 7, 4.5], 3.1, 0.7, paint);
  g.limb([24, 15, 4.5], [30, 21, 4.5], 3.4, 2.3, paint);
  g.limb([30, 21, 4.5], [34, 28, 4.5], 2.3, 1.7, paint);
  g.ball(37, 29.4, 4.5, 3.6, 1.9, 1.9, c);
  g.ball(39.4, 28.6, 4.5, 2, 1.5, 1.7, mix(c, 0xffffff, 0.15));
  g.ball(35.6, 30.9, 4.5, 1.4, 1.4, 1.2, dark);
  for (const z of [2, 6]) { g.set(37, 30, z, 0xffffff); g.set(38, 30, z, 0x1c1c26); }
  for (const z of [3, 5]) g.set(41, 29, z, 0x2c3a30);
  for (let x = 37; x < 42; x++) for (const z of [2, 3, 5, 6]) if (g.filled(x, 27, z)) g.set(x, 27, z, shade(c, 0.7));
  return g;
}

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky } = w.parts;
  const { site, rng, club } = w;
  const CELL = 8;
  const H = (x: number, z: number) => height(Math.floor(x / CELL) * CELL + CELL / 2, Math.floor(z / CELL) * CELL + CELL / 2);
  const flowAt = (x: number, z: number) => {
    const c = cone(x, z);
    return !!c && c.d >= V.mouth && c.flow < 7 && c.y > 4;
  };
  land(still, 240, CELL, height, (x, z, y) => {
    const c = cone(x, z);
    if (c && c.y > 4 && y > 4) {
      if (c.d < V.mouth || flowAt(x, z)) return 0x4a2a26;
      const k = c.y / V.h;
      const band = hash2(Math.floor(x / 16), Math.floor(z / 16), 5) * 0.12;
      return k < 0.24 ? mix(0x5a9440, 0x7a6a58, k * 3 + band) : mix(0x7a6458, 0x4c3f48, Math.min(1, k + band));
    }
    if (y < -1) return 0x2fb6c8;
    if (Math.hypot(x * 0.9, z + 30) > 176 && y < 2.5) return 0xf2dfa2;
    if (out(x, z) <= 0 && Math.abs(Math.hypot(x, z + 8) - 100) < 6) return 0xb58d58;
    return GRASSY[(Math.floor((x + z * 2) / 24) & 1) + (hash2(Math.floor(x / 16), Math.floor(z / 16), 6) > 0.8 ? 1 : 0)];
  }, (x, z, y) => {
    const c = cone(x, z);
    if (c && c.y > 4) return flowAt(x, z) ? 0x5a2f26 : mix(0x6a584c, 0x43373f, Math.min(1, c.y / V.h + 0.1));
    return y > 6 ? 0x7c7a48 : 0x6f9a40;
  });
  // The sea, all round.
  land(still, 460, 20, () => -3.1, (x, z) => (hash2(Math.floor(x / 40), Math.floor(z / 40), 3) > 0.6 ? 0x35bccb : 0x2aa9c0), undefined, 240);
  // The back of the mountain, past the edge of the finer land.
  land(still, 460, 20, (x, z) => { const c = cone(x, z); return c ? Math.round(c.y / 3) * 3 : -3.2; }, (x, z) => { const c = cone(x, z); return c && c.y > 1 ? mix(0x6a5a4c, 0x4c3f48, Math.min(1, c.y / V.h)) : null; }, () => 0x54464a, 240);

  // ---- lava: slabs of it lying in its two channels, the light running down them; the mouth full of it
  for (const f of FLOWS) for (let d = V.mouth; d < V.r * 0.8; d += 3.6) {
    const a = f + Math.sin(d * 0.055 + f * 3) * 0.16;
    const x = V.x + Math.cos(a) * d, z = V.z + Math.sin(a) * d;
    const gx = Math.floor(x / CELL) * CELL + CELL / 2, gz = Math.floor(z / CELL) * CELL + CELL / 2;
    const y = Math.abs(gx) < 240 && Math.abs(gz) < 240 ? height(gx, gz) : cone(x, z)?.y ?? 0;
    if (y < 3) break;
    glow.move('pulse', { speed: 1.5, phase: -d * 0.13, weight: 0.42, pivot: [gx, y, gz] }, () => {
      glow.box(gx, y + 0.5, gz, CELL * 1.02, 1.9, CELL * 1.02, LAVA[Math.floor(d / 4.4) % 3]);
      glow.box(gx, y - 4.4, gz + CELL * 0.5, CELL * 0.92, 11, 1.4, LAVA[(Math.floor(d / 4.4) + 1) % 3]);
    });
  }
  glow.move('pulse', { speed: 2, weight: 0.3, pivot: [V.x, V.h * 0.8, V.z] }, () => {
    glow.box(V.x, V.h * 0.8, V.z, V.mouth * 1.7, 3, V.mouth * 1.7, LAVA[1]);
    glow.box(V.x + 4, V.h * 0.8 + 1, V.z + 3, V.mouth * 0.8, 3, V.mouth * 0.8, LAVA[2]);
  });
  // Its smoke, puff after puff.
  for (let i = 0; i < 9; i++) live.move('rise', { speed: 9, phase: i * 10.4, reach: 94, weight: 46, pivot: [V.x + (i % 3) * 4 - 4, V.h * 0.8, V.z] }, () => live.at(V.x + (i % 3) * 4 - 4, V.h * 0.8, V.z, () => {
    const c = i % 2 ? 0xd8d0d4 : 0xbfb6be;
    live.box(0, 0, 0, 27, 19, 25, c);
    live.box(11, 6, 4, 17, 15, 16, mix(c, 0xffffff, 0.2));
    live.box(-10, 5, -4, 16, 14, 17, shade(c, 0.94));
  }));
  // A waterfall off the shoulder on the left, into a pool.
  for (const [x, y, z, sx, sy, sz, q] of [[-128, 17, -128, 34, 37, 28, 0], [-150, 13, -122, 24, 28, 30, 1], [-106, 11, -122, 20, 25, 26, 2], [-140, 7, -106, 14, 15, 12, 1], [-113, 5, -106, 12, 12, 12, 0], [-122, 38, -134, 20, 9, 14, 2], [-164, 5, -112, 18, 12, 24, 0]] as const) {
    still.box(x, y, z, sx, sy, sz, [0x8a7660, 0x7c6a58, 0x94806a][q], { top: 0x6fae45 });
    still.box(x + sx * 0.12, y + sy * 0.16, z + sz * 0.3, sx * 0.7, sy * 0.22, sz * 0.5, [0x7c6a58, 0x94806a, 0x86735f][q]);
  }
  for (const [x, y, z] of [[-150, 27, -124], [-118, 42, -136], [-104, 23, -124], [-142, 14, -106]] as const) palm(live, x, y, z, 11, Math.round(-x));
  for (let k = 0; k < 8; k++) glow.move('pulse', { speed: 5, phase: k * 0.8, weight: 0.24, pivot: [-126, 34 - k * 4.4, -110] }, () => glow.box(-128, 33 - k * 4.4, -110.4, 11, 4.5, 1.2, k % 2 ? 0xc8f4ff : 0x9fe2f6));
  for (let k = 0; k < 5; k++) glow.move('pulse', { speed: 3, phase: k, weight: 0.25, pivot: [-128, 0.4, -104] }, () => glow.box(-134 + k * 3.4, 0.3, -103 + (k % 2) * 3, 5, 0.7, 7, 0xb8efff));

  // ---- the jungle: thick at the edge of the clearing, thin close in, palms along the beach
  const plant = (x: number, z: number, k: number, i: number) => {
    const y = site.clear(x, z, 0) ? H(x, z) : 0;
    if (y < -1 || cone(x, z)?.y) return;
    const q = i % 9;
    if (q < 3) palm(live, x, y, z, 6.4 * k, i);
    else if (q < 5) jungle(still, x, y, z, 7.4 * k, i);
    else if (q < 8) fern(still, x, y, z, 1.1 * k, i);
    else {
      still.box(x, y + 0.7 * k, z, 2.4 * k, 1.5 * k, 1.9 * k, 0x8c8478, { rotY: i, top: 0x6fa24a });
      flower(still, x + 1.6 * k, y, z + 0.6, 1.1 * k, i % 2 ? 0xff5f8a : 0xffa03a);
    }
  };
  site.belt(site.level < 2 ? 5.2 : 4.8, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 90);
    if (low) { if (i % 2) fern(still, x, -0.1, z, 1 + rng.next() * 0.4, i); else flower(still, x, -0.1, z, 1.4, [0xff5f8a, 0xffa03a, 0xc86af0][i % 3]); }
    else plant(x, z, 1 + rng.next() * 0.3 + row * 0.14, i);
  });
  site.scatter(site.level < 3 ? 88 : 96, [-190, 190, -190, 160], 8.5, (x, z, i) => { if (Math.abs(z + 92) > 13 || Math.abs(x) > 96) plant(x, z, site.low(x, z) ? 1.05 : 1.6 + rng.next() * 1.1, i); });
  site.scatter(34, [-96, 96, 56, 116], 7, (x, z, i) => { plant(x, z, 1.5, i % 5 ? 6 : 8); });

  // ---- long necks: three behind the far stand, one behind the near side; legs of their own
  const K = site.far ? 1.24 : 0.92;
  const walker = (x: number, z: number, k: number, c: number, speed: number, i: number) => {
    const g = neckClay(c, mix(c, 0xfff0c8, 0.6));
    const face = speed > 0 ? 0 : Math.PI;
    const LEG = 9.4 * k;
    live.move('slide', { speed, reach: 210, phase: i, weight: 0, pivot: [x, 0, z] }, () => live.at(x, 0, z, () => live.clay(g, k, [17, 0, 4.5]), face));
    for (const [lx, lz, ph] of [[-5.5, -2.2, 0], [-5, 2.4, Math.PI], [6, -2.2, Math.PI], [6.4, 2.4, 0]] as const) {
      const sx = speed > 0 ? 1 : -1;
      live.move('walk', { speed, reach: 210, phase: ph + i, weight: (_x, yy) => (1 - Math.min(1, yy / LEG)) * 2.6 * k, pivot: [x, 0, z] }, () => live.at(x, 0, z, () => {
        live.box(lx * k * sx, LEG * 0.72, lz * k, 3.1 * k, LEG * 0.6, 2.9 * k, shade(c, 0.94));
        live.box(lx * k * sx, LEG * 0.24, lz * k, 2.7 * k, LEG * 0.5, 2.6 * k, shade(c, 0.88));
        live.box((lx * sx + 0.4 * sx) * k, 0.7 * k, lz * k, 3.4 * k, 1.4 * k, 3 * k, mix(c, 0xfff0c8, 0.5));
      }));
    }
  };
  walker(-46, -92, K, 0x5fb0a8, 3.1, 0);
  walker(-2, -96, K * 0.62, 0x7fc4b0, 3.1, 1);
  walker(74, -94, K * 0.92, 0xd8a24e, 3.1, 2);
  walker(-20, 128, 0.9, 0x9a86d8, -2.7, 3);

  // ---- three horns grazing by the trees, a nest of eggs beside one
  const horns = (x: number, z: number, k: number, c: number, rot: number) => {
    if (!site.clear(x, z, 6)) return;
    const y = H(x, z);
    const g = new Clay(24, 13, 11);
    const belly = mix(c, 0xfff0c8, 0.5);
    g.ball(9, 6.4, 5.5, 7.4, 4.5, 4.6, (_a, b) => (b < 4 ? belly : c));
    g.limb([3, 6, 5.5], [0.4, 3.4, 5.5], 2.2, 0.7, c);
    for (let a = 0; a < 12; a++) for (let b = 0; b < 11; b++) if (Math.hypot((a - 6.5) * 0.98, b - 5) < 5.4) g.set(15, a, b, (a + b) % 4 === 0 ? 0xffd46a : mix(c, 0xff7a4a, 0.5));
    g.ball(18.4, 5.6, 5.5, 3.6, 2.9, 2.7, mix(c, 0xffffff, 0.12));
    for (const q of [3, 7]) { for (let a = 0; a < 4; a++) g.set(18 + a, 8 + Math.floor(a / 2), q, 0xfff6dc); g.set(19, 7, q === 3 ? 2 : 8, 0x1c1c26); }
    g.set(21, 7, 5, 0xfff6dc); g.set(22, 8, 5, 0xfff6dc);
    for (const [a, b] of [[4, 2], [4, 7], [13, 2], [13, 7]] as const) for (let q = 0; q < 4; q++) for (let d = 0; d < 3; d++) for (let e = 0; e < 2; e++) g.set(a + d - 1, q, b + e, q ? shade(c, 0.9) : belly);
    live.move('bob', { speed: 1.4, phase: x, weight: 0.16, pivot: [x, y, z] }, () => live.at(x, y, z, () => live.clay(g, k, [10, 0, 5.5]), rot));
  };
  horns(104, -70, 0.86, 0xe07a4a, 2.7);
  horns(-100, 50, 0.72, 0x6f9fd8, -0.4);
  horns(108, 58, 0.72, 0xd86a8a, -2.4);
  horns(-98, -84, 0.72, 0x8fc04a, 0.7);
  const nest = (x: number, y: number, z: number, k: number, i: number) => {
    for (let q = 0; q < 8; q++) still.box(x + Math.cos(q * 0.785) * 1.1 * k, y + 0.22 * k, z + Math.sin(q * 0.785) * 0.8 * k, 0.8 * k, 0.44 * k, 0.5 * k, q % 2 ? 0xa87c46 : 0x8f6636, { rotY: -q * 0.785 });
    for (let q = 0; q < 3; q++) {
      const c = [0xfff2d8, 0xbfe8d8, 0xffd8c0][(q + i) % 3];
      still.box(x + (q - 1) * 0.56 * k, y + 0.55 * k, z + (q % 2) * 0.24 * k, 0.5 * k, 0.8 * k, 0.5 * k, c, { top: mix(c, 0xffffff, 0.4) });
      still.box(x + (q - 1) * 0.56 * k, y + 0.6 * k, z + (q % 2) * 0.24 * k, 0.54 * k, 0.16 * k, 0.54 * k, [club.shirt, 0x5fb0a8, 0xe07a4a][(q + i) % 3]);
    }
  };
  if (site.clear(94, -82, 2)) nest(94, H(94, -82), -82, 2.6, 0);

  // ---- along the boards; creepers and flowers along the eaves
  site.verge(2.8, (x, z, _rot, i) => {
    if (i % 5 === 4) nest(x, 0, z, 0.72, i);
    else if (i % 5 === 2) flower(still, x, 0, z, 1.05, [0xff5f8a, 0xffa03a, 0xc86af0][i % 3]);
    else fern(still, x, 0, z, 0.52, i);
  });
  site.eaves(2.6, (x, y, z, rot, i) => {
    const l = 0.8 + hash2(i, 5) * 1.9;
    live.move('sway', { speed: 1.2, phase: i * 0.9, weight: (_x, yy) => -yy * 0.09, pivot: [x, y, z] }, () => live.at(x, y, z, () => {
      live.box(0, 0.1, 0, 2.5, 0.5, 0.5, LEAF[i % 4]);
      live.box(0.3, -l / 2, 0, 0.22, l, 0.2, LEAF[(i + 1) % 4]);
      live.box(-0.6, -l * 0.3, 0, 0.18, l * 0.6, 0.2, LEAF[(i + 2) % 4]);
      live.box(0.3, -l, 0, 0.6, 0.5, 0.4, i % 3 ? LEAF[(i + 3) % 4] : 0xff5f8a);
    }, rot));
  });

  // ---- winged reptiles wheeling overhead, well outside the lens's way
  const y0 = site.far ? 54 : 30;
  for (let i = 0; i < 6; i++) {
    const r = 122 + (i % 3) * 13, y = y0 + (i % 3) * 9, p = i * 1.05, sp = i % 2 ? 0.17 : -0.14;
    const c = [0xc8794a, 0x8a7ad8, 0xb8a04a][i % 3];
    const f = sp > 0 ? 1 : -1;
    const at = (kind: number, fn: () => void) => live.move('orbit', { speed: sp, phase: p, reach: 2.6, weight: kind ? (xx) => Math.max(0, Math.abs(xx - r) - 0.8) * 0.4 : 0, pivot: [0, y, -20] }, () => live.at(r, y, -20, fn, 0, [1.35, 1.35, 1.35 * f]));
    at(0, () => {
      live.box(0, 0, 0, 1.5, 1.2, 3.6, c);
      live.box(0, 0.5, -2.6, 1, 1, 1.9, mix(c, 0xffffff, 0.12));
      live.box(0, 0.35, -4.3, 0.5, 0.45, 2.2, 0xffd46a);
      live.box(0, 1.25, -1.9, 0.35, 0.6, 1.8, 0xff7a4a);
      live.box(0, 0, 2.6, 0.6, 0.5, 2, c);
    });
    at(1, () => { for (const s of [-1, 1]) { live.box(s * 2.5, 0.35, -0.3, 3.6, 0.26, 2.6, shade(c, 0.92)); live.box(s * 5.6, 0.35, 0.2, 2.8, 0.22, 1.6, shade(c, 0.84)); } });
  }

  // ---- the sky: tall clouds out at sea, a big sun
  for (let i = 0; i < 13; i++) {
    const a = 2.2 + (i / 13) * 6.283;
    sky.move('orbit', { speed: 0.005, pivot: [0, 0, 0] }, () => sky.at(Math.cos(a) * 370, 58 + hash2(i, 5) * 60, Math.sin(a) * 370, () => cloud(sky, 0, 0, 0, 58 + hash2(i, 6) * 52, 0xffffff, i), Math.PI / 2 - a));
  }
  spot(sky, 2.4, 0.62, 600, 58, 0xfff4b8);
  spot(sky, 2.4, 0.62, 602, 88, 0xffe49a);

  // ---- it goes up: bombs of lava, ash, a second blast behind the first
  const bombs: Spark[] = [];
  for (let i = 0; i < 230; i++) {
    const a = i * 2.399, k = hash2(i, 7);
    const hot = i % 5 < 3;
    const up = hot ? 46 + k * 52 : 24 + k * 42;
    const side = hot ? 8 + hash2(i, 8) * 30 : 6 + hash2(i, 8) * 20;
    bombs.push({
      at: [V.x + Math.cos(a) * 7, V.h * 0.82, V.z + Math.sin(a) * 7], v: [Math.cos(a) * side, up, Math.sin(a) * side + 7],
      delay: (i % 2 ? 0.05 : 0.8) + (i % 13) * 0.035, life: hot ? 3.4 + k * 1.4 : 4 + k * 1.6, size: hot ? 4 + (i % 4) * 1.7 : 11 + (i % 5) * 3.4, g: hot ? 21 : 1.5, drag: hot ? 0.12 : 0.6,
      color: hot ? LAVA[i % 3] : i % 2 ? 0x8a7f86 : 0xb8aeb4,
    });
  }
  const blast = w.burst(new Burst(bombs, false));
  return { goal: () => blast.fire() };
}

const day: WorldMood = {
  skyTop: 0x3fb8e0, skyMid: 0x9fe0ea, skyBottom: 0xfff0c8, fog: 0xd8ecd8, near: 230, far: 620, hemi: 0xe4f6ff, ground: 0x8a9a5a,
  land: [1, 1, 0.98], glow: 1, lawn: [0.77, 0.88, 0.65], stand: [1.02, 1, 0.95],
};
export const DINO: WorldDef = {
  sound: 'volcano',
  moods: {
    day,
    sunset: { ...day, heaven: [1, 0.78, 0.66], skyTop: 0x5a3a9a, skyMid: 0xff7a4a, skyBottom: 0xffc45a, fog: 0xff9a5a, land: [0.96, 0.86, 0.9], lawn: [0.86, 0.9, 0.83], stand: [1, 0.95, 0.95] },
    night: { ...day, heaven: [0.26, 0.24, 0.4], skyTop: 0x0a1230, skyMid: 0x2a1c48, skyBottom: 0x7a2f3a, fog: 0x2c2040, hemi: 0x7a7ac0, ground: 0x3a2a2a, land: [0.2, 0.22, 0.32], glow: 1.1, lawn: [0.85, 0.92, 0.83] },
  },
  motes: { n: 54, size: [0.08, 0.15], vy: [-0.8, 0.5], drift: [0.7, 0.3], wander: 1.6, colors: [0xdcc84a, 0x9ad85a, 0xe8a03c], alpha: 0.85, glint: true },
  // (Rain in the jungle, yes; snow, never.)
  weather: (k) => (k === 'snow' || k === 'blizzard' ? 'overcast' : k),
  build,
  arrive: { px: -108, py: 48, pz: 150, tx: 16, ty: 45, tz: -74, fov: 44 },
  goalShot: (_gx, s, o) => { o.px = -14 + s; o.py = 27; o.pz = 76; o.tx = 14; o.ty = 45; o.tz = -86; o.fov = 54; },
};
