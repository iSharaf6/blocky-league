import * as THREE from 'three';
import { mix, shade } from '../palette';
import { Burst, Clay, Shape, hash2, hills, land, litMaterial, together, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { spot } from './props';

/**
 * UNDER THE SEA: the ground stands on the sea floor. Coral and swaying kelp round the stands, sunbeams slanting down
 * from the bright skin of the water far overhead, shoals of fish going round over the roof, turtles, an old ship on its
 * side. A whale as long as the penalty areas are apart goes by behind the far stand; score, and it comes up over it in
 * a great wash of bubbles.
 */
const SANDS = [0xe9d6a0, 0xe2cc92, 0xdcc488] as const;
const CORAL = [0xff5f7e, 0xff9a3d, 0xb45cf0, 0xffd447, 0xff7ac8, 0x3fd8c0] as const;
const KELP = [0x2f9c62, 0x3fb36c, 0x55bf5e] as const;

const out = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 8) - 104);
function height(x: number, z: number): number {
  const d = out(x, z);
  const k = Math.min(1, d / 55);
  const y = k * (hills(x, z, 54, 4) * 11 - 2 + hills(x, z, 17, 5) * 2.4) + Math.max(0, d - 70) * 0.2 * hills(x, z, 60, 6);
  return Math.round(y / 0.9) * 0.9 - 0.1;
}
const H = (x: number, z: number) => height(Math.floor(x / 8) * 8 + 4, Math.floor(z / 8) * 8 + 4);

/** A fish, nose along -z (the way it swims round), `c` its body, `b` its stripe; the tail beats. */
function fish(s: Shape, k: number, c: number, b: number, tall = 1): void {
  s.box(0, 0, 0, 0.5 * k, 0.95 * k * tall, 1.7 * k, c, { top: shade(c, 1.12) });
  s.box(0, 0, -0.2 * k, 0.54 * k, 0.99 * k * tall, 0.34 * k, b);
  s.box(0, 0, -1 * k, 0.36 * k, 0.6 * k * tall, 0.5 * k, shade(c, 1.08));
  s.box(0, 0.62 * k * tall, 0.1 * k, 0.16 * k, 0.4 * k, 0.8 * k, b);
  s.box(0, 0, 1.15 * k, 0.2 * k, 1.05 * k * tall, 0.55 * k, b);
  // (An eye, on one near enough to have one.)
  if (k < 1) s.box(0, 0.16 * k * tall, -0.86 * k, 0.58 * k, 0.24 * k, 0.24 * k, 0x16202c);
}

/** The whale, 46 cells long, nose along +x: slate back, pale pleated belly, a flipper each side; its tail is its own. */
function whaleClay(): { body: Clay; fluke: Clay } {
  const BACK = 0x3f6fa8, SIDE = 0x4c80b8, BELLY = 0xe6f1f6;
  const g = new Clay(48, 20, 30);
  const C = 15;
  for (let x = 2; x < 47; x++) {
    const t = x / 47;
    const r = 7.6 * Math.sin(Math.min(1, t * 1.25 + 0.05) * Math.PI * 0.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.29) ** 2.4));
    const cy = 9.5 + (1 - t) * 1.4;
    for (let y = 0; y < 20; y++) for (let z = 0; z < 30; z++) {
      const dy = (y + 0.5 - cy) / (r * 0.92), dz = (z + 0.5 - C) / r;
      if (r < 0.8 || dy * dy + dz * dz > 1) continue;
      const low = y + 0.5 < cy - r * 0.22;
      g.set(x, y, z, low && t > 0.42 ? (z % 2 ? BELLY : 0xc6d9e4) : low ? 0xb9cfdd : y > cy + r * 0.45 ? BACK : SIDE);
    }
  }
  for (const s of [-1, 1]) {
    // The long flippers, and an eye above each with a pale ring.
    for (let i = 0; i < 9; i++) for (let w = 0; w < 5 - Math.floor(i / 3); w++) {
      const z = Math.floor(C + s * (6.4 + i * 0.95));
      g.set(30 - i + w - 1, Math.max(0, 5 - Math.floor(i / 2.4)), z, w === 0 ? BELLY : BACK);
      g.set(30 - i + w - 1, Math.max(0, 6 - Math.floor(i / 2.4)), z, BACK);
    }
    for (let q = 0; q < 30; q++) {
      const z = Math.floor(C + s * (7.9 - q * 0.2));
      if (!g.filled(39, 9, z)) continue;
      const o = z;
      for (const [dx, dy, c] of [[0, 0, 0x10202e], [1, 0, 0x10202e], [0, 1, 0xffffff], [1, 1, 0x10202e], [-1, 0, BELLY], [2, 0, BELLY], [0, 2, BELLY], [1, 2, BELLY]] as const) g.set(39 + dx, 9 + dy, o, c);
      break;
    }
    // The line of its mouth, turned up at the end.
    for (let x = 37; x < 46; x++) for (let q = 0; q < 10; q++) {
      const z = Math.floor(C + s * (8 - q));
      const y = 6 + (x < 39 ? 1 : 0);
      if (g.filled(x, y, z)) { g.set(x, y, z, 0x2c4f7c); break; }
    }
  }
  const f = new Clay(10, 4, 24);
  for (let z = 0; z < 24; z++) {
    const d = Math.abs(z + 0.5 - 12);
    const back = Math.floor(d * 0.5);
    for (let x = Math.max(0, 8 - back - 4 + Math.floor(d / 5)); x < 9 - back + 1; x++) if (x >= 0) { f.set(x, 1, z, BACK); f.set(x, 2, z, BACK); f.set(x, 0, z, BELLY); }
  }
  return { body: g, fluke: f };
}

