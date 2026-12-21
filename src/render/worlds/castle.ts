import * as THREE from 'three';
import { shade } from '../palette';
import { Burst, Clay, Shape, hash2, hills, land, litMaterial, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { cloud, flag, person, spot } from './props';
import { DRAGON_GREEN, dragonAsleep, dragonBody, dragonWing } from '../dragon';

/**
 * CASTLE KINGDOM: the ground is the lists of your own castle. Its great keep stands behind the far stand, roofs and
 * banners in your colours; walls and towers run round, a moat, a village, a windmill turning on its hill among
 * patchwork fields. A dragon sleeps curled on the fattest tower, breathing. Score and it wakes, and flies a lap of the
 * ground breathing fire before it goes back to bed.
 */
const STONE = 0xc9c3b6, STONE_D = 0xaea797, STONE_L = 0xdcd7ca;
const FIELDS = [0x86c04e, 0x9ccc58, 0x74b046, 0xd8c65e, 0xb8d466] as const;
const WOOD = 0x8a5c38;
const THATCH = 0xd8b05a;
/** When it breathes fire on its lap (s). */
const BREATHS = [0.75, 4.6, 8] as const;
/** The dragon's tower. */
const BED = { x: 78, z: -104, h: 43 };

const out = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 10) - 112);
const MILL = { x: -148, z: -62 };
const moat = (x: number, z: number) => {
  // A band of water round the walls behind the far stand.
  const dx = Math.max(0, Math.abs(x + 4) - 108), dz = Math.abs(z + 160);
  return dz < 7 && dx < 60 ? 0 : 1;
};
function height(x: number, z: number): number {
  if (!moat(x, z)) return -2.4;
  const d = out(x, z);
  let y = Math.min(1, d / 46) * (hills(x, z, 64, 12) * 15 - 2) + Math.max(0, d - 80) * 0.24 * hills(x, z, 84, 13);
  const m = Math.hypot(x - MILL.x, z - MILL.z);
  if (m < 40) y = Math.max(y, 17 * Math.min(1, (40 - m) / 26));
  if (z < -86 && z > -156 && Math.abs(x) < 112) y = -0.1;
  return Math.round(Math.max(y, 0) / 1.25) * 1.25 - 0.1;
}