function coralTree(s: Shape, x: number, y: number, z: number, h: number, c: number, seed: number): void {
  const tip = mix(c, 0xffffff, 0.45);
  s.at(x, y, z, () => {
    s.box(0, h * 0.22, 0, h * 0.16, h * 0.44, h * 0.16, shade(c, 0.86));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.283 + hash2(seed, i) * 0.8;
      const l = h * (0.3 + hash2(seed, i + 9) * 0.26);
      const lean = 0.32 + hash2(seed, i + 5) * 0.4;
      const bx = Math.cos(a) * l * Math.sin(lean), bz = Math.sin(a) * l * Math.sin(lean), by = h * 0.36;
      s.box(bx * 0.55, by + l * 0.1, bz * 0.55, h * 0.13 + Math.abs(bx), h * 0.12, h * 0.13 + Math.abs(bz), c);
      s.box(bx * 1.1, by + l * 0.52, bz * 1.1, h * 0.13, l * 0.95, h * 0.13, c);
      s.box(bx * 1.1, by + l * 1.02, bz * 1.1, h * 0.17, h * 0.1, h * 0.17, tip);
    }
  }, seed);
}
function brain(s: Shape, x: number, y: number, z: number, r: number, c: number): void {
  const n = Math.min(5, Math.max(3, Math.round(r / 0.45)));
  const g = new Clay(n * 2, n, n * 2).ball(n, 0, n, n, n, n, (a, b, d) => ((a + b * 2 + (d >> 1)) % 3 ? c : shade(c, 0.78)));
  s.at(x, y, z, () => s.clay(g, r / n, [n, 0, n]));
}
/** Tube sponges: a bunch of open pipes. */
function tubes(s: Shape, x: number, y: number, z: number, h: number, c: number, seed: number): void {
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + seed;
    const r = i ? h * 0.2 : 0;
    const hh = h * (0.55 + hash2(seed, i + 3) * 0.45);
    s.box(x + Math.cos(a) * r, y + hh / 2, z + Math.sin(a) * r, h * 0.19, hh, h * 0.19, c, { top: 0x3a2a5a });
  }
}
/** A kelp plant, `h` metres of leaves up a stem, each metre swaying further than the one under it. */
function kelp(s: Shape, x: number, y: number, z: number, h: number, seed: number): void {
  const c = KELP[seed % 3];
  const step = Math.max(1.8, h / 6.5);
  for (let i = 0; i * step < h; i++) {
    const at = i * step;
    s.move('sway', { speed: 0.8, phase: seed - i * 0.32, weight: 0.1 + (at / h) ** 1.4 * h * 0.1, pivot: [x, y + at, z] }, () => {
      s.box(x, y + at + step / 2, z, 0.34, step * 1.04, 0.34, shade(c, 0.85));
      const side = i % 2 ? 1 : -1;
      const l = 1 + h * 0.055;
      if (i % 4 < 2) s.box(x + side * l * 0.55, y + at + step * 0.7, z, l, 0.22, 0.85, mix(c, 0xd8e86a, 0.15 * (i % 3)), { rotZ: side * 0.5, top: mix(c, 0xe8f58a, 0.35) });
      else s.box(x, y + at + step * 0.7, z + side * l * 0.55, 0.85, 0.22, l, c, { rotX: -side * 0.5, top: mix(c, 0xe8f58a, 0.35) });
    });
  }
}

function ship(w: WorldBuild, x: number, z: number): void {
  const { still, live, glow } = w.parts;
  const WOOD = 0x8a5a38, DARK = 0x5c3a26, PALE = 0xb07c4e, MOSS = 0x4f9a6a;
  const g = new Clay(46, 24, 18);
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const half = 7.6 * Math.sqrt(Math.max(0.04, 1 - Math.max(0, (t - 0.55) / 0.46) ** 2.2)) * (t < 0.08 ? 0.86 : 1);
    const deck = 11 + (t < 0.26 ? 6 : t > 0.8 ? 3 : 0);
    const keel = Math.floor(Math.max(0, (t - 0.72) * 14));
    for (let y = keel; y <= deck; y++) {
      const hw = half * Math.min(1, 0.42 + (y - keel) / 9);
      for (let q = 0; q < 18; q++) {
        const d = Math.abs(q + 0.5 - 9);
        if (d > hw) continue;
        if (y > 9 && y < deck && d < hw - 1.4) continue;
        // (A hole in her side, and one in the deck, planks gone.)
        if (Math.hypot(i - 27, (y - 6) * 1.3) < 4.3 && q > 9) continue;
        const plank = y % 3 === 0 ? DARK : (i + y * 7) % 11 === 0 ? PALE : WOOD;
        g.set(i, y, q, y === deck ? ((i + q) % 4 ? PALE : MOSS) : y > deck - 2 ? 0xc89a4a : hash2(i >> 1, y, q > 9 ? 1 : 0) > 0.86 ? MOSS : plank);
      }
    }
  }
  const y0 = H(x, z) - 2.2;
  together([still, live, glow], x, y0, z, () => {
    still.clay(g, 1.15, [23, 0, 9]);
    // Two masts, one snapped, a rag of a sail; the bowsprit.
    still.box(-7, 26, 0, 1.3, 30, 1.3, DARK);
    still.box(-7, 33, 0, 1, 1, 21, DARK);
    still.box(-7, 24, 0, 1, 1, 26, DARK);
    still.box(10, 19, 0, 1.2, 14, 1.2, DARK);
    still.box(12.5, 27.6, -1.5, 1.1, 8, 1.1, DARK, { rotZ: -1.1 });
    still.box(31, 15, 0, 14, 1, 1, DARK, { rotZ: 0.3 });
    still.box(-7, 41.6, 0, 3.6, 2.2, 3.6, WOOD);
    for (let i = 0; i < 6; i++) live.move('sway', { speed: 1, phase: i * 0.7, weight: 0.5 + i * 0.1, pivot: [-6.6, 28, -8 + i * 3.2] }, () => live.box(-6.6, 28.6 - (i % 3) * 1.1, -8 + i * 3.2, 0.3, 7.6 - (i % 3) * 2.2, 3.1, i % 2 ? 0xe6dcc0 : 0xd6caa8));
    for (let i = 0; i < 5; i++) glow.box(-21 + i * 0.01, 15.6, -5 + i * 2.5, 0.8, 1.6, 1.3, 0xffd061);
  }, 0.72, 1, 0.3, 0.12);
  // Her treasure has spilled out: a chest, and gold that catches the light.
  const cx = x + 4, cz = z + 24, cy = H(cx, cz);
  still.box(cx, cy + 1.2, cz, 4.4, 2.4, 3, 0x9a5b30, { top: 0xffc93a });
  still.box(cx, cy + 3.4, cz - 1.9, 4.4, 0.7, 3, 0x9a5b30, { rotX: -1 });
  for (let i = 0; i < 16; i++) glow.move('pulse', { speed: 3 + (i % 4), phase: i, weight: 0.35, pivot: [cx, cy, cz] }, () => glow.box(cx + (hash2(i, 1) - 0.5) * 9, cy + 0.3 + (i % 4 === 0 ? 2.2 : 0), cz + 1.4 + hash2(i, 2) * 5, 0.8, 0.5, 0.8, 0xffce3d));
}

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky, beam } = w.parts;
  const { site, rng, club } = w;
  land(still, 240, 8, height, (x, z, y) => {
    const q = hills(x, z, 26, 8);
    const c = SANDS[(Math.floor((z + Math.sin(x * 0.05) * 9) / 8) & 1) + (q > 0.6 ? 1 : 0)];
    return mix(c, 0x6fb0a0, Math.min(0.6, out(x, z) / 260) + (y < -1 ? 0.1 : 0));
  }, (x, z, y) => mix(0xcdb47c, 0x4f98a0, Math.min(0.7, out(x, z) / 200) + (y > 8 ? 0.1 : 0)));
  land(still, 420, 20, (x, z) => Math.round(((Math.hypot(x, z) - 170) * 0.2 * hills(x, z, 80, 9)) / 4) * 4, () => 0x4a95a0, () => 0x35768a, 240);

  // ---- the skin of the water, far up: a bright patchwork that never keeps still
  for (let i = 0; i < 190; i++) {
    const a = hash2(i, 3, 1) * 6.283;
    const r = Math.sqrt(hash2(i, 4, 1)) * 360;
    const x = Math.cos(a) * r, z = Math.sin(a) * r - 60;
    const s = 9 + hash2(i, 5, 1) * 20;
    beam.move('pulse', { speed: 0.7 + hash2(i, 6, 1), phase: i * 1.7, weight: 0.95, pivot: [x, 150, z] }, () => {
      const al = 0.34 * (1 - r / 420);
      beam.at(x, 150, z, () => beam.quad([[-s, 0, -s * 0.4], [s, 0, -s * 0.4], [s, 0, s * 0.4], [-s, 0, s * 0.4]], 0xc8fff4, [al, al, al, al]), hash2(i, 7, 1) * 3);
    });
  }
  // ---- sunbeams slanting down all round the ground, never over the pitch
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * 6.283 + 0.2;
    const r = 98 + (i % 3) * 34;
    const x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r - 26;
    const wd = 7 + (i % 4) * 4;
    beam.move('pulse', { speed: 0.5 + (i % 5) * 0.12, phase: i * 2.1, weight: 0.7, pivot: [x, 0, z] }, () => beam.quad([[x - wd, 0, z], [x + wd, 0, z], [x + wd * 0.6 - 44, 140, z - 26], [x - wd * 0.6 - 44, 140, z - 26]], 0x9ff6ff, [0, 0, 0.26, 0.26]));
  }
  spot(sky, 2.5, 0.95, 560, 90, 0xd8fff2);
  spot(sky, 2.5, 0.95, 562, 150, 0x86ece6);

  // ---- the ship on its side, on the left of the opening shot
  ship(w, -124, -66);

  // ---- coral gardens, rocks and kelp
  const garden = (x: number, z: number, k: number, i: number) => {
    const y = site.clear(x, z, 0) ? H(x, z) : 0;
    const c = CORAL[i % CORAL.length];
    const q = i % 7;
    if (q === 0 || q === 4) coralTree(still, x, y, z, 2.6 * k, c, i);
    else if (q === 1) brain(still, x, y, z, 1.15 * k, c);
    else if (q === 2) tubes(still, x, y, z, 2.5 * k, c, i);
    else if (q === 3) {
      // A sea fan, broad side to the ground.
      live.move('sway', { speed: 0.9, phase: i, weight: (_x, yy) => yy * 0.09, pivot: [x, y, z] }, () => live.at(x, y, z, () => {
        live.box(0, 0.5 * k, 0, 0.24 * k, 1 * k, 0.24 * k, shade(c, 0.8));
        for (let r = 0; r < 4; r++) live.box(0, (1.05 + r * 0.55) * k, 0, (1.3 + Math.sin(r * 1.05) * 1.5) * k, 0.5 * k, 0.2 * k, r % 2 ? c : mix(c, 0xffffff, 0.2));
      }, Math.atan2(-x, -z)));
    } else if (q === 5) {
      // An anemone with somebody living in it.
      for (let n = 0; n < 9; n++) {
        const a = n * 0.7, r = 0.7 * k * (0.35 + (n % 3) * 0.3);
        live.move('sway', { speed: 1.6, phase: i + n, weight: (_x, yy) => yy * 0.2, pivot: [x + Math.cos(a) * r, y, z + Math.sin(a) * r] }, () => live.box(x + Math.cos(a) * r, y + 0.75 * k, z + Math.sin(a) * r, 0.24 * k, 1.5 * k, 0.24 * k, mix(c, 0xffffff, 0.25), { top: 0xfff0b8 }));
      }
      live.move('wag', { speed: 0.9, phase: i, weight: 0.2, reach: 3, pivot: [x, y + 2 * k, z] }, () => live.at(x + 1.2 * k, y + 2 * k, z, () => fish(live, 0.5 * k, 0xff8a24, 0xffffff)));
    } else {
      still.box(x, y + 0.6 * k, z, 2.3 * k, 1.3 * k, 1.8 * k, 0x6d7f8e, { rotY: i, top: 0x7fae8a });
      still.box(x + 0.7 * k, y + 1.35 * k, z, 1.1 * k, 0.9 * k, 1 * k, 0x7a8c9b, { rotY: i * 2, top: 0x8fc09a });
    }
  };
  site.belt(site.level < 2 ? 5.5 : 5, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 97);
    if (!low && row > 0 && (row > 1 || !site.far) && rng.next() < 0.36) kelp(live, x, -0.1, z, 6 + rng.next() * (6 + row * 5), i);
    else garden(x, z, low ? 0.95 + rng.next() * 0.35 : 1.15 + rng.next() * 0.6, i);
  });
  site.scatter(site.level < 1 ? 50 : site.level < 3 ? 56 : 66, [-170, 170, -170, 150], 10, (x, z, i) => { if (Math.hypot(x + 124, z + 66) > 27) garden(x, z, site.low(x, z) ? 2.5 : 2.8 + rng.next() * 3, i); });
  site.scatter(site.level < 3 ? 22 : 26, [-150, 150, -150, -70], 8, (x, z, i) => { if (Math.hypot(x + 124, z + 66) > 30) kelp(live, x, H(x, z), z, 17 + rng.next() * 21, i); });
  for (const [ax, bx] of [[-150, -84], [84, 150]] as const) site.scatter(10, [ax, bx, -60, 70], 8, (x, z, i) => kelp(live, x, H(x, z), z, 13 + rng.next() * 17, i));
  site.scatter(8, [-90, 90, 60, 120], 9, (x, z, i) => kelp(live, x, H(x, z), z, 5 + rng.next() * 3, i));
  // Tall stacks of rock, coral on their shoulders.
  for (const [x, z, h] of [[-88, -136, 46], [-168, -20, 34], [30, -176, 58], [168, -30, 38], [-60, 150, 26], [90, 152, 30], [-196, -150, 60]] as const) {
    const y = H(x, z);
    for (let k = 0; k < 5; k++) {
      const r = 17 - k * 2.7;
      const s = hash2(k, x, 3);
      still.box(x + (s - 0.5) * 7, y + h * (k + 0.5) * 0.2, z + (hash2(k, z, 4) - 0.5) * 7, r, h * 0.21, r * 0.86, mix(0x66788c, 0x4f98a0, k * 0.12), { rotY: s * 3, top: 0x86bd96 });
      coralTree(still, x + (s - 0.5) * r * 1.2, y + h * (k + 1) * 0.2, z + r * 0.3, 5, CORAL[(k + Math.round(h)) % 6], k * 7 + Math.round(h));
    }
  }

  // ---- along the boards and the eaves
  site.verge(2.7, (x, z, _rot, i) => garden(x, z, 0.5 + (i % 3) * 0.08, i % 7 === 5 ? i + 1 : i));
  site.eaves(3.4, (x, y, z, rot, i) => {
    const l = 0.9 + hash2(i, 5) * 1.5;
    live.move('sway', { speed: 1.1, phase: i * 0.8, weight: (_x, yy) => -yy * 0.16, pivot: [x, y, z] }, () => live.at(x, y, z, () => {
      live.box(0, -l / 2, 0, 0.34, l, 0.2, KELP[i % 3]);
      if (i % 3 === 0) live.box(0, -l, 0, 0.6, 0.6, 0.4, CORAL[i % 6]);
    }, rot));
  });

  // ---- shoals going round over the roof, and close by at a small ground
  const shoal = (n: number, r: number, y: number, speed: number, at: number, spread: number, k: number, c: number, b: number, tall: number) => {
    for (let i = 0; i < n; i++) {
      const da = (hash2(i, 1, Math.round(r)) - 0.5) * spread;
      const dr = (hash2(i, 2, Math.round(r)) - 0.5) * 11;
      const dy = (hash2(i, 3, Math.round(r)) - 0.5) * 9;
      live.move('wag', { speed, phase: at + da, weight: 0.16 * k, reach: 7 + (i % 3), pivot: [0, y + dy, -8] }, () => live.at(r + dr, y + dy, -8, () => fish(live, k * (0.8 + hash2(i, 4) * 0.4), c, b, tall)));
    }
  };
  // (Well outside the ground, wherever the match lens may stand.)
  const top = site.far ? 50 : 24;
  shoal(24, 116, top, 0.075, 1.2, 0.42, 1.9, 0xffc52e, 0x2f6fe0, 1.25);
  shoal(24, 126, top + 11, 0.062, 3.2, 0.44, 1.8, 0xff6a4a, 0xfff2dc, 1);
  shoal(22, 120, top + 4, 0.07, 5.2, 0.4, 2, club.shirt, club.shirt2, 1.1);
  shoal(16, 132, 20, -0.06, 1.9, 0.4, 1.9, 0x8f7cff, 0xffe25a, 1.3);
  // Two turtles.
  for (const [r, y, p] of [[116, top + 7, 0.35], [128, top - 6, 3.9]] as const) {
    const flap = (sx: number, sz: number) => live.move('orbit', { speed: 0.055, phase: p, weight: (xx) => sx * (xx - r) * 0.3, reach: 1.7, pivot: [0, y, -8] }, () => live.box(r + sx * 4.2, y, -8 + sz, 4.2, 0.4, 1.9, 0x7fc05a));
    live.move('orbit', { speed: 0.055, phase: p, pivot: [0, y, -8] }, () => live.at(r, y, -8, () => {
      live.box(0, 0.5, 0, 5, 1.6, 6.2, 0x4f8a4a, { top: 0x6aa555 });
      live.box(0, 1.4, 0, 3.6, 0.8, 4.6, 0x7a5a34, { top: 0x9a7444 });
      live.box(0, -0.4, 0, 4.2, 0.6, 5.4, 0xe8dca0);
      live.box(0, 0.6, -4.1, 1.7, 1.5, 2.2, 0x8fd068);
      for (const s of [-1, 1]) live.box(s * 0.88, 0.9, -4.5, 0.1, 0.5, 0.5, 0x16202c);
    }));
    for (const s of [-1, 1]) { flap(s, -1.9); }
  }
  // Jellyfish, glowing a little by day and a lot at night.
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.5, r = 122 + (i % 3) * 22;
    const x = Math.cos(a) * r, z = Math.sin(a) * r - 20, y = 20 + (i % 4) * 9;
    const c = i % 3 ? 0xff9ad8 : 0x8ff0ff;
    glow.move('bob', { speed: 0.7, phase: i, weight: 3, pivot: [x, y, z] }, () => glow.at(x, y, z, () => {
      glow.box(0, 0, 0, 4.6, 2.2, 4.6, c, { top: mix(c, 0xffffff, 0.4) });
      glow.box(0, 1.5, 0, 3, 1, 3, mix(c, 0xffffff, 0.3));
      for (let q = 0; q < 6; q++) glow.box(Math.cos(q) * 1.5, -3 - (q % 2), Math.sin(q) * 1.5, 0.35, 4 + (q % 3), 0.35, shade(c, 0.85));
    }));
  }

  // ---- the whale: body and tail, its own two meshes
  const { body, fluke } = whaleClay();
  const K = 1.15;
  const bs = new Shape().clay(body, K, [24, 10, 15]);
  const ts = new Shape().clay(fluke, K, [9, 1.5, 12]);
  const mat = litMaterial(w.clock, false);
  const whale = w.own(new THREE.Mesh(bs.build(), mat));
  const tail = new THREE.Mesh(ts.build(), mat);
  tail.position.set(-21.4 * K, 0.6 * K, 0);
  whale.add(tail);
  whale.frustumCulled = tail.frustumCulled = false;
  whale.rotation.order = 'YZX';
  w.free(whale.geometry);
  w.free(tail.geometry);
  w.free(mat);
  const wash: Spark[] = [];
  for (let i = 0; i < 170; i++) {
    const a = i * 2.4, r = 3 + (i % 12) * 1.5;
    const up = 11 + (i % 9) * 3.4;
    wash.push({ at: [Math.cos(a) * r, (i % 5) * -1.6, Math.sin(a) * r], v: [Math.cos(a) * 5, up, Math.sin(a) * 5], delay: (i % 34) * 0.03, life: 1.9 + (i % 5) * 0.35, size: 0.9 + (i % 6) * 0.5, g: -2, drag: 0.7, color: i % 4 === 0 ? 0xffffff : i % 4 === 1 ? 0x8ff2ff : 0xc9fbff });
  }
  const bubbles = w.burst(new Burst(wash));
  const cruise = site.far ? 56 : 34;
  // (Its way: along behind the far stand, right to left and back round far out; a leap when it is owed one.)
  let leap = -1;
  let gx = 1;
  let along = 0.13;
  const LEAP = 4.6;
  return {
    goal(x) {
      // (Already on its way up as the lens gets there: half a second of empty water is half a second wasted.)
      leap = 0.55;
      gx = Math.sign(x) || 1;
      bubbles.fire(gx * 26, 4, -86, -0.35);
    },
    update(dt, t) {
      if (leap >= 0) {
        leap += dt;
        const u = leap / LEAP;
        // Up from behind the stand, over the top of its roof and down again, rolling as it goes.
        const x = gx * (58 - 116 * u);
        const y = -34 + Math.sin(Math.min(1, u) * Math.PI) * 104;
        whale.position.set(x, y, -86);
        whale.rotation.set(Math.sin(u * 6) * 0.5, gx > 0 ? Math.PI : 0, Math.atan2(Math.cos(u * Math.PI) * 3.2, 2.2));
        tail.rotation.z = Math.sin(leap * 7) * 0.45;
        if (u >= 1) { leap = -1; along = gx > 0 ? 0.3 : 0.2; }
        return;
      }
      along = (along + dt / 74) % 1;
      const a = along * Math.PI * 2;
      whale.position.set(Math.cos(a) * 176, cruise + Math.sin(t * 0.35) * 3, -150 + Math.sin(a) * 62);
      whale.rotation.set(Math.sin(t * 0.5) * 0.12, Math.atan2(-Math.cos(a) * 62, -Math.sin(a) * 176), Math.sin(t * 0.35 + 1) * 0.07);
      tail.rotation.z = Math.sin(t * 1.5) * 0.3;
    },
    mood(tod) {
      mat.color.setScalar(tod === 'night' ? 0.5 : 1);
    },
  };
}