/** A round tower, `r` across the half, with battlements or a pointed roof. */
function tower(w: WorldBuild, x: number, y: number, z: number, r: number, h: number, roof: number | null, i: number): void {
  const { still, glow, live } = w.parts;
  const n = Math.max(3, Math.round(r / 1.5));
  const ring = (nn: number, col: number) => new Clay(nn * 2, 1, nn * 2).ball(nn, 0.5, nn, nn, 9, nn, col);
  const slab = (yy: number, hh: number, rr: number, c: number) => still.at(x, yy, z, () => still.clay(ring(n, c), rr / n, [n, 0, n]), 0, [1, hh / (rr / n), 1]);
  slab(y, h * 0.1, r * 1.14, STONE_D);
  slab(y + h * 0.1, h * 0.78, r, i % 2 ? STONE : STONE_L);
  slab(y + h * 0.42, h * 0.04, r * 1.04, STONE_D);
  slab(y + h * 0.88, h * 0.12, r * 1.2, STONE);
  const m = Math.max(6, Math.round(r * 1.5));
  for (let k = 0; k < m; k++) {
    const a = (k / m) * 6.283;
    still.box(x + Math.cos(a) * r * 1.12, y + h + r * 0.14, z + Math.sin(a) * r * 1.12, r * 0.26, r * 0.42, r * 0.34, STONE_L, { rotY: -a });
  }
  for (let k = 0; k < 5; k++) {
    const a = 0.35 + k * 1.3 + i;
    const yy = y + h * (0.28 + (k % 3) * 0.2);
    glow.box(x + Math.cos(a) * r * 0.99, yy, z + Math.sin(a) * r * 0.99, 0.4, r * 0.42, r * 0.2, 0xffc860, { rotY: -a });
  }
  if (roof !== null) {
    const steps = 7;
    for (let k = 0; k < steps; k++) slab(y + h + r * 0.2 + k * r * 0.36, r * 0.38, r * 1.24 * (1 - k / steps) + 0.2, k % 2 ? roof : shade(roof, 1.14));
    flag(live, x, y + h + r * 2.7, z, r * 1.3, r * 1.3, r * 0.62, w.club.shirt, w.club.shirt2, -0.3, i);
  }
}
/** A stretch of wall from a to b with a walk and battlements along the top. */
function wall(w: WorldBuild, ax: number, az: number, bx: number, bz: number, y: number, h: number, i: number): void {
  const { still, live } = w.parts;
  const l = Math.hypot(bx - ax, bz - az);
  const rot = -Math.atan2(bz - az, bx - ax);
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  still.at(mx, y, mz, () => {
    still.box(0, h * 0.5, 0, l, h, 4, STONE, { top: STONE_D });
    still.box(0, 0.8, 0, l, 1.6, 4.8, STONE_D);
    for (let t = -l / 2 + 1.4; t < l / 2; t += 3.4) still.box(t, h + 0.8, 1.7, 1.8, 1.6, 0.7, STONE_L);
    for (let k = 0; k < l / 8; k++) still.box((hash2(k, i) - 0.5) * l * 0.9, h * (0.2 + hash2(k, i, 2) * 0.6), 2.02, 2.2, 0.9, 0.16, k % 2 ? STONE_L : STONE_D);
  }, rot);
  // Long banners down it, club colours, the edge of each stirring.
  for (let t = -l / 2 + 8; t < l / 2 - 4; t += 15) live.at(mx, y, mz, () => {
    const hh = h * 0.62;
    live.box(t, h * 0.94, 2.3, 4, 0.4, 0.4, WOOD);
    for (let q = 0; q < 3; q++) live.move('sway', { speed: 1.7, phase: t - q, weight: 0.1 * q, pivot: [t, h * 0.9 - q * hh / 3, 2.4] }, () => {
      live.box(t, h * 0.9 - (q + 0.5) * hh / 3, 2.4, 3.4, hh / 3 + 0.05, 0.2, w.club.shirt);
      live.box(t, h * 0.9 - (q + 0.5) * hh / 3, 2.5, 1.1, hh / 3 + 0.05, 0.2, w.club.shirt2);
    });
  }, rot);
}
function cottage(w: WorldBuild, x: number, y: number, z: number, k: number, i: number, rot: number): void {
  const { still, glow } = w.parts;
  const plaster = [0xf4ead2, 0xf0dcc0, 0xe8e4d8][i % 3];
  const top = i % 2 ? THATCH : 0xb0563c;
  still.at(x, y, z, () => glow.at(x, y, z, () => {
    still.box(0, 0.6, 0, 6.6, 1.2, 5.2, STONE_D);
    still.box(0, 2.5, 0, 6.2, 2.8, 4.8, plaster);
    for (const dx of [-3, -1, 1, 3]) still.box(dx, 2.5, 2.42, 0.34, 2.8, 0.14, WOOD);
    still.box(0, 3.8, 2.42, 6.4, 0.34, 0.18, WOOD);
    for (let q = 0; q < 4; q++) still.box(0, 4.3 + q * 0.75, 0, 7.4 - q * 0.15, 0.78, 5.9 - q * 1.5, q % 2 ? shade(top, 0.93) : top);
    still.box(2, 6.4, -0.8, 0.9, 2.4, 0.9, STONE);
    still.box(0, 1.6, 2.44, 1.2, 2.2, 0.2, WOOD);
    glow.box(-2, 2.5, 2.5, 1, 1, 0.1, 0xffcf6a);
    glow.box(2, 2.5, 2.5, 1, 1, 0.1, 0xffcf6a);
  }, rot, k), rot, k);
}
function tree(s: Shape, x: number, y: number, z: number, k: number, i: number): void {
  const c = [0x5fae48, 0x74c052, 0x4f9c44, 0x8ccc58][i % 4];
  s.box(x, y + 0.9 * k, z, 0.6 * k, 1.8 * k, 0.6 * k, 0x8a5c3a);
  if (i % 3) {
    s.box(x, y + 2.7 * k, z, 2.8 * k, 2.2 * k, 2.8 * k, c, { top: shade(c, 1.12) });
    s.box(x + 0.3 * k, y + 4.1 * k, z, 1.8 * k, 1.1 * k, 1.8 * k, shade(c, 1.06), { top: shade(c, 1.2) });
  } else for (let q = 0; q < 3; q++) s.box(x, y + (2 + q * 1.15) * k, z, (2.8 - q * 0.8) * k, 1.2 * k, (2.8 - q * 0.8) * k, shade(0x3f8a4a, 1 + q * 0.08), { top: 0x6ab05a });
}

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky } = w.parts;
  const { site, rng, club } = w;
  const CELL = 8;
  const H = (x: number, z: number) => height(Math.floor(x / CELL) * CELL + CELL / 2, Math.floor(z / CELL) * CELL + CELL / 2);
  land(still, 240, CELL, height, (x, z, y) => {
    if (y < -2) return null;
    if (out(x, z) <= 0) return (Math.floor((x + 400) / 16) + Math.floor((z + 400) / 16)) % 2 ? 0x8cc654 : 0x82bc4c;
    // Fields: big patches of one crop, a hedge's breadth of darker green between.
    const fx = Math.floor((x + 400 + z * 0.3) / 48), fz = Math.floor((z + 400) / 40);
    const c = FIELDS[Math.floor(hash2(fx, fz, 4) * 5)];
    return Math.floor(z / 8) % 2 ? c : shade(c, 0.95);
  }, (_x, _z, y) => (y > 14 ? 0x7f9a50 : 0x74984a));
  land(still, 460, 20, (x, z) => Math.round(((Math.hypot(x, z) - 190) * 0.3 * hills(x, z, 96, 15)) / 4) * 4, (x, z) => (hills(x, z, 60, 16) > 0.5 ? 0x86b862 : 0x74a858), () => 0x6a9a58, 240);
  // The moat, and a stream out of it.
  for (let x = -170; x < 164; x += 8) glow.move('pulse', { speed: 1.4, phase: x * 0.2, weight: 0.16, pivot: [x, -1.4, -160] }, () => glow.box(x, -1.4, -160, 8.02, 0.4, 16, (x / 8) & 1 ? 0x58b6e0 : 0x64c2ea));

  // ---- the castle: keep, towers, walls, a gate
  const K = -36, KZ = -122;
  still.box(K, 13, KZ, 58, 26, 34, STONE, { top: STONE_D });
  still.box(K, 30, KZ - 2, 34, 36, 24, STONE_L, { top: STONE_D });
  for (let t = -28; t <= 28; t += 4) still.box(K + t, 27, KZ + 16.4, 2.2, 2, 1.2, STONE_L);
  for (let t = -15; t <= 15; t += 4) still.box(K + t, 49, KZ + 9.4, 2.2, 2, 1.2, STONE);
  for (const [dx, dy, s] of [[-9, 36, 1], [0, 36, 1], [9, 36, 1], [-20, 16, 1], [-10, 16, 1], [10, 16, 1], [20, 16, 1]] as const) {
    const fz = dy > 30 ? KZ + 10.2 : KZ + 17.2;
    glow.box(K + dx, dy, fz, 3 * s, 5.4, 0.3, 0xffc860);
    still.box(K + dx, dy + 3.2, fz, 3.8, 1, 0.8, STONE_D);
    still.box(K + dx, dy - 3.1, fz, 3.8, 0.7, 0.8, STONE_D);
  }
  // Your crest, as big as a house, on the front of it.
  const px = 0.5;
  still.box(K, 26.4, KZ + 17.6, 15.6, 17.4, 0.8, 0xf4efe0);
  for (let i = 0; i < club.crest.length; i++) {
    if (club.crest[i] < 0) continue;
    let run = 1;
    const cx = i % 26, cy = Math.floor(i / 26);
    if (cx > 0 && club.crest[i - 1] === club.crest[i]) continue;
    while (cx + run < 26 && club.crest[i + run] === club.crest[i]) run++;
    still.box(K + (cx + run / 2 - 13) * px, 26.4 + (15 - cy - 0.5) * px, KZ + 18.2, run * px, px, 0.6, club.crest[i]);
  }
  tower(w, K - 29, 0, KZ + 14, 7, 38, club.shirt, 0);
  tower(w, K + 29, 0, KZ + 14, 7, 38, club.shirt, 1);
  tower(w, K - 17, 26, KZ - 4, 5.4, 30, club.shirt2, 2);
  tower(w, K + 17, 26, KZ - 4, 5.4, 38, club.shirt, 3);
  tower(w, K, 48, KZ - 8, 6, 20, club.shirt2, 4);
  tower(w, BED.x, 0, BED.z, 11.5, BED.h, null, 5);
  tower(w, 116, 0, -84, 7, 28, club.shirt, 6);
  tower(w, -108, 0, -104, 8, 32, club.shirt, 7);
  tower(w, -118, 0, -40, 6.5, 24, club.shirt2, 8);
  tower(w, 122, 0, -26, 6.5, 24, club.shirt2, 9);
  wall(w, -108, -104, K - 30, -110, 0, 15, 1);
  wall(w, K + 30, -110, BED.x - 8, -106, 0, 15, 2);
  wall(w, BED.x + 8, -102, 116, -84, 0, 15, 3);
  wall(w, -118, -40, -108, -104, 0, 13, 4);
  wall(w, 116, -84, 122, -26, 0, 13, 5);
  // The gatehouse at the near left corner, its bridge down.
  tower(w, -118, 0, 42, 5.6, 21, club.shirt, 10);
  tower(w, -118, 0, 22, 5.6, 21, club.shirt, 11);
  still.box(-118, 11, 32, 6, 8, 12, STONE, { top: STONE_D });
  for (let k = -2; k <= 2; k++) still.box(-116 + 0.4, 4, 32 + k * 1.6, 0.5, 8, 0.5, 0x4a4238);

  // ---- the windmill on its hill
  const my = H(MILL.x, MILL.z);
  for (let k = 0; k < 6; k++) still.box(MILL.x, my + 2 + k * 4, MILL.z, 11 - k * 1.1, 4.1, 11 - k * 1.1, k % 2 ? 0xf4ead2 : 0xe8dcc0);
  still.box(MILL.x, my + 26.4, MILL.z, 7, 3.4, 7.4, club.shirt, { top: shade(club.shirt, 1.2) });
  still.box(MILL.x, my + 28.6, MILL.z, 4.6, 1.4, 5, club.shirt);
  live.at(MILL.x, my + 24, MILL.z, () => live.move('spin', { speed: 0.85, pivot: [0, 0, 5.4] }, () => {
    live.box(0, 0, 5.4, 1.8, 1.8, 1.6, WOOD);
    for (let k = 0; k < 4; k++) live.at(0, 0, 5.6, () => {
      live.box(0, 8, 0, 0.7, 16, 0.5, WOOD);
      live.box(1.8, 9.4, 0, 3, 12, 0.24, k % 2 ? 0xfff8e8 : club.shirt2);
      for (let q = 0; q < 4; q++) live.box(1.8, 4.6 + q * 3.2, 0.16, 3.2, 0.36, 0.3, WOOD);
    }, 0, 1, 0, (k * Math.PI) / 2);
  }), 0.95);

  // ---- the village, tents in club colours, trees, sheep, people come to see
  const VILLAGE: readonly (readonly [number, number, number])[] = [[-134, 74, 1.7], [-112, 82, 1.5], [-152, 52, 1.6], [128, 26, 1.7], [142, 6, 1.5], [122, 52, 1.6], [146, 46, 1.8], [-40, 98, 1.3], [24, 102, 1.3], [66, 96, 1.5], [152, -54, 1.7], [-176, 20, 1.6]];
  VILLAGE.forEach(([x, z, k], i) => { if (site.clear(x, z, 6)) cottage(w, x, H(x, z), z, k * 1.25, i, Math.atan2(-x, -z) + (hash2(i, 4) - 0.5) * 0.7); });
  const tent = (x: number, z: number, k: number, i: number) => {
    const y = site.clear(x, z, 0) ? H(x, z) : -0.1;
    const [a, b] = i % 2 ? [club.shirt, club.shirt2] : [club.shirt2, club.shirt];
    for (let q = 0; q < 8; q++) still.box(x + Math.cos(q * 0.785) * 1.5 * k, y + 1.2 * k, z + Math.sin(q * 0.785) * 1.5 * k, 0.3 * k, 2.4 * k, 1.25 * k, q % 2 ? a : 0xfbf6ea, { rotY: -q * 0.785 });
    for (let q = 0; q < 4; q++) still.box(x, y + (2.6 + q * 0.55) * k, z, (4 - q) * k, 0.58 * k, (4 - q) * k, q % 2 ? 0xfbf6ea : a, { rotY: 0.39 });
    flag(live, x, y + 4.6 * k, z, 1.7 * k, 1.4 * k, 0.7 * k, a, b, 0, i);
  };
  const folk = (x: number, y: number, z: number, i: number, rot = Math.atan2(-x, -z), k = 1.1) => {
    const c = [club.shirt, club.shirt2, 0xb0563c, 0x5a8ac0, 0x8a6ab0][i % 5];
    live.move('jump', { speed: 6 + (i % 4), phase: i, weight: 0.9, pivot: [x, y, z] }, () => {
      const helm = i % 3 === 0;
      person(live, x, y, z, rot, c, helm ? 0x9aa0ac : 0x6a5440, helm ? 0xc4c9d4 : 0xe8b88a, helm ? 0x3a3f4a : 0xf2cba0, k, i % 2 === 0);
      if (helm) live.at(x, y, z, () => { live.box(0, 2.25, 0, 0.2, 0.5, 0.7, c); live.box(0.75, 1.6, 0.2, 0.12, 3.2, 0.12, WOOD); live.box(0.75, 3.3, 0.2, 0.26, 0.5, 0.12, 0xdfe3ea); }, rot, k);
    });
  };
  site.belt(4.7, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 96);
    const q = rng.next();
    if (q < 0.42) tree(still, x, -0.1, z, low ? 0.85 : 1.15 + rng.next() * 0.5 + row * 0.12, i);
    else if (q < 0.6) tent(x, z, low ? 0.8 : 1.15, i);
    else if (q < 0.84) folk(x, -0.1, z, i);
    else flag(live, x, -0.1, z, low ? 4 : 6.4, 2.4, 1.3, club.shirt, club.shirt2, 0, i);
  });
  site.scatter(80, [-196, 196, -200, 166], 8, (x, z, i) => {
    if (z < -78 && z > -172 && Math.abs(x) < 124) return;
    if (Math.hypot(x - MILL.x, z - MILL.z) < 22) return;
    const y = H(x, z);
    if (i % 7 === 6) {
      live.move('bob', { speed: 2, phase: i, weight: 0.1, pivot: [x, y, z] }, () => live.at(x, y, z, () => {
        live.box(0, 1.5, 0, 2.8, 1.7, 1.8, 0xfbf8f0);
        live.box(1.7, 1.9, 0, 0.9, 1, 0.9, 0x3a3634);
        for (const a of [-0.9, 0.9]) for (const b of [-0.5, 0.5]) live.box(a, 0.35, b, 0.35, 0.8, 0.35, 0x3a3634);
      }, i, 1.3));
    } else tree(still, x, y, z, site.low(x, z) ? 1.45 : 1.9 + rng.next() * 1.5, i);
  });
  site.scatter(9, [-100, 100, 58, 84], 11, (x, z, i) => tent(x, z, 1.25, i));

  // ---- along the boards: shields and torches; bunting along the eaves
  site.verge(3, (x, z, rot, i) => {
    if (i % 3 === 0) {
      still.box(x, 0.7, z, 0.16, 1.4, 0.16, WOOD);
      glow.move('bob', { speed: 11, phase: i, weight: 0.05, pivot: [x, 1.55, z] }, () => { glow.box(x, 1.55, z, 0.34, 0.46, 0.34, 0xff9a2a); glow.box(x, 1.66, z, 0.2, 0.46, 0.2, 0xffe27a); });
    } else if (i % 3 === 1) still.at(x, 0, z, () => {
      const [a, b] = i % 2 ? [club.shirt, club.shirt2] : [club.shirt2, club.shirt];
      still.box(0, 0.74, 0, 1.06, 0.92, 0.2, 0xd8dce4);
      still.box(-0.24, 0.74, 0.04, 0.44, 0.8, 0.2, a);
      still.box(0.24, 0.74, 0.04, 0.44, 0.8, 0.2, b);
      still.box(0, 0.2, 0, 0.6, 0.24, 0.2, 0xd8dce4);
    }, rot);
    else folk(x, 0, z, i, rot, 0.8);
  });
  site.eaves(1.5, (x, y, z, rot, i) => live.move('sway', { speed: 2.2, phase: i * 0.5, weight: (_x, yy) => -yy * 0.16, pivot: [x, y, z] }, () => live.at(x, y, z, () => {
    const c = [club.shirt, 0xfbf6ea, club.shirt2][i % 3];
    live.box(0, -0.05, 0, 1.55, 0.12, 0.12, WOOD);
    live.box(0, -0.4, 0, 1.1, 0.6, 0.12, c);
    live.box(0, -0.85, 0, 0.7, 0.35, 0.12, c);
    live.box(0, -1.12, 0, 0.32, 0.24, 0.12, c);
  }, rot)));

  // ---- the sky: storybook clouds, a sun;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.283 + hash2(i, 1) * 0.3;
    sky.move('orbit', { speed: 0.006, pivot: [0, 0, 0] }, () => sky.at(Math.cos(a) * 340, 66 + hash2(i, 5) * 82, Math.sin(a) * 340, () => cloud(sky, 0, 0, 0, 54 + hash2(i, 6) * 50, 0xffffff, i + 3), Math.PI / 2 - a));
  }
  spot(sky, 2.4, 0.66, 600, 56, 0xfff6c0);
  spot(sky, 2.4, 0.66, 602, 86, 0xfff0a8);

  // ---- the dragon: asleep (one mesh), awake (a body, two wings), its fire
  const mat = litMaterial(w.clock, false);
  w.free(mat);
  const mesh = (s: Shape): THREE.Mesh => {
    const m = new THREE.Mesh(s.build(), mat);
    m.frustumCulled = false;
    w.free(m.geometry);
    return m;
  };
  const S = 1.12;
  const asleep = w.own(mesh(new Shape().clay(dragonAsleep(DRAGON_GREEN), 0.78, [14, 0, 14])));
  asleep.position.set(BED.x, BED.h + 0.1, BED.z);
  asleep.rotation.y = -0.35;
  const awake = w.own(mesh(new Shape().clay(dragonBody(DRAGON_GREEN), S, [27, 9, 6.5])));
  awake.rotation.order = 'YZX';
  const wings = [-1, 1].map((s) => {
    const m = mesh(new Shape().clay(dragonWing(DRAGON_GREEN), S, [8, 0, 0]));
    m.scale.z = s;
    m.position.set(2 * S, 2.6 * S, s * 2.6 * S);
    awake.add(m);
    return m;
  });
  awake.visible = false;
  const flame: Spark[] = [];
  for (let i = 0; i < 130; i++) {
    const k = hash2(i, 3);
    flame.push({ at: [0, 0, 0], v: [30 + k * 22, -5 + (hash2(i, 4) - 0.5) * 12, (hash2(i, 5) - 0.5) * 13], delay: (i / 130) * 0.85, life: 0.55 + k * 0.35, size: 2 + (i % 5) * 0.8, g: -8, drag: 1.5, color: [0xff5a1a, 0xff8a1f, 0xffc23a, 0xffee9a][i % 4] });
  }
  const fire = w.burst(new Burst(flame, false));
  /** One lap: round over the roofs from its tower and back to it; the first stretch, and its fire, in front of the lens. */
  const LAP = 11.5;
  const from = Math.atan2(BED.z + 8, BED.x);
  let t = -1;
  let breath = 0;
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  const at = (u: number, v: THREE.Vector3) => {
    const a = from - u * Math.PI * 2;
    // (It climbs off its bed and comes down onto it.)
    const off = Math.min(1, u * 9, (1 - u) * 9);
    const e = off * off * (3 - 2 * off);
    const rx = Math.hypot(BED.x, BED.z + 8) + (site.far ? -14 : -20) * e;
    v.set(Math.cos(a) * rx * (1 + 0.05 * e), BED.h + 3 + e * (site.far ? 6 : -4) + Math.sin(u * 19) * 2 * e, -8 + Math.sin(a) * rx * (1 - 0.12 * e));
  };
  return {
    goal() {
      if (t >= 0) return;
      t = 0;
      breath = 0;
      asleep.visible = false;
      awake.visible = true;
    },
    update(dt, time) {
      if (t < 0) {
        const k = 1 + Math.sin(time * 1.5) * 0.028;
        asleep.scale.set(1, k, 1);
        return;
      }
      t += dt;
      const u = Math.min(1, t / LAP);
      at(u, p);
      at(Math.min(1, u + 0.012), q);
      awake.position.copy(p);
      q.sub(p);
      if (q.lengthSq() > 1e-6) awake.rotation.set(-0.36 * Math.min(1, u * 8, (1 - u) * 8), Math.atan2(-q.z, q.x), Math.atan2(q.y, Math.hypot(q.x, q.z)) * 0.7);
      const beat = Math.sin(t * (t < 1.4 ? 11 : 6.5)) * 0.62 + 0.16;
      wings[0].rotation.x = beat;
      wings[1].rotation.x = -beat;
      if (breath < 3 && t > BREATHS[breath]) {
        breath++;
        fire.fire();
      }
      if (fire.mesh.visible) {
        // (The fire goes with its mouth, out along the way it faces.)
        fire.mesh.matrix.makeRotationY(awake.rotation.y).setPosition(p.x + Math.cos(awake.rotation.y) * 24 * S, p.y + 5 * S, p.z - Math.sin(awake.rotation.y) * 24 * S);
        fire.mesh.matrixWorldNeedsUpdate = true;
      }
      if (u >= 1) {
        t = -1;
        awake.visible = false;
        asleep.visible = true;
      }
    },
    mood(tod) {
      mat.color.setScalar(tod === 'night' ? 0.6 : 1);
    },
  };
}