const day: WorldMood = {
  skyTop: 0x74f0ea, skyMid: 0x2aa9d6, skyBottom: 0x1a76b4, fog: 0x2390c2, near: 130, far: 430, hemi: 0xb4f4ff, ground: 0x5a9aa8,
  land: [0.92, 1.04, 1.06], glow: 1, lawn: [0.5, 0.82, 2.86], stand: [0.86, 0.98, 1.05],
};
export const REEF: WorldDef = {
  sound: 'whale',
  moods: {
    day,
    sunset: { ...day, skyTop: 0xffd9a0, skyMid: 0x6f9fd8, skyBottom: 0x3a5cae, fog: 0x4f78c0, land: [0.9, 0.9, 1.08], lawn: [0.65, 0.84, 1.89], stand: [0.92, 0.95, 1.06] },
    night: { ...day, skyTop: 0x14508a, skyMid: 0x0a2a5e, skyBottom: 0x061a40, fog: 0x0a2852, near: 70, far: 330, hemi: 0x4a90c8, land: [0.2, 0.32, 0.5], glow: 1.1, lawn: [0.53, 0.88, 2.99] },
  },
  // (Bubbles: big and faint, nothing you could take for a ball.)
  motes: { n: 64, size: [0.5, 1], vy: [1.1, 2.6], drift: [0.15, 0.1], wander: 0.8, colors: [0x9fe8f4, 0x86d8f0, 0xa8ecf0], alpha: 0.34 },
  weather: () => 'clear',
  starless: true,
  build,
  arrive: { px: -112, py: 58, pz: 142, tx: 14, ty: 16, tz: -66, fov: 42 },
  goalShot: (gx, s, o) => { o.px = Math.sign(gx) * -10; o.py = 22 - s; o.pz = 66; o.tx = Math.sign(gx) * (18 - s * 9); o.ty = 25 + s * 5; o.tz = -86; o.fov = 46; },
};