const day: WorldMood = {
  skyTop: 0x4fa8f0, skyMid: 0xa8dcfa, skyBottom: 0xf4f6e0, fog: 0xd2e8f0, near: 230, far: 620, hemi: 0xe0efff, ground: 0x8aa05a,
  land: [1, 1, 1], glow: 1, lawn: [0.84, 0.93, 0.84], stand: [1, 1, 0.98],
};
export const CASTLE: WorldDef = {
  sound: 'dragon',
  moods: {
    day,
    sunset: { ...day, heaven: [1, 0.82, 0.76], skyTop: 0x6a5ad0, skyMid: 0xffa07a, skyBottom: 0xffdc9a, fog: 0xffc49a, land: [0.96, 0.9, 0.94], lawn: [0.94, 0.94, 0.94] },
    night: { ...day, heaven: [0.24, 0.3, 0.5], skyTop: 0x0c1440, skyMid: 0x243a80, skyBottom: 0x5a6ab0, fog: 0x1c2c5c, hemi: 0x7a90d8, ground: 0x2a3428, land: [0.2, 0.23, 0.36], glow: 1.12, lawn: [0.88, 0.93, 0.98] },
  },
  motes: { n: 46, size: [0.1, 0.15], vy: [-0.9, -0.4], drift: [1.4, 0.4], wander: 1.4, colors: [0xf890b0, 0xf0a0bc, 0xe880a4], alpha: 0.85, stretch: 2.2 },
  weather: (k) => k,
  build,
  arrive: { px: -112, py: 50, pz: 150, tx: 8, ty: 40, tz: -76, fov: 44 },
  goalShot: (_gx, s, o) => { o.px = -10 + s * 2; o.py = 26; o.pz = 76; o.tx = 22 - s * 4; o.ty = 37; o.tz = -84; o.fov = 52; },
};
